import { z } from 'zod';
import { LIMITS } from '../../../shared/limits.js';
import { REASONS, reasonName } from '../../../shared/reasons.js';
import { Report } from '../models/Report.js';
import { Problem } from './errors.js';
import { read, text } from './inputs.js';

const form = z.object({
  reason: z.enum(
    REASONS.map((reason) => reason.key),
    'Say what is wrong.',
  ),
  details: text(LIMITS.details).default(''),
});

export async function fileReport(site, req, { kind, target, about, title }) {
  const { reason, details } = read(form, req.body);
  const reporter = req.user._id;
  if (about && reporter.equals(about)) throw new Problem(400, 'You can’t report yourself.');
  if (await Report.exists({ reporter, target, status: 'open' })) return;

  await Report.create({ kind, target, about, title, reporter, reason, details });
  const to = site.config.feedbackEmail;
  if (to) {
    const about = { kind, title, reason: reasonName(reason), details };
    site.afterwards(site.mail.report(to, about));
  }
}
