import { Link, useParams } from 'react-router';
import { firstName } from '../lib/names.js';
import { plainDay } from '../../../shared/format.js';
import { Icon } from '../components/Icon.jsx';
import { NotHere } from '../components/NotHere.jsx';
import { Badge } from '../components/Person.jsx';
import { ReportButton } from '../components/ReportButton.jsx';
import { Reviews } from '../components/Reviews.jsx';
import { ShareButton } from '../components/ShareButton.jsx';
import { Grid } from '../components/Tile.jsx';
import { Trouble } from '../components/Trouble.jsx';
import { useMe, usePerson } from '../lib/queries.js';
import { monthOf } from '../lib/time.js';
import { useTitle } from '../lib/title.js';
import './Person.css';

export default function Person() {
  const { id } = useParams();
  const { user } = useMe();
  const { data, error, refetch } = usePerson(id);
  useTitle(data?.person.name);
  if (error?.status === 404) {
    return <NotHere title="This person isn’t here">Their account may have been closed.</NotHere>;
  }
  if (!data) {
    return (
      <div className="wrap profile-wait">{error && <Trouble error={error} retry={refetch} />}</div>
    );
  }

  const { person, selling, sold, reviews } = data;
  const mine = user?.id === id;
  const first = firstName(person);
  return (
    <>
      {person.leavingOn && <Leaving name={first} on={person.leavingOn} left={selling.length} />}
      <div className="wrap profile">
        <header>
          {person.leavingOn ? (
            <p className="subtitle">{person.name}</p>
          ) : (
            <h1 className="title">{person.name}</h1>
          )}
          <p className="profile-facts">
            {person.verified && <Badge />}
            <span className="muted">
              {[person.course, person.year, `joined ${monthOf(person.joined)}`]
                .filter(Boolean)
                .join(', ')}
            </span>
          </p>
          {person.sample && (
            <p className="muted">A sample person, here to show how the site works.</p>
          )}
          <div className="profile-actions">
            <ShareButton title={`${person.name} on MNNIT Living`} />
            {mine && selling.length > 0 && (
              <Link to={`/people/${id}/notice`} className="plain">
                <Icon name="print" size={20} />
                Print a notice
              </Link>
            )}
            {mine ? (
              <Link to="/me/settings" className="plain">
                Change your details
              </Link>
            ) : (
              <ReportButton path={`/people/${id}`} what={first} />
            )}
          </div>
        </header>

        <Reviews reviews={reviews} me={user?.id} />

        <section aria-labelledby="selling">
          <h2 id="selling" className="subtitle">
            {selling.length ? 'For sale' : `${mine ? 'You have' : `${first} has`} nothing for sale`}
          </h2>
          {selling.length > 0 && <Grid items={selling} eager={5} own={mine} />}
          {mine && !selling.length && (
            <Link to="/sell" className="button">
              Sell something
            </Link>
          )}
        </section>
        {sold.length > 0 && (
          <section aria-labelledby="sold">
            <h2 id="sold" className="subtitle">
              Sold
            </h2>
            <Grid items={sold} own={mine} />
          </section>
        )}
      </div>
    </>
  );
}

function Leaving({ name, on, left }) {
  return (
    <div className="paint">
      <div className="wrap leaving">
        <h1>
          {name} is leaving on {plainDay(on)}.
          {left > 0 && ` ${left} ${left === 1 ? 'thing' : 'things'} to go`}
        </h1>
      </div>
    </div>
  );
}
