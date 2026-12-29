import UIKit

final class TvPageController: PageController {
  private static let holdSeconds = 1.0

  private let topShelf = TopShelf()

  override var channels: [Channel] {
    super.channels + [HomeScreen(), topShelf]
  }

  override func viewDidLoad() {
    super.viewDidLoad()
    let hold = UILongPressGestureRecognizer(target: self, action: #selector(playPauseHeld))
    hold.allowedPressTypes = [NSNumber(value: UIPress.PressType.playPause.rawValue)]
    hold.minimumPressDuration = Self.holdSeconds
    // Or the page would pause as the hold begins.
    hold.delaysTouchesBegan = true
    view.addGestureRecognizer(hold)
  }

  func reset() {
    restart { [engine, topShelf] in
      AppData.clear()
      topShelf.clear()
      engine.restart()
    }
  }

  @objc private func playPauseHeld(_ hold: UILongPressGestureRecognizer) {
    if hold.state == .began { present(AppMenu.controller(for: self), animated: true) }
  }
}
