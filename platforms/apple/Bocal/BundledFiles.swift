import UniformTypeIdentifiers
import WebKit

/// bocal://app/... from the app's own `web` folder, read-only. Nothing else.
final class BundledFiles: NSObject, WKURLSchemeHandler {
    static let scheme = "bocal"
    static let start = URL(string: "bocal://app/index.html")!
    static func owns(_ url: URL?) -> Bool { url?.scheme == scheme && url?.host == "app" }

    private let root = Bundle.main.bundleURL.appendingPathComponent("web", isDirectory: true).standardizedFileURL
    private static let types = [
        "html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8",
        "txt": "text/plain; charset=utf-8", "glb": "model/gltf-binary", "webp": "image/webp", "svg": "image/svg+xml", "woff2": "font/woff2",
    ]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, Self.owns(url), task.request.httpMethod == "GET" else {
            return task.didFailWithError(URLError(.unsupportedURL))
        }
        let file = root.appendingPathComponent(url.path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file, options: .mappedIfSafe) else {
            return task.didFailWithError(URLError(.fileDoesNotExist))
        }
        let type = Self.types[file.pathExtension] ?? UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        let headers = ["Content-Type": type, "Content-Length": String(data.count), "Cache-Control": "no-store"]
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {} // answered in one go; nothing to stop
}
