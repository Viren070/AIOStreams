package io.github.viren070.aiostreams

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.DocumentsContract
import io.github.viren070.aiostreams.downloads.DownloadQueue
import io.github.viren070.aiostreams.downloads.EngineFiles
import io.github.viren070.aiostreams.downloads.FileStorageRoot
import io.github.viren070.aiostreams.downloads.SafStorageRoot
import io.github.viren070.aiostreams.downloads.StorageRoot
import io.github.viren070.aiostreams.natives.EngineHost
import java.io.File
import java.util.concurrent.ConcurrentHashMap

/** The process's one download queue, which outlives the activity. */
object Downloads {
    @Volatile
    private var queue: DownloadQueue? = null

    @Volatile
    private var unmetered = false

    private val roots = ConcurrentHashMap<String, StorageRoot>()

    fun queue(context: Context): DownloadQueue =
        queue ?: synchronized(this) { queue ?: create(context.applicationContext).also { queue = it } }

    /** The app's own folder on each storage that is in, the device's own first. */
    fun folders(context: Context): List<File> =
        context.getExternalFilesDirs(Environment.DIRECTORY_MOVIES).filterNotNull()
            .filter { Environment.getExternalStorageState(it) == Environment.MEDIA_MOUNTED }

    /** The picked SAF document tree URI, if one is saved and still usable. */
    fun customFolder(context: Context): Uri? {
        val picked = prefs(context).getString(FOLDER, null) ?: return null
        if (!picked.startsWith("content://")) return null
        val uri = Uri.parse(picked)
        return uri.takeIf { isTreeUsable(context, it) != false }
    }

    /** A readable name for a picked SAF folder URI. */
    fun customFolderLabel(context: Context, uri: Uri): String {
        val docId = runCatching { DocumentsContract.getTreeDocumentId(uri) }.getOrNull() ?: return uri.toString()
        val docUri = DocumentsContract.buildDocumentUriUsingTree(uri, docId)
        val displayName = runCatching {
            context.contentResolver.query(
                docUri,
                arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME),
                null,
                null,
                null,
            )?.use { cursor -> if (cursor.moveToFirst()) cursor.getString(0) else null }
        }.getOrNull()
        return displayName?.takeIf { it.isNotBlank() } ?: docId.substringAfter(':')
    }

    private fun fallbackFolder(context: Context): String {
        val folders = folders(context)
        val picked = prefs(context).getString(FOLDER, null)
        return (folders.find { it.path == picked } ?: folders.firstOrNull() ?: File(context.filesDir, "downloads")).path
    }

    /** Where new downloads go: a persisted SAF tree URI or an app-private storage path. */
    fun folder(context: Context): String {
        val picked = prefs(context).getString(FOLDER, null)
        if (picked != null && picked.startsWith("content://")) {
            val uri = Uri.parse(picked)
            // Keep the saved SAF folder on transient query failures (null) so a hiccup
            // does not silently route new downloads into app-private storage.
            if (isTreeUsable(context, uri) != false) return picked
        }
        return fallbackFolder(context)
    }

    fun setFolder(context: Context, folder: File) {
        prefs(context).edit().putString(FOLDER, folder.path).apply()
        queue(context).setFolder(folder.path)
    }

    fun setFolder(context: Context, treeUri: Uri) {
        val id = treeUri.toString()
        prefs(context).edit().putString(FOLDER, id).apply()
        queue(context).setFolder(id)
    }

    private fun openRoot(context: Context, id: String): StorageRoot =
        roots.getOrPut(id) {
            if (id.startsWith("content://")) {
                SafStorageRoot(context.contentResolver, Uri.parse(id))
            } else {
                FileStorageRoot(File(id))
            }
        }

    /** Returns `true` if usable, `false` if revoked/missing, or `null` on a transient provider failure. */
    private fun isTreeUsable(context: Context, uri: Uri): Boolean? {
        val permitted = context.contentResolver.persistedUriPermissions.any {
            it.uri == uri && it.isReadPermission && it.isWritePermission
        }
        if (!permitted) return false
        return try {
            val docId = DocumentsContract.getTreeDocumentId(uri)
            val docUri = DocumentsContract.buildDocumentUriUsingTree(uri, docId)
            val cursor = context.contentResolver.query(
                docUri,
                arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID),
                null,
                null,
                null,
            ) ?: return null
            cursor.use { it.moveToFirst() }
        } catch (_: SecurityException) {
            false
        } catch (_: IllegalArgumentException) {
            false
        } catch (_: RuntimeException) {
            null
        }
    }

    private fun prefs(context: Context) = context.getSharedPreferences("downloads", Context.MODE_PRIVATE)

    private const val FOLDER = "folder"

    /** How long a torrent may take to find its details and verify its first piece, or a usenet release to import. */
    private const val HOLD_MS = 120_000L

    private fun create(context: Context): DownloadQueue {
        val connectivity = context.getSystemService(ConnectivityManager::class.java)
        unmetered = !connectivity.isActiveNetworkMetered
        val queue = DownloadQueue(
            stateFile = File(context.filesDir, "downloads.json"),
            // App-private fallback avoids blocking onCreate; resolveFolder validates any SAF tree off-thread.
            folder = fallbackFolder(context),
            userAgent = "AIOStreams Android/${BuildConfig.VERSION_NAME}",
            unmetered = { unmetered },
            engine = object : EngineFiles {
                override fun hold(key: String, held: String): String {
                    Engines.start(context)
                    return EngineHost.hold(key, held, HOLD_MS)
                }

                override fun release(key: String) = EngineHost.release(key)
            },
            openRoot = { id -> openRoot(context, id) },
            resolveFolder = { folder(context) },
        )
        queue.onWorkload = { work ->
            // A service where Android refuses the job, as from the background.
            val job = Build.VERSION.SDK_INT >= 34 && DownloadJob.update(context, work)
            DownloadService.update(context, if (job) emptyList() else work.running)
        }
        connectivity.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) {
                setUnmetered(
                    queue,
                    capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED) ||
                        capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_TEMPORARILY_NOT_METERED),
                )
            }

            override fun onLost(network: Network) = setUnmetered(queue, false)
        })
        return queue
    }

    private fun setUnmetered(queue: DownloadQueue, value: Boolean) {
        if (value == unmetered) return
        unmetered = value
        queue.networkChanged()
    }
}
