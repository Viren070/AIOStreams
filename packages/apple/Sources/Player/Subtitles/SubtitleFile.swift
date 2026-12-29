import Foundation

struct SubtitleFile {
  private static let types: Set = ["srt", "vtt", "ass", "ssa", "sup"]

  enum Refusal: LocalizedError {
    case type(String)

    var errorDescription: String? {
      switch self {
      case .type(let name): return "\(name) is not a subtitle file this app reads"
      }
    }
  }

  /// As the page gave it, which it knows the track by.
  let address: String
  let url: URL
  var title: String?
  var language: String?

  init?(_ message: Message) {
    guard let address = message.text("url"), let url = URL(pageAddress: address) else { return nil }
    self.address = address
    self.url = url
    title = message.text("title")
    language = message.text("language").flatMap { $0.isEmpty ? nil : $0 }
  }

  init(picked message: Message) throws {
    let name = message.text("name") ?? ""
    let type = (name as NSString).pathExtension.lowercased()
    guard Self.types.contains(type), let data = message.text("data").flatMap({ Data(base64Encoded: $0) }) else {
      throw Refusal.type(name)
    }
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("subtitles", isDirectory: true)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    url = folder.appendingPathComponent("\(UUID().uuidString).\(type)")
    try data.write(to: url)
    address = url.absoluteString
    title = name
  }
}
