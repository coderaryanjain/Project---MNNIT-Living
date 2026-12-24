import { useMemo } from 'react';
import { qr } from '../../../shared/qr.js';

const BORDER = 4;

function draw(text) {
  const grid = qr(text);
  const side = grid.length + 2 * BORDER;
  let path = '';
  grid.forEach((row, r) => {
    row.forEach((dark, c) => {
      // Neighbours are drawn as one bar, so no hairline shows between them on paper.
      if (!dark || row[c - 1]) return;
      let width = 1;
      while (row[c + width]) width += 1;
      path += `M${c + BORDER} ${r + BORDER}h${width}v1h-${width}z`;
    });
  });
  return { side, path };
}

// The white border is part of the code. Without it, phones have trouble finding the edge.
export function Qr({ address }) {
  const { side, path } = useMemo(() => draw(address), [address]);
  return (
    <svg
      className="qr"
      viewBox={`0 0 ${side} ${side}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`QR code for ${address}`}
    >
      <path fill="#ffffff" d={`M0 0h${side}v${side}H0z`} />
      <path fill="#000000" d={path} />
    </svg>
  );
}
