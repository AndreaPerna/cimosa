'use strict';

// Picks from the fullest location first, then by location name, so that an order touches few locations.
function allocate(stockByLocation, quantity) {
  const locations = [...stockByLocation].sort(([leftName, left], [rightName, right]) => right - left || (leftName < rightName ? -1 : 1));
  const picks = [];
  let missing = quantity;
  for (const [location, onHand] of locations) {
    if (missing === 0) break;
    const picked = Math.min(onHand, missing);
    if (picked > 0) picks.push({ location, quantity: picked });
    missing -= picked;
  }
  return picks;
}

module.exports = { allocate };
