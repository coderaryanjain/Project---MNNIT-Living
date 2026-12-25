import { z } from 'zod';
import { LIMITS } from '../../../shared/limits.js';
import { findSpot } from '../../../shared/spots.js';
import { Problem } from './errors.js';

/* eslint-disable no-control-regex */
const invisible =
  /[\u0000-\u0008\u000b-\u001f\u007f\u00ad\u115f\u1160\u200b\u202a-\u202e\u2060\u2066-\u2069\u2800\u3164\ufeff\uffa0]/g;
// Joiners and marks stay, because Hindi and emoji need them. But they aren't enough on their own.
const visible = /[\p{L}\p{N}\p{P}\p{S}]/u;
const tidyLine = (text) => text.normalize('NFC').replace(/\s+/g, ' ').replace(invisible, '').trim();
const tidyText = (text) =>
  text
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(invisible, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const tooLong = (max) => `Keep it under ${max} characters.`;

export const line = (max, empty) => {
  const text = z.string(empty ?? 'Write some text here.').transform(tidyLine);
  return text.pipe(
    z
      .string()
      .refine((value) => !empty || visible.test(value), empty)
      .max(max, tooLong(max)),
  );
};

export const text = (max, empty) => {
  const start = z.string(empty ?? 'Write some text here.').transform(tidyText);
  return start.pipe(
    z
      .string()
      .refine((value) => !empty || visible.test(value), empty)
      .max(max, tooLong(max)),
  );
};

const badEmail = 'That doesn’t look like an email address.';
export const email = z
  .string(badEmail)
  .trim()
  .toLowerCase()
  .max(200, badEmail)
  .pipe(z.email(badEmail));

// bcrypt only reads the first 72 bytes, so anything longer would be cut without a word.
export const password = z
  .string('Choose a password.')
  .min(LIMITS.password, `Use at least ${LIMITS.password} characters.`)
  .refine((value) => Buffer.byteLength(value) <= 72, 'Use 72 characters or fewer.');

export const code = z
  .string('It’s the 6 digits in the email.')
  .trim()
  .regex(/^\d{6}$/, 'It’s the 6 digits in the email.');

export const spot = z.string().refine((key) => findSpot(key), 'Pick a spot from the list.');

export const name = line(LIMITS.name, 'What should people call you?');

export const messageForm = z.object({
  text: text(LIMITS.message, 'Write a message first.'),
  clientId: z.string().min(1).max(80),
});

export const photoForm = messageForm.extend({ text: text(LIMITS.message).default('') });

export const wholeRupees = (message) =>
  z
    .number(message)
    .int(message)
    .min(1, message)
    .max(LIMITS.price, 'That’s more than anything here can cost.');

export const offerForm = z.object({
  amount: wholeRupees('Offer a whole number of rupees.'),
  clientId: z.string().min(1).max(80),
});

export const reviewForm = z.object({
  good: z.boolean('Say how it went.'),
  text: line(LIMITS.review).default(''),
});

export function read(schema, input) {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;
  const fields = {};
  for (const issue of result.error.issues) fields[issue.path[0] ?? 'form'] ??= issue.message;
  throw new Problem(400, 'Check what you filled in.', fields);
}
