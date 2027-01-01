import TVServices

final class TopShelf: Channel {
  private let pictures = ShelfPictures()
  private var pending: [ShelfPicture]?
  private var drawing: Task<Void, Never>?

  init() {
    // The empty list survives a restart even if sign-out was interrupted before the pictures were removed.
    if let last = WatchNextStore.read(), last.items.isEmpty { show(last) }
  }

  func take(_ type: String, _ message: Message) -> Bool {
    guard type == "watch-next" else { return false }
    do { show(try JSONDecoder().decode(WatchNext.self, from: Data(Json.write(message).utf8))) } catch {
      AppLog.write("top shelf: the list can't be read: \(error)")
    }
    return true
  }

  func clear() {
    show(WatchNext(rows: [], items: []))
  }

  private func show(_ next: WatchNext) {
    if next != WatchNextStore.read() {
      AppLog.write("top shelf: \(next.items.count) titles, app groups: \(AppGroups.all.count)")
      WatchNextStore.save(next)
      TVTopShelfContentProvider.topShelfContentDidChange()
    }

    // The list can outlive the files in Caches. A progress update needn't restart a drawing in flight.
    let cards = next.items.map(ShelfPicture.init)
    guard !ShelfPicture.folders.isEmpty, cards != pending else { return }
    drawing?.cancel()
    pending = cards
    drawing = Task { [weak self, pictures] in
      await pictures.prepare(cards)
      guard !Task.isCancelled else { return }
      self?.pending = nil
    }
  }
}
