import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { LIMITS } from '../../../shared/limits.js';
import { post } from '../lib/api.js';
import { cache, patchListing } from '../lib/cache.js';
import { keepDraft, readDraft } from '../lib/draft.js';
import { useGate } from '../lib/gate.js';
import { Trouble } from './Trouble.jsx';
import './MessageBox.css';

const openers = (free) => [
  'Is this still available?',
  'Can I come and see it today?',
  free ? 'I’d like to take it.' : 'Is the price final?',
];

// The first message is written on the listing itself, so nobody has to open a chat to start one.
export function MessageBox({ listing, field }) {
  const { id, seller, conversation, status, sample } = listing;
  const first = seller.name.split(' ')[0];
  const key = `message-${id}`;
  const [text, setText] = useState(() => readDraft(key));
  const [sent, setSent] = useState(false);
  const attempt = useRef({});
  const gate = useGate();
  const send = useMutation({
    mutationFn: (message) => post(`/listings/${id}/messages`, message),
    onSuccess: (answer) => {
      keepDraft(key, '');
      setSent(true);
      patchListing(id, { conversation: answer.conversation });
      cache.invalidateQueries({ queryKey: ['chats'] });
    },
  });

  if (conversation) {
    return (
      <div className="message-box" role="status">
        <p>
          {sent
            ? `Sent. The answer will be in your inbox.`
            : `You’re already talking to ${first} about this.`}
        </p>
        <Link to={`/inbox/${conversation}`} className="button">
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
        <p className="muted small">
          {sample
            ? 'This is a sample, so nobody will reply.'
            : 'Meet in person and see it before you pay.'}
        </p>
      </div>
    </form>
  );
}
