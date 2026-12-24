import Foundation

enum AppGroups {
  private static let declared = "group.io.github.viren070.aiostreams"

  /// Those the app was signed with, which a tool that signs it again can name differently.
  static let all: [String] = (provisioned ?? [declared]).filter {
    FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) != nil
  }

  /// From a signed message around a property list, which a build from the App Store doesn't have.
  private static var provisioned: [String]? {
    guard let file = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
      let data = try? Data(contentsOf: file),
      let start = data.range(of: Data("<?xml".utf8)),
      let end = data.range(of: Data("</plist>".utf8), in: start.lowerBound..<data.endIndex),
      let profile = try? PropertyListSerialization.propertyList(
        from: data[start.lowerBound..<end.upperBound], format: nil) as? [String: Any]
    else { return nil }
    let entitlements = profile["Entitlements"] as? [String: Any]
    return entitlements?["com.apple.security.application-groups"] as? [String]
  }
}
