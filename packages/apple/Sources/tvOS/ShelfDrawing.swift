import CoreGraphics
import CoreText
import Foundation
import ImageIO
import UniformTypeIdentifiers

extension ShelfPicture {
  private static let session: URLSession = {
    let configuration = URLSessionConfiguration.ephemeral
    configuration.timeoutIntervalForRequest = 5
    configuration.timeoutIntervalForResource = 10
    configuration.urlCache = nil
    return URLSession(configuration: configuration)
  }()

  /// Bound each response even when the server omits Content-Length.
  private static func read(_ url: URL) async throws -> Data? {
    let limit = 8 << 20
    let (stream, response) = try await session.bytes(from: url)
    defer { stream.task.cancel() }
    guard let status = (response as? HTTPURLResponse)?.statusCode, (200..<300).contains(status), status != 206,
      response.expectedContentLength <= limit
    else { return nil }
    var bytes = [UInt8]()
    if response.expectedContentLength > 0 { bytes.reserveCapacity(Int(response.expectedContentLength)) }
    for try await byte in stream {
      guard bytes.count < limit else { return nil }
      bytes.append(byte)
    }
    return Data(bytes)
  }

  /// Work at the size of a landscape card, even when the server sends the original.
  private static func fetch(_ url: URL?, width: Int) async -> CGImage? {
    guard let url, ["http", "https"].contains(url.scheme?.lowercased() ?? "") else { return nil }
    guard let data = try? await read(url), !Task.isCancelled,
      let source = CGImageSourceCreateWithData(data as CFData, nil)
    else { return nil }
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceThumbnailMaxPixelSize: width,
      kCGImageSourceCreateThumbnailWithTransform: true,
    ]
    return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
  }

  func render() async -> Data? {
    async let mark = Self.fetch(logo, width: 640)
    let background = await Self.fetch(image, width: 1096)
    // Let tvOS try the original URL again if the server is temporarily unreachable.
    if Task.isCancelled || (image != nil && background == nil) { return nil }
    return await draw(background, logo: mark)
  }

  func draw(_ background: CGImage?, logo: CGImage?) -> Data? {
    let size = CGRect(x: 0, y: 0, width: 1096, height: 616)
    let space = CGColorSpaceCreateDeviceRGB()
    guard let canvas = CGContext(
      data: nil, width: Int(size.width), height: Int(size.height), bitsPerComponent: 8, bytesPerRow: 0,
      space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
    else { return nil }
    canvas.setFillColor(gray: 0.16, alpha: 1)
    canvas.fill(size)
    canvas.interpolationQuality = .high
    if let background {
      let scale = max(size.width / CGFloat(background.width), size.height / CGFloat(background.height))
      let width = CGFloat(background.width) * scale, height = CGFloat(background.height) * scale
      let frame = CGRect(x: (size.width - width) / 2, y: (size.height - height) / 2, width: width, height: height)
      canvas.draw(background, in: frame)
    }

    // Leave the bottom edge free for the system's progress bar.
    let colors = [CGColor(gray: 0, alpha: 0.85), CGColor(gray: 0, alpha: 0)]
    if let shade = CGGradient(colorsSpace: space, colors: colors as CFArray, locations: nil) {
      canvas.drawLinearGradient(shade, start: .zero, end: CGPoint(x: 0, y: 420), options: [])
    }
    canvas.setShadow(offset: .zero, blur: 10, color: CGColor(gray: 0, alpha: 0.9))
    if let logo {
      let scale = min(640 / CGFloat(logo.width), 170 / CGFloat(logo.height))
      let frame = CGRect(x: 56, y: 90, width: CGFloat(logo.width) * scale, height: CGFloat(logo.height) * scale)
      canvas.draw(logo, in: frame)
    } else {
      drawTitle(in: canvas, width: size.width - 112)
    }

    let data = NSMutableData()
    guard let image = canvas.makeImage(),
      let output = CGImageDestinationCreateWithData(data, UTType.jpeg.identifier as CFString, 1, nil)
    else { return nil }
    CGImageDestinationAddImage(output, image, [kCGImageDestinationLossyCompressionQuality: 0.9] as CFDictionary)
    return CGImageDestinationFinalize(output) ? data as Data : nil
  }

  private func drawTitle(in canvas: CGContext, width: CGFloat) {
    func line(_ text: String, _ size: CGFloat) -> CTLine {
      let font = CTFontCreateUIFontForLanguage(.emphasizedSystem, size, nil)
        ?? CTFontCreateWithName("Helvetica-Bold" as CFString, size, nil)
      let attributes: [NSAttributedString.Key: Any] = [
        .init(kCTFontAttributeName as String): font,
        .init(kCTForegroundColorAttributeName as String): CGColor(gray: 1, alpha: 1),
      ]
      return CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: attributes))
    }
    let full = line(title, 68)
    let length = CTLineGetTypographicBounds(full, nil, nil, nil)
    let size = max(44, 68 * width / max(width, length))
    let fitted = size < 68 ? line(title, size) : full
    canvas.textPosition = CGPoint(x: 56, y: 104)
    CTLineDraw(CTLineCreateTruncatedLine(fitted, width, .end, line("…", size)) ?? fitted, canvas)
  }
}
