import { Router } from 'express';
import { canSendPhotos, findPhoto, findSent, refusePhotos, sendPhoto } from '../lib/chatPhotos.js';
import { findChat, history, inbox, markRead, sendMessage, showChats } from '../lib/chats.js';
import { Problem } from '../lib/errors.js';
import { checkId } from '../lib/ids.js';
import { messageForm, offerForm, photoForm, read, reviewForm } from '../lib/inputs.js';
import { answerOffer, makeOffer } from '../lib/offers.js';
import { fileReport } from '../lib/reports.js';
import { addReview } from '../lib/sales.js';
import { signedIn } from '../lib/sessions.js';
import { messageView } from '../lib/views.js';

export function conversationRoutes(site) {
  const { limits } = site;
  const router = Router();
  router.param('id', checkId('chat'));
  router.param('photo', checkId('photo'));
  router.use(signedIn);

  router.get('/', async (req, res) => res.json(await inbox(site, req.user)));

  router.get('/:id', async (req, res) => {
    const chat = await findChat(req.params.id, req.user);
    const [shown] = await showChats(site, [chat], req.user);
    const photos = !shown.closed && (await canSendPhotos(chat, req.user));
    const conversation = { ...shown, canSendPhotos: photos };
    res.json({ conversation, ...(await history(site, chat)) });
  });

  router.get('/:id/messages', async (req, res) => {
    const chat = await findChat(req.params.id, req.user);
    res.json(await history(site, chat, req.query.before));
  });

  router.post('/:id/messages', limits.messages, async (req, res) => {
    const chat = await findChat(req.params.id, req.user);
    const message = await sendMessage(site, chat, req.user, read(messageForm, req.body));
    res.status(201).json({ message: messageView(site, message) });
  });

  router.post(
    '/:id/photos',
    limits.messages,
    // Before anything is taken in, so that a stranger's picture never even reaches the disk.
    async (req, res, next) => {
      req.chat = await findChat(req.params.id, req.user);
      await refusePhotos(req.chat, req.user);
      next();
    },
    site.uploads(1, 'Send one photo at a time.'),
    async (req, res, next) => {
      req.form = read(photoForm, req.body);
      if (!req.files.length) throw new Problem(400, 'Pick a photo first.');
      req.before = await findSent(req.chat, req.user, req.form);
      next();
    },
    limits.pictures,
    async (req, res) => {
      const { chat, user, files, form, before } = req;
      const message = await sendPhoto(site, chat, user, files[0], form, before);
      res.status(201).json({ message: messageView(site, message) });
    },
  );

  router.post('/:id/photos/:photo/report', limits.reports, async (req, res) => {
    const chat = await findChat(req.params.id, req.user);
    const { _id, from } = await findPhoto({ _id: req.params.photo, conversation: chat._id });
    const title = `Photo about ${chat.title}`;
    await fileReport(site, req, { kind: 'photo', target: _id, about: from, title });
    res.status(201).json({ ok: true });
  });

  router.post('/:id/offers', limits.messages, async (req, res) => {
    const chat = await findChat(req.params.id, req.user);
    const message = await makeOffer(site, chat, req.user, read(offerForm, req.body));
    res.status(201).json({ message: messageView(site, message) });
  });

  const answer = (status) => async (req, res) => {
    const chat = await findChat(req.params.id, req.user);
    await answerOffer(site, chat, req.user, req.params.offer, status);
    res.json({ ok: true });
  };
  router.post('/:id/offers/:offer/accept', answer('accepted'));
  router.post('/:id/offers/:offer/decline', answer('declined'));

  router.post('/:id/review', limits.messages, async (req, res) => {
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
