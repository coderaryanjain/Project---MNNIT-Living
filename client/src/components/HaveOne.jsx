import { useMutation } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { price } from '../../../shared/format.js';
import { post } from '../lib/api.js';
import { cache } from '../lib/cache.js';
import { firstName } from '../lib/names.js';
import { useItems } from '../lib/queries.js';
import { inWords, likeliest, usePost } from '../lib/wanted.js';
import { Dialog } from './Dialog.jsx';
import { Trouble } from './Trouble.jsx';
import './HaveOne.css';

// "I have one": pick something that's already up, or put up a new one for this person.
export function HaveOne({ id, onClose }) {
  const { data, error } = usePost(id);
  const wanted = data?.post;
  const title = wanted ? `${firstName(wanted.person)} needs: ${inWords(wanted)}` : 'I have one';
  return (
    <Dialog open={Boolean(id)} onClose={onClose} title={title}>
      {error && <Trouble error={error} />}
      {wanted && <Pick wanted={wanted} />}
    </Dialog>
  );
}

function Pick({ wanted }) {
  const navigate = useNavigate();
  const { data, error, refetch } = useItems('mine', '/me/listings');
  const answer = useMutation({
    mutationFn: (listing) => post(`/wanted/${wanted.id}/answer`, { listing }),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['chats'] }),
  });
  const pick = (listing) =>
    answer.mutate(listing, {
      onSuccess: ({ conversation }) => navigate(`/inbox/${conversation}`),
    });
  if (!data) return error ? <Trouble error={error} retry={refetch} /> : null;

  const ready = likeliest(
    data.items.filter((item) => item.status === 'available' && !item.hidden),
    wanted,
  );
  const fresh = (
    <Link to={`/sell?for=${wanted.id}`} className={ready.length ? 'button line' : 'button'}>
      Put up a new one
    </Link>
  );
  if (!ready.length) {
    return (
      <>
        <p>
          You have nothing up for sale yet. Add a photo and a price, and it goes straight to them.
        </p>
        <div className="dialog-end">{fresh}</div>
      </>
    );
  }
  return (
    <>
      <p>Which of these is it?</p>
      <ul className="have-list">
        {ready.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className="have"
              disabled={answer.isPending}
              onClick={() => pick(item.id)}
            >
              <img src={item.photo.small} alt="" />
              <span className="have-title">{item.title}</span>
              <strong>{price(item.price)}</strong>
            </button>
          </li>
        ))}
      </ul>
      {answer.isError && <Trouble error={answer.error} />}
      <div className="dialog-end">{fresh}</div>
    </>
  );
}
