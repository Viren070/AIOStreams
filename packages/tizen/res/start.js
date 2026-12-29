// The app replaces `__APP__` before the page runs this.
(() => {
  const port = window.aiostreamsHost;
  const hear = aiostreamsBridge.start({
    facts: {
      protocol: 2,
      platform: 'tizen',
      tv: true,
      player: { features: ['audio', 'anyFormat', 'miniPlayer'], options: [] },
      renderer: { active: true, choice: false },
      findsServers: true,
      ...__APP__,
    },
    send: (message) => port.postMessage(JSON.stringify(message)),
  });
  if (hear) port.onmessage = (event) => hear(event.data);
})();
