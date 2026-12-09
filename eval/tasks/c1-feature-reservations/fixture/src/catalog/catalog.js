'use strict';
const { InventoryError } = require('../errors');
const { normalizeSku } = require('./sku');

class Catalog {
  #products = new Map();

  add({ sku, name, reorderLevel = 0 }) {
    const normalizedSku = normalizeSku(sku);
    if (this.#products.has(normalizedSku)) throw new InventoryError('DUPLICATE_PRODUCT', `product ${normalizedSku} already exists`);
    if (typeof name !== 'string' || name.trim() === '') throw new InventoryError('INVALID_PRODUCT', 'a product needs a name');
    if (!Number.isSafeInteger(reorderLevel) || reorderLevel < 0) throw new InventoryError('INVALID_PRODUCT', 'the reorder level must be zero or a positive integer');
    const product = Object.freeze({ sku: normalizedSku, name: name.trim(), reorderLevel });
    this.#products.set(normalizedSku, product);
    return product;
  }

  get(sku) {
    const product = this.#products.get(normalizeSku(sku));
    if (!product) throw new InventoryError('UNKNOWN_PRODUCT', `unknown product: ${sku}`);
    return product;
  }

  list() {
    return [...this.#products.values()].sort((left, right) => (left.sku < right.sku ? -1 : 1));
  }
}

module.exports = { Catalog };
