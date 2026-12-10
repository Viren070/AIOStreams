package io.github.viren070.aiostreams

import android.app.ActivityManager
import android.app.UiModeManager
import android.content.Context
import android.content.res.Configuration
import io.github.viren070.aiostreams.natives.EngineHost
import java.io.File

/** The process's one engine host, which the page's streams and the downloads share. */
object Engines : EngineHost.Listener {
    /** Where the page's messages go while it shows. */
    @Volatile
    var send: ((String) -> Unit)? = null

    override fun onMessage(json: String) {
        send?.invoke(json)
    }

    /** Once per process; later calls do nothing. */
    fun start(context: Context) {
        EngineHost.start(File(context.filesDir, "torrents").path, profile(context), this)
    }

    private fun profile(context: Context) = when {
        context.getSystemService(ActivityManager::class.java).isLowRamDevice -> "lite"
        context.getSystemService(UiModeManager::class.java).currentModeType ==
            Configuration.UI_MODE_TYPE_TELEVISION -> "tv"
        else -> "phone"
    }
}
