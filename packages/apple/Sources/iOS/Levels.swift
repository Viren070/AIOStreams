import AVFAudio
import MediaPlayer

/// The volume and the screen's brightness, from 0 to 1, as swipes on the video set them.
final class Levels: Channel {
  private let bridge: Bridge
  private let view: UIView
  /// The user's own, put back once the page lets go of it.
  private var brightness: CGFloat?
  private let volume = MPVolumeView(frame: CGRect(x: -1000, y: -1000, width: 1, height: 1))
  private var hiding: DispatchWorkItem?

  private var screen: UIScreen { view.window?.screen ?? .main }

  init(bridge: Bridge, view: UIView) {
    self.bridge = bridge
    self.view = view
  }

  func take(_ type: String, _ message: Message) -> Bool {
    switch type {
    case "levels":
      bridge.send([
        "type": "levels", "volume": AVAudioSession.sharedInstance().outputVolume, "brightness": screen.brightness,
      ])
    case "set-level":
      let value = message.number("value")
      switch message.text("level") {
      case "brightness": if let value { set(brightness: value) } else { release() }
      case "volume": if let value { set(volume: value) }
      default: break
      }
    default: return false
    }
    return true
  }

  func release() {
    if let brightness { screen.brightness = brightness }
    brightness = nil
  }

  private func set(brightness value: Double) {
    if brightness == nil { brightness = screen.brightness }
    screen.brightness = min(max(value, 0), 1)
  }

  /// The system's slider is the one way to set the volume. It keeps the system's own volume panel away while it's in the
  /// window, so it only stays there for as long as the page shows the level itself.
  private func set(volume value: Double) {
    if volume.superview == nil { view.addSubview(volume) }
    hiding?.cancel()
    let hide = DispatchWorkItem { [volume] in volume.removeFromSuperview() }
    hiding = hide
    DispatchQueue.main.asyncAfter(deadline: .now() + 2, execute: hide)
    // The slider only works once it has been in the window for a turn.
    DispatchQueue.main.async { [volume] in
      volume.subviews.compactMap { $0 as? UISlider }.first?.value = Float(min(max(value, 0), 1))
    }
  }
}
