package io.github.viren070.aiostreams.exoplayer

import java.io.File

internal class CrashGuard(private val file: File) {
    fun <T> run(key: String, work: () -> T): T? {
        if (file.exists() && file.readText() == key) return null
        file.writeText(key)
        return try {
            work()
        } finally {
            file.delete()
        }
    }
}
