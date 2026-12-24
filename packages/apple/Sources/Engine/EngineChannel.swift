import UIKit

/// The page's torrent and usenet streams. The system takes a suspended app's sockets, the engine's among them, so the
/// engine ends before that and opens the same streams again once the app is back, at other addresses.
@MainActor final class EngineChannel: Channel {
  /// Kept through a short look at another app.
  private static let grace: TimeInterval = 15

  private struct Stream {
    let request: Message
    /// The file the page picked from the release.
    var choice: Message?
    var stats: Message?
    /// What the page knows it by, however often it moves.
    var address: URL?
    var current: URL?
  }

  private let bridge: Bridge
  private var host: EngineHost? { didSet { hostChanged(host) } }
  private var settings: Message?
  private var streams: [String: Stream] = [:]
  private var ending: (timer: Timer, task: UIBackgroundTaskIdentifier)?

  /// Hears the page's address of a stream that moved.
  var moved: (URL) -> Void = { _ in }
  var hostChanged: (EngineHost?) -> Void = { _ in } { didSet { hostChanged(host) } }

  /// Whether the app is in front, or plays from behind.
  var isNeeded = true {
    didSet {
      if isNeeded { resume() } else if ending == nil, host != nil { endSoon() }
    }
  }

  init(bridge: Bridge) {
    self.bridge = bridge
    resume()
  }

  func take(_ type: String, _ message: Message) -> Bool {
    let id = message.text("id") ?? ""
    switch type {
    case "engine-settings": settings = message
    case "stream-open": streams[id] = Stream(request: message)
    case "stream-choose": streams[id]?.choice = message
    case "stream-stats": streams[id]?.stats = message
    case "stream-close": if id.isEmpty { streams = [:] } else { streams[id] = nil }
    default: break
    }
    return host?.send(message) ?? false
  }

  /// Where a page's address is now; nil while its stream is opened again.
  func current(_ address: URL) -> URL? {
    guard let stream = streams.values.first(where: { $0.address == address }) else { return address }
    return stream.current
  }

  func restart() {
    streams = [:]
    settings = nil
    host = nil
    resume()
  }

  private func resume() {
    if let ending {
      ending.timer.invalidate()
      UIApplication.shared.endBackgroundTask(ending.task)
      self.ending = nil
    }
    guard host == nil else { return }
    let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("engine")
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    host = EngineHost(folder: folder, profile: Self.profile) { [weak self] in self?.hear($0) }
    for message in [settings] + streams.values.map(\.request) { _ = message.flatMap { host?.send($0) } }
  }

  private func endSoon() {
    let task = UIApplication.shared.beginBackgroundTask { [weak self] in self?.end() }
    let timer = Timer.scheduledTimer(withTimeInterval: Self.grace, repeats: false) { [weak self] _ in
      MainActor.assumeIsolated { self?.end() }
    }
    ending = (timer, task)
  }

  private func end() {
    guard let ending else { return }
    ending.timer.invalidate()
    host = nil
    for id in streams.keys { streams[id]?.current = nil }
    UIApplication.shared.endBackgroundTask(ending.task)
    self.ending = nil
  }

  private func hear(_ message: Message) {
    guard let id = message.text("id"), let stream = streams[id] else { return bridge.send(message) }
    switch message.text("type") {
    case "stream-ready":
      guard let url = message.text("url").flatMap(URL.init(string:)) else { return }
      streams[id]?.current = url
      guard let address = stream.address else {
        streams[id]?.address = url
        break
      }
      if let stats = stream.stats { _ = host?.send(stats) }
      return moved(address)
    case "stream-files":
      if let choice = stream.choice {
        _ = host?.send(choice)
        return
      }
    default: break
    }
    bridge.send(message)
  }

  private static var profile: String {
    #if os(tvOS)
      ProcessInfo.processInfo.physicalMemory < 5 << 29 ? "tv" : "desktop"
    #else
      "phone"
    #endif
  }
}
