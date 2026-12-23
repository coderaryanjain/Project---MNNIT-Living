import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { price } from '../../../shared/format.js';
import { post } from '../lib/api.js';
import { Field } from './Field.jsx';
import { Trouble } from './Trouble.jsx';
import './OfferForm.css';

// `path` is the chat, or the listing when there's no chat yet.
export function OfferForm({ path, asking, mine = false, done, cancel }) {
  const [amount, setAmount] = useState('');
  const attempt = useRef({});
  const send = useMutation({
    mutationFn: (offer) => post(`${path}/offers`, offer),
    onSuccess: done,
  });
  const wrong = send.error?.fields.amount;

  const submit = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (send.isPending) return;
    const rupees = Number(amount.replace(/[₹,\s]/g, ''));
    // Sending the same amount again after a dropped connection must not count twice.
    if (attempt.current.amount !== rupees || !send.isError) {
      attempt.current = { amount: rupees, clientId: crypto.randomUUID() };
    }
    send.mutate(attempt.current);
  };

  return (
    <form className="offer-form" onSubmit={submit} noValidate>
      <Field
        label="Your offer"
        hint={`${mine ? 'You’re' : 'They’re'} asking ${price(asking)}.`}
        error={wrong}
      >
        {(props) => (
          <div className="offer-row">
            <span className="offer-rupee" aria-hidden="true">
              ₹
            </span>
            <input
              {...props}
              // The person just asked for this box.
              autoFocus
              inputMode="numeric"
              maxLength={9}
              autoComplete="off"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
            <button className="button" disabled={send.isPending}>
              Send offer
            </button>
            <button type="button" className="plain" onClick={cancel}>
              Cancel
            </button>
          </div>
        )}
      </Field>
      {send.isError && !wrong && <Trouble error={send.error} />}
    </form>
  );
}
