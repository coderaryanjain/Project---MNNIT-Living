import { useEffect, useRef, useState } from 'react';
import { LIMITS } from '../../../shared/limits.js';
import { shrink } from '../lib/shrink.js';
import { FieldGroup } from './Field.jsx';
import { Icon } from './Icon.jsx';
import './PhotoPicker.css';
import './PhotoTool.css';

const move = (list, from, to) => {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
};

// `photos` is a list of { key, url, blob } for new ones and { key, photo } for ones already stored.
export function PhotoPicker({ photos, onChange, adding, onAdding, error }) {
  const [problem, setProblem] = useState('');
  const [news, setNews] = useState('');
  const dragged = useRef('');
  const list = useRef(null);
  const cursor = useRef(null);
  const room = LIMITS.photos - photos.length;

  // The button that was pressed can go along with its photo. Then the cursor goes to another one:
  // which place, and which button there.
  useEffect(() => {
    if (!cursor.current) return;
    const [at, button] = cursor.current;
    const { children } = list.current;
    children[Math.min(at, children.length - 1)].querySelector(button).focus();
    cursor.current = null;
  }, [photos]);

  async function add(files) {
    const chosen = [...files];
    if (!chosen.length) return;
    setProblem(chosen.length > room ? 'Five photos is the most, so the rest were left out.' : '');
    onAdding(true);
    for (const file of chosen.slice(0, room)) {
      try {
        const { blob } = await shrink(file);
        const item = { key: crypto.randomUUID(), blob, url: URL.createObjectURL(blob) };
        onChange((now) => (now.length < LIMITS.photos ? [...now, item] : now));
      } catch (reason) {
        setProblem(reason.message);
      }
    }
    onAdding(false);
  }

  function remove(item, i) {
    if (item.url) URL.revokeObjectURL(item.url);
    cursor.current = [i, '.photo-remove, input'];
    onChange((now) => now.filter((other) => other.key !== item.key));
    setProblem('');
  }

  function earlier(i) {
    // The cover has no arrow. The one it swapped places with has, and pressing that swaps them back.
    if (i === 1) cursor.current = [1, '.photo-earlier'];
    onChange((now) => move(now, i, i - 1));
    setNews(`Photo moved to place ${i} of ${photos.length}.`);
  }

  // Dragging is for the mouse. The arrow on each photo does the same by touch and keyboard.
  function dragOver(event, i) {
    const from = photos.findIndex((item) => item.key === dragged.current);
    if (from < 0) return;
    event.preventDefault();
    if (from !== i) onChange((now) => move(now, from, i));
  }

  return (
    <FieldGroup
      label="Photos"
      hint="Up to five. The first one is the cover."
      error={problem || error}
    >
      <ul
        ref={list}
        className="photos"
        onDragOver={(event) => event.dataTransfer.types.includes('Files') && event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          add(event.dataTransfer.files);
        }}
      >
        {photos.map((item, i) => (
          <li
            key={item.key}
            draggable
            onDragStart={(event) => {
              dragged.current = item.key;
              event.dataTransfer.effectAllowed = 'move';
            }}
            onDragEnter={(event) => dragOver(event, i)}
            onDragOver={(event) => dragged.current && event.preventDefault()}
            onDragEnd={() => {
              dragged.current = '';
            }}
          >
            <img src={item.url ?? item.photo.small} alt={`Photo ${i + 1}`} draggable={false} />
            {i === 0 ? (
              <span className="photo-cover">Cover</span>
            ) : (
              <button
                type="button"
                className="photo-tool photo-earlier"
                aria-label={`Move photo ${i + 1} earlier`}
                onClick={() => earlier(i)}
              >
                <Icon name="left" size={20} />
              </button>
            )}
            <button
              type="button"
              className="photo-tool photo-remove"
              aria-label={`Remove photo ${i + 1}`}
              onClick={() => remove(item, i)}
            >
              <Icon name="close" size={20} />
            </button>
          </li>
        ))}
        {room > 0 && (
          <li className={photos.length ? undefined : 'photo-first'}>
            <label className="photo-add">
              <input
                type="file"
                className="unseen"
                accept="image/jpeg,image/png,image/webp"
                multiple
                disabled={adding}
                onChange={(event) => {
                  add(event.target.files);
                  event.target.value = '';
                }}
              />
              <Icon name="camera" size={28} />
              {adding ? 'Adding…' : photos.length ? 'Add more' : 'Add photos'}
            </label>
          </li>
        )}
      </ul>
      <p className="unseen" role="status">
        {news}
      </p>
    </FieldGroup>
  );
}
