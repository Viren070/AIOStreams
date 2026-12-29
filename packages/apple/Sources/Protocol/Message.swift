import Foundation

typealias Message = [String: Any]

extension Dictionary where Key == String, Value == Any {
  func text(_ key: String) -> String? { self[key] as? String }

  func number(_ key: String) -> Double? {
    guard let number = self[key] as? NSNumber, !number.isFlag else { return nil }
    return number.doubleValue
  }

  func flag(_ key: String) -> Bool? {
    guard let number = self[key] as? NSNumber, number.isFlag else { return nil }
    return number.boolValue
  }

  func object(_ key: String) -> Message? { self[key] as? Message }

  func list(_ key: String) -> [Any]? { self[key] as? [Any] }
}

extension NSNumber {
  /// JSON's true and false read as numbers too.
  fileprivate var isFlag: Bool { CFGetTypeID(self) == CFBooleanGetTypeID() }
}
