import test from 'node:test';
import assert from 'node:assert/strict';
import {rm} from 'node:fs/promises';
import {authorityServer,authorityHttpClient} from './helpers/authority-server.mjs';
import {AUTHORITY_PROTOCOL,authorityWorldId} from '../src/multiplayer/AuthorityClient.js';

test('Forest checkpoint survives PHP restart and accepts only authenticated sequenced intents',async()=>{
  let server=await authorityServer();
  const directory=server.directory;
  try{
    const team='FOREST-NET-22',worldId=await authorityWorldId(team,'forest');
    const user=authorityHttpClient(server.base);await user.enroll('soprano',team);
    const env=(action,extra={})=>({protocol:AUTHORITY_PROTOCOL,worldId,action,...extra});
    const join=await user.request('api/authority.php',env('join'));
    assert.equal(join.status,200);assert.equal(join.body.layout.id,'forest-choir-v1');
    const grant={token:join.body.grant.token,epoch:join.body.epoch};
    const post=(inputs)=>user.request('api/authority.php',env('input',{...grant,inputs}));
    assert.equal((await post([{kind:'ready',seq:1}])).body.state.objective.stage,'intro');
    for(const extra of [{hp:0},{credits:99},{phase:3},{complete:true}]){
      assert.equal((await post([{kind:'fire',seq:2,x:0,z:-1,...extra}])).status,422);
    }
    const accepted=await post([{kind:'fire',seq:2,x:0,z:-1}]);assert.equal(accepted.status,200);
    assert.equal((await post([{kind:'fire',seq:2,x:0,z:-1}])).body.selfSeq,2);
    assert.equal((await post([{kind:'fire',seq:2,x:1,z:0}])).status,409);
    const retained=user.cookie();
    await server.close({preserve:true});server=await authorityServer({directory});
    const reconnect=authorityHttpClient(server.base);
    const read=await reconnect.request('api/authority.php',env('sync',grant),{headers:{Cookie:retained}});
    assert.equal(read.status,200);assert.equal(read.body.epoch,grant.epoch);assert.equal(read.body.selfSeq,2);
    assert.equal(read.body.state.objective.round,1);assert.equal(read.body.state.objective.hp,180);
    const other=authorityHttpClient(server.base);await other.enroll('tenor','OTHER-NET');
    assert.equal((await other.request('api/authority.php',env('sync',grant))).status,403);
  }finally{await server.close();await rm(directory,{force:true,recursive:true});}
});
