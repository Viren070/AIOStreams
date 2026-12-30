import Foundation
import Natives

struct EngineFailure: LocalizedError {
  let errorDescription: String?
}

/// The native engine that streams torrents and usenet releases, for as long as this lives.
final class EngineHost: @unchecked Sendable {
  static let version = String(cString: engine_version())
  private static let holdMs: UInt64 = 120_000

  private let engine: OpaquePointer
  private let heard: Unmanaged<Listener>

  /// `hear` is called on the main thread.
  init?(folder: URL, profile: String, hear: @escaping (Message) -> Void) {
    engine_log { line in AppLog.write("engine: \(line.map { String(cString: $0) } ?? "")") }
    let listener = Unmanaged.passRetained(Listener(hear: hear))
    let tell: EngineTell = { data, json in
      guard let data, let message = json.flatMap({ Json.read(String(cString: $0)) }) else { return }
      let listener = Unmanaged<Listener>.fromOpaque(data).takeUnretainedValue()
      DispatchQueue.main.async { listener.hear(message) }
    }
    guard let engine = engine_start(folder.path, profile, tell, listener.toOpaque()) else {
      listener.release()
      return nil
    }
    self.engine = engine
    heard = listener
  }

  deinit {
    engine_stop(engine)
    heard.takeUnretainedValue().hear = { _ in }
    heard.release()
  }

  /// False for a message that isn't the engine's.
  func send(_ message: Message) -> Bool {
    engine_send(engine, Json.write(message))
  }

  func hold(_ key: String, _ release: Message) async throws -> URL {
    let held = Json.write(release)
    let answer = await withCheckedContinuation { answered in
      // It blocks until the file can be read.
      DispatchQueue.global(qos: .utility).async { [self] in
        let text = engine_hold(engine, key, held, Self.holdMs)
        defer { engine_free(text) }
        answered.resume(returning: text.flatMap { Json.read(String(cString: $0)) })
      }
    }
    guard let url = answer?.text("url").flatMap(URL.init(string:)) else {
      throw EngineFailure(errorDescription: answer?.text("error") ?? "the engine failed")
    }
    return url
  }

  func release(_ key: String) {
    engine_release(engine, key)
  }

  private final class Listener {
    var hear: (Message) -> Void

    init(hear: @escaping (Message) -> Void) {
      self.hear = hear
    }
  }
}
