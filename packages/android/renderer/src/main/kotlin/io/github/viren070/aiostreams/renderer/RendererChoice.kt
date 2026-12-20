package io.github.viren070.aiostreams.renderer

import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.core.content.edit
import io.github.aiostreams.renderer.RendererView
import java.io.File

/**
 * Whether our own renderer shows the page in place of the WebView, as it does on a TV able to run it
 * unless turned off. Each keeps the page's storage in a place of its own, so a change takes it along.
 */
class RendererChoice(private val context: Context, tv: Boolean, webViewUsable: () -> Boolean) {
    private val saved = context.getSharedPreferences("renderer", Context.MODE_PRIVATE)
    private val handedOver = File(context.filesDir, "page-storage.json")
    private val main = Handler(Looper.getMainLooper())
    private val settled = Runnable(::worked)

    val offered = tv && RendererView.isSupported(context)
    val chosen get() = offered && saved.getBoolean(CHOSEN, false)

    /** The page has run in the WebView with nothing chosen. */
    val moveDue get() = offered && !saved.contains(CHOSEN)

    init {
        // Nothing to hand over from a WebView that never ran or can't start.
        if (moveDue && (!File(context.dataDir, "app_webview").exists() || !webViewUsable())) choose(true, null)
    }

    /** Whether the last starts all ended within moments, as a crash in native code leaves no other trace. */
    val keepsFailing get() = saved.getInt(STARTS, 0) >= MOST_FAILURES

    /** Takes effect as the next page starts, which is given `storage`. */
    fun choose(own: Boolean, storage: String?) {
        if (storage != null) handedOver.writeText(storage)
        saved.edit(commit = true) {
            putBoolean(CHOSEN, own)
            remove(STARTS)
        }
    }

    fun giveUp() = choose(false, RendererView.savedStorage(context))

    fun takeStorage(): String? {
        if (!handedOver.exists()) return null
        return handedOver.readText().also { handedOver.delete() }
    }

    /** Counts as a failed start unless the page is still there a little later, or is left before that. */
    fun starting() {
        saved.edit(commit = true) { putInt(STARTS, saved.getInt(STARTS, 0) + 1) }
        main.postDelayed(settled, SETTLED_MS)
    }

    fun worked() {
        main.removeCallbacks(settled)
        saved.edit { remove(STARTS) }
    }

    private companion object {
        const val CHOSEN = "chosen"
        const val STARTS = "starts"
        const val MOST_FAILURES = 2
        const val SETTLED_MS = 60_000L
    }
}
