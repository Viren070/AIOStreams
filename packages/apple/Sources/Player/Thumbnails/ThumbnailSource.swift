import CoreGraphics

protocol ThumbnailSource: AnyObject {
  func image(atMs positionMs: Double, width: Int) async -> CGImage?
  func close()
}
