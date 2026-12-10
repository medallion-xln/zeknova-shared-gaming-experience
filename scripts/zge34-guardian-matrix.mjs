import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { performanceGrade } from '../src/game/BossSystem.js';
import { scores } from '../src/game/encounters/CampaignScores.js';

const [output] = process.argv.slice(2);
assert.ok(output, 'Specify an evidence JSON path.');
const assisted = JSON.parse(await readFile(new URL('../docs/engine/evidence/zge32/playthrough.json', import.meta.url), 'utf8'));
assert.equal(assisted.missions.length, 12);
const guardians = assisted.missions.map((mission) => {
  assert.ok(mission.defeated);
  const phrases = scores[mission.boss];
  assert.equal(phrases.length, 3);
  assert.equal(new Set(phrases.map(({ forms }) => forms.join(','))).size, 3);
  return {
    guardian: mission.bossName, mission: mission.missionId, observedGrade: mission.grade, seconds: mission.fight.seconds,
    deaths: mission.telemetry.playerDeaths, shots: mission.fight.shots, specials: mission.fight.specials,
    observedPhases: mission.fight.phases,
    authoredPhases: phrases.map(({ name, forms, counter }) => ({ name, forms, counter })),
  };
});

const scoreProfiles = [
  ['Stationary fire', [.15, .35, .15, .5, .6], 'C'],
  ['Mobile combat', [.65, .6, .62, 1, .85], 'B'],
  ['Evasion-heavy combat', [.9, .45, .9, 1, .85], 'A'],
  ['Efficient weak-point targeting', [.8, .85, .78, 1, .9], 'S'],
  ['Weapon and ability combinations', [.95, .9, .95, 1, .95], 'S+'],
].map(([name, values, expected]) => {
  const metrics = Object.fromEntries(['damageAvoidance', 'timeScore', 'telegraphAvoidance', 'teamSurvival', 'infrastructureProtection']
    .map((key, index) => [key, values[index]]));
  const result = performanceGrade(metrics);
  assert.equal(result.grade, expected, name);
  return { name, metrics, ...result };
});

await writeFile(output, JSON.stringify({
  observedSource: 'ZGE-32 assisted browser run',
  projectedSource: 'Authored score function fed fixed metric profiles. Profiles are not observed combat outcomes.',
  guardians, scoreProfiles,
}, null, 2) + '\n');
console.log(`Recorded ${guardians.length} Guardian rows and verified ${scoreProfiles.length} fixed scoring profiles.`);
