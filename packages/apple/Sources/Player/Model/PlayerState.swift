import Foundation

struct PlayerState: Equatable {
  var positionMs = 0.0
  var bufferedMs: Double?
  var durationMs: Double?
  var isPaused = true
  var isBuffering = false
  var isSeeking = false
  var isIdle = true
  var speed = 1.0
  /// Up to 1.
  var volume = 1.0
  var isMuted = false
  var isPassthrough = false
  var audio: String?
  var subtitle: String?
  var videoSize: CGSize?
  var frameRate: Double?

  /// What changed since `last`, or all of it; nil when the page need not know.
  func message(since last: PlayerState?) -> Message? {
    var message: Message = [:]
    func put<T: Equatable>(_ name: String, _ field: KeyPath<PlayerState, T>, _ value: Any?) {
      if last?[keyPath: field] != self[keyPath: field] { message[name] = value ?? Json.null }
    }
    put("positionMs", \.positionMs, positionMs)
    if let bufferedMs, last?.bufferedMs != bufferedMs {
      message["buffered"] = [["startMs": min(positionMs, bufferedMs), "endMs": bufferedMs]]
    }
    if let durationMs { put("durationMs", \.durationMs, durationMs) }
    put("paused", \.isPaused, isPaused)
    put("buffering", \.isBuffering, isBuffering)
    put("seeking", \.isSeeking, isSeeking)
    put("idle", \.isIdle, isIdle)
    put("speed", \.speed, speed)
    put("volume", \.volume, volume)
    put("muted", \.isMuted, isMuted)
    put("passthrough", \.isPassthrough, isPassthrough)
    put("audio", \.audio, audio)
    put("subtitle", \.subtitle, subtitle)
    if let videoSize {
      put("videoWidth", \.videoSize, videoSize.width)
      put("videoHeight", \.videoSize, videoSize.height)
    }
    if let frameRate { put("frameRate", \.frameRate, frameRate) }
    if message.isEmpty { return nil }
    message["type"] = "player-state"
    return message
  }

  func isOnlyLater(than last: PlayerState) -> Bool {
    var still = self
    still.positionMs = last.positionMs
    still.bufferedMs = last.bufferedMs
    return still == last
  }
}
