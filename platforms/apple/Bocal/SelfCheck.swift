#if DEBUG
import AVFoundation
import UIKit
import WebKit

/// Drives the running app in the simulator (test/run-apple.sh) through the same
/// in-page checks as the other platforms. Debug builds only.
@MainActor
enum SelfCheck {
    private static let environment = ProcessInfo.processInfo.environment
    private static var folder: URL { URL(fileURLWithPath: environment["BOCAL_CHECK_OUT"]!, isDirectory: true) }
    private static var results: [String: Any] = [:]
    private static var failed: [String] = []

    static func prepare(_ configuration: WKWebViewConfiguration) {
        guard environment["BOCAL_CHECK"] != nil else { return }
        // Simulators on a build server have no microphone; WebKit has a stand-in.
        for (key, value) in ["mockCaptureDevicesEnabled": true, "mockCaptureDevicesPromptEnabled": false] {
            if configuration.preferences.responds(to: NSSelectorFromString("_set\(key.prefix(1).uppercased())\(key.dropFirst()):")) {
                configuration.preferences.setValue(value, forKey: key)
            } else {
                print("self-check: no \(key) in this WebKit")
            }
        }
    }

    static func startIfAsked(in bocal: BocalViewController) {
        guard let phase = environment["BOCAL_CHECK"] else { return }
        Task {
            do {
                let web = try await waitFor("the web view") { bocal.web }
                try await putChecks(in: web)
                if phase == "first" { await first(bocal, web) } else { await again(bocal, web) }
            } catch { failed.append("start"); results["start"] = "\(error)" }
            results["failed"] = failed
            try? JSONSerialization.data(withJSONObject: results, options: [.prettyPrinted, .sortedKeys]).write(to: folder.appendingPathComponent("\(phase).json"))
            try? await Task.sleep(for: .seconds(1))
            exit(failed.isEmpty ? 0 : 1)
        }
    }

    // MARK: Steps

    private static func first(_ bocal: BocalViewController, _ web: WKWebView) async {
        await step("engine") {
            let facts = try await call(web, "__check.facts()")
            try expect(facts["secure"] as? Bool == true && facts["microphone"] as? Bool == true && facts["webgl"] as? Bool == true, "\(facts)")
            try expect((facts["recorder"] as? [String])?.isEmpty == false, "no recorder")
            try expect(facts["guide"] as? Bool == true, "a fresh install opens the guide")
            try expect(facts["audioSession"] as? String == "playback", "silent switch: \(facts["audioSession"] ?? "nothing")")
            try await Task.sleep(for: .seconds(1.5))
            try await picture("1-first-run")
            _ = try await call(web, "__check.skipGuide()")
            return facts
        }
        await step("microphone") {
            _ = try await call(web, "__check.press('Start live tuner')")
            // WebKit's stand-in plays beeps over a hum, so: a note shows, whichever it is.
            let heard = try await call(web, "__check.tuner(1000)")
            try expect(UIApplication.shared.isIdleTimerDisabled, "the screen stays on")
            try expect(heard["session"] as? String == "play-and-record", "session \(heard["session"] ?? "nothing")")
            let after = try await call(web, "__check.stopTuner()")
            try expect(after["value"] as? String == "playback", "session after: \(after)")
            try expect(!UIApplication.shared.isIdleTimerDisabled, "the screen may sleep again")
            return heard
        }
        await step("tuner") {
            _ = try await call(web, "(__check.toneAsMicrophone(442.5), true)")
            _ = try await call(web, "__check.press('Start live tuner')")
            let heard = try await call(web, "__check.tuner()")
            try await picture("2-tuner")
            let low = heard["low"] as? Double ?? 0, high = heard["high"] as? Double ?? 0
            try expect(abs(low - 442.5) < 0.6 && abs(high - 442.5) < 0.6, "442.5 Hz is read as \(heard)")
            try expect((heard["shown"] as? Int ?? 0) * 20 >= (heard["readings"] as? Int ?? 99) * 19, "the note stays up: \(heard)")
            _ = try await call(web, "__check.stopTuner()")
            return heard
        }
        await step("a call stops the metronome") {
            _ = try await call(web, "__check.go(3)")
            _ = try await call(web, "__check.press('Start')")
            try await Task.sleep(for: .seconds(2))
            try await picture("3-metronome")
            try expect(UIApplication.shared.isIdleTimerDisabled, "the screen stays on")
            NotificationCenter.default.post(name: AVAudioSession.interruptionNotification, object: nil,
                                            userInfo: [AVAudioSessionInterruptionTypeKey: AVAudioSession.InterruptionType.began.rawValue])
            try await Task.sleep(for: .seconds(1))
            try expect(!UIApplication.shared.isIdleTimerDisabled, "still running")
            _ = try await call(web, "__check.press('Start')") // the button is back, and works
            try await Task.sleep(for: .seconds(1))
            NotificationCenter.default.post(name: AVAudioSession.routeChangeNotification, object: nil,
                                            userInfo: [AVAudioSessionRouteChangeReasonKey: AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue])
            try await Task.sleep(for: .seconds(1))
            try expect(!UIApplication.shared.isIdleTimerDisabled, "still running with the headphones out")
            return [:]
        }
        for (name, orientation) in [("upright", UIInterfaceOrientationMask.portrait), ("sideways", .landscapeRight)] {
            await step("every screen, \(name)") {
                try await turn(bocal, to: orientation)
                var last: [String: Any] = [:]
                for digit in 1...5 {
                    _ = try await call(web, "__check.go(\(digit))")
                    if digit == 2 { last["colours"] = try await call(web, "__check.model()")["value"] }
                    let layout = try await call(web, "__check.layout()")
                    try await picture("4-\(name)-\(digit)")
                    try expect(layout["bar"] as? Int ?? 999 < 100, "the top bar takes one row: \(layout)")
                    try expect(layout["tooWide"] as? Int ?? 99 <= 1, "workspace \(digit): \(layout)")
                    try expect((layout["covered"] as? [String])?.isEmpty == true, "covered in workspace \(digit): \(layout["covered"] ?? "nothing")")
                    let wide = (layout["width"] as? Int ?? 0) > (layout["height"] as? Int ?? 0)
                    try expect(wide == (name == "sideways"), "turned: \(layout)")
                    last.merge(layout) { $1 }
                }
                return last
            }
        }
        await step("upright again") { try await turn(bocal, to: .portrait); return [:] }
        await step("no network") {
            let answer = try await call(web, "__check.blocked()")
            try expect(answer["own"] as? Int == 200, "own files: \(answer)")
            for (kind, outcome) in answer["outside"] as? [String: String] ?? ["none": "missing"] { try expect(outcome == "refused", "\(kind): \(outcome)") }
            return answer
        }
        await step("a take is recorded") {
            _ = try await call(web, "(__check.toneAsMicrophone(442.5), true)")
            let take = try await call(web, "__check.take()")
            try await picture("5-take")
            try expect(abs((take["hz"] as? Double ?? 0) - 442.5) < 1.5 && (take["type"] as? String ?? "").contains("mp4"), "\(take)")
            try expect(take["seconds"] as? Double ?? 0 > 2 && take["peak"] as? Double ?? 0 > 0.01, "\(take)")
            return take
        }
        await step("the take is handed to the share sheet") {
            _ = try await call(web, "__check.press('Download')")
            let sheet = try await waitFor("the share sheet") { bocal.presentedViewController as? UIActivityViewController }
            try await Task.sleep(for: .seconds(2.5))
            try await picture("6-share")
            let busy = try await call(web, "window.bocalHost.saveFile('b.txt', 'text/plain', 'QUJD')")
            try expect(busy["value"] as? Bool == false, "one save at a time")
            sheet.dismiss(animated: false)
            // The system reports a sheet the person closed; closing it from code may not.
            sheet.completionWithItemsHandler?(nil, false, nil, nil)
            try await Task.sleep(for: .seconds(1))
            let free = try await call(web, "window.bocalHost.saveFile('b.txt', 'text/plain', 'QUJD')")
            try expect(free["value"] as? Bool == true, "the next save starts")
            let next = try await waitFor("the next sheet") { bocal.presentedViewController as? UIActivityViewController }
            next.dismiss(animated: false)
            return [:]
        }
        await step("light, and a copy of the history") {
            _ = try await call(web, "__check.light()")
            try await Task.sleep(for: .seconds(2))
            try await picture("7-light")
            try expect(HistoryCopy.script.contains("bocal-onboarding-v2"), "no copy: \(HistoryCopy.script.prefix(200))")
            return [:]
        }
    }

    private static func again(_ bocal: BocalViewController, _ web: WKWebView) async {
        await step("everything is still there") {
            let facts = try await call(web, "__check.facts()")
            try expect(facts["guide"] as? Bool == false && facts["theme"] as? String == "light", "\(facts)")
            let takes = try await call(web, "__check.takes()")
            try expect(takes["value"] as? Int == 1, "takes: \(takes)")
            let take = try await call(web, "__check.playTake()")
            try await picture("8-after-restart")
            return take
        }
        await step("the history survives a cleared web view") {
            await WKWebsiteDataStore.default().removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast)
            // As after a restart: the copy on disk is what the page is offered.
            let fresh = BocalViewController()
            bocal.view.window?.rootViewController = fresh
            fresh.loadViewIfNeeded()
            try await putChecks(in: fresh.web)
            let facts = try await call(fresh.web, "__check.facts()")
            try expect(facts["guide"] as? Bool == false && facts["theme"] as? String == "light", "after clearing: \(facts)")
            return [:]
        }
    }

    // MARK: Helpers

    private struct Wrong: Error, CustomStringConvertible { let description: String }
    private static func expect(_ ok: Bool, _ what: @autoclosure () -> String) throws { if !ok { throw Wrong(description: what()) } }

    private static func step(_ name: String, _ run: () async throws -> [String: Any]) async {
        do {
            results[name] = try await run()
            print("PASS \(name)")
        } catch {
            results[name] = "FAILED \(error)"
            failed.append(name)
            print("FAIL \(name): \(error)")
            try? await picture("failed-\(name.replacingOccurrences(of: " ", with: "-"))")
        }
    }

    /// Waits for the page itself, then puts the shared checks (test/in-page.js) in it.
    private static func putChecks(in web: WKWebView) async throws {
        try await waitFor("the page", seconds: 60) { web.url != nil && !web.isLoading ? true : nil }
        _ = try? await web.evaluateJavaScript(String(contentsOfFile: environment["BOCAL_CHECK_SCRIPT"]!, encoding: .utf8))
    }

    /// Always a dictionary; a plain value comes back under "value".
    private static func call(_ web: WKWebView, _ expression: String) async throws -> [String: Any] {
        let value = try await web.callAsyncJavaScript("return JSON.stringify({ value: await (\(expression)) })", contentWorld: .page) as? String ?? "{}"
        let answer = try JSONSerialization.jsonObject(with: Data(value.utf8)) as? [String: Any] ?? [:]
        return answer["value"] as? [String: Any] ?? answer
    }

    /// An iPhone turns when the app asks. An iPad with windows (iPadOS 26) turns
    /// only with the device, so there the script outside turns the simulator.
    private static func turn(_ bocal: BocalViewController, to orientation: UIInterfaceOrientationMask) async throws {
        let wide = orientation != .portrait
        bocal.view.window?.windowScene?.requestGeometryUpdate(.iOS(interfaceOrientations: orientation))
        if (try? await waitFor("the app to turn", seconds: 4) { isWide(bocal) == wide ? true : nil }) == nil {
            let request = folder.appendingPathComponent(wide ? "Right.turn" : "Left.turn")
            try Data().write(to: request)
            defer { try? FileManager.default.removeItem(at: request) }
            try await waitFor("the device to turn", seconds: 90) { isWide(bocal) == wide ? true : nil }
        }
        try await Task.sleep(for: .seconds(2))
    }

    private static func isWide(_ bocal: BocalViewController) -> Bool { bocal.view.bounds.width > bocal.view.bounds.height }

    @discardableResult
    private static func waitFor<T>(_ what: String, seconds: Int = 30, _ look: () -> T?) async throws -> T {
        for _ in 0..<seconds * 5 {
            if let found = look() { return found }
            try await Task.sleep(for: .milliseconds(200))
        }
        throw Wrong(description: "waited for \(what)")
    }

    /// The script outside takes the picture, so it is the real screen.
    private static func picture(_ name: String) async throws {
        let request = folder.appendingPathComponent("\(name).wanted")
        try Data().write(to: request)
        try await waitFor("the picture \(name)", seconds: 120) { FileManager.default.fileExists(atPath: request.path) ? nil : true }
    }
}
#endif
