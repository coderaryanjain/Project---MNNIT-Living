import { useMutation } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { BoardSwitch } from '../components/BoardSwitch.jsx';
import { HaveOne } from '../components/HaveOne.jsx';
import { Icon } from '../components/Icon.jsx';
import { Notice } from '../components/Notice.jsx';
import { Grid } from '../components/Tile.jsx';
import { Trouble } from '../components/Trouble.jsx';
import { del } from '../lib/api.js';
import { cache } from '../lib/cache.js';
import { useMe } from '../lib/queries.js';
import { useTitle } from '../lib/title.js';
import { say } from '../lib/toast.js';
import { useBoard, useOwnPosts } from '../lib/wanted.js';
import './Wanted.css';

export default function Wanted() {
  useTitle('Wanted');
  const { user } = useMe();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const board = useBoard();
  const mine = useOwnPosts(user);
  const own = mine.data?.items ?? [];
  const others = board.data?.pages.flatMap((page) => page.items).filter((post) => !post.mine) ?? [];

  // Kept in the address, so signing in brings people back to the same post.
  const answer = (id) => {
    if (user) setParams({ answer: id }, { preventScrollReset: true });
    else navigate(`/signin?next=${encodeURIComponent(`/wanted?answer=${id}`)}`);
  };

  return (
    <>
      <div className="paint">
        <div className="wrap wanted-top">
          <BoardSwitch />
          <h1>Got one of these?</h1>
          <div className="wanted-pitch">
            <p>Somebody on campus is looking for it, and they’ll come and get it.</p>
            <Link to="/wanted/new" className="button">
              Post what you need
            </Link>
          </div>
        </div>
      </div>

      <div className="wrap wanted">
        {own.length > 0 && (
          <section aria-labelledby="own-posts">
            <h2 id="own-posts" className="subtitle">
              Yours
            </h2>
            {own.map((post) => (
              <OwnNotice key={post.id} post={post} user={user} />
            ))}
          </section>
        )}
        <section aria-labelledby="posts">
          <h2 id="posts" className={own.length ? 'subtitle' : 'unseen'}>
            {own.length ? 'Everyone else’s' : 'What people need'}
          </h2>
          {board.isError && !board.data && <Trouble error={board.error} retry={board.refetch} />}
          {board.data && !others.length && (
            <p className="wanted-none">
              {own.length
                ? 'Nobody else needs anything right now.'
                : 'Nobody needs anything right now. If you do, post it here.'}
            </p>
          )}
          {others.map((post) => (
            <Notice key={post.id} post={post}>
              <button type="button" className="button line" onClick={() => answer(post.id)}>
                I have one
              </button>
            </Notice>
          ))}
          {board.hasNextPage && (
            <p className="market-more">
              <button
                type="button"
                className="button line"
                disabled={board.isFetchingNextPage}
                onClick={() => board.fetchNextPage()}
              >
                Show more
              </button>
            </p>
          )}
        </section>
      </div>
      <HaveOne
        id={user ? params.get('answer') : null}
        onClose={() => setParams({}, { replace: true, preventScrollReset: true })}
      />
    </>
  );
}

function OwnNotice({ post, user }) {
  const { id, matches, hidden } = post;
  const remove = useMutation({
    mutationFn: () => del(`/wanted/${id}`),
    onSuccess: () => {
      cache.invalidateQueries({ queryKey: ['wanted'] });
      say('Taken down.');
    },
    onError: (error) => say(error.message),
  });
  return (
    <div className="own-notice">
      <Notice post={post}>
        <Link to={`/wanted/${id}/edit`} className="plain">
          <Icon name="pencil" size={20} />
          Edit
        </Link>
        <button
          type="button"
          className="plain"
          disabled={remove.isPending}
          onClick={() => remove.mutate()}
        >
          <Icon name="trash" size={20} />
          Take it down
        </button>
      </Notice>
      {hidden && <p>An admin has hidden this, so only you can see it.</p>}
      {matches.length > 0 ? (
        <>
          <p className="own-matches">
            {matches.length === 1 ? 'This one fits:' : `These ${matches.length} fit:`}
          </p>
          <Grid items={matches} />
        </>
      ) : (
        <p className="muted">
          Nothing fits yet.{' '}
          {user.emailAlerts
            ? 'You’ll get an email when something does.'
            : 'When something does, it shows up here.'}
        </p>
      )}
    </div>
  );
}
