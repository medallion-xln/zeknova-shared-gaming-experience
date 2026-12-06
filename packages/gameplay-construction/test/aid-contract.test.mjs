import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../../../assets/index-02987539.js', import.meta.url), 'utf8');
function between(start, end) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first);
  assert.ok(first >= 0 && last > first);
  return source.slice(first, last);
}

function setup() {
  const project = { type: 'zek_grove', label: 'Sacred Grove', tension: -10, trust: 7, indicator: 'ecology', indicatorDelta: 4 };
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const relations = [];
  const ctx = vm.createContext({
    zR: function () {}, LR: function () {}, Date: { now: () => 1000000 }, He: clamp,
    zkClampDiplomacy: value => clamp(value, 0, 100), zkSaveDiplomacyCycle: game => relations.push(game.diplomacyTension),
    project,
  });
  vm.runInContext([
    between('function zkAidCooldownMs(', '\nfunction zkAidCooldownLabel('),
    'zR.prototype.' + between('beginZeknovanAidCooldown=function', '\nzR.prototype.renderZeknovanAidCooldown='),
    between('zR.prototype.applyZeknovanAidProject=function', '\nconst zkAidInitialize='),
  ].join('\n'), ctx);
  const game = new ctx.zR();
  const published = [];
  game.simulation = { resources: { trust: 20 }, indicators: { ecology: 30 } };
  game.diplomacyTension = 35;
  game.multiplayerRoom = { queueRelationEvent: event => published.push({ ...event }) };
  return { ctx, game, project, relations, published };
}

test('aid cooldown is 3–10 minutes and preserves the existing global maximum', () => {
  const { ctx, game } = setup();
  const record = {};
  assert.equal(ctx.zkAidCooldownMs({ tension: -10 }), 180000);
  assert.equal(ctx.zkAidCooldownMs({ tension: -30 }), 600000);
  assert.equal(game.beginZeknovanAidCooldown(record, { tension: -10 }), 180000);
  assert.equal(record.aidCooldownUntil, 1180000);
  game.zeknovanAidCooldownUntil = 2000000;
  game.beginZeknovanAidCooldown(record, { tension: -10 });
  assert.equal(record.aidCooldownUntil, 2000000);
});

test('aid placement publishes and persists diplomatic gains once per constructed record', () => {
  const { ctx, game, project, relations, published } = setup();
  const records = [];
  const record = { id: 'aid', type: 'zek_grove' };
  Object.assign(ctx, { records, record });
  vm.runInContext(`
    LR.prototype.place = function () { records.push(record); return record; };
    const zkAidPlace = LR.prototype.place;
    const zkAidProject = type => type === 'zek_grove' ? project : null;
    ${between('LR.prototype.place=function(point,resources,terrain)', '\n\nconst zkAidBindBuildFilters=')}
  `, ctx);
  const manager = new ctx.LR();
  manager.selectedType = 'zek_grove';
  manager.onZeknovanAidPlaced = (r, p) => game.applyZeknovanAidProject(r, p);
  assert.equal(manager.place({}, {}, {}), record);
  game.applyZeknovanAidProject(record, project);
  assert.equal(records.length, 1);
  assert.equal(record.beneficiary, 'zeknovan');
  assert.equal(record.aidProject, 'zek_grove');
  assert.equal(record.aidCooldownUntil, 1180000);
  assert.equal(record.aidEffectAppliedAt, 1000000);
  assert.equal(game.simulation.resources.trust, 27);
  assert.equal(game.simulation.indicators.ecology, 34);
  assert.deepEqual(relations, [25]);
  assert.deepEqual(published, [{ tensionDelta: -10, trustDelta: 7, reason: 'Sacred Grove completed' }]);
});

test('missing or completed aid records leave the cooldown and relations untouched', () => {
  const { game, project, relations, published } = setup();
  game.applyZeknovanAidProject(null, project);
  game.applyZeknovanAidProject({ aidEffectAppliedAt: 1 }, project);
  assert.equal(game.zeknovanAidCooldownUntil, undefined);
  assert.equal(relations.length, 0);
  assert.equal(published.length, 0);
});
