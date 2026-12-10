import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const [inventoryPath, evidence] = process.argv.slice(2);
assert(inventoryPath && evidence, 'Provide the inventory and evidence directory');
const json = async path => JSON.parse(await readFile(path));
const inventory = await json(inventoryPath);
const read = name => json(join(evidence, name + '.json'));
const [worlds, guardians, enemies, patrols, juggernaut, residents, forest, blender, assets] = await Promise.all([
  'native-worlds', 'guardian-practice', 'enemy-archetypes', 'patrols', 'juggernaut', 'residents',
  'forest-expedition', 'blender-roster', 'assets',
].map(read));

const rows = inventory.characters.map(entry => {
  const decode = assets.assets.find(row => row.path === entry.model);
  const imported = blender.rows.find(row => row.model === entry.model);
  const officer = worlds.worlds.filter(row => row.rank === entry.id && row.status === 'PASS');
  const guardian = guardians.find(row => row.id === entry.id && row.status === 'PASS_STAGED');
  const enemy = enemies.rows.find(row => row.role === entry.id && row.status === 'PASS_STAGED_LOAD');
  const defeated = patrols.flatMap(row => row.contacts).filter(row => row.start?.enemy.role === entry.id && row.pass);
  const resident = residents.roles.find(row => entry.id === `resident-${row.kind}`);
  const events = [];
  if (officer.length) events.push({ test: 'native-worlds', worlds: officer.map(row => row.id), shots: officer.flatMap(row => row.shots).length });
  if (guardian) events.push({ test: 'guardian-practice', phases: guardian.staged.phaseIds, dodge: guardian.staged.dodge, exited: guardian.staged.exited });
  if (enemy) events.push({ test: 'enemy-archetypes', movingJoints: enemy.jointChange, runAsset: enemy.runAsset });
  if (defeated.length) events.push({ test: 'patrols', defeatedByOfficer: defeated.length });
  if (entry.id === 'juggernaut' && juggernaut.status === 'PASS') events.push({ test: 'juggernaut', defeatedByOfficer: 1 });
  if (resident) events.push({ test: 'residents', moved: resident.moved, skeletalMotion: resident.skeletalMotion });
  if (entry.id === 'remote-officer' && forest.status === 'PASS') events.push({ test: 'forest-expedition', clients: forest.remoteMotion.map(client => client.states) });
  return {
    id: entry.id, name: entry.name, model: entry.model, category: entry.category, rigStatus: entry.rigStatus,
    authoredActionGaps: entry.actionsWithoutExactFileId, structuralDecode: decode?.status ?? 'PROCEDURAL',
    blender: imported?.status ?? null, sampleEvidence: events,
    fullCertification: false, remediation: entry.remediation,
  };
});
await writeFile(join(evidence, 'roster-results.json'), JSON.stringify({
  schema: 'ZGE26_RIGGING_EVIDENCE_V1',
  scope: 'Structural audits and scoped native test results. Full visual and motion acceptance is open.',
  characters: rows,
}, null, 2) + '\n');
console.log(`${rows.length} roster entries with certification evidence`);
