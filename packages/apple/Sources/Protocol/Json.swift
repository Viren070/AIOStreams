import Foundation

enum Json {
  static let null = NSNull()

  static func read(_ text: String) -> Message? {
    guard let data = text.data(using: .utf8) else { return nil }
    return (try? JSONSerialization.jsonObject(with: data)) as? Message
  }

  static func read(file: URL) -> Any? {
    guard let data = try? Data(contentsOf: file) else { return nil }
    return try? JSONSerialization.jsonObject(with: data)
  }

  static func write(_ value: Any) -> String {
    // In an array, as a string or a number alone is no valid object, and writing an invalid one throws an exception.
    guard JSONSerialization.isValidJSONObject([value]),
      let data = try? JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed, .withoutEscapingSlashes])
    else { return "null" }
    return String(decoding: data, as: UTF8.self)
  }
}
