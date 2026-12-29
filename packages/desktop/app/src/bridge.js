(() => {
  const hear = aiostreamsBridge.start({
    facts: {
      protocol: __PROTOCOL__,
      version: __VERSION__,
      platform: __PLATFORM__,
      player: __PLAYER__,
      torrents: true,
      usenet: true,
      files: true,
      hours24: __HOURS24__,
      findsServers: true,
      device: __DEVICE__,
    },
    send: (message) => window.ipc.postMessage(JSON.stringify(message)),
    reportsErrors: true,
  });
  if (!hear) return;
  Object.defineProperty(window, '__aiostreamsAppReceive', { value: hear });

  let idle = true;
  window.aiostreamsApp.subscribe((message) => {
    if (
      message.type === 'player-state' &&
      !message.external &&
      'idle' in message
    )
      idle = message.idle !== false;
  });

  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'F11') {
        e.preventDefault();
        window.aiostreamsApp.send({ type: 'fullscreen' });
      }
    },
    true
  );

  const KEY_NAMES = {
    ' ': 'SPACE',
    '#': 'SHARP',
    Enter: 'ENTER',
    Escape: 'ESC',
    Tab: 'TAB',
    Backspace: 'BS',
    Delete: 'DEL',
    Insert: 'INS',
    Home: 'HOME',
    End: 'END',
    PageUp: 'PGUP',
    PageDown: 'PGDWN',
    ArrowLeft: 'LEFT',
    ArrowRight: 'RIGHT',
    ArrowUp: 'UP',
    ArrowDown: 'DOWN',
  };
  const mpvKey = (e) => {
    const key =
      KEY_NAMES[e.key] ??
      (e.key.length === 1 || /^F\d{1,2}$/.test(e.key) ? e.key : null);
    if (!key) return null;
    const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.metaKey && 'Meta'];
    // mpv names a shifted character by the character itself.
    if (e.shiftKey && key.length > 1) mods.push('Shift');
    return [...mods.filter(Boolean), key].join('+');
  };

  // Keys the page leaves alone reach mpv, so input.conf bindings still work.
  window.addEventListener('keydown', (e) => {
    const target = e.target;
    if (idle || target?.closest?.('input, textarea, select, [contenteditable]'))
      return;
    setTimeout(() => {
      const key = !e.defaultPrevented && mpvKey(e);
      if (key) window.aiostreamsApp.send({ type: 'player-key', key });
    });
  });
})();
