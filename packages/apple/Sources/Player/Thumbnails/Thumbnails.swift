import UIKit

/// Answers the page's asks for seek bar pictures, only ever working on the newest.
@MainActor final class Thumbnails {
  private static let width = 384
  private static let quality = 0.7

  private let bridge: Bridge
  private let open: (URL, [String: String]) -> ThumbnailSource
  private var source: (url: String, pictures: ThumbnailSource)?
  private var wanted: Double?
  private var work: Task<Void, Never>?

  init(bridge: Bridge, open: @escaping (URL, [String: String]) -> ThumbnailSource) {
    self.bridge = bridge
    self.open = open
  }

  func take(_ message: Message) {
    guard let url = message.text("url"), let address = URL(pageAddress: url) else { return }
    if source?.url != url {
      close()
      source = (url, open(address, message.object("headers")?.compactMapValues { $0 as? String } ?? [:]))
    }
    // Without a position the page only says it may ask soon.
    guard let positionMs = message.number("positionMs") else { return }
    wanted = positionMs
    if work == nil { work = Task { [weak self] in await self?.run() } }
  }

  func close() {
    wanted = nil
    work?.cancel()
    work = nil
    source?.pictures.close()
    source = nil
  }

  private func run() async {
    while let positionMs = wanted, let (url, pictures) = source {
      wanted = nil
      let image = await pictures.image(atMs: positionMs, width: Self.width)
      if Task.isCancelled { return }
      guard let jpeg = image.flatMap({ UIImage(cgImage: $0).jpegData(compressionQuality: Self.quality) }) else { continue }
      bridge.send([
        "type": "player-thumbnail", "url": url, "positionMs": positionMs,
        "src": "data:image/jpeg;base64," + jpeg.base64EncodedString(),
      ])
    }
    work = nil
  }
}
