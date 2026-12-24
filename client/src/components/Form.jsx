import { useRef, useState } from 'react';
import { useFocusOnError } from '../lib/focus.js';
import { Field } from './Field.jsx';
import { Trouble } from './Trouble.jsx';
import './Choices.css';
import './Form.css';

export function Form({ form, button, children }) {
  const element = useRef(null);
  useFocusOnError(element, form.fields);
  return (
    <form ref={element} className="form" onSubmit={form.submit} noValidate>
      {children}
      {form.error && <Trouble error={form.error} />}
      {button && (
        <div>
          <button className="button form-send" disabled={form.busy}>
            {button}
          </button>
        </div>
      )}
    </form>
  );
}

export function TextField({ form, name, label, hint, ...rest }) {
  return (
    <Field label={label} hint={hint} error={form.fields[name]}>
      {(props) => (
        <input
          {...props}
          {...rest}
          name={name}
          value={form.values[name]}
          onChange={(event) => form.change({ [name]: event.target.value })}
        />
      )}
    </Field>
  );
}

export const Tick = ({ form, name, children }) => (
  <label className="choice form-tick">
    <input
      type="checkbox"
      name={name}
      checked={form.values[name]}
      onChange={(event) => form.change({ [name]: event.target.checked })}
    />
    {children}
  </label>
);

export const EmailField = (props) => (
  <TextField
    type="email"
    autoComplete="email"
    autoCapitalize="none"
    spellCheck={false}
    {...props}
  />
);

// The digits from an email. Phones offer them by themselves.
export const CodeField = ({ form }) => (
  <TextField
    form={form}
    name="code"
    label="Code"
    className="input code-input"
    inputMode="numeric"
    autoComplete="one-time-code"
    maxLength={6}
  />
);

export function PasswordField({ form, name = 'password', label = 'Password', hint, isNew }) {
  const [shown, setShown] = useState(false);
  return (
    <Field label={label} hint={hint} error={form.fields[name]}>
      {(props) => (
        <div className="password">
          <input
            {...props}
            name={name}
            type={shown ? 'text' : 'password'}
            autoComplete={isNew ? 'new-password' : 'current-password'}
            value={form.values[name]}
            onChange={(event) => form.change({ [name]: event.target.value })}
          />
          <button type="button" className="plain" onClick={() => setShown(!shown)}>
            {shown ? 'Hide' : 'Show'}
            <span className="unseen"> password</span>
          </button>
        </div>
      )}
    </Field>
  );
}
