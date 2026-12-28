package io.github.viren070.aiostreams.downloads

import java.io.IOException
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response

/** Paused or removed while it ran. */
internal class Stopped : Exception()

internal class Failed(message: String) : Exception(message)

/** Fetches one file into a `.part` beside it, resuming from what is there. */
internal class Fetcher(userAgent: String) {
    private val client = OkHttpClient.Builder()
        // No timeout bounds a stalled read on its own, so each request ends after
        // this and the next one carries on from what was written.
        .callTimeout(90, TimeUnit.SECONDS)
        .connectTimeout(20, TimeUnit.SECONDS)
        // A file's own User-Agent wins over the app's.
        .addInterceptor { chain ->
            val request = chain.request()
            chain.proceed(
                if (request.header("User-Agent") != null) request
                else request.newBuilder().header("User-Agent", userAgent).build(),
            )
        }
        .build()

    private val manual = client.newBuilder().followRedirects(false).followSslRedirects(false).build()

    fun fetch(
        url: String,
        headers: Map<String, String>,
        target: StorageFile,
        stop: AtomicBoolean,
        waits: LongArray = RETRY_SECONDS,
        report: (Long, Long?) -> Unit,
    ) {
        if (target.exists()) return report(target.length(), target.length())
        val part = target.part()
        // Later ranges go to where the first request was sent on to; an address
        // that has since expired is asked for again through `url`.
        var address = url
        var failures = 0
        var total: Long? = null
        // Keeps the resume offset when a SAF provider cannot report COLUMN_SIZE.
        var writtenOffset: Long? = null
        while (true) {
            if (stop.get()) throw Stopped()
            var have = if (part.exists()) {
                part.knownLength()?.also { writtenOffset = it } ?: writtenOffset ?: 0L
            } else {
                writtenOffset = 0L
                0L
            }
            if (total != null && have >= total) return finish(part, target, total)
            val error = try {
                call(address, headers, have).use { response ->
                    when {
                        response.code == 416 && have > 0 -> return finish(part, target, total)
                        response.code in EXPIRED && address != url -> {
                            address = url
                            null
                        }
                        !response.isSuccessful && response.code < 500 && response.code != 429 ->
                            throw Failed("The server answered ${response.code}")
                        !response.isSuccessful -> "The server answered ${response.code}"
                        else -> {
                            if (response.code == 200) {
                                have = 0L
                                writtenOffset = 0L
                            }
                            total = totalOf(response, have) ?: total
                            address = response.request.url.toString()
                            val copied = copy(response, part, have, stop) { report(have + it, total) }
                            writtenOffset = have + copied.written
                            val complete = total?.let { have + copied.written >= it } ?: copied.whole
                            if (complete) return finish(part, target, total)
                            if (copied.written > 0) failures = 0
                            if (copied.written > 0) null else "the answer ended early"
                        }
                    }
                }
            } catch (e: IOException) {
                e.message ?: e.javaClass.simpleName
            } ?: continue
            val wait = waits.getOrNull(failures++) ?: throw Failed(error)
            val until = System.nanoTime() + TimeUnit.SECONDS.toNanos(wait)
            while (System.nanoTime() < until) {
                if (stop.get()) throw Stopped()
                Thread.sleep(200)
            }
        }
    }

    /** With headers, follows redirects itself, as OkHttp drops `Authorization` on the way to another host. */
    private fun call(url: String, headers: Map<String, String>, from: Long): Response {
        var address = url
        repeat(MAX_REDIRECTS + 1) {
            val request = Request.Builder().url(address)
                .apply { for ((name, value) in headers) header(name, value) }
                .apply { if (from > 0) header("Range", "bytes=$from-") }
                .build()
            if (headers.isEmpty()) return client.newCall(request).execute()
            val response = manual.newCall(request).execute()
            val location = response.header("Location")?.takeIf { response.isRedirect } ?: return response
            response.close()
            address = response.request.url.resolve(location)?.toString() ?: throw Failed("Bad redirect to $location")
        }
        throw Failed("Too many redirects")
    }

    /** `whole` once the answer ended; a dropped connection leaves the rest to the next range. */
    private class Copied(val written: Long, val whole: Boolean)

    private fun copy(response: Response, part: StorageFile, have: Long, stop: AtomicBoolean, report: (Long) -> Unit): Copied {
        var written = 0L
        part.openOutput(append = have > 0).use { file ->
            val buffer = ByteArray(256 * 1024)
            val body = response.body.byteStream()
            try {
                while (true) {
                    if (stop.get()) throw Stopped()
                    val n = body.read(buffer)
                    if (n < 0) return Copied(written, whole = true)
                    file.write(buffer, 0, n)
                    written += n
                    report(written)
                }
            } catch (_: IOException) {
                return Copied(written, whole = false)
            }
        }
    }

    private fun finish(part: StorageFile, target: StorageFile, expectedTotal: Long?) {
        val actual = part.knownLength()
        if (expectedTotal != null && actual != null && actual < expectedTotal) {
            throw Failed("Downloaded file ${target.name} is incomplete ($actual/$expectedTotal bytes)")
        }
        if (!part.renameTo(target)) throw Failed("Could not save ${target.name}")
    }

    companion object {
        private val RETRY_SECONDS = longArrayOf(2, 5, 15, 30, 60)
        val EXTRA_RETRY_SECONDS = longArrayOf(2, 5)
        private const val MAX_REDIRECTS = 10
        private val EXPIRED = setOf(401, 403, 404, 410)

        /** A header OkHttp takes without throwing. */
        fun allowed(name: String, value: String) =
            name.isNotEmpty() && name.all { it in 'a'..'z' || it in 'A'..'Z' || it in '0'..'9' || it in "!#$%&'*+-.^_`|~" } &&
                value.all { it in ' '..'~' }

        /** `bytes a-b/total`, or the length of a whole answer. */
        private fun totalOf(response: Response, offset: Long): Long? {
            response.header("Content-Range")?.let { return it.substringAfterLast('/').toLongOrNull() }
            return response.header("Content-Length")?.toLongOrNull()?.plus(offset)
        }
    }
}
