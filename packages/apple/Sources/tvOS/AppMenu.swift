import UIKit

@MainActor enum AppMenu {
  static func controller(for page: TvPageController) -> UIAlertController {
    let menu = UIAlertController(title: AppInfo.about, message: nil, preferredStyle: .actionSheet)
    menu.add("Reload \(page.isSafe ? "with" : "without") custom CSS") { page.restart(isSafe: !page.isSafe) }
    menu.add("Reset the app's data", style: .destructive) { page.present(confirmation(for: page), animated: true) }
    menu.add("Close", style: .cancel)
    return menu
  }

  private static func confirmation(for page: TvPageController) -> UIAlertController {
    let alert = UIAlertController(
      title: "Reset the app's data?",
      message: "This signs you out and clears every setting saved on this Apple TV.", preferredStyle: .alert)
    alert.add("Reset", style: .destructive) { page.reset() }
    alert.add("Cancel", style: .cancel)
    return alert
  }
}

extension UIAlertController {
  fileprivate func add(_ title: String, style: UIAlertAction.Style = .default, run: @escaping () -> Void = {}) {
    addAction(UIAlertAction(title: title, style: style) { _ in run() })
  }
}
