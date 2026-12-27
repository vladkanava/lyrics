import AuthenticationServices
import UIKit
import UniformTypeIdentifiers
import WebKit

/// Те, чого сторінка не може сама. Імена й аргументи описано в src/ios/native.ts.
final class Bridge: NSObject, WKScriptMessageHandlerWithReply, ASWebAuthenticationPresentationContextProviding, UIDocumentPickerDelegate {
    static let callbackScheme = "com.vladkanava.lyrics"
    private static let authorize = "https://accounts.spotify.com/authorize?"
    private static let token = URL(string: "https://accounts.spotify.com/api/token")!

    private weak var owner: WebController?
    private var session: ASWebAuthenticationSession?
    private var picking: ((Any?, String?) -> Void)?

    init(owner: WebController) { self.owner = owner }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping @MainActor (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == AppScheme.name,
              let body = message.body as? [String: Any], let name = body["name"] as? String else { return replyHandler(nil, "denied") }
        let args = body["args"] as? [String: Any] ?? [:]
        let text = args["text"] as? String ?? ""
        switch name {
        case "relay":
            if let m = args["message"] { Stage.shared.relay(m, from: owner) }
            replyHandler(NSNull(), nil)
        case "display": replyHandler(["connected": Stage.shared.displayConnected], nil)
        case "awake":
            Stage.shared.setAwake(args["on"] as? Bool ?? false)
            replyHandler(NSNull(), nil)
        case "copy":
            UIPasteboard.general.string = text
            replyHandler(NSNull(), nil)
        case "auth": auth(args["url"] as? String ?? "", replyHandler)
        case "token": exchange(args["body"] as? String ?? "", replyHandler)
        case "share": share(args["name"] as? String ?? "file.txt", text, replyHandler)
        case "pick": pick(args["multiple"] as? Bool ?? false, replyHandler)
        case "backup":
            do {
                try Data(text.utf8).write(to: Self.backupFile(), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
                replyHandler(NSNull(), nil)
            } catch { replyHandler(nil, error.localizedDescription) }
        case "restore":
            let saved = (try? Self.backupFile()).flatMap { try? String(contentsOf: $0, encoding: .utf8) }
            replyHandler(saved ?? NSNull(), nil)
        default: replyHandler(nil, "unknown: \(name)")
        }
    }

    static func backupFile() throws -> URL {
        try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            .appendingPathComponent("spivnyk-backup.json")
    }

    // MARK: Spotify

    private func auth(_ address: String, _ reply: @escaping (Any?, String?) -> Void) {
        guard address.hasPrefix(Self.authorize), let url = URL(string: address) else { return reply(nil, "bad url") }
        let session = ASWebAuthenticationSession(url: url, callbackURLScheme: Self.callbackScheme) { back, error in
            DispatchQueue.main.async {
                self.session = nil
                if let back { return reply(back.absoluteString, nil) }
                let cancelled = (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin
                reply(nil, cancelled ? "cancel" : (error?.localizedDescription ?? "failed"))
            }
        }
        session.presentationContextProvider = self
        self.session = session
        if !session.start() {
            self.session = nil
            reply(nil, "failed")
        }
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        owner?.view.window ?? ASPresentationAnchor()
    }

    private func exchange(_ form: String, _ reply: @escaping (Any?, String?) -> Void) {
        var request = URLRequest(url: Self.token, timeoutInterval: 15)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data(form.utf8)
        URLSession(configuration: .ephemeral).dataTask(with: request) { data, response, error in
            DispatchQueue.main.async {
                guard let http = response as? HTTPURLResponse else { return reply(nil, error?.localizedDescription ?? "network") }
                reply(["status": http.statusCode, "text": String(decoding: data ?? Data(), as: UTF8.self)], nil)
            }
        }.resume()
    }

    // MARK: файли

    private func share(_ name: String, _ text: String, _ reply: @escaping (Any?, String?) -> Void) {
        let safe = name.components(separatedBy: CharacterSet(charactersIn: "/\\:")).joined(separator: " ")
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(safe)
        do { try Data(text.utf8).write(to: file, options: .atomic) } catch { return reply(nil, error.localizedDescription) }
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = owner?.view
        sheet.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: file) }
        owner?.present(sheet, animated: true)
        reply(NSNull(), nil)
    }

    private func pick(_ multiple: Bool, _ reply: @escaping (Any?, String?) -> Void) {
        picking?([Any](), nil)
        picking = reply
        // iOS не знає типу .lrc, тому показуємо всі файли; зайві відсіє сторінка.
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.item], asCopy: true)
        picker.allowsMultipleSelection = multiple
        picker.delegate = self
        owner?.present(picker, animated: true)
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        AppScheme.picked.removeAll()
        let list: [[String: Any]] = urls.map { file in
            let key = UUID().uuidString
            AppScheme.picked[key] = file
            return ["name": file.lastPathComponent, "type": AppScheme.mime(file), "url": "/picked/\(key)"]
        }
        picking?(list, nil)
        picking = nil
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        picking?([Any](), nil)
        picking = nil
    }
}
