import { dayInIndia } from '../../../shared/format.js';
import { Day } from '../models/Day.js';

// Brevo's free plan sends 300 emails a day and keeps the rest until tomorrow, when a sign-up code
// is long out of date. So alerts leave a third of them alone, and nobody gets to use up the rest.
export const alertsPerDay = 200;
export const alertsPerPerson = 30;

// Runs `send` if there's still room today, and says whether the alert went out. `sender` is
// whoever it's about.
export async function sendAlert(sender, send) {
  const day = dayInIndia();
  const taken = [];
  const take = async (by, most) => {
    const { alerts } = await Day.findOneAndUpdate(
      { day, by },
      { $inc: { alerts: 1 } },
      { upsert: true, returnDocument: 'after' },
    );
    taken.push(by);
    return alerts <= most;
  };
  let sent = false;
  try {
    if ((await take(String(sender), alertsPerPerson)) && (await take('', alertsPerDay))) {
      await send();
      sent = true;
    }
  } finally {
    if (!sent) await Day.updateMany({ day, by: { $in: taken } }, { $inc: { alerts: -1 } });
  }
  return sent;
}
