import Renderer
import UIKit

/// The page over the player, with what both apps do for it.
class PageController: UIViewController, RendererViewListener {
  private let video = UIView()
  private let page = PageView()
  private weak var failure: UIView?
  /// Without the person's own CSS.
  private(set) var isSafe = false
  private var held: Set<UIPress> = []
  private lazy var player = makePlayer()
  private(set) lazy var engine = EngineChannel(bridge: bridge)
  private lazy var playback = player.map {
    PlayerChannel(player: $0, bridge: bridge, engine: engine, stage: PlayerStage(container: video, page: page))
  }
  private(set) lazy var bridge = Bridge(post: { [weak page] in page?.send($0) })
  private(set) lazy var links = Links(bridge: bridge)

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .black
    [video, page].forEach(view.addSubview)
    fill()
    channels.forEach(bridge.add)
    start()
  }

  override func viewWillLayoutSubviews() {
    super.viewWillLayoutSubviews()
    fill()
  }

  /// Autoresizing adds up changes of size, and a phone folding while it turns has it count one twice.
  private func fill() {
    video.frame = view.bounds
    page.frame = view.bounds
    playback?.stageResized()
  }

  var channels: [Channel] {
    let own: [Channel?] = [
      AppChannel(bridge: bridge, player: player), Reports(bridge: bridge), links, engine, playback,
    ]
    return own.compactMap { $0 }
  }

  var facts: Message { AppInfo.facts(player: player) }

  func appLeft() {
    playback?.appLeft()
  }

  func appReturned() {
    playback?.appReturned()
  }

  private func makePlayer() -> VideoPlayer? {
    do { return try AetherPlayer() } catch {
      AppLog.write("player: could not start: \(error)")
      return nil
    }
  }

  func restart(isSafe: Bool = false, between: @escaping () -> Void = {}) {
    self.isSafe = isSafe
    playback?.close()
    page.stop()
    // The renderer adds its views again with each start.
    page.subviews.forEach { $0.removeFromSuperview() }
    failure?.removeFromSuperview()
    // What the page last stored may still wait on this queue to be written.
    DispatchQueue.main.async { [self] in
      between()
      start()
    }
  }

  private func start() {
    guard let web = Bundle.main.url(forResource: "web", withExtension: nil) else {
      return rendererDidFail("the web app is missing from the app")
    }
    page.listener = self
    #if DEBUG
      page.isInspectable = true
    #endif
    page.startFolder(
      web.path,
      // `.invalid` never resolves, so nothing leaves for the page's own address.
      address: "https://\(AppInfo.platform).aiostreams.invalid/index.html\(isSafe ? "?safe" : "")",
      port: PageScript.port,
      startScript: PageScript.make(web: web, facts: facts))
  }

  func rendererDidReceiveMessage(_ message: String) {
    bridge.receive(message)
  }

  func rendererDidOpenLink(_ link: String) {
    if let url = URL(string: link) { UIApplication.shared.open(url) }
  }

  func rendererDidFail(_ reason: String) {
    AppLog.write("failed: \(reason)")
    let label = UILabel(frame: view.bounds.insetBy(dx: 32, dy: 32))
    label.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    label.numberOfLines = 0
    label.textAlignment = .center
    label.textColor = .white
    label.text = "AIOStreams could not start: \(reason)"
    view.addSubview(label)
    failure = label
  }

  override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
    // Presses on what is shown over the page come by here too.
    let taken = presentedViewController == nil ? presses.filter { page.take($0, isDown: true) } : []
    held.formUnion(taken)
    let left = presses.subtracting(taken)
    if !left.isEmpty { super.pressesBegan(left, with: event) }
  }

  override func pressesEnded(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
    let left = release(presses)
    if !left.isEmpty { super.pressesEnded(left, with: event) }
  }

  override func pressesCancelled(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
    let left = release(presses)
    if !left.isEmpty { super.pressesCancelled(left, with: event) }
  }

  /// Gives back those UIKit saw begin: it takes no more Selects until it hears the end of each.
  private func release(_ presses: Set<UIPress>) -> Set<UIPress> {
    for press in held.intersection(presses) { _ = page.take(press, isDown: false) }
    defer { held.subtract(presses) }
    return presses.subtracting(held)
  }
}
