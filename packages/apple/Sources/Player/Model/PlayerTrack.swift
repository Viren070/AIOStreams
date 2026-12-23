struct PlayerTrack: Equatable {
  enum Kind: String {
    case audio, subtitle
  }

  let id: String
  let kind: Kind
  var title: String?
  var language: String?
  var codec: String?
  var isDefault = false
  var isForced = false
  var isHearingImpaired = false
  var isVisualImpaired = false
  /// Where an added file came from, which the page knows it by.
  var url: String?

  var message: Message {
    var message: Message = [
      "id": id, "type": kind.rawValue, "default": isDefault, "forced": isForced,
      "hearingImpaired": isHearingImpaired, "visualImpaired": isVisualImpaired, "external": url != nil,
    ]
    message["title"] = title
    message["language"] = language
    message["codec"] = codec
    message["url"] = url
    return message
  }
}
