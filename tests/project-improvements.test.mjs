import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { localProjectServer, localGameClient as localClient } from './helpers/local-project-server.mjs';
import { applicationPath } from '../platform/paths.js';
import { openingFacts, openingStepComplete, openingStorageKey } from '../src/game/OpeningExperience.js';
import { normalizeObjectiveLabel } from '../src/ui/MissionClarityDirector.js';
import { GameModeDirector } from '../src/game/GameModeDirector.js';
import { GAME_STYLES } from '../packages/zeknova-compat/src/directors.js';

for (const subpath of ['', 'zeknova']) test(`explicit routing and deployment assets work at /${subpath}`, async () => {
  const server = await localProjectServer({ subpath });
  try {
    for (const [query, entry] of [['', 'platform'], ['?utm_source=review', 'platform'], ['?game=unknown', 'platform'], ['?game=zeknova', 'game'], ['?demo=1', 'game'], ['?safe', 'game'], ['?boss=1&utm_campaign=launch', 'game']]) {
      const response = await fetch(server.base + query);
      assert.equal(response.headers.get('x-zge-entry'), entry, query);
      assert.equal(response.status, 200);
    }
    const response = await fetch(server.base);
    const html = await response.text();
    for (const [, asset] of html.matchAll(/(?:href|src)="(\.\/platform\/[^"#]+)"/g)) assert.equal((await fetch(new URL(asset, server.base))).status, 200, asset);
    for (const path of ['examples/studio/', 'examples/beacon-haven/', 'examples/orbital-outpost/']) {
      const html = await (await fetch(server.base + path)).text();
      const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
      for (const [name, asset] of Object.entries(map.imports)) {
        if (asset.endsWith('/')) continue;
        assert.equal((await fetch(new URL(asset, server.base + path))).status, 200, name);
      }
    }
  } finally { await server.close(); }
});

test('save, teammate sync, leaderboard and reset share one public team summary', async () => {
  const server = await localProjectServer();
  try {
    const a = localClient(server.base), b = localClient(server.base);
    const enrollment = (email) => ({ displayName: 'Review officer', email, teamName: 'Review Crew', teamCode: 'REVIEW-1234' });
    const user = (await a('api/session.php', { body: enrollment('a@example.invalid') })).body.user;
    const userB = (await b('api/session.php', { body: enrollment('b@example.invalid') })).body.user;
    const snapshot = (user, score, phase) => ({ version: 4, user, buildings: [], worldProgress: {}, civilizationScore: score, phase });
    assert.equal((await a('api/save.php', { body: snapshot(user, 42, 3) })).status, 200);
    assert.equal((await b('api/save.php', { body: snapshot(userB, 2, 1) })).status, 200);
    let rows = (await a('api/leaderboard.php')).body.leaderboard;
    assert.equal(rows.length, 1);
    assert.deepEqual({ name: rows[0].teamName, code: rows[0].teamCode, score: rows[0].score, phase: rows[0].phase }, { name: 'Review Crew', code: 'REVIEW-1234', score: 42, phase: 3 });
    const { createHash } = await import('node:crypto');
    const shared = JSON.parse(await readFile(`${server.data}/team-${createHash('sha256').update('REVIEW-1234').digest('hex')}.json`, 'utf8'));
    assert.equal(JSON.stringify(shared).includes('@example.invalid'), false, 'shared summary excludes private identity');
    assert.equal((await a('api/save.php', { body: ' '.repeat(2 * 1024 * 1024 + 1) })).status, 413);
    assert.equal((await a('api/reset.php', { body: {} })).status, 200);
    rows = (await a('api/leaderboard.php')).body.leaderboard;
    assert.equal(rows.find(row => !row.archived).score, 0);
    assert.equal(rows.find(row => !row.archived).phase, 1);
    assert.equal(rows.some(row => row.archived && row.score === 42), true);
  } finally { await server.close(); }
});

test('application links remain inside the deployment base', () => {
  const base = new URL('https://example.test/zeknova/');
  assert.equal(applicationPath('/examples/studio/', base), '/zeknova/examples/studio/');
  assert.equal(applicationPath('?game=zeknova', base), '/zeknova/?game=zeknova');
  assert.throws(() => applicationPath('../outside', base));
  assert.throws(() => applicationPath('https://other.test/', base));
});

test('training reads actual supplies, living structures and connected water', () => {
  const game = { user: { id: 'a', teamCode: 'one' }, simulation: { resources: { iron: 8 } }, buildings: { records: [{ type: 'power', x: 0, z: 0 }, { type: 'water', x: 31, z: 0 }] }, minedRockIds: new Set(['one']) };
  assert.equal(openingStepComplete('mine', openingFacts(game)), true);
  assert.equal(openingStepComplete('connect', openingFacts(game)), false);
  game.buildings.records[1].x = 20;
  assert.equal(openingStepComplete('connect', openingFacts(game)), true);
  game.buildings.records[0].health = 0;
  assert.equal(openingStepComplete('connect', openingFacts(game)), false);
  assert.notEqual(openingStorageKey(game.user), openingStorageKey({ id: 'b', teamCode: 'one' }));
  assert.notEqual(openingStorageKey(game.user), openingStorageKey({ id: 'a', teamCode: 'two' }));
  assert.equal(normalizeObjectiveLabel('Defeat guardian — Travel to Desert AO — Travel to Desert AO'), 'Defeat guardian — Travel to Desert AO');
});

test('training gates ambient attacks and hazards, preserves scripted encounters, and restores methods', () => {
  const calls = [];
  let protectedState = true;
  const patrol = { userData: { hostile: true } };
  const game = { openingExperience: { isProtected: () => protectedState }, enemies: [patrol], enemyProjectiles: [1],
    updateEnemies() { calls.push('enemies'); }, updateEnemyUnit(actor) { calls.push(actor.userData); }, updateEnemyProjectiles() { calls.push('projectile'); }, triggerHazard() { calls.push('hazard'); },
    updateEnemyPatrol(actor, delta) { calls.push(['patrol', actor, delta]); },
    removeEnemyProjectile(index) { this.enemyProjectiles.splice(index, 1); }, processEnemySpawning() { calls.push('spawn'); } };
  const director = Object.create(GameModeDirector.prototype);
  Object.assign(director, { game, mode: 'battle', installed: true });
  const original = game.updateEnemyUnit;
  director.installTrainingGates(); director.installAmbientSpawnGate();
  game.updateEnemies(.02); game.updateEnemyUnit(patrol, .03); game.triggerHazard(); game.processEnemySpawning(); game.updateEnemyProjectiles();
  assert.deepEqual(calls, [['patrol', patrol, .02], ['patrol', patrol, .03]]); assert.deepEqual(game.enemyProjectiles, []);
  game.updateEnemyUnit({ userData: { isMissionBoss: true } }); assert.deepEqual(calls.at(-1), { isMissionBoss: true });
  protectedState = false;
  game.updateEnemies(.04); game.triggerHazard(); game.processEnemySpawning();
  assert.deepEqual(calls.slice(3), ['enemies', 'hazard', 'spawn']);
  director.mode = 'civilian';
  game.updateEnemies(.05);
  game.updateEnemyUnit(patrol, .05);
  game.updateEnemyUnit({ userData: { isMissionBoss: true } }, .05);
  assert.deepEqual(calls.slice(6), ['enemies', ['patrol', patrol, .05], { isMissionBoss: true }]);
  director.dispose(); assert.equal(game.updateEnemyUnit, original);
});

test('every registered game stylesheet exists, including source director presentation', async () => {
  for (const [href] of GAME_STYLES) {
    const path = href.split('?')[0].replace(/^\.\//, '');
    assert.ok((await readFile(new URL('../' + path, import.meta.url))).length > 0, href);
  }
  for (const expected of ['game-missions', 'game-modes', 'game-themes', 'game-experience']) assert.ok(GAME_STYLES.some(([, id]) => id === expected));
});

test('frame metrics retain long foreground stalls and exclude pause/background time', async () => {
  const { activeFrameDuration } = await import('../src/game/FrameSampling.js');
  assert.equal(activeFrameDuration(100, 700), 600, 'a long hitch must not be clamped out of evidence');
  assert.equal(activeFrameDuration(100, 700, { hidden: true }), null);
  assert.equal(activeFrameDuration(100, 700, { paused: true }), null);
  assert.equal(activeFrameDuration(null, 700), null);
  assert.equal(activeFrameDuration(700, 100), null);
});

test('first contact waits until the player leaves training and the UI wrapper is disposable', () => {
  const originalWindow = globalThis.window;
  const listeners = new Map();
  globalThis.window = { addEventListener: (type, fn) => listeners.set(type, fn), removeEventListener: type => listeners.delete(type) };
  let protectedState = true, shown = 0;
  const show = () => { shown++; };
  const game = { openingExperience: { isProtected: () => protectedState }, ui: { showDiplomacy: show } };
  const director = Object.create(GameModeDirector.prototype);
  Object.assign(director, { game, installed: true });
  try {
    director.installTrainingDiplomacyGate();
    game.ui.showDiplomacy(); assert.equal(shown, 0); assert.equal(game.trainingDiplomacyPending, true);
    protectedState = false;
    listeners.get('zeknova:training-complete')(); assert.equal(shown, 1); assert.equal(game.trainingDiplomacyPending, false);
    listeners.get('zeknova:training-complete')(); assert.equal(shown, 1);
    director.dispose(); assert.equal(game.ui.showDiplomacy, show); assert.equal(listeners.size, 0);
  } finally {
    if (originalWindow === undefined) delete globalThis.window; else globalThis.window = originalWindow;
  }
});

test('first contact that opened before the training gate installed waits for training too', () => {
  const originalWindow = globalThis.window, originalDocument = globalThis.document;
  const listeners = new Map(), classes = new Set();
  const modal = { classList: { contains: c => classes.has(c), add: c => classes.add(c), remove: c => classes.delete(c) } };
  globalThis.window = { addEventListener: (type, fn) => listeners.set(type, fn), removeEventListener: type => listeners.delete(type) };
  globalThis.document = { getElementById: id => id === 'diplomacy-modal' ? modal : null };
  let protectedState = true;
  const show = () => classes.delete('hidden');
  // The campaign timer already opened the dialogue and marked it shown.
  const game = { diplomacyShown: true, openingExperience: { isProtected: () => protectedState }, ui: { showDiplomacy: show } };
  const director = Object.create(GameModeDirector.prototype);
  Object.assign(director, { game, installed: true });
  try {
    director.installTrainingDiplomacyGate();
    assert.equal(modal.classList.contains('hidden'), true, 'the dialogue closes while training is protected');
    assert.equal(game.trainingDiplomacyPending, true);
    protectedState = false;
    listeners.get('zeknova:training-complete')();
    assert.equal(modal.classList.contains('hidden'), false, 'the dialogue returns once training ends');
    director.dispose();
  } finally {
    if (originalWindow === undefined) delete globalThis.window; else globalThis.window = originalWindow;
    if (originalDocument === undefined) delete globalThis.document; else globalThis.document = originalDocument;
  }
});

test('snapshot and room use the same validated building types and timestamps', async () => {
  const server = await localProjectServer();
  try {
    const a = localClient(server.base);
    const user = (await a('api/session.php', { body: { displayName: 'Validation QA', email: 'records@example.invalid', teamName: 'Validation', teamCode: 'RECORD-1234' } })).body.user;
    const snapshot = building => ({ version: 4, user, buildings: [building], worldProgress: {} });
    for (const bad of [
      { id: 'invalid', type: 'invented' }, { id: '../invalid', type: 'power' },
      { id: 'invalid', type: 'power', x: 999 }, { id: 'invalid', type: 'power', health: 'NaN' },
    ]) assert.equal((await a('api/save.php', { body: snapshot(bad) })).status, 422);
    const building = { id: 'shared:relay.1', type: 'communications', x: -36, z: 0, biome: 'arctic', healthUpdatedAt: Date.now() + 86400000 };
    assert.equal((await a('api/save.php', { body: snapshot(building) })).status, 200);
    const saved = (await a('api/save.php')).body.save.buildings[0];
    assert.equal(saved.biome, 'desert'); assert.ok(saved.healthUpdatedAt <= Date.now());
    const room = await a('api/multiplayer.php', { body: { teamCode: user.teamCode, clientId: 'validator', player: {}, world: { buildings: [building] } } });
    assert.equal(room.body.world.buildings[0].id, building.id, 'stable IDs survive both transports');
    assert.ok(room.body.world.buildings[0].healthUpdatedAt <= Date.now());
    const { HUMAN_BUILDING_TYPES } = await import('../src/game/Buildings.js');
    for (const type of HUMAN_BUILDING_TYPES) assert.equal((await a('api/save.php', { body: snapshot({ id: 'type-' + type, type }) })).status, 200, type);
  } finally { await server.close(); }
});

test('camera foliage fading is local, reversible and preserves shared materials/collision', async () => {
  const { Scene, PerspectiveCamera, Group, Mesh, BoxGeometry, MeshStandardMaterial } = await import('../assets/vendor/three.module.min.js');
  const { CanopyOcclusionDirector } = await import('../src/game/CanopyOcclusionDirector.js');
  const scene = new Scene(), camera = new PerspectiveCamera(), player = new Group();
  const geometry = new BoxGeometry(3, 3, 3), material = new MeshStandardMaterial();
  const tree = new Mesh(geometry, material), neighbor = new Mesh(geometry, material);
  tree.position.set(0, 1.3, 4); neighbor.position.set(10, 1.3, 4); camera.position.set(0, 1.3, 8);
  scene.add(camera, player, tree, neighbor); scene.updateMatrixWorld(true);
  const game = { camera, player: { group: player }, terrain: { harvestableTrees: [tree, neighbor] }, mode: 'explore' };
  const director = new CanopyOcclusionDirector({ game });
  director.update();
  assert.notEqual(tree.material, material); assert.equal(tree.material.opacity, .18);
  assert.equal(neighbor.material, material); assert.equal(material.opacity, 1); assert.equal(tree.visible, true);
  let disposed = 0; tree.material.addEventListener('dispose', () => disposed++);
  game.mode = 'command'; director.update(); assert.equal(tree.material, material); assert.equal(disposed, 1);
  game.mode = 'explore'; director.update(); director.dispose(); assert.equal(tree.material, material);
  geometry.dispose(); material.dispose();
});

test('bootstrap completes global contract prerequisites before importing their consumers', async () => {
  const { loadOrderedModules } = await import('../packages/zeknova-compat/src/sourceModules.js');
  let identity = false, knowledge = false;
  const entries = await loadOrderedModules(['identity', 'knowledge', 'observation'], async path => {
    await new Promise(resolve => setTimeout(resolve, path === 'identity' ? 20 : 1));
    if (path === 'identity') identity = true;
    if (path === 'knowledge') { assert.equal(identity, true); knowledge = true; }
    if (path === 'observation') assert.equal(knowledge, true);
    return { path };
  });
  assert.deepEqual(entries.map(([path]) => path), ['identity', 'knowledge', 'observation']);
  await assert.rejects(loadOrderedModules(['broken', 'unreachable'], async path => { assert.equal(path, 'broken'); throw Error('missing prerequisite'); }), /missing prerequisite/);
  const { DIRECTORS } = await import('../packages/zeknova-compat/src/directors.js');
  assert.equal(DIRECTORS.find(director => director.id === 'legacy-source-modules').failurePolicy, 'fatal');
});
