import Foundation
import os

enum AppLog {
  static let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
    .appendingPathComponent("logs", isDirectory: true)

  /// Lines that differ only in their numbers count as one kind, of which a minute keeps the first few.
  private static let kept = 3
  private static let window: TimeInterval = 60
  private static let kindsAtMost = 64

  private static let lock = NSLock()
  private static let system = Logger(subsystem: "io.github.viren070.aiostreams", category: "app")
  private static let stamp: DateFormatter = {
    let format = DateFormatter()
    format.locale = Locale(identifier: "en_US_POSIX")
    format.dateFormat = "HH:mm:ss.SSS"
    return format
  }()
  private static var file: FileHandle?
  private static var kinds: [String: (since: Date, last: String, seen: Int)] = [:]

  static func start() {
    let files = FileManager.default
    try? files.createDirectory(at: folder, withIntermediateDirectories: true)
    let log = folder.appendingPathComponent("host.log"), last = folder.appendingPathComponent("host.last.log")
    try? files.removeItem(at: last)
    try? files.moveItem(at: log, to: last)
    files.createFile(atPath: log.path, contents: nil)
    file = try? FileHandle(forWritingTo: log)
  }

  /// From any thread; written before it returns, as a crash can follow.
  static func write(_ line: String) {
    system.info("\(line, privacy: .public)")
    lock.lock()
    defer { lock.unlock() }
    let now = Date()
    let shape = line.replacingOccurrences(of: "[0-9]+", with: "#", options: .regularExpression)
    if var kind = kinds[shape], now.timeIntervalSince(kind.since) < window {
      kind.seen += 1
      kind.last = line
      kinds[shape] = kind
      if kind.seen <= kept { append(line, at: now) }
      return
    }
    if let kind = kinds[shape] { flush(kind, at: now) }
    if kinds.count >= kindsAtMost {
      for kind in kinds.values { flush(kind, at: now) }
      kinds.removeAll()
    }
    kinds[shape] = (now, line, 1)
    append(line, at: now)
  }

  static func tail(_ name: String, lines: Int) -> String {
    guard let text = try? String(contentsOf: folder.appendingPathComponent(name), encoding: .utf8) else { return "" }
    return text.split(separator: "\n", omittingEmptySubsequences: false).suffix(lines).joined(separator: "\n")
  }

  private static func flush(_ kind: (since: Date, last: String, seen: Int), at time: Date) {
    if kind.seen > kept { append("\(kind.seen - kept) more like: \(kind.last)", at: time) }
  }

  private static func append(_ line: String, at time: Date) {
    file?.write(Data((stamp.string(from: time) + " " + line + "\n").utf8))
  }
}
