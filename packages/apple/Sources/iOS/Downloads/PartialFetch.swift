import Foundation

final class PartialFetch: NSObject {
  typealias Progress = (bytes: Int64, total: Int64?)

  private static let reportEvery: Int64 = 1 << 20

  private let place: DownloadPlace
  private let part: FileHandle
  private let progress: AsyncThrowingStream<Progress, Error>.Continuation
  private var have: Int64
  private var total: Int64?
  private var reported: Int64 = 0
  private var failure: Error?

  static func start(_ url: URL, to place: DownloadPlace) throws -> AsyncThrowingStream<Progress, Error> {
    let (told, progress) = AsyncThrowingStream.makeStream(of: Progress.self, bufferingPolicy: .bufferingNewest(1))
    let fetch = try PartialFetch(place, progress)
    let task = URLSession.shared.dataTask(with: fetch.request(url))
    task.delegate = fetch
    progress.onTermination = { _ in task.cancel() }
    task.resume()
    return told
  }

  private init(_ place: DownloadPlace, _ progress: AsyncThrowingStream<Progress, Error>.Continuation) throws {
    let files = FileManager.default
    try place.makeFolder()
    if !files.fileExists(atPath: place.part.path) { files.createFile(atPath: place.part.path, contents: nil) }
    self.place = place
    self.progress = progress
    part = try FileHandle(forWritingTo: place.part)
    have = Int64(try part.seekToEnd())
  }

  private func request(_ url: URL) -> URLRequest {
    var request = URLRequest(url: url)
    request.timeoutInterval = 300
    if have > 0 { request.setValue("bytes=\(have)-", forHTTPHeaderField: "Range") }
    return request
  }

  private func finish() throws {
    try part.close()
    if let failure { throw failure }
    if let total, have < total { throw DownloadRefusal("The answer ended early") }
    if place.exists { try FileManager.default.removeItem(at: place.url) }
    try FileManager.default.moveItem(at: place.part, to: place.url)
  }
}

extension PartialFetch: URLSessionDataDelegate {
  func urlSession(
    _ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
    completionHandler answer: @escaping (URLSession.ResponseDisposition) -> Void
  ) {
    let status = (response as? HTTPURLResponse)?.statusCode ?? 0
    do {
      switch status {
      case 416: return answer(.cancel)
      case 200:
        try part.truncate(atOffset: 0)
        have = 0
      case 206: break
      default: throw DownloadRefusal("The engine answered \(status)")
      }
      if response.expectedContentLength > 0 { total = have + response.expectedContentLength }
      answer(.allow)
    } catch {
      failure = error
      answer(.cancel)
    }
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    do { try part.write(contentsOf: data) } catch {
      failure = error
      return dataTask.cancel()
    }
    have += Int64(data.count)
    if have - reported >= Self.reportEvery {
      reported = have
      progress.yield((have, total))
    }
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    let isWhole = (task.response as? HTTPURLResponse)?.statusCode == 416
    if !isWhole { failure = failure ?? error }
    do {
      try finish()
      progress.finish()
    } catch { progress.finish(throwing: error) }
  }
}
