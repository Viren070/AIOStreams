import UIKit

final class PhonePageController: PageController {
  private lazy var fullScreen = FullScreen(bridge: bridge, controller: self)
  private lazy var screenShape = ScreenShape(bridge: bridge, controller: self)
  private lazy var levels = Levels(bridge: bridge, view: view)
  private lazy var voice = VoiceSearch(bridge: bridge)
  private lazy var backSwipe = BackSwipe(bridge: bridge, view: view)

  override var channels: [Channel] {
    super.channels + [
      fullScreen, screenShape, levels, voice, Haptics(), SavedFiles(controller: self),
      DownloadChannel(bridge: bridge, queue: .shared),
    ]
  }

  override var facts: Message {
    super.facts.merging(["voice": voice.isAvailable]) { $1 }
  }

  override func viewDidLoad() {
    super.viewDidLoad()
    backSwipe.start()
    registerForTraitChanges([UITraitHorizontalSizeClass.self, UITraitVerticalSizeClass.self]) {
      (page: PhonePageController, _) in page.setNeedsUpdateOfSupportedInterfaceOrientations()
    }
    engine.hostChanged = { DownloadQueue.shared.engineChanged(to: $0) }
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    screenShape.follow()
  }

  override func appLeft() {
    super.appLeft()
    levels.release()
    voice.cancel()
  }

  override var prefersStatusBarHidden: Bool { fullScreen.isOn }
  override var prefersHomeIndicatorAutoHidden: Bool { fullScreen.isOn }
  override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
  override var supportedInterfaceOrientations: UIInterfaceOrientationMask { fullScreen.orientations }
  /// The first swipe off the top or bottom of a video is more likely for its brightness or volume.
  override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { fullScreen.isOn ? [.top, .bottom] : [] }
}
