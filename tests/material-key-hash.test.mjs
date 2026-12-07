import assert from 'node:assert/strict';
import test from 'node:test';
import { cacheMaterialKeyHashes } from '../src/game/MaterialKeyHash.js';

test('material signatures reuse the native hash only for equal strings', () => {
  const calls = [];
  const hash = cacheMaterialKeyHashes(key => { calls.push(key); return calls.length - 1; });
  const base = 'picasso:toon,front,uv,index,0,true';
  assert.equal(hash(base), 0);
  assert.equal(hash(['picasso:toon', 'front', 'uv', 'index', '0', 'true'].join(',')), 0);
  for (const [from, to] of [['toon','pbr'], ['front','back'], ['uv','uv2'], ['0','1'], ['true','false']]) {
    assert.ok(hash(base.replace(from, to)) > 0);
  }
  assert.equal(hash(base), 0);
  assert.equal(calls.length, 6);
});

test('the signature cache bounds both entry count and retained key length', () => {
  let calls = 0;
  const hash = cacheMaterialKeyHashes(key => { calls++; return key.length; });
  for (let i = 0; i < 257; i++) hash(String(i));
  assert.equal(hash('256'), 3);
  assert.equal(calls, 257);
  assert.equal(hash('0'), 1);
  assert.equal(calls, 258);
  const longKey = 'x'.repeat(4097);
  assert.equal(hash(longKey), hash(longKey));
  assert.equal(calls, 260);
});
