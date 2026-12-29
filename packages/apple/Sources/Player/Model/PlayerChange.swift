struct PlayerChange {
  enum Pick {
    case none
    case track(String)
  }

  var isPaused: Bool?
  var speed: Double?
  var volume: Double?
  var isMuted: Bool?
  var audio: String?
  var subtitle: Pick?

  init(_ message: Message) {
    isPaused = message.flag("paused")
    speed = message.number("speed")
    volume = message.number("volume")
    isMuted = message.flag("muted")
    audio = message.text("audio")
    if let subtitle = message["subtitle"] { self.subtitle = (subtitle as? String).map(Pick.track) ?? Pick.none }
  }

  init(isPaused: Bool) {
    self.isPaused = isPaused
  }
}
