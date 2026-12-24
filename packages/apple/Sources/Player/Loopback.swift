import Foundation
import Network

/// Serves the players what the page made itself, as a trailer's playlist in a `data:` address, the newest alone.
enum Loopback {
  private static let queue = DispatchQueue(label: "io.github.viren070.aiostreams.loopback")
  private static var listener: NWListener?
  private static var served = Data()
  private static var count = 0

  static func playable(_ address: String) -> URL? {
    guard address.hasPrefix("data:"), let comma = address.firstIndex(of: ",") else { return URL(pageAddress: address) }
    guard let text = String(address[address.index(after: comma)...]).removingPercentEncoding else { return nil }
    return queue.sync {
      served = Data(text.utf8)
      count += 1
      if listener == nil { listener = listen() }
      guard let port = listener?.port else { return nil }
      return URL(string: "http://127.0.0.1:\(port)/\(count).m3u8")
    }
  }

  private static func listen() -> NWListener? {
    let parameters = NWParameters.tcp
    parameters.requiredLocalEndpoint = .hostPort(host: .ipv4(.loopback), port: .any)
    guard let listener = try? NWListener(using: parameters) else { return nil }
    let ready = DispatchSemaphore(value: 0)
    listener.stateUpdateHandler = { state in
      switch state {
      case .ready, .failed, .cancelled: ready.signal()
      default: break
      }
    }
    listener.newConnectionHandler = answer
    // Not `queue`, which waits here for the port.
    listener.start(queue: .global(qos: .userInitiated))
    _ = ready.wait(timeout: .now() + 2)
    return listener
  }

  private static func answer(_ connection: NWConnection) {
    connection.start(queue: queue)
    connection.receive(minimumIncompleteLength: 1, maximumLength: 64 << 10) { _, _, _, _ in
      let head = """
        HTTP/1.1 200 OK\r
        Content-Type: application/vnd.apple.mpegurl\r
        Content-Length: \(served.count)\r
        Connection: close\r
        \r

        """
      connection.send(content: Data(head.utf8) + served, completion: .contentProcessed { _ in connection.cancel() })
    }
  }
}
