package io.github.viren070.aiostreams

import android.util.Base64
import io.github.viren070.aiostreams.logs.AppLog
import java.util.concurrent.Executors
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.OkHttpClient
import okhttp3.Request

class RangeReads(private val send: (JsonObject) -> Unit) {
    private val worker = Executors.newFixedThreadPool(2) { Thread(it, "range") }
    private val client = OkHttpClient()

    fun read(request: String, url: String, headers: Map<String, String>, start: Long, length: Long) = worker.execute {
        val read = runCatching { readNow(url, headers, start, length) }.onFailure { AppLog.w(TAG, "read", it) }.getOrNull()
        send(buildJsonObject {
            put("type", "range-read")
            put("request", request)
            put("size", read?.first)
            put("data", read?.second?.let { Base64.encodeToString(it, Base64.NO_WRAP) })
        })
    }

    fun release() = worker.shutdownNow()

    private fun readNow(url: String, headers: Map<String, String>, start: Long, length: Long): Pair<Long, ByteArray>? {
        if (length !in 1..MAX_LENGTH) return null
        val builder = Request.Builder().url(url).header("Range", "bytes=$start-${start + length - 1}")
        for ((name, value) in headers) runCatching { builder.header(name, value) }
        return client.newCall(builder.build()).execute().use { response ->
            val size = response.header("Content-Range")?.substringAfterLast('/')?.toLongOrNull()
            if (response.code != 206 || size == null) return@use null
            val source = response.body.source()
            source.request(length)
            size to source.buffer.readByteArray(minOf(length, source.buffer.size))
        }
    }

    private companion object {
        const val TAG = "RangeReads"
        const val MAX_LENGTH = 1L shl 20
    }
}
