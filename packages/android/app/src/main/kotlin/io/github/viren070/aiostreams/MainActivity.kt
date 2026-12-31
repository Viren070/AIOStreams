package io.github.viren070.aiostreams

import android.Manifest
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.ContentValues
import android.content.Intent
import android.app.NotificationManager
import android.app.UiModeManager
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.storage.StorageManager
import android.provider.MediaStore
import android.provider.Settings
import android.text.format.DateFormat
import android.text.format.Formatter
import android.util.Base64
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.BackEventCompat
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.Lifecycle
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import io.github.viren070.aiostreams.bridge.AppIdentity
import io.github.viren070.aiostreams.bridge.Page
import io.github.viren070.aiostreams.downloads.DownloadChannel
import io.github.viren070.aiostreams.logs.AppLog
import io.github.viren070.aiostreams.mpv.MpvEngine
import io.github.viren070.aiostreams.natives.EngineHost
import io.github.viren070.aiostreams.playback.Change
import io.github.viren070.aiostreams.playback.PlayerChannel
import io.github.viren070.aiostreams.playback.PlayerProtocol
import io.github.viren070.aiostreams.renderer.RendererChoice
import io.github.viren070.aiostreams.renderer.RendererPage
import io.github.viren070.aiostreams.playback.Sound
import io.github.viren070.aiostreams.playback.VideoOutcome
import io.github.viren070.aiostreams.playback.VideoRequest
import `is`.xyz.mpv.AudioEncoder
import java.io.File
import java.util.UUID
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.floatOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

/** The video beneath, the page over it, and the bridge between them. */
class MainActivity : ComponentActivity() {
    private lateinit var page: Page
    private lateinit var playback: Playback
    private lateinit var player: PlayerChannel
    private lateinit var downloads: DownloadChannel
    private lateinit var updater: Updater
    private lateinit var pip: PictureInPicture
    private lateinit var mini: MiniPlayer
    private lateinit var focus: AudioFocus
    private lateinit var passthrough: Passthrough
    private val youtube = YouTube { message -> runOnUiThread { page.send(message) } }
    private lateinit var controller: ListenableFuture<MediaController>
    private val screen = PlayerWindow(this)
    private val renderer by lazy { RendererChoice(this, byDefault = onTv()) { webViewUsable(this) } }
    private val levels by lazy { Levels(this) }
    private val watchNext by lazy { WatchNext(this) }
    private val trustedRoots by lazy { MpvEngine.trustedRoots(this).toByteArray() }
    /** Run once the notification question is answered, either way. */
    private var afterNotifications: (() -> Unit)? = null
    private val notifications = registerForActivityResult(ActivityResultContracts.RequestPermission()) {
        val next = afterNotifications
        afterNotifications = null
        next?.invoke()
    }
    /** A save waiting on storage access, run either way so a refusal reports as a failure. */
    private var unsaved: (() -> Unit)? = null
    private val storage = registerForActivityResult(ActivityResultContracts.RequestPermission()) {
        val save = unsaved
        unsaved = null
        save?.invoke()
    }
    private val pickDownloadFolder = registerForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
        uri ?: return@registerForActivityResult
        val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
        runCatching {
            contentResolver.takePersistableUriPermission(uri, flags)
            Downloads.setFolder(this, uri)
        }.onFailure {
            AppLog.w("downloads", "taking folder permission for $uri", it)
            Toast.makeText(this, R.string.download_folder_unavailable, Toast.LENGTH_LONG).show()
        }
    }
    private val players = ExternalPlayers(this, ::receiveLink)
    /** `aiostreams://` links, held until the page listens. */
    private val links = ArrayDeque<String>()
    private var linksReady = false
    /** Videos other apps asked this one to play, by address, until the page is done with them. */
    private val requests = mutableMapOf<String, VideoRequest>()
    private var picked: ValueCallback<Array<Uri>>? = null
    private val pickFiles = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        picked?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(it.resultCode, it.data))
        picked = null
    }
    private val voice = Voice(this) { page.send(it) }
    private lateinit var frameRates: FrameRateMatch
    /** False when onCreate only showed the outdated WebView message. */
    private val started get() = ::page.isInitialized
    /** The page's renderer ended, leaving a web view that can't be used. */
    private var pageGone = false
    private var splash: View? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        // The starting theme's logo would show wherever the page is see-through.
        setTheme(R.style.Theme_AIOStreams)
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) splashScreen.setOnExitAnimationListener { it.remove() }
        if (renderer.chosen && renderer.keepsFailing { Crashes.crashed(this, it) }) stopUsingRenderer()
        val own = renderer.chosen
        if (!own && !webViewUsable(this)) return setContentView(outdatedWebView(this))
        // The page is dark whatever the system's theme, so the bars keep light icons.
        val dark = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT) { true }
        enableEdgeToEdge(dark, dark)
        // Even this starts the WebView's own process.
        if (!own) WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG || BuildConfig.INSPECTABLE)

        playback = Playback(this) { engine ->
            if (::page.isInitialized) page.send(buildJsonObject {
                put("type", "player-engine")
                put("name", engine)
            })
        }
        // Edge to edge: the page keeps clear of the system bars with its own safe-area insets.
        val thumbnail = { path: String -> if (::player.isInitialized) player.thumbnail(path) else null }
        page = if (own) {
            RendererPage(this, ::chooseFiles, players::open, ::onRendererFailed, thumbnail)
        } else {
            val devUrl = BuildConfig.WEB_URL.ifEmpty { null }
            WebViewPage(this, onTv(), devUrl, ::chooseFiles, players::open, ::onRendererGone, thumbnail)
        }
        val splash = View(this).apply { setBackgroundResource(R.drawable.splash) }
        this.splash = splash
        setContentView(FrameLayout(this).apply {
            addView(playback.stage, MATCH_PARENT, MATCH_PARENT)
            addView(page.view, MATCH_PARENT, MATCH_PARENT)
            addView(splash, MATCH_PARENT, MATCH_PARENT)
        })
        mini = MiniPlayer(playback.stage, page) { playback.subtitlesShown = it }
        val queue = Downloads.queue(this)
        queue.send = { message -> runOnUiThread { page.send(message) } }
        downloads = DownloadChannel(queue, onAdd = { askForNotifications() })
        frameRates = FrameRateMatch(
            this,
            hold = {
                val playing = !player.paused
                if (playing) player.change(Change(paused = true))
                playing
            },
            resume = { player.change(Change(paused = false)) },
            hasFile = { player.hasFile },
        )
        passthrough = Passthrough(this) { player.outputChanged() }
        player = PlayerChannel(
            playback.engine,
            send = { page.send(it) },
            isLocal = queue::isLocal,
            requested = requests::get,
            leftRequested = ::leftRequested,
            subtitles = File(cacheDir, "subtitles"),
            fontFile = { MpvEngine.subtitleFont(this, it) },
            beforeLoad = { playback.beforeLoad(player) },
            fallBack = { playback.fallBack(player) },
            frameRate = frameRates::match,
            showVideo = playback::showVideo,
            passthrough = passthrough::supported,
            trustedRoots = { trustedRoots },
        )
        val identity = AppIdentity(
            BuildConfig.VERSION_NAME,
            deviceName(),
            deviceId(),
            onTv(),
            voice.available,
            PlayerProtocol.declaration(onTv(), PictureInPicture.supported(this)),
            gamepadButtons = true,
            findsServers = true,
            hours24 = DateFormat.is24HourFormat(this),
            torrents = true,
            usenet = true,
        )
        Engines.send = { json -> runOnUiThread { page.send(json) } }
        Engines.start(this)
        updater = Updater(this, ::askForNotifications) { page.send(it) }
        pip = PictureInPicture(this, playback.stage)
        focus = AudioFocus(
            this,
            pause = { player.change(Change(paused = true)) },
            resume = { player.change(Change(paused = false)) },
            expectedDrop = frameRates::relinking,
        )
        player.start()
        OpenedVideos.playing = player::outcome
        player.session.addListener(object : Player.Listener {
            override fun onEvents(player: Player, events: Player.Events) = onPlayerChanged()
        })
        PlaybackService.player = player.session
        PlaybackService.expectedDrop = frameRates::relinking
        // Connecting starts the service, which takes over the notification once playback starts.
        controller = MediaController.Builder(this, SessionToken(this, ComponentName(this, PlaybackService::class.java)))
            .buildAsync()
        players.restore(savedInstanceState)
        // A recreated activity has handled the link it was started with.
        if (savedInstanceState == null) receiveLink(intent)
        getSystemService(NotificationManager::class.java).cancel(UpdatedReceiver.NOTIFICATION)
        if (own) {
            AppLog.i("page", "shown by the app's own renderer")
            renderer.starting()
        }
        page.start(identity, renderer.takeStorage(), ::onMessage)

        // The page's own Back closes what is open, leaves the player and goes back, and
        // says `exit` on its first page.
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                when {
                    page.connected -> page.send(buildJsonObject { put("type", "back") })
                    page.goBack() -> Unit
                    else -> finish()
                }
            }

            override fun handleOnBackStarted(backEvent: BackEventCompat) {
                page.send(buildJsonObject {
                    put("type", "back-gesture")
                    put("event", "start")
                    put("fromRight", backEvent.swipeEdge == BackEventCompat.EDGE_RIGHT)
                })
            }

            override fun handleOnBackProgressed(backEvent: BackEventCompat) {
                page.send(buildJsonObject {
                    put("type", "back-gesture")
                    put("event", "move")
                    put("progress", backEvent.progress)
                })
            }

            override fun handleOnBackCancelled() {
                page.send(buildJsonObject {
                    put("type", "back-gesture")
                    put("event", "cancel")
                })
            }
        })
    }

    private fun onMessage(type: String, message: JsonObject) {
        // Loaded, so its storage can be read; it stays under the splash until it moves.
        if (renderer.moveDue) return chooseRenderer(true)
        if (player.handle(type, message) || downloads.handle(type, message) || updater.handle(type, message)) return
        if (toEngine(type, message)) return
        when (type) {
            "app-info" -> page.send(buildJsonObject {
                put("type", "app-info")
                put("app", BuildConfig.VERSION_NAME)
                put("platform", "android")
                put("mpv", playback.engine.property("mpv-version"))
                put("ffmpeg", playback.engine.property("ffmpeg-version"))
                put("engine", EngineHost.version())
                put("player", playback.engine.description)
                put("ac3Encoder", AudioEncoder.has("ac3"))
                put("renderer", renderer.chosen)
            })
            "renderer" -> chooseRenderer(message["own"]?.jsonPrimitive?.booleanOrNull == true)
            "fullscreen" -> setFullscreen(message["value"]?.jsonPrimitive?.booleanOrNull ?: !screen.fullscreen)
            "pip" -> pip.enter()
            "levels" -> page.send(buildJsonObject {
                put("type", "levels")
                put("volume", levels.volume)
                put("brightness", levels.brightness)
            })
            "set-level" -> {
                val value = message["value"]?.jsonPrimitive?.floatOrNull
                when (message["level"]?.jsonPrimitive?.content) {
                    "volume" -> value?.let(levels::setVolume)
                    "brightness" -> levels.setBrightness(value)
                }
            }
            "web-error" -> AppLog.e("page", pageText(message))
            "log" -> if (message["level"]?.jsonPrimitive?.content == "warn") {
                AppLog.w("page", pageText(message))
            } else {
                AppLog.i("page", pageText(message))
            }
            "exit" -> moveTaskToBack(true)
            "splash-shown" -> removeSplash()
            "links-ready" -> {
                // For a page without a splash of its own.
                removeSplash()
                linksReady = true
                sendLinks()
            }
            "player-engine" -> message["name"]?.jsonPrimitive?.contentOrNull?.let { playback.choose(it, player) }
            "player-retry" -> message["name"]?.jsonPrimitive?.contentOrNull?.let { playback.retry(it, player) }
            "player-frame" -> runOnUiThread {
                mini.place(message)
                frameRates.framed = message["frame"] is JsonObject
            }
            // A TV would blank to switch modes.
            "player-controls" -> if (!onTv()) {
                message["shown"]?.jsonPrimitive?.booleanOrNull?.let { runOnUiThread { frameRates.controls(it) } }
            }
            "player-settings" -> {
                player.setSettings(PlayerProtocol.settings(message))
                message["frameRate"]?.jsonPrimitive?.booleanOrNull?.let { frameRates.enabled = it }
                message["tunneling"]?.jsonPrimitive?.booleanOrNull?.let { playback.tunneling = it }
                message["dolbyVision"]?.jsonPrimitive?.booleanOrNull?.let { playback.dolbyVision = it }
                message["upscaling"]?.jsonPrimitive?.booleanOrNull?.let { playback.upscaling = it }
                playback.sound = Sound(
                    dialogueBoost = message["dialogueBoost"]?.jsonPrimitive?.intOrNull ?: 0,
                    nightMode = message["nightMode"]?.jsonPrimitive?.booleanOrNull == true,
                    ac3Encode = message["ac3Encode"]?.jsonPrimitive?.booleanOrNull == true,
                )
            }
            "youtube-resolve" -> youtube.resolve(
                message["request"]?.jsonPrimitive?.contentOrNull.orEmpty(),
                message["id"]?.jsonPrimitive?.contentOrNull.orEmpty(),
            )
            "keyboard-completions" -> page.showCompletions(
                (message["items"] as? JsonArray)?.mapNotNull { it.jsonPrimitive.contentOrNull }.orEmpty(),
            )
            "watch-next" -> watchNext.publish((message["items"] as? JsonArray)?.filterIsInstance<JsonObject>().orEmpty())
            "voice-search" -> voice.listen()
            "voice-cancel" -> voice.cancel()
            "download-folder" -> runOnUiThread(::chooseDownloadFolder)
            "save-file" -> saveFile(
                message["name"]?.jsonPrimitive?.contentOrNull ?: "aiostreams.txt",
                message["mime"]?.jsonPrimitive?.contentOrNull ?: "text/plain",
                message["text"]?.jsonPrimitive?.contentOrNull.orEmpty(),
            )
            "mpv-config" -> sendMpvConfig()
            "mpv-config-save" -> {
                MpvEngine.configFile(this).writeText(message["text"]?.jsonPrimitive?.content.orEmpty())
                (playback.engine as? MpvEngine)?.reloadConfig()
                sendMpvConfig()
            }
            "mpv-shaders" -> sendMpvShaders()
            "mpv-shader-add" -> {
                MpvEngine.addShader(
                    this,
                    message["name"]?.jsonPrimitive?.content.orEmpty(),
                    message["text"]?.jsonPrimitive?.content.orEmpty(),
                )
                (playback.engine as? MpvEngine)?.reloadShaders()
                sendMpvShaders()
            }
            "mpv-shader-remove" -> {
                MpvEngine.removeShader(this, message["name"]?.jsonPrimitive?.content.orEmpty())
                (playback.engine as? MpvEngine)?.reloadShaders()
                sendMpvShaders()
            }
            "subtitle-font" -> keepSubtitleFont(
                message["name"]?.jsonPrimitive?.contentOrNull.orEmpty(),
                message["data"]?.jsonPrimitive?.contentOrNull,
            )
            "diagnostics" -> {
                val web = message["web"]?.jsonPrimitive?.contentOrNull
                val server = message["server"]?.jsonPrimitive?.contentOrNull
                // Reading the log takes a moment.
                Thread {
                    val text = diagnostics(this, playback.engine, web, server)
                    runOnUiThread {
                        page.send(buildJsonObject {
                            put("type", "diagnostics")
                            put("text", text)
                        })
                    }
                }.start()
            }
            "licenses" -> Thread {
                val answer = Licenses.answer(this)
                runOnUiThread { page.send(answer) }
            }.start()
            "find-servers" -> Thread {
                val answer = ServerFinder.answer()
                runOnUiThread { page.send(answer) }
            }.start()
            "crash-report" -> Thread {
                val report = runCatching { Crashes.last(this) }.getOrNull()
                runOnUiThread {
                    page.send(buildJsonObject {
                        put("type", "crash-report")
                        if (report != null) {
                            put("at", report.at)
                            put("summary", report.summary)
                            put("details", report.details)
                            if (report.page) put("page", true)
                        }
                    })
                }
            }.start()
            "crash-seen" -> message["at"]?.jsonPrimitive?.longOrNull?.let { Crashes.seen(this, it) }
        }
    }

    private fun removeSplash() = runOnUiThread {
        splash?.let { (it.parent as? ViewGroup)?.removeView(it) }
        splash = null
    }

    /** Into the shared Downloads folder, which needs storage access before Android 10. */
    private fun saveFile(name: String, mime: String, text: String) {
        val permission = Manifest.permission.WRITE_EXTERNAL_STORAGE
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q &&
            checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED
        ) {
            unsaved = { writeFile(name, mime, text) }
            storage.launch(permission)
            return
        }
        writeFile(name, mime, text)
    }

    private fun writeFile(name: String, mime: String, text: String) {
        Thread {
            val saved = runCatching {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, name)
                        put(MediaStore.Downloads.MIME_TYPE, mime)
                    }
                    val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                        ?: error("no Downloads entry")
                    contentResolver.openOutputStream(uri)?.use { it.write(text.toByteArray()) }
                        ?: error("no Downloads stream")
                } else {
                    val folder = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                    folder.mkdirs()
                    File(folder, name).writeText(text)
                }
            }
            saved.exceptionOrNull()?.let { AppLog.w("save-file", "saving $name", it) }
            runOnUiThread {
                val note = getString(if (saved.isSuccess) R.string.file_saved else R.string.file_not_saved, name)
                Toast.makeText(this, note, Toast.LENGTH_LONG).show()
            }
        }.start()
    }

    private fun keepSubtitleFont(name: String, data: String?) {
        Thread {
            val kept = runCatching {
                val bytes = data?.let { Base64.decode(it, Base64.DEFAULT) }
                require((bytes?.size ?: 0) <= MAX_FONT_BYTES) { "$name is too big" }
                MpvEngine.keepSubtitleFont(this, name, bytes)
            }
            kept.exceptionOrNull()?.let { AppLog.w("subtitle-font", "keeping $name", it) }
            val answer = buildJsonObject {
                if (kept.isSuccess) {
                    put("type", "subtitle-font")
                } else {
                    put("type", "error")
                    put("message", "subtitle font: ${kept.exceptionOrNull()?.message}")
                }
            }
            runOnUiThread { page.send(answer) }
        }.start()
    }

    private fun chooseDownloadFolder() {
        Thread {
            val folders = Downloads.folders(this)
            val custom = Downloads.customFolder(this)
            val current = Downloads.folder(this)
            val storage = getSystemService(StorageManager::class.java)
            val labels = mutableListOf<String>()
            val actions = mutableListOf<() -> Unit>()
            var checked = -1
            for (folder in folders) {
                if (folder.path == current) checked = labels.size
                labels += getString(
                    R.string.download_folder_free,
                    storage.getStorageVolume(folder)?.getDescription(this) ?: folder.path,
                    Formatter.formatShortFileSize(this, folder.usableSpace),
                )
                actions += { Downloads.setFolder(this, folder) }
            }
            if (custom != null) {
                if (custom.toString() == current) checked = labels.size
                labels += Downloads.customFolderLabel(this, custom)
                actions += { Downloads.setFolder(this, custom) }
            }
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                AlertDialog.Builder(this)
                    .setTitle(R.string.download_folder_title)
                    .setSingleChoiceItems(labels.toTypedArray(), checked) { dialog, which ->
                        actions[which]()
                        dialog.dismiss()
                    }
                    .setNeutralButton(R.string.download_folder_pick) { _, _ ->
                        runCatching { pickDownloadFolder.launch(custom) }.onFailure {
                            AppLog.w("downloads", "opening folder picker", it)
                            Toast.makeText(this, R.string.download_folder_unavailable, Toast.LENGTH_LONG).show()
                        }
                    }
                    .setNegativeButton(android.R.string.cancel, null)
                    .show()
            }
        }.start()
    }

    private fun onPlayerChanged() {
        val session = player.session
        val playing = session.playWhenReady && session.playbackState != Player.STATE_IDLE
        screen.keepAwake(playing)
        focus.update(playing)
        pip.update(playing && session.item?.pip == true, session.videoSize)
        noteDoing()
    }

    private fun noteDoing() {
        if (!started) return
        val session = player.session
        val shown = lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)
        val what = when {
            session.playbackState == Player.STATE_IDLE -> if (shown) "browsing" else "nothing playing"
            session.playWhenReady -> "playing"
            else -> "paused"
        }
        val where = when {
            isInPictureInPictureMode -> " in picture-in-picture"
            !shown -> " in the background"
            else -> ""
        }
        Crashes.doing(this, what + where)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        receiveLink(intent)
    }

    private fun receiveLink(intent: Intent?) {
        if (intent?.action == OpenVideoActivity.ACTION_PLAY) {
            OpenVideoActivity.requestOf(this, intent)?.let(::play)
            return
        }
        intent?.data?.takeIf { it.scheme == "aiostreams" }?.let { receiveLink(it.toString()) }
    }

    private fun play(request: VideoRequest) {
        requests[request.url] = request
        val link = StringBuilder("aiostreams://open?url=").append(Uri.encode(request.url))
        request.title?.let { link.append("&name=").append(Uri.encode(it)) }
        if (request.startMs > 0) link.append("&start=").append(request.startMs)
        link.append("&request=").append(Uri.encode(request.id))
        receiveLink(link.toString())
    }

    private fun leftRequested(request: VideoRequest, outcome: VideoOutcome, closed: Boolean) {
        requests.remove(request.url, request)
        OpenedVideos.leave(request.id, outcome)
        // The asking app shows again, unless another app's video takes over or this one plays on in the mini player.
        val back = closed && requests.isEmpty() && !mini.framed
        if (back && lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) moveTaskToBack(true)
    }

    private fun receiveLink(url: String) {
        links += url
        sendLinks()
    }

    private fun sendLinks() {
        while (linksReady && links.isNotEmpty()) {
            page.send(buildJsonObject {
                put("type", "link")
                put("url", links.removeFirst())
            })
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        players.save(outState)
    }

    private fun sendMpvConfig() = page.send(buildJsonObject {
        put("type", "mpv-config")
        put("text", MpvEngine.configFile(this@MainActivity).takeIf { it.exists() }?.readText().orEmpty())
    })

    private fun sendMpvShaders() = page.send(buildJsonObject {
        put("type", "mpv-shaders")
        put("names", JsonArray(MpvEngine.shaders(this@MainActivity).map { JsonPrimitive(it.name) }))
    })

    private fun setFullscreen(on: Boolean) {
        screen.setFullscreen(on)
        page.send(buildJsonObject {
            put("type", "fullscreen")
            put("value", on)
        })
    }

    /** Any type: subtitle formats rarely carry a MIME type the picker knows, and the page checks the name. */
    private fun chooseFiles(multiple: Boolean, callback: ValueCallback<Array<Uri>>) {
        picked?.onReceiveValue(null)
        picked = callback
        val intent = { action: String ->
            Intent(action)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("*/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple)
        }
        val open = intent(Intent.ACTION_OPEN_DOCUMENT)
        // Some TVs' file managers hang on GET_CONTENT, and a TV without one has a stub for OPEN_DOCUMENT that cancels.
        val canOpen = packageManager.queryIntentActivities(open, 0)
            .any { it.activityInfo.packageName != TV_STUBS }
        try {
            pickFiles.launch(if (canOpen) open else intent(Intent.ACTION_GET_CONTENT))
        } catch (_: ActivityNotFoundException) {
            picked = null
            callback.onReceiveValue(null)
        }
    }

    private val buttons = GamepadButtons { input, down ->
        page.send(buildJsonObject {
            put("type", "gamepad")
            put("input", input)
            put("down", down)
        })
    }

    private fun pageText(message: JsonObject) =
        message["message"]?.jsonPrimitive?.content.orEmpty().take(MAX_PAGE_TEXT)

    /** Asked on the first download, whose progress shows in one, and before an update. */
    private fun askForNotifications(then: () -> Unit = {}) {
        val permission = Manifest.permission.POST_NOTIFICATIONS
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED
        ) {
            return then()
        }
        afterNotifications = then
        notifications.launch(permission)
    }

    private fun toEngine(type: String, message: JsonObject) =
        (type.startsWith("stream-") || type.startsWith("torrent-") || type.startsWith("engine-")) &&
        EngineHost.send(message.toString())

    /** Kept by the app, as the page's storage goes with the address it loads from. */
    private fun onTv() =
        getSystemService(UiModeManager::class.java).currentModeType == Configuration.UI_MODE_TYPE_TELEVISION

    private fun deviceId(): String {
        val saved = getSharedPreferences("device", MODE_PRIVATE)
        return saved.getString("id", null)
            ?: UUID.randomUUID().toString().replace("-", "").also { saved.edit().putString("id", it).apply() }
    }

    private fun deviceName(): String =
        Settings.Global.getString(contentResolver, Settings.Global.DEVICE_NAME) ?: Build.MODEL

    /**
     * Starts the page again in a new activity, once it shows: Android ends a
     * renderer behind other apps to free memory, and would end a new one too.
     */
    private fun onRendererGone(crashed: Boolean) {
        val shown = lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)
        Crashes.rendererGone(this, crashed, shown)
        replacePage()
    }

    private fun replacePage() {
        pageGone = true
        page.close()
        (page.view.parent as? ViewGroup)?.removeView(page.view)
        if (lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) recreate()
    }

    private fun chooseRenderer(own: Boolean) = runOnUiThread { renderer.choose(own, page, ::replacePage) }

    private fun onRendererFailed(reason: String) {
        AppLog.e("renderer", reason)
        stopUsingRenderer()
        replacePage()
    }

    private fun stopUsingRenderer() {
        renderer.giveUp()
        Toast.makeText(this, R.string.renderer_gave_up, Toast.LENGTH_LONG).show()
    }

    override fun onStart() {
        super.onStart()
        if (pageGone) recreate()
    }

    override fun onResume() {
        super.onResume()
        if (started) updater.onResume()
        // Not in onStart, which runs before the lifecycle reaches STARTED.
        noteDoing()
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (started) pip.onUserLeaveHint()
    }

    override fun dispatchTouchEvent(event: MotionEvent): Boolean =
        (started && mini.onTouch(event)) || super.dispatchTouchEvent(event)

    override fun dispatchKeyEvent(event: KeyEvent): Boolean =
        (started && buttons.handle(event)) || super.dispatchKeyEvent(event)

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        mini.pictureInPicture(isInPictureInPictureMode)
        page.send(buildJsonObject {
            put("type", "pip")
            put("value", isInPictureInPictureMode)
        })
        // Closing the window, rather than opening it full size, stops playback.
        if (!isInPictureInPictureMode && lifecycle.currentState == Lifecycle.State.CREATED) {
            player.change(Change(paused = true))
        }
        noteDoing()
    }

    override fun onStop() {
        super.onStop()
        if (!started) return
        if (renderer.chosen) renderer.worked()
        val background = player.session.item?.background == true
        if (!isChangingConfigurations && !isInPictureInPictureMode && !background) player.change(Change(paused = true))
        noteDoing()
    }

    override fun onDestroy() {
        if (!started) return super.onDestroy()
        updater.release()
        voice.release()
        Downloads.queue(this).send = null
        Engines.send = null
        MediaController.releaseFuture(controller)
        PlaybackService.player = null
        focus.release()
        passthrough.release()
        youtube.release()
        playback.engine.release()
        page.destroy()
        super.onDestroy()
    }

    private companion object {
        const val TV_STUBS = "com.android.tv.frameworkpackagestubs"
        const val MAX_PAGE_TEXT = 4000
        const val MAX_FONT_BYTES = 20 shl 20
    }
}
