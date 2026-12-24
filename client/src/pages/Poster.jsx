import { useParams } from 'react-router';
import { conditionLine } from '../../../shared/categories.js';
import { plainDay, price } from '../../../shared/format.js';
import { findSpot } from '../../../shared/spots.js';
import { NotHere } from '../components/NotHere.jsx';
import { Qr } from '../components/Qr.jsx';
import { Tag } from '../components/Tag.jsx';
import { Trouble } from '../components/Trouble.jsx';
import { firstName } from '../lib/names.js';
import { useListing, useMe, usePerson } from '../lib/queries.js';
import { useTitle } from '../lib/title.js';
import './Poster.css';

const STRIPS = 8;
const MOST = 12;
const { origin, host } = window.location;

const Waiting = ({ error, retry }) => (
  <div className="wrap poster">{error && <Trouble error={error} retry={retry} />}</div>
);

export function ListingPoster() {
  const { id } = useParams();
  const { data, error, refetch, isPlaceholderData } = useListing(id);
  if (error?.status === 404) return <NotHere title="This isn’t here any more" />;
  if (!data || isPlaceholderData) return <Waiting error={error} retry={refetch} />;
  const { listing } = data;
  if (!listing.mine) return <NotHere title="Only the seller can print this" />;

  const { title, photos, seller, spot, condition, goBy } = listing;
  const address = `${origin}/item/${id}`;
  const amount = price(listing.price);
  const place = findSpot(spot);
  const others = photos.length - 1;
  return (
    <Sheet>
      <p className="sheet-price" style={{ '--size': Math.min(78, 480 / amount.length) }}>
        {amount}
      </p>
      <h2 className="sheet-title" style={{ '--size': title.length > 40 ? 9 : 13 }}>
        {title}
      </h2>
      <div className="sheet-middle">
        <div className="sheet-photo">
          <img src={photos[0].large} alt="" />
          <Tag spot={spot} seed={id} />
        </div>
        <div className="sheet-side">
          <Qr address={address} />
          <p>
            <strong>Scan it to write to {firstName(seller)}.</strong>
            {others > 0 &&
              ` There ${others === 1 ? 'is another photo' : `are ${others} more photos`} there.`}
          </p>
          {goBy && <p className="sheet-go">Must go by {plainDay(goBy)}.</p>}
          <p>
            {conditionLine(condition)}. Pick it up at{' '}
            {place.hostel ? place.name : `the ${place.name.toLowerCase()}`}.
          </p>
          <Site />
        </div>
      </div>
      <ul className="sheet-strips" aria-label="Tear-off strips">
        {Array.from({ length: STRIPS }, (_, i) => (
          <li key={i}>
            <Qr address={address} />
            <span className="strip-words">
              <strong>{amount}</strong>
              <span>{title}</span>
            </span>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

export function PersonPoster() {
  const { id } = useParams();
  const { user } = useMe();
  const { data, error, refetch } = usePerson(id);
  if (error?.status === 404) return <NotHere title="This person isn’t here" />;
  if (!data) return <Waiting error={error} retry={refetch} />;
  if (user.id !== id) return <NotHere title="You can only print a notice for your own things" />;

  const { person, selling } = data;
  const ready = selling.filter((item) => item.status === 'available');
  if (!ready.length) return <NotHere title="You have nothing up for sale to print" />;
  const shown = ready.slice(0, MOST);
  const more = ready.length - shown.length;
  const name = firstName(person);
  const things = ready.length === 1 ? '1 thing' : `${ready.length} things`;
  const heading = person.leavingOn
    ? `${name} is leaving on ${plainDay(person.leavingOn)}. ${things} to go`
    : `${name} is selling ${ready.length === 1 ? 'this' : things}`;
  const columns = [1, 2, 2, 2, 3, 3, 3, 3, 3, 4, 4, 4][shown.length - 1];
  return (
    <Sheet>
      <h2 className="sheet-name" style={{ '--size': Math.min(24, 400 / heading.length) }}>
        {heading}
      </h2>
      <ul className="sheet-goods" style={{ '--columns': columns }}>
        {shown.map((item) => (
          <li key={item.id}>
            <div className="sheet-photo">
              <img src={columns > 2 ? item.photo.medium : item.photo.large} alt="" />
              <Tag spot={item.spot} seed={item.id} />
            </div>
            <p className="good-price">{price(item.price)}</p>
            <p className="good-title">{item.title}</p>
          </li>
        ))}
      </ul>
      <div className="sheet-foot">
        <Qr address={`${origin}/people/${id}`} />
        <div>
          <p>
            <strong>Scan it to write to {name}.</strong>{' '}
            {more > 0 ? `You’ll find ${more} more there.` : 'All the photos are there too.'}
          </p>
          <Site />
        </div>
      </div>
    </Sheet>
  );
}

const Site = () => (
  <p className="sheet-site">
    <span className="wordmark">MNNIT Living</span>
    {host}
  </p>
);

function Sheet({ children }) {
  useTitle('A notice for the wall');
  return (
    <div className="wrap poster">
      <div className="poster-tools">
        <div>
          <h1 className="title">A notice for the wall</h1>
          <p>One A4 page. It reads just as well in black and white.</p>
        </div>
        <button type="button" className="button" onClick={() => window.print()}>
          Print it
        </button>
      </div>
      <div className="sheet">
        <div className="sheet-page">{children}</div>
      </div>
    </div>
  );
}
