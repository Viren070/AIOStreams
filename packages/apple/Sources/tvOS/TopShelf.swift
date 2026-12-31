import TVServices

final class TopShelf: Channel {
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
    guard next != WatchNextStore.read() else { return }
    AppLog.write("top shelf: \(next.items.count) titles, app groups: \(AppGroups.all.count)")
    WatchNextStore.save(next)
    TVTopShelfContentProvider.topShelfContentDidChange()
  }
}
