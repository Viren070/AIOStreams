import MediaPlayer

@MainActor final class NowPlaying {
  private static let skipSeconds = 10.0

  private let bridge: Bridge
  private let center = MPNowPlayingInfoCenter.default()
  private let commands = MPRemoteCommandCenter.shared()
  private var info: [String: Any]?
  private var artwork: (url: URL, load: Task<Void, Never>)?
  private var followed: PlayerState?

  init(bridge: Bridge) {
    self.bridge = bridge
    listen()
  }

  func show(_ item: NowPlayingItem?) {
    commands.previousTrackCommand.isEnabled = item?.hasPrevious ?? false
    commands.nextTrackCommand.isEnabled = item?.hasNext ?? false
    guard let item else {
      artwork?.load.cancel()
      artwork = nil
      info = nil
      followed = nil
      center.nowPlayingInfo = nil
      return
    }
    let picture = artwork?.url == item.artwork ? info?[MPMediaItemPropertyArtwork] : nil
    info = [
      MPMediaItemPropertyTitle: item.title,
      MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.video.rawValue,
    ]
    info?[MPMediaItemPropertyArtist] = item.subtitle
    info?[MPMediaItemPropertyArtwork] = picture
    if let url = item.artwork, artwork?.url != url { loadArtwork(url) }
    if let followed { put(followed) }
  }

  /// The system runs the clock on by itself, so only what throws it off is told.
  func follow(_ state: PlayerState) {
    let last = followed
    followed = state
    guard info != nil else { return }
    if let last, last.isPaused == state.isPaused, last.isBuffering == state.isBuffering, last.speed == state.speed,
      last.durationMs == state.durationMs, !last.isSeeking || state.isSeeking
    { return }
    put(state)
  }

  private func put(_ state: PlayerState) {
    info?[MPMediaItemPropertyPlaybackDuration] = state.durationMs.map { $0 / 1000 }
    info?[MPNowPlayingInfoPropertyIsLiveStream] = state.durationMs == nil
    info?[MPNowPlayingInfoPropertyElapsedPlaybackTime] = state.positionMs / 1000
    info?[MPNowPlayingInfoPropertyPlaybackRate] = state.isPaused || state.isBuffering ? 0 : state.speed
    info?[MPNowPlayingInfoPropertyDefaultPlaybackRate] = state.speed
    center.nowPlayingInfo = info
  }

  private func loadArtwork(_ url: URL) {
    artwork?.load.cancel()
    artwork = (url, Task { [weak self] in
      guard let (data, _) = try? await URLSession.shared.data(from: url), let image = UIImage(data: data),
        let self, !Task.isCancelled, self.info != nil
      else { return }
      self.info?[MPMediaItemPropertyArtwork] = MPMediaItemArtwork(boundsSize: image.size) { @Sendable _ in image }
      self.center.nowPlayingInfo = self.info
    })
  }

  private func listen() {
    on(commands.playCommand) { _ in ["action": "play"] }
    #if os(tvOS)
      on(commands.pauseCommand) { _ in ["action": "toggle"] }
    #else
      on(commands.pauseCommand) { _ in ["action": "pause"] }
    #endif
    on(commands.togglePlayPauseCommand) { _ in ["action": "toggle"] }
    on(commands.stopCommand) { _ in ["action": "stop"] }
    on(commands.previousTrackCommand) { _ in ["action": "previous"] }
    on(commands.nextTrackCommand) { _ in ["action": "next"] }
    commands.skipForwardCommand.preferredIntervals = [NSNumber(value: Self.skipSeconds)]
    commands.skipBackwardCommand.preferredIntervals = [NSNumber(value: Self.skipSeconds)]
    on(commands.skipForwardCommand) { Self.skip($0, by: 1) }
    on(commands.skipBackwardCommand) { Self.skip($0, by: -1) }
    on(commands.changePlaybackPositionCommand) { event in
      let seconds = (event as? MPChangePlaybackPositionCommandEvent)?.positionTime ?? 0
      return ["action": "seek", "position": seconds * 1000]
    }
  }

  /// The system may call these on any thread.
  private func on(_ command: MPRemoteCommand, key: @escaping @Sendable (MPRemoteCommandEvent) -> Message) {
    command.addTarget { @Sendable [bridge] event in
      bridge.send(["type": "media-key", "key": key(event)])
      return .success
    }
  }

  nonisolated private static func skip(_ event: MPRemoteCommandEvent, by direction: Double) -> Message {
    let seconds = (event as? MPSkipIntervalCommandEvent)?.interval ?? 10
    return ["action": "skip", "offset": direction * seconds * 1000]
  }
}
