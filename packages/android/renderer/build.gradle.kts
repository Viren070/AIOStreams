plugins {
    id("aiostreams.android.library")
}

android {
    namespace = "io.github.viren070.aiostreams.renderer"
    defaultConfig {
        consumerProguardFiles("consumer-rules.pro")
    }
}

val aar = tasks.register<FetchLibs>("fetchRenderer") {
    // Another pin tries a build from the renderer's own repository, its url a `file:` one.
    pin = layout.file(providers.gradleProperty("aiostreams.rendererPin").map(::File))
        .orElse(rootProject.layout.projectDirectory.file("renderer.pin"))
    classes = layout.buildDirectory.file("renderer/classes.jar")
}

androidComponents {
    onVariants { variant ->
        variant.sources.jniLibs?.addGeneratedSourceDirectory(aar, FetchLibs::jniLibs)
        variant.sources.assets?.addGeneratedSourceDirectory(aar, FetchLibs::assets)
        variant.sources.res?.addGeneratedSourceDirectory(aar, FetchLibs::res)
    }
}

dependencies {
    api(project(":bridge"))
    api(files(aar.flatMap { it.classes }))
    implementation(libs.androidx.core)
}
