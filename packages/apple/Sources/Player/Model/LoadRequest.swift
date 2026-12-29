import Foundation

struct LoadRequest {
  /// As the page knows it.
  let address: URL
  var url: URL
  let headers: [String: String]
  var startMs: Double
  let isLive: Bool
  let isPreview: Bool
  let audioLanguages: [String]

  init?(_ message: Message) {
    guard let url = message.text("url").flatMap(Loopback.playable) else { return nil }
    address = url
    self.url = url
    headers = message.object("headers")?.compactMapValues { $0 as? String } ?? [:]
    startMs = message.number("startMs") ?? 0
    isLive = message.flag("live") ?? false
    isPreview = message.flag("preview") ?? false
    audioLanguages = message.list("audioLanguages") as? [String] ?? []
  }
}
