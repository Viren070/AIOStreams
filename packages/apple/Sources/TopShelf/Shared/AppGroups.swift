import Foundation

enum AppGroups {
  private static let declared = "group.io.github.viren070.aiostreams"

  /// Those the app was signed with, which a tool that signs it again can name differently.
  static let all: [String] = (signed ?? provisioned ?? [declared]).filter {
    FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) != nil
  }

  /// From the signature itself, as a tool can leave the extension without a profile of its own. Security.framework has
  /// these calls on tvOS too, though not in its headers.
  private static var signed: [String]? {
    typealias Create = @convention(c) (CFAllocator?) -> Unmanaged<AnyObject>?
    typealias Copy = @convention(c) (AnyObject, CFString, UnsafeMutableRawPointer?) -> Unmanaged<AnyObject>?
    guard let security = dlopen("/System/Library/Frameworks/Security.framework/Security", RTLD_NOW),
      let create = dlsym(security, "SecTaskCreateFromSelf"),
      let copy = dlsym(security, "SecTaskCopyValueForEntitlement"),
      let task = unsafeBitCast(create, to: Create.self)(nil)?.takeRetainedValue(),
      let groups = unsafeBitCast(copy, to: Copy.self)(task, "com.apple.security.application-groups" as CFString, nil)
    else { return nil }
    return groups.takeRetainedValue() as? [String]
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
