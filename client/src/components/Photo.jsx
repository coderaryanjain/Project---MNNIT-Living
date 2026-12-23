// The server keeps three sizes. `size` is how wide the photo is drawn, as in the sizes attribute.
// `crop` is the shape it is cut to: a wide photo in a tall tile is drawn wider than the tile.
export function Photo({ photo, size, crop, alt = '', eager = false, className }) {
  const { width, height, small, medium, large, color } = photo;
  const shape = width / height;
  const longest = Math.max(width, height);
  const smallWidth = Math.min(width, Math.round(Math.max(540, 675 * shape)));
  const mediumWidth = Math.round(width * Math.min(1, 1080 / longest));
  const stretch = crop && shape > crop ? shape / crop : 1;
  return (
    <img
      className={className}
      src={medium}
      srcSet={`${small} ${smallWidth}w, ${medium} ${mediumWidth}w, ${large} ${width}w`}
      sizes={stretch > 1 ? `calc(${size} * ${stretch.toFixed(2)})` : size}
      width={width}
      height={height}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager === 'first' ? 'high' : undefined}
      decoding="async"
      style={{ backgroundColor: color }}
    />
  );
}
