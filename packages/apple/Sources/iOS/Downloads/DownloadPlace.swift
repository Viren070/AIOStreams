import Foundation

struct DownloadPlace: Hashable {
  static let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]

  private static let types: Set = [
    "mkv", "mp4", "m4v", "avi", "mov", "webm", "ts", "m2ts", "wmv", "flv", "mpg", "mpeg", "ogv", "3gp", "srt", "vtt",
    "ass", "ssa", "sub", "sup", "idx", "ttml", "jpg", "jpeg", "png", "webp", "avif", "json",
  ]

  let path: String

  var url: URL { Self.folder.appendingPathComponent(path) }
  var part: URL { url.appendingPathExtension("part") }
  var exists: Bool { FileManager.default.fileExists(atPath: url.path) }

  init(_ path: String) throws {
    for name in path.components(separatedBy: "/") {
      let isUsable = !name.isEmpty && name != "." && name != ".." && name.utf8.count <= 200
        && !name.unicodeScalars.contains { $0.properties.generalCategory == .control || "<>:\"\\|?*".unicodeScalars.contains($0) }
      guard isUsable else { throw DownloadRefusal("\(name) is not a usable name") }
    }
    guard Self.types.contains((path as NSString).pathExtension.lowercased()) else {
      throw DownloadRefusal("\(path) is not a media file")
    }
    self.path = path
  }

  func makeFolder() throws {
    try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
  }

  func remove() {
    let files = FileManager.default
    try? files.removeItem(at: url)
    try? files.removeItem(at: part)
    var folder = url.deletingLastPathComponent()
    while folder.path != Self.folder.path, (try? files.contentsOfDirectory(atPath: folder.path))?.isEmpty == true {
      try? files.removeItem(at: folder)
      folder.deleteLastPathComponent()
    }
  }
}
