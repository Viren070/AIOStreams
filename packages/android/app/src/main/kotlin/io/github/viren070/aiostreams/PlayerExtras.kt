package io.github.viren070.aiostreams

import android.os.Bundle

/** The extras video players take and answer with: MX Player's names, and VLC's for where one stopped. */
object PlayerExtras {
    const val POSITION = "position"
    const val DURATION = "duration"
    const val VLC_POSITION = "extra_position"
    const val VLC_DURATION = "extra_duration"
    const val END_BY = "end_by"
    const val COMPLETED = "playback_completion"
    const val BY_USER = "user"
    const val RETURN_RESULT = "return_result"
    const val TITLE = "title"

    /** Names and values in turn. */
    const val HEADERS = "headers"
    const val SUBTITLES = "subs"
    const val SUBTITLE_NAMES = "subs.name"
    const val SUBTITLES_SHOWN = "subs.enable"

    /** Players put milliseconds as an int or a long. */
    @Suppress("DEPRECATION")
    fun millis(extras: Bundle, key: String): Long? = (extras.get(key) as? Number)?.toLong()
}
