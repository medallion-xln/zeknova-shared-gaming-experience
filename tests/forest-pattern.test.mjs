import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {visitNotes} from '../src/game/encounters/ForestPattern.js';
const score=JSON.parse(await readFile(new URL('../src/game/encounters/forest-score.json',import.meta.url)));
test('rendered Forest notes match authoritative collision centers for every live tick',()=>{
  const php=`require 'api/authority/WorldAuthority.php';$out=[];foreach([0,1,2] as $p){for($i=0;$i<48;$i++)$out[]=ForestEncounter::points(['stage'=>'flight','angle'=>1.2,'bossX'=>1.3,'bossZ'=>-3,'at'=>0,'tick'=>$i,'pattern'=>$p]);}echo json_encode($out);`;
  const rows=JSON.parse(execFileSync('php',['-r',php],{maxBuffer:1024*1024}));
  let k=0;for(let pattern=0;pattern<3;pattern++)for(let age=0;age<score.flight;age++){
    const points=[];visitNotes(score,{pattern,angle:1.2,bossX:1.3,bossZ:-3},age,(x,z)=>points.push([x,z]));
    assert.ok(points.length<=48);assert.equal(points.length,rows[k].length);
    points.forEach(([x,z],i)=>assert.ok(Math.hypot(x-rows[k][i][0],z-rows[k][i][1])<1e-8));k++;
  }
});
