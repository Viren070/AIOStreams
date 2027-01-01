import UIKit

/// Keeps the page told where the system's bars and the screen's fold are.
final class ScreenShape: Channel {
  private let statusColumn: StatusColumn
  private let fold: Fold
  private unowned let controller: UIViewController

  init(bridge: Bridge, controller: UIViewController) {
    statusColumn = StatusColumn(bridge: bridge)
    fold = Fold(bridge: bridge, view: controller.view)
    self.controller = controller
  }

  func follow() {
    statusColumn.follow(controller)
    fold.follow(controller.view)
  }

  /// The screen has its shape before there is a page to hear of it.
  func take(_ type: String, _ message: Message) -> Bool {
    guard type == "screen-ready" else { return false }
    statusColumn.told = nil
    fold.told = nil
    follow()
    return true
  }
}
