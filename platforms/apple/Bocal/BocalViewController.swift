import AVFoundation
import UIKit
import WebKit

/// One full-screen web view around the bundled app: the native end of
/// platforms/host/host.js, with the same duties as BocalHost.kt on Android.
final class BocalViewController: UIViewController {
    private static let dark = UIColor(red: 0x06 / 255, green: 0x06 / 255, blue: 0x07 / 255, alpha: 1)
    private static let light = UIColor(red: 0xF7 / 255, green: 0xF5 / 255, blue: 0xEE / 255, alpha: 1)

    private(set) var web: WKWebView!
    private var isLight = UserDefaults.standard.bool(forKey: "light")

    override var preferredStatusBarStyle: UIStatusBarStyle { isLight ? .darkContent : .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        let configuration = WKWebViewConfiguration()
        configuration.setURLSchemeHandler(BundledFiles(), forURLScheme: BundledFiles.scheme)
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.allowsInlineMediaPlayback = true
        configuration.allowsAirPlayForMediaPlayback = false
        configuration.suppressesIncrementalRendering = true
        configuration.preferences.isFraudulentWebsiteWarningEnabled = false // asks Apple about addresses; there are none here
        configuration.userContentController.add(MessageProxy(self), name: "bocal")
        let host = Bundle.main.url(forResource: "host", withExtension: "js").flatMap { try? String(contentsOf: $0, encoding: .utf8) }
        guard let host else { fatalError("host.js is missing from this build") }
        configuration.userContentController.addUserScript(WKUserScript(source: HistoryCopy.script + host, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        #if DEBUG
        SelfCheck.prepare(configuration)
        #endif

        web = WKWebView(frame: .zero, configuration: configuration)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.allowsLinkPreview = false
        web.allowsBackForwardNavigationGestures = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        // Clear of the notch, the home bar and the status bar, like Android's bars.
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            web.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor),
        ])
        paint()

        // The headphones came out, or the call that took the sound is Bocal's
        // to know about: stop, and wait for the next tap.
        NotificationCenter.default.addObserver(self, selector: #selector(routeChanged), name: AVAudioSession.routeChangeNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(interrupted), name: AVAudioSession.interruptionNotification, object: nil)

        blockTheNetwork { [weak self] in self?.web.load(URLRequest(url: BundledFiles.start)) }
        HistoryCopy.keepOutOfBackups()
    }

    /// The first moment there is a window to paint.
    override func viewIsAppearing(_ animated: Bool) {
        super.viewIsAppearing(animated)
        paint()
    }

    /// The content policy already refuses other sites. This refuses them in the engine too.
    private func blockTheNetwork(then done: @escaping () -> Void) {
        let rules = ["^https?://", "^wss?://", "^ftp://"].map { #"{"trigger":{"url-filter":"\#($0)"},"action":{"type":"block"}}"# }
        WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "no-network", encodedContentRuleList: "[\(rules.joined(separator: ","))]") { [weak self] list, error in
            guard let list else { fatalError("the network block did not compile: \(String(describing: error))") }
            self?.web.configuration.userContentController.add(list)
            done()
        }
    }

    private func paint() {
        let colour = isLight ? Self.light : Self.dark
        view.backgroundColor = colour
        web.backgroundColor = colour
        web.scrollView.backgroundColor = colour
        web.underPageBackgroundColor = colour
        // On the window, so the share sheet and alerts match too.
        view.window?.overrideUserInterfaceStyle = isLight ? .light : .dark
        setNeedsStatusBarAppearanceUpdate()
    }

    func pause() {
        UIApplication.shared.isIdleTimerDisabled = false
        web.evaluateJavaScript("window.__bocalShell && window.__bocalShell.pause()")
    }

    @objc private func routeChanged(_ note: Notification) {
        guard let raw = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt, raw == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue else { return }
        DispatchQueue.main.async { self.pause() }
    }

    @objc private func interrupted(_ note: Notification) {
        guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt, raw == AVAudioSession.InterruptionType.began.rawValue else { return }
        DispatchQueue.main.async { self.pause() }
    }

    // MARK: From the page

    fileprivate func receive(_ message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, BundledFiles.owns(message.frameInfo.request.url), let text = message.body as? String,
              let body = try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any] else { return }
        switch body["name"] as? String {
        case "theme":
            isLight = body["theme"] as? String == "light"
            UserDefaults.standard.set(isLight, forKey: "light")
            paint()
        case "keepAwake":
            UIApplication.shared.isIdleTimerDisabled = body["on"] as? Bool ?? false
        case "mirror":
            HistoryCopy.save(body["items"] as? [String: String] ?? [:])
        case "open":
            if let url = (body["url"] as? String).flatMap(URL.init(string:)), ["http", "https"].contains(url.scheme) { UIApplication.shared.open(url) }
        case "save":
            save(name: body["file"] as? String ?? "", data: Data(base64Encoded: body["base64"] as? String ?? ""))
        default: break
        }
    }

    /// The share sheet: Save to Files, or straight to a teacher.
    private func save(name: String, data: Data?) {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let last = (name as NSString).lastPathComponent
        let file = folder.appendingPathComponent(last.isEmpty || last == "/" ? "bocal-download" : last)
        let done = { [weak self] in
            try? FileManager.default.removeItem(at: folder)
            self?.web.evaluateJavaScript("window.__bocalShell.saveDone()")
        }
        do {
            guard let data else { throw CocoaError(.fileReadCorruptFile) }
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try data.write(to: file)
        } catch {
            done()
            return tell("The file could not be prepared.", "It is still in Bocal.")
        }
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.completionWithItemsHandler = { _, _, _, _ in done() }
        // On iPad the sheet needs a place to point at.
        sheet.popoverPresentationController?.sourceView = view
        sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 0, height: 0)
        sheet.popoverPresentationController?.permittedArrowDirections = []
        present(sheet, animated: true)
    }

    private func tell(_ title: String, _ message: String) {
        let alert = UIAlertController(title: title, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default))
        present(alert, animated: true)
    }
}

/// The web view keeps its message handler; this keeps that from keeping the screen.
private final class MessageProxy: NSObject, WKScriptMessageHandler {
    weak var owner: BocalViewController?
    init(_ owner: BocalViewController) { self.owner = owner }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) { owner?.receive(message) }
}

extension BocalViewController: WKNavigationDelegate, WKUIDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        decisionHandler(BundledFiles.owns(action.request.url) ? .allow : .cancel)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        UIApplication.shared.isIdleTimerDisabled = false
        webView.load(URLRequest(url: BundledFiles.start))
    }

    /// The page may ask; the system then puts its own question to the person, once.
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping @MainActor (WKPermissionDecision) -> Void) {
        decisionHandler(type == .microphone && origin.protocol == BundledFiles.scheme && origin.host == "app" ? .grant : .deny)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(alert, animated: true)
    }
}
