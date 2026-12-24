// swift-tools-version: 6.1

import PackageDescription

// XcodeGen can't set a package's traits, so the apps take AetherEngine through this one.
let package = Package(
  name: "AetherHost",
  platforms: [.iOS("17.4"), .tvOS("17.4")],
  products: [.library(name: "AetherHost", targets: ["AetherHost"])],
  dependencies: [
    .package(
      url: "https://github.com/superuser404notfound/AetherEngine",
      revision: "65da5e7e75d9763e4fe81e9cef30c89bb7ed8d2a",
      traits: [
        "TrueHDObjectAudio", "DTSXObjectAudio", "BitstreamMediaClock", "DolbyVisionFelCurves", "DolbyVisionStillReshaping",
      ]
    )
  ],
  targets: [
    .target(name: "AetherHost", dependencies: [.product(name: "AetherEngine", package: "AetherEngine")])
  ]
)
