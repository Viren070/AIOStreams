import TVServices

final class ContentProvider: TVTopShelfContentProvider {
  override func loadTopShelfContent(completionHandler: @escaping (TVTopShelfContent?) -> Void) {
    completionHandler(WatchNextStore.read().flatMap(content))
  }

  private func content(of next: WatchNext) -> TVTopShelfContent? {
    let sections = next.rows.enumerated().compactMap { row, title -> TVTopShelfItemCollection<TVTopShelfSectionedItem>? in
      let items = next.items.filter { $0.row == row }.map(item)
      guard !items.isEmpty else { return nil }
      let section = TVTopShelfItemCollection(items: items)
      section.title = title
      return section
    }
    return sections.isEmpty ? nil : TVTopShelfSectionedContent(sections: sections)
  }

  private func item(for title: WatchNext.Title) -> TVTopShelfSectionedItem {
    let item = TVTopShelfSectionedItem(identifier: title.id)
    item.title = title.label
    item.imageShape = .hdtv
    item.setImageURL(ShelfPicture(title).cached ?? title.image, for: [.screenScale1x, .screenScale2x])
    if let durationMs = title.durationMs, title.positionMs > 0 { item.playbackProgress = title.positionMs / durationMs }
    item.displayAction = TVTopShelfAction(url: title.pageLink)
    item.playAction = TVTopShelfAction(url: title.link)
    return item
  }
}

extension WatchNext.Title {
  fileprivate var label: String {
    guard let episode else { return title }
    return "\(title) · " + (season.map { "S\($0) " } ?? "") + "E\(episode)"
  }
}
