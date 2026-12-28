package io.github.viren070.aiostreams.downloads

import android.content.ContentResolver
import android.net.Uri
import android.provider.DocumentsContract
import android.webkit.MimeTypeMap
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.OutputStream
import java.util.concurrent.ConcurrentHashMap

/** One file inside a [StorageRoot], backed by either a [File] or a SAF document URI. */
interface StorageFile {
    /** Filesystem path or `content://` document URI string. */
    val path: String
    val name: String
    fun exists(): Boolean
    fun length(): Long
    /** File length when reported by the storage backend, or null if unknown. */
    fun knownLength(): Long? = length()
    /** Stable identity for comparing whether two handles refer to the same file. */
    fun identity(): String? = path
    fun openOutput(append: Boolean): OutputStream
    fun writeText(text: String)
    fun renameTo(target: StorageFile): Boolean
    fun delete(): Boolean
    /** Removes empty parent directories up to the owning [StorageRoot]. */
    fun deleteEmptyParents()
    /** The `.part` file beside this file, used while downloading. */
    fun part(): StorageFile
}

/** Where a download's files live: an app-private directory or a SAF document tree. */
interface StorageRoot {
    /** Filesystem path or persisted `content://` tree URI string. */
    val id: String
    /** Validates [relative] and returns a handle inside this root. */
    fun resolve(relative: String, createParents: Boolean = false): StorageFile
    /** Validates [relative] and returns a handle only if the file currently exists. */
    fun existing(relative: String): StorageFile?
}

/** [StorageRoot] backed by a normal filesystem directory. */
class FileStorageRoot(private val root: File) : StorageRoot {
    override val id: String = root.path

    override fun resolve(relative: String, createParents: Boolean): StorageFile {
        val file = place(root, relative)
        if (createParents) file.parentFile?.mkdirs()
        return FileStorageFile(file, root)
    }

    override fun existing(relative: String): StorageFile? {
        val file = place(root, relative)
        return if (file.exists()) FileStorageFile(file, root) else null
    }
}

private class FileStorageFile(
    private val file: File,
    private val root: File,
) : StorageFile {
    override val path: String get() = file.path
    override val name: String get() = file.name

    override fun exists(): Boolean = file.exists()
    override fun length(): Long = if (file.exists()) file.length() else 0L
    override fun identity(): String = runCatching { file.canonicalPath }.getOrDefault(file.absolutePath)

    override fun openOutput(append: Boolean): OutputStream {
        file.parentFile?.mkdirs()
        return FileOutputStream(file, append)
    }

    override fun writeText(text: String) {
        file.parentFile?.mkdirs()
        file.writeText(text)
    }

    override fun renameTo(target: StorageFile): Boolean {
        val other = target as? FileStorageFile ?: return false
        return file.renameTo(other.file)
    }

    override fun delete(): Boolean = file.delete()

    override fun deleteEmptyParents() {
        var dir = file.parentFile
        while (dir != null && dir.path != root.path && dir.delete()) {
            dir = dir.parentFile
        }
    }

    override fun part(): StorageFile = FileStorageFile(partOf(file), root)
}

/**
 * [StorageRoot] backed by a Storage Access Framework document tree URI
 * (`ACTION_OPEN_DOCUMENT_TREE`), using [DocumentsContract] directly.
 */
class SafStorageRoot(
    private val resolver: ContentResolver,
    private val treeUri: Uri,
) : StorageRoot {
    override val id: String = treeUri.toString()

    private val rootDocumentId: String = DocumentsContract.getTreeDocumentId(treeUri)
    private val rootDocumentUri: Uri = DocumentsContract.buildDocumentUriUsingTree(treeUri, rootDocumentId)
    private val dirLock = Any()
    private val dirCache = ConcurrentHashMap<String, Uri>()

    override fun resolve(relative: String, createParents: Boolean): StorageFile {
        val parts = validateRelativePath(relative)
        val fileName = parts.last()
        val parentParts = parts.dropLast(1)
        val parentKey = parentParts.joinToString("/")
        val parentUri = findOrCreateDir(parentParts, createParents)
        val existing = parentUri?.let { findChild(it, fileName) }
        return SafStorageFile(
            resolver = resolver,
            treeUri = treeUri,
            root = this,
            parentParts = parentParts,
            parentKey = parentKey,
            parentUri = parentUri,
            name = fileName,
            initialUri = existing?.uri,
            initialSize = existing?.size ?: 0L,
        )
    }

    override fun existing(relative: String): StorageFile? {
        val parts = validateRelativePath(relative)
        val fileName = parts.last()
        val parentParts = parts.dropLast(1)
        val parentUri = findOrCreateDir(parentParts, create = false) ?: return null
        val child = findChild(parentUri, fileName) ?: return null
        return SafStorageFile(
            resolver = resolver,
            treeUri = treeUri,
            root = this,
            parentParts = parentParts,
            parentKey = parentParts.joinToString("/"),
            parentUri = parentUri,
            name = fileName,
            initialUri = child.uri,
            initialSize = child.size,
        )
    }

    internal fun findOrCreateDir(parts: List<String>, create: Boolean): Uri? {
        if (parts.isEmpty()) return rootDocumentUri
        synchronized(dirLock) {
            var currentUri = rootDocumentUri
            val path = StringBuilder()
            for (segment in parts) {
                if (path.isNotEmpty()) path.append('/')
                path.append(segment)
                val key = path.toString()
                val cached = dirCache[key]
                if (cached != null && isDocumentPresent(cached)) {
                    currentUri = cached
                    continue
                }
                dirCache.remove(key)
                val found = findChild(currentUri, segment)
                currentUri = when {
                    found != null && found.isDirectory -> found.uri
                    found != null -> throw IOException("$key already exists and is not a folder")
                    create -> createDirectory(currentUri, segment)
                    else -> return null
                }
                dirCache[key] = currentUri
            }
            return currentUri
        }
    }

    internal fun findChild(parentUri: Uri, name: String): Child? {
        val parentDocId = DocumentsContract.getDocumentId(parentUri)
        val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId)
        val projection = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_SIZE,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
        )
        resolver.query(childrenUri, projection, null, null, null)?.use { cursor ->
            val idIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
            val nameIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
            val sizeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE)
            val mimeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE)
            while (cursor.moveToNext()) {
                val displayName = if (nameIdx >= 0) cursor.getString(nameIdx) else null
                if (displayName == name) {
                    val docId = cursor.getString(idIdx)
                    val uri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
                    val size = if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) cursor.getLong(sizeIdx) else 0L
                    val mime = if (mimeIdx >= 0) cursor.getString(mimeIdx) else null
                    return Child(uri, size, mime == DocumentsContract.Document.MIME_TYPE_DIR)
                }
            }
        }
        return null
    }

    internal fun createDocument(parentUri: Uri, name: String, mimeType: String): Uri {
        return DocumentsContract.createDocument(resolver, parentUri, mimeType, name)
            ?: throw IOException("Could not create $name")
    }

    private fun createDirectory(parentUri: Uri, name: String): Uri =
        createDocument(parentUri, name, DocumentsContract.Document.MIME_TYPE_DIR)

    private fun isDocumentPresent(uri: Uri): Boolean = runCatching {
        resolver.query(
            uri,
            arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID),
            null,
            null,
            null,
        )?.use { it.moveToFirst() } == true
    }.getOrDefault(false)

    internal fun querySizeOrNull(uri: Uri): Long? = runCatching {
        resolver.query(
            uri,
            arrayOf(DocumentsContract.Document.COLUMN_SIZE),
            null,
            null,
            null,
        )?.use { cursor ->
            if (cursor.moveToFirst() && !cursor.isNull(0)) cursor.getLong(0) else null
        }
    }.getOrNull()

    internal fun queryDisplayName(uri: Uri): String? = runCatching {
        resolver.query(
            uri,
            arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME),
            null,
            null,
            null,
        )?.use { cursor ->
            if (cursor.moveToFirst() && !cursor.isNull(0)) cursor.getString(0) else null
        }
    }.getOrNull()

    internal class Child(val uri: Uri, val size: Long, val isDirectory: Boolean)
}

private class SafStorageFile(
    private val resolver: ContentResolver,
    private val treeUri: Uri,
    private val root: SafStorageRoot,
    private val parentParts: List<String>,
    private val parentKey: String,
    @Volatile private var parentUri: Uri?,
    override val name: String,
    @Volatile private var initialUri: Uri?,
    @Volatile private var initialSize: Long,
) : StorageFile {
    override val path: String
        get() = initialUri?.toString()
            ?: if (parentKey.isEmpty()) "$treeUri/$name" else "$treeUri/$parentKey/$name"

    private fun ensureParentUri(): Uri {
        val current = parentUri
        if (current != null) return current
        val created = root.findOrCreateDir(parentParts, create = true)
            ?: throw IOException("Could not create parent folder for $name")
        parentUri = created
        return created
    }

    private fun refresh(): Uri? {
        val cached = initialUri
        if (cached != null) return cached
        val parent = parentUri ?: root.findOrCreateDir(parentParts, create = false) ?: return null
        parentUri = parent
        val child = root.findChild(parent, name) ?: return null
        initialUri = child.uri
        initialSize = child.size
        return child.uri
    }

    override fun exists(): Boolean = refresh()?.let {
        runCatching {
            resolver.query(
                it,
                arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID),
                null,
                null,
                null,
            )?.use { cursor -> cursor.moveToFirst() } == true
        }.getOrDefault(false)
    } == true

    override fun length(): Long = knownLength() ?: 0L

    override fun knownLength(): Long? {
        val uri = refresh() ?: return null
        val size = root.querySizeOrNull(uri)
        if (size != null) initialSize = size
        return size
    }

    override fun identity(): String? {
        val uri = refresh() ?: return null
        val docId = runCatching { DocumentsContract.getDocumentId(uri) }.getOrNull() ?: return uri.toString()
        val authority = uri.authority ?: return uri.toString()
        return "$authority/$docId"
    }

    override fun openOutput(append: Boolean): OutputStream {
        val parent = ensureParentUri()
        val existingUri = refresh()
        val stillExists = existingUri != null && exists()
        if (append && !stillExists) {
            initialUri = null
            initialSize = 0L
            throw IOException("Partial file $name is no longer present")
        }
        val uri = if (stillExists) {
            existingUri
        } else {
            val mime = if (name.endsWith(".part", ignoreCase = true)) {
                "application/octet-stream"
            } else {
                mimeTypeFor(name)
            }
            root.createDocument(parent, name, mime).also { initialUri = it }
        }
        val mode = if (append) "wa" else "wt"
        return resolver.openOutputStream(uri, mode)
            ?: throw IOException("Could not open $name for writing")
    }

    override fun writeText(text: String) {
        openOutput(append = false).use { it.write(text.toByteArray(Charsets.UTF_8)) }
    }

    override fun renameTo(target: StorageFile): Boolean {
        val other = target as? SafStorageFile ?: return false
        val uri = refresh() ?: return false
        // Do not delete an existing destination: SAF providers cannot roll back if rename fails.
        if (other.refresh() != null && other.exists()) return false
        return runCatching {
            val renamed = DocumentsContract.renameDocument(resolver, uri, other.name) ?: return false
            val actualName = root.queryDisplayName(renamed)
            if (actualName != null && actualName != other.name) {
                // Provider auto-suffixed due to a concurrent conflict; restore the .part name.
                val restored = runCatching {
                    DocumentsContract.renameDocument(resolver, renamed, name)
                }.getOrNull()
                initialUri = restored ?: renamed
                return false
            }
            other.initialUri = renamed
            initialUri = null
            true
        }.getOrDefault(false)
    }

    override fun delete(): Boolean {
        val uri = refresh() ?: return false
        val deleted = runCatching { DocumentsContract.deleteDocument(resolver, uri) }.getOrDefault(false)
        if (deleted) {
            initialUri = null
            initialSize = 0L
        }
        return deleted
    }

    override fun deleteEmptyParents() {
        // DocumentsContract.deleteDocument() is recursive on many providers (including AOSP
        // FileSystemProvider), so checking emptiness first cannot safely exclude concurrent writers.
    }

    override fun part(): StorageFile {
        val partName = "$name.part"
        val parent = parentUri ?: root.findOrCreateDir(parentParts, create = false)
        val existing = parent?.let { root.findChild(it, partName) }
        return SafStorageFile(
            resolver = resolver,
            treeUri = treeUri,
            root = root,
            parentParts = parentParts,
            parentKey = parentKey,
            parentUri = parent,
            name = partName,
            initialUri = existing?.uri,
            initialSize = existing?.size ?: 0L,
        )
    }

    private fun mimeTypeFor(fileName: String): String {
        val ext = fileName.substringAfterLast('.', "").lowercase()
        return MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "application/octet-stream"
    }
}
