import UIKit

/// Hides the system's bars for a video and turns a phone on its side.
final class FullScreen: Channel {
  private let bridge: Bridge
  private weak var controller: UIViewController?
  private(set) var isOn = false

  private var isPhone: Bool { UIDevice.current.userInterfaceIdiom == .phone }

  var orientations: UIInterfaceOrientationMask {
    isPhone ? (isOn ? .landscape : .allButUpsideDown) : .all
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
      if isPhone { turn() }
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
