import Foundation

/// A second copy of the settings and practice log, outside the web view's
/// storage, which the system may empty when a device runs out of room.
/// host.js sends it after each change and puts it back into empty storage.
/// Recordings are not in it. Neither copy goes into a device backup: the
/// privacy promise is that nothing leaves this device.
enum HistoryCopy {
    private static let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    private static let file = folder.appendingPathComponent("practice-history.json")

    static func save(_ items: [String: String]) {
        guard !items.isEmpty, let data = try? JSONEncoder().encode(items) else { return }
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        keepOutOfBackups()
    }

    /// Sets window.__bocalRestore for host.js, or nothing on a first run.
    static var script: String {
        guard let data = try? Data(contentsOf: file), (try? JSONDecoder().decode([String: String].self, from: data)) != nil,
              let text = String(data: data, encoding: .utf8) else { return "" }
        return "window.__bocalRestore = \(text);\n"
    }

    static func keepOutOfBackups() {
        let library = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask)[0]
        for var url in [file, library.appendingPathComponent("WebKit", isDirectory: true)] where FileManager.default.fileExists(atPath: url.path) {
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try? url.setResourceValues(values)
        }
    }

    #if DEBUG
    static func remove() { try? FileManager.default.removeItem(at: file) }
    #endif
}
