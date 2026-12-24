import { SMALL, sources } from '../../../shared/photo.js';

// `size` is how wide the photo is drawn, as in the sizes attribute. A `tile` is always the small one.
// `rank` is "high" for the main photo of a page and "low" for those that should wait for it.
export function Photo({ photo, size, tile = false, alt = '', eager = false, rank }) {
  const { width, height, small, medium, color } = photo;
  const shown = tile
    ? { src: small, ...SMALL }
    : { src: medium, srcSet: sources(photo), sizes: size, width, height };
  return (
    <img
      {...shown}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={rank}
      decoding="async"
      style={{ backgroundColor: color }}
    />
  );
}
