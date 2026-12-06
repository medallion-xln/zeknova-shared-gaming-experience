import assert from 'node:assert/strict';
import test from 'node:test';
import { readdir, readFile, rm } from 'node:fs/promises';
import { authorityHttpClient, authorityServer } from './helpers/authority-server.mjs';
import { AUTHORITY_PROTOCOL as protocol, authorityWorldId } from '../src/multiplayer/AuthorityClient.js';

const worlds = ['ancient-convergence','ashfall-meridian','eclipse-basin','shattered-frontier','verdant-reclamation'];
const request = async (client, team, campaign, payload = {}) => client.request('api/authority.php', {
  protocol, action: 'join', worldId: await authorityWorldId(team, campaign), campaign, ...payload,
});

test('persistent Forest expedition is a separately gated local feature', async () => {
  for (const options of [{}, { persistent: true, environment: 'production' }]) {
    const server = await authorityServer(options);
    try {
      const client = authorityHttpClient(server.base);
      await client.enroll('GateOfficer','ZGE26-GATE');
      const campaign = { world:'zeknova', revision:0, run:'forest' };
      assert.equal((await request(client,'ZGE26-GATE',campaign)).status,404);
      assert.equal((await (await fetch(server.base+'api/world-library.php')).json()).persistentCoop,false);
    } finally { await server.close(); }
  }
});

test('world release pinning, team boundaries and stable officer grants survive restart', async () => {
  let server = await authorityServer({persistent:true});
  const directory = server.directory;
  const team = 'ZGE26-ALPHA', otherTeam = 'ZGE26-BETA';
  const scope = {world:'zeknova-verdant-reclamation',revision:5,run:'forest'};
  const file = `${server.store}/${await authorityWorldId(team,scope)}.json`;
  try {
    const a = authorityHttpClient(server.base), b = authorityHttpClient(server.base), outsider = authorityHttpClient(server.base);
    await a.enroll('AlphaOne',team);await b.enroll('AlphaTwo',team);await outsider.enroll('BetaOne',otherTeam);
    assert.equal((await (await fetch(server.base+'api/world-library.php')).json()).persistentCoop,true);
    const found = await request(a,team,scope);
    assert.equal(found.status,200);
    const first = found.body;
    const second = (await request(b,team,scope)).body;
    assert.equal(second.epoch,first.epoch);
    assert.notEqual(second.playerId,first.playerId);
    const save = await readFile(file,'utf8');
    const credentials = {epoch:first.epoch,token:first.grant.token};
    const unusable = [{kind:'fire',x:1,z:0,damage:50},{kind:'move',x:4,z:0},{kind:'grant-reward'},{kind:'complete-mission'}];
    for(const input of unusable){
      const response=await request(a,team,scope,{action:'input',...credentials,inputs:[{seq:1,...input}]});
      assert.equal(response.status,422);
    }
    assert.equal((await request(b,team,scope,{action:'sync',...credentials})).status,403);
    assert.equal((await request(outsider,team,scope)).status,403);
    assert.equal((await request(a,team,{...scope,revision:4})).body.error,'run-release-mismatch');
    assert.equal((await request(a,team,{...scope,revision:4},{action:'sync',...credentials})).body.error,'run-release-mismatch');
    assert.equal(await readFile(file,'utf8'),save);
    const {metadata} = JSON.parse(await readFile(new URL('../games/zeknova/project.json',import.meta.url),'utf8'));
    const canonical = {world:'zeknova',revision:metadata.game.revision,run:'forest'};
    assert.equal((await request(a,team,{...canonical,revision:canonical.revision+1})).status,404);
    const scopes = [canonical, ...worlds.map(name=>({world:'zeknova-'+name,revision:5,run:'forest'})), {...scope,revision:4,run:'archive'}];
    const identities = new Set();
    for (const item of scopes) {
      const joined = await request(a,team,item);
      assert.equal(joined.status,200);
      assert.equal(joined.body.campaign.revision,item.revision);
      assert.equal(joined.body.state.objective.stage,'waiting');
      if (joined.body.worldId===first.worldId) credentials.token=joined.body.grant.token;
      identities.add(joined.body.worldId);
    }
    assert.equal(identities.size,7);
    const ready = {action:'input',...credentials,inputs:[{seq:1,kind:'ready'}]};
    const start = await request(a,team,scope,ready);
    assert.equal(start.body.state.objective.stage,'intro');
    const replay = await request(a,team,scope,ready);
    assert.deepEqual(replay.body.acks,[1]);
    assert.equal((await request(a,team,scope,{...ready,inputs:[{seq:1,kind:'fire',x:1,z:0}]})).body.error,'replay-conflict');

    await server.close({preserve:true});
    server=await authorityServer({persistent:true,directory});
    const renewed=authorityHttpClient(server.base);
    await renewed.enroll('AlphaOne',team);
    const restored=await request(renewed,team,scope);
    assert.equal(restored.status,200);
    assert.equal(restored.body.epoch,first.epoch);
    assert.equal(restored.body.playerId,first.playerId);
    assert.equal(restored.body.selfSeq,1);
    assert.equal(restored.body.state.objective.stage,'intro');
    assert.equal((await request(renewed,team,scope,{action:'sync',...credentials})).status,403);
    assert.deepEqual((await readdir(directory+'/data')).filter(name=>/^(team-|room-)/.test(name)),[]);
  } finally {
    await server.close();
    await rm(directory,{force:true,recursive:true});
  }
});
