export function readCookie(header = '', name) {
  for (const pair of header.split(';')) {
    const [key, value] = pair.trim().split('=');
    if (key === name) return value;
  }
  return '';
}

const options = (config) => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: config.url.startsWith('https:'),
  path: '/',
});

export const setCookie = (res, config, name, value, maxAge) =>
  res.cookie(name, value, { ...options(config), maxAge });

export const clearCookie = (res, config, name) => res.clearCookie(name, options(config));
