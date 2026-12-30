import Foundation

struct NowPlayingItem {
  let title: String
  let subtitle: String?
  let artwork: URL?
  let hasPrevious: Bool
  let hasNext: Bool
  let startsPictureInPicture: Bool
  let playsInBackground: Bool

  init?(_ message: Message) {
    guard let title = message.text("title") else { return nil }
    self.title = title
    subtitle = message.text("subtitle")
    artwork = message.text("artwork").flatMap(URL.init(string:))
    hasPrevious = message.flag("previous") ?? false
    hasNext = message.flag("next") ?? false
    startsPictureInPicture = message.flag("pip") ?? false
    playsInBackground = message.flag("background") ?? false
  }
}
