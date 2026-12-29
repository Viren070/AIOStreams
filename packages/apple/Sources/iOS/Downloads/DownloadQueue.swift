import Combine
import Foundation

@MainActor final class DownloadQueue {
  static let shared = DownloadQueue()

  private static let concurrentAtMost = 4
  private static let tick: TimeInterval = 0.5

  var send: ((Message) -> Void)?
  let web = WebTransfers()

  private let engine = EngineTransfers()
  private let connection = Connection.shared
  private var metering: AnyCancellable?
  private var concurrent = 2
  private var isUnmeteredOnly = true
  private var downloads: [Download] = []
  private var running: [String: Set<TransferKey>] = [:]
  private var speeds: [String: (since: Date, from: Int64, value: Double)] = [:]
  private var ticker: Timer?

  private static var file: URL {
    let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    return folder.appendingPathComponent("downloads.json")
  }

  private init() {
    web.delegate = self
    engine.delegate = self
    load()
    metering = connection.$isMetered.removeDuplicates().receive(on: DispatchQueue.main)
      .sink { [weak self] _ in self?.changed() }
    Task {
      for key in await web.underWay() where !isDownloading(key.download) { web.stop(key, keeping: false) }
      for download in downloads where download.state == .downloading { start(download) }
      changed()
    }
  }

  func engineChanged(to host: EngineHost?) {
    if host == nil { requeue { !$0.isFromWeb } }
    engine.host = host
    changed()
  }

  func add(_ messages: [Message]) {
    for message in messages {
      do {
        let download = try Download(message)
        if !downloads.contains(where: { $0.id == download.id }) { downloads.append(download) }
      } catch {
        send?(["type": "error", "message": "Can't download \(message.text("title") ?? "it"): \(error.localizedDescription)"])
      }
    }
    changed()
  }

  func pause(_ id: String) {
    stop(id)
    move(id, to: .paused) { $0 != .done }
  }

  func resume(_ id: String) {
    move(id, to: .queued) { $0 == .paused }
  }

  func retry(_ id: String) {
    move(id, to: .queued) { $0 == .failed }
  }

  func remove(_ id: String, withFiles: Bool) {
    guard let index = downloads.firstIndex(where: { $0.id == id }) else { return }
    stop(id, keeping: false)
    let removed = downloads.remove(at: index)
    if withFiles {
      // Another download can use the same file, as episodes do their show's poster.
      let used = Set(downloads.flatMap(\.places))
      removed.places.filter { !used.contains($0) }.forEach { $0.remove() }
    }
    changed()
  }

  func configure(concurrent: Int, isUnmeteredOnly: Bool) {
    self.concurrent = min(max(concurrent, 1), Self.concurrentAtMost)
    if isUnmeteredOnly != self.isUnmeteredOnly {
      self.isUnmeteredOnly = isUnmeteredOnly
      web.usesUnmeteredOnly = isUnmeteredOnly
      requeue(\.isFromWeb)
    }
    changed()
  }

  func tell() {
    send?(["type": "download-state", "folder": "AIOStreams", "jobs": downloads.map(\.message)])
  }

  private func move(_ id: String, to state: Download.State, if may: (Download.State) -> Bool) {
    guard let index = downloads.firstIndex(where: { $0.id == id && may($0.state) }) else { return }
    downloads[index].state = state
    downloads[index].error = nil
    changed()
  }

  private func changed() {
    if isUnmeteredOnly, connection.isMetered {
      requeue { _ in true }
    } else {
      let ready = downloads.filter { $0.state == .queued && ($0.isFromWeb || engine.host != nil) }
      let free = concurrent - downloads.filter { $0.state == .downloading }.count
      ready.prefix(max(free, 0)).forEach(start)
    }
    save()
    tell()
    follow()
  }

  private func requeue(_ which: (Download) -> Bool) {
    for index in downloads.indices where downloads[index].state == .downloading && which(downloads[index]) {
      stop(downloads[index].id)
      downloads[index].state = .queued
    }
  }

  private func start(_ download: Download) {
    set(download.id) { $0.state = .downloading }
    do {
      for (place, text) in download.texts where !place.exists {
        try place.makeFolder()
        try text.write(to: place.url, atomically: true, encoding: .utf8)
      }
    } catch { return end(download.id, error.localizedDescription) }
    let missing = download.files.filter { !$0.place.exists }
    running[download.id, default: []].formUnion(missing.map { download.key(of: $0) })
    for file in missing { transfers(for: file).start(file, download.key(of: file)) }
    if missing.isEmpty { end(download.id, nil) }
  }

  private func stop(_ id: String, keeping: Bool = true) {
    for key in running.removeValue(forKey: id) ?? [] {
      web.stop(key, keeping: keeping)
      engine.stop(key, keeping: keeping)
    }
    speeds[id] = nil
  }

  private func end(_ id: String, _ error: String?) {
    stop(id)
    set(id) {
      $0.state = error == nil ? .done : .failed
      $0.error = error
      if error == nil, let total = $0.total { $0.bytes = total }
    }
    if let error { AppLog.write("downloads: \(id) failed: \(error)") }
    // From here the caller may still be going through the queue.
    DispatchQueue.main.async { self.changed() }
  }

  private func isDownloading(_ id: String) -> Bool { downloads.contains { $0.id == id && $0.state == .downloading } }

  private func transfers(for file: DownloadFile) -> Transfers {
    if case .web = file.source { return web }
    return engine
  }

  private func set(_ id: String, _ change: (inout Download) -> Void) {
    guard let index = downloads.firstIndex(where: { $0.id == id }) else { return }
    change(&downloads[index])
  }

  private func follow() {
    let isNeeded = downloads.contains { $0.state == .downloading }
    guard isNeeded != (ticker != nil) else { return }
    ticker?.invalidate()
    ticker = nil
    guard isNeeded else { return }
    ticker = Timer.scheduledTimer(withTimeInterval: Self.tick, repeats: true) { _ in
      MainActor.assumeIsolated { DownloadQueue.shared.tellProgress() }
    }
  }

  private func tellProgress() {
    for download in downloads where download.state == .downloading {
      var speed = speeds[download.id] ?? (Date(), download.bytes, 0)
      let seconds = -speed.since.timeIntervalSinceNow
      if seconds >= 2 { speed = (Date(), download.bytes, max(Double(download.bytes - speed.from) / seconds, 0)) }
      speeds[download.id] = speed
      send?([
        "type": "download-progress", "id": download.id, "bytes": download.bytes, "total": download.total ?? Json.null,
        "speed": speed.value.rounded(),
      ])
    }
  }

  private func load() {
    guard let saved = Json.read(file: Self.file) as? Message else { return }
    concurrent = saved.number("concurrent").map { Int($0) } ?? concurrent
    isUnmeteredOnly = saved.flag("wifiOnly") ?? isUnmeteredOnly
    web.usesUnmeteredOnly = isUnmeteredOnly
    downloads = (saved.list("downloads") as? [Message] ?? []).compactMap(Download.init(saved:))
  }

  private func save() {
    let saved: Message = ["concurrent": concurrent, "wifiOnly": isUnmeteredOnly, "downloads": downloads.map(\.saved)]
    do { try Json.write(saved).write(to: Self.file, atomically: true, encoding: .utf8) } catch {
      AppLog.write("downloads: the queue wasn't saved: \(error.localizedDescription)")
    }
  }
}

extension DownloadQueue: TransfersDelegate {
  func transfer(_ key: TransferKey, has bytes: Int64, of total: Int64?) {
    set(key.download) { download in
      guard download.file(key)?.kind == .video else { return }
      download.bytes = bytes
      download.total = total ?? download.total
    }
  }

  func transferFinished(_ key: TransferKey) {
    running[key.download]?.remove(key)
    if running[key.download]?.isEmpty == true { end(key.download, nil) }
  }

  func transferFailed(_ key: TransferKey, _ reason: String) {
    let file = downloads.first { $0.id == key.download }?.file(key)
    if file?.kind == .video { return end(key.download, reason) }
    AppLog.write("downloads: \(key.download) goes without \((key.path as NSString).lastPathComponent): \(reason)")
    transferFinished(key)
  }
}

extension Download {
  fileprivate var isFromWeb: Bool {
    files.allSatisfy { if case .web = $0.source { true } else { false } }
  }

  fileprivate func key(of file: DownloadFile) -> TransferKey { TransferKey(download: id, path: file.place.path) }

  fileprivate func file(_ key: TransferKey) -> DownloadFile? { files.first { $0.place.path == key.path } }
}
