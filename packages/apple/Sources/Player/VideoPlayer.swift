import AVKit

@MainActor protocol VideoPlayer: AnyObject {
  var delegate: VideoPlayerDelegate? { get set }

  var title: String { get }
  /// As the web app's `PlayerFeature` and `PlayerOption` name them.
  var features: [String] { get }
  var options: [String] { get }

  var view: UIView { get }
  var state: PlayerState { get }
  var tracks: [PlayerTrack] { get }
  var chapters: [PlayerChapter] { get }
  var stats: Message { get }

  func load(_ request: LoadRequest)
  /// Goes on where it was, at the address the file has now, if the player had to let go of it.
  func reopen(at url: URL)
  func stop()
  func change(_ change: PlayerChange)
  /// Not `exact`, a keyframe nearby will do.
  func seek(toMs positionMs: Double, exact: Bool)
  func apply(_ settings: PlayerSettings)
  func fit(_ fit: PictureFit)

  func addSubtitle(_ file: SubtitleFile)
  /// Tells when another track's lines show without showing them, or stops for nil.
  func watchLines(of track: String?)

  func thumbnails(of url: URL, headers: [String: String]) -> ThumbnailSource

  /// Nil while what plays can't move to the small window.
  func makePictureInPicture() -> AVPictureInPictureController?
  /// What `makePictureInPicture` makes its controller from.
  var pictureSource: AnyObject? { get }
  var isInPictureInPicture: Bool { get set }
  var playsInBackground: Bool { get set }
}

/// Hears everything on the main thread.
@MainActor protocol VideoPlayerDelegate: AnyObject {
  func playerStateChanged()
  func playerTracksChanged()
  func playerChaptersChanged()
  func playerLoaded()
  /// The first picture after a load or a seek.
  func playerShowedPicture()
  /// Before a `pictureSource` goes that a controller made from it can't outlive.
  func playerWillChangePictureSource()
  func playerFinished()
  func playerFailed(_ failure: PlayerFailure)
  func playerFed(_ feed: SubtitleFeed)
  func playerReadLines(_ lines: [SubtitleSpan], of track: String)
}
