package io.github.viren070.aiostreams.playback

/** A video another app asked this one to play, with what it sent along. */
data class VideoRequest(
    /** Tells apart two asks for the same address. */
    val id: String,
    val url: String,
    val title: String?,
    val startMs: Long,
    val headers: Map<String, String>,
    val subtitles: List<Subtitle>,
) {
    data class Subtitle(val url: String, val name: String?, val selected: Boolean)
}

/** Where the page left a requested video; [finished] when it played to the end. */
data class VideoOutcome(val positionMs: Long?, val durationMs: Long?, val finished: Boolean)
