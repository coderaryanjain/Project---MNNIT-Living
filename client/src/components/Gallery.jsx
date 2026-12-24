import { useRef, useState, ViewTransition } from 'react';
import { GALLERY } from '../../../shared/photo.js';
import { useViewer } from '../lib/viewer.js';
import { Photo } from './Photo.jsx';
import { Viewer } from './Viewer.jsx';
import './Gallery.css';

const steps = { ArrowLeft: -1, ArrowRight: 1 };

// One strip for everyone: swiped on phones, moved by the thumbnails on bigger screens.
export function Gallery({ id, photos, title, children }) {
  const strip = useRef(null);
  const [at, setAt] = useState(0);
  const viewer = useViewer();
  const [first] = photos;
  const shape = Math.min(Math.max(first.width / first.height, 0.75), 1.34);
  const many = photos.length > 1;
  const named = photos.map((photo, i) => ({
    ...photo,
    id: photo.key,
    alt: many ? `${title}, photo ${i + 1} of ${photos.length}` : title,
  }));

  const follow = ({ currentTarget }) =>
    setAt(Math.round(currentTarget.scrollLeft / currentTarget.clientWidth));
  const show = (i) => strip.current.scrollTo({ left: i * strip.current.clientWidth });
  // The cursor takes the strip along.
  const step = (event) => {
    const next = steps[event.key] && strip.current.children[at + steps[event.key]];
    if (!next) return;
    event.preventDefault();
    next.focus();
  };

  return (
    <div className="gallery" style={{ '--shape': shape.toFixed(3) }}>
      <div className="gallery-frame">
        <ViewTransition name={`photo-${id}`} share="grow" default="none">
          <div
            ref={strip}
            className="gallery-strip"
            role="group"
            aria-label="Photos"
            onScroll={follow}
            onKeyDown={step}
          >
            {named.map((photo, i) => (
              <button
                key={photo.key}
                type="button"
                aria-haspopup="dialog"
                // One stop for the lot. The arrow keys go through them.
                tabIndex={i === at ? 0 : -1}
                onClick={() => viewer.open(photo.key)}
              >
                <Photo
                  photo={photo}
                  size={GALLERY}
                  alt={photo.alt}
                  eager={i === 0}
                  rank={i === 0 ? 'high' : undefined}
                />
              </button>
            ))}
          </div>
        </ViewTransition>
        {children}
        {many && (
          <span className="gallery-count" aria-hidden="true">
            {at + 1} / {photos.length}
          </span>
        )}
      </div>
      {many && (
        <ul className="gallery-thumbs">
          {photos.map((photo, i) => (
            <li key={photo.key}>
              <button
                type="button"
                aria-label={`Show photo ${i + 1}`}
                aria-current={i === at ? 'true' : undefined}
                onClick={() => show(i)}
              >
                <Photo photo={photo} tile eager />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Viewer photos={named} open={viewer.id} onClose={viewer.close} title={title} />
    </div>
  );
}
