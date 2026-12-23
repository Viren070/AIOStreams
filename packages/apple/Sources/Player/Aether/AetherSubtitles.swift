import AetherHost
import Combine
import UIKit

@MainActor final class AetherSubtitles {
  private static let pictureCodecs = ["pgs", "dvb_sub", "dvd_sub", "dvbsub", "dvdsub", "vobsub", "xsub"]

  var feed: (SubtitleFeed) -> Void = { _ in }
  var read: ([SubtitleSpan], _ track: String) -> Void = { _, _ in }

  private let engine: AetherEngine
  private var fed: (track: Int, kind: SubtitleFeed.Kind)?
  /// The end each line went with, as a picture's can come later than the picture.
  private var sent: [Int: Double] = [:]
  private var fonts = 0
  private var watched: Int?
  private var told = Set<Int>()

  init(engine: AetherEngine) {
    self.engine = engine
  }

  func reset() {
    fed = nil
    sent = [:]
    fonts = 0
    watch(nil)
  }

  func follow() {
    followTrack()
    followFonts()
    followLines()
    followWatched()
  }

  func watch(_ track: Int?) {
    told = []
    guard track != watched else { return }
    watched = track
    if let track { engine.selectSecondarySubtitleTrack(index: track) } else { engine.clearSecondarySubtitle() }
  }

  private func followTrack() {
    guard let id = engine.activeSubtitleTrackIndex else { return fed = nil }
    guard fed?.track != id, let track = engine.subtitleTracks.first(where: { $0.id == id }), let kind = kind(of: track)
    else { return }
    fed = (id, kind)
    sent = [:]
    feed(.track(String(id), kind))
  }

  /// Nil for a script whose header hasn't been read yet.
  private func kind(of track: TrackInfo) -> SubtitleFeed.Kind? {
    let codec = track.codec.lowercased()
    if Self.pictureCodecs.contains(where: codec.contains) { return .pictures }
    guard codec == "ass" || codec == "ssa" else { return .text }
    return (track.assHeader ?? (track.isExternal ? engine.sidecarASSHeader : nil)).map { .script(header: $0) }
  }

  private func followFonts() {
    let attached = engine.fontAttachments
    guard case .script = fed?.kind, attached.count > fonts else { return }
    let fresh = attached[fonts...]
    fonts = attached.count
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("fonts", isDirectory: true)
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let files = fresh.compactMap { font -> URL? in
      let file = folder.appendingPathComponent(UUID().uuidString).appendingPathExtension((font.filename as NSString).pathExtension)
      return (try? font.data.write(to: file)) == nil ? nil : file
    }
    if !files.isEmpty { feed(.fonts(files)) }
  }

  private func followLines() {
    guard let fed else { return }
    let fresh = engine.subtitleCues.filter { sent[$0.id] != $0.endTime }
    guard !fresh.isEmpty else { return }
    let offset = engine.sourceOffset
    let track = String(fed.track)
    if case .pictures = fed.kind {
      feed(.pictures(fresh.compactMap { SubtitleFeed.Picture($0, offset: offset) }, track: track))
    } else {
      let lines = fresh.filter { sent[$0.id] == nil }
        .compactMap { cue in cue.markup.map { SubtitleFeed.Line(span: cue.span(offset: offset), text: $0) } }
      if !lines.isEmpty { feed(.lines(lines, track: track)) }
    }
    for cue in fresh { sent[cue.id] = cue.endTime }
  }

  private func followWatched() {
    guard let watched, engine.activeSecondarySubtitleTrackIndex == watched else { return }
    let fresh = engine.secondarySubtitleCues.filter { told.insert($0.id).inserted }
    if !fresh.isEmpty { read(fresh.map { $0.span(offset: engine.sourceOffset) }, String(watched)) }
  }
}

extension SubtitleCue {
  fileprivate func span(offset: Double) -> SubtitleSpan {
    SubtitleSpan(startMs: ((startTime - offset) * 1000).rounded(), endMs: ((endTime - offset) * 1000).rounded())
  }

  /// Its text with SubRip's tags for the styling it has.
  fileprivate var markup: String? {
    let text: String
    switch body {
    case .text(let plain): text = plain
    case .richText(let runs): text = runs.map(\.markup).joined()
    case .image: return nil
    }
    guard let alignment = placement?.alignment, alignment != 2 else { return text }
    return "{\\an\(alignment)}" + text
  }
}

extension SubtitleTextRun {
  fileprivate var markup: String {
    var text = text
    if isBold { text = "<b>\(text)</b>" }
    if isItalic { text = "<i>\(text)</i>" }
    if isUnderlined { text = "<u>\(text)</u>" }
    if isStruckThrough { text = "<s>\(text)</s>" }
    if let color { text = String(format: "<font color=\"#%02x%02x%02x\">", color.r, color.g, color.b) + text + "</font>" }
    return text
  }
}

extension SubtitleFeed.Picture {
  fileprivate init?(_ cue: SubtitleCue, offset: Double) {
    guard case .image(let image) = cue.body, let png = UIImage(cgImage: image.cgImage).pngData() else { return nil }
    self.init(id: cue.id, span: cue.span(offset: offset), frame: image.position, canvas: image.canvasSize, png: png)
  }
}
