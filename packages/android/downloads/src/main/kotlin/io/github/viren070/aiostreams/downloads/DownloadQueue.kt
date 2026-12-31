package io.github.viren070.aiostreams.downloads

import io.github.viren070.aiostreams.logs.AppLog
import java.io.File
import java.io.IOException
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray

/** One running download, for the notification. */
data class Running(val title: String, val bytes: Long, val total: Long?)

/**
 * What the queue has to do, for what keeps the app running while it does;
 * `fetched` counts every byte downloaded since the queue started.
 */
data class Workload(val running: List<Running>, val waiting: Int, val wifiOnly: Boolean, val fetched: Long) {
    val idle get() = running.isEmpty() && waiting == 0
}

/**
 * Downloads the page hands over, as the desktop app's queue does: each runs on
 * its own thread, resumes from what is already on disk, and the queue outlives
 * the app. Everything but the workers runs on the queue's own thread.
 */
class DownloadQueue(
    private val stateFile: File,
    private var folder: String,
    userAgent: String,
    /** False while only a metered network is up. */
    private val unmetered: () -> Boolean,
    private val engine: EngineFiles? = null,
    private val openRoot: (String) -> StorageRoot = { FileStorageRoot(File(it)) },
    private val resolveFolder: (() -> String)? = null,
) {
    /** Messages for the page, in the bridge's `download-state` and `download-progress` shapes. */
    @Volatile
    var send: ((JsonObject) -> Unit)? = null

    @Volatile
    var onWorkload: ((Workload) -> Unit)? = null

    private val thread = Executors.newSingleThreadScheduledExecutor { Thread(it, "downloads") }
    private val workers = Executors.newCachedThreadPool { Thread(it, "download") }
    private val fetcher = Fetcher(userAgent)
    private val json = Json { ignoreUnknownKeys = true }

    private var concurrent = 2
    private var wifiOnly = true
    private var jobs = mutableListOf<Job>()
    private val running = mutableMapOf<String, AtomicBoolean>()
    /** Removed while running: its files go once its worker lets go of them. */
    private val removing = mutableMapOf<String, Job>()
    private val speeds = mutableMapOf<String, Speed>()
    private var fetched = 0L

    @Volatile
    private var localFiles = emptySet<String>()
    private val folderVersion = AtomicInteger(0)

    init {
        post {
            val saved = runCatching { json.decodeFromString<Saved>(stateFile.readText()) }.getOrNull() ?: Saved()
            concurrent = saved.concurrent
            wifiOnly = saved.wifiOnly
            jobs = saved.jobs.toMutableList()
            for (job in jobs) if (job.state == State.Downloading) job.state = State.Queued
            changed()
        }
        resolveFolderAsync()
        thread.scheduleWithFixedDelay(::reportProgress, PROGRESS_MS, PROGRESS_MS, TimeUnit.MILLISECONDS)
    }

    private fun resolveFolderAsync(onResolved: ((String) -> Unit)? = null) {
        val resolver = resolveFolder ?: run {
            if (onResolved != null) post { onResolved(folder) }
            return
        }
        val version = folderVersion.get()
        workers.execute {
            val resolved = runCatching { resolver() }.getOrNull()
            post {
                if (resolved != null && folderVersion.get() == version) {
                    folder = resolved
                }
                if (onResolved != null) onResolved(folder)
            }
        }
    }

    fun add(specs: List<DownloadSpec>) {
        resolveFolderAsync { destination ->
            for (spec in specs) {
                if (jobs.any { it.spec.id == spec.id }) continue
                val problem = runCatching { check(spec) }.exceptionOrNull()
                if (problem != null) {
                    AppLog.w(TAG, "download ${spec.id}: ${problem.message}")
                    send?.invoke(buildJsonObject {
                        put("type", "error")
                        put("message", "Can't download ${spec.title}: ${problem.message}")
                    })
                    continue
                }
                jobs += Job(spec, destination)
            }
            changed()
        }
    }

    fun pause(id: String) = post {
        running[id]?.set(true)
        setState(id, { it != State.Done }, State.Paused)
        changed()
    }

    fun resume(id: String) = post {
        setState(id, { it == State.Paused }, State.Queued)
        changed()
    }

    fun retry(id: String) = post {
        setState(id, { it == State.Failed }, State.Queued)
        changed()
    }

    fun remove(id: String, files: Boolean) = post {
        val job = jobs.find { it.spec.id == id } ?: return@post
        jobs.remove(job)
        val stop = running[id]
        if (stop != null) {
            stop.set(true)
            if (files) removing[id] = job
        } else if (files) {
            deleteFiles(job)
        }
        changed()
    }

    fun list() = post(::changed)

    fun configure(concurrent: Int, wifiOnly: Boolean) = post {
        this.concurrent = concurrent.coerceIn(1, MAX_CONCURRENT)
        this.wifiOnly = wifiOnly
        changed()
    }

    /** Where new downloads go: a filesystem path or a persisted SAF tree URI. */
    fun setFolder(folder: String) {
        folderVersion.incrementAndGet()
        post {
            this.folder = folder
            changed()
        }
    }

    /** The network changed, which may let downloads start or make them wait. */
    fun networkChanged() = post(::changed)

    /** A finished download's video or subtitle, which playback may open. */
    fun isLocal(path: String): Boolean = path in localFiles

    private fun post(block: () -> Unit) {
        thread.execute {
            try {
                block()
            } catch (e: Exception) {
                AppLog.e(TAG, "queue", e)
            }
        }
    }

    private fun setState(id: String, `when`: (State) -> Boolean, state: State) {
        jobs.find { it.spec.id == id && `when`(it.state) }?.let {
            it.state = state
            it.error = null
        }
    }

    private fun finished(id: String, error: Exception?) {
        running.remove(id)
        speeds.remove(id)
        removing.remove(id)?.let(::deleteFiles)
        val job = jobs.find { it.spec.id == id }
        when {
            job == null -> {}
            error == null -> {
                job.state = State.Done
                job.total = job.total ?: job.bytes
                job.bytes = job.total ?: job.bytes
            }
            // Paused, removed or waiting for Wi-Fi, which is already recorded.
            error is Stopped -> {}
            else -> {
                AppLog.w(TAG, "download failed id=$id: ${error.message}")
                job.state = State.Failed
                job.error = error.message
            }
        }
        changed()
    }

    /** Starts what may run, stops what may not, saves the queue and tells the page. */
    private fun changed() {
        val allowed = !wifiOnly || unmetered()
        if (!allowed) {
            for ((id, stop) in running) {
                stop.set(true)
                jobs.find { it.spec.id == id }?.state = State.Queued
            }
        } else {
            val free = concurrent - running.size
            jobs.filter { it.state == State.Queued && it.spec.id !in running }.take(free.coerceAtLeast(0)).forEach(::start)
        }
        save()
        localFiles = jobs.filter { it.state == State.Done }.flatMap { placed(it) }.map { it.path }.toSet()
        send?.invoke(state())
        onWorkload?.invoke(workloadNow())
    }

    private fun start(job: Job) {
        job.state = State.Downloading
        val stop = AtomicBoolean(false)
        running[job.spec.id] = stop
        val spec = job.spec
        val root = openRoot(job.folder)
        workers.execute {
            val error = try {
                work(spec, root, stop)
                null
            } catch (e: Exception) {
                e
            }
            post { finished(spec.id, error) }
        }
    }

    private fun work(spec: DownloadSpec, folder: StorageRoot, stop: AtomicBoolean) {
        for (text in spec.texts) {
            val file = folder.resolve(text.path, createParents = true)
            if (!file.exists()) {
                file.writeText(text.text)
            }
        }
        val (videos, extras) = spec.files.partition { it.kind == Kind.Video }
        // Subtitles and art come on a second worker while the video does, so a
        // slow one, or one retried until it fails, never holds the video back.
        val beside = workers.submit<Unit> {
            for (file in extras) {
                try {
                    fetcher.fetch(file.url, file.headers, folder.resolve(file.path, createParents = true), stop, Fetcher.EXTRA_RETRY_SECONDS) { _, _ -> }
                } catch (e: Failed) {
                    // Art or a subtitle missing never costs the video.
                    AppLog.w(TAG, "download ${spec.id}: skipped ${file.path}: ${e.message}")
                } catch (e: IOException) {
                    AppLog.w(TAG, "download ${spec.id}: skipped ${file.path}: ${e.message}")
                }
            }
        }
        try {
            for (file in videos) {
                fetchVideo(spec.id, file, folder.resolve(file.path, createParents = true), stop) { bytes, total ->
                    post { progress(spec.id, bytes, total) }
                }
            }
        } catch (e: Exception) {
            // The download ends here; the second worker lets go of its files first.
            stop.set(true)
            runCatching { beside.get() }
            throw e
        }
        try {
            beside.get()
        } catch (e: ExecutionException) {
            throw e.cause as? Exception ?: e
        }
    }

    /** A torrent's or usenet release's file comes from the app's engine, held open while it is fetched. */
    private fun fetchVideo(id: String, file: SpecFile, target: StorageFile, stop: AtomicBoolean, report: (Long, Long?) -> Unit) {
        val held = file.held()
        if (held == null || target.exists()) return fetcher.fetch(file.url, file.headers, target, stop, report = report)
        val links = engine ?: throw Failed("this app can't download torrents or usenet releases")
        val key = "$id/${file.path}"
        val url = try {
            links.hold(key, held)
        } catch (e: IOException) {
            throw Failed(e.message ?: "the file wasn't ready")
        }
        try {
            fetcher.fetch(url, file.headers, target, stop, report = report)
        } finally {
            links.release(key)
        }
    }

    private fun progress(id: String, bytes: Long, total: Long?) {
        val job = jobs.find { it.spec.id == id } ?: return
        fetched += (bytes - job.bytes).coerceAtLeast(0)
        job.bytes = bytes
        job.total = total ?: job.total
    }

    private fun reportProgress() {
        val now = System.nanoTime()
        val downloading = jobs.filter { it.state == State.Downloading }
        for (job in downloading) {
            val speed = speeds.getOrPut(job.spec.id) { Speed(now, job.bytes, 0) }
            // Measured over a few seconds, so the number holds still enough to read.
            val seconds = (now - speed.since) / 1e9
            if (seconds >= 2) {
                speed.value = ((job.bytes - speed.from) / seconds).toLong().coerceAtLeast(0)
                speed.since = now
                speed.from = job.bytes
            }
            send?.invoke(buildJsonObject {
                put("type", "download-progress")
                put("id", job.spec.id)
                put("bytes", job.bytes)
                put("total", job.total)
                put("speed", speed.value)
            })
        }
        if (downloading.isNotEmpty()) onWorkload?.invoke(workloadNow())
    }

    private fun workloadNow() = Workload(
        running = jobs.filter { it.state == State.Downloading }.map { Running(it.spec.title, it.bytes, it.total) },
        waiting = jobs.count { it.state == State.Queued },
        wifiOnly = wifiOnly,
        fetched = fetched,
    )

    private fun state() = buildJsonObject {
        put("type", "download-state")
        put("folder", folder)
        putJsonArray("jobs") {
            for (job in jobs) addJsonObject {
                put("id", job.spec.id)
                put("state", json.encodeToJsonElement(State.serializer(), job.state))
                put("bytes", job.bytes)
                put("total", job.total)
                put("error", job.error)
                if (job.state == State.Done) {
                    val placed = placed(job)
                    put("video", placed.firstOrNull { it.kind == Kind.Video }?.path)
                    putJsonArray("subtitles") {
                        placed.filter { it.kind == Kind.Subtitle }.forEach { add(it.path) }
                    }
                }
            }
        }
    }

    private class Placed(val kind: Kind, val path: String)

    private fun placed(job: Job): List<Placed> {
        val root = openRoot(job.folder)
        return job.spec.files
            .filter { it.kind != Kind.Image }
            .mapNotNull { file ->
                runCatching { root.existing(file.path)?.let { Placed(file.kind, it.path) } }.getOrNull()
            }
    }

    private fun save() {
        val saved = Saved(concurrent, wifiOnly, jobs)
        val temporary = File(stateFile.path + ".tmp")
        runCatching {
            temporary.writeText(json.encodeToString(Saved.serializer(), saved))
            if (!temporary.renameTo(stateFile)) AppLog.w(TAG, "could not save the queue")
        }
    }

    /** Leaves files another download still uses, such as a show's poster. */
    private fun deleteFiles(job: Job) {
        val otherIds = mutableSetOf<String>()
        val otherKeys = mutableSetOf<Pair<String, String>>()
        for (other in jobs) {
            val otherRoot = openRoot(other.folder)
            for (relative in pathsOf(other)) {
                otherKeys += other.folder to relative
                val id = runCatching { otherRoot.existing(relative)?.identity() }
                    .getOrElse {
                        // Do not delete anything if another job's document identity cannot be checked.
                        AppLog.w(TAG, "deleteFiles: could not verify ownership of $relative; keeping files")
                        return
                    }
                if (id != null) otherIds += id
            }
        }
        val root = openRoot(job.folder)
        for (relative in pathsOf(job)) {
            if ((job.folder to relative) in otherKeys) continue
            val file = runCatching { root.resolve(relative) }.getOrNull() ?: continue
            val id = runCatching { file.identity() }.getOrElse { continue }
            if (id != null && id in otherIds) continue
            file.delete()
            file.part().delete()
            // Empty folders up to the downloads folder go too.
            file.deleteEmptyParents()
        }
    }

    private fun pathsOf(job: Job): List<String> =
        (job.spec.files.map { it.path } + job.spec.texts.map { it.path })

    private fun check(spec: DownloadSpec) {
        require(spec.id.isNotEmpty() && spec.id.length <= 64 && spec.id.all { it.isLetterOrDigit() || it in "-_" }) { "bad id" }
        for (file in spec.files) {
            val http = file.url.startsWith("http://") || file.url.startsWith("https://")
            require(file.held() != null || http) { "only http(s) addresses" }
            for ((name, value) in file.headers) require(Fetcher.allowed(name, value)) { "header $name is not allowed" }
            validateRelativePath(file.path)
        }
        for (text in spec.texts) validateRelativePath(text.path)
    }

    private class Speed(var since: Long, var from: Long, var value: Long)

    private companion object {
        const val TAG = "downloads"
        const val PROGRESS_MS = 500L
        const val MAX_CONCURRENT = 4
    }
}
