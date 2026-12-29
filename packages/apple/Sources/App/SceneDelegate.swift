import UIKit

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?
  #if os(tvOS)
    private let page = TvPageController()
  #else
    private let page = PhonePageController()
  #endif

  func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
    guard let scene = scene as? UIWindowScene else { return }
    let window = UIWindow(windowScene: scene)
    window.overrideUserInterfaceStyle = .dark
    window.rootViewController = page
    window.makeKeyAndVisible()
    self.window = window
    open(options.urlContexts)
  }

  func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
    open(contexts)
  }

  func sceneDidBecomeActive(_ scene: UIScene) {
    Crashes.inFront(true)
  }

  func sceneWillResignActive(_ scene: UIScene) {
    Crashes.inFront(false)
  }

  func sceneDidEnterBackground(_ scene: UIScene) {
    page.appLeft()
  }

  func sceneWillEnterForeground(_ scene: UIScene) {
    page.appReturned()
  }

  private func open(_ contexts: Set<UIOpenURLContext>) {
    for context in contexts { page.links.open(context.url) }
  }
}
