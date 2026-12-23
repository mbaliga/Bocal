import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        UISceneConfiguration(name: "Main", sessionRole: session.role)
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private let bocal = BocalViewController()

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = bocal
        window.makeKeyAndVisible()
        self.window = window
        #if DEBUG
        SelfCheck.startIfAsked(in: bocal)
        #endif
    }

    // Not "will resign active": the microphone question and a glance at the
    // Control Centre do that too, and neither is leaving the app.
    func sceneDidEnterBackground(_ scene: UIScene) { bocal.pause() }
}
