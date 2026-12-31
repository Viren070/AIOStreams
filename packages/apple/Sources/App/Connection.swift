import Combine
import Foundation
import Network

@MainActor final class Connection: ObservableObject {
  static let shared = Connection()

  @Published private(set) var isMetered = false

  private let monitor = NWPathMonitor()

  private init() {
    monitor.pathUpdateHandler = { path in
      // Cellular isn't expensive where the phone may use it freely.
      let isMetered = path.isExpensive || path.usesInterfaceType(.cellular)
      DispatchQueue.main.async { Connection.shared.isMetered = isMetered }
    }
    monitor.start(queue: .global(qos: .utility))
  }
}
