// An error whose message is meant for the person using the site.
export class Problem extends Error {
  constructor(status, message, fields, more) {
    super(message);
    this.status = status;
    this.fields = fields;
    this.more = more;
  }
}

export const notFound = (what = 'page') => new Problem(404, `We couldn’t find that ${what}.`);

const known = {
  'entity.parse.failed': [400, 'That request didn’t make sense.'],
  'entity.too.large': [413, 'That’s too big to send.'],
};

// Express recognises error handlers by their four arguments.
export function sendProblem(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof Problem) {
    const { status, message, fields, more } = error;
    return res.status(status).json({ error: message, ...(fields && { fields }), ...more });
  }
  const [status, message] = known[error.type] ?? [
    500,
    'Something broke on our side. Try again in a minute.',
  ];
  if (status === 500) console.error(error);
  return res.status(status).json({ error: message });
}
