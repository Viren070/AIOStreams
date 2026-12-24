import Foundation

struct PlayerFailure {
  let reason: String

  private var status: Int? {
    reason.firstMatch(of: /HTTP (\d{3})/).flatMap { Int($0.1) }
  }

  var message: Message {
    var message: Message = ["type": "player-ended", "reason": "error", "error": reason, "cause": reason]
    message["status"] = status
    return message
  }
}
