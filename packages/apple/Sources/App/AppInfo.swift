import UIKit

enum AppInfo {
  #if os(tvOS)
    static let platform = "tvos"
    static let isTv = true
  #else
    static let platform = "ios"
    static let isTv = false
  #endif

  static let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"

  static let model: String = {
    if let simulated = ProcessInfo.processInfo.environment["SIMULATOR_MODEL_IDENTIFIER"] { return simulated }
    var info = utsname()
    uname(&info)
    return withUnsafeBytes(of: &info.machine) { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }
  }()

  static var about: String {
    "AIOStreams \(version) on \(UIDevice.current.systemName) \(UIDevice.current.systemVersion), \(model)"
  }

  @MainActor static func facts(player: VideoPlayer?) -> Message {
    [
      "protocol": 2,
      "version": version,
      "platform": platform,
      "systemVersion": UIDevice.current.systemVersion,
      "tv": isTv,
      "player": ["features": player?.features ?? [], "options": player?.options ?? []] as Message,
      "renderer": ["active": true, "choice": false],
      "torrents": true,
      "usenet": true,
      "hours24": hours24,
      "device": UIDevice.current.name,
      "deviceId": UIDevice.current.identifierForVendor?.uuidString ?? "",
    ]
  }

  private static var hours24: Bool {
    DateFormatter.dateFormat(fromTemplate: "j", options: 0, locale: .current)?.contains("a") == false
  }
}
