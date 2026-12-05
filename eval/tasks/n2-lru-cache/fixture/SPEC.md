# LruCache

`src/lru-cache.js` exports a class `LruCache`: a least-recently-used cache with a fixed capacity.

- `new LruCache(capacity)`: `capacity` must be a positive integer, otherwise throws a `RangeError`.
- `get(key)`: returns the stored value, or `undefined` when the key is absent. A hit makes the key the most recently used.
- `set(key, value)`: stores the value and makes the key the most recently used (also when the key already exists, which replaces its value without changing the size). When the number of entries would exceed the capacity, the least recently used entry is evicted.
- `has(key)`: whether the key is stored. It does not change the recency order.
- `delete(key)`: removes the key; returns `true` if it was stored, otherwise `false`.
- `size`: a getter with the current number of entries.

Keys are compared like `Map` keys. Stored values may be `undefined`.
