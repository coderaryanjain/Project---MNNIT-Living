import { dayInIndia } from '../../../shared/format.js';
import { Day } from '../models/Day.js';

// Brevo's free plan sends 300 emails a day and keeps the rest until tomorrow, when a sign-up code
// is long out of date. So alerts leave a third of them alone.
export const alertsPerDay = 200;

export async function mayAlert() {
  const { alerts } = await Day.findOneAndUpdate(
    { day: dayInIndia() },
    { $inc: { alerts: 1 } },
    { upsert: true, returnDocument: 'after' },
  );
  return alerts <= alertsPerDay;
}
