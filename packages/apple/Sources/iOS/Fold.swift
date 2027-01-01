import UIKit

/// Tells the page where the screen folds, for it to keep what's tapped or read out of the bend.
@MainActor final class Fold {
  private let bridge: Bridge
  /// Nil again for a page that hasn't heard.
  var told: Crease?

  /// In the page's pixels, and active while the screen is bent along it.
  struct Crease: Equatable {
    let frame: CGRect
    let isUpright: Bool
    let isActive: Bool
  }

  init(bridge: Bridge, view: UIView) {
    self.bridge = bridge
    guard #available(iOS 27.1, *) else { return }
    // Folding needn't lay the view out again, and the crease is only known as it does.
    view.addInteraction(UIHingeInteraction { [weak view] _, _ in view?.setNeedsLayout() })
  }

  func follow(_ view: UIView) {
    guard #available(iOS 27.1, *) else { return }
    let crease = view.reservedRegions(kind: .division, options: .includeInactive).first { divides(view.bounds, $0.frame) }
      .map { Crease(frame: $0.frame, isUpright: $0.frame.height > $0.frame.width, isActive: $0.isActive) }
    guard crease != told else { return }
    told = crease
    guard let crease else { return bridge.send(["type": "fold", "axis": Json.null]) }
    let frame = crease.frame
    bridge.send([
      "type": "fold",
      "axis": crease.isUpright ? "vertical" : "horizontal",
      "start": crease.isUpright ? frame.minX : frame.minY,
      "end": crease.isUpright ? frame.maxX : frame.maxY,
      "active": crease.isActive,
    ])
  }

  /// A view beside another has the crease along its edge, and one just moved to the outer screen still has the inner one's.
  private func divides(_ bounds: CGRect, _ crease: CGRect) -> Bool {
    guard bounds.contains(crease) else { return false }
    return crease.height > crease.width
      ? crease.minX > bounds.minX && crease.maxX < bounds.maxX
      : crease.minY > bounds.minY && crease.maxY < bounds.maxY
  }
}
