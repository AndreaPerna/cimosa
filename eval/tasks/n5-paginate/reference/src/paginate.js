'use strict';

const DEFAULT_PAGE_SIZE = 10;

function paginate(items, page, pageSize = DEFAULT_PAGE_SIZE) {
  if (!Number.isInteger(pageSize) || pageSize < 1) throw new RangeError('pageSize must be a positive integer');
  const totalItems = items.length;
  const totalPages = Math.ceil(totalItems / pageSize);
  if (!Number.isInteger(page) || page < 1 || page > Math.max(totalPages, 1)) {
    throw new RangeError(`page must be an integer between 1 and ${Math.max(totalPages, 1)}`);
  }
  const start = (page - 1) * pageSize;
  return { items: items.slice(start, start + pageSize), page, pageSize, totalItems, totalPages };
}

module.exports = { paginate };
