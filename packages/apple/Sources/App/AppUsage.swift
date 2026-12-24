import Darwin

enum AppUsage {
  static var cpuMs: Double {
    var usage = rusage()
    getrusage(RUSAGE_SELF, &usage)
    return milliseconds(usage.ru_utime) + milliseconds(usage.ru_stime)
  }

  private static func milliseconds(_ time: timeval) -> Double {
    Double(time.tv_sec) * 1000 + Double(time.tv_usec) / 1000
  }
}
