import Foundation

struct TransferKey: Hashable {
  let download: String
  let path: String

  init(download: String, path: String) {
    self.download = download
    self.path = path
  }

  init?(text: String?) {
    guard let parts = text?.split(separator: "/", maxSplits: 1), parts.count == 2 else { return nil }
    self.init(download: String(parts[0]), path: String(parts[1]))
  }

  var text: String { "\(download)/\(path)" }
}

@MainActor protocol Transfers: AnyObject {
  var delegate: TransfersDelegate? { get set }

  func start(_ file: DownloadFile, _ key: TransferKey)
  func stop(_ key: TransferKey, keeping: Bool)
}

@MainActor protocol TransfersDelegate: AnyObject {
  func transfer(_ key: TransferKey, has bytes: Int64, of total: Int64?)
  func transferFinished(_ key: TransferKey)
  func transferFailed(_ key: TransferKey, _ reason: String)
}
