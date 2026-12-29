/// Takes the page's messages of the types it handles.
@MainActor protocol Channel: AnyObject {
  /// False for a type it doesn't handle.
  func take(_ type: String, _ message: Message) -> Bool
}
