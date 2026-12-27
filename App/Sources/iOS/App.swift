// BLONDA SEQ.4 – iPad och iPhone (Duo): samma sida och motor som på Mac.
import AVFoundation
import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ a: UIApplication, didFinishLaunchingWithOptions o: [UIApplication.LaunchOptionsKey: Any]?) -> Bool { true }
    func application(_ a: UIApplication, configurationForConnecting s: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let c = UISceneConfiguration(name: nil, sessionRole: s.role); c.delegateClass = SceneDelegate.self; return c
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    private let page = PageController(), midi = MidiIn()
    var window: UIWindow?
    func scene(_ s: UIScene, willConnectTo x: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let ws = s as? UIWindowScene else { return }
        window = UIWindow(windowScene: ws); window?.rootViewController = page; window?.makeKeyAndVisible()
        midi.start { [weak self] st, a, b in self?.page.host.js("window.seq4Midi&&seq4Midi(\(st),\(a),\(b))") }
        for u in options.urlContexts.map({ $0.url }) where u.pathExtension == "seq4" { page.host.open(file: u) }
    }
    func scene(_ s: UIScene, openURLContexts c: Set<UIOpenURLContext>) { for u in c.map({ $0.url }) where u.pathExtension == "seq4" { page.host.open(file: u) } }
    func sceneDidBecomeActive(_ s: UIScene) { _ = page.host.audio.start() }
}
