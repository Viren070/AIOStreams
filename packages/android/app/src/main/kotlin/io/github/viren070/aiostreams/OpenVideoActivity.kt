package io.github.viren070.aiostreams

import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import androidx.activity.ComponentActivity
import io.github.viren070.aiostreams.playback.VideoOutcome
import io.github.viren070.aiostreams.playback.VideoRequest
import java.util.UUID

/**
 * A video another app opens with this one. The app's own task plays it; this waits in the
 * asking app's task, as only an activity there can answer, and answers once that task is back.
 */
class OpenVideoActivity : ComponentActivity() {
    private lateinit var id: String
    private var away = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (intent.data?.scheme !in SCHEMES) return finish()
        id = savedInstanceState?.getString(ID) ?: UUID.randomUUID().toString()
        away = savedInstanceState?.getBoolean(AWAY) == true
        if (savedInstanceState == null) startActivity(forward(intent))
        if (callingActivity == null) finish()
    }

    override fun onPause() {
        super.onPause()
        away = true
    }

    override fun onResume() {
        super.onResume()
        if (!away) return
        OpenedVideos.outcome(id)?.let { setResult(RESULT_OK, answer(it)) }
        finish()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putString(ID, id)
        outState.putBoolean(AWAY, away)
    }

    private fun forward(asked: Intent) = Intent(this, MainActivity::class.java)
        .setAction(ACTION_PLAY)
        .setDataAndType(asked.data, asked.type)
        .putExtras(asked)
        .putExtra(ID, id)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        .apply { clipData = asked.clipData }

    companion object {
        const val ACTION_PLAY = "io.github.viren070.aiostreams.PLAY_REQUESTED"
        private const val ID = "aiostreams.request"
        private const val AWAY = "away"
        private val SCHEMES = setOf(ContentResolver.SCHEME_CONTENT, "http", "https")

        /** From the intent [OpenVideoActivity] hands on. */
        fun requestOf(context: Context, intent: Intent): VideoRequest? {
            val uri = intent.data?.takeIf { it.scheme in SCHEMES } ?: return null
            val extras = intent.extras ?: Bundle.EMPTY
            val headers = extras.getStringArray(PlayerExtras.HEADERS).orEmpty().toList()
                .chunked(2)
                .filter { it.size == 2 }
                .associate { (name, value) -> name to value }
            val names = extras.getStringArray(PlayerExtras.SUBTITLE_NAMES)
            val shown = uris(extras, PlayerExtras.SUBTITLES_SHOWN).toSet()
            val subtitles = uris(extras, PlayerExtras.SUBTITLES).mapIndexed { i, subtitle ->
                VideoRequest.Subtitle(subtitle.toString(), names?.getOrNull(i), subtitle in shown)
            }
            return VideoRequest(
                id = extras.getString(ID) ?: return null,
                url = uri.toString(),
                title = extras.getString(PlayerExtras.TITLE) ?: displayName(context, uri),
                startMs = PlayerExtras.millis(extras, PlayerExtras.POSITION) ?: 0,
                headers = headers,
                subtitles = subtitles,
            )
        }

        @Suppress("DEPRECATION")
        private fun uris(extras: Bundle, key: String): List<Uri> =
            extras.getParcelableArray(key)?.filterIsInstance<Uri>().orEmpty()

        private fun displayName(context: Context, uri: Uri): String? {
            if (uri.scheme != ContentResolver.SCHEME_CONTENT) return null
            return runCatching {
                context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                    ?.use { if (it.moveToFirst()) it.getString(0) else null }
            }.getOrNull()
        }

        /** MX Player's callers read ints, VLC's longs. */
        private fun answer(outcome: VideoOutcome) = Intent().apply {
            outcome.positionMs?.let {
                putExtra(PlayerExtras.POSITION, it.toInt())
                putExtra(PlayerExtras.VLC_POSITION, it)
            }
            outcome.durationMs?.let {
                putExtra(PlayerExtras.DURATION, it.toInt())
                putExtra(PlayerExtras.VLC_DURATION, it)
            }
            putExtra(PlayerExtras.END_BY, if (outcome.finished) PlayerExtras.COMPLETED else PlayerExtras.BY_USER)
        }
    }
}
