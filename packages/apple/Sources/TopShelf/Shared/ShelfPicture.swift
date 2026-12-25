import CryptoKit
import Foundation

/// A change of progress, episode number or playback link doesn't change the picture.
struct ShelfPicture: Hashable {
  let title: String
  let image: URL?
  let logo: URL?

  init(_ item: WatchNext.Title) {
    title = item.title
    image = item.image
    logo = item.logo
  }

  /// Keep URLs out of filenames. A new picture needs a new URL for the Home Screen's cache.
  var name: String {
    let key = [title, image?.absoluteString ?? "", logo?.absoluteString ?? ""].joined(separator: "\0")
    return SHA256.hash(data: Data(key.utf8)).map { String(format: "%02x", $0) }.joined() + ".jpg"
  }

  static let folders = AppGroups.all.compactMap {
    FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0)?
      .appending(path: "Library/Caches/TopShelf", directoryHint: .isDirectory)
  }

  var cached: URL? {
    let file = name
    let paths = Self.folders.lazy.map { $0.appending(path: file) }
    return paths.first { FileManager.default.fileExists(atPath: $0.path) }
  }
}
