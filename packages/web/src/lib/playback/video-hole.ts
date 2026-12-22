import React from 'react';
import { pageRtl } from '@/lib/direction';

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MASK = ['mask-image', '-webkit-mask-image'];

/**
 * The app's video lies beneath the page, which the page's background covers
 * but in `box`: what the page draws there itself still shows over it. `fade`
 * is the share of the hole's height and width its bottom and start fade over.
 */
export function useVideoHole(box: Box | null, radius: number, fade = 0) {
  React.useLayoutEffect(() => {
    const background = document.querySelector<HTMLElement>(
      '[data-ui=page-background]'
    );
    if (!box || !background) return;
    const view = background.getBoundingClientRect();
    const x = box.x - view.left;
    const y = box.y - view.top;
    const { width: w, height: h } = box;
    const r = Math.min(radius, w / 2, h / 2);
    /* eslint-disable lingui/no-unlocalized-strings -- SVG */
    const arc = (dx: number, dy: number) => `A${r} ${r} 0 0 1 ${dx} ${dy}`;
    const path =
      `M0 0H${view.width}V${view.height}H0Z` +
      `M${x + r} ${y}H${x + w - r}${arc(x + w, y + r)}V${y + h - r}` +
      `${arc(x + w - r, y + h)}H${x + r}${arc(x, y + h - r)}V${y + r}${arc(x + r, y)}Z`;
    const rtl = pageRtl();
    const down = h * fade;
    const side = w * fade;
    // The page's background, fading back in over the hole's bottom and start,
    // from a pixel past its edge so no seam shows there.
    const edges = fade
      ? `<defs><linearGradient id="d" x2="0" y2="1"><stop stop-opacity="0"/><stop offset="1"/></linearGradient>` +
        `<linearGradient id="s" x1="${rtl ? 0 : 1}" x2="${rtl ? 1 : 0}"><stop stop-opacity="0"/><stop offset="1"/></linearGradient></defs>` +
        `<rect x="${x - 1}" y="${y + h - down}" width="${w + 2}" height="${down + 1}" fill="url(#d)"/>` +
        `<rect x="${rtl ? x + w - side : x - 1}" y="${y - 1}" width="${side + 1}" height="${h + 2}" fill="url(#s)"/>`
      : '';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${view.width}" height="${view.height}"><path fill-rule="evenodd" d="${path}"/>${edges}</svg>`;
    /* eslint-enable lingui/no-unlocalized-strings */
    const mask = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    for (const name of MASK) background.style.setProperty(name, mask);
    const html = document.documentElement;
    html.setAttribute('data-video-hole', '');
    return () => {
      for (const name of MASK) background.style.removeProperty(name);
      html.removeAttribute('data-video-hole');
    };
  }, [box, radius, fade]);
}

/** Fades a hole at its bottom and start as `useVideoHole` does, for an element drawn over `frame`. */
export function fadeMask(
  frame: Box,
  hole: Box,
  fade: number
): React.CSSProperties {
  const rtl = pageRtl();
  const bottom = frame.y + frame.height - (hole.y + hole.height);
  const start = rtl
    ? frame.x + frame.width - (hole.x + hole.width)
    : hole.x - frame.x;
  /* eslint-disable lingui/no-unlocalized-strings -- CSS */
  const image =
    `linear-gradient(to top, transparent ${bottom}px, #000 ${bottom + hole.height * fade}px), ` +
    `linear-gradient(${rtl ? 'to left' : 'to right'}, transparent ${start}px, #000 ${start + hole.width * fade}px)`;
  /* eslint-enable lingui/no-unlocalized-strings */
  return {
    maskImage: image,
    WebkitMaskImage: image,
    maskComposite: 'intersect',
    WebkitMaskComposite: 'source-in',
  };
}
