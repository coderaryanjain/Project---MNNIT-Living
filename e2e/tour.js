import { dayInIndia } from '../shared/format.js';
import { Listing } from '../server/src/models/Listing.js';
import { post, theAdmin } from './site.js';

const long = 'W'.repeat(60);
let pages;

// One of everything, filled with the kind of text that breaks layouts, and every page showing it.
export const tour = (site) => (pages ??= setOut(site));

async function setOut(site) {
  const admin = await theAdmin(site);
  const seller = await site.person({
    name: 'V'.repeat(40),
    course: 'M'.repeat(40),
    year: 2027,
    collegeEmail: 'made.up.tour@mnnit.ac.in',
  });
  const wide = await post(
    seller,
    { title: long, price: 500000, description: `${long.repeat(4)}\n<b>साइकिल</b> 🚲`, spot: 'ih' },
    3,
  );
  const mine = await post(admin, { title: long, spot: 'malaviya' });
  await admin.put(`/api/listings/${wide.id}/save`);
  const { body } = await admin.post(`/api/listings/${wide.id}/messages`, {
    text: long.repeat(5),
    clientId: 'tour',
  });
  await admin.post(`/api/conversations/${body.conversation}/offers`, {
    amount: 499999,
    clientId: 'tour offer',
  });
  await seller.post(`/api/listings/${mine.id}/messages`, {
    text: long.repeat(3),
    clientId: 'tour long',
  });
  await seller.post(`/api/listings/${mine.id}/report`, { reason: 'other', details: long });
  await seller.put(`/api/me/blocked/${(await site.person()).id}`);

  // A sale that both still have to talk about, and one that has been.
  const sold = await post(seller, { title: long });
  const talk = await admin.post(`/api/listings/${sold.id}/messages`, {
    text: 'Hi',
    clientId: 'tour sale',
  });
  await seller.post(`/api/listings/${sold.id}/status`, { status: 'sold', buyer: admin.id });
  const review = { good: true, text: 'W'.repeat(140) };
  await admin.post(`/api/conversations/${talk.body.conversation}/review`, review);
  await seller.post(`/api/conversations/${talk.body.conversation}/review`, review);
  const asked = await post(seller, { title: long });
  const asking = await admin.post(`/api/listings/${asked.id}/messages`, {
    text: 'Hi',
    clientId: 'tour ask',
  });
  await seller.post(`/api/listings/${asked.id}/status`, { status: 'sold', buyer: admin.id });

  // Leaving, and with something nobody has said is still there.
  await seller.patch('/api/me', { leavingOn: dayInIndia(new Date(Date.now() + 864e5)) });
  await Listing.updateOne({ _id: mine.id }, { freshUntil: new Date(0) });

  const need = async (person) => {
    const post = { title: long, max: 500000, note: long.repeat(3), category: 'lab', spot: 'ih' };
    return (await person.post('/api/wanted', post)).body.post;
  };
  const theirs = await need(seller);
  const own = await need(admin);

  return {
    admin,
    open: [
      '/',
      '/?q=nothingatall',
      `/item/${wide.id}`,
      `/people/${seller.id}`,
      '/wanted',
      '/wanted/new',
      '/signin',
      '/join',
      '/forgot',
      '/code',
      '/welcome',
      '/about',
      '/privacy',
      '/feedback',
      '/no/such/page',
    ],
    signedIn: [
      '/',
      `/item/${wide.id}`,
      `/item/${mine.id}`,
      `/item/${mine.id}/edit`,
      `/item/${mine.id}/notice`,
      `/people/${admin.id}/notice`,
      '/sell',
      `/sell?for=${theirs.id}`,
      '/wanted',
      `/wanted?answer=${theirs.id}`,
      `/wanted/${own.id}/edit`,
      '/inbox',
      `/inbox/${body.conversation}`,
      `/inbox/${asking.body.conversation}`,
      `/people/${seller.id}`,
      `/people/${admin.id}`,
      '/me/listings',
      '/me/saved',
      '/me/settings',
      '/admin',
    ],
  };
}
