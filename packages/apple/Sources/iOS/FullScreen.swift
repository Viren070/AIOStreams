import UIKit

/// Hides the system's bars for a video and turns a phone that isn't unfolded on its side.
final class FullScreen: Channel {
  private let bridge: Bridge
  private weak var controller: UIViewController?
  private(set) var isOn = false

  /// An unfolded phone's screen has room for a video either way up, and iOS shrinks an app that insists on one.
  private var turns: Bool {
    guard let traits = controller?.traitCollection, UIDevice.current.userInterfaceIdiom == .phone else { return false }
    return traits.horizontalSizeClass != .regular || traits.verticalSizeClass != .regular
  }

  var orientations: UIInterfaceOrientationMask {
    turns ? (isOn ? .landscape : .allButUpsideDown) : .all
  }

  init(bridge: Bridge, controller: UIViewController) {
    self.bridge = bridge
    self.controller = controller
  }

  func take(_ type: String, _ message: Message) -> Bool {
    guard type == "fullscreen" else { return false }
    set(message.flag("value") ?? !isOn)
    return true
  }

  private func set(_ isOn: Bool) {
    if isOn != self.isOn {
      self.isOn = isOn
      controller?.setNeedsStatusBarAppearanceUpdate()
      controller?.setNeedsUpdateOfHomeIndicatorAutoHidden()
      controller?.setNeedsUpdateOfScreenEdgesDeferringSystemGestures()
      controller?.setNeedsUpdateOfSupportedInterfaceOrientations()
      if turns { turn() }
    }
    bridge.send(["type": "fullscreen", "value": isOn])
  }

  /// The system only turns the app by itself once the phone moves.
  private func turn() {
    let isHeldSideways = UIDevice.current.orientation.isLandscape
    guard isOn || !isHeldSideways else { return }
    controller?.view.window?.windowScene?.requestGeometryUpdate(
      .iOS(interfaceOrientations: isOn ? .landscape : .portrait)
    ) { AppLog.write("full screen: \($0.localizedDescription)") }
  }
}
