import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { authorityHttpClient, authorityServer } from './helpers/authority-server.mjs';

const hash = text => createHash('sha256').update(text).digest('hex');

for (const hasRoom of [true, false]) {
  test('returning officer upgrade with ' + (hasRoom ? 'room and archive' : 'archive only'), async () => {
    const server = await authorityServer();
    try {
      const team = 'UPGRADE';
      const clients = Array.from({length:3}, () => authorityHttpClient(server.base));
      const users = await Promise.all(clients.map((client, i) => client.enroll('officer'+i, team)));
      const file = name => join(server.directory,'data',name);
      const write = (name, data) => writeFile(file(name), JSON.stringify(data));
      const read = client => client.request('api/save.php',undefined,{method:'GET'}).then(r => r.body);
      const date = '2026-01-20T12:00:00+00:00', run = '123456789abcdeff';
      const summary = {teamCode:team, teamName:team, phase:1,score:0};
      const archiveName = 'team-'+hash(team)+'-run-'+run+'.json';
      await write(archiveName, {archivedAt:date,summary:{...summary,score:400}});
      const archivedBytes = await readFile(file(archiveName));
      await write('team-'+hash(team)+'.json',{version:1,revision:1,buildings:[],worldProgress:{},summary,updatedAt:date});
      if (hasRoom) await write('room-'+hash(team)+'.json',{world:{gameId:run,resetAt:date}});
      for (const [i,user] of users.entries()) {
        // A prior save in the same second is ambiguous. A later server stamp or a
        // matching run ID identifies a real save made after the legacy reset.
        const personal = {version:4,user,updatedAt:i===1?'2026-01-20T12:00:01+00:00':date,
          phase:4,civilizationScore:400,player:{x:42,z:10,xp:42},buildings:[],
          zge:{schema:'zge.save-extension.v1',player:{xp:42,rankXp:7}},
          simulation:{resources:{minerals:65}},missionStats:{bossDefeats:{grid:true},claimedBossRewards:['sunscar']}};
        if (i===2) personal.gameId=run;
        await write('save-'+hash(team+':'+user.id)+'.json',personal);
      }
      for (const client of clients.slice(1)) assert.equal((await read(client)).save.civilizationScore,400);
      const client=clients[0];
      const fresh=await read(client);
      assert.equal(fresh.save.phase,1);
      assert.equal(fresh.save.civilizationScore,0);
      assert.deepEqual(fresh.save.missionStats,{});
      assert.equal(fresh.save.player,undefined);
      assert.equal(fresh.save.simulation,undefined);
      assert.deepEqual(fresh.save.zge.player,{xp:42,rankXp:7});
      // An early autosave can precede the client's XP restore callback.
      const firstSave={...fresh.save,player:{x:1,z:2,xp:0},zge:{schema:'zge.save-extension.v1',player:{xp:0,rankXp:0}},
        missionStats:{bossDefeats:{},claimedBossRewards:[]},expectedGeneration:fresh.generation,persistence:{operationId:'after-upgrade'}};
      assert.equal((await client.request('api/save.php',firstSave)).status,200);
      const reload=await read(client);
      assert.equal(reload.generation,fresh.generation);
      assert.equal(reload.save.civilizationScore,0);
      assert.equal(reload.save.phase,1);
      assert.deepEqual(reload.save.missionStats.bossDefeats,{});
      assert.deepEqual(reload.save.missionStats.claimedBossRewards,[]);
      assert.deepEqual(reload.save.zge.player,{xp:42,rankXp:7});
      assert.equal(reload.save.player.x,1);
      const scores=(await client.request('api/leaderboard.php',undefined,{method:'GET'})).body.leaderboard;
      assert.deepEqual(scores.map(r=>[r.archived,r.score]),[[true,400],[false,0]]);
      const nextSave=reload.save;
      nextSave.missionStats.bossDefeats.water={id:'new-guardian'};
      nextSave.persistence={operationId:'new-progress'};
      assert.equal((await client.request('api/save.php',{...nextSave,expectedGeneration:fresh.generation})).status,200);
      assert.deepEqual((await read(client)).save.missionStats.bossDefeats,{water:{id:'new-guardian'}});
      assert.deepEqual(await readFile(file(archiveName)),archivedBytes);
    } finally { await server.close(); }
  });
}
