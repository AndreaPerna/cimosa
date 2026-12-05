'use strict';

// Runs jobs in order with at most `concurrency` in flight. shouldStart({ job, activeCount, startedCount }) is checked
// synchronously at each launch; the first refusal stops all new launches and in-flight jobs finish.
async function runPool({ jobs, concurrency = 1, shouldStart, execute }) {
  let nextIndex = 0;
  let activeCount = 0;
  let stoppedReason = null;
  let firstError = null;

  async function work() {
    while (!stoppedReason && nextIndex < jobs.length) {
      const job = jobs[nextIndex];
      const decision = shouldStart({ job, activeCount, startedCount: nextIndex });
      if (!decision.ok) {
        stoppedReason = decision.reason;
        return;
      }
      nextIndex += 1;
      activeCount += 1;
      try {
        await execute(job);
      } catch (error) {
        firstError = firstError || error;
        stoppedReason = 'error';
      } finally {
        activeCount -= 1;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, work));
  if (firstError) throw firstError;
  return { started: nextIndex, stoppedReason, notStarted: jobs.slice(nextIndex) };
}

module.exports = { runPool };
