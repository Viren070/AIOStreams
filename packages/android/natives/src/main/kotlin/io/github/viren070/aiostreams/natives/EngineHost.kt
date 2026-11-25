package io.github.viren070.aiostreams.natives

import java.io.IOException

/** Torrents and usenet releases streamed by the engine's host, which answers the page's stream messages. */
object EngineHost {
    init {
        System.loadLibrary("aiostreams_native")
    }

    fun interface Listener {
        /** A message for the page, as JSON. Runs on a background thread. */
        fun onMessage(json: String)
    }

    /** Starts the host once per process, keeping its state and cache in `dir`. `profile` is `phone`, `tv` or `lite`. */
    @JvmStatic
    external fun start(dir: String, profile: String, listener: Listener)

    @JvmStatic
    external fun version(): String

    /** A page message as JSON; false when it is none of the host's. */
    @JvmStatic
    external fun send(json: String): Boolean

    /**
     * A loopback address a torrent's or usenet release's file can be read from, held open
     * until [release] whatever the page sends; a torrent's only as verified. `held` is JSON
     * with `torrent` or `usenet`, and `choose`. Blocks, so never on the main thread.
     */
    @JvmStatic
    @Throws(IOException::class)
    external fun hold(key: String, held: String, timeoutMs: Long): String

    @JvmStatic
    external fun release(key: String)
}
