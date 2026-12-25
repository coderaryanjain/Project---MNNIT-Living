import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { CATEGORIES, CONDITIONS } from '../../../shared/categories.js';
import { LIMITS } from '../../../shared/limits.js';
import { knownSpot } from '../../../shared/spots.js';
import { Blocks } from '../components/Choices.jsx';
import { Field, FieldGroup } from '../components/Field.jsx';
import { Icon } from '../components/Icon.jsx';
import { NotHere } from '../components/NotHere.jsx';
import { PhotoPicker } from '../components/PhotoPicker.jsx';
import { RupeeInput } from '../components/RupeeInput.jsx';
import { SpotPicker } from '../components/SpotPicker.jsx';
import { TileFace } from '../components/Tile.jsx';
import { Trouble } from '../components/Trouble.jsx';
import { api } from '../lib/api.js';
import { cache, refreshLists } from '../lib/cache.js';
import { useFocusOnError } from '../lib/focus.js';
import { dropDraft, keepFields, keepPhotos, loadDraft } from '../lib/formDrafts.js';
import { useGate } from '../lib/gate.js';
import { useListing, useMe } from '../lib/queries.js';
import { firstName } from '../lib/names.js';
import { digits } from '../lib/rupees.js';
import { useTitle } from '../lib/title.js';
import { say } from '../lib/toast.js';
import { inWords, usePost } from '../lib/wanted.js';
import './Sell.css';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const blank = {
  title: '',
  price: '',
  free: false,
  category: '',
  condition: '',
  description: '',
  spot: '',
};

export function Sell() {
  useTitle('Sell something');
  const { user } = useMe();
  // Somebody asked for this on the wanted board. Without the post it's an ordinary listing.
  const [params] = useSearchParams();
  const answering = params.get('for');
  const asked = usePost(answering);
  const wanted = asked.data?.post;
  const name = answering ? `for-${answering}` : 'sell';
  const [draft, clear] = useDraft(name);
  if (user === undefined || !draft || asked.isLoading) return <div className="wrap sell-wait" />;

  const fields = { ...blank, spot: user?.spot ?? '' };
  if (wanted) {
    Object.assign(fields, { title: wanted.title, category: wanted.category });
    fields.spot = wanted.spot || fields.spot;
  }
  return (
    <ListingForm
      key={`${name}${draft.round}`}
      title="Sell something"
      note={wanted && `For ${firstName(wanted.person)}, who needs: ${inWords(wanted)}.`}
      button="Put it up"
      name={name}
      start={{ fields, photos: [], ...draft.found }}
      clear={isStarted(draft.found) && clear}
      send={async (form, tried) => {
        if (wanted) form.set('answering', wanted.id);
        const answer = await api('/listings', { method: 'POST', body: form });
        if (!answer.already) return answer;
        const { id, title } = answer.listing;
        const recent = Date.now() - tried < 10 * MINUTE;
        if (tried && (recent || title === form.get('title').trim())) {
          // An earlier try did arrive, only its answer got lost. What it says now goes in as an edit.
          return { ...answer, ...(await api(`/listings/${id}`, { method: 'PATCH', body: form })) };
        }
        // Something else, written over what was there, or in another tab with the same draft.
        form.set('postKey', crypto.randomUUID());
        return api('/listings', { method: 'POST', body: form });
      }}
      done={wanted ? `It’s up, and ${firstName(wanted.person)} can see it.` : 'It’s up.'}
    />
  );
}

export function Edit() {
  useTitle('Edit your listing');
  const { id } = useParams();
  const { data, error, refetch, isPlaceholderData } = useListing(id);
  // Long enough to survive a reload, short enough that last week's changes don't come back.
  const [draft, clear] = useDraft(`edit-${id}`, HOUR);
  if (error?.status === 404) return <NotHere title="This isn’t here any more" />;
  if (!data || isPlaceholderData || !draft) {
    return (
      <div className="wrap sell-wait">{error && <Trouble error={error} retry={refetch} />}</div>
    );
  }

  const { listing } = data;
  if (!listing.mine) return <NotHere title="Only the seller can edit this" />;
  const fields = {
    ...Object.fromEntries(Object.keys(blank).map((name) => [name, listing[name]])),
    price: listing.price ? String(listing.price) : '',
    free: listing.price === 0,
  };
  const photos = listing.photos.map((photo) => ({ key: photo.key, photo }));
  return (
    <ListingForm
      key={draft.round}
      title="Edit your listing"
      button="Save changes"
      name={`edit-${id}`}
      start={{ fields, photos, ...draft.found }}
      clear={Boolean(draft.found) && clear}
      send={(form) => api(`/listings/${id}`, { method: 'PATCH', body: form })}
      done="Saved."
    />
  );
}

function useDraft(name, maxAge) {
  const [draft, setDraft] = useState(null);
  useEffect(() => {
    let wanted = true;
    loadDraft(name, maxAge).then((found) => {
      if (found) found.fields.spot = knownSpot(found.fields.spot);
      if (wanted) setDraft({ name, found, round: 0 });
    });
    return () => {
      wanted = false;
    };
  }, [name, maxAge]);
  const clear = async () => {
    await dropDraft(name);
    setDraft(({ round }) => ({ name, found: null, round: round + 1 }));
  };
  // Until the right one is loaded, the last form's draft doesn't count.
  return [draft?.name === name ? draft : null, clear];
}

const isStarted = (draft) =>
  Boolean(draft && (draft.photos.length || draft.fields.title || draft.fields.description));

// The same answers the server gives, without sending five photos to hear them.
function findGaps({ title, price, free, category, condition, spot }, photos) {
  const gaps = {
    photos: !photos.length && 'Add at least one photo.',
    title: !title.trim() && 'Say what it is.',
    price: !free && !/^\d+$/.test(digits(price)) && 'Set a price in whole rupees.',
    category: !category && 'Pick a category.',
    condition: !condition && 'Say what shape it is in.',
    spot: !spot && 'Pick a spot from the list.',
  };
  return Object.fromEntries(Object.entries(gaps).filter(([, message]) => message));
}

function toForm(fields, photos) {
  const form = new FormData();
  for (const name of ['postKey', 'title', 'category', 'condition', 'description', 'spot']) {
    form.set(name, fields[name]);
  }
  form.set('price', fields.free ? '0' : digits(fields.price));
  form.set('order', JSON.stringify(photos.map((item) => (item.blob ? 'new' : item.key))));
  for (const { blob } of photos) if (blob) form.append('photos', blob, 'photo.jpg');
  return form;
}

const stillSending = (form) =>
  form.has('photos')
    ? 'Still sending. Photos can take half a minute.'
    : 'Still sending. It’s taking longer than usual.';

// Lets go of the pictures when the form closes, and tells whether it still is on the page.
function useLeaving(photos) {
  const here = useRef(true);
  const shown = useRef(photos);
  useEffect(() => {
    shown.current = photos;
  }, [photos]);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      for (const { url } of shown.current) if (url) URL.revokeObjectURL(url);
    };
  }, []);
  return here;
}

function ListingForm({ title, note, button, name, start, clear, send, done }) {
  // The post key stays with the draft, so sending again after a lost connection posts it once.
  const [fields, setFields] = useState(() => ({ postKey: crypto.randomUUID(), ...start.fields }));
  const [photos, setPhotos] = useState(start.photos);
  const [adding, setAdding] = useState(false);
  const [touched, setTouched] = useState(false);
  // `wrong` shrinks as things get fixed. `failed` stays as it was when the last try failed.
  const [wrong, setWrong] = useState({});
  const [failed, setFailed] = useState(wrong);
  const [slow, setSlow] = useState('');
  const form = useRef(null);
  const navigate = useNavigate();
  const gate = useGate();
  const here = useLeaving(photos);
  const fail = (gaps) => {
    setWrong(gaps);
    setFailed(gaps);
  };

  // Only looking at a form leaves no draft behind.
  useEffect(() => void (touched && keepFields(name, fields)), [name, fields, touched]);
  useEffect(() => void (touched && keepPhotos(name, photos)), [name, photos, touched]);
  useFocusOnError(form, failed);

  const fixed = (names) =>
    setWrong((now) =>
      Object.fromEntries(Object.entries(now).filter(([key]) => !names.includes(key))),
    );
  const change = (part) => {
    setTouched(true);
    setFields((now) => ({ ...now, ...part }));
    if (Object.keys(wrong).length) fixed([...Object.keys(part), 'free' in part && 'price']);
  };
  const type = (field) => (event) => change({ [field]: event.target.value });

  const post = useMutation({
    mutationFn: async (tried) => {
      const filled = toForm(fields, photos);
      // A small server needs a few seconds for each photo, and by then "Sending…" looks stuck.
      const timer = setTimeout(() => setSlow(stillSending(filled)), 4000);
      try {
        return await send(filled, tried);
      } finally {
        clearTimeout(timer);
        setSlow('');
      }
    },
    onSuccess: async ({ listing }) => {
      cache.setQueryData(['listing', listing.id], { listing });
      await dropDraft(name);
      say(done);
      refreshLists();
    },
    onError: (error) => {
      fail(error.fields ?? {});
      if (!here.current) say(`“${fields.title}” didn’t go through. ${error.message}`);
    },
  });
  const put = () => {
    // Kept with the draft, because an answer can get lost along with the whole page.
    change({ tried: Date.now() });
    post.mutate(fields.tried, {
      // Someone who has gone elsewhere by now stays there.
      onSuccess: ({ listing, conversation }) =>
        navigate(conversation ? `/inbox/${conversation}` : `/item/${listing.id}`, {
          replace: true,
        }),
    });
  };

  const submit = (event) => {
    event.preventDefault();
    if (post.isPending || adding) return;
    const gaps = findGaps(fields, photos);
    fail(gaps);
    if (!Object.keys(gaps).length) gate(put);
  };

  const [cover] = photos;
  const amount = digits(fields.price);
  const priced = fields.free || /^\d+$/.test(amount);
  const missing = [!fields.title.trim() && 'no-title', !priced && 'no-price'].filter(Boolean);
  return (
    <div className="wrap sell">
      <form ref={form} className="sell-form" onSubmit={submit} noValidate>
        <div>
          <h1 className="title">{title}</h1>
          {note && <p className="sell-note">{note}</p>}
          {clear && (
            <p className="sell-draft">
              This is what you had last time.{' '}
              <button type="button" className="plain" onClick={clear}>
                Start over
              </button>
            </p>
          )}
        </div>

        <PhotoPicker
          photos={photos}
          error={wrong.photos}
          adding={adding}
          onAdding={setAdding}
          onChange={(update) => {
            setTouched(true);
            setPhotos(update);
            fixed(['photos']);
          }}
        />

        <Field
          label="What is it?"
          hint="The brand and model help people find it."
          error={wrong.title}
        >
          {(props) => (
            <input
              {...props}
              value={fields.title}
              maxLength={LIMITS.title}
              autoComplete="off"
              onChange={type('title')}
            />
          )}
        </Field>

        <Field label="Price" error={wrong.price}>
          {(props) => (
            <div className="sell-price">
              <RupeeInput
                {...props}
                value={fields.free ? '' : fields.price}
                disabled={fields.free}
                onChange={type('price')}
              />
              <label className="choice">
                <input
                  type="checkbox"
                  checked={fields.free}
                  onChange={(event) => change({ free: event.target.checked })}
                />
                Giving it away
              </label>
            </div>
          )}
        </Field>

        <FieldGroup label="Category" error={wrong.category}>
          <Blocks
            name="category"
            options={CATEGORIES}
            value={fields.category}
            onChange={(category) => change({ category })}
          />
        </FieldGroup>

        <FieldGroup label="What shape is it in?" error={wrong.condition}>
          <Blocks
            name="condition"
            options={CONDITIONS}
            value={fields.condition}
            onChange={(condition) => change({ condition })}
          />
        </FieldGroup>

        <Field
          label="Anything they should know? (optional)"
          hint="How old it is, what’s wrong with it, what comes with it."
          error={wrong.description}
        >
          {(props) => (
            <textarea
              {...props}
              rows={5}
              value={fields.description}
              maxLength={LIMITS.description}
              onChange={type('description')}
            />
          )}
        </Field>

        <FieldGroup
          label="Where can they pick it up?"
          hint="Any hostel you’re happy to meet at. It doesn’t have to be yours."
          error={wrong.spot}
        >
          <SpotPicker value={fields.spot} onChange={(spot) => change({ spot })} />
        </FieldGroup>

        <div className="sell-end">
          <p className="sell-slow" role="status">
            {slow}
          </p>
          {post.isError && !Object.keys(wrong).length && <Trouble error={post.error} />}
          <button className="button sell-send" disabled={post.isPending || adding}>
            {adding ? 'Adding photos…' : post.isPending ? 'Sending…' : button}
          </button>
        </div>
      </form>

      <aside className="sell-preview" aria-hidden="true">
        <p className="muted">In the market it looks like this</p>
        <div className={['tile', ...missing].join(' ')}>
          <TileFace
            item={{
              id: 'preview',
              title: fields.title.trim() || 'What it is',
              price: priced ? Number(fields.free ? 0 : amount) : null,
              spot: fields.spot,
            }}
          >
            <div className="tile-frame">
              {cover ? (
                <img src={cover.url ?? cover.photo.small} alt="" />
              ) : (
                <div className="sell-no-photo">
                  <Icon name="camera" size={36} />
                </div>
              )}
            </div>
          </TileFace>
        </div>
      </aside>
    </div>
  );
}
