import { useState } from 'react';
import { Link } from 'react-router';
import { LIMITS } from '../../../shared/limits.js';
import { Field } from '../components/Field.jsx';
import { EmailField, Form } from '../components/Form.jsx';
import { post } from '../lib/api.js';
import { useForm } from '../lib/form.js';
import { useMe } from '../lib/queries.js';
import { useTitle } from '../lib/title.js';
import './Feedback.css';

export default function Feedback() {
  useTitle('Feedback');
  const { user } = useMe();
  const [sent, setSent] = useState(false);
  const form = useForm(
    { message: '', email: '' },
    { send: (values) => post('/feedback', values), done: () => setSent(true) },
  );

  if (sent) {
    return (
      <div className="wrap feedback" role="status">
        <h1 className="title">Sent. Thanks for telling us.</h1>
        <Link to="/" className="button">
          Back to the market
        </Link>
      </div>
    );
  }
  return (
    <div className="wrap feedback">
      <h1 className="title">Feedback</h1>
      <p>Something broken, missing or annoying? Write it here. It goes straight to Aryan.</p>
      <Form form={form} button="Send">
        <Field label="What’s on your mind?" error={form.fields.message}>
          {(props) => (
            <textarea
              {...props}
              rows={7}
              maxLength={LIMITS.feedback}
              value={form.values.message}
              onChange={(event) => form.change({ message: event.target.value })}
            />
          )}
        </Field>
        {!user && (
          <EmailField
            form={form}
            name="email"
            label="Your email (optional)"
            hint="Only if you’d like an answer."
          />
        )}
      </Form>
    </div>
  );
}
