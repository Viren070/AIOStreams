import UIKit

@MainActor final class PlayerChannel: Channel {
  private static let tick: TimeInterval = 0.25

  private let player: VideoPlayer
  private let bridge: Bridge
  private let engine: EngineChannel
  private let stage: PlayerStage
  private let nowPlaying: NowPlaying
  private let pictureInPicture: PictureInPicture
  private lazy var thumbnails = Thumbnails(bridge: bridge) { [player, engine] in
    player.thumbnails(of: engine.current($0) ?? $0, headers: $1)
  }
  private var loaded: LoadRequest?
  private var isAppInFront = true
  private var sent: PlayerState?
  private var sentAt = Date.distantPast

  init(player: VideoPlayer, bridge: Bridge, engine: EngineChannel, stage: PlayerStage) {
    self.player = player
    self.bridge = bridge
    self.engine = engine
    self.stage = stage
    nowPlaying = NowPlaying(bridge: bridge)
    pictureInPicture = PictureInPicture(player: player, bridge: bridge)
    player.delegate = self
    engine.moved = { [weak self] in self?.reopen(moved: $0) }
  }

  func stageResized() {
    stage.place()
  }

  func appLeft() {
    isAppInFront = false
    if !playsAway { player.change(PlayerChange(isPaused: true)) }
    engine.isNeeded = playsAway
  }

  func appReturned() {
    isAppInFront = true
    engine.isNeeded = true
    // A stream still on its way back reopens the player as it's there.
    if let url = loaded.flatMap({ engine.current($0.address) }) { player.reopen(at: url) }
  }

  /// Heard or seen while another app is in front.
  private var playsAway: Bool {
    player.isInPictureInPicture || (player.playsInBackground && !player.state.isPaused)
  }

  private func reopen(moved address: URL) {
    thumbnails.close()
    if loaded?.address == address, let url = engine.current(address) { player.reopen(at: url) }
  }

  func take(_ type: String, _ message: Message) -> Bool {
    switch type {
    case "player-load": load(message)
    case "player-stop": stop()
    case "player-set": player.change(PlayerChange(message))
    case "player-seek":
      if let positionMs = message.number("positionMs") {
        player.seek(toMs: positionMs, exact: (message.number("snapMs") ?? 0) == 0)
      }
    case "player-settings": player.apply(PlayerSettings(message))
    case "player-style":
      if let fit = message.text("fit").flatMap(PictureFit.init) { player.fit(fit) }
    case "player-frame": stage.frame(message.object("frame"))
    case "player-sync": sync()
    case "player-thumbnail": thumbnails.take(message)
    case "player-stats": sendStats()
    case "player-subtitle-add": SubtitleFile(message).map(player.addSubtitle)
    case "subtitle-file": addPicked(message)
    case "player-subtitle-lines": player.watchLines(of: message.text("track"))
    case "player-subtitle-index":
      bridge.send(["type": "player-subtitle-index", "tracks": Json.null])
    case "now-playing":
      let item = message.object("item").flatMap(NowPlayingItem.init)
      nowPlaying.show(item)
      player.playsInBackground = item?.playsInBackground ?? false
      pictureInPicture.startsOnLeaving = item?.startsPictureInPicture ?? false
    case "pip": pictureInPicture.toggle()
    default: return false
    }
    return true
  }

  private func load(_ message: Message) {
    guard var request = LoadRequest(message) else {
      return playerFailed(PlayerFailure(reason: "the address can't be opened"))
    }
    // Its address can hold a key.
    AppLog.write("player: loading from \(request.url.host ?? "a file")\(request.isLive ? ", live" : "")")
    request.url = engine.current(request.address) ?? request.address
    loaded = request
    stage.show(player.view)
    player.load(request)
  }

  func close() {
    stop()
    nowPlaying.show(nil)
  }

  private func stop() {
    // The hole in the page goes first, as a player can take a while to close.
    stage.clear()
    thumbnails.close()
    pictureInPicture.stop()
    loaded = nil
    player.stop()
  }

  private func addPicked(_ message: Message) {
    do { player.addSubtitle(try SubtitleFile(picked: message)) } catch {
      bridge.send(["type": "error", "message": error.localizedDescription])
    }
  }

  private func sync() {
    sent = nil
    playerStateChanged()
    playerTracksChanged()
    playerChaptersChanged()
  }

  private func sendStats() {
    bridge.send([
      "type": "player-stats", "stats": player.stats, "cpuMs": AppUsage.cpuMs,
      "atMs": Date().timeIntervalSince1970 * 1000,
    ])
  }

  private func event(_ name: String) {
    bridge.send(["type": "player-event", "name": name])
  }
}

extension PlayerChannel: VideoPlayerDelegate {
  func playerStateChanged() {
    let state = player.state
    if let sent, state.isOnlyLater(than: sent), sentAt.timeIntervalSinceNow > -Self.tick { return }
    guard let message = state.message(since: sent) else { return }
    bridge.send(message)
    nowPlaying.follow(state)
    sent = state
    sentAt = Date()
    if !isAppInFront { engine.isNeeded = playsAway }
    UIApplication.shared.isIdleTimerDisabled = !state.isPaused && !state.isIdle
  }

  func playerTracksChanged() {
    bridge.send(["type": "player-tracks", "tracks": player.tracks.map(\.message)])
  }

  func playerChaptersChanged() {
    bridge.send(["type": "player-chapters", "chapters": player.chapters.map(\.message)])
  }

  func playerLoaded() {
    let audio = player.tracks.filter { $0.kind == .audio }.map { "\($0.language ?? "?") \($0.codec ?? "?")" }
    let subtitles = player.tracks.filter { $0.kind == .subtitle }.map { $0.language ?? "?" }
    AppLog.write("player: loaded, audio [\(audio.joined(separator: ", "))], subtitles [\(subtitles.joined(separator: ", "))]")
    event("loaded")
  }

  func playerShowedPicture() {
    pictureInPicture.prepare()
    event("restart")
  }

  func playerWillChangePictureSource() {
    pictureInPicture.stop()
  }

  func playerFinished() {
    bridge.send(["type": "player-ended", "reason": "eof", "error": Json.null])
  }

  func playerFailed(_ failure: PlayerFailure) {
    AppLog.write("player: failed: \(failure.reason)")
    bridge.send(failure.message)
  }

  func playerFed(_ feed: SubtitleFeed) {
    bridge.send(feed.message)
  }

  func playerReadLines(_ lines: [SubtitleSpan], of track: String) {
    bridge.send(["type": "player-subtitle-lines", "track": track, "lines": lines.map(\.message)])
  }
}
