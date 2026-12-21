package io.github.viren070.aiostreams.bridge

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat
import java.io.ByteArrayInputStream

/**
 * The bundled web app, served from the APK's `assets/web` at a secure origin,
 * or a dev server's page in its place.
 */
class WebApp(private val devUrl: String?) {
    val startUrl: String = devUrl ?: ADDRESS

    val origins: Set<String> = setOfNotNull(ORIGIN, devUrl?.let(::originOf))

    /**
     * `chooseFiles` shows the system's picker for a file input and `openIntent`
     * an `intent:` link, which a WebView can't do on its own. `rendererGone` hears
     * that the page's renderer crashed or was ended, after which `webView` can't
     * be used. `thumbnail` is the JPEG the app serves at a path, called off the
     * main thread.
     */
    @SuppressLint("SetJavaScriptEnabled")
    fun configure(
        webView: WebView,
        chooseFiles: (multiple: Boolean, picked: ValueCallback<Array<Uri>>) -> Unit,
        openIntent: (link: String) -> Unit,
        rendererGone: (crashed: Boolean) -> Unit,
        thumbnail: (path: String) -> ByteArray?,
    ) {
        val assets = WebViewAssetLoader.AssetsPathHandler(webView.context)
        val loader = WebViewAssetLoader.Builder()
            .setDomain(HOST)
            .addPathHandler("/") { path -> assets.handle("web/${path.ifEmpty { "index.html" }}") }
            .build()
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            // Servers on the local network are often plain http.
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            allowFileAccess = false
            allowContentAccess = false
            // A pinch or double tap would otherwise zoom the page.
            setSupportZoom(false)
            // Lets a TV's page lay out wider than the screen's dp and fit it.
            useWideViewPort = true
            loadWithOverviewMode = true
        }
        webView.setBackgroundColor(Color.TRANSPARENT)
        // Kept alive behind other apps, where the page still reports playback.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        }
        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                view: WebView,
                picked: ValueCallback<Array<Uri>>,
                params: FileChooserParams,
            ): Boolean {
                chooseFiles(params.mode == FileChooserParams.MODE_OPEN_MULTIPLE, picked)
                return true
            }
        }
        webView.webViewClient = object : WebViewClientCompat() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest,
            ): WebResourceResponse? =
                request.url.path?.let(thumbnail)?.let { WebResourceResponse("image/jpeg", null, ByteArrayInputStream(it)) }
                    ?: loader.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (originOf(request.url.toString()) in origins) return false
                openLink(view.context, request.url, openIntent)
                return true
            }

            // Unhandled, the WebView ends the whole app with its renderer.
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                rendererGone(detail.didCrash())
                return true
            }
        }
    }

    companion object {
        private const val HOST = "appassets.androidplatform.net"
        private const val ORIGIN = "https://$HOST"

        const val ADDRESS = "$ORIGIN/index.html"

        /** Opens a link that leaves the page, `openIntent` taking a player's. */
        fun openLink(context: Context, link: Uri, openIntent: (link: String) -> Unit) {
            if (link.scheme == "intent") return openIntent(link.toString())
            try {
                context.startActivity(Intent(Intent.ACTION_VIEW, link).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (_: ActivityNotFoundException) {
            }
        }

        private fun originOf(url: String): String? {
            val uri = Uri.parse(url)
            val scheme = uri.scheme ?: return null
            val host = uri.host ?: return null
            return if (uri.port == -1) "$scheme://$host" else "$scheme://$host:${uri.port}"
        }
    }
}
