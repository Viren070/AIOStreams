package io.github.viren070.aiostreams

import io.github.viren070.aiostreams.playback.VideoOutcome

/** Where the page left the videos other apps asked for, by request, which [OpenVideoActivity] answers with. Main thread only. */
object OpenedVideos {
    private val left = mutableMapOf<String, VideoOutcome>()

    /** Where the player is in a video it still plays. */
    var playing: (String) -> VideoOutcome? = { null }

    fun leave(requestId: String, outcome: VideoOutcome) {
        left[requestId] = outcome
    }

    fun outcome(requestId: String): VideoOutcome? = left.remove(requestId) ?: playing(requestId)
}
