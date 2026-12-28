import AetherHost
import Combine
import CoreGraphics
import Foundation
import os

final class AetherThumbnails: ThumbnailSource {
  private let extractor: FrameExtractor
  private let watching: AnyCancellable

  /// Holds back while `playing` is short of data, as both read from the same server.
  @MainActor init(url: URL, headers: [String: String], playing: AetherEngine) {
    let isStalled = OSAllocatedUnfairLock(initialState: false)
    watching = playing.$isBuffering.sink { now in isStalled.withLock { $0 = now } }
    extractor = FrameExtractor(url: url, httpHeaders: headers, yieldWhile: { isStalled.withLock { $0 } })
  }

  func image(atMs positionMs: Double, width: Int) async -> CGImage? {
    await extractor.thumbnail(at: positionMs / 1000, maxWidth: width)
  }

  func close() {
    Task { [extractor] in await extractor.shutdown() }
  }
}
