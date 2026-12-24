import React from 'react';
import { encode } from 'uqr';

/** A QR code of `text`, dark on light so phones read it at a distance. */
export function QrCode({
  text,
  label,
  ...props
}: { text: string; label: string } & React.ComponentProps<'svg'>) {
  const path = React.useMemo(() => {
    const { data } = encode(text, { ecc: 'M', border: 2 });
    let d = '';
    data.forEach((row, y) =>
      row.forEach((dark, x) => {
        // eslint-disable-next-line lingui/no-unlocalized-strings -- SVG path data
        if (dark) d += `M${x} ${y}h1v1h-1z`;
      })
    );
    return { d, size: data.length };
  }, [text]);
  return (
    <svg
      {...props}
      viewBox={`0 0 ${path.size} ${path.size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={label}
    >
      <rect width={path.size} height={path.size} fill="white" />
      <path d={path.d} fill="black" />
    </svg>
  );
}
