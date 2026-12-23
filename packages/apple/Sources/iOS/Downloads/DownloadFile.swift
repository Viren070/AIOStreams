import Foundation

struct DownloadFile {
  enum Kind: String {
    case video, subtitle, image
  }

  let kind: Kind
  let place: DownloadPlace
  let source: Source

  enum Source {
    case web(URL, headers: [String: String])
    case release(Message)
  }

  init(_ message: Message) throws {
    guard let kind = message.text("kind").flatMap(Kind.init), let path = message.text("path") else {
      throw DownloadRefusal("a file without a kind or a path")
    }
    self.kind = kind
    place = try DownloadPlace(path)
    let release = message.filter { ["torrent", "usenet", "choose"].contains($0.key) && !($0.value is NSNull) }
    if release["torrent"] != nil || release["usenet"] != nil {
      source = .release(release)
    } else if let url = message.text("url").flatMap(URL.init(string:)), ["http", "https"].contains(url.scheme) {
      source = .web(url, headers: message.object("headers")?.compactMapValues { $0 as? String } ?? [:])
    } else {
      throw DownloadRefusal("only http(s) addresses")
    }
  }
}

struct DownloadRefusal: LocalizedError {
  let errorDescription: String?

  init(_ reason: String) {
    errorDescription = reason
  }
}
