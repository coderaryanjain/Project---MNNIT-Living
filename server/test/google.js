import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const seconds = () => Math.floor(Date.now() / 1000);
const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

// Stands in for Google: a page to say yes or no on, and the exchange of a code for who said yes.
export async function startGoogle() {
  const settings = { id: 'client-1', secret: 'secret-1' };
  // What each code is good for. Google takes a code once.
  const codes = new Map();
  let claims = {};
  let down = false;

  // `asked` is the address our own server sent the browser to.
  function sayYes(asked) {
    const { searchParams } = new URL(asked);
    const code = randomUUID();
    codes.set(code, {
      back: searchParams.get('redirect_uri'),
      token: {
        iss: 'https://accounts.google.com',
        aud: settings.id,
        sub: '1',
        exp: seconds() + 3600,
        nonce: searchParams.get('nonce'),
        email_verified: true,
        ...claims,
      },
    });
    return back(searchParams, { code });
  }
  const sayNo = (asked) => back(new URL(asked).searchParams, { error: 'access_denied' });
  const back = (asked, answer) =>
    `${asked.get('redirect_uri')}?${new URLSearchParams({ state: asked.get('state'), ...answer })}`;

  async function exchange(req) {
    let body = '';
    for await (const chunk of req) body += chunk;
    const form = Object.fromEntries(new URLSearchParams(body));
    const known = codes.get(form.code);
    codes.delete(form.code);
    const right =
      known?.back === form.redirect_uri &&
      form.client_id === settings.id &&
      form.client_secret === settings.secret &&
      form.grant_type === 'authorization_code';
    if (!right) return [400, { error: 'invalid_grant' }];
    return [200, { access_token: 'a', id_token: `${part({})}.${part(known.token)}.signature` }];
  }

  const server = createServer(async (req, res) => {
    if (down) return req.socket.destroy();
    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname === '/token') {
      const [status, body] = await exchange(req);
      return res
        .writeHead(status, { 'content-type': 'application/json' })
        .end(JSON.stringify(body));
    }
    if (pathname !== '/ask') return res.writeHead(404).end();
    const asked = `http://localhost${req.url}`;
    const link = (to, text) => `<a href="${to.replaceAll('&', '&amp;')}">${text}</a>`;
    return res
      .writeHead(200, { 'content-type': 'text/html' })
      .end(
        `<title>Google</title>${link(sayYes(asked), 'Yes, go on')} ${link(sayNo(asked), 'Cancel')}`,
      );
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  // Another site for the browser, as the real one is: "localhost" and "127.0.0.1" share no cookies.
  settings.ask = `http://localhost:${port}/ask`;
  settings.tell = `http://127.0.0.1:${port}/token`;

  return {
    settings,
    sayYes,
    sayNo,
    // Who is signed in at Google from now on.
    be: (person) => (claims = person),
    fail: (on) => (down = on),
    stop: () => new Promise((resolve) => server.close(resolve)),
  };
}
