import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { LIMITS } from '../../../shared/limits.js';
import { post } from '../lib/api.js';
import { cache, patchListing } from '../lib/cache.js';
import { keepDraft, readDraft } from '../lib/draft.js';
import { useGate } from '../lib/gate.js';
import { firstName } from '../lib/names.js';
import { OfferForm } from './OfferForm.jsx';
import { Trouble } from './Trouble.jsx';
import './MessageBox.css';

const openers = (free) => [
  'Is this still available?',
  'Can I come and see it today?',
  free ? 'I’d like to take it.' : 'Is the price final?',
];

// The first message is written on the listing itself, so nobody has to open a chat to start one.
export function MessageBox({ listing, field, offering, setOffering }) {
  const { id, seller, conversation, status, sample } = listing;
  const first = firstName(seller);
  const key = `message-${id}`;
  const [text, setText] = useState(() => readDraft(key));
  const [sent, setSent] = useState(false);
  const attempt = useRef({});
  const link = useRef(null);
  const gate = useGate();
  // The form it was sent from has gone by then, and the cursor with it.
  useEffect(() => {
    if (sent && conversation) link.current?.focus({ preventScroll: true });
  }, [sent, conversation]);
  const started = (answer) => {
    keepDraft(key, '');
    setSent(true);
    patchListing(id, { conversation: answer.conversation });
    cache.invalidateQueries({ queryKey: ['chats'] });
  };
  const send = useMutation({
    mutationFn: (message) => post(`/listings/${id}/messages`, message),
    onSuccess: started,
  });

  if (conversation) {
    return (
      <div className="message-box" role="status">
        <p>
          {sent
            ? `Sent. The answer will be in your inbox.`
            : `You’re already talking to ${first} about this.`}
        </p>
        <Link ref={link} to={`/inbox/${conversation}`} className="button">
          Open the chat
        </Link>
      </div>
    );
  }
  if (status === 'sold') {
    return (
      <div className="message-box">
        <p>This one has been sold.</p>
      </div>
    );
  }

  if (offering) {
    return (
      <div className="message-box">
        <OfferForm
          path={`/listings/${id}`}
          asking={listing.price}
          done={started}
          cancel={() => setOffering(false)}
        />
        {sample && <p className="muted small">This is a sample, so nobody will reply.</p>}
      </div>
    );
  }

  const change = (value) => {
    setText(value);
    keepDraft(key, value);
  };
  const submit = (event) => {
    event.preventDefault();
    const message = text.trim();
    if (!message) return field.current.focus();
    // Sending the same words again after a dropped connection must not send them twice.
    if (attempt.current.text !== message) {
      attempt.current = { text: message, clientId: crypto.randomUUID() };
    }
    return gate(() => send.mutate(attempt.current));
  };

  return (
    <form className="message-box" onSubmit={submit}>
      <label htmlFor={key}>Message {first}</label>
      <div className="message-openers">
        {openers(listing.price === 0).map((line) => (
          <button
            key={line}
            type="button"
            onClick={() => {
              change(line);
              field.current.focus();
            }}
          >
            {line}
          </button>
        ))}
      </div>
      <textarea
        id={key}
        ref={field}
        className="input"
        rows={3}
        maxLength={LIMITS.message}
        value={text}
        onChange={(event) => change(event.target.value)}
      />
      {send.isError && <Trouble error={send.error} />}
      <div className="message-end">
        <button className="button" disabled={send.isPending}>
          Send
        </button>
        {status === 'available' && listing.price > 0 && (
          <button
            type="button"
            className="button line"
            onClick={() => gate(() => setOffering(true))}
          >
            Make an offer
          </button>
        )}
        <p className="muted small">
          {sample
            ? 'This is a sample, so nobody will reply.'
            : 'Meet in person and see it before you pay.'}
        </p>
      </div>
    </form>
  );
}
