import Foundation

/// Decoded from the page's message, whose names these are.
struct WatchNext: Codable, Equatable {
  struct Title: Codable, Equatable {
    let id: String
    let title: String
    let season: Int?
    let episode: Int?
    let image: URL?
    let logo: URL?
    let positionMs: Double
    let durationMs: Double?
    let link: URL
    let pageLink: URL
    let row: Int
  }

  let rows: [String]
  let items: [Title]
}
