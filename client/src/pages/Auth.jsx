import { useQuery } from '@tanstack/react-query';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { LIMITS } from '../../../shared/limits.js';
import { AuthPage, useNext } from '../components/AuthPage.jsx';
import {
  CodeField,
  EmailField,
  Form,
  PasswordField,
  TextField,
  Tick,
} from '../components/Form.jsx';
import { GoogleButton } from '../components/GoogleButton.jsx';
import { Resend } from '../components/Resend.jsx';
import { Trouble } from '../components/Trouble.jsx';
import { enter } from '../lib/account.js';
import { api, post } from '../lib/api.js';
import { cache } from '../lib/cache.js';
import { useForm } from '../lib/form.js';
import { useMe } from '../lib/queries.js';
import { say } from '../lib/toast.js';

// What happened at Google, when it didn't end in signing in.
const fromGoogle = new Map([
  ['cancelled', 'You stopped before Google was done, so nothing has changed.'],
  ['failed', 'That didn’t work out with Google. Try again, or use your email.'],
  [
    'unverified',
    'Google hasn’t checked that this address is yours, so it can’t be used that way. Join with your email instead.',
  ],
  ['suspended', 'This account is suspended. Use the feedback page to ask about it.'],
  ['students', 'Only @mnnit.ac.in addresses can join. Pick your college account at Google.'],
  ['busy', 'That’s a lot of sign-ins from one network. Wait five minutes, or use your email.'],
]);

const opensNow = 'From now on Google opens your account too.';
const opensNot =
  'You’re signed in, but Google can’t open this account yet. That address isn’t on it, or it took too long.';

export function SignIn() {
  const { user } = useMe();
  const { next, link } = useNext();
  const navigate = useNavigate();
  const form = useForm(
    { email: '', password: '', google: false },
    {
      send: (values) => post('/auth/signin', values),
      done: async ({ user: person, linked }) => {
        await enter(person);
        if (linked !== undefined) say(linked ? opensNow : opensNot);
      },
      go: () => navigate(next, { replace: true }),
    },
  );
  const [params] = useSearchParams();
  const why = params.get('google');
  const news = fromGoogle.get(why);
  // They picked their college account, and it's on an account that has it only for the badge.
  const onlyBadge = why === 'badge';
  const { data } = useQuery({
    queryKey: ['pending', 'google'],
    queryFn: () => api('/auth/google/new'),
    enabled: onlyBadge,
    gcTime: 0,
  });
  const college = onlyBadge && data?.badge?.email;
  if (user && !form.busy) return <Navigate to={next} replace />;
  return (
    <AuthPage title="Sign in">
      {news && <p className="auth-lead">{news}</p>}
      {onlyBadge && (
        <p className="auth-lead">
          {college ? <strong>{college}</strong> : 'That address'} is on an account here, but only
          for its badge. Sign in to that account the way you usually do. If it isn’t yours,{' '}
          <Link to="/feedback">tell us</Link>.
        </p>
      )}
      <GoogleButton />
      <Form form={form} button="Sign in">
        <EmailField form={form} name="email" label="Email" />
        <PasswordField form={form} />
        {college && (
          <Tick form={form} name="google">
            Let Google open it from now on
          </Tick>
        )}
      </Form>
      <p className="auth-links">
        <Link to={link('/forgot')}>Forgotten your password?</Link>
        <Link to={link('/join')}>New here? Join</Link>
      </p>
    </AuthPage>
  );
}

export function Join() {
  const { user } = useMe();
  const { next, link } = useNext();
  const form = useCodeRequest('/auth/signup', { name: '', email: '', password: '' });
  if (user) return <Navigate to={next} replace />;
  return (
    <AuthPage title="Join">
      <GoogleButton />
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
        <Link to="/privacy">What we keep about you</Link>
      </p>
    </AuthPage>
  );
}

export function Forgot() {
  const { link } = useNext();
  const form = useCodeRequest('/auth/forgot', { email: '' });
  return (
    <AuthPage title="Forgotten your password?">
      <p className="auth-lead">Type the email you sign in with and we’ll send you a code.</p>
      <Form form={form} button="Send the code">
        <EmailField form={form} name="email" label="Email" />
      </Form>
      <p className="auth-links">
        <Link to={link('/signin')}>Back to sign in</Link>
      </p>
    </AuthPage>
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
    said: () => 'Your new password is set. Your other devices have been signed out.',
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
  if (isPending) return <AuthPage title="Check your email" />;
  if (!data) {
    return (
      <AuthPage title="Check your email">
        <Trouble error={error} retry={refetch} />
      </AuthPage>
    );
  }
  if (!data.pending) {
    return (
      <AuthPage title="No code to enter">
        <p className="auth-lead">Codes last a short while, and only in the browser that asked.</p>
        <p className="auth-links">
          <Link to={link('/join')}>Join</Link>
          <Link to={link('/signin')}>Sign in</Link>
          <Link to={link('/forgot')}>Reset your password</Link>
        </p>
      </AuthPage>
    );
  }
  const { pending } = data;
  if (!purposes[pending.purpose]) return <Navigate to="/me/settings" replace />;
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
    <AuthPage title={title}>
      <p className="auth-lead">
        {isReset ? 'If there’s an account for ' : 'We sent a 6-digit code to '}
        <strong>{email}</strong>
        {isReset ? ', a 6-digit code is on its way to it.' : '.'} It can take a minute, and it may
        land in spam.
      </p>
      <Form form={form} button={isReset ? 'Change password' : 'Confirm'}>
        <CodeField form={form} />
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
        <Resend at={resendAt} done={(answer) => cache.setQueryData(['pending'], answer)} />
        <Link to={purpose === 'signup' || isReset ? link(again) : again}>
          That’s the wrong address
        </Link>
      </div>
    </AuthPage>
  );
}
