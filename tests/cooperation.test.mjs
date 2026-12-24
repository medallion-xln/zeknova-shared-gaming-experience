import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { localProjectServer, localGameClient as localClient } from './helpers/local-project-server.mjs';

const run = promisify(execFile);
test('teammates exchange authenticated, bounded signals through the existing room', async () => {
  const server = await localProjectServer();
  try {
    const a = localClient(server.base), b = localClient(server.base), outsider = localClient(server.base);
    const enroll = (name, teamCode = 'COOP-1234') => ({ displayName: name, email: `${name}@example.invalid`, teamName: teamCode, teamCode });
    const userA = (await a('api/session.php', { body: enroll('alice') })).body.user;
    await b('api/session.php', { body: enroll('bob') });
    await outsider('api/session.php', { body: enroll('outsider', 'OTHER-1234') });
    const heartbeat = (clientId, signal) => ({ teamCode: userA.teamCode, clientId, player: { x: 0, z: 0 }, world: { buildings: [] }, ...(signal ? { signal } : {}) });
    const signal = { id: 'rally-1', kind: 'rally', x: 12, z: 8, displayName: 'Forged officer', userId: 'forged', expiresAt: Number.MAX_SAFE_INTEGER };
    const sent = await a('api/multiplayer.php', { body: heartbeat('a', signal) });
    assert.equal(sent.body.cooperation.ack, 'rally-1');
    let received = (await b('api/multiplayer.php', { body: heartbeat('b') })).body.cooperation.signals[0];
    assert.equal(received.displayName, 'alice'); assert.equal(received.userId, userA.id);
    assert.equal(received.expiresAt - received.createdAt, 90);
    const duplicate = await a('api/multiplayer.php', { body: heartbeat('a', signal) });
    assert.equal(duplicate.body.cooperation.ack, 'rally-1');
    assert.deepEqual(duplicate.body.cooperation.signals[0], received);
    const cooldown = await a('api/multiplayer.php', { body: heartbeat('a', { ...signal, id: 'rally-2' }) });
    assert.equal(cooldown.body.cooperation.reason, 'signal-cooldown');
    const invalid = await a('api/multiplayer.php', { body: heartbeat('a', { ...signal, id: 'rally-3', x: 999 }) });
    assert.equal(invalid.body.cooperation.reason, 'invalid-signal');
    assert.equal((await outsider('api/multiplayer.php', { body: heartbeat('outsider') })).status, 403);
    const buildings = ['power', 'water', 'communications', 'defense'].map((type, i) => ({ id: `coop-${type}`, type, x: i * 2, z: 0, health: 1000 }));
    const online = await a('api/multiplayer.php', { body: { ...heartbeat('a'), world: { buildings } } });
    assert.equal(online.body.cooperation.objective.complete, true);
    assert.equal(online.body.cooperation.objective.contributors, 1);
    const destroyed = await a('api/multiplayer.php', { body: { ...heartbeat('a'), world: { buildings: [{ ...buildings[3], health: 0, healthUpdatedAt: Date.now() }] } } });
    assert.equal(destroyed.body.cooperation.objective.complete, false);
    assert.equal(destroyed.body.cooperation.objective.steps.defense, false);
  } finally { await server.close(); }
});

test('expired team signals are discarded using server time and the room stays bounded', async () => {
  const script = `require 'api/cooperation.php'; $room=['signals'=>[]];
    for($i=0;$i<80;$i++) zeknova_team_signals($room, ['signal'=>['id'=>'p'.$i,'kind'=>'build','x'=>0,'z'=>0]], ['id'=>'u'.$i,'displayName'=>'Crew'], 100);
    $peak=count($room['signals']);
    $result=zeknova_team_signals($room, [], ['id'=>'u0'], 191);
    echo json_encode(['peak'=>$peak,'remaining'=>count($result['signals'])]);`;
  const { stdout } = await run('php', ['-r', script], { cwd: new URL('../', import.meta.url).pathname });
  assert.deepEqual(JSON.parse(stdout), { peak: 64, remaining: 0 });
});

test('the outpost requires living structures with direct utility connections', async () => {
  const script = `require 'api/cooperation.php'; $buildings=[['type'=>'power','x'=>0,'z'=>0],['type'=>'water','x'=>31,'z'=>0],['type'=>'communications','x'=>0,'z'=>0],['type'=>'defense','x'=>0,'z'=>0]];
    $disconnected=zeknova_first_outpost($buildings);$buildings[1]['x']=30;$connected=zeknova_first_outpost($buildings);
    echo json_encode(['disconnected'=>$disconnected['complete'],'connected'=>$connected['complete']]);`;
  const { stdout } = await run('php', ['-r', script], { cwd: new URL('../', import.meta.url).pathname });
  assert.deepEqual(JSON.parse(stdout), { disconnected: false, connected: true });
});
