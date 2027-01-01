import UIKit

/// Hides the system's bars for a video and turns a phone that isn't unfolded on its side.
final class FullScreen: Channel {
  private let bridge: Bridge
  private weak var controller: UIViewController?
  private(set) var isOn = false

  /// An unfolded phone's screen has room for a video either way up, as has an app beside another, and iOS shrinks one
  /// that insists.
  private var turns: Bool {
    guard let traits = controller?.traitCollection, UIDevice.current.userInterfaceIdiom == .phone, !sharesScreen
    else { return false }
    return traits.horizontalSizeClass != .regular || traits.verticalSizeClass != .regular
  }

  private var sharesScreen: Bool {
    guard let window = controller?.view.window else { return false }
    let (own, whole) = (window.bounds.size, window.screen.bounds.size)
    // One of them can turn before the other.
    return min(own.width, own.height) < min(whole.width, whole.height)
      || max(own.width, own.height) < max(whole.width, whole.height)
  }
  private var turned: Bool?

  /// Folding, unfolding and sharing the screen change which ways up suit it.
  func follow() {
    guard turns != turned else { return }
    turned = turns
    controller?.setNeedsUpdateOfSupportedInterfaceOrientations()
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
      controller?.view.setNeedsLayout()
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
