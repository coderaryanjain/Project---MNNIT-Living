import { isObjectIdOrHexString } from 'mongoose';
import { price } from '../../../shared/format.js';
import { Conversation } from '../models/Conversation.js';
import { Listing } from '../models/Listing.js';
import { Message } from '../models/Message.js';
import { refuseIfClosed, sendMessage, tellChats } from './chats.js';
import { whyNoOffers } from './deals.js';
import { notFound, Problem } from './errors.js';
import { visible } from './market.js';
import { leaveNote } from './notes.js';

export async function refuseOffers(listingId) {
  const reason = whyNoOffers(await Listing.findById(listingId));
  if (reason) throw new Problem(409, reason);
}

export async function makeOffer(site, chat, sender, { amount, clientId }) {
  await refuseOffers(chat.listing);
  return sendMessage(site, chat, sender, {
    kind: 'offer',
    text: `Offered ${price(amount)}`,
    offer: { amount, status: 'open' },
    clientId,
    says: `${sender.name} offered ${price(amount)} for ${chat.title}.`,
  });
}

// `status` is what the offer becomes: accepted or declined.
export async function answerOffer(site, chat, reader, id, status) {
  const offer =
    isObjectIdOrHexString(id) &&
    (await Message.findOne({ _id: id, conversation: chat._id, kind: 'offer' }));
  if (!offer) throw notFound('offer');
  if (offer.from.equals(reader._id)) {
    throw new Problem(403, 'The other person has to answer this one.');
  }
  await refuseIfClosed(reader, offer.from);

  const over = new Problem(409, 'That offer isn’t open any more.');
  const { amount } = offer.offer;
  const newest = await Conversation.exists({ _id: chat._id, openOffer: id });
  if (!newest || offer.offer.status !== 'open') throw over;

  // The listing goes first. If the server stopped right after, both would still see who it's
  // reserved for, and the seller could put it back up.
  if (status === 'accepted') {
    const reserved = await Listing.updateOne(
      { _id: chat.listing, ...visible, status: 'available' },
      { status: 'reserved', deal: { buyer: chat.buyer, price: amount } },
    );
    if (!reserved.modifiedCount) throw new Problem(409, 'It isn’t available any more.');
  }
  // Of several answers at the same moment, only one finds the offer still open.
  const claim = await Message.updateOne(
    { _id: id, 'offer.status': 'open' },
    { 'offer.status': status, 'offer.answeredAt': new Date() },
  );
  if (!claim.modifiedCount) {
    if (status === 'accepted') {
      await Listing.updateOne(
        { _id: chat.listing, status: 'reserved', 'deal.buyer': chat.buyer },
        { status: 'available', $unset: { deal: 1 } },
      );
    }
    throw over;
  }
  await leaveNote(site, chat, reader, {
    text: `${status} ${price(amount)}`,
    says: `${reader.name} ${status} ${price(amount)} for ${chat.title}.`,
  });
  await tellChats(site, chat.listing);
}
