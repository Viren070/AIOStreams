import AVKit
import AetherHost
import Combine

@MainActor final class AetherPlayer: VideoPlayer {
  weak var delegate: VideoPlayerDelegate?

  let title = "AetherEngine \(AetherEngine.version)"
  let features: [String] = {
    var features = [
      "audio", "chapters", "headers", "stats", "sendsStats", "anyFormat", "miniPlayer", "pictureInPicture",
    ]
    if #available(iOS 26, tvOS 26, *) { features.append("upscaling") }
    return features
  }()
  let options: [String] = {
    var options = ["hardware-decoding", "dolby-vision", "audio-channels", "dialogue-boost", "night-mode", "audio-delay"]
    if #available(iOS 26, tvOS 26, *) { options.append("object-audio") }
    #if os(tvOS)
      options += ["dolby-digital", "passthrough"]
    #else
      options.append("background-play")
    #endif
    return options
  }()

  /// Ten minutes, in segments of four seconds.
  private static let segmentsAhead = 150

  private let engine: AetherEngine
  private let surface = AetherPlayerView()
  private let subtitles: AetherSubtitles
  private let connection = Connection.shared
  private var settings = PlayerSettings()
  private var watching = Set<AnyCancellable>()
  private var reporting = false
  private var loading: Task<Void, Never>?
  /// The loads so far, as an answer about one can come after the next has started.
  private var loads = 0
  private var request: LoadRequest?
  private var isLoaded = false
  /// The page isn't told of the tracks coming and going meanwhile.
  private var isReopening = false
  private var hasFailed = false
  private var added: [(id: Int, file: SubtitleFile)] = []
  private var pickedSubtitle: Int?

  private(set) var state = PlayerState()
  private(set) var tracks: [PlayerTrack] = []
  private(set) var chapters: [PlayerChapter] = []

  var view: UIView { surface }
  var stats: Message { engine.stats(upscales: settings.upscales) }

  var isInPictureInPicture = false {
    didSet {
      engine.pictureInPictureActive = isInPictureInPicture
      setBackgroundPlayback()
      // The page, which draws the subtitles, isn't in the window.
      engine.setNativeSubtitleRendering(isInPictureInPicture)
    }
  }

  var playsInBackground = false {
    didSet { setBackgroundPlayback() }
  }

  /// `pictureInPictureActive` alone doesn't keep the engine going in the background.
  private func setBackgroundPlayback() {
    engine.backgroundPlaybackEnabled = playsInBackground || isInPictureInPicture
  }

  init() throws {
    engine = try AetherEngine()
    subtitles = AetherSubtitles(engine: engine)
    // Nothing else in the app plays sound, and no AVKit controller activates the session for it.
    engine.nativeAudioSessionActivationEnabled = true
    engine.deactivatesAudioSessionOnStop = true
    engine.backgroundPlaybackEnabled = false
    // Reading subtitles further ahead than the video downloads the file a second time.
    engine.maximumSubtitleAdvanceSeconds = 0
    engine.bind(view: surface)
    subtitles.feed = { [weak self] in self?.delegate?.playerFed($0) }
    subtitles.read = { [weak self] in self?.delegate?.playerReadLines($0, of: $1) }
    watch()
  }

  func load(_ request: LoadRequest) {
    added = []
    pickedSubtitle = nil
    state.videoSize = nil
    open(request) { [weak self] in
      self?.report()
      self?.delegate?.playerLoaded()
    }
  }

  func reopen(at url: URL) {
    guard var request, url != request.url || engine.needsForegroundVideoRestore else { return }
    request.url = url
    reopen(request)
  }

  private func reopen(_ request: LoadRequest) {
    var request = request
    request.startMs = state.positionMs
    let files = added.map(\.file)
    isReopening = true
    open(request, audio: state.audio.flatMap { Int32($0) }) { [weak self] in
      guard let self else { return }
      added = files.map { (self.register($0), $0) }
      keepSubtitle()
      isReopening = false
      report()
    }
  }

  private func open(_ request: LoadRequest, audio: Int32? = nil, then: @escaping () -> Void) {
    self.request = request
    loads += 1
    let load = loads
    isLoaded = false
    hasFailed = false
    subtitles.reset()
    loading?.cancel()
    loading = Task { [weak self] in
      guard let self else { return }
      do {
        try await engine.load(
          url: request.url, startPosition: request.startMs > 0 && !request.isLive ? request.startMs / 1000 : nil,
          options: loadOptions(for: request), audioSourceStreamIndex: audio)
        guard load == loads else { return }
        isLoaded = true
        if state.speed != 1 { engine.setRate(Float(state.speed)) }
        then()
        if engine.hasFirstFrameReadyForDisplay { delegate?.playerShowedPicture() }
      } catch is CancellationError {
      } catch {
        if load == loads { fail(error.localizedDescription) }
      }
    }
  }

  func stop() {
    loads += 1
    loading?.cancel()
    request = nil
    isLoaded = false
    isReopening = false
    state.videoSize = nil
    subtitles.reset()
    engine.stop()
  }

  func change(_ change: PlayerChange) {
    if let isPaused = change.isPaused {
      state.isPaused = isPaused
      if !isPaused, engine.needsForegroundVideoRestore, let request {
        reopen(request)
      } else if engine.state != .idle {
        isPaused ? engine.pause() : engine.play()
      }
    }
    if let speed = change.speed {
      state.speed = speed
      if isLoaded { engine.setRate(Float(speed)) }
    }
    if let volume = change.volume { state.volume = min(max(volume, 0), 1) }
    if let isMuted = change.isMuted { state.isMuted = isMuted }
    if change.volume != nil || change.isMuted != nil { engine.volume = state.isMuted ? 0 : Float(state.volume) }
    if let audio = change.audio.flatMap(Int.init), audio != engine.activeAudioTrackIndex { engine.selectAudioTrack(index: audio) }
    switch change.subtitle {
    case .track(let id): pick(subtitle: Int(id))
    case PlayerChange.Pick.none?: pick(subtitle: nil)
    case nil: break
    }
    changed()
  }

  func seek(toMs positionMs: Double, exact: Bool) {
    Task { await engine.seek(to: positionMs / 1000, exact: exact) }
  }

  func apply(_ settings: PlayerSettings) {
    let opensDifferently = settings.opening != self.settings.opening
    self.settings = settings
    engine.setAudioDelay(settings.audioDelayMs / 1000)
    engine.setAudioShaping(settings.shaping)
    guard opensDifferently, let request, !hasFailed, engine.state != .ended else { return }
    if isLoaded || isReopening { reopen(request) } else { load(request) }
  }

  func fit(_ fit: PictureFit) {
    engine.videoGravity = [.fit: .resizeAspect, .crop: .resizeAspectFill, .stretch: .resize][fit] ?? .resizeAspect
  }

  func addSubtitle(_ file: SubtitleFile) {
    let known = added.first { $0.file.address == file.address }?.id
    let id = known ?? register(file)
    if known == nil { added.append((id, file)) }
    pick(subtitle: id)
  }

  private func pick(subtitle id: Int?) {
    pickedSubtitle = id
    if let id { engine.selectSubtitleTrack(index: id) } else { engine.clearSubtitle() }
  }

  /// The engine loses a pick made while it opens the file again, as it does to change the audio track.
  private func keepSubtitle() {
    if isLoaded, engine.activeSubtitleTrackIndex != pickedSubtitle { pick(subtitle: pickedSubtitle) }
  }

  private func register(_ file: SubtitleFile) -> Int {
    engine.addExternalSubtitleTrack(ExternalSubtitleTrack(url: file.url, name: file.title, language: file.language)).id
  }

  func watchLines(of track: String?) {
    subtitles.watch(track.flatMap(Int.init))
  }

  func thumbnails(of url: URL, headers: [String: String]) -> ThumbnailSource {
    AetherThumbnails(url: url, headers: headers, playing: engine)
  }

  func makePictureInPicture() -> AVPictureInPictureController? {
    if let source = engine.softwarePiPSource { return source.makePictureInPictureController() }
    return engine.nativePlayerLayer.flatMap(AVPictureInPictureController.init(playerLayer:))
  }

  var pictureSource: AnyObject? { engine.softwarePiPSource ?? engine.nativePlayerLayer }

  private func loadOptions(for request: LoadRequest) -> LoadOptions {
    var options = settings.opening
    options.httpHeaders = request.headers
    options.isLive = request.isLive
    options.autoplay = !state.isPaused
    options.preferredAudioLanguages = request.audioLanguages
    options.preserveASSMarkup = true
    options.prepareNativeSubtitles = true
    options.audioDelaySeconds = settings.audioDelayMs / 1000
    options.audioShaping = settings.shaping
    // A trailer's playlist, which AVPlayer reads as well as any.
    options.nativeRemoteHLS = request.url.host == "127.0.0.1" && request.url.pathExtension == "m3u8"
    if !connection.isMetered { options.forwardBufferSegments = Self.segmentsAhead }
    #if os(tvOS)
      options.matchContentEnabled = surface.window?.avDisplayManager.isDisplayCriteriaMatchingEnabled ?? false
      // A TV goes blank as it changes modes, and a receiver silent.
      if request.isPreview {
        options.displayCriteriaOwner = .host
        options.audioBitstreamPassthroughCodecs = []
      }
    #endif
    return options
  }

  private func watch() {
    engine.objectWillChange.merge(with: engine.clock.objectWillChange)
      .sink { [weak self] in self?.changed() }
      .store(in: &watching)
    engine.seekEvents
      .sink { [weak self] event in
        if case .landed = event.outcome { self?.delegate?.playerShowedPicture() }
      }
      .store(in: &watching)
    engine.$softwarePiPSource.removeDuplicates { $0 === $1 }.dropFirst()
      .sink { [weak self] _ in self?.delegate?.playerWillChangePictureSource() }
      .store(in: &watching)
    engine.$hasFirstFrameReadyForDisplay.removeDuplicates().filter { $0 }
      .sink { [weak self] _ in
        if self?.isLoaded == true { self?.delegate?.playerShowedPicture() }
      }
      .store(in: &watching)
    engine.$state.map { $0 == .loading }.removeDuplicates().filter { !$0 }
      .sink { [weak self] _ in DispatchQueue.main.async { self?.keepSubtitle() } }
      .store(in: &watching)
    engine.$state.removeDuplicates()
      .sink { [weak self] state in
        if state == .ended { self?.delegate?.playerFinished() }
        if case .error(let reason) = state { self?.fail(reason) }
      }
      .store(in: &watching)
  }

  /// The engine tells of a change before it's made, and often of several at once.
  private func changed() {
    guard !reporting else { return }
    reporting = true
    DispatchQueue.main.async { [weak self] in
      self?.reporting = false
      self?.report()
    }
  }

  private func report() {
    guard !isReopening else {
      state.isBuffering = true
      return delegate?.playerStateChanged() ?? ()
    }
    readState()
    delegate?.playerStateChanged()
    let tracks = readTracks()
    if tracks != self.tracks {
      self.tracks = tracks
      delegate?.playerTracksChanged()
    }
    let chapters = (engine.discChapters.isEmpty ? engine.mediaChapters : engine.discChapters)
      .map { PlayerChapter(title: $0.name, startMs: $0.startSeconds * 1000) }
    if chapters != self.chapters {
      self.chapters = chapters
      delegate?.playerChaptersChanged()
    }
    subtitles.follow()
  }

  private func readState() {
    switch engine.state {
    case .playing: state.isPaused = false
    case .paused, .ended: state.isPaused = true
    default: break
    }
    switch engine.playbackPhase {
    case .loading, .rebuffering, .stalled: state.isBuffering = true
    default: state.isBuffering = false
    }
    state.isIdle = engine.state == .idle
    state.isSeeking = engine.isSeeking
    state.positionMs = (engine.currentTime * 1000).rounded()
    // The engine's buffer runs on the file's own clock.
    state.bufferedMs = engine.isLive ? nil : ((engine.bufferedPosition - engine.sourceOffset) * 1000).rounded()
    state.durationMs = engine.isLive || engine.duration <= 0 ? nil : (engine.duration * 1000).rounded()
    state.isPassthrough = !settings.passthrough.isEmpty && engine.videoRoute == .software && engine.audioDelivery == .streamCopy
    state.audio = engine.activeAudioTrackIndex.map(String.init)
    state.subtitle = engine.activeSubtitleTrackIndex.map(String.init)
    if engine.sourceVideoWidth > 0, engine.sourceVideoHeight > 0 {
      let par = engine.sourceVideoPixelAspectRatio > 0 ? engine.sourceVideoPixelAspectRatio : 1
      state.videoSize = CGSize(
        width: Double(engine.sourceVideoWidth) * par, height: Double(engine.sourceVideoHeight))
    }
    state.frameRate = engine.sourceVideoFrameRate
  }

  private func readTracks() -> [PlayerTrack] {
    engine.audioTracks.map { PlayerTrack($0, kind: .audio, url: nil) }
      + engine.subtitleTracks.map { PlayerTrack($0, kind: .subtitle, url: addressOf($0.id)) }
  }

  private func addressOf(_ track: Int) -> String? {
    added.first { $0.id == track }?.file.address
  }

  private func fail(_ reason: String) {
    guard !hasFailed else { return }
    hasFailed = true
    isReopening = false
    delegate?.playerFailed(PlayerFailure(reason: reason.replacingOccurrences(of: "Failed to load: ", with: "")))
  }
}

extension AetherEngine {
  /// What the file's own clock is ahead of the session's by.
  var sourceOffset: Double {
    let offset = sourceTime - currentTime
    // The two are read a moment apart.
    return abs(offset) < 0.25 ? 0 : offset
  }
}

extension PlayerTrack {
  fileprivate init(_ track: TrackInfo, kind: Kind, url: String?) {
    // The engine names a track without a title after its language and codec.
    let isNamed = !track.name.isEmpty && !track.name.hasSuffix("(\(track.codec))")
    self.init(
      id: String(track.id), kind: kind, title: isNamed ? track.name : nil, language: track.language,
      codec: track.codec, isDefault: track.isDefault, isForced: track.isForced, isHearingImpaired: track.isHearingImpaired,
      isVisualImpaired: track.isVisualImpaired, url: url)
  }
}

private let bitstreams: [String: [BitstreamCodec]] = [
  "ac3": [.ac3], "eac3": [.eac3], "dts": [.dts], "dts-hd": [.dts, .dtsHD], "truehd": [.trueHD],
]

extension PlayerSettings {
  /// What the engine takes only as it opens a file.
  fileprivate var opening: LoadOptions {
    var options = LoadOptions()
    options.preferredDecodePath = decodesInHardware ? .automatic : .software
    options.dolbyVisionHandling = showsDolbyVision ? .automatic : .baseLayerOnly
    options.audioBridgeMode = encodesSurround ? .surroundCompat : .lossless
    options.audioBitstreamPassthroughCodecs = Set(passthrough.flatMap { bitstreams[$0] ?? [] })
    // Without it, TrueHD is still decoded.
    options.audioBitstreamMediaClock = true
    options.objectAudioRendering = rendersObjectAudio && channelsAtMost == nil ? .render(.l714) : .off
    options.upscalesLowResolutionVideo = upscales
    options.upscaleScaler = .lineArt
    return options
  }

  fileprivate var shaping: AudioShaping {
    // Eight channels are the most the engine makes without shaping, which costs a copied track its Atmos.
    AudioShaping(
      maxChannels: channelsAtMost.flatMap { $0 < 8 ? $0 : nil }, dialogueGainDB: dialogueBoostDb,
      compressor: isNightMode ? .night : nil)
  }
}
