import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { LIMITS } from '../../../shared/limits.js';
import { EmailField, Form, PasswordField, TextField } from '../components/Form.jsx';
import { TagWall } from '../components/TagWall.jsx';
import { Trouble } from '../components/Trouble.jsx';
import { enter } from '../lib/account.js';
import { api, post } from '../lib/api.js';
import { cache } from '../lib/cache.js';
import { useForm } from '../lib/form.js';
import { safeNext } from '../lib/gate.js';
import { useMe } from '../lib/queries.js';
import { useTitle } from '../lib/title.js';
import { say } from '../lib/toast.js';
import './Auth.css';

// Carries "where you were going" from one of these pages to the next.
function useNext() {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const link = (path) => (next === '/' ? path : `${path}?next=${encodeURIComponent(next)}`);
  return { next, link };
}

function Page({ title, children }) {
  useTitle(title);
  return (
    <div className="auth">
      <div className="auth-form">
        <h1 className="title">{title}</h1>
        {children}
      </div>
      <TagWall />
    </div>
  );
}

export function SignIn() {
  const { user } = useMe();
  const { next, link } = useNext();
  const navigate = useNavigate();
  const form = useForm(
    { email: '', password: '' },
    {
      send: (values) => post('/auth/signin', values),
      done: (answer) => enter(answer.user),
      go: () => navigate(next, { replace: true }),
    },
  );
  if (user && !form.busy) return <Navigate to={next} replace />;
  return (
    <Page title="Sign in">
      <Form form={form} button="Sign in">
        <EmailField form={form} name="email" label="Email" />
        <PasswordField form={form} />
      </Form>
      <p className="auth-links">
        <Link to={link('/forgot')}>Forgotten your password?</Link>
        <Link to={link('/join')}>New here? Join</Link>
      </p>
    </Page>
  );
}

export function Join() {
  const { user } = useMe();
  const { next, link } = useNext();
  const form = useCodeRequest('/auth/signup', { name: '', email: '', password: '' });
  if (user) return <Navigate to={next} replace />;
  return (
    <Page title="Join">
      <Form form={form} button="Join">
        <TextField
          form={form}
          name="name"
          label="Name"
          autoComplete="name"
          maxLength={LIMITS.name}
        />
        <EmailField
          form={form}
          name="email"
          label="Email"
          hint="Any address works. An @mnnit.ac.in one gets you the Verified student badge."
        />
        <PasswordField
          form={form}
          isNew
          label="Choose a password"
          hint={`At least ${LIMITS.password} characters.`}
        />
      </Form>
      <p className="auth-links">
        <Link to={link('/signin')}>Already joined? Sign in</Link>
      </p>
    </Page>
  );
}

export function Forgot() {
  const { link } = useNext();
  const form = useCodeRequest('/auth/forgot', { email: '' });
  return (
    <Page title="Forgotten your password?">
      <p className="auth-lead">Type the email you sign in with and we’ll send you a code.</p>
      <Form form={form} button="Send the code">
        <EmailField form={form} name="email" label="Email" />
      </Form>
      <p className="auth-links">
        <Link to={link('/signin')}>Back to sign in</Link>
      </p>
    </Page>
  );
}

function useCodeRequest(path, start) {
  const { link } = useNext();
  const navigate = useNavigate();
  return useForm(start, {
    send: (values) => post(path, values),
    done: (answer) => cache.setQueryData(['pending'], answer),
    go: () => navigate(link('/code')),
  });
}

const purposes = {
  signup: { title: 'Check your email', again: '/join', to: '', said: () => 'You’re in.' },
  reset: {
    title: 'Set a new password',
    again: '/forgot',
    to: '',
    said: () => 'Password changed. Your other devices have been signed out.',
  },
  college: {
    title: 'Check your college email',
    again: '/me/settings',
    to: '/me/settings',
    said: () => 'You’re a verified student now.',
  },
  email: {
    title: 'Check your new address',
    again: '/me/settings',
    to: '/me/settings',
    said: (user) => `From now on, sign in with ${user.email}.`,
  },
};

export function EnterCode() {
  const { data, error, refetch, dataUpdatedAt, isPending } = useQuery({
    queryKey: ['pending'],
    queryFn: () => api('/auth/pending'),
    staleTime: 10_000,
    gcTime: 0,
  });
  const { link } = useNext();
  if (isPending) return <Page title="Check your email" />;
  if (!data) {
    return (
      <Page title="Check your email">
        <Trouble error={error} retry={refetch} />
      </Page>
    );
  }
  if (!data.pending) {
    return (
      <Page title="No code to enter">
        <p className="auth-lead">Codes last a short while, and only in the browser that asked.</p>
        <p className="auth-links">
          <Link to={link('/join')}>Join</Link>
          <Link to={link('/signin')}>Sign in</Link>
          <Link to={link('/forgot')}>Reset your password</Link>
        </p>
      </Page>
    );
  }
  const { pending } = data;
  return <CodeForm pending={pending} resendAt={dataUpdatedAt + pending.resendIn * 1000} />;
}

function CodeForm({ pending, resendAt }) {
  const { purpose, email } = pending;
  const { title, again, to, said } = purposes[purpose];
  const { next, link } = useNext();
  const navigate = useNavigate();
  const isReset = purpose === 'reset';
  const form = useForm(
    { code: '', password: '' },
    {
      send: ({ code, password }) => post('/auth/confirm', { code, ...(isReset && { password }) }),
      done: async (answer) => {
        await enter(answer.user);
        say(said(answer.user));
      },
      go: () => navigate(to || next, { replace: true }),
    },
  );
  return (
    <Page title={title}>
      <p className="auth-lead">
        {isReset ? 'If there’s an account for ' : 'We sent a 6-digit code to '}
        <strong>{email}</strong>
        {isReset ? ', a 6-digit code is on its way to it.' : '.'} It can take a minute, and it may
        land in spam.
      </p>
      <Form form={form} button={isReset ? 'Change password' : 'Confirm'}>
        <TextField
          form={form}
          name="code"
          label="Code"
          className="input code-input"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
        />
        {isReset && (
          <PasswordField
            form={form}
            isNew
            label="New password"
            hint={`At least ${LIMITS.password} characters.`}
          />
        )}
      </Form>
      <div className="auth-links">
        <Resend at={resendAt} />
        <Link to={purpose === 'signup' || isReset ? link(again) : again}>
          That’s the wrong address
        </Link>
      </div>
    </Page>
  );
}

function Resend({ at }) {
  const left = useSecondsUntil(at);
  const again = useMutation({
    mutationFn: () => post('/auth/resend'),
    onSuccess: (answer) => {
      cache.setQueryData(['pending'], answer);
      say('Sent another one.');
    },
    onError: (error) => say(error.message),
  });
  return (
    <button
      type="button"
      className="plain"
      disabled={left > 0 || again.isPending}
      onClick={() => again.mutate()}
    >
      {left > 0 ? `Send another in ${left}s` : 'Send another code'}
    </button>
  );
}

function useSecondsUntil(time) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return Math.max(0, Math.ceil((time - now) / 1000));
}
