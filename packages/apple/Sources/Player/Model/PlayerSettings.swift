struct PlayerSettings: Equatable {
  var decodesInHardware = true
  var showsDolbyVision = true
  var channelsAtMost: Int?
  var dialogueBoostDb = 0.0
  var isNightMode = false
  var audioDelayMs = 0.0
  var passthrough: [String] = []
  var passesDtsHdOver8Channels = false
  var encodesSurround = false
  var rendersObjectAudio = false
  var upscales = false

  init() {}

  init(_ message: Message) {
    decodesInHardware = message.flag("hardwareDecoding") ?? true
    showsDolbyVision = message.flag("dolbyVision") ?? true
    channelsAtMost = ["stereo": 2, "5.1": 6, "7.1": 8][message.text("audioChannels") ?? ""]
    dialogueBoostDb = message.number("dialogueBoost") ?? 0
    isNightMode = message.flag("nightMode") ?? false
    audioDelayMs = message.number("audioDelayMs") ?? 0
    passthrough = message.list("passthrough") as? [String] ?? []
    passesDtsHdOver8Channels = message.flag("dtsHd8Channels") ?? false
    encodesSurround = message.flag("ac3Encode") ?? false
    rendersObjectAudio = message.flag("objectAudio") ?? false
    upscales = message.flag("upscaling") ?? false
  }
}
