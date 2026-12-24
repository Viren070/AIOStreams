package io.github.viren070.aiostreams.renderer

import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.core.content.edit
import io.github.aiostreams.renderer.RendererView
import io.github.viren070.aiostreams.bridge.Page
import java.io.File

/**
 * Whether our own renderer shows the page in place of the WebView.
 * Each keeps the page's storage in a place of its own, so a change takes it along.
 */
class RendererChoice(private val context: Context, private val byDefault: Boolean, webViewUsable: () -> Boolean) {
    private val saved = context.getSharedPreferences("renderer", Context.MODE_PRIVATE)
    private val handedOver = File(context.filesDir, "page-storage.json")
    private var choosing = false
    private val main = Handler(Looper.getMainLooper())
    private val settled = Runnable(::worked)

    val chosen get() = saved.getBoolean(CHOSEN, false)

    val moveDue get() = byDefault && !saved.contains(CHOSEN)

    init {
        // Nothing to hand over from a WebView that never ran or can't start.
        if (moveDue && (!File(context.dataDir, "app_webview").exists() || !webViewUsable())) save(true, null)
    }

    fun choose(own: Boolean, page: Page, restart: () -> Unit) {
        if (own == chosen || choosing) return
        choosing = true
        page.readStorage {
            save(own, it)
            restart()
        }
    }

    fun giveUp() = save(false, RendererView.savedStorage(context))

    fun takeStorage(): String? {
        if (!handedOver.exists()) return null
        return handedOver.readText().also { handedOver.delete() }
    }

    private fun save(own: Boolean, storage: String?) {
        if (storage != null) handedOver.writeText(storage)
        saved.edit(commit = true) {
            putBoolean(CHOSEN, own)
            remove(STARTED)
            remove(FAILURES)
        }
    }

    /** Whether the last starts crashed within moments, as [crashed] tells of the run going at a time. */
    fun keepsFailing(crashed: (at: Long) -> Boolean): Boolean {
        val started = saved.getLong(STARTED, 0)
        if (started != 0L) saved.edit(commit = true) {
            remove(STARTED)
            if (crashed(started)) putInt(FAILURES, saved.getInt(FAILURES, 0) + 1)
        }
        return saved.getInt(FAILURES, 0) >= MOST_FAILURES
    }

    /** Counts as failed if the app crashes before the page has been up a little while or been left. */
    fun starting() {
        saved.edit(commit = true) { putLong(STARTED, System.currentTimeMillis()) }
        main.postDelayed(settled, SETTLED_MS)
    }

    fun worked() {
        main.removeCallbacks(settled)
        saved.edit {
            remove(STARTED)
            remove(FAILURES)
        }
    }

    private companion object {
        const val CHOSEN = "chosen"
        const val STARTED = "started"
        const val FAILURES = "failures"
        const val MOST_FAILURES = 2
        const val SETTLED_MS = 60_000L
    }
}
