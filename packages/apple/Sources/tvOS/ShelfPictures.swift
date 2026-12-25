import Foundation
import TVServices

/// The app makes the pictures. The extension can answer immediately, even offline.
actor ShelfPictures {
  func prepare(_ cards: [ShelfPicture]) async {
    guard !Task.isCancelled else { return }
    let files = FileManager.default
    let names = Set(cards.map(\.name))
    for folder in ShelfPicture.folders {
      try? files.createDirectory(at: folder, withIntermediateDirectories: true)
      let saved = (try? files.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
      for file in saved where !names.contains(file.lastPathComponent) {
        try? files.removeItem(at: file)
      }
    }

    // One card at a time bounds decoded image memory. Publish the first one without waiting for the whole row.
    var published = false
    var changed = false
    for card in cards {
      guard !Task.isCancelled else { return }
      let name = card.name
      let targets = ShelfPicture.folders.map { $0.appending(path: name) }.filter { !files.fileExists(atPath: $0.path) }
      guard !targets.isEmpty, let data = await card.render(), !Task.isCancelled else { continue }
      for target in targets {
        do {
          try data.write(to: target, options: .atomic)
          changed = true
        } catch { continue }
      }
      if changed && !published {
        await MainActor.run { TVTopShelfContentProvider.topShelfContentDidChange() }
        published = true
        changed = false
      }
    }
    if changed { await MainActor.run { TVTopShelfContentProvider.topShelfContentDidChange() } }
  }
}
