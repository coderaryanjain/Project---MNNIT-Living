import { randomUUID } from 'node:crypto';
import { isObjectIdOrHexString } from 'mongoose';
import { price } from '../../../shared/format.js';
import { Conversation } from '../models/Conversation.js';
import { Listing } from '../models/Listing.js';
import { Message } from '../models/Message.js';
import { refuseIfClosed, sendMessage, tellChats } from './chats.js';
import { whyNoOffers } from './deals.js';
import { notFound, Problem } from './errors.js';
import { visible } from './market.js';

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

  // Of several answers at the same moment, only one finds the offer still open.
  const newest = await Conversation.exists({ _id: chat._id, openOffer: id });
  const claim =
    newest && (await Message.updateOne({ _id: id, 'offer.status': 'open' }, setStatus(status)));
  if (!claim?.modifiedCount) throw new Problem(409, "That offer isn't open any more.");

  const { amount } = offer.offer;
  if (status === 'accepted') {
    const reserved = await Listing.updateOne(
      { _id: chat.listing, ...visible, status: 'available' },
      { status: 'reserved', deal: { buyer: chat.buyer, price: amount } },
    );
    if (!reserved.modifiedCount) {
      // Promised to someone else meanwhile. The offer stands in case it comes back up.
      await Message.updateOne({ _id: id }, setStatus('open'));
      throw new Problem(409, "It isn't available any more.");
    }
  }
  await leaveNote(site, chat, reader, {
    text: `${status} ${price(amount)}`,
    says: `${reader.name} ${status} ${price(amount)} for ${chat.title}.`,
  });
  await tellChats(site, chat.listing);
}

// The seller put it back up, so whoever it was reserved for should hear about it.
export async function endDeal(site, listing, buyer, seller) {
  const chat = await Conversation.findOne({ listing: listing._id, buyer });
  if (!chat) return;
  try {
    await leaveNote(site, chat, seller, {
      text: 'put it back up for sale',
      says: `${seller.name} put ${chat.title} back up for sale.`,
    });
  } catch (error) {
    // Blocked or suspended since: then there's nobody to tell.
    if (!(error instanceof Problem)) throw error;
  }
}

const setStatus = (status) => ({ 'offer.status': status });

const leaveNote = (site, chat, from, note) =>
  sendMessage(site, chat, from, { kind: 'note', clientId: randomUUID(), ...note });
