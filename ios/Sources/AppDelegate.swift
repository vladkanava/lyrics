import AVFAudio
import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Лише категорія, без активації: музика у Spotify не переривається, а власні файли грають і в беззвучному режимі.
        try? AVAudioSession.sharedInstance().setCategory(.playback)
        return true
    }

    /// iPhone отримує звичайну сцену, телевізор — свою. В iOS 26 і старіших система сама просить тут сцену
    /// для зовнішнього екрана; в iOS 27 її дає `UISceneAccessory` (див. PhoneController).
    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: nil, sessionRole: session.role)
        config.delegateClass = session.role == .windowExternalDisplayNonInteractive ? TVSceneDelegate.self : PhoneSceneDelegate.self
        return config
    }
}

final class PhoneSceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = PhoneController()
        window.makeKeyAndVisible()
        self.window = window
    }
}

/// Сцена телевізора: повноекранна лірика без кнопок, а не дзеркало iPhone.
final class TVSceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = TVController()
        window.isHidden = false
        self.window = window
        Stage.shared.setDisplay(true)
        #if DEBUG
        NSLog("СЦЕНА телевізора: підключено")
        #endif
    }

    func sceneDidDisconnect(_ scene: UIScene) {
        window?.rootViewController = nil
        window = nil
        Stage.shared.setDisplay(false)
        #if DEBUG
        NSLog("СЦЕНА телевізора: відключено")
        #endif
    }
}
