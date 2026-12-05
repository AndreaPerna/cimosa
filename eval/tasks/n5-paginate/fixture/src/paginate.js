'use strict';

const PAGE_SIZE = 10;

function paginate(items, page) {
  const start = page * PAGE_SIZE;
  return {
    items: items.slice(start, start + PAGE_SIZE),
    page,
    totalPages: Math.floor(items.length / PAGE_SIZE),
  };
}

module.exports = { paginate };
