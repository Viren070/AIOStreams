import Foundation

enum Licences {
  private static let lists = ["app-licenses", "renderer-licenses"]

  static func message() -> Message {
    var texts: [String] = []
    var libraries: [Message] = []
    for name in lists {
      guard let url = Bundle.main.url(forResource: name, withExtension: "json"),
        let list = Json.read(file: url) as? Message
      else { continue }
      // A library names its texts by where they are in its own list.
      let offset = texts.count
      texts += list["texts"] as? [String] ?? []
      libraries += (list["libraries"] as? [Message] ?? []).map { library in
        var moved = library
        moved["texts"] = (library["texts"] as? [Int] ?? []).map { $0 + offset }
        return moved
      }
    }
    return ["type": "licenses", "texts": texts, "libraries": libraries]
  }
}
