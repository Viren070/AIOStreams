import Foundation
import Renderer

enum Crashes {
  private static let logLines = 80
  private static let frames = 8

  private static var kept: URL { AppLog.folder.appendingPathComponent("crash.json") }
  private static var inUse: URL { AppLog.folder.appendingPathComponent("in-use") }

  /// Before the page starts, which moves the renderer's log on to the next run.
  static func start(about: String) {
    NSSetUncaughtExceptionHandler { exception in
      let frames = exception.callStackSymbols.prefix(Crashes.frames).joined(separator: "\n")
      AppLog.write("crashed: \(exception.name.rawValue): \(exception.reason ?? "")\n\(frames)")
    }
    let renderer = RendererView.log(toFolder: AppLog.folder.path)
    let stopped = FileManager.default.fileExists(atPath: inUse.path)
    guard renderer != nil || stopped else { return }
    let host = AppLog.tail("host.last.log", lines: logLines)
    let cause = thrown(in: host) ?? renderer?["cause"] as? String ?? "The app stopped while it was in use."
    let summary = about + "\n" + cause
    let log = renderer?["log"] as? String ?? AppLog.tail("renderer.last.log", lines: logLines)
    let report: Message = [
      "at": renderer?["at"] as? Double ?? modified(inUse),
      "summary": summary,
      "details": summary + "\n\nApp log:\n" + host + "\n\nRenderer log:\n" + log,
    ]
    try? Json.write(report).write(to: kept, atomically: true, encoding: .utf8)
    try? FileManager.default.removeItem(at: inUse)
  }

  /// A system that ends an app in front, as for its memory, leaves no other trace.
  static func inFront(_ inFront: Bool) {
    if inFront { FileManager.default.createFile(atPath: inUse.path, contents: nil) }
    else { try? FileManager.default.removeItem(at: inUse) }
  }

  static func answer() -> Message {
    var answer = Json.read(file: kept) as? Message ?? [:]
    answer["type"] = "crash-report"
    return answer
  }

  static func seen(at: Double) {
    if (Json.read(file: kept) as? Message)?.number("at") == at { try? FileManager.default.removeItem(at: kept) }
  }

  private static func thrown(in log: String) -> String? {
    let lines = log.components(separatedBy: "\n")
    guard let at = lines.lastIndex(where: { $0.contains(" crashed: ") }) else { return nil }
    let under = lines[(at + 1)...].prefix { !$0.hasPrefix(" ") && $0.range(of: #"^\d\d:\d\d"#, options: .regularExpression) == nil }
    let line = lines[at]
    return ([String(line[line.range(of: "crashed: ")!.lowerBound...])] + under.prefix(frames)).joined(separator: "\n")
  }

  private static func modified(_ file: URL) -> Double {
    let date = (try? FileManager.default.attributesOfItem(atPath: file.path))?[.modificationDate] as? Date ?? Date()
    return (date.timeIntervalSince1970 * 1000).rounded()
  }
}
