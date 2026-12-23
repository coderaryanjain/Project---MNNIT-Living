import { Router } from 'express';
import { z } from 'zod';
import { LIMITS } from '../../../shared/limits.js';
import { email, read, text } from '../lib/inputs.js';
import { Feedback } from '../models/Feedback.js';

const form = z.object({
  message: text(LIMITS.feedback, 'Write something first.'),
  email: email.or(z.literal('')).optional(),
});

export function feedbackRoutes(site) {
  const router = Router();
  router.post('/', site.limits.feedback, async (req, res) => {
    const { message, email } = read(form, req.body);
    const from = req.user?.email ?? email;
    await Feedback.create({ user: req.user?._id, email: from || undefined, message });
    const to = site.config.feedbackEmail;
    if (to) site.mail.feedback(to, { message, from }).catch(console.error);
    res.status(201).json({ ok: true });
  });
  return router;
}
