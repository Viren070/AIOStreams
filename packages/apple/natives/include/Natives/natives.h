#pragma once
#include <stdbool.h>
#include <stdint.h>

/// The stream engine's host. Its functions may be called from any thread, and `tell` is called from the host's own.
typedef struct Engine Engine;
typedef void (*EngineTell)(void *data, const char *json);

/// `profile` is "phone", "tv" or "desktop". Null when it can't start.
Engine *engine_start(const char *folder, const char *profile, EngineTell tell, void *data);
/// `tell` isn't called any more once this returns.
void engine_stop(Engine *engine);
/// A message of the page's as JSON; false for one that isn't the host's.
bool engine_send(Engine *engine, const char *json);
/// Opens a release's file for the app itself and waits for the address it can be read at. Until `engine_release`, it
/// stays open whatever the page sends. The answer is JSON with `url` or `error`, for `engine_free`.
char *engine_hold(Engine *engine, const char *key, const char *held, uint64_t timeout_ms);
void engine_release(Engine *engine, const char *key);
void engine_free(char *text);
const char *engine_version(void);
/// Takes the library's log lines, from any thread.
void engine_log(void (*sink)(const char *line));
