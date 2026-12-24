import Foundation

@MainActor final class WebTransfers: NSObject, Transfers {
  private static let waits: [TimeInterval] = [2, 5, 15, 30, 60]
  private static let extraWaits = 2
  private static let expired: Set = [401, 403, 404, 410]

  weak var delegate: TransfersDelegate?
  var usesUnmeteredOnly = true

  private var tasks: [TransferKey: URLSessionDownloadTask] = [:]
  private var files: [TransferKey: DownloadFile] = [:]
  private var tries: [TransferKey: Int] = [:]
  private var retrying: [TransferKey: DispatchWorkItem] = [:]
  private var stopping: Set<TransferKey> = []
  private var resumed: Set<TransferKey> = []
  private var caughtUp: [String: () -> Void] = [:]

  // A session for each rule, as resume data keeps a rule its request has.
  private lazy var anyNetwork = session("downloads") { _ in }
  private lazy var unmetered = session("downloads.unmetered") {
    $0.allowsExpensiveNetworkAccess = false
    $0.allowsCellularAccess = false
  }

  private func session(_ name: String, _ limit: (URLSessionConfiguration) -> Void) -> URLSession {
    let configuration = URLSessionConfiguration.background(withIdentifier: "io.github.viren070.aiostreams.\(name)")
    limit(configuration)
    return URLSession(configuration: configuration, delegate: self, delegateQueue: .main)
  }

  func catchUp(_ session: String, _ done: @escaping () -> Void) {
    caughtUp[session] = done
  }

  func underWay() async -> Set<TransferKey> {
    for session in [anyNetwork, unmetered] {
      for case let task as URLSessionDownloadTask in await session.allTasks where task.state == .running {
        if let key = TransferKey(text: task.taskDescription) { tasks[key] = task }
      }
    }
    return Set(tasks.keys)
  }

  func start(_ file: DownloadFile, _ key: TransferKey) {
    files[key] = file
    guard tasks[key] == nil, !stopping.contains(key), case .web(let url, let headers) = file.source else { return }
    let session = usesUnmeteredOnly ? unmetered : anyNetwork
    let task: URLSessionDownloadTask
    if let kept = try? Data(contentsOf: file.place.part) {
      try? FileManager.default.removeItem(at: file.place.part)
      task = session.downloadTask(withResumeData: kept)
      resumed.insert(key)
    } else {
      var request = URLRequest(url: url)
      for (name, value) in headers { request.setValue(value, forHTTPHeaderField: name) }
      task = session.downloadTask(with: request)
    }
    task.taskDescription = key.text
    tasks[key] = task
    task.resume()
  }

  func stop(_ key: TransferKey, keeping: Bool) {
    let file = files[key]
    end(key)
    guard let task = tasks.removeValue(forKey: key) else { return }
    // Without its key, what it still tells is ignored.
    task.taskDescription = nil
    guard keeping, let file else { return task.cancel() }
    stopping.insert(key)
    task.cancel { kept in
      DispatchQueue.main.async { self.stopped(key, file, kept) }
    }
  }

  private func stopped(_ key: TransferKey, _ file: DownloadFile, _ kept: Data?) {
    if let kept { keep(kept, for: file.place) }
    stopping.remove(key)
    if let file = files[key] { start(file, key) }
  }

  // The part holds the system's resume data, not the file's own bytes.
  private func keep(_ data: Data, for place: DownloadPlace) {
    try? place.makeFolder()
    try? data.write(to: place.part)
  }

  private func finished(_ task: URLSessionDownloadTask, at file: URL) {
    guard let key = TransferKey(text: task.taskDescription), let place = try? DownloadPlace(key.path) else { return }
    let status = (task.response as? HTTPURLResponse)?.statusCode ?? 200
    guard (200..<300).contains(status) else {
      // Resume data holds where the address led, which can have expired since.
      let hasExpired = resumed.contains(key) && Self.expired.contains(status)
      return failed(key, "The server answered \(status)", mayPass: status >= 500 || status == 429 || hasExpired)
    }
    do {
      try place.makeFolder()
      if place.exists { try FileManager.default.removeItem(at: place.url) }
      try FileManager.default.moveItem(at: file, to: place.url)
      tasks[key] = nil
      end(key)
      delegate?.transferFinished(key)
    } catch { failed(key, error.localizedDescription, mayPass: false) }
  }

  private func failed(_ key: TransferKey, _ reason: String, mayPass: Bool) {
    tasks[key] = nil
    resumed.remove(key)
    // Of an earlier run, whose queue starts it again itself.
    guard let file = files[key] else { return }
    let tried = tries[key] ?? 0
    guard mayPass, tried < (file.kind == .video ? Self.waits.count : Self.extraWaits) else {
      end(key)
      delegate?.transferFailed(key, reason)
      return
    }
    tries[key] = tried + 1
    let retry = DispatchWorkItem { [weak self] in
      self?.retrying[key] = nil
      self?.start(file, key)
    }
    retrying[key] = retry
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.waits[tried], execute: retry)
  }

  private func end(_ key: TransferKey) {
    retrying.removeValue(forKey: key)?.cancel()
    files[key] = nil
    tries[key] = nil
    resumed.remove(key)
  }
}

extension WebTransfers: @preconcurrency URLSessionDownloadDelegate {
  func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
    finished(downloadTask, at: location)
  }

  func urlSession(
    _ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData written: Int64, totalBytesWritten: Int64,
    totalBytesExpectedToWrite total: Int64
  ) {
    guard let key = TransferKey(text: downloadTask.taskDescription) else { return }
    tries[key] = nil
    delegate?.transfer(key, has: totalBytesWritten, of: total > 0 ? total : nil)
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    guard let error = error as? NSError, let key = TransferKey(text: task.taskDescription) else { return }
    if let kept = error.userInfo[NSURLSessionDownloadTaskResumeData] as? Data, let place = try? DownloadPlace(key.path) {
      keep(kept, for: place)
    }
    failed(key, error.localizedDescription, mayPass: true)
  }

  func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
    guard let name = session.configuration.identifier else { return }
    caughtUp.removeValue(forKey: name)?()
  }
}
