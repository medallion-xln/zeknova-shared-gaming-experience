// The renderer includes custom shader hooks, geometry, sampler settings and
// render context in this string. Reuse only the hash of an exact match.
export function cacheMaterialKeyHashes(hash) {
  const hashes = new Map();
  return key => {
    if (key.length > 4096) return hash(key);
    const previous = hashes.get(key);
    if (previous !== undefined) return previous;
    const value = hash(key);
    if (hashes.size === 256) hashes.delete(hashes.keys().next().value);
    hashes.set(key, value);
    return value;
  };
}
