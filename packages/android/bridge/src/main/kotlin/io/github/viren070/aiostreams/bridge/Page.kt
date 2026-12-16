package io.github.viren070.aiostreams.bridge

import android.graphics.RectF
import android.view.View
import kotlinx.serialization.json.JsonObject

/** Used on the main thread. */
interface Page {
    val view: View

    val connected: Boolean

    /** How many of the view's pixels one of the page's is. */
    val pixelRatio: Float

    /** `storage` is what [readStorage] gave of another page. Messages come on any thread. */
    fun start(identity: AppIdentity, storage: String?, onMessage: (type: String, message: JsonObject) -> Unit)

    fun send(message: JsonObject) = send(message.toString())

    fun send(json: String)

    /** Goes back within a page that isn't listening; false when there is nowhere to go. */
    fun goBack(): Boolean = false

    fun showCompletions(names: List<String>)

    /** In the view's pixels; null fills it in again. */
    fun cut(hole: RectF?, topRadius: Float = 0f, bottomRadius: Float = 0f)

    /** What the page keeps in `localStorage`, as a list of pairs in JSON. */
    fun readStorage(read: (String?) -> Unit)

    fun close()

    fun destroy()
}