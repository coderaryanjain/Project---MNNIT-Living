import { LIMITS } from '../../../shared/limits.js';

const issuers = ['https://accounts.google.com', 'accounts.google.com'];

// Joining and signing in with Google. All of it happens here and in redirects, so none of Google's
// code runs on our pages.
export function createGoogle({ google, url }) {
  if (!google) return null;
  const { id, secret, ask, tell } = google;
  const back = `${url}/api/auth/google/callback`;

  return {
    // Where to send someone so that Google asks them.
    askFor: ({ state, nonce }) =>
      `${ask}?${new URLSearchParams({
        client_id: id,
        response_type: 'code',
        scope: 'openid email profile',
        redirect_uri: back,
        state,
        nonce,
        // On a shared computer someone else may still be signed in at Google.
        prompt: 'select_account',
      })}`,

    // Trades the code they came back with for who they are.
    async whoIs(code, nonce) {
      const response = await fetch(tell, {
        method: 'POST',
        body: new URLSearchParams({
          code,
          client_id: id,
          client_secret: secret,
          redirect_uri: back,
          grant_type: 'authorization_code',
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        throw new Error(`Google refused a code (${response.status}): ${await response.text()}`);
      }
      // This comes straight from Google over https in answer to our secret, and then, by Google's
      // own rules, its signature needs no check. What it says does.
      const { id_token: token } = await response.json();
      const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
      const wrong = [
        !issuers.includes(claims.iss) && 'issuer',
        claims.aud !== id && 'audience',
        !(claims.exp * 1000 > Date.now()) && 'expiry',
        claims.nonce !== nonce && 'nonce',
        !claims.email && 'address',
      ].filter(Boolean);
      if (wrong.length) throw new Error(`Google's answer has the wrong ${wrong.join(', ')}`);
      return {
        email: claims.email.toLowerCase(),
        name: withoutCapitals(withoutNumber(claims.name ?? '')),
        checked: String(claims.email_verified) === 'true',
      };
    },
  };
}

// College accounts can carry the registration number, and names are public here.
const withoutNumber = (name) =>
  name
    .slice(0, 200)
    .replace(/[\p{L}\p{M}\p{N}]*\d{4,}[\p{L}\p{M}\p{N}]*/gu, ' ')
    .replace(/[([]\s*[)\]]/g, ' ')
    .replace(/^[\s\p{P}]+|[\s\-–_,/]+$/gu, '')
    .replace(/\s+/g, ' ')
    .slice(0, LIMITS.name)
    .trim();

// And they're often all in capitals.
const withoutCapitals = (name) =>
  /\p{Ll}/u.test(name)
    ? name
    : name.replace(/(\p{L})([\p{L}\p{M}]*)/gu, (_, first, rest) => first + rest.toLowerCase());
