import Foundation

final class Links: Channel {
  private let bridge: Bridge
  private var waiting: [URL] = []
  private var isReady = false

  init(bridge: Bridge) {
    self.bridge = bridge
  }

  func open(_ url: URL) {
    if isReady { bridge.send(["type": "link", "url": url.absoluteString]) } else { waiting.append(url) }
  }

  func take(_ type: String, _ message: Message) -> Bool {
    guard type == "links-ready" else { return false }
    isReady = true
    let urls = waiting
    waiting = []
    urls.forEach(open)
    return true
  }
}
