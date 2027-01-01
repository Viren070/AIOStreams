import UIKit

/// Tells the page where the system runs its bars down one side of the screen, for its own to stand in that column.
@MainActor final class StatusColumn {
  /// How wide the system's own bars are, where it leaves the room for them to the app: beside another one.
  private static let barWidth: CGFloat = 84

  private let bridge: Bridge
  /// Nil again for a page that hasn't heard.
  var told: Column?

  struct Column: Equatable {
    let isRight: Bool
    let width: CGFloat
    /// What the camera and the status bar take of its ends.
    let top: CGFloat
    let bottom: CGFloat
  }

  init(bridge: Bridge) {
    self.bridge = bridge
  }

  func follow(_ controller: UIViewController) {
    guard let view = controller.view, let window = view.window else { return }
    // A video that fills the screen has no bars beside it.
    let column = controller.prefersStatusBarHidden ? nil : column(of: view, in: window)
    makeRoom(for: column, on: controller, in: window)
    guard column != told else { return }
    told = column
    guard let column else { return bridge.send(["type": "status-column", "side": Json.null]) }
    bridge.send([
      "type": "status-column", "side": column.isRight ? "right" : "left", "width": column.width,
      "top": column.top, "bottom": column.bottom,
    ])
  }

  private func column(of view: UIView, in window: UIWindow) -> Column? {
    guard #available(iOS 27.1, *) else { return nil }
    let edge = view.traitCollection.verticalBarEdge
    guard edge != .unspecified else { return nil }
    let insets = window.safeAreaInsets
    let isRight = insets.left == insets.right
      ? (edge == .trailing) == (view.effectiveUserInterfaceLayoutDirection == .leftToRight)
      : insets.right > insets.left
    let inset = isRight ? insets.right : insets.left
    let width = inset > 0 ? inset : Self.barWidth
    let strip = CGRect(x: isRight ? view.bounds.maxX - width : 0, y: 0, width: width, height: view.bounds.height)
    // A screen that is turning still has the bars of the one before.
    let taken = view.reservedRegions(kind: .occlusion).map(\.frame).filter { strip.contains($0) }
    let (upper, lower) = (taken.filter { $0.midY < strip.midY }, taken.filter { $0.midY >= strip.midY })
    return Column(
      isRight: isRight, width: width,
      top: upper.map(\.maxY).max() ?? 0,
      bottom: strip.maxY - (lower.map(\.minY).min() ?? strip.maxY))
  }

  private func makeRoom(for column: Column?, on controller: UIViewController, in window: UIWindow) {
    var room = UIEdgeInsets.zero
    if let column {
      if column.isRight { room.right = column.width - window.safeAreaInsets.right }
      else { room.left = column.width - window.safeAreaInsets.left }
    }
    if controller.additionalSafeAreaInsets != room { controller.additionalSafeAreaInsets = room }
  }
}
