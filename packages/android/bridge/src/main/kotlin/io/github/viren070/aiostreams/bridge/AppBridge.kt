package io.github.viren070.aiostreams.bridge

import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import kotlinx.serialization.json.JsonObject

/** Whatever the page reads from `window.aiostreamsApp` as it starts. */
data class AppIdentity(
    val version: String,
    val device: String,
    val deviceId: String,
    val tv: Boolean,
    /** A speech recogniser the page can ask for. */
    val voice: Boolean,
    /** Picture-in-picture, which many TVs leave out. */
    val pip: Boolean,
    /** The video drawn small where the page leaves room, for its mini player and previews. */
    val miniPlayer: Boolean,
    /** A controller's buttons sent as `gamepad` messages, so the page leaves the gamepad API alone. */
    val gamepadButtons: Boolean,
    /** The system's 24-hour clock setting, which the web view's time formats ignore. */
    val hours24: Boolean,
    /** Torrents streamed by the app's own engine. */
    val torrents: Boolean,
    /** Usenet releases streamed by the app's own engine. */
    val usenet: Boolean,
)

/**
 * The page's `window.aiostreamsApp`, the apps' protocol carried by a web
 * message listener. Only pages from [origins] get it.
 */
class AppBridge(
    webView: WebView,
    origins: Set<String>,
    identity: AppIdentity,
    storage: String?,
    private val onMessage: (type: String, message: JsonObject) -> Unit,
) {
    private var reply: JavaScriptReplyProxy? = null

    init {
        check(supported()) { "This WebView is too old to host the app" }
        WebViewCompat.addWebMessageListener(webView, PORT, origins) { _, message, _, isMainFrame, replyProxy ->
            if (!isMainFrame) return@addWebMessageListener
            // A page that loads again brings a new proxy, announced by its first message.
            reply = replyProxy
            message.data?.let { readMessage(it, onMessage) }
        }
        WebViewCompat.addDocumentStartJavaScript(webView, pageScript(webView.context, identity, storage), origins)
    }

    /** Whether a page is listening. */
    val connected: Boolean
        get() = reply != null

    /** On the main thread only. */
    fun send(json: String) {
        reply?.postMessage(json)
    }

    /** Stops sending to a page whose renderer is gone. */
    fun close() {
        reply = null
    }

    companion object {
        fun supported() =
            WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) &&
                WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
    }
}
