import { useNavigate, useParams, useSearchParams } from 'react-router';
import { CATEGORIES } from '../../../shared/categories.js';
import { LIMITS } from '../../../shared/limits.js';
import { knownSpot } from '../../../shared/spots.js';
import { Blocks } from '../components/Choices.jsx';
import { Field, FieldGroup } from '../components/Field.jsx';
import { Form, TextField } from '../components/Form.jsx';
import { NotHere } from '../components/NotHere.jsx';
import { RupeeInput } from '../components/RupeeInput.jsx';
import { SpotPicker } from '../components/SpotPicker.jsx';
import { Trouble } from '../components/Trouble.jsx';
import { patch, post } from '../lib/api.js';
import { cache } from '../lib/cache.js';
import { keepDraft, readDraft } from '../lib/draft.js';
import { useForm } from '../lib/form.js';
import { useGate } from '../lib/gate.js';
import { useMe } from '../lib/queries.js';
import { toRupees } from '../lib/rupees.js';
import { useTitle } from '../lib/title.js';
import { say } from '../lib/toast.js';
import { usePost } from '../lib/wanted.js';
import './WantedForm.css';

const categories = [{ key: '', name: 'Any' }, ...CATEGORIES];
const isCategory = (key) => CATEGORIES.some((item) => item.key === key);

export function NewPost() {
  const [params] = useSearchParams();
  const { user } = useMe();
  const gate = useGate();
  // A reload or signing in halfway comes back to this same address, with everything filled in.
  const search = params.toString();
  const start = readLater(search) ?? {
    // Stays the same however often it's sent, so a lost connection doesn't make two of it.
    postKey: crypto.randomUUID(),
    title: params.get('what')?.slice(0, LIMITS.title) ?? '',
    max: '',
    category: isCategory(params.get('category')) ? params.get('category') : '',
    spot: '',
    note: '',
  };
  return (
    <PostForm
      title="Post what you need"
      button="Post it"
      start={start}
      keep={(values) => keepDraft('wanted', JSON.stringify({ search, values }))}
      check={() => {
        if (user) return true;
        gate();
        return false;
      }}
      send={(values) => post('/wanted', values)}
      done="It’s on the board."
    />
  );
}

function readLater(search) {
  const later = readDraft('wanted');
  if (!later) return null;
  const { search: from, values } = JSON.parse(later);
  return from === search ? { ...values, spot: knownSpot(values.spot) } : null;
}

export function EditPost() {
  const { id } = useParams();
  const { data, error, refetch } = usePost(id);
  if (error?.status === 404) return <NotHere title="This post isn’t here any more" />;
  if (!data) {
    return (
      <div className="wrap wanted-form">{error && <Trouble error={error} retry={refetch} />}</div>
    );
  }
  if (!data.post.mine) return <NotHere title="Only the person who posted this can edit it" />;
  const { title, max, category, spot, note } = data.post;
  return (
    <PostForm
      title="Edit your post"
      button="Save changes"
      start={{ title, max: max ? String(max) : '', category, spot, note }}
      check={() => true}
      send={(values) => patch(`/wanted/${id}`, values)}
      done="Saved."
    />
  );
}

function PostForm({ title, button, start, keep, check, send, done }) {
  useTitle(title);
  const navigate = useNavigate();
  const form = useForm(start, {
    send: (values) => send({ ...values, max: toRupees(values.max) }),
    done: () => {
      keepDraft('wanted', '');
      cache.invalidateQueries({ queryKey: ['wanted'] });
      say(done);
    },
    go: () => navigate('/wanted'),
  });
  const { values, fields } = form;
  const change = (part) => {
    form.change(part);
    keep?.({ ...values, ...part });
  };
  const submit = (event) => {
    event.preventDefault();
    if (check()) form.submit();
  };
  return (
    <div className="wrap wanted-form">
      <h1 className="title">{title}</h1>
      <Form form={{ ...form, submit }} button={button}>
        <TextField
          form={{ ...form, change }}
          name="title"
          label="What do you need?"
          hint="Short works best, the way you’d search for it: drafter, table fan, first year books."
          autoComplete="off"
          maxLength={LIMITS.title}
        />
        <Field label="The most you’d pay (optional)" error={fields.max}>
          {(props) => (
            <RupeeInput
              {...props}
              value={values.max}
              onChange={(event) => change({ max: event.target.value })}
            />
          )}
        </Field>
        <FieldGroup label="Category" error={fields.category}>
          <Blocks
            name="category"
            options={categories}
            value={values.category}
            onChange={(category) => change({ category })}
          />
        </FieldGroup>
        <FieldGroup label="Where could you pick it up? (optional)" error={fields.spot}>
          <SpotPicker value={values.spot} onChange={(spot) => change({ spot })} />
          {values.spot && (
            <button type="button" className="plain" onClick={() => change({ spot: '' })}>
              Clear it
            </button>
          )}
        </FieldGroup>
        <Field label="Anything else? (optional)" error={fields.note}>
          {(props) => (
            <textarea
              {...props}
              rows={3}
              maxLength={LIMITS.note}
              value={values.note}
              onChange={(event) => change({ note: event.target.value })}
            />
          )}
        </Field>
      </Form>
    </div>
  );
}
