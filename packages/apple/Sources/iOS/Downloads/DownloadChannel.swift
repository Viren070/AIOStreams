final class DownloadChannel: Channel {
  private let queue: DownloadQueue

  init(bridge: Bridge, queue: DownloadQueue) {
    self.queue = queue
    queue.send = { [bridge] in bridge.send($0) }
  }

  func take(_ type: String, _ message: Message) -> Bool {
    let id = message.text("id") ?? ""
    switch type {
    case "download-add": queue.add(message.list("jobs") as? [Message] ?? [])
    case "download-control":
      switch message.text("action") {
      case "pause": queue.pause(id)
      case "resume": queue.resume(id)
      case "retry": queue.retry(id)
      default: break
      }
    case "download-remove": queue.remove(id, withFiles: message.flag("files") ?? false)
    case "download-list": queue.tell()
    case "download-config":
      queue.configure(
        concurrent: message.number("concurrent").map { Int($0) } ?? 2, isUnmeteredOnly: message.flag("wifiOnly") ?? true)
    default: return false
    }
    return true
  }
}
