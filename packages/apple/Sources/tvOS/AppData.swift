import Foundation

enum AppData {
  /// All but the logs, one of which is open.
  static func clear() {
    AppLog.write("clearing the app's data")
    let files = FileManager.default
    let caches = files.urls(for: .cachesDirectory, in: .userDomainMask)[0]
    let kept = (try? files.contentsOfDirectory(at: caches, includingPropertiesForKeys: nil)) ?? []
    for item in kept where item.lastPathComponent != AppLog.folder.lastPathComponent {
      do { try files.removeItem(at: item) } catch { AppLog.write("\(item.lastPathComponent) stayed: \(error)") }
    }
    Bundle.main.bundleIdentifier.map(UserDefaults.standard.removePersistentDomain)
  }
}
