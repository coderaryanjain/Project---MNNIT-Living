import { useEffect, useRef, useState } from 'react';
import { LIMITS } from '../../../shared/limits.js';
import { addMessage, changeTray, sendMessage, sendPhotos, useTray } from '../lib/chats.js';
import { keepDraft, readDraft } from '../lib/draft.js';
import { tellTyping } from '../lib/live.js';
import { shrink } from '../lib/shrink.js';
import { say } from '../lib/toast.js';
import { Icon } from './Icon.jsx';
import { OfferForm } from './OfferForm.jsx';
import { PhotoTray } from './PhotoTray.jsx';

const byTouch = window.matchMedia('(pointer: coarse)');
const replies = [
  'Yes, still available.',
  'Come and see it today if you’re free.',
  'Sorry, it’s gone.',
];

// `waiting` is true for a seller with a message to answer. That's when ready-made replies help.
// `photosToo` is true once the other one has written.
export function Composer({ chat, waiting, photosToo, onSend }) {
  const key = `chat-${chat.id}`;
  const [text, setText] = useState(() => readDraft(key));
  const photos = useTray(chat.id);
  const [adding, setAdding] = useState(false);
  const [offering, setOffering] = useState(false);
  const field = useRef(null);

  // On a phone this would bring the keyboard up over the messages, and on a slow line someone may
  // be typing in the search by now.
  useEffect(() => {
    const box = field.current;
    const busy = document.activeElement?.matches('input, textarea, select');
    if (!box || busy || byTouch.matches) return;
    box.focus({ preventScroll: true });
    box.setSelectionRange(box.value.length, box.value.length);
  }, [offering]);

  const change = (value) => {
    setText(value);
    keepDraft(key, value);
    if (value) tellTyping(chat.id);
  };
  async function add(files) {
    const chosen = [...files];
    const room = LIMITS.photos - photos.length;
    if (!chosen.length) return;
    if (chosen.length > room) say('Five at a time is the most, so the rest were left out.');
    // The picker is out of use until they're ready, and would take the cursor with it.
    if (!byTouch.matches) field.current.focus();
    setAdding(true);
    for (const file of chosen.slice(0, room)) {
      try {
        const small = await shrink(file);
        const photo = { ...small, key: crypto.randomUUID(), url: URL.createObjectURL(small.blob) };
        changeTray(chat.id, (now) => [...now, photo]);
      } catch (reason) {
        say(reason.message);
      }
    }
    setAdding(false);
  }
  const takeOut = (photo) => {
    URL.revokeObjectURL(photo.url);
    changeTray(chat.id, (now) => now.filter((other) => other !== photo));
    // Its button has gone, and the cursor with it.
    if (!byTouch.matches) field.current.focus();
  };

  const send = () => {
    const words = text.trim();
    if (adding) return say('One moment, the photos aren’t ready yet.');
    if (!words && !photos.length) return field.current.focus();
    if (photos.length) sendPhotos(chat.id, photos, words);
    else sendMessage(chat.id, words);
    changeTray(chat.id, () => []);
    change('');
    return onSend();
  };

  if (offering && chat.canOffer) {
    return (
      <div className="composer">
        <OfferForm
          path={`/conversations/${chat.id}`}
          asking={chat.listing.price}
          mine={chat.role === 'seller'}
          cancel={() => setOffering(false)}
          done={({ message }) => {
            addMessage(chat.id, message, message.from);
            setOffering(false);
            onSend();
          }}
        />
      </div>
    );
  }

  const ready = waiting && !text ? replies : [];
  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      {(ready.length > 0 || chat.canOffer) && (
        <div className="composer-replies">
          {ready.map((reply) => (
            <button
              key={reply}
              type="button"
              onClick={() => {
                change(reply);
                field.current.focus();
              }}
            >
              {reply}
            </button>
          ))}
          {chat.canOffer && (
            <button type="button" onClick={() => setOffering(true)}>
              Make an offer
            </button>
          )}
        </div>
      )}
      <PhotoTray photos={photos} adding={adding} onRemove={takeOut} />
      <div className="composer-row">
        {photosToo && (
          <label className="square composer-photo">
            <input
              type="file"
              className="unseen"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={adding || photos.length >= LIMITS.photos}
              onChange={(event) => {
                add(event.target.files);
                event.target.value = '';
              }}
            />
            <Icon name="camera" />
            <span className="unseen">Add photos</span>
          </label>
        )}
        <textarea
          ref={field}
          className="input"
          rows={1}
          aria-label={`Message ${chat.other.name}`}
          placeholder="Write a message"
          maxLength={LIMITS.message}
          value={text}
          onChange={(event) => change(event.target.value)}
          onKeyDown={(event) => {
            const plainEnter = event.key === 'Enter' && !event.shiftKey;
            if (!plainEnter || event.nativeEvent.isComposing || byTouch.matches) return;
            event.preventDefault();
            send();
          }}
        />
        <button className="button composer-send" aria-label="Send" disabled={adding}>
          <Icon name="send" />
        </button>
      </div>
    </form>
  );
}
