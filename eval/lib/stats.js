'use strict';

const Z_95 = 1.959963984540054;

// Wilson score interval for k successes out of n; null when n is 0.
function wilsonInterval(successes, total, z = Z_95) {
  if (!(total > 0)) return null;
  const proportion = successes / total;
  const zSquared = z * z;
  const denominator = 1 + zSquared / total;
  const center = (proportion + zSquared / (2 * total)) / denominator;
  const halfWidth = (z * Math.sqrt((proportion * (1 - proportion)) / total + zSquared / (4 * total * total))) / denominator;
  return { lower: Math.max(0, center - halfWidth), upper: Math.min(1, center + halfWidth) };
}

// Newcombe hybrid score interval (method 10) for the difference of two proportions, right minus left.
function newcombeDifference(leftSuccesses, leftTotal, rightSuccesses, rightTotal) {
  const leftInterval = wilsonInterval(leftSuccesses, leftTotal);
  const rightInterval = wilsonInterval(rightSuccesses, rightTotal);
  if (!leftInterval || !rightInterval) return null;
  const leftProportion = leftSuccesses / leftTotal;
  const rightProportion = rightSuccesses / rightTotal;
  const difference = rightProportion - leftProportion;
  const lower = difference - Math.sqrt((rightProportion - rightInterval.lower) ** 2 + (leftInterval.upper - leftProportion) ** 2);
  const upper = difference + Math.sqrt((rightInterval.upper - rightProportion) ** 2 + (leftProportion - leftInterval.lower) ** 2);
  return { difference, lower: Math.max(-1, lower), upper: Math.min(1, upper) };
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function summarizeValues(values) {
  const numbers = values.filter((value) => typeof value === 'number' && Number.isFinite(value));
  if (numbers.length === 0) return null;
  return { n: numbers.length, mean: numbers.reduce((sum, value) => sum + value, 0) / numbers.length, median: median(numbers), min: Math.min(...numbers), max: Math.max(...numbers) };
}

module.exports = { wilsonInterval, newcombeDifference, median, summarizeValues };
