import UIKit

final class HomeScreen: Channel {
  func take(_ type: String, _ message: Message) -> Bool {
    guard type == "exit" else { return false }
    // UIKit has no public way back there.
    UIApplication.shared.perform(NSSelectorFromString("suspend"))
    return true
  }
}
