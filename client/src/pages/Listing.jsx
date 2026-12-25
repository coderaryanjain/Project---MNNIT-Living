import { useEffect, useRef, useState, ViewTransition } from 'react';
import { flushSync } from 'react-dom';
import { Link, useParams } from 'react-router';
import { firstName } from '../lib/names.js';
import { conditionLine } from '../../../shared/categories.js';
import { plainDay, price } from '../../../shared/format.js';
import { findSpot } from '../../../shared/spots.js';
import { Gallery } from '../components/Gallery.jsx';
import { MessageBox } from '../components/MessageBox.jsx';
import { NotHere } from '../components/NotHere.jsx';
import { OwnerTools } from '../components/OwnerTools.jsx';
import { PersonLine } from '../components/Person.jsx';
import { ReportButton } from '../components/ReportButton.jsx';
import { SaveButton } from '../components/SaveButton.jsx';
import { ShareButton } from '../components/ShareButton.jsx';
import { Stamp } from '../components/Stamp.jsx';
import { Tag } from '../components/Tag.jsx';
import { Grid } from '../components/Tile.jsx';
import { Trouble } from '../components/Trouble.jsx';
import { useItems, useListing } from '../lib/queries.js';
import { keepLooked } from '../lib/recent.js';
import { ago } from '../lib/time.js';
import { useTitle } from '../lib/title.js';
import './Listing.css';

export default function Listing() {
  const { id } = useParams();
  const { data, error, refetch } = useListing(id);
  const listing = data?.listing;
  useTitle(listing?.title);

  if (error?.status === 404) {
    return (
      <NotHere title="This isn’t here any more">
        It may have been sold and taken down, or the link is wrong.
      </NotHere>
    );
  }
  if (!listing) {
    return (
      <div className="wrap listing-wait">{error && <Trouble error={error} retry={refetch} />}</div>
    );
  }
  return (
    <>
      <Details key={id} listing={listing} />
      <More id={id} />
    </>
  );
}

function Details({ listing }) {
  const { id, title, description, photos, seller, mine, status, spot, conversation } = listing;
  const [justSold, setJustSold] = useState(false);
  const [offering, setOffering] = useState(false);
  const field = useRef(null);
  const [box, boxInView] = useInView();
  const place = findSpot(spot);
  // Coming from a tile, the seller and the rest arrive a moment after the photo and price.
  const theirs = Boolean(seller) && !mine;
  useEffect(() => {
    if (theirs) keepLooked(id);
  }, [id, theirs]);

  const write = () => {
    // The text box isn't there while an offer is being written.
    flushSync(() => setOffering(false));
    field.current.scrollIntoView({ block: 'center' });
    field.current.focus({ preventScroll: true });
  };

  return (
    <article className="wrap listing">
      <Gallery id={id} photos={photos} title={title}>
        <ViewTransition name={`stamp-${id}`} share="ride" default="none">
          <Stamp status={status} fresh={justSold} />
        </ViewTransition>
        <ViewTransition name={`tag-${id}`} share="ride" default="none">
          <Tag spot={spot} seed={id} className="gallery-tag" />
        </ViewTransition>
      </Gallery>

      <div className="listing-words">
        <div>
          <p className="listing-price">{price(listing.price)}</p>
          <h1 className="listing-title">{title}</h1>
          {listing.goBy && <p className="listing-go">Must go by {plainDay(listing.goBy)}</p>}
          <p className="listing-facts">
            {conditionLine(listing.condition)}. Pick up at{' '}
            {place.hostel ? place.name : `the ${place.name.toLowerCase()}`}. Posted{' '}
            {ago(listing.createdAt)}.
          </p>
        </div>
        {mine && <OwnerTools listing={listing} onSold={() => setJustSold(true)} />}
        {description && <p className="listing-description">{description}</p>}
        {theirs && <PersonLine person={seller} />}
        {theirs && (
          <div ref={box}>
            <MessageBox
              listing={listing}
              field={field}
              offering={offering}
              setOffering={setOffering}
            />
          </div>
        )}
        {seller && (
          <div className="listing-actions">
            {theirs && <SaveButton item={listing} label />}
            <ShareButton title={title} />
            {theirs && <ReportButton path={`/listings/${id}`} what="this listing" />}
          </div>
        )}
      </div>

      {theirs && status !== 'sold' && (
        <div className={boxInView ? 'listing-bar listing-bar-away' : 'listing-bar'}>
          <span className="listing-bar-price">{price(listing.price)}</span>
          {conversation ? (
            <Link to={`/inbox/${conversation}`} className="button">
              Open the chat
            </Link>
          ) : (
            <button type="button" className="button" onClick={write}>
              Message {firstName(seller)}
            </button>
          )}
        </div>
      )}
    </article>
  );
}

function useInView() {
  const [element, setElement] = useState(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    if (!element) return undefined;
    const watcher = new IntersectionObserver(([{ isIntersecting }]) => setInView(isIntersecting), {
      threshold: 0.5,
    });
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [element]);
  return [setElement, inView];
}

function More({ id }) {
  const { data } = useItems(['more', id], `/listings/${id}/more`);
  if (!data?.items.length) return null;
  return (
    <section className="wrap listing-more" aria-labelledby="more">
      <h2 id="more" className="subtitle">
        More like this
      </h2>
      <Grid items={data.items} />
    </section>
  );
}
