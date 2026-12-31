import Foundation

struct Download {
  enum State: String {
    case queued, downloading, paused, failed, done
  }

  let id: String
  let title: String
  let files: [DownloadFile]
  let texts: [(place: DownloadPlace, text: String)]
  private let request: Message

  var state = State.queued
  var bytes: Int64 = 0
  var total: Int64?
  var error: String?

  init(_ message: Message) throws {
    guard let id = message.text("id"), id.range(of: "^[A-Za-z0-9_-]{1,64}$", options: .regularExpression) != nil else {
      throw DownloadRefusal("bad id")
    }
    self.id = id
    title = message.text("title") ?? id
    files = try (message.list("files") as? [Message] ?? []).map(DownloadFile.init)
    texts = try (message.list("texts") as? [Message] ?? []).map {
      (try DownloadPlace($0.text("path") ?? ""), $0.text("text") ?? "")
    }
    request = message
  }

  init?(saved: Message) {
    guard let request = saved.object("request"), var download = try? Download(request) else { return nil }
    download.state = saved.text("state").flatMap(State.init) ?? .queued
    download.bytes = Int64(saved.number("bytes") ?? 0)
    download.total = saved.number("total").map { Int64($0) }
    download.error = saved.text("error")
    self = download
  }

  var saved: Message {
    ["request": request, "state": state.rawValue, "bytes": bytes, "total": total ?? Json.null, "error": error ?? Json.null]
  }

  var message: Message {
    var message: Message = [
      "id": id, "state": state.rawValue, "bytes": bytes, "total": total ?? Json.null, "error": error ?? Json.null,
    ]
    if state == .done {
      message["video"] = files.first { $0.kind == .video }?.place.url.path ?? Json.null
      message["subtitles"] = files.filter { $0.kind == .subtitle }.map(\.place.url.path)
    }
    return message
  }

  var places: [DownloadPlace] { files.map(\.place) + texts.map(\.place) }
}
