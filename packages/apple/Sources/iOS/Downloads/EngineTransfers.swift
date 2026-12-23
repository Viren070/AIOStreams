import Foundation

@MainActor final class EngineTransfers: Transfers {
  weak var delegate: TransfersDelegate?
  weak var host: EngineHost?

  private var underWay: [TransferKey: (hold: String, task: Task<Void, Never>)] = [:]

  func start(_ file: DownloadFile, _ key: TransferKey) {
    guard underWay[key] == nil, let host, case .release(let release) = file.source else { return }
    // Not the key, which a stopped fetch can still be letting go of.
    let hold = UUID().uuidString
    let task = Task { [weak self] in
      do {
        let url = try await host.hold(hold, release)
        for try await (bytes, total) in try PartialFetch.start(url, to: file.place) {
          self?.delegate?.transfer(key, has: bytes, of: total)
        }
        // A cancelled wait ends the loop as if the file were whole.
        try Task.checkCancellation()
        self?.stop(key, keeping: true)
        self?.delegate?.transferFinished(key)
      } catch {
        guard !Task.isCancelled else { return }
        self?.stop(key, keeping: true)
        self?.delegate?.transferFailed(key, error.localizedDescription)
      }
    }
    underWay[key] = (hold, task)
  }

  func stop(_ key: TransferKey, keeping: Bool) {
    guard let (hold, task) = underWay.removeValue(forKey: key) else { return }
    task.cancel()
    host?.release(hold)
  }
}
