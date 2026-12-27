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
    private(set) var loaded = "ні"

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { loaded = "так" }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        loaded = "помилка: \(error.localizedDescription)"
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
    private var registration: Any?
    private var attempts = 0

    init() { super.init(query: "") }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    override var prefersHomeIndicatorAutoHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        Stage.shared.phone = self
        #if DEBUG
        // Для перевірки зовнішнього екрана з консолі: одразу відкриває «Приклад».
        if ProcessInfo.processInfo.arguments.contains("-demo") {
            SceneLog.start()
            Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { timer in
                self.web.evaluateJavaScript("(b => b ? (b.click(), true) : false)([...document.querySelectorAll('.poster button')].find(b => b.textContent.includes('Приклад')))") { done, _ in
                    if done as? Bool == true { timer.invalidate() }
                }
            }
        }
        #endif
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        if registration == nil { registerDisplay() }
    }

    /// З iOS 27 система не створює сцену зовнішнього екрана сама: екран треба оголосити «аксесуаром» контролера.
    /// Робимо це, коли контролер уже на екрані. Якщо телевізор підключили ще до запуску, система
    /// інколи не дає сцени з першого разу, тому перевіряємо й реєструємося знову.
    private func registerDisplay() {
        guard #available(iOS 27.0, *) else { return }
        if let old = registration as? UISceneAccessoryRegistration { unregisterSceneAccessory(old) }
        let configuration = UISceneConfiguration()
        configuration.delegateClass = TVSceneDelegate.self
        let fresh = registerSceneAccessory(UISceneAccessory.externalNonInteractive(sceneConfiguration: configuration))
        fresh.isEnabled = true
        registration = fresh
        watchDisplay()
    }

    @available(iOS 27.0, *)
    private func watchDisplay() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in
            guard let self, let current = self.registration as? UISceneAccessoryRegistration else { return }
            if current.isAvailable && !Stage.shared.displayConnected && self.view.window?.windowScene?.activationState == .foregroundActive {
                self.attempts += 1
                if self.attempts <= 5 { return self.registerDisplay() }
            } else {
                self.attempts = 0
            }
            self.watchDisplay()
        }
    }

    #if DEBUG
    var displayState: String {
        guard #available(iOS 27.0, *), let r = registration as? UISceneAccessoryRegistration else { return "нема" }
        return "доступний=\(r.isAvailable) увімкнено=\(r.isEnabled) спроб=\(attempts)"
    }
    #endif
}

final class TVController: WebController {
    /// Сторінка озвалася до телефона, отже, працює.
    var alive = false

    init() { super.init(query: "?tv=1") }

    override func viewDidLoad() {
        super.viewDidLoad()
        Stage.shared.tv = self
        view.isUserInteractionEnabled = false
        watch(after: 6)
    }

    override func load() {
        alive = false
        super.load()
    }

    /// Порожній телевізор нікому натиснути «оновити»: якщо сторінка мовчить, завантажуємо її ще раз.
    private func watch(after seconds: Double) {
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { [weak self] in
            guard let self, Stage.shared.tv === self else { return }
            if !self.alive { self.load() }
            self.watch(after: self.alive ? 10 : min(40, seconds * 2))
        }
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
        if from === tv { (tv as? TVController)?.alive = true }
        (from === tv ? phone : tv)?.emit("relay", message)
    }
}

#if DEBUG
/// Раз на три секунди записує у файл, що відбувається зі сценами: його читає ios/scripts/external-display.sh.
enum SceneLog {
    static func start() {
        let file = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("scenes.txt")
        try? Data().write(to: file)
        let began = Date()
        Timer.scheduledTimer(withTimeInterval: 3, repeats: true) { _ in
            let scenes = UIApplication.shared.connectedScenes.map { "\($0.session.role.rawValue.suffix(24)):\($0.activationState.rawValue)" }.joined(separator: " ")
            var line = "\(Int(Date().timeIntervalSince(began)))с екран=\(Stage.shared.displayConnected) реєстрація[\((Stage.shared.phone as? PhoneController)?.displayState ?? "?")] сцени[\(scenes)]"
            func write() {
                guard let h = try? FileHandle(forWritingTo: file) else { return }
                h.seekToEndOfFile()
                h.write(Data((line + "\n").utf8))
                try? h.close()
            }
            guard let tv = Stage.shared.tv else { return write() }
            line += " тв[\(tv.loaded) вікно=\(tv.view.window != nil) розмір=\(tv.view.bounds.size) адреса=\(tv.web.url?.absoluteString ?? "нема")]"
            tv.web.evaluateJavaScript("document.readyState + ' ' + document.visibilityState + ' ' + innerWidth + ' тв=' + !!document.querySelector('.tv') + ' ' + (document.querySelector('.tv')?.innerText ?? '').slice(0, 40).replace(/\\n/g, '/')") { value, error in
                line += " сторінка[\(value ?? error?.localizedDescription ?? "?")]"
                write()
            }
        }
    }
}
#endif
