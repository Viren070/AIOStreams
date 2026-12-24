struct SubtitleSpan {
  let startMs: Double
  let endMs: Double

  var message: Message { ["startMs": startMs, "endMs": endMs] }
}
