import UniformTypeIdentifiers
import WebKit

/// Віддає сторінці файли застосунку за адресою spivnyk://localhost/… Хост localhost дає сторінці
/// безпечний контекст, без якого не працюють crypto.subtle і сховища.
final class AppScheme: NSObject, WKURLSchemeHandler {
    static let name = "spivnyk"
    static let origin = "spivnyk://localhost"

    /// Файли, вибрані у вікні «Файли»: сторінка читає їх за адресою /picked/<ключ>.
    static var picked: [String: URL] = [:]

    private let root = Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true).standardizedFileURL
    private var stopped = Set<ObjectIdentifier>()

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, let file = locate(url.path) else { return fail(task) }
        let id = ObjectIdentifier(task)
        stopped.remove(id)
        DispatchQueue.global(qos: .userInitiated).async {
            let data = try? Data(contentsOf: file, options: .mappedIfSafe)
            DispatchQueue.main.async {
                // Сторінку могли перезавантажити: відповідь на зупинений запит кидає виняток.
                if self.stopped.remove(id) != nil { return }
                guard let data else { return self.fail(task) }
                let headers = [
                    "Content-Type": Self.mime(file), "Content-Length": String(data.count),
                    "Cache-Control": "no-store", "Access-Control-Allow-Origin": Self.origin,
                ]
                task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
                task.didReceive(data)
                task.didFinish()
            }
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        stopped.insert(ObjectIdentifier(task))
    }

    private func locate(_ path: String) -> URL? {
        if path.hasPrefix("/picked/") { return Self.picked[String(path.dropFirst("/picked/".count))] }
        let file = root.appendingPathComponent(path == "/" || path.isEmpty ? "index.html" : String(path.dropFirst())).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), FileManager.default.fileExists(atPath: file.path) else { return nil }
        return file
    }

    private func fail(_ task: WKURLSchemeTask) {
        task.didFailWithError(URLError(.fileDoesNotExist))
    }

    static func mime(_ file: URL) -> String {
        switch file.pathExtension.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "svg": return "image/svg+xml"
        case "webmanifest": return "application/manifest+json"
        case "lrc", "txt": return "text/plain; charset=utf-8"
        default: return UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        }
    }
}
