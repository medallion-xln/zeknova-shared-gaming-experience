// ZGE-29 D008: world Juggernaut slots must not spawn inside reach of officer arrival points.
// Runs the shipping bundle's own placement code in a VM sandbox with a flat, dry terrain stub.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../assets/index-02987539.js', import.meta.url), 'utf8');
const start = source.indexOf('const ZK_JUGGERNAUT_SPAWN_CLEARANCE='), end = source.indexOf('function spawnWorldJuggernaut', start);
assert.ok(start > 0 && end > start, 'D008 placement block present in the shipping bundle');

const AREAS = [['forest', -72], ['desert', -36], ['highlands', 0], ['arctic', 36], ['wetlands', 72]].map(([id, x]) => ({ id, center: { x, z: 0 }, radius: 18 }));
const band = 180 / 5, aoAt = x => AREAS[Math.min(4, Math.max(0, Math.floor((x + 90) / band)))];
class V { constructor(x, y, z) { Object.assign(this, { x, y, z }); } }
const terrain = { findSafeSpawn: (x, z) => new V(x, 1, z), isWaterAt: () => false, isObstacleAt: () => false, heightAt: () => 1 };
const context = vm.createContext({ zkAreasOfOperation: AREAS, zkAOAt: aoAt, Kt: { clamp: (v, a, b) => Math.min(b, Math.max(a, v)) }, w: V, Math, Number });
vm.runInContext(source.slice(start, end) + ';globalThis.place=worldJuggernautSpawnPoint;globalThis.arrivals=zkOfficerArrivalPoints;', context);
const slots = AREAS.flatMap(a => [0, 1].map(index => ({ biome: a.id, index })));
const original = d => { const a = AREAS.find(x => x.id === d.biome), angle = (d.index * Math.PI + d.biome.length * 1.91) % (Math.PI * 2), r = Math.max(8, 18 * .62); return { x: a.center.x + Math.cos(angle) * r, z: a.center.z + Math.sin(angle) * r }; };

test('the original slot formula put Highlands Juggernauts inside 26 m of the extraction point (documents the defect)', () => {
  const near = slots.filter(d => d.biome === 'highlands').map(original).map(p => Math.hypot(p.x, p.z - 6));
  assert.ok(near.every(d => d < 26), JSON.stringify(near));
});

test('every slot keeps 26 m from all officer arrival points and stays in its biome', () => {
  const game = { terrain }, points = context.arrivals(game);
  assert.ok(points.length >= 7, 'extraction, team spawn and five AO arrivals');
  for (const d of slots) {
    const p = context.place(game, d);
    assert.ok(p, `${d.biome}-${d.index + 1} placed`);
    const min = Math.min(...points.map(a => Math.hypot(a.x - p.x, a.z - p.z)));
    assert.ok(min >= 26, `${d.biome}-${d.index + 1} is ${min.toFixed(1)} m from an arrival point`);
    assert.equal(aoAt(p.x).id, d.biome, `${d.biome}-${d.index + 1} left its biome band`);
  }
});

test('slots that were already clear keep their original position', () => {
  const game = { terrain }, points = context.arrivals(game);
  for (const d of slots) {
    const o = original(d), clear = points.every(a => Math.hypot(a.x - o.x, a.z - o.z) >= 26);
    if (!clear) continue;
    const p = context.place(game, d); assert.ok(Math.hypot(p.x - o.x, p.z - o.z) < 1e-9, `${d.biome}-${d.index + 1} moved`);
  }
});
