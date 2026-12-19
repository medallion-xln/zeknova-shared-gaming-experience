// Exercise the real mixer in a disposable campaign. No changes to the player's save.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {localProjectServer} from '../../tests/helpers/local-project-server.mjs';
import {TRAVERSAL_REWARDS} from '../../src/game/Traversal.js';
import {attachProbe,arm} from './pcm-probe.mjs';

const server=await localProjectServer();
const browser=await chromium.launch({args:process.platform==='darwin'?['--use-angle=metal']:[]});
const errors=[];
try {
  const tab=await browser.newPage({viewport:{width:1152,height:720}});
  tab.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  await tab.request.post(server.base+'api/session.php',{data:{
    displayName:'Nova',email:'sounds@example.invalid',teamName:'Aurora',teamCode:'ART-12',
  }});
  await tab.goto(server.base+'?game=zeknova&qaRank=ensign&webgl=1');
  await tab.getByRole('button',{name:'LAUNCH ZEKNOVA'}).click();
  const wait=fn=>tab.waitForFunction(fn,null,{timeout:16000});
  await tab.waitForFunction(()=>globalThis.ZekNovaGame?.planetArt?.ready &&
    ZekNovaGame.officerPresentation?.dimensions?.bones>20 &&
    !document.querySelector('#zeknova-startup-cover'),null,{timeout:120000});
  await arm(tab);
  await tab.evaluate(attachProbe);
  await tab.evaluate(()=>{
    const g=ZekNovaGame;
    g.multiplayerRoom?.dispose?.();
    g.diplomacyShown=true;g.diplomacyOutcome='share';g.paused=false;
    g.processEnemySpawning=()=>{};
    g.updateEnemyUnit=()=>{};
    g.player.clearControls();g.player.setMoveTarget(null);
    g.player.health=100;
  });
  const work=await tab.evaluate(async()=>{
    const g=ZekNovaGame,p=g.player.group.position,s=g.sound,field=g.officerPresentation.field;
    const delay=ms=>new Promise(ok=>setTimeout(ok,ms));
    const result={};
    for(const kind of ['chop','mine']){
      const tree=kind==='chop',t=g.terrain;
      const obj=tree?t.harvestableTrees.find(a=>a.visible&&!a.userData.falling):t.mineableRocks.find(a=>a.visible);
      const a=g.player.group.rotation.y;
      p.copy(obj.position);p.x-=1.65*Math.sin(a);p.z-=1.65*Math.cos(a);
      await delay(480);
      const key=tree?'chopTree':'mineRock',prop=tree?'Harvest tool':'Mineral scan';
      const start=window.measured.length;
      g.miningCooldownRemaining=0;
      const old=field.begin;
      let accepted=0,visible=false;
      field.begin=(...args)=>{accepted++;old(...args);};
      g[key](obj);g[key](obj);
      const until=performance.now()+3000;
      while(field.kind && performance.now()<until){
        await new Promise(requestAnimationFrame);
        visible||=!!g.scene.getObjectByName(prop)?.visible;
      }
      field.begin=old;
      await delay(380);
      result[kind]={accepted,visible,restored:!g.scene.getObjectByName(prop)?.visible,
        audio:window.measured.slice(start).filter(r=>r.peak>.0005).map(r=>r.key)};
    }
    return result;
  });
  console.log('Field interactions',work);
  for(const [kind,state] of Object.entries(work)){
    assert.equal(state.accepted,1,kind+' cooldown');
    assert(state.visible&&state.restored,kind+' prop');
    assert(state.audio.some(k=>kind==='mine'?/^resource\.(ore|stone)$/.test(k):k==='resource.wood'),kind+' contact');
  }
  const expected=TRAVERSAL_REWARDS.map(r=>'ability.'+r.id);
  const heard=await tab.evaluate(async keys=>{
    const g=ZekNovaGame,wait=ms=>new Promise(ok=>setTimeout(ok,ms));
    const start=window.measured.length;
    for(const key of keys){
      await g.sound.engine.preload([key]);
      g.traversal.assist(key.split('.')[1]);
      if(key.endsWith('hover')||key.endsWith('glide'))g.traversal.assist(key.split('.')[1]);
      await wait(280);
    }
    return window.measured.slice(start).filter(r=>r.key.startsWith('ability.')&&r.peak>.0005).map(r=>r.key);
  },expected);
  assert.deepEqual(heard,expected);
  console.log('Traversal',heard.length);
  const spatial=await tab.evaluate(async()=>{
    const g=ZekNovaGame,engine=g.sound.engine,p=g.player.group.position;
    const m=g.camera.matrixWorld.elements,result={};
    for(const [label,distance,clip] of [['left',-3,1],['right',3,1],['far',32,1],['occluded',3,.12]]){
      const point={x:p.x+m[0]*distance,y:p.y+1.4,z:p.z+m[2]*distance};
      const v=await engine.play('climate.forest',{point,slot:'probe',loop:true,clip});
      const row=window.measured.findLast(r=>r.key==='climate.forest');
      await new Promise(ok=>setTimeout(ok,420));
      result[label]={left:row.left,right:row.right,peak:row.peak,cutoff:v.tone.frequency.value,wet:v.send.gain.value};
      engine.stop('probe',.015);
    }
    return result;
  });
  const {left,right,far,occluded}=spatial;
  console.log('Directional forest ambience',spatial);
  assert(left.left>left.right*3 && right.right>right.left*3);
  assert(far.peak<right.peak*.4 && far.wet>right.wet && far.cutoff<right.cutoff);
  assert(occluded.cutoff<right.cutoff*.3 && occluded.peak>0);
  await tab.evaluate(()=>{
    const g=ZekNovaGame,m=g.bossManager;
    m.startEncounter({missionId:'tower-ring',force:true});
    m.debugPlayerDamage=false;
    g.player.group.position.copy(m.center);g.player.group.position.z+=5;
    g.player.health=100;g.paused=false;
  });
  await wait(()=>ZekNovaGame.sound.score.orchestra?.currentTime>.55);
  const stream=await tab.evaluate(async()=>{
    const s=ZekNovaGame.sound.score,analyser=s.engine.context.createAnalyser();
    s.output.connect(analyser);
    const wave=new Float32Array(analyser.fftSize);
    let peak=0;
    for(let i=0;i<14;i++){
      await new Promise(ok=>setTimeout(ok,60));
      analyser.getFloatTimeDomainData(wave);
      peak=Math.max(peak,...wave);
    }
    s.output.disconnect(analyser);
    return {peak,gain:s.output.gain.value,bed:s.bed.gain.value};
  });
  console.log('Orchestral output',stream);
  assert(stream.peak>.001 && stream.gain>.1 && stream.bed<.05);
  assert.equal(await tab.evaluate(()=>ZekNovaMusic.snapshot().title),'Cry of the Frozen Reach');
  await tab.evaluate(()=>ZekNovaMusic.setMuted(true));
  await wait(()=>ZekNovaGame.sound.score.orchestra.paused);
  const pausedAt=await tab.evaluate(()=>ZekNovaGame.sound.score.orchestra.currentTime);
  await tab.evaluate(()=>{ZekNovaMusic.setVolume(.1);ZekNovaMusic.setMuted(false);});
  await wait(()=>{const s=ZekNovaGame.sound.score;return s.orchestra.currentTime>.35&&!s.orchestra.paused&&s.output.gain.value<.065;});
  const resumedAt=await tab.evaluate(()=>ZekNovaGame.sound.score.orchestra.currentTime);
  console.log('Orchestra playback position',{pausedAt,resumedAt});
  assert(resumedAt>=pausedAt-.08);
  await tab.evaluate(()=>{
    const m=ZekNovaGame.bossManager;
    ZekNovaMusic.setVolume(1);
    m.boss.userData.health=0;m.lastBossHealth=0;m.update(.016);
  });
  await wait(()=>window.measured.some(v=>v.key==='score.arctic_white_screecher.win'&&v.peak>.001));
  await wait(()=>window.measured.some(v=>v.key==='scout.victory'&&v.peak>.001));
  assert.match(await tab.locator('.zk-move-reward').innerText(),/Sky Hold unlocked/);
  await tab.evaluate(()=>{ZekNovaGame.paused=true;});
  await wait(()=>ZekNovaGame.sound.engine.voices.size===0);
  const end=await tab.evaluate(()=>{const sound=ZekNovaGame.sound;return {
    paused:sound.score.orchestra.paused,failed:sound.snapshot().failed,peak:sound.snapshot().peak,
  };});
  console.log('Victory and pause',end);
  assert(end.paused&&end.peak<=24);
  assert.deepEqual(end.failed,[]);
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  await server.close();
}
