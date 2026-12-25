import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { LIMITS } from '../../../shared/limits.js';
import { AuthPage, useNext } from '../components/AuthPage.jsx';
import { Form, TextField } from '../components/Form.jsx';
import { Trouble } from '../components/Trouble.jsx';
import { enter } from '../lib/account.js';
import { api, post } from '../lib/api.js';
import { useForm } from '../lib/form.js';
import { useMe } from '../lib/queries.js';
import { say } from '../lib/toast.js';

const question = 'What should people call you?';

// Where Google sends people back to: straight on if they have an account, or to say their name.
export default function Welcome() {
  const { user } = useMe();
  // Decided on arrival. Saying their name signs them in too, and that form finds its own way out.
  const [came, setCame] = useState(user);
  if (came === undefined && user !== undefined) setCame(user);
  if (came === undefined) return <div className="wrap" />;
  return came ? <Known user={came} /> : <Newcomer />;
}

// Whatever they had half done before they left is theirs now, as after signing in any other way.
function Known({ user }) {
  const { next } = useNext();
  const navigate = useNavigate();
  const begun = useRef(false);
  useEffect(() => {
    if (begun.current) return;
    begun.current = true;
    enter(user).then(() => navigate(next, { replace: true }));
  }, [user, next, navigate]);
  return <div className="wrap" />;
}

function Newcomer() {
  const { data, error, refetch, isPending } = useQuery({
    queryKey: ['pending', 'google'],
    queryFn: () => api('/auth/google/new'),
    gcTime: 0,
  });
  const { link } = useNext();
  if (isPending) return <AuthPage title={question} />;
  if (!data) {
    return (
      <AuthPage title={question}>
        <Trouble error={error} retry={refetch} />
      </AuthPage>
    );
  }
  if (data.pending) return <NameForm pending={data.pending} />;
  return (
    <AuthPage title="Start again">
      <p className="auth-lead">That took too long, or it was finished already.</p>
      <p className="auth-links">
        <Link to={link('/signin')}>Sign in</Link>
        <Link to={link('/join')}>Join</Link>
      </p>
    </AuthPage>
  );
}

function NameForm({ pending }) {
  const { next, link } = useNext();
  const navigate = useNavigate();
  const form = useForm(
    { name: pending.name },
    {
      send: (values) => post('/auth/google/new', { ...values, email: pending.email }),
      done: async (answer) => {
        await enter(answer.user);
        say('You’re in.');
      },
      go: () => navigate(next, { replace: true }),
    },
  );
  return (
    <AuthPage title={question}>
      <p className="auth-lead">
        You’re joining as <strong>{pending.email}</strong>.
      </p>
      <Form form={form} button="Join">
        <TextField
          form={form}
          name="name"
          label="Name"
          hint="Everyone can see it, so leave out your registration number."
          autoComplete="name"
          maxLength={LIMITS.name}
        />
      </Form>
      <p className="auth-links">
        <Link to={link('/signin')}>Use another account</Link>
        <Link to="/privacy">What we keep about you</Link>
      </p>
    </AuthPage>
  );
}
