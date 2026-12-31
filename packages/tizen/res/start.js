// The app replaces `__APP__` before the page runs this.
(() => {
  const port = window.aiostreamsHost;
  // Retire queued notifications as soon as the page changes the source,
  // even before the native player processes the new command.
  let loadId = 0;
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
    send(message) {
      if (message.type === 'player-load' || message.type === 'player-stop')
        message = { ...message, loadId: ++loadId };
      port.postMessage(JSON.stringify(message));
    },
  });
  if (!hear) return;
  port.onmessage = ({ data }) => {
    let message;
    try {
      message = JSON.parse(data);
    } catch {
      return;
    }
    if (typeof message?.type !== 'string') return;
    if (message.type.startsWith('player-') && message.loadId !== loadId) return;
    hear(message);
  };
})();
