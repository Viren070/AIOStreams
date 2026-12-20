pluginManagement {
    includeBuild("build-logic")
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "aiostreams-android"

include(":app")
include(":bridge")
include(":logs")
include(":playback")
include(":libs")
include(":mpv")
include(":exoplayer")
include(":downloads")
include(":natives")
include(":renderer")
