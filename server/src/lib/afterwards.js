// Work that goes on after the answer has been sent, such as emails. Stopping waits for it.
export function createAfterwards() {
  const jobs = new Set();
  const afterwards = (job) => {
    const done = job.catch(console.error).finally(() => jobs.delete(done));
    jobs.add(done);
  };
  return Object.assign(afterwards, { finished: () => Promise.all(jobs) });
}
