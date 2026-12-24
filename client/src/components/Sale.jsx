import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { LIMITS } from '../../../shared/limits.js';
import { post } from '../lib/api.js';
import { cache } from '../lib/cache.js';
import { firstName } from '../lib/names.js';
import { say } from '../lib/toast.js';
import { Field } from './Field.jsx';
import { Trouble } from './Trouble.jsx';

// Shown above the chat once it's sold to this person, until they've each said how it went.
export function Sale({ chat }) {
  const { role, other, sale } = chat;
  const name = firstName(other);
  const canAsk = !sale.reviewed && !other.gone;
  return (
    <div className="pinned-sale">
      <p>
        <strong>Sold to {role === 'buyer' ? 'you' : name}.</strong>
        {canAsk && ` How did it go with ${name}?`}
      </p>
      {canAsk && <Ask chat={chat} name={name} />}
    </div>
  );
}

function Ask({ chat, name }) {
  const [good, setGood] = useState(null);
  const [text, setText] = useState('');
  const send = useMutation({
    mutationFn: () => post(`/conversations/${chat.id}/review`, { good, text }),
    onSuccess: () => {
      for (const key of ['chat', 'person']) cache.invalidateQueries({ queryKey: [key] });
      say(`Thanks. It’s on ${name}’s page now.`);
    },
  });

  if (good === null) {
    return (
      <div className="sale-answers">
        <button type="button" className="button line" onClick={() => setGood(true)}>
          It went well
        </button>
        <button type="button" className="button line" onClick={() => setGood(false)}>
          It didn’t
        </button>
      </div>
    );
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!send.isPending) send.mutate();
      }}
    >
      <Field
        label={good ? 'Glad to hear it. Anything to add?' : 'Sorry about that. What went wrong?'}
        hint={`Optional. Everyone can read it on ${name}’s page, with your name.`}
        error={send.error?.fields.text}
      >
        {(props) => (
          <input
            {...props}
            autoFocus
            autoComplete="off"
            maxLength={LIMITS.review}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        )}
      </Field>
      {send.isError && <Trouble error={send.error} />}
      <div className="sale-answers">
        <button className="button" disabled={send.isPending}>
          {good ? 'Say it went well' : 'Say it didn’t go well'}
        </button>
        <button type="button" className="plain" onClick={() => setGood(null)}>
          Go back
        </button>
      </div>
    </form>
  );
}
