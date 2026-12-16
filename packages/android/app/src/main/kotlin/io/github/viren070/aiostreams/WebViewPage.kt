package io.github.viren070.aiostreams

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF
import android.net.Uri
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.webkit.ValueCallback
import android.widget.FrameLayout
import io.github.viren070.aiostreams.bridge.AppBridge
import io.github.viren070.aiostreams.bridge.AppIdentity
import io.github.viren070.aiostreams.bridge.Page
import io.github.viren070.aiostreams.bridge.WebApp
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject

class WebViewPage(
    context: Context,
    tv: Boolean,
    devUrl: String?,
    chooseFiles: (multiple: Boolean, picked: ValueCallback<Array<Uri>>) -> Unit,
    openIntent: (link: String) -> Unit,
    rendererGone: (crashed: Boolean) -> Unit,
    thumbnail: (path: String) -> ByteArray?,
) : Page {
    private val web = AppWebView(context, tv)
    private val hole = Hole(context)
    private val app = WebApp(devUrl).apply { configure(web, chooseFiles, openIntent, rendererGone, thumbnail) }
    private var bridge: AppBridge? = null
    private var overScroll = web.overScrollMode

    override val view = FrameLayout(context).apply {
        addView(web, MATCH_PARENT, MATCH_PARENT)
        addView(hole, MATCH_PARENT, MATCH_PARENT)
    }
    override val connected get() = bridge?.connected == true
    override val pixelRatio get() = web.resources.displayMetrics.density

    override fun start(identity: AppIdentity, storage: String?, onMessage: (String, JsonObject) -> Unit) {
        bridge = AppBridge(web, app.origins, identity, storage, onMessage)
        web.loadUrl(app.startUrl)
    }

    override fun send(json: String) {
        bridge?.send(json)
    }

    override fun goBack(): Boolean {
        if (!web.canGoBack()) return false
        web.goBack()
        return true
    }

    override fun showCompletions(names: List<String>) = web.showCompletions(names)

    override fun cut(hole: RectF?, topRadius: Float, bottomRadius: Float) {
        this.hole.set(hole, topRadius, bottomRadius)
        if (hole == null) {
            web.overScrollMode = overScroll
            return
        }
        if (web.overScrollMode != View.OVER_SCROLL_NEVER) overScroll = web.overScrollMode
        // The page stretches as a whole, which the video under it can't follow.
        web.overScrollMode = View.OVER_SCROLL_NEVER
    }

    override fun readStorage(read: (String?) -> Unit) =
        web.evaluateJavascript("JSON.stringify(Object.entries(localStorage))") { read(Json.decodeFromString<String?>(it)) }

    override fun close() {
        bridge?.close()
    }

    override fun destroy() = web.destroy()
}

/** Over the page, clearing it where the video is: the page can be cut round, a video surface can't. */
private class Hole(context: Context) : View(context) {
    private val clear = Paint(Paint.ANTI_ALIAS_FLAG).apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR) }
    private val outline = Path()
    private val radii = FloatArray(8)

    init {
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    fun set(hole: RectF?, topRadius: Float, bottomRadius: Float) {
        radii.fill(topRadius, 0, 4)
        radii.fill(bottomRadius, 4, 8)
        outline.rewind()
        if (hole != null) outline.addRoundRect(hole, radii, Path.Direction.CW)
        invalidate()
    }

    override fun onDraw(canvas: Canvas) = canvas.drawPath(outline, clear)
}