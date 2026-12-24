import AVFAudio
import Speech

/// Hears what to search for, with the system's speech recogniser.
final class VoiceSearch: Channel {
  /// How long without a new word ends it.
  private static let pause: TimeInterval = 1.8
  private static let longest: TimeInterval = 15

  private struct NoMicrophone: LocalizedError {
    let errorDescription: String? = "there is no microphone"
  }

  private struct Listening {
    let audio = AVAudioEngine()
    let request = SFSpeechAudioBufferRecognitionRequest()
    let before: (category: AVAudioSession.Category, mode: AVAudioSession.Mode, options: AVAudioSession.CategoryOptions)
    var task: SFSpeechRecognitionTask?
    var words: String?
    var ending: Timer?
  }

  private let bridge: Bridge
  private let recognizer = SFSpeechRecognizer()
  private var listening: Listening?

  var isAvailable: Bool { recognizer != nil }

  init(bridge: Bridge) {
    self.bridge = bridge
  }

  func take(_ type: String, _ message: Message) -> Bool {
    switch type {
    case "voice-search": ask()
    case "voice-cancel": cancel()
    default: return false
    }
    return true
  }

  func cancel() {
    if listening != nil { finish(nil) }
  }

  private func ask() {
    Task {
      guard await Self.mayListen() else { return finish(nil, error: "failed") }
      do { try listen() } catch {
        AppLog.write("voice search: \(error.localizedDescription)")
        finish(nil, error: "failed")
      }
    }
  }

  nonisolated private static func mayListen() async -> Bool {
    let speech = await withCheckedContinuation { answer in
      SFSpeechRecognizer.requestAuthorization { answer.resume(returning: $0) }
    }
    guard speech == .authorized else { return false }
    return await AVAudioApplication.requestRecordPermission()
  }
  private func listen() throws {
    guard listening == nil, let recognizer else { return }
    let session = AVAudioSession.sharedInstance()
    var listening = Listening(before: (session.category, session.mode, session.categoryOptions))
    listening.request.shouldReportPartialResults = true
    try session.setCategory(.record, mode: .measurement, options: .duckOthers)
    try session.setActive(true)
    let input = listening.audio.inputNode
    let format = input.outputFormat(forBus: 0)
    guard format.channelCount > 0 else { throw NoMicrophone() }
    // The system hears on threads of its own.
    input.installTap(onBus: 0, bufferSize: 1024, format: format) {
      @Sendable [weak self, request = listening.request] buffer, _ in
      request.append(buffer)
      let level = buffer.level
      DispatchQueue.main.async { self?.hearing(level: level) }
    }
    listening.task = recognizer.recognitionTask(with: listening.request) { @Sendable [weak self] result, error in
      DispatchQueue.main.async { self?.heard(result, error) }
    }
    self.listening = listening
    listening.audio.prepare()
    try listening.audio.start()
    endSoon(after: Self.longest)
    hearing(level: 0)
  }

  private func hearing(level: Double?) {
    guard let listening else { return }
    var message: Message = ["type": "voice-hearing", "text": listening.words ?? Json.null]
    message["level"] = level
    bridge.send(message)
  }

  private func heard(_ result: SFSpeechRecognitionResult?, _ error: Error?) {
    guard listening != nil else { return }
    if let result {
      let words = result.bestTranscription.formattedString
      if result.isFinal { return finish(words) }
      guard words != listening?.words else { return }
      listening?.words = words
      hearing(level: nil)
      endSoon(after: Self.pause)
    } else if error != nil {
      finish(listening?.words)
    }
  }

  private func endSoon(after wait: TimeInterval) {
    listening?.ending?.invalidate()
    listening?.ending = Timer.scheduledTimer(withTimeInterval: wait, repeats: false) { [weak self] _ in
      MainActor.assumeIsolated {
        guard let self else { return }
        self.finish(self.listening?.words, error: self.listening?.words == nil ? "no-speech" : nil)
      }
    }
  }

  private func finish(_ words: String?, error: String? = nil) {
    if let listening {
      self.listening = nil
      listening.ending?.invalidate()
      listening.audio.stop()
      listening.audio.inputNode.removeTap(onBus: 0)
      listening.request.endAudio()
      listening.task?.cancel()
      let session = AVAudioSession.sharedInstance()
      try? session.setActive(false, options: .notifyOthersOnDeactivation)
      // The player sets its category up once, for as long as the app runs.
      try? session.setCategory(listening.before.category, mode: listening.before.mode, options: listening.before.options)
    }
    var message: Message = ["type": "voice-result", "text": words ?? Json.null]
    message["error"] = error
    bridge.send(message)
  }
}

extension AVAudioPCMBuffer {
  /// How loud it is, from 0 to 1.
  fileprivate var level: Double {
    guard let samples = floatChannelData?[0], frameLength > 0 else { return 0 }
    let power = (0..<Int(frameLength)).reduce(0.0) { $0 + Double(samples[$1] * samples[$1]) } / Double(frameLength)
    return min(max((10 * log10(max(power, 1e-10)) + 50) / 40, 0), 1)
  }
}
