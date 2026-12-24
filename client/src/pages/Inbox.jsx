import { Link, NavLink, useParams } from 'react-router';
import { Chat } from '../components/Chat.jsx';
import { Count } from '../components/Count.jsx';
import { Trouble } from '../components/Trouble.jsx';
import { useChats } from '../lib/chats.js';
import { firstName } from '../lib/names.js';
import { useMe } from '../lib/queries.js';
import { shortTime } from '../lib/time.js';
import { useTitle } from '../lib/title.js';
import './Inbox.css';

export default function Inbox() {
  const { id } = useParams();
  const { user } = useMe();
  const { data, error, refetch } = useChats();
  useTitle('Inbox');

  return (
    <div className={id ? 'wrap inbox inbox-open' : 'wrap inbox'}>
      <section className="inbox-list" aria-label="Your chats">
        <h1 className="subtitle">Inbox</h1>
        {error && !data && <Trouble error={error} retry={refetch} />}
        {data?.items.length === 0 && (
          <div className="inbox-empty">
            <p>
              No chats yet. Message someone about something they’re selling and it shows up here.
            </p>
            <Link to="/" className="button">
              See what’s for sale
            </Link>
          </div>
        )}
        <ul>
          {data?.items.map((chat) => (
            <li key={chat.id}>
              <Row chat={chat} me={user.id} />
            </li>
          ))}
        </ul>
      </section>
      <section className="inbox-chat" aria-label="Open chat">
        {id ? (
          <Chat key={id} id={id} />
        ) : (
          data?.items.length > 0 && <p className="inbox-pick muted">Pick a chat to read it.</p>
        )}
      </section>
    </div>
  );
}

function lastWords({ kind, text, from }, me, other) {
  if (kind === 'note') return `${from === me ? 'You' : firstName(other)} ${text}`;
  return from === me ? `You: ${text}` : text;
}

function Row({ chat, me }) {
  const { id, other, listing, last, unread } = chat;
  return (
    <NavLink to={`/inbox/${id}`} className={unread ? 'row row-new' : 'row'}>
      {listing.photo ? (
        <img className="row-photo" src={listing.photo.small} alt="" loading="lazy" />
      ) : (
        <span className="row-photo" />
      )}
      <span className="row-words">
        <span className="row-top">
          <span className="row-name">{other.name}</span>
          <span className="row-time">{shortTime(last.at)}</span>
        </span>
        <span className="row-title">{listing.title}</span>
        <span className="row-last">
          <span className="row-text">{lastWords(last, me, other)}</span>
          <Count of={unread} what="unread" />
        </span>
      </span>
    </NavLink>
  );
}
