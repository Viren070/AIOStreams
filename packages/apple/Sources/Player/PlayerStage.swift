import Renderer
import UIKit

/// Where the player's picture is: over the whole screen under the page, or in a box the page cuts out for it.
@MainActor final class PlayerStage {
  private let container: UIView
  private let page: RendererView
  private weak var picture: UIView?
  private var box: CGRect?

  init(container: UIView, page: RendererView) {
    self.container = container
    self.page = page
  }

  func show(_ view: UIView) {
    page.isSeeThrough = true
    guard view.superview !== container else { return }
    picture?.removeFromSuperview()
    picture = view
    container.addSubview(view)
    place()
  }

  func clear() {
    frame(nil)
    page.isSeeThrough = false
    picture?.removeFromSuperview()
  }

  /// `frame` is in the page's pixels, or nil for the whole screen.
  func frame(_ frame: Message?) {
    let scale = page.pointsPerPixel
    func points(_ name: String) -> CGFloat { CGFloat(frame?.number(name) ?? 0) * scale }
    box = frame.map { _ in CGRect(x: points("x"), y: points("y"), width: points("width"), height: points("height")) }
    place()
    let hole = frame?.flag("hidden") == true ? nil : box
    page.cut(hole ?? .null, topRadius: points("radius"), bottomRadius: points("bottomRadius"))
  }

  private func place() {
    guard let picture else { return }
    picture.frame = box ?? container.bounds
    picture.autoresizingMask = box == nil ? [.flexibleWidth, .flexibleHeight] : []
  }
}

extension RendererView {
  /// A TV's page is always 720 pixels tall.
  fileprivate var pointsPerPixel: CGFloat {
    #if os(tvOS)
      bounds.height / 720
    #else
      1
    #endif
  }
}
