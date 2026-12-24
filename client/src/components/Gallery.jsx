import { useRef, useState, ViewTransition } from 'react';
import { GALLERY } from '../../../shared/photo.js';
import { Photo } from './Photo.jsx';
import './Gallery.css';

// One strip for everyone: swiped on phones, moved by the thumbnails on bigger screens.
export function Gallery({ id, photos, title, children }) {
  const strip = useRef(null);
  const [at, setAt] = useState(0);
  const [first] = photos;
  const shape = Math.min(Math.max(first.width / first.height, 0.75), 1.34);
  const many = photos.length > 1;

  const follow = ({ currentTarget }) =>
    setAt(Math.round(currentTarget.scrollLeft / currentTarget.clientWidth));
  const show = (i) => strip.current.scrollTo({ left: i * strip.current.clientWidth });

  return (
    <div className="gallery" style={{ '--shape': shape.toFixed(3) }}>
      <div className="gallery-frame">
        <ViewTransition name={`photo-${id}`} share="grow" default="none">
          <div
            ref={strip}
            className="gallery-strip"
            role="group"
            aria-label="Photos"
            tabIndex={many ? 0 : undefined}
            onScroll={follow}
          >
            {photos.map((photo, i) => (
              <Photo
                key={photo.key}
                photo={photo}
                size={GALLERY}
                alt={many ? `${title}, photo ${i + 1} of ${photos.length}` : title}
                eager={i === 0}
                rank={i === 0 ? 'high' : undefined}
              />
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
    </div>
  );
}
