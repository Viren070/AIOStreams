import Foundation

extension URL {
  /// The page names a file on the device by its path.
  init?(pageAddress: String) {
    if pageAddress.hasPrefix("/") { self.init(fileURLWithPath: pageAddress) } else { self.init(string: pageAddress) }
  }
}
