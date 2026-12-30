import Foundation

/// The renderer keeps every picture on disk under its address and doesn't ask
/// for it again, whatever Settings > Cache says. With artwork saving off, those
/// files are removed before the page starts.
final class ArtworkCache: Channel {
  private static let key = "artwork.dontKeep"

  /// Tells the app whether the page saves artwork, at the start and on change.
  static let script = """
    document.addEventListener('DOMContentLoaded', () => {
      let told = null;
      const tell = () => {
        if (!window.aiostreamsApp) return;
        const on = localStorage.getItem('aiostreams-web-cache') !== 'false'
          && localStorage.getItem('aiostreams-web-cache-artwork') !== 'false';
        if (on === told) return;
        told = on;
        window.aiostreamsApp.send({ type: 'artwork-saving', on });
      };
      // Hears each change as it is made: the app may be closed right after.
      for (const name of ['setItem', 'removeItem']) {
        const write = Storage.prototype[name];
        Storage.prototype[name] = function (...args) {
          write.apply(this, args);
          tell();
        };
      }
      tell();
    }, { once: true });
    """

  /// Only while the page is stopped, as it draws from these files.
  static func clearIfOff() {
    guard UserDefaults.standard.bool(forKey: key),
      let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
    else { return }
    // RendererView's cache folder.
    let pictures = caches.appendingPathComponent("renderer/pictures", isDirectory: true)
    guard FileManager.default.fileExists(atPath: pictures.path) else { return }
    do {
      try FileManager.default.removeItem(at: pictures)
    } catch {
      AppLog.write("artwork: could not clear the renderer's pictures: \(error)")
    }
  }

  func take(_ type: String, _ message: Message) -> Bool {
    guard type == "artwork-saving" else { return false }
    if let on = message.flag("on") { UserDefaults.standard.set(!on, forKey: Self.key) }
    return true
  }
}
