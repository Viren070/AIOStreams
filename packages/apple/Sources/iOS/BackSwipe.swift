import UIKit

/// A swipe in from the edge the page's Back leads to, which the page follows as it goes.
final class BackSwipe: NSObject {
  /// How near the edge it starts.
  private static let near = 24.0
  /// The share of the width past which letting go goes back.
  private static let far = 0.35
  private static let fast = 600.0

  private let bridge: Bridge
  private let view: UIView

  init(bridge: Bridge, view: UIView) {
    self.bridge = bridge
    self.view = view
  }

  func start() {
    let swipe = UIPanGestureRecognizer(target: self, action: #selector(swiped))
    swipe.maximumNumberOfTouches = 1
    swipe.allowedTouchTypes = [NSNumber(value: UITouch.TouchType.direct.rawValue)]
    swipe.delegate = self
    view.addGestureRecognizer(swipe)
  }

  private var isRightToLeft: Bool { view.effectiveUserInterfaceLayoutDirection == .rightToLeft }

  /// Away from the edge, whichever that is.
  private func inwards(_ x: CGFloat) -> CGFloat { isRightToLeft ? -x : x }

  @objc private func swiped(_ swipe: UIPanGestureRecognizer) {
    let progress = min(max(inwards(swipe.translation(in: view).x) / max(view.bounds.width, 1), 0), 1)
    switch swipe.state {
    case .began: tell("start", ["fromRight": isRightToLeft])
    case .changed: tell("move", ["progress": progress])
    case .ended where progress > Self.far || inwards(swipe.velocity(in: view).x) > Self.fast: bridge.send(["type": "back"])
    case .ended, .cancelled, .failed: tell("cancel")
    default: break
    }
  }

  private func tell(_ event: String, _ fields: Message = [:]) {
    bridge.send(fields.merging(["type": "back-gesture", "event": event]) { $1 })
  }
}

extension BackSwipe: UIGestureRecognizerDelegate {
  func gestureRecognizer(_ swipe: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    let x = touch.location(in: view).x
    return (isRightToLeft ? view.bounds.width - x : x) < Self.near
  }

  func gestureRecognizerShouldBegin(_ swipe: UIGestureRecognizer) -> Bool {
    guard let velocity = (swipe as? UIPanGestureRecognizer)?.velocity(in: view) else { return false }
    return inwards(velocity.x) > abs(velocity.y)
  }
}
