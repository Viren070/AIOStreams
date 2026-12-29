import Foundation

final class Bridge: @unchecked Sendable {
  private let post: (String) -> Void
  @MainActor private var channels: [Channel] = []

  /// `post` hands JSON to the page from any thread.
  init(post: @escaping (String) -> Void) {
    self.post = post
  }

  @MainActor func add(_ channel: Channel) {
    channels.append(channel)
  }

  /// From any thread.
  func send(_ message: Message) {
    post(Json.write(message))
  }

  @MainActor func receive(_ text: String) {
    guard let message = Json.read(text), let type = message.text("type") else { return }
    if !channels.contains(where: { $0.take(type, message) }) { AppLog.write("page: nothing takes \(type)") }
  }
}
