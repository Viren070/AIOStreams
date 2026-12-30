import Foundation

enum PageScript {
  static let port = "aiostreamsHost"

  static func make(web: URL, facts: Message) -> String {
    let bridge = (try? String(contentsOf: web.appendingPathComponent("bridge.js"), encoding: .utf8)) ?? ""
    return """
      (() => {
      \(bridge)
      const port = window.\(port);
      if (!port) return;
      const hear = aiostreamsBridge.start({
        facts: \(Json.write(facts)),
        send: (message) => port.postMessage(JSON.stringify(message)),
        reportsErrors: true,
      });
      if (hear) port.onmessage = (event) => hear(event.data);
      \(ArtworkCache.script)
      })();
      """
  }
}
