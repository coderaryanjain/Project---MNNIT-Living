// The sizes a photo is kept in. The small one is cut to the 4:5 of a tile, the middle one goes by
// its width and the large one by its longest side. Photos in a chat have no small one.
export const SMALL = { width: 480, height: 600 };
export const MEDIUM = 760;
export const LARGE = 1600;

// What a browser can choose from, and how wide the main photos are drawn. The server uses these
// too, to have the right one fetched before the app has started.
export const sources = ({ medium, large, width }) =>
  `${medium} ${Math.min(width, MEDIUM)}w, ${large} ${width}w`;

export const GALLERY = '(min-width: 1000px) min(54vw, 800px), 100vw';

export const isWide = ({ width, height }) => width > height * 1.15;

// Beside the headline it's cut to 4:5, so a wide photo is drawn wider than its frame. On phones
// only the others are cut like that, and a wide one goes right across.
export function headlineSize(photo) {
  const stretch = Math.max(1, photo.width / photo.height / 0.8).toFixed(2);
  const phone = isWide(photo) ? '100vw' : `calc(60vw * ${stretch})`;
  return `(min-width: 760px) calc(max(200px, min(25vw, 380px)) * ${stretch}), ${phone}`;
}
