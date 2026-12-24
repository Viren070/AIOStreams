import AetherHost

extension AetherEngine {
  /// In the MIME types and Media3 numbers that the web app reads.
  func stats(upscales: Bool) -> Message {
    let format = sourceVideoStreamFormat
    let telemetry = liveTelemetry
    let audio = audioTracks.first { $0.id == activeAudioTrackIndex }
    let buffered = telemetry?.forwardBufferSeconds ?? telemetry?.displayCushionSeconds
    let stats: [String: Any?] = [
      "engine": "AetherEngine \(Self.version)",
      "videoMime": sourceVideoCodecName.map(mimeType),
      "videoProfile": format?.profile,
      "width": sourceVideoWidth,
      "height": sourceVideoHeight,
      "frameRate": sourceVideoFrameRate,
      "videoBitrate": sourceVideoBitrate,
      "colorTransfer": transfers[sourceVideoFormat],
      "colorSpace": format?.colorPrimaries == "bt2020" ? 6 : nil,
      "dolbyVisionCodecs": sourceDVProfile.map { "dvhe.\($0)" },
      "dolbyVisionRoute": sourceDVProfile.flatMap { _ in formatNames[videoFormat] },
      "videoDecoder": activeVideoDecoder,
      "upscaling": upscaling ?? (upscales ? "not used for this video" : nil),
      "hdrTypes": Self.displayCapabilities.hdrTypes,
      "audioMime": audio.map { mimeType(of: $0.codec) },
      "channels": audio?.channels,
      "sampleRate": audio?.sampleRate,
      "audioBitrate": audio?.bitrate,
      "audioDecoder": activeAudioDecoder ?? "none",
      "objectAudio": telemetry?.objectAudio.map { "\($0.layout.rawValue), \($0.activeObjects) of \($0.objects) objects" },
      "bufferedMs": buffered.map { $0 * 1000 },
      "droppedFrames": telemetry?.droppedFrameCount,
      "memory": telemetry.map { $0.rssMb * 1_048_576 },
    ]
    return stats.compactMapValues { $0 }
  }

  private var upscaling: String? {
    guard let status = activeUpscale else { return nil }
    if let reason = status.disabledReason { return "off, \(reason)" }
    return "on, from \(Int(status.sourceSize.height)) to \(Int(status.targetSize.height)) lines"
  }
}

extension DisplayCapabilities {
  fileprivate var hdrTypes: [Int] {
    [(1, supportsDolbyVision), (2, supportsHDR10), (3, supportsHLG)].filter(\.1).map(\.0)
  }
}

private let transfers: [VideoFormat: Int] = [.hdr10: 6, .hdr10Plus: 6, .dolbyVision: 6, .hlg: 7]
private let formatNames: [VideoFormat: String] = [
  .sdr: "SDR", .hdr10: "HDR10", .hdr10Plus: "HDR10+", .dolbyVision: "Dolby Vision", .hlg: "HLG",
]

private func mimeType(of codec: String) -> String {
  let types = [
    "h264": "video/avc", "hevc": "video/hevc", "av1": "video/av01", "vp9": "video/x-vnd.on2.vp9",
    "aac": "audio/mp4a-latm", "ac3": "audio/ac3", "eac3": "audio/eac3", "truehd": "audio/true-hd", "dca": "audio/vnd.dts",
    "opus": "audio/opus", "flac": "audio/flac",
  ]
  return types[codec.lowercased()] ?? codec
}