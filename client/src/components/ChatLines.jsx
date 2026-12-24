import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { price } from '../../../shared/format.js';
import { post } from '../lib/api.js';
import { cache } from '../lib/cache.js';
import { dropArrived, ownPhoto, sendAgain, throwAway, useOutbox } from '../lib/chats.js';
import { firstName } from '../lib/names.js';
import { clockTime, dayName } from '../lib/time.js';
import { say } from '../lib/toast.js';
import { useViewer } from '../lib/viewer.js';
import { ChatPhoto } from './ChatPhoto.jsx';
import { PriceTag } from './PriceTag.jsx';
import { ReportDialog } from './ReportButton.jsx';
import { Viewer } from './Viewer.jsx';

const MINUTE = 60_000;

// Messages close together from one person share a single time under the last of them.
const sameRun = (one, next) =>
  next?.from === one.from &&
  next.kind !== 'note' &&
  new Date(next.at) - new Date(one.at) < 5 * MINUTE;

export function ChatLines({ chat, messages, me }) {
  const outbox = useOutbox(chat.id);
  const viewer = useViewer();
  const [reporting, setReporting] = useState('');
  useEffect(() => dropArrived(messages), [messages]);
  const arrived = new Set(messages.map((message) => message.clientId));
  const waiting = outbox
    .filter((item) => !arrived.has(item.clientId))
    .map((item) => ({
      ...item,
      kind: item.photo ? 'photo' : 'text',
      id: item.clientId,
      from: me,
      waiting: true,
    }));
  const all = [...messages, ...waiting];
  const lastMine = messages.findLast(({ from, kind }) => from === me && kind !== 'note');
  const newestOffer = messages.findLast(({ kind }) => kind === 'offer');
  const first = firstName(chat.other);
  const altFor = ({ from }) => (from === me ? 'Your photo' : `Photo from ${first}`);
  const photos = all
    .filter(({ photo }) => photo)
    .map((message) => {
      const { photo, clientId } = message;
      const own = ownPhoto(clientId);
      return {
        ...photo,
        id: clientId,
        alt: altFor(message),
        ...(own && { large: own, medium: own }),
      };
    })
    .filter(({ large }) => large);

  return (
    <>
      <div role="log" aria-label={`Messages with ${chat.other.name}`}>
        <ol>
          {all.map((message, i) => {
            const [before, after] = [all[i - 1], all[i + 1]];
            const day = dayName(message.at);
            const mine = message.from === me;
            return (
              <li key={message.clientId}>
                {(!before || dayName(before.at) !== day) && <p className="chat-day">{day}</p>}
                {message.kind === 'note' ? (
                  <p className="chat-note">
                    {mine ? 'You' : first} {message.text}
                  </p>
                ) : (
                  <Line
                    chat={chat}
                    message={message}
                    mine={mine}
                    ends={!sameRun(message, after)}
                    seen={message === lastMine && chat.seenAt >= message.at}
                    newest={message === newestOffer}
                    alt={altFor(message)}
                    onOpen={() => viewer.open(message.clientId)}
                    onReport={() => setReporting(message.id)}
                  />
                )}
              </li>
            );
          })}
        </ol>
      </div>
      {/* Beside the log, because whatever turns up in it is read out as a new message. */}
      <Viewer
        photos={photos}
        open={viewer.id}
        onClose={viewer.close}
        title={`Photos with ${first}`}
      />
      <ReportDialog
        path={`/conversations/${chat.id}/photos/${reporting}`}
        what="this photo"
        open={Boolean(reporting)}
        onClose={() => setReporting('')}
      />
    </>
  );
}

function Line({ chat, message, mine, ends, seen, newest, alt, onOpen, onReport }) {
  const { kind, text, photo } = message;
  const first = firstName(chat.other);
  const reportable = Boolean(photo) && !mine && !chat.other.gone;
  // The buttons go once one is pressed, and the cursor would go with them.
  const settle = (how) => (event) => {
    event.currentTarget.closest('.chat-scroll').focus({ preventScroll: true });
    how(message);
  };
  return (
    <div className={mine ? 'message message-mine' : 'message'}>
      {kind === 'offer' && <Offer chat={chat} message={message} mine={mine} newest={newest} />}
      {kind === 'photo' && <ChatPhoto message={message} alt={alt} onOpen={onOpen} />}
      {kind !== 'offer' && text && (
        <>
          <span className="unseen">{mine ? 'You' : first}: </span>
          <p className="message-text">{text}</p>
        </>
      )}
      {message.problem ? (
        <p className="message-note message-failed">
          {message.problem}
          <button type="button" className="plain" onClick={settle(sendAgain)}>
            Send again
          </button>
          <button type="button" className="plain" onClick={settle(throwAway)}>
            Throw it away
          </button>
        </p>
      ) : (
        (ends || seen || reportable) && (
          <div className={reportable ? 'message-note message-photo-note' : 'message-note'}>
            {message.waiting ? 'Sending…' : clockTime(message.at)}
            {seen && ', seen'}
            {reportable && (
              <button type="button" className="plain report-quiet" onClick={onReport}>
                Report
              </button>
            )}
          </div>
        )
      )}
    </div>
  );
}

const onHold = { reserved: 'On hold while it’s reserved', sold: 'It’s been sold' };

function Offer({ chat, message, mine, newest }) {
  const { amount } = message.offer;
  // A newer offer may have just arrived, before the server's word on this one has.
  const status = message.offer.status === 'open' && !newest ? 'replaced' : message.offer.status;
  const answer = useMutation({
    mutationFn: (what) => post(`/conversations/${chat.id}/offers/${message.id}/${what}`),
    onError: (error) => say(error.message),
    onSettled: () => {
      for (const key of ['chat', 'chats', 'listing']) cache.invalidateQueries({ queryKey: [key] });
    },
  });

  const open = status === 'open' && chat.canOffer;
  // Accepting and declining leave a line of their own in the chat.
  const words = {
    open: open ? mine && `Waiting for ${firstName(chat.other)}` : onHold[chat.listing.status],
    replaced: 'Replaced by a newer offer',
  }[status];
  return (
    <div className="offer">
      <p>
        <span className="unseen">{mine ? 'You offered ' : 'Offer: '}</span>
        <PriceTag amount={amount} seed={message.id} over={/declined|replaced/.test(status)} />
      </p>
      {words && <p className="offer-words">{words}</p>}
      {open && !mine && (
        <div className="offer-answers">
          <button
            type="button"
            className="button"
            disabled={answer.isPending}
            onClick={() => answer.mutate('accept')}
          >
            Accept {price(amount)}
          </button>
          <button
            type="button"
            className="button line"
            disabled={answer.isPending}
            onClick={() => answer.mutate('decline')}
          >
            Decline
          </button>
        </div>
      )}
    </div>
  );
}
