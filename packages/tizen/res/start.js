// The app replaces `__APP__` before the page runs this.
(() => {
  const port = window.aiostreamsHost;
  const listeners = new Set();
  port.onmessage = (event) => {
    const message = JSON.parse(event.data);
    for (const listener of listeners) listener(message);
  };
  window.aiostreamsApp = Object.freeze({
    protocol: 2,
    platform: 'tizen',
    tv: true,
    miniPlayer: true,
    ...__APP__,
    send: (message) => port.postMessage(JSON.stringify(message)),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });
})();
