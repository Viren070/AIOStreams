import Foundation

/// Kept in every group, as neither the app nor its extension can tell which of them the other has too.
enum WatchNextStore {
  private static let key = "watch-next"
  private static let shared = AppGroups.all.compactMap(UserDefaults.init(suiteName:))

  static func save(_ next: WatchNext) {
    guard let list = try? JSONEncoder().encode(next) else { return }
    for defaults in shared { defaults.set(["list": list, "at": Date()] as [String: Any], forKey: key) }
  }

  static func read() -> WatchNext? {
    let saved = shared.compactMap { defaults -> (list: Data, at: Date)? in
      guard let kept = defaults.dictionary(forKey: key), let list = kept["list"] as? Data, let at = kept["at"] as? Date
      else { return nil }
      return (list, at)
    }
    guard let newest = saved.max(by: { $0.at < $1.at }) else { return nil }
    return try? JSONDecoder().decode(WatchNext.self, from: newest.list)
  }
}
