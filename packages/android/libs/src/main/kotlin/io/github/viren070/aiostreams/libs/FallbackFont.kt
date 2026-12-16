package io.github.viren070.aiostreams.libs

import android.content.Context
import java.io.File

/** The font subtitles are drawn in where a script's own fonts are missing. */
object FallbackFont {
    // In mpv's config folder, which is where mpv looks for it. Copied again when the bundled font's hash differs
    // from the one stamped beside the copy, through a temporary file so an interrupted copy is never kept.
    fun file(context: Context): File = File(File(context.filesDir, "mpv").apply { mkdirs() }, "subfont.ttf").also {
        val hash = context.getString(R.string.subfont_sha256)
        val stamp = File(it.path + ".sha256")
        if (it.exists() && stamp.exists() && stamp.readText() == hash) return@also
        val part = File(it.path + ".part")
        context.resources.openRawResource(R.raw.subfont).use { input -> part.outputStream().use(input::copyTo) }
        part.renameTo(it)
        stamp.writeText(hash)
    }
}
