const EVERY = 10 * 60 * 1000;

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function isDaytime(date = new Date()) {
  const time = clock.format(date);
  return time >= '06:30' || time < '02:00';
}

// Render's free server falls asleep after 15 minutes without a visit, and the next visitor waits a
// minute for it. So in the daytime the site visits itself. At night it may sleep: an account has 750
// free hours a month for everything in it, and once they're gone it's all off until the next month.
export function stayAwake({ keepAwake, url }, ask = fetch) {
  if (!keepAwake) return () => {};
  const timer = setInterval(async () => {
    if (!isDaytime()) return;
    try {
      const answer = await ask(`${url}/healthz`, { signal: AbortSignal.timeout(60_000) });
      await answer.text();
    } catch (error) {
      console.error(`Couldn't call ${url} to stay awake: ${error.message}`);
    }
  }, EVERY);
  return () => clearInterval(timer);
}
