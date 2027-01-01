import Renderer

/// The renderer's view, laid out one size at a time. It lays itself out again while it takes a new size, and a phone
/// folded as it turns has another by then: the one inside gives it a second surface, which ends the page for good.
final class PageView: RendererView {
  private var isTakingShape = false
  private var isStale = false

  override func layoutSubviews() {
    takeShape { super.layoutSubviews() }
  }

  override func safeAreaInsetsDidChange() {
    takeShape { super.safeAreaInsetsDidChange() }
  }

  private func takeShape(_ take: () -> Void) {
    guard !isTakingShape else {
      isStale = true
      return
    }
    isTakingShape = true
    take()
    isTakingShape = false
    guard isStale else { return }
    isStale = false
    setNeedsLayout()
  }
}
