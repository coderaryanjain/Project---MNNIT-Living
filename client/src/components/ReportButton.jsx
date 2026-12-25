import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { LIMITS } from '../../../shared/limits.js';
import { REASONS } from '../../../shared/reasons.js';
import { post } from '../lib/api.js';
import { useGate } from '../lib/gate.js';
import { say } from '../lib/toast.js';
import { Choices } from './Choices.jsx';
import { Dialog } from './Dialog.jsx';
import { Field, FieldError } from './Field.jsx';
import { Icon } from './Icon.jsx';
import { Trouble } from './Trouble.jsx';
import './ReportButton.css';

export function ReportButton({ path, what, className = 'plain' }) {
  const [open, setOpen] = useState(false);
  const gate = useGate();
  return (
    <>
      <button type="button" className={className} onClick={() => gate(() => setOpen(true))}>
        <Icon name="flag" size={20} />
        Report
      </button>
      <ReportDialog path={path} what={what} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function ReportDialog({ path, what, open, onClose }) {
  return (
    <Dialog open={open} onClose={onClose} title={`Report ${what}`}>
      <ReportForm
        path={path}
        done={() => {
          onClose();
          say('Thanks. We’ll look at it.');
        }}
      />
    </Dialog>
  );
}

function ReportForm({ path, done }) {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const send = useMutation({ mutationFn: (body) => post(`${path}/report`, body), onSuccess: done });
  const fields = send.error?.fields ?? {};
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send.mutate({ reason, details });
      }}
    >
      <fieldset aria-describedby={fields.reason && 'report-reason'}>
        <legend className="field-name">What’s wrong?</legend>
        <Choices name="reason" options={REASONS} value={reason} onChange={setReason} />
        <FieldError id="report-reason" error={fields.reason} />
      </fieldset>
      <Field label="Anything else? (optional)" error={fields.details}>
        {(props) => (
          <textarea
            {...props}
            rows={3}
            maxLength={LIMITS.details}
            value={details}
            onChange={(event) => setDetails(event.target.value)}
          />
        )}
      </Field>
      {send.isError && !Object.keys(fields).length && <Trouble error={send.error} />}
      <div className="dialog-end">
        <button className="button" disabled={send.isPending}>
          Send report
        </button>
      </div>
    </form>
  );
}
