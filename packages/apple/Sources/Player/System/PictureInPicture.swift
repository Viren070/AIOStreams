import AVKit

@MainActor final class PictureInPicture: NSObject {
  private let player: VideoPlayer
  private let bridge: Bridge
  private var controller: AVPictureInPictureController?
  private weak var source: AnyObject?

  var startsOnLeaving = false {
    didSet { follow() }
  }

  init(player: VideoPlayer, bridge: Bridge) {
    self.player = player
    self.bridge = bridge
  }

  /// Once there's a picture, and again only for another source: AVKit keeps a controller's state on its layer.
  func prepare() {
    let source = player.pictureSource
    guard !player.isInPictureInPicture, controller == nil || source !== self.source else { return }
    controller?.delegate = nil
    controller = player.makePictureInPicture()
    self.source = source
    controller?.delegate = self
    follow()
  }

  func toggle() {
    guard let controller else { return tell(false) }
    if controller.isPictureInPictureActive { controller.stopPictureInPicture() } else { controller.startPictureInPicture() }
  }

  func stop() {
    controller?.delegate = nil
    controller?.stopPictureInPicture()
    controller = nil
    if player.isInPictureInPicture { tell(false) }
  }

  private func follow() {
    #if os(iOS)
      controller?.canStartPictureInPictureAutomaticallyFromInline = startsOnLeaving
    #endif
  }

  private func tell(_ isShown: Bool) {
    player.isInPictureInPicture = isShown
    bridge.send(["type": "pip", "value": isShown])
  }
}

extension PictureInPicture: @preconcurrency AVPictureInPictureControllerDelegate {
  func pictureInPictureControllerWillStartPictureInPicture(_ controller: AVPictureInPictureController) {
    tell(true)
  }

  func pictureInPictureController(
    _ controller: AVPictureInPictureController, failedToStartPictureInPictureWithError error: Error
  ) {
    AppLog.write("picture in picture: \(error.localizedDescription)")
    tell(false)
  }

  func pictureInPictureControllerDidStopPictureInPicture(_ controller: AVPictureInPictureController) {
    tell(false)
  }

  func pictureInPictureController(
    _ controller: AVPictureInPictureController,
    restoreUserInterfaceForPictureInPictureStopWithCompletionHandler done: @escaping (Bool) -> Void
  ) {
    done(true)
  }
}
