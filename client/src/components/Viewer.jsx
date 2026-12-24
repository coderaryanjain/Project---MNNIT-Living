import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useCloseUp } from '../lib/closeUp.js';
import { Icon } from './Icon.jsx';
import './Viewer.css';

// Photos on the whole screen, in the largest size there is. `open` is the id of the one to start
// with, and nothing is open without it.
export function Viewer({ photos, open, onClose, title }) {
  const element = useRef(null);
  const first = photos.findIndex(({ id }) => id === open);
  const isOpen = first >= 0;

  useEffect(() => {
    const dialog = element.current;
    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  return (
    <dialog ref={element} className="viewer" aria-label={title} onClose={onClose}>
      {isOpen && <Stage photos={photos} first={first} onClose={onClose} />}
    </dialog>
  );
}

const STEP = 90;
const moves = {
  ArrowLeft: [STEP, 0],
  ArrowRight: [-STEP, 0],
  ArrowUp: [0, STEP],
  ArrowDown: [0, -STEP],
};

function Stage({ photos, first, onClose }) {
  const [at, setAt] = useState(first);
  const opened = useRef(0);
  const { strip, closeUp, handlers, toggle, stepBack, zoomBy, moveBy } = useCloseUp(at, (event) => {
    // Unless it's the second half of a double tap on the photo it was opened from.
    if (event.timeStamp - opened.current > 350) onClose();
  });
  const many = photos.length > 1;

  const show = (i) => {
    if (i < 0 || i >= photos.length) return;
    stepBack();
    setAt(i);
    strip.current.scrollTo({ left: i * strip.current.clientWidth, behavior: 'instant' });
  };

  // Once it's on the screen, and again when a phone is turned.
  const settle = useEffectEvent(() => show(at));
  useEffect(() => {
    opened.current = performance.now();
    const watcher = new ResizeObserver(() => settle());
    watcher.observe(strip.current);
    return () => watcher.disconnect();
  }, [strip]);

  const onKeyDown = (event) => {
    const { key, altKey, ctrlKey, metaKey } = event;
    if (altKey || ctrlKey || metaKey) return;
    if (key === '+' || key === '=') zoomBy(1.5, undefined, true);
    else if (key === '-') zoomBy(1 / 1.5, undefined, true);
    else if (moves[key] && closeUp) moveBy(...moves[key]);
    else if (key === 'ArrowLeft') show(at - 1);
    else if (key === 'ArrowRight') show(at + 1);
    else return;
    event.preventDefault();
  };

  return (
    // The keys work wherever the cursor is.
    <div
      className={closeUp ? 'viewer-inside viewer-close-up' : 'viewer-inside'}
      onKeyDown={onKeyDown}
    >
      <ul
        ref={strip}
        className="viewer-strip"
        aria-label="Photos"
        tabIndex={0}
        onScroll={({ currentTarget }) =>
          setAt(Math.round(currentTarget.scrollLeft / currentTarget.clientWidth))
        }
        {...handlers}
      >
        {photos.map((photo, i) => (
          <li key={photo.id}>
            <Large photo={photo} eager={i === first} />
          </li>
        ))}
      </ul>
      {many && (
        <p className="viewer-count">
          <span aria-hidden="true">
            {at + 1} / {photos.length}
          </span>
          <span className="unseen" aria-live="polite">
            Photo {at + 1} of {photos.length}
          </span>
        </p>
      )}
      {many && (
        <Tool
          icon="left"
          label="Previous photo"
          className="viewer-previous"
          aria-disabled={at === 0}
          onClick={() => show(at - 1)}
        />
      )}
      {many && (
        <Tool
          icon="right"
          label="Next photo"
          className="viewer-next"
          aria-disabled={at === photos.length - 1}
          onClick={() => show(at + 1)}
        />
      )}
      <div className="viewer-tools">
        <Tool
          icon={closeUp ? 'smaller' : 'larger'}
          label={closeUp ? 'Zoom out' : 'Zoom in'}
          onClick={() => toggle()}
        />
        <Tool icon="close" label="Close" onClick={onClose} />
      </div>
    </div>
  );
}

const Tool = ({ icon, label, className = '', ...rest }) => (
  <button type="button" className={`viewer-tool ${className}`} aria-label={label} {...rest}>
    <Icon name={icon} />
  </button>
);

function Large({ photo, eager }) {
  const { large, medium, width, height, color, alt } = photo;
  return (
    <img
      // Until it has loaded, the smaller one lies under it.
      ref={(image) => {
        if (image && !image.complete) image.style.backgroundImage = `url("${medium}")`;
      }}
      src={large}
      alt={alt}
      width={width}
      height={height}
      draggable={false}
      loading={eager ? 'eager' : 'lazy'}
      style={{
        '--shape': (width / height).toFixed(4),
        '--most': `${width}px`,
        backgroundColor: color,
      }}
    />
  );
}
