import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { price } from '../../../shared/format.js';
import { LIMITS } from '../../../shared/limits.js';
import { del, put } from '../lib/api.js';
import { cache } from '../lib/cache.js';
import { loadEarlier, markRead, sendAgain, sendMessage, useChat, useOutbox } from '../lib/chats.js';
import { keepDraft, readDraft } from '../lib/draft.js';
import { connectNow, tellTyping, useConnected, useTyping } from '../lib/live.js';
import { useMe } from '../lib/queries.js';
import { clockTime, dayName } from '../lib/time.js';
import { say } from '../lib/toast.js';
import { Icon } from './Icon.jsx';
import { Menu } from './Menu.jsx';
import { ReportButton } from './ReportButton.jsx';
import { Tag } from './Tag.jsx';
import { Trouble } from './Trouble.jsx';
import './Chat.css';

const MINUTE = 60_000;
const byTouch = window.matchMedia('(pointer: coarse)');

export function Chat({ id }) {
  const { user } = useMe();
  const { data, error, refetch } = useChat(id);
  const connected = useConnected();
  const scroller = useRef(null);
  const unread = data?.conversation.unread;

  // Read means really looked at, so a tab in the background doesn't count.
  useEffect(() => {
    if (!unread) return undefined;
    const read = () => {
      if (document.visibilityState === 'visible') markRead(id).catch(() => {});
    };
    read();
    document.addEventListener('visibilitychange', read);
    return () => document.removeEventListener('visibilitychange', read);
  }, [id, unread]);

  if (error?.status === 404) return <Gone />;
  if (!data) return error ? <Trouble error={error} retry={refetch} /> : null;

  const { conversation, messages, earlier } = data;
  return (
    <div className="chat">
      <ChatTop chat={conversation} />
      <Pinned listing={conversation.listing} />
      {!connected && (
        <p className="chat-offline" role="status">
          <Icon name="alert" size={20} />
          No connection. New messages will show up when it’s back.
          <button type="button" className="plain" onClick={connectNow}>
            Try now
          </button>
        </p>
      )}
      <div ref={scroller} className="chat-scroll" tabIndex={0} role="group" aria-label="Messages">
        <div className="chat-lines">
          {earlier && <Earlier id={id} />}
          <Lines chat={conversation} messages={messages} me={user.id} />
        </div>
      </div>
      {conversation.closed ? (
        <Closed chat={conversation} />
      ) : (
        <Composer
          chat={conversation}
          waiting={conversation.role === 'seller' && messages.at(-1)?.from !== user.id}
          onSend={() => {
            // The list is drawn from the bottom up, so 0 is the newest message.
            scroller.current.scrollTop = 0;
          }}
        />
      )}
    </div>
  );
}

function Gone() {
  return (
    <div className="chat-gone">
      <p>This chat isn’t here any more.</p>
      <Link to="/inbox" className="plain">
        Back to your inbox
      </Link>
    </div>
  );
}

function ChatTop({ chat }) {
  const { id, other, closed } = chat;
  const typing = useTyping(id);
  const block = useMutation({
    mutationFn: (on) => (on ? put : del)(`/me/blocked/${other.id}`),
    onSuccess: () => {
      cache.invalidateQueries({ queryKey: ['chat'] });
      cache.invalidateQueries({ queryKey: ['chats'] });
    },
    onError: (error) => say(error.message),
  });
  return (
    <header className="chat-top">
      <Link to="/inbox" className="square chat-back" aria-label="Back to your inbox">
        <Icon name="left" />
      </Link>
      <div className="chat-who">
        <h2>{other.gone ? other.name : <Link to={`/people/${other.id}`}>{other.name}</Link>}</h2>
        <p className="muted small" aria-live="polite">
          {typing ? 'Typing…' : other.verified ? 'Verified student' : ' '}
        </p>
      </div>
      {!other.gone && (
        <Menu
          align="end"
          buttonClass="square"
          label={
            <>
              <Icon name="dots" filled />
              <span className="unseen">More</span>
            </>
          }
        >
          <ReportButton path={`/people/${other.id}`} what={other.name} className="menu-item" />
          <button
            type="button"
            className="menu-item"
            disabled={block.isPending}
            onClick={() => block.mutate(closed !== 'you-blocked')}
          >
            <Icon name="close" size={20} />
            {closed === 'you-blocked' ? 'Unblock' : 'Block'}
          </button>
        </Menu>
      )}
    </header>
  );
}

function Pinned({ listing }) {
  if (listing.gone) {
    return (
      <p className="pinned">
        <span className="pinned-title">{listing.title}</span>
        <span className="muted">No longer listed</span>
      </p>
    );
  }
  const { id, photo, title, status, spot } = listing;
  return (
    <Link to={`/item/${id}`} className="pinned">
      <img src={photo.small} alt="" />
      <span className="pinned-words">
        <span className="pinned-title">{title}</span>
        <span>
          <strong>{price(listing.price)}</strong>
          {status !== 'available' && `, ${status}`}
        </span>
      </span>
      <Tag spot={spot} seed={id} />
    </Link>
  );
}

function Earlier({ id }) {
  const load = useMutation({
    mutationFn: () => loadEarlier(id),
    onError: (error) => say(error.message),
  });
  return (
    <p className="chat-earlier">
      <button
        type="button"
        className="plain"
        disabled={load.isPending}
        onClick={() => load.mutate()}
      >
        Show earlier messages
      </button>
    </p>
  );
}

function Lines({ chat, messages, me }) {
  const outbox = useOutbox(chat.id);
  const arrived = new Set(messages.map((message) => message.clientId));
  const waiting = outbox.filter((item) => !arrived.has(item.clientId));
  const all = [...messages, ...waiting.map((item) => ({ ...item, id: item.clientId, from: me }))];
  const lastMine = messages.findLast((message) => message.from === me);

  return (
    <div role="log" aria-label={`Messages with ${chat.other.name}`}>
      <ol>
        {all.map((message, i) => {
          const [before, after] = [all[i - 1], all[i + 1]];
          const day = dayName(message.at);
          const sameRun =
            after?.from === message.from && new Date(after.at) - new Date(message.at) < 5 * MINUTE;
          const seen = message === lastMine && chat.seenAt >= message.at;
          return (
            <li key={message.clientId ?? message.id}>
              {(!before || dayName(before.at) !== day) && <p className="chat-day">{day}</p>}
              <div className={message.from === me ? 'line line-mine' : 'line'}>
                <p className="line-text">{message.text}</p>
                {'problem' in message && message.problem ? (
                  <p className="line-note line-failed">
                    {message.problem}
                    <button type="button" className="plain" onClick={() => sendAgain(message)}>
                      Send again
                    </button>
                  </p>
                ) : (
                  (!sameRun || seen) && (
                    <p className="line-note">
                      {arrived.has(message.clientId) ? clockTime(message.at) : 'Sending…'}
                      {seen && ', seen'}
                    </p>
                  )
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const replies = [
  'Yes, still available.',
  'Come and see it today if you’re free.',
  'Sorry, it’s gone.',
];

function Composer({ chat, waiting, onSend }) {
  const key = `chat-${chat.id}`;
  const [text, setText] = useState(() => readDraft(key));
  const field = useRef(null);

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
      {waiting && !text && (
        <div className="composer-replies">
          {replies.map((reply) => (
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

const closedBecause = {
  deleted: 'This account was deleted, so nobody would read a reply.',
  suspended: 'This account is suspended, so messages are off.',
  'you-blocked': 'You’ve blocked this person. Unblock them from the menu to write again.',
  blocked: 'You can’t send messages in this chat.',
};

const Closed = ({ chat }) => <p className="composer chat-closed">{closedBecause[chat.closed]}</p>;
