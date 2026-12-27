import UIKit
import WebKit

/// Спільне для iPhone й телевізора: сторінка застосунку в WKWebView з містком.
class WebController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private(set) var web: WKWebView!
    private let query: String

    init(query: String) {
        self.query = query
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError() }

    override func loadView() {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(AppScheme(), forURLScheme: AppScheme.name)
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.userContentController.addScriptMessageHandler(Bridge(owner: self), contentWorld: .page, name: "spivnyk")
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = UIColor(red: 0.08, green: 0.094, blue: 0.102, alpha: 1)
        web.scrollView.backgroundColor = web.backgroundColor
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.scrollView.isScrollEnabled = false
        web.allowsLinkPreview = false
        #if DEBUG
        web.isInspectable = true
        #endif
        view = web
    }

    /// Вантажимо, коли розмір і безпечні поля вже відомі: інакше перший кадр малюється під годинником.
    override func viewIsAppearing(_ animated: Bool) {
        super.viewIsAppearing(animated)
        if web.url == nil { load() }
    }

    func load() {
        web.load(URLRequest(url: URL(string: "\(AppScheme.origin)/\(query)")!))
    }

    /// Подія для сторінки: src/ios/native.ts слухає spivnyk-<name>.
    func emit(_ name: String, _ detail: Any) {
        web.callAsyncJavaScript("window.dispatchEvent(new CustomEvent('spivnyk-' + name, { detail }))",
                                arguments: ["name": name, "detail": detail], in: nil, in: .page, completionHandler: nil)
    }

    // MARK: навігація

    #if DEBUG
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        NSLog("СЦЕНА %@: сторінку завантажено, розмір %@", String(describing: type(of: self)), NSCoder.string(for: webView.bounds.size))
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        NSLog("СЦЕНА %@: помилка %@", String(describing: type(of: self)), error.localizedDescription)
    }
    #endif

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if url.scheme == AppScheme.name || url.scheme == "blob" || url.scheme == "about" { return decisionHandler(.allow) }
        // Чужі сторінки — лише в Safari, щоб вони ніколи не дісталися до містка.
        if url.scheme == "https" { UIApplication.shared.open(url) }
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, url.scheme == "https" { UIApplication.shared.open(url) }
        return nil
    }

    /// iOS забрала пам'ять у сторінки: піднімаємо її знову, а не лишаємо порожній екран.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        load()
    }
}

final class PhoneController: WebController {
    private var accessory: Any?

    init() { super.init(query: "") }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    override var prefersHomeIndicatorAutoHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        Stage.shared.phone = self
        registerDisplay()
        #if DEBUG
        // Для перевірки зовнішнього екрана з консолі: одразу відкриває «Приклад».
        if ProcessInfo.processInfo.arguments.contains("-demo") {
            Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { timer in
                self.web.evaluateJavaScript("(b => b ? (b.click(), true) : false)([...document.querySelectorAll('.poster button')].find(b => b.textContent.includes('Приклад')))") { done, _ in
                    if done as? Bool == true { timer.invalidate() }
                }
            }
        }
        #endif
    }

    /// З iOS 27 система не створює сцену зовнішнього екрана сама: екран треба оголосити «аксесуаром» контролера.
    private func registerDisplay() {
        guard #available(iOS 27.0, *) else { return }
        let configuration = UISceneConfiguration()
        configuration.delegateClass = TVSceneDelegate.self
        accessory = registerSceneAccessory(UISceneAccessory.externalNonInteractive(sceneConfiguration: configuration))
    }
}

final class TVController: WebController {
    init() { super.init(query: "?tv=1") }

    override func viewDidLoad() {
        super.viewDidLoad()
        Stage.shared.tv = self
        view.isUserInteractionEnabled = false
    }
}

/// Хто зараз на сцені: iPhone завжди, телевізор — коли підключений.
final class Stage {
    static let shared = Stage()
    weak var phone: WebController?
    weak var tv: WebController?
    private(set) var displayConnected = false
    private var wantsAwake = false

    func setDisplay(_ on: Bool) {
        displayConnected = on
        phone?.emit("display", ["connected": on])
        paintAwake()
    }

    func setAwake(_ on: Bool) {
        wantsAwake = on
        paintAwake()
    }

    /// Заблокований iPhone обриває трансляцію, тож із телевізором екран не гасне.
    private func paintAwake() {
        UIApplication.shared.isIdleTimerDisabled = wantsAwake || displayConnected
    }

    func relay(_ message: Any, from: WebController?) {
        (from === tv ? phone : tv)?.emit("relay", message)
    }
}
