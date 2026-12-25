// Where a photo is that someone looks at closely. `x` and `y` say how far its middle is from the
// middle of the viewer, and points are measured from there too.
export const WHOLE = { scale: 1, x: 0, y: 0 };
export const CLOSE = 2.5;
export const MOST = 4;

// Whatever is at `point` stays there.
export function zoomAt({ scale, x, y }, point, to) {
  const next = Math.min(Math.max(to, WHOLE.scale), MOST);
  const growth = next / scale;
  return {
    scale: next,
    x: point.x - (point.x - x) * growth,
    y: point.y - (point.y - y) * growth,
  };
}

// It can be moved until its edge is at the edge of the screen. Where all of it fits, it's centred.
export function keepInside({ scale, x, y }, photo, room) {
  const inside = (at, size, space) => {
    const hidden = Math.max(0, (size * scale - space) / 2);
    return hidden && Math.min(Math.max(at, -hidden), hidden);
  };
  return {
    scale,
    x: inside(x, photo.width, room.width),
    y: inside(y, photo.height, room.height),
  };
}
