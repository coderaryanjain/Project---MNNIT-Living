import { Router } from 'express';
import { findChat, history, inbox, markRead, sendMessage, showChats } from '../lib/chats.js';
import { checkId } from '../lib/ids.js';
import { messageForm, offerForm, read, reviewForm } from '../lib/inputs.js';
import { answerOffer, makeOffer } from '../lib/offers.js';
import { addReview } from '../lib/sales.js';
import { signedIn } from '../lib/sessions.js';
import { messageView } from '../lib/views.js';

export function conversationRoutes(site) {
  const router = Router();
  router.param('id', checkId('chat'));
  router.use(signedIn);

  router.get('/', async (req, res) => res.json(await inbox(site, req.user)));

  router.get('/:id', async (req, res) => {
    const chat = await findChat(req.params.id, req.user);
    const [conversation] = await showChats(site, [chat], req.user);
    res.json({ conversation, ...(await history(chat)) });
  });

  router.get('/:id/messages', async (req, res) => {
    const chat = await findChat(req.params.id, req.user);
    res.json(await history(chat, req.query.before));
  });

  router.post('/:id/messages', site.limits.messages, async (req, res) => {
    const chat = await findChat(req.params.id, req.user);
    const message = await sendMessage(site, chat, req.user, read(messageForm, req.body));
    res.status(201).json({ message: messageView(message) });
  });

  router.post('/:id/offers', site.limits.messages, async (req, res) => {
    const chat = await findChat(req.params.id, req.user);
    const message = await makeOffer(site, chat, req.user, read(offerForm, req.body));
    res.status(201).json({ message: messageView(message) });
  });

  const answer = (status) => async (req, res) => {
    const chat = await findChat(req.params.id, req.user);
    await answerOffer(site, chat, req.user, req.params.offer, status);
    res.json({ ok: true });
  };
  router.post('/:id/offers/:offer/accept', answer('accepted'));
  router.post('/:id/offers/:offer/decline', answer('declined'));

  router.post('/:id/review', site.limits.messages, async (req, res) => {
    const chat = await findChat(req.params.id, req.user);
    await addReview(site, chat, req.user, read(reviewForm, req.body));
    res.status(201).json({ ok: true });
  });

  router.post('/:id/read', async (req, res) => {
    const chat = await findChat(req.params.id, req.user);
    res.json({ unread: await markRead(site, chat, req.user) });
  });

  return router;
}
