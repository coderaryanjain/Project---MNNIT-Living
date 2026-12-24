import { price } from '../../../shared/format.js';
import { spotName } from '../../../shared/spots.js';
import { escapeHtml } from './html.js';

// Every email the site can send. `send` takes { to, subject, text, html }.
export function createMail(config, send = pickSender(config)) {
  const write = async (to, subject, lines, link) => {
    // Nobody can own an .invalid address, and the made-up people in the samples have those.
    if (to.endsWith('.invalid')) return;
    await send({ to, subject, text: asText(lines, link), html: asHtml(lines, link) });
  };
  const page = (path, label) => ({ url: config.url + path, label });

  return {
    code: (to, code, purpose) =>
      write(to, `${code} is your MNNIT Living code`, [
        reasons[purpose],
        { code },
        'It works for 10 minutes. If you didn’t ask for it, you can ignore this email.',
      ]),

    alreadyJoined: (to, signInWith) =>
      write(
        to,
        'You already have an MNNIT Living account',
        [
          `Someone just tried to join with this address, but you already have an account. Sign in with ${signInWith}.`,
          'If you’ve forgotten the password, you can reset it from the sign-in page. If this wasn’t you, nothing has changed.',
        ],
        page('/signin', 'Sign in'),
      ),

    newMessage: (to, { from, title, text, says, chat }) =>
      write(
        to,
        `${from} wrote to you about “${title}”`,
        [
          ...(says
            ? [says]
            : [
                `${from} wrote to you about ${title}:`,
                `“${text.length > 300 ? `${text.slice(0, 300)}…` : text}”`,
              ]),
          'You won’t get another email about this chat until you’ve read it. You can turn these off in Settings.',
        ],
        page(`/inbox/${chat}`, 'Reply'),
      ),

    wantedMatch: (to, { post, listing }) =>
      write(
        to,
        `Someone is selling what you’re looking for`,
        [
          `You’re looking for “${post.title}”, and this just went up: ${listing.title}, ${price(listing.price)}, at ${spotName(listing.spot)}.`,
          'You get one of these a day at most. You can turn them off in Settings.',
        ],
        page(`/item/${listing._id}`, 'Have a look'),
      ),

    report: (to, { kind, title, reason, details }) =>
      write(
        to,
        `Reported: ${title}`,
        [
          `Someone reported a ${kind === 'wanted' ? 'wanted post' : kind}: ${title}.`,
          `Reason: ${reason}.`,
          details,
        ].filter(Boolean),
        page('/admin', 'Open reports'),
      ),

    feedback: (to, { message, from }) =>
      write(to, 'Feedback on MNNIT Living', [message, from ? `From ${from}` : 'No address left.']),

    googleOpens: (to, address) =>
      write(
        to,
        'Google opens your account with another address now',
        [
          `From now on you can also get into your MNNIT Living account through Google as ${address}.`,
          'If that wasn’t you, turn it off in Settings and set a new password straight away.',
        ],
        page('/me/settings', 'Open Settings'),
      ),

    emailChanged: (to, email) =>
      write(to, 'Your sign-in address was changed', [
        `Your MNNIT Living account now signs in with ${email}.`,
        'If this wasn’t you, write to us from the feedback page straight away.',
      ]),
  };
}

const reasons = {
  signup: 'Here is the code to finish joining MNNIT Living:',
  reset: 'Here is the code to set a new password:',
  college: 'Here is the code to confirm your college address:',
  email: 'Here is the code to confirm your new sign-in address:',
  delete: 'Here is the code to delete your account:',
  google: 'Here is the code to let Google open your account with your college address:',
};

function asText(lines, link) {
  const parts = lines.map((item) => item.code ?? item);
  if (link) parts.push(`${link.label}: ${link.url}`);
  return parts.join('\n\n');
}

function asHtml(lines, link) {
  const body = lines.map((item) =>
    item.code
      ? `<p style="font-size:34px;font-weight:bold;letter-spacing:6px;margin:0 0 20px">${item.code}</p>`
      : `<p style="margin:0 0 20px">${escapeHtml(item).replace(/\n/g, '<br>')}</p>`,
  );
  if (link) {
    body.push(
      `<p style="margin:28px 0 0"><a href="${escapeHtml(link.url)}" style="background:#0E1F1B;color:#FFFFFF;padding:13px 20px;border-radius:3px;text-decoration:none;font-weight:bold;display:inline-block">${escapeHtml(link.label)}</a></p>`,
    );
  }
  return `<div style="background:#F1F5F3;padding:24px 12px;font:16px/1.5 Arial,sans-serif;color:#0E1F1B"><div style="max-width:520px;margin:auto;background:#FFFFFF"><p style="background:#4FD1BD;margin:0;padding:16px 24px;font-weight:bold;letter-spacing:1px">MNNIT LIVING</p><div style="padding:28px 24px 32px">${body.join('')}</div></div></div>`;
}

function pickSender(config) {
  return config.brevoKey ? throughBrevo(config) : toTerminal;
}

// Render's free plan blocks SMTP, so mail goes out over HTTPS.
function throughBrevo({ brevoKey, mailFrom }) {
  const [, name = 'MNNIT Living', address = mailFrom] = mailFrom.match(/^(.*?)\s*<(.+)>$/) ?? [];
  return async ({ to, subject, text, html }) => {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': brevoKey, 'content-type': 'application/json' },
      body: JSON.stringify({
        sender: { name, email: address },
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      throw new Error(`Brevo refused an email (${response.status}): ${await response.text()}`);
    }
  };
}

async function toTerminal({ to, subject, text }) {
  console.log(`\n--- Email to ${to}\n${subject}\n\n${text}\n---\n`);
}
