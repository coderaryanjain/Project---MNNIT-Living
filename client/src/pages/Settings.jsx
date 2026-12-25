import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { dayInIndia } from '../../../shared/format.js';
import { isCollegeEmail, LIMITS } from '../../../shared/limits.js';
import { Dialog } from '../components/Dialog.jsx';
import { Field, FieldGroup } from '../components/Field.jsx';
import { CodeField, EmailField, Form, PasswordField, TextField } from '../components/Form.jsx';
import { Icon } from '../components/Icon.jsx';
import { Badge, Name } from '../components/Person.jsx';
import { Resend } from '../components/Resend.jsx';
import { SpotPicker } from '../components/SpotPicker.jsx';
import { leave, signOut, updateUser } from '../lib/account.js';
import { api, del, patch, post } from '../lib/api.js';
import { cache, refreshLists } from '../lib/cache.js';
import { useForm } from '../lib/form.js';
import { useMe } from '../lib/queries.js';
import { useTitle } from '../lib/title.js';
import { say } from '../lib/toast.js';
import './Settings.css';

export default function Settings() {
  useTitle('Settings');
  const { user } = useMe();
  return (
    <div className="settings">
      <h1 className="title">Settings</h1>
      <Part name="About you">
        <Details user={user} />
      </Part>
      <Part name="Leaving campus">
        <LeavingDate user={user} />
      </Part>
      <Part name="Verified student">
        <College user={user} />
      </Part>
      <Part name="Emails">
        <Alerts user={user} />
      </Part>
      <Part name="Sign-in email">
        <ChangeEmail user={user} />
      </Part>
      <Part name="Password">
        {user.hasPassword ? <ChangePassword /> : <SetPassword user={user} />}
      </Part>
      <Blocked />
      <Part name="Your account">
        <Leave user={user} />
      </Part>
    </div>
  );
}

const othersOut = 'Your other devices have been signed out.';

const Part = ({ name, children }) => (
  <section className="part" aria-label={name}>
    <h2 className="subtitle">{name}</h2>
    <div>{children}</div>
  </section>
);

const thisYear = new Date().getFullYear();
const years = Array.from({ length: 17 }, (_, i) => thisYear + 6 - i);

function Details({ user }) {
  const { name, course, year, spot } = user;
  const form = useForm(
    { name, course, year, spot },
    {
      send: (values) => patch('/me', values),
      done: (answer) => {
        updateUser(answer.user);
        refreshLists();
        say('Saved.');
      },
    },
  );
  return (
    <Form form={form} button="Save">
      <TextField form={form} name="name" label="Name" autoComplete="name" maxLength={LIMITS.name} />
      <TextField
        form={form}
        name="course"
        label="Course (optional)"
        autoComplete="off"
        maxLength={LIMITS.course}
      />
      <Field label="Passing out in (optional)" error={form.fields.year}>
        {(props) => (
          <div className="select">
            <select
              {...props}
              value={form.values.year ?? ''}
              onChange={(event) => form.change({ year: Number(event.target.value) || null })}
            >
              <option value="">Not saying</option>
              {years.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
            <Icon name="down" size={20} />
          </div>
        )}
      </Field>
      <FieldGroup
        label="Usual pickup spot (optional)"
        hint="Filled in for you when you sell something. Nobody else sees it here."
        error={form.fields.spot}
      >
        <SpotPicker value={form.values.spot} onChange={(value) => form.change({ spot: value })} />
        {form.values.spot && (
          <button type="button" className="plain" onClick={() => form.change({ spot: '' })}>
            Clear it
          </button>
        )}
      </FieldGroup>
    </Form>
  );
}

function LeavingDate({ user }) {
  const today = new Date();
  const form = useForm(
    { leavingOn: user.leavingOn ?? '' },
    {
      send: ({ leavingOn }) => patch('/me', { leavingOn: leavingOn || null }),
      done: (answer) => {
        updateUser(answer.user);
        refreshLists();
        cache.invalidateQueries({ queryKey: ['listing'] });
        const { leavingOn } = answer.user;
        say(leavingOn ? 'Saved. Your page and your listings say so now.' : 'Saved.');
      },
    },
  );
  const { leavingOn } = form.values;
  return (
    <Form form={form} button="Save">
      <TextField
        form={form}
        type="date"
        name="leavingOn"
        label="The day you leave"
        hint="Until then your page opens with it, and your listings say they must go by then. It switches itself off afterwards."
        min={dayInIndia(today)}
        max={dayInIndia(new Date(today.getFullYear() + 2, today.getMonth(), today.getDate() - 1))}
      />
      {leavingOn && (
        <div>
          <button type="button" className="plain" onClick={() => form.change({ leavingOn: '' })}>
            Clear it
          </button>
        </div>
      )}
    </Form>
  );
}

function useSendCode(path, start, back = '') {
  const navigate = useNavigate();
  return useForm(start, {
    send: (values) => post(path, values),
    done: (answer) => cache.setQueryData(['pending'], answer),
    go: () => navigate(`/code${back}`),
  });
}

function College({ user }) {
  const form = useSendCode('/me/college-email', { email: '' });
  if (user.verified) return <Confirmed user={user} />;
  return (
    <Form form={form} button="Send a code">
      <EmailField
        form={form}
        name="email"
        label="College email"
        hint="Confirm your @mnnit.ac.in address and your name gets the badge. Nobody sees the address."
      />
    </Form>
  );
}

function Confirmed({ user }) {
  const { collegeEmail, collegeOpens } = user;
  const { google } = useMe();
  const [asking, setAsking] = useState('');
  const close = () => setAsking('');
  const changed = (words) => (answer) => {
    updateUser(answer.user);
    close();
    say(words);
  };
  const turnedOn = changed('Google opens your account with it from now on.');
  const turnOff = useMutation({
    mutationFn: () => del('/me/google'),
    onSuccess: changed(`Google doesn’t open it with that any more. ${othersOut}`),
    onError: (error) => say(error.message),
  });
  const takeOff = useForm(
    {},
    {
      send: () => del('/me/college-email'),
      done: (answer) => {
        changed(collegeOpens ? `It’s off. ${othersOut}` : 'It’s off.')(answer);
        refreshLists();
        cache.invalidateQueries({ queryKey: ['listing'] });
      },
    },
  );
  return (
    <>
      <Badge />
      <p className="muted">Confirmed with {collegeEmail}. Only you can see the address.</p>
      {/* If they sign in with it there's nothing to choose. */}
      {collegeEmail !== user.email && (
        <>
          {google && (
            <p className="settings-google">
              {collegeOpens
                ? 'Google opens your account with it too.'
                : 'Google doesn’t open your account with it, unless you turn that on.'}
            </p>
          )}
          <div className="settings-leave">
            {google && (
              <button
                type="button"
                className="plain"
                disabled={turnOff.isPending}
                onClick={() => (collegeOpens ? turnOff.mutate() : setAsking('google'))}
              >
                {collegeOpens ? 'Turn it off' : 'Turn it on'}
              </button>
            )}
            <button type="button" className="plain" onClick={() => setAsking('off')}>
              Take the address off
            </button>
          </div>
        </>
      )}
      <Dialog open={asking === 'google'} onClose={close} title="Let Google open your account?">
        <p className="settings-lead">
          Whoever is signed in to Google as <strong>{collegeEmail}</strong> gets into your account
          then. Only turn it on if that’s you.
        </p>
        <Prove
          user={user}
          purpose="google"
          button="Turn it on"
          send={(proof) => post('/me/google', { ...proof, email: collegeEmail })}
          done={turnedOn}
        />
      </Dialog>
      <Dialog open={asking === 'off'} onClose={close} title="Take the address off?">
        <Form form={takeOff} button="Take it off">
          <p>Your name loses the badge. To get it back you’d have to confirm an address again.</p>
        </Form>
      </Dialog>
    </>
  );
}

function Alerts({ user }) {
  const [on, setOn] = useState(user.emailAlerts);
  const save = useMutation({
    mutationFn: (emailAlerts) => patch('/me', { emailAlerts }),
    onSuccess: (answer) => {
      updateUser(answer.user);
      say('Saved.');
    },
    onError: (error) => {
      setOn(user.emailAlerts);
      say(error.message);
    },
  });
  return (
    <label className="choice settings-choice">
      <input
        type="checkbox"
        checked={on}
        onChange={(event) => {
          setOn(event.target.checked);
          save.mutate(event.target.checked);
        }}
      />
      Email me when someone writes while I’m away, or puts up something I need
    </label>
  );
}

function ChangeEmail({ user }) {
  const form = useSendCode('/me/email', { email: '', password: '' });
  if (!user.hasPassword) {
    return (
      <p>
        You sign in with <strong>{user.email}</strong> through Google.{' '}
        {isCollegeEmail(user.email)
          ? 'College addresses stop working after you graduate. So before then, set a password below and change to another one here.'
          : 'Set a password below first if you want to change it.'}
      </p>
    );
  }
  return (
    <>
      <p className="settings-lead">
        You sign in with <strong>{user.email}</strong>. College addresses stop working after you
        graduate, so change it before then.
      </p>
      <Form form={form} button="Send a code">
        <EmailField form={form} name="email" label="New email" />
        <PasswordField form={form} label="Your password" />
      </Form>
    </>
  );
}

function ChangePassword() {
  const form = useForm(
    { current: '', password: '' },
    {
      send: (values) => post('/me/password', values),
      done: () => {
        form.reset();
        say(`Password changed. ${othersOut}`);
      },
    },
  );
  return (
    <Form form={form} button="Change password">
      <PasswordField form={form} name="current" label="Current password" />
      <PasswordField
        form={form}
        isNew
        label="New password"
        hint={`At least ${LIMITS.password} characters.`}
      />
    </Form>
  );
}

function SetPassword({ user }) {
  const form = useSendCode('/auth/forgot', { email: user.email }, '?next=/me/settings');
  return (
    <>
      <p className="settings-lead">
        You don’t have one, because you joined with Google. With a password you can also sign in
        without it.
      </p>
      <Form form={form} button="Set a password" />
    </>
  );
}

function Blocked() {
  const { data } = useQuery({ queryKey: ['blocked'], queryFn: () => api('/me/blocked') });
  const unblock = useMutation({
    mutationFn: (id) => del(`/me/blocked/${id}`),
    onSuccess: () => {
      for (const key of ['blocked', 'chat', 'chats']) cache.invalidateQueries({ queryKey: [key] });
    },
    onError: (error) => say(error.message),
  });
  if (!data?.people.length) return null;
  return (
    <Part name="Blocked people">
      <ul>
        {data.people.map((person) => (
          <li key={person.id} className="settings-blocked">
            <Name of={person} />
            <button type="button" className="plain" onClick={() => unblock.mutate(person.id)}>
              Unblock<span className="unseen"> {person.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </Part>
  );
}

function Leave({ user }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <div className="settings-leave">
        <button type="button" className="button line" onClick={signOut}>
          Sign out
        </button>
        <button type="button" className="plain" onClick={() => setAsking(true)}>
          Delete your account
        </button>
      </div>
      <Dialog open={asking} onClose={() => setAsking(false)} title="Delete your account?">
        <p className="settings-lead">
          Your listings, photos and saved things go for good. People you’ve talked to keep the chat,
          without your name.
        </p>
        <Prove
          user={user}
          purpose="delete"
          button="Delete it all"
          send={(proof) => leave(() => del('/me', proof))}
        />
      </Dialog>
    </>
  );
}

// That it's really them, for the things nobody else should do at a computer they left open: by
// their password, or by a code if they joined with Google and have none. `send` gets it.
const Prove = ({ user, ...rest }) =>
  user.hasPassword ? <ByPassword {...rest} /> : <ByCode email={user.email} {...rest} />;

function ByPassword({ button, send, done }) {
  const form = useForm({ password: '' }, { send, done });
  return (
    <Form form={form} button={button}>
      <PasswordField form={form} label="Your password" />
    </Form>
  );
}

function ByCode({ email, purpose, button, send, done }) {
  const [resendAt, setResendAt] = useState(null);
  const sent = ({ pending }) => setResendAt(Date.now() + pending.resendIn * 1000);
  const ask = useForm({}, { send: () => post('/me/code', { purpose }), done: sent });
  const form = useForm({ code: '' }, { send, done });
  if (resendAt === null) {
    return (
      <Form form={ask} button="Send me a code">
        <p>
          To be sure it’s you, we’ll send a code to <strong>{email}</strong>.
        </p>
      </Form>
    );
  }
  return (
    <>
      <Form form={form} button={button}>
        <p>
          We sent a 6-digit code to <strong>{email}</strong>. It may land in spam.
        </p>
        <CodeField form={form} />
      </Form>
      <p className="settings-resend">
        <Resend at={resendAt} done={sent} />
      </p>
    </>
  );
}
