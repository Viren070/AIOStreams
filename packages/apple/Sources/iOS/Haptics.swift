import UIKit

final class Haptics: Channel {
  private let selection = UISelectionFeedbackGenerator()
  private let impact = UIImpactFeedbackGenerator(style: .medium)
  private let outcome = UINotificationFeedbackGenerator()

  func take(_ type: String, _ message: Message) -> Bool {
    guard type == "haptic" else { return false }
    switch message.text("kind") {
    case "selection": selection.selectionChanged()
    case "impact": impact.impactOccurred()
    case "success": outcome.notificationOccurred(.success)
    case "warning": outcome.notificationOccurred(.warning)
    case "error": outcome.notificationOccurred(.error)
    default: break
    }
    return true
  }
}
