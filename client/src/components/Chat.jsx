import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { del, put } from '../lib/api.js';
import { cache } from '../lib/cache.js';
import { loadEarlier, markRead, useChat } from '../lib/chats.js';
import { connectNow, useConnected, useTyping } from '../lib/live.js';
import { firstName } from '../lib/names.js';
import { useMe } from '../lib/queries.js';
import { say } from '../lib/toast.js';
import { ChatLines } from './ChatLines.jsx';
import { Composer } from './Composer.jsx';
import { Icon } from './Icon.jsx';
import { Menu } from './Menu.jsx';
import { Verified } from './Person.jsx';
import { Pinned } from './Pinned.jsx';
import { ReportButton } from './ReportButton.jsx';
import { Trouble } from './Trouble.jsx';
import './Chat.css';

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
      <Pinned chat={conversation} />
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
          <ChatLines chat={conversation} messages={messages} me={user.id} />
        </div>
      </div>
      {conversation.closed ? (
        <Closed chat={conversation} />
      ) : (
        <Composer
          chat={conversation}
          waiting={conversation.role === 'seller' && messages.at(-1)?.from !== user.id}
          photosToo={conversation.canSendPhotos || messages.some(({ from }) => from !== user.id)}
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
      for (const key of ['chat', 'chats', 'blocked']) cache.invalidateQueries({ queryKey: [key] });
    },
    onError: (error) => say(error.message),
  });
  return (
    <header className="chat-top">
      <Link to="/inbox" className="square chat-back" aria-label="Back to your inbox">
        <Icon name="left" />
      </Link>
      <div className="chat-who">
        <h2>
          {other.gone ? other.name : <Link to={`/people/${other.id}`}>{other.name}</Link>}
          {other.verified && <Verified />}
        </h2>
        <p className="muted small">
          <span aria-live="polite">{typing && 'Typing…'}</span>
          {!typing && <span aria-hidden="true">{other.verified ? 'Verified student' : ' '}</span>}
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
          <ReportButton
            path={`/people/${other.id}`}
            what={firstName(other)}
            className="menu-item"
          />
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

const closedBecause = {
  deleted: 'This account was deleted, so nobody would read a reply.',
  suspended: 'This account is suspended, so messages are off.',
  'you-blocked': 'You’ve blocked this person. Unblock them from the menu to write again.',
  blocked: 'You can’t send messages in this chat.',
};

const Closed = ({ chat }) => <p className="composer chat-closed">{closedBecause[chat.closed]}</p>;
