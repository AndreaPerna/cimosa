'use strict';

function formatRun(run) {
  return run.length >= 3 ? `${run[0]}-${run[run.length - 1]}` : run.join(',');
}

function formatRanges(numbers) {
  const sorted = [...new Set(numbers)].sort((left, right) => left - right);
  const runs = [];
  for (const number of sorted) {
    const currentRun = runs[runs.length - 1];
    if (currentRun && number === currentRun[currentRun.length - 1] + 1) currentRun.push(number);
    else runs.push([number]);
  }
  return runs.map(formatRun).join(',');
}

module.exports = { formatRanges };
