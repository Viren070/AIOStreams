import UIKit

/// Tells the page where the status bar runs down one side of the screen, for its bottom bar to stand in.
@MainActor final class StatusColumn {
  private let bridge: Bridge
  private var told: CGRect?

  init(bridge: Bridge) {
    self.bridge = bridge
  }

  func follow(_ manager: UIStatusBarManager?) {
    let bar = manager?.statusBarFrame ?? .zero
    let column = bar.height > bar.width ? bar : nil
    guard column != told else { return }
    told = column
    if let column {
      bridge.send(["type": "status-column", "side": column.minX > 0 ? "right" : "left", "width": column.width])
    } else {
      bridge.send(["type": "status-column", "side": Json.null])
    }
  }
}
