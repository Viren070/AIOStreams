package io.github.viren070.aiostreams.downloads

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** What the page hands over: files to fetch and texts to write, at paths inside the folder. */
@Serializable
data class DownloadSpec(
    val id: String,
    val title: String,
    val versionId: String,
    val files: List<SpecFile>,
    val texts: List<SpecText> = emptyList(),
)

@Serializable
data class SpecFile(
    /** Empty for a file of a torrent or usenet release. */
    val url: String = "",
    val path: String,
    val kind: Kind,
    val headers: Map<String, String> = emptyMap(),
    /** The page's torrent reference, which [EngineFiles] opens. */
    val torrent: JsonObject? = null,
    val usenet: JsonObject? = null,
    val choose: String? = null,
) {
    /** The release for [EngineFiles.hold], when the file is one's. */
    fun held(): String? {
        if (torrent == null && usenet == null) return null
        return buildJsonObject {
            torrent?.let { put("torrent", it) }
            usenet?.let { put("usenet", it) }
            choose?.let { put("choose", it) }
        }.toString()
    }
}

/** Opens files of torrents and usenet releases for the queue, at loopback addresses held until released. */
interface EngineFiles {
    /** Blocks until the file can be read; throws when it can't start. */
    fun hold(key: String, held: String): String

    fun release(key: String)
}

@Serializable
data class SpecText(val path: String, val text: String)

@Serializable
enum class Kind {
    @SerialName("video") Video,
    @SerialName("subtitle") Subtitle,
    @SerialName("image") Image,
}

@Serializable
enum class State {
    @SerialName("queued") Queued,
    @SerialName("downloading") Downloading,
    @SerialName("paused") Paused,
    @SerialName("failed") Failed,
    @SerialName("done") Done,
}

@Serializable
internal data class Job(
    val spec: DownloadSpec,
    /** Where it was saved, as the folder for new downloads can change. */
    val folder: String,
    var state: State = State.Queued,
    var bytes: Long = 0,
    var total: Long? = null,
    var error: String? = null,
)

@Serializable
internal data class Saved(
    val concurrent: Int = 2,
    val wifiOnly: Boolean = true,
    val jobs: List<Job> = emptyList(),
)
