import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { StillThere } from '../components/StillThere.jsx';
import { Grid } from '../components/Tile.jsx';
import { Trouble } from '../components/Trouble.jsx';
import { useItems, useMe } from '../lib/queries.js';
import { useChosenTab } from '../lib/tabs.js';
import { useTitle } from '../lib/title.js';
import './Me.css';

export function MeFrame() {
  const { user } = useMe();
  const row = useChosenTab(useLocation().pathname);
  const tabs = [
    ['/me/listings', 'My listings'],
    ['/me/saved', 'Saved'],
    ['/me/settings', 'Settings'],
    [`/people/${user.id}`, 'My page'],
    user.admin && ['/admin', 'Reports and numbers'],
  ].filter(Boolean);
  return (
    <div className="wrap me">
      <nav ref={row} className="tabs" aria-label="My things">
        {tabs.map(([to, name]) => (
          <NavLink key={to} to={to} className="tab">
            {name}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}

export function MyListings() {
  useTitle('My listings');
  const { data, error, refetch } = useItems('mine', '/me/listings');
  if (error && !data) return <Trouble error={error} retry={refetch} />;
  if (!data) return <div className="me-wait" />;

  // Whatever needs an answer comes first.
  const selling = data.items
    .filter((item) => item.status !== 'sold')
    .sort((a, b) => (b.stillThere !== 'fine') - (a.stillThere !== 'fine'));
  const sold = data.items.filter((item) => item.status === 'sold');
  return (
    <>
      <section aria-labelledby="mine">
        <h1 id="mine" className="title">
          My listings
        </h1>
        {selling.length ? (
          <Grid
            items={selling}
            eager={5}
            own
            after={(item) => <StillThere item={item} elsewhere />}
          />
        ) : (
          <>
            <p className="me-empty">
              {sold.length
                ? 'Everything you put up has been sold.'
                : 'You haven’t put anything up yet. A photo, a price and a pickup spot is all it takes.'}
            </p>
            {!sold.length && (
              <Link to="/sell" className="button">
                Put up the first one
              </Link>
            )}
          </>
        )}
      </section>
      {sold.length > 0 && (
        <section aria-labelledby="mine-sold">
          <h2 id="mine-sold" className="subtitle">
            Sold
          </h2>
          <Grid items={sold} own />
        </section>
      )}
    </>
  );
}

export function Saved() {
  useTitle('Saved');
  const { data, error, refetch } = useItems('saved', '/me/saved');
  if (error && !data) return <Trouble error={error} retry={refetch} />;
  if (!data) return <div className="me-wait" />;
  return (
    <section aria-labelledby="saved">
      <h1 id="saved" className="title">
        Saved
      </h1>
      {data.items.length ? (
        <Grid items={data.items} eager={5} />
      ) : (
        <>
          <p className="me-empty">
            Nothing saved yet. Tap the heart on something to keep an eye on it.
          </p>
          <Link to="/" className="button">
            See what’s for sale
          </Link>
        </>
      )}
    </section>
  );
}
