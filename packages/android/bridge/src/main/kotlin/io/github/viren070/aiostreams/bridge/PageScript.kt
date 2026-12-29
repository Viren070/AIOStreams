package io.github.viren070.aiostreams.bridge

import android.content.Context
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

const val PORT = "aiostreamsHost"
private const val HELLO = "hello"

/**
 * Puts `window.aiostreamsApp` on a page, over its [PORT], with the web app's `bridge.js`. `storage` is what
 * another page had saved, as [Page.readStorage] gives it; `renderer` when our renderer draws the page.
 */
fun pageScript(context: Context, identity: AppIdentity, storage: String?, renderer: Boolean): String {
    val bridge = context.assets.open("web/bridge.js").use { String(it.readBytes()) }
    return """
        (() => {
          $bridge
          const port = window.$PORT;
          if (!port) return;
          const hear = aiostreamsBridge.start({
            facts: {
              protocol: 2,
              version: ${JsonPrimitive(identity.version)},
              platform: 'android',
              tv: ${identity.tv},
              voice: ${identity.voice},
              player: ${identity.player},
              renderer: { active: $renderer, choice: true },
              gamepadButtons: ${identity.gamepadButtons},
              findsServers: ${identity.findsServers},
              hours24: ${identity.hours24},
              torrents: ${identity.torrents},
              usenet: ${identity.usenet},
              device: ${JsonPrimitive(identity.device)},
              deviceId: ${JsonPrimitive(identity.deviceId)},
            },
            send: (message) => port.postMessage(JSON.stringify(message)),
            reportsErrors: true,
          });
          if (!hear) return;
          ${storage?.let(::restore).orEmpty()}
          port.onmessage = (event) => hear(event.data);
          port.postMessage(JSON.stringify({ type: '$HELLO' }));
        })();
    """.trimIndent()
}

/** Once only, as a page can load again with newer things saved. */
private fun restore(storage: String) = """
    if (!sessionStorage.getItem('restored')) {
      sessionStorage.setItem('restored', '1');
      for (const [key, value] of $storage) localStorage.setItem(key, value);
    }
""".trim()

/** Reads what a page posted to its port, apart from the greeting that only opens it. */
fun readMessage(json: String, onMessage: (type: String, message: JsonObject) -> Unit) {
    val message = runCatching { Json.parseToJsonElement(json).jsonObject }.getOrNull() ?: return
    val type = message["type"]?.jsonPrimitive?.content ?: return
    if (type != HELLO) onMessage(type, message)
}
