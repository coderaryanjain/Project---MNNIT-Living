import { useEffect, useRef, useState } from 'react';
import { LIMITS } from '../../../shared/limits.js';
import { addMessage, sendMessage } from '../lib/chats.js';
import { keepDraft, readDraft } from '../lib/draft.js';
import { tellTyping } from '../lib/live.js';
import { Icon } from './Icon.jsx';
import { OfferForm } from './OfferForm.jsx';

const byTouch = window.matchMedia('(pointer: coarse)');
const replies = [
  'Yes, still available.',
  'Come and see it today if you’re free.',
  'Sorry, it’s gone.',
];

// `waiting` is true for a seller with a message to answer. That's when ready-made replies help.
export function Composer({ chat, waiting, onSend }) {
  const key = `chat-${chat.id}`;
  const [text, setText] = useState(() => readDraft(key));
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
  const send = () => {
    const words = text.trim();
    if (!words) return field.current.focus();
    sendMessage(chat.id, words);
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
      {chat.other.sample && (
        <p className="muted small">This is a sample person, so nobody will reply.</p>
      )}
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
      <div className="composer-row">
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
        <button className="button composer-send" aria-label="Send">
          <Icon name="send" />
        </button>
      </div>
    </form>
  );
}
