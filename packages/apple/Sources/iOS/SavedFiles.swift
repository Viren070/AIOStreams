import UIKit

/// Offers a file the page made through the share sheet, which can save it.
final class SavedFiles: Channel {
  private weak var controller: UIViewController?

  init(controller: UIViewController) {
    self.controller = controller
  }

  func take(_ type: String, _ message: Message) -> Bool {
    guard type == "save-file" else { return false }
    let name = (message.text("name") ?? "aiostreams.txt").replacingOccurrences(of: "/", with: "-")
    let file = FileManager.default.temporaryDirectory.appendingPathComponent(name)
    do { try (message.text("text") ?? "").write(to: file, atomically: true, encoding: .utf8) } catch {
      AppLog.write("save-file: \(error.localizedDescription)")
      return true
    }
    let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
    sheet.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: file) }
    // An iPad shows it as a popover, which has to come from somewhere.
    if let popover = sheet.popoverPresentationController, let view = controller?.view {
      popover.sourceView = view
      popover.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 0, height: 0)
      popover.permittedArrowDirections = []
    }
    controller?.present(sheet, animated: true)
    return true
  }
}
