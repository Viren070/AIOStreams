import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
  func application(
    _ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    // Writing to a socket the other side closed would end the app.
    signal(SIGPIPE, SIG_IGN)
    AppLog.start()
    Crashes.start(about: AppInfo.about)
    AppLog.write("starting \(AppInfo.about)")
    return true
  }

  #if os(iOS)
    func application(
      _ application: UIApplication, handleEventsForBackgroundURLSession identifier: String,
      completionHandler: @escaping () -> Void
    ) {
      DownloadQueue.shared.web.catchUp(identifier, completionHandler)
    }
  #endif
}
