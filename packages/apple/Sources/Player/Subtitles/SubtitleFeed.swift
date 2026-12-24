import Foundation

enum SubtitleFeed {
  enum Kind {
    case script(header: String)
    /// Any other text, with SubRip's tags.
    case text
    case pictures
  }

  struct Line {
    let span: SubtitleSpan
    /// A script's event from its read order on, or text.
    let text: String
  }

  struct Picture {
    /// Sent again with the same one, it takes the last one's place.
    let id: Int
    let span: SubtitleSpan
    /// In shares of the canvas.
    let frame: CGRect
    let canvas: CGSize
    let png: Data
  }

  case track(String, Kind)
  case lines([Line], track: String)
  case pictures([Picture], track: String)
  case fonts([URL])

  var message: Message {
    switch self {
    case .track(let track, let kind):
      var message: Message = ["type": "player-subtitle-track", "track": track]
      switch kind {
      case .script(let header):
        message["kind"] = "ass"
        message["header"] = header
      case .text: message["kind"] = "text"
      case .pictures: message["kind"] = "pictures"
      }
      return message
    case .lines(let lines, let track):
      let events = lines.map { $0.span.message.merging(["text": $0.text]) { $1 } }
      return ["type": "player-subtitle-events", "track": track, "events": events]
    case .pictures(let pictures, let track):
      return ["type": "player-subtitle-pictures", "track": track, "pictures": pictures.map(\.message)]
    case .fonts(let files):
      return ["type": "player-subtitle-fonts", "paths": files.map(\.path)]
    }
  }
}

extension SubtitleFeed.Picture {
  fileprivate var message: Message {
    span.message.merging([
      "id": id, "x": frame.minX, "y": frame.minY, "width": frame.width, "height": frame.height,
      "canvasWidth": canvas.width, "canvasHeight": canvas.height,
      "src": "data:image/png;base64," + png.base64EncodedString(),
    ]) { $1 }
  }
}
