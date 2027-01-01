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

  // Focus precedes the renderer's focusin handler, which can open the keyboard.
  document.addEventListener(
    'focus',
    ({ target }) => {
      if (!target.matches('input, textarea')) return;
      const label =
        target.id &&
        Array.from(document.querySelectorAll('label')).find(
          (item) => item.htmlFor === target.id
        );
      const style = getComputedStyle(target);
      const color = (name) => {
        const value = style.getPropertyValue(name).trim();
        if (/^#[0-9a-f]{6}$/i.test(value)) return value;
        const rgb = value.match(/^(?:rgb\()?(\d+)[, ]+(\d+)[, ]+(\d+)/);
        if (rgb)
          return (
            '#' +
            rgb
              .slice(1)
              .map((v) => Number(v).toString(16).padStart(2, '0'))
              .join('')
          );
      };
      const title = target.getAttribute('aria-label') || label?.textContent;
      window.aiostreamsApp.send({
        type: 'keyboard-style',
        label: title?.trim().replace(/\s*\*$/, ''),
        paper: color('--paper'),
        brand: color('--color-brand-500'),
        ring: color('--ring'),
      });
    },
    true
  );
})();
