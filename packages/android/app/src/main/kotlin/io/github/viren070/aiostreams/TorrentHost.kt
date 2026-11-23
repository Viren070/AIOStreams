package io.github.viren070.aiostreams

import android.app.ActivityManager
import android.app.UiModeManager
import android.content.Context
import android.content.res.Configuration
import io.github.viren070.aiostreams.natives.Torrents
import java.io.File

/** The process's one torrent host, which the page's streams and the downloads share. */
object TorrentHost : Torrents.Listener {
    /** Where the page's messages go while it shows. */
    @Volatile
    var send: ((String) -> Unit)? = null

    override fun onMessage(json: String) {
        send?.invoke(json)
    }

    /** Once per process; later calls do nothing. */
    fun start(context: Context) {
        Torrents.start(File(context.filesDir, "torrents").path, profile(context), this)
    }

    private fun profile(context: Context) = when {
        context.getSystemService(ActivityManager::class.java).isLowRamDevice -> "lite"
        context.getSystemService(UiModeManager::class.java).currentModeType ==
            Configuration.UI_MODE_TYPE_TELEVISION -> "tv"
        else -> "phone"
    }
}
