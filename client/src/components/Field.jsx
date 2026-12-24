import { useId } from 'react';
import { Icon } from './Icon.jsx';
import './Field.css';

// A label, its control, and whatever is wrong with it. `children` gets the props that tie them together.
export function Field({ label, hint, error, children }) {
  const id = useId();
  const notes = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint && (
        <p id={`${id}-hint`} className="field-hint">
          {hint}
        </p>
      )}
      {children({
        id,
        className: 'input',
        'aria-describedby': notes || undefined,
        'aria-invalid': error ? true : undefined,
      })}
      <FieldError id={`${id}-error`} error={error} />
    </div>
  );
}

// The same for a group of controls, such as radio buttons.
export function FieldGroup({ label, hint, error, children }) {
  const id = useId();
  const notes = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <fieldset
      className="field"
      aria-describedby={notes || undefined}
      data-wrong={error ? true : undefined}
    >
      <legend className="field-name">{label}</legend>
      {hint && (
        <p id={`${id}-hint`} className="field-hint">
          {hint}
        </p>
      )}
      {children}
      <FieldError id={`${id}-error`} error={error} />
    </fieldset>
  );
}

export function FieldError({ id, error }) {
  if (!error) return null;
  return (
    <p id={id} className="field-error">
      <Icon name="alert" size={18} />
      {error}
    </p>
  );
}
