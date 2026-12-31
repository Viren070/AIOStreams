final class AppChannel: Channel {
  private let bridge: Bridge
  private let player: VideoPlayer?

  init(bridge: Bridge, player: VideoPlayer?) {
    self.bridge = bridge
    self.player = player
  }

  func take(_ type: String, _ message: Message) -> Bool {
    switch type {
    case "app-info":
      bridge.send([
        "type": "app-info", "app": AppInfo.version, "platform": AppInfo.platform, "mpv": Json.null, "ffmpeg": Json.null,
        "player": player?.title ?? Json.null, "engine": EngineHost.version,
      ])
    case "update-check":
      bridge.send([
        "type": "update-state", "state": "off", "channel": Json.null, "version": Json.null, "error": Json.null,
      ])
    default:
      return false
    }
    return true
  }
}
