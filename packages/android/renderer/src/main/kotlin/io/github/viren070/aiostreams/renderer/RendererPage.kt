package io.github.viren070.aiostreams.renderer

import android.content.Context
import android.graphics.RectF
import android.net.Uri
import android.os.Build
import android.webkit.ValueCallback
import io.github.aiostreams.renderer.PickedFile
import io.github.aiostreams.renderer.RendererView
import io.github.aiostreams.renderer.WebPage
import io.github.viren070.aiostreams.bridge.AppIdentity
import io.github.viren070.aiostreams.bridge.PORT
import io.github.viren070.aiostreams.bridge.Page
import io.github.viren070.aiostreams.bridge.WebApp
import io.github.viren070.aiostreams.bridge.displayName
import io.github.viren070.aiostreams.bridge.pageScript
import io.github.viren070.aiostreams.bridge.readMessage
import kotlinx.serialization.json.JsonObject
import kotlin.concurrent.thread

class RendererPage(
    private val context: Context,
    private val chooseFiles: (multiple: Boolean, picked: ValueCallback<Array<Uri>>) -> Unit,
    private val openIntent: (link: String) -> Unit,
    private val failed: (reason: String) -> Unit,
    private val thumbnail: (path: String) -> ByteArray?,
) : Page, RendererView.Listener {
    private var onMessage: (String, JsonObject) -> Unit = { _, _ -> }

    override val view = RendererView(context)
    override var connected = false
        private set
    override val pixelRatio get() = view.pixelRatio

    override fun start(identity: AppIdentity, storage: String?, onMessage: (String, JsonObject) -> Unit) {
        this.onMessage = onMessage
        val page = WebPage(
            folder = "web",
            address = WebApp.ADDRESS,
            userAgent = "Mozilla/5.0 (Linux; Android ${Build.VERSION.RELEASE}; ${Build.MODEL}) AIOStreams/${identity.version}",
            port = PORT,
            startScript = pageScript(context, identity, storage, renderer = true),
            files = { path -> thumbnail("/$path") },
        )
        view.start(page, this)
    }

    override fun onMessage(message: String) {
        connected = true
        readMessage(message, onMessage)
    }

    override fun onLink(url: String) = WebApp.openLink(context, Uri.parse(url), openIntent)

    override fun onFailed(reason: String) = failed(reason)

    override fun onPickFiles(multiple: Boolean) = chooseFiles(multiple) { uris ->
        thread {
            val files = uris.orEmpty().mapNotNull(::read)
            view.post { view.picked(files) }
        }
    }

    private fun read(uri: Uri): PickedFile? = runCatching {
        val resolver = context.contentResolver
        val bytes = resolver.openInputStream(uri)?.use { it.readBytes() } ?: return null
        PickedFile(displayName(context, uri) ?: uri.lastPathSegment.orEmpty(), resolver.getType(uri).orEmpty(), bytes)
    }.getOrNull()

    override fun send(json: String) = view.send(json)

    override fun showCompletions(names: List<String>) = view.showCompletions(names)

    override fun cut(hole: RectF?, topRadius: Float, bottomRadius: Float) = view.cut(hole, topRadius, bottomRadius)

    override fun readStorage(read: (String?) -> Unit) = read(RendererView.savedStorage(context))

    override fun close() {
        connected = false
    }

    override fun destroy() = view.stop()
}
