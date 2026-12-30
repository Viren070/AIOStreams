struct PlayerChapter: Equatable {
  let title: String
  let startMs: Double

  var message: Message { ["title": title, "startMs": startMs] }
}
