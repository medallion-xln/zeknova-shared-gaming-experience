import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { localClient, localProjectServer } from '../tests/helpers/local-project-server.mjs';

const output = process.argv[2];
assert.ok(output, 'Supply an evidence JSON path.');
const server = await localProjectServer();
const report = { scope: 'Two independently enrolled officers on a disposable loopback PHP team' };
try {
  const a = localClient(server.base);
  const b = localClient(server.base);
  const enroll = (client, suffix) => client('api/session.php', { body: {
    displayName: `Officer ${suffix}`, email: `${suffix}@example.invalid`, teamName: 'ZGE34 Reset QA', teamCode: 'ZGE34-RESET-QA',
  } });
  const first = await enroll(a, 'a');
  const second = await enroll(b, 'b');
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  const { user: officerA } = first.body;
  const { user: officerB } = second.body;
  assert.notEqual(officerA.id, officerB.id);
  assert.equal(officerA.teamCode, officerB.teamCode);

  const {generation} = (await a('api/save.php')).body;
  const save = (client, user, suffix, civilizationScore) => client('api/save.php', { body: {
    expectedGeneration:generation, version: 4, user, civilizationScore, phase: 2,
    buildings: [{ id: `grid-${suffix}`, type: 'power', x: suffix === 'a' ? -20 : 20, y: 0, z: 0, health: 1000 }],
    worldProgress: {}, missionStats: {}, persistence: { baseRevision: 0, operationId: `reset-qa-${suffix}` },
  } });
  const saves = await Promise.all([save(a, officerA, 'a', 150), save(b, officerB, 'b', 400)]);
  assert.deepEqual(saves.map(({ status }) => status), [200, 200]);
  const before = await b('api/save.php');
  assert.deepEqual(before.body.save.buildings.map(({ id }) => id).sort(), ['grid-a', 'grid-b']);
  const scores = async () => {
    const response = await b('api/leaderboard.php');
    assert.equal(response.status, 200);
    return response.body.leaderboard.filter(({ teamCode }) => teamCode === officerB.teamCode)
      .map(({ score, archived }) => ({ score, archived }));
  };
  report.beforeReset = await scores();
  assert.ok(report.beforeReset.some(({ score, archived }) => score === 400 && !archived));

  assert.equal((await a('api/reset.php', { body: {expectedGeneration:generation} })).status, 200);
  const [afterA, afterB] = await Promise.all([a('api/save.php'), b('api/save.php')]);
  report.resetClearedSharedBuildings = [afterA, afterB].every(({ status, body }) => status === 200 && body.save.buildings.length === 0);
  report.afterReset = await scores();
  report.archivedTeamBest = report.afterReset.some(({ score, archived }) => score === 400 && archived);
  report.currentTeamScoreReset = report.afterReset.some(({ score, archived }) => score === 0 && !archived);
  report.status = report.resetClearedSharedBuildings && report.archivedTeamBest && report.currentTeamScoreReset ? 'PASS' : 'FAIL';
  process.exitCode = report.status === 'PASS' ? 0 : 1;
} catch (error) {
  report.status = 'ERROR';
  report.error = error.message;
  process.exitCode = 1;
} finally {
  await server.close();
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}
