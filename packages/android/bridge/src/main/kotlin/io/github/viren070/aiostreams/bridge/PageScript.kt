package io.github.viren070.aiostreams.bridge

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

const val PORT = "aiostreamsNative"
private const val HELLO = "hello"

/**
 * Puts `window.aiostreamsApp` on a page, over its [PORT]. `storage` is what another page had saved, as
 * [Page.readStorage] gives it.
 */
fun pageScript(identity: AppIdentity, storage: String?): String = """
    (() => {
      if (window.top !== window || window.aiostreamsApp) return;
      ${storage?.let(::restore).orEmpty()}
      const port = window.$PORT;
      if (!port) return;
      const listeners = new Set();
      port.onmessage = (event) => {
        let message;
        try {
          message = JSON.parse(event.data);
        } catch {
          return;
        }
        for (const listener of listeners) {
          try {
            listener(message);
          } catch (error) {
            console.error(error);
          }
        }
      };
      const send = (message) => port.postMessage(JSON.stringify(message));
      window.aiostreamsApp = Object.freeze({
        protocol: 2,
        version: ${JsonPrimitive(identity.version)},
        platform: 'android',
        tv: ${identity.tv},
        voice: ${identity.voice},
        pip: ${identity.pip},
        miniPlayer: ${identity.miniPlayer},
        gamepadButtons: ${identity.gamepadButtons},
        hours24: ${identity.hours24},
        torrents: ${identity.torrents},
        usenet: ${identity.usenet},
        device: ${JsonPrimitive(identity.device)},
        deviceId: ${JsonPrimitive(identity.deviceId)},
        send,
        subscribe(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      });
      // Errors go to the app's log, which problem reports read.
      const MAX_REPORTS = 100;
      let reports = 0;
      let lastReport = '';
      const describe = (value) => {
        if (value instanceof Error) return value.stack || value.name + ': ' + value.message;
        if (typeof value === 'string') return value;
        try {
          return JSON.stringify(value);
        } catch {
          return String(value);
        }
      };
      const report = (message) => {
        if (!message || message === lastReport || reports >= MAX_REPORTS) return;
        lastReport = message;
        reports++;
        send({ type: 'web-error', message });
        if (reports === MAX_REPORTS)
          send({ type: 'web-error', message: 'further errors from this page are not logged' });
      };
      window.addEventListener('error', (e) =>
        report(e.error ? describe(e.error) : e.message + ' (' + e.filename + ':' + e.lineno + ')')
      );
      window.addEventListener('unhandledrejection', (e) => report('unhandled rejection: ' + describe(e.reason)));
      const consoleError = console.error;
      console.error = (...args) => {
        report(args.map(describe).join(' '));
        consoleError.apply(console, args);
      };
      send({ type: '$HELLO' });
    })();
""".trimIndent()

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
