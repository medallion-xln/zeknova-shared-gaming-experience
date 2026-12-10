import { contactProbe } from '../game/audio/AnimatedFootContacts.js';
import { createShoulderCamera, DEFAULT_SHOULDER_PITCH } from '../game/ShoulderCamera.js';
import { activeOfficerGamepad } from '../game/OfficerMovementInput.js';
import { OFFICER_HEIGHT } from '../game/OfficerScale.js';
import { shoulderMovement } from '../game/ShoulderMovement.js';
import { bindShoulderLook } from '../game/ShoulderLookInput.js';
import { AuthorityClient, authorityWorldId } from './AuthorityClient.js';
import { createRemoteOfficerMotion } from './RemoteOfficerMotion.js';

/** Prepare only after the server explicitly grants the local feature. */
export async function prepareAuthorityGame(user, activity='calibration', campaign) {
  const endpoint = new URL('../../api/authority.php', import.meta.url).href;
  const client = new AuthorityClient({ endpoint, campaign, worldId: await authorityWorldId(user.teamCode,campaign ?? activity) });
  await client.join();
  const restoreFetch = isolatePracticeStorage(user);
  let mounted;
  return {
    client,
    async mount(game) { mounted = await mountAuthorityDeck(game, client, restoreFetch); return mounted; },
    dispose() { mounted?.dispose(); client.dispose(); restoreFetch(); },
  };
}

async function mountAuthorityDeck(game, client, restoreFetch) {
  const THREE = await import('three');
  const originals = [], replace = (object, key, method) => { originals.push([object, key, object[key]]); object[key] = method; };
  // The authority deck owns scenery. Prevent an in-flight legacy upgrade from
  // adding campaign meshes after the native scene has been hidden.
  replace(game, 'usesAuthoredEnvironment', true);
  game.aoEnvironmentLoadToken = (game.aoEnvironmentLoadToken ?? 0) + 1;
  game.aoEnvironment?.dispose();
  game.aoEnvironment = null;
  const forest=client.replica.layout.id==='forest-choir-v1';
  const layout = client.replica.layout, deck = new THREE.Group(), remote = new Map();
  game.multiplayerRoom?.dispose();
  globalThis.ZekNovaFirstFifteen?.teardown(); globalThis.ZekNovaCooperation?.dispose();
  for (const key of ['autosaveTimer', 'hazardTimer']) clearInterval(game[key]);
  clearTimeout(game.diplomacyTimer); clearTimeout(game.diplomacyIncidentTimer);
  if (typeof game.ui.showDiplomacy === 'function') replace(game.ui, 'showDiplomacy', () => {});
  document.getElementById('diplomacy-modal')?.classList.add('hidden');
  // This bounded training activity displays only its own deck and the existing officer.
  for (const child of [...game.scene.children]) if (child !== game.player.group && (child.isMesh || child.isGroup)) replace(child, 'visible', false);
  replace(game, 'save', async () => {}); replace(game.saves, 'save', async () => {});
  replace(game.simulation, 'update', () => {});
  if(game.bossManager?.update)replace(game.bossManager,'update',()=>{});
  for (const key of ['attack','specialAttack','rollingShoot','harvestNearest','resetPlayerPosition','toggleCaptainFlight','toggleMode','selectBuild','spawnEnemy','processEnemySpawning','updateResourceInteraction','updateVillageResidents','updateEnemies','updateEnemyProjectiles']) if (typeof game[key] === 'function') replace(game, key, () => false);
  const box = (sx, sy, sz, x, y, z, color) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshBasicMaterial({ color }));
    mesh.position.set(x, y, z); mesh.receiveShadow = true; deck.add(mesh); return mesh;
  };
  if(!forest){
  box(24, 0.4, 24, 0, layout.y - 0.2, 0, 0x233d49);
  for (const b of layout.obstacles) box(b.maxX-b.minX, 2, b.maxZ-b.minZ, (b.minX+b.maxX)/2, layout.y+1, (b.minZ+b.maxZ)/2, 0xc68c42);
  for (const [station, p] of Object.entries(layout.stations)) { const mesh = box(1.2, 0.15, 1.2, p.x, layout.y+0.075, p.z, 0x46e3c0); mesh.name = station; }
  }
  game.scene.add(deck);
  const panel = document.createElement('section'); panel.id = 'zge-authority-deck'; panel.setAttribute('aria-label','Outpost calibration');
  panel.innerHTML = `<style>#zge-authority-deck{position:fixed;left:20px;top:18px;z-index:10000;max-width:380px;padding:18px;background:#10212def;color:#e5f7f5;border:1px solid #46e3c0;border-radius:12px;font:14px/1.5 system-ui}#zge-authority-deck h2{margin:4px 0}#zge-authority-deck button{margin:4px;padding:8px;color:#10212d;background:#46e3c0;border:0;border-radius:6px}#zge-authority-deck a{color:#9fffe2}#zge-authority-deck small{display:block}#build-dock,#zeknova-first-fifteen,.zk-cooperation,#diplomacy-modal,#multiplayer-status,#multiplayer-roster{display:none!important}</style>
    <small>LOCAL COOPERATIVE CALIBRATION</small><h2>Bring the relay online</h2>
    <p>Move with WASD or the direction pad. Hold Shift to sprint. Right-drag or use Left/Right to turn. Two officers must each visit a different green relay pad and calibrate it.</p>
    <div><button data-station="west">Calibrate west</button><button data-station="east">Calibrate east</button></div>
    <p data-progress role="status"></p><small data-network></small><small data-position></small>
    <a href="?game=zeknova&webgl=1">Return to campaign</a>`;
  const onClick = event => { const station = event.target.closest('[data-station]')?.dataset.station; if (station) client.calibrate(station); };
  panel.addEventListener('click', onClick); document.body.append(panel);
  let lastVersion = -1, audioEpoch;
  const up = new THREE.Vector3(0,1,0), shotDirection = new THREE.Vector3();
  const releaseRemote = view => {
    view.motion.dispose();
    view.anchor.removeFromParent();
    view.capsule.geometry.dispose();
    view.capsule.material.dispose();
    if (view.tracer) {
      view.tracer.removeFromParent();
      view.tracer.geometry.dispose();
      view.tracer.material.dispose();
    }
  };
  const paint = () => {
    const state = client.replica.state, self = state.players[client.playerId];
    if(!forest){
    panel.querySelector('[data-progress]').textContent = state.objective.complete ? `Relay online · ${self.credits} calibration credits awarded` : `${Object.keys(state.objective.stations).length}/2 relays calibrated · ${Object.keys(state.players).length} officers joined`;
    panel.querySelector('[data-network]').textContent = `${client.state} · world revision ${client.replica.version}${client.lastError ? ' · '+client.lastError : ''}`;
    panel.querySelector('[data-position]').textContent = `Accepted position ${self.x.toFixed(2)}, ${self.z.toFixed(2)}`;
    }
    document.documentElement.dataset.zgeAuthority = client.state;
    const live=client.state==='online' && audioEpoch===client.replica.epoch;
    audioEpoch=client.state==='online'?client.replica.epoch:null;
    if (lastVersion === client.replica.version && live) return;
    lastVersion = client.replica.version;
    for (const [id, view] of remote) if (!Object.hasOwn(state.players, id)) {
      releaseRemote(view);
      remote.delete(id);
    }
    for (const [id, player] of Object.entries(state.players)) {
      if (id === client.playerId) continue;
      let view = remote.get(id);
      if (!view) {
        const anchor = new THREE.Group();
        const capsule = new THREE.Mesh(new THREE.CapsuleGeometry(.45, 1.4, 4, 8), new THREE.MeshBasicMaterial({ color: 0x7bd9ff }));
        capsule.position.y = 1.1;
        anchor.add(capsule);
        anchor.position.set(player.x, layout.y, player.z);
        deck.add(anchor);
        view = { anchor, capsule, motion: createRemoteOfficerMotion(anchor, capsule, { walkSpeed: Number(layout?.speed) || undefined,
          onFootfall:(point,sprint)=>{if(client.state==='online')game.sound?.play('step.floor',{point,gain:sprint?1:.75});} }) };
        if (forest) {
          view.tracer = new THREE.Mesh(new THREE.CylinderGeometry(.028,.028,1,6), new THREE.MeshBasicMaterial({color:0x9fe6ff}));
          view.tracer.visible = false;
          deck.add(view.tracer);
        }
        remote.set(id, view);
      }
      if (view.tracer) {
        if (live && view.lastShot !== undefined && player.lastShot > view.lastShot && player.lastShot >= 0) {
          game.sound?.play('weapon.pulse',{point:view.anchor.position});
          const o=state.objective;
          const length=player.shotHit?Math.hypot(o.bossX-player.x,o.bossZ-player.z):9;
          shotDirection.set(player.shotX,0,player.shotZ).normalize();
          const tracer = view.tracer;
          tracer.position.set(player.x,layout.y+1.1,player.z).addScaledVector(shotDirection,length/2);
          tracer.quaternion.setFromUnitVectors(up,shotDirection);tracer.scale.y=length;
          tracer.visible=true;view.tracerUntil=performance.now()+130;
          view.motion.acceptedShot(player.shotX, player.shotZ);
        }
        view.lastShot = player.lastShot;
      }
      view.target = player;
    }
  };
  let choir;
  if(forest){
    panel.remove();
    try { const {ForestChoirView}=await import('../game/encounters/ForestChoirView.js');choir=await new ForestChoirView(game,client,deck).load(); }
    catch(error){for(const [object,key,original] of originals.reverse())object[key]=original;deck.removeFromParent();restoreFetch();throw error;}
  }
  let lastRound=client.replica.state.objective.round;
  let wasAvailable = true;
  client.onChange = ()=>{
    const round=client.replica.state.objective.round;
    const available = client.state === 'online' && client.predicted.hp !== 0;
    if(!available || !wasAvailable || round !== lastRound){
      game.player.clearControls();
      if(choir)choir.direction={x:Math.sin(game.player.group.rotation.y),z:Math.cos(game.player.group.rotation.y)};
      look.cancel();
    }
    wasAvailable = available;
    lastRound=round;
    paint();choir?.sync();
  };
  const bossBearing = p => {
    const objective=client.replica.state.objective;
    return Math.atan2(objective.bossX-p.x,objective.bossZ-p.z);
  };
  let yaw=choir?bossBearing(client.predicted):Math.PI,manualLook=false,pitch=DEFAULT_SHOULDER_PITCH,aiming=false;
  const look=bindShoulderLook(game.renderer.domElement,{
    enabled:()=>!game.paused&&client.predicted.hp!==0,
    onTurn(dx,dy){
      manualLook=true;
      yaw-=dx;
      pitch=Math.max(-.37,Math.min(.85,pitch+dy));
    },
    onAim(held){aiming=held;},
    onFire(x,y){choir?.fireAt(x,y);},
  });
  let localRig, localContacts;
  replace(game.player, 'update', function(dt, _terrain, _cameraDirection, active) {
    active = active && client.state === 'online' && client.predicted.hp !== 0;
    if (!active) this.clearControls();
    if(active)look.advance(dt);
    const c = this.controls;
    const direction = active ? shoulderMovement(c, yaw, activeOfficerGamepad()) : { x:0, z:0 };
    if (direction.x || direction.z) this.moveTarget=null;
    if (active && this.moveTarget) {
      direction.x = this.moveTarget.x-this.group.position.x; direction.z = this.moveTarget.z-this.group.position.z;
      const length = Math.hypot(direction.x,direction.z);
      if (length < .5) { direction.x=direction.z=0; this.moveTarget=null; } else { direction.x/=length; direction.z/=length; }
    }
    if(choir)choir.frame(dt,direction);
    const sprint = active && direction.sprint && (direction.x !== 0 || direction.z !== 0);
    client.advance(dt, direction, sprint);
    const p = client.predicted;
    this.group.position.set(p.x, layout.y, p.z); this.velocity.set(p.vx, 0, p.vz);
    // A moving Guardian must not rotate the basis of a held movement input.
    // Restore framing at a bounded rate once the officer finishes moving.
    if(choir&&active&&!manualLook&&!direction.x&&!direction.z&&!p.vx&&!p.vz&&!client.pending.some(input=>input.kind==='dash')){
      const difference=bossBearing(p)-yaw;
      const turn=Math.atan2(Math.sin(difference),Math.cos(difference));
      yaw+=Math.sign(turn)*Math.min(Math.abs(turn)*(1-Math.exp(-dt*6)),dt*2.8);
    }
    if(choir||manualLook)this.group.rotation.y=yaw;
    else if (Math.hypot(p.vx,p.vz) > .05) this.group.rotation.y = Math.atan2(p.vx,p.vz);
    const speed = Math.hypot(p.vx, p.vz);
    this.isSprinting = Boolean(sprint && speed > layout.speed + .05);
    this.hqModels?.update?.(dt, speed > .15, this.isSprinting, {speed, backward: c.backward && !c.forward});
    if(!localRig?.parent){
      localRig=this.hqModels?.marine ?? this.group.children.find(child=>child.userData?.targetHeight===OFFICER_HEIGHT);
      localContacts=contactProbe(localRig);
    }
    if(localContacts?.(active && p.hp!==0 && speed>.15 && client.state==='online'))game.sound?.play('step.floor',{gain:this.isSprinting?1.15:.80});
    this.animateMachine?.(dt);
    for (const view of remote.values()) {
      const { anchor, motion, target } = view;
      anchor.position.x += (target.x-anchor.position.x)*Math.min(1,dt*10);
      anchor.position.z += (target.z-anchor.position.z)*Math.min(1,dt*10);
      motion.update(dt, target);
      if(view.tracer?.visible&&performance.now()>=view.tracerUntil)view.tracer.visible=false;
    }
    return { moving: Math.hypot(p.vx,p.vz)>.05, blockedByWater:false, blockedByObstacle:false };
  });
  const shoulder = createShoulderCamera(game.camera, {
    heightAt: () => layout.y,
    obstructed: (x, y, z) => y < layout.y + 2.3 && (layout.obstacles ?? []).some(
      b => x > b.minX - .21 && x < b.maxX + .21 && z > b.minZ - .21 && z < b.maxZ + .21,
    ),
  });
  replace(game, 'updateExploreCamera', function(dt = .016) {
    const p = this.player.group.position;
    shoulder.update(dt,p,{yaw,distance:4.8,pitch,aiming});
  });
  game.player.group.position.set(client.predicted.x,layout.y,client.predicted.z); game.updateExploreCamera();
  client.start(); client.onChange();
  let disposed=false;
  const handle = { client, choir,
    get remoteMotion() { return [...remote.values()].map(view => view.motion.status); },
    dispose() {
    if (disposed) return; disposed=true; look.dispose(); client.dispose(); client.onChange=()=>{};
    choir?.dispose();panel.removeEventListener('click',onClick); panel.remove(); game.scene.remove(deck);
    for (const view of remote.values()) releaseRemote(view);
    remote.clear();
    deck.traverse(object => { object.geometry?.dispose(); object.material?.dispose(); });
    for (const [object,key,original] of originals.reverse()) object[key]=original;
    restoreFetch();
    if (globalThis.ZekNovaAuthority === handle) delete globalThis.ZekNovaAuthority;
  } };
  globalThis.ZekNovaAuthority = handle;
  const originalDispose = game.dispose;
  game.dispose = function(...args) { handle.dispose(); game.dispose=originalDispose; return originalDispose.apply(this,args); };
  return handle;
}

export function isolatePracticeStorage(user) {
  const originalFetch = globalThis.fetch;
  const restorers = ['localStorage', 'sessionStorage'].map(name => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    const native = globalThis[name], values = new Map();
    if (name === 'localStorage') {
      // Display preferences (music, which HUD parts show) belong to this browser,
      // not to the campaign, so the practice deck keeps them.
      for (const key of ['zeknova.music.v1', 'zeknova.hud.parts.v1']) {
        const value = native.getItem(key);
        if (value !== null) values.set(key, value);
      }
    }
    const memory = {
      getItem: key => values.get(String(key)) ?? null,
      setItem: (key, value) => values.set(String(key), String(value)),
      removeItem: key => values.delete(String(key)),
      clear: () => values.clear(), key: i => [...values.keys()][i] ?? null,
      get length() { return values.size; }
    };
    Object.defineProperty(globalThis, name, {configurable:true, value:memory});
    return () => { if (globalThis[name] === memory) Object.defineProperty(globalThis, name, descriptor); };
  });
  // The isolated deck does not write campaign saves/rooms/progression. The authority
  // endpoint has a separate store and never reads client-authored campaign records.
  const wrappedFetch = (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.origin === location.origin && /\/api\/(save|reset|multiplayer|progression)\.php$/.test(url.pathname)) {
      const payload = url.pathname.endsWith('/progression.php') ? { ok: true, rank: user.officerClass || 'ensign', biome: user.biome || 'highlands', deployed: true, personalObjectives: [], teamCompleted: 0 } : url.pathname.endsWith('/multiplayer.php') ? { ok: true, revision: 0, players: [], world: {}, chat: { seq: 0, messages: [] } } : { ok: true, save: null };
      return Promise.resolve(new Response(JSON.stringify(payload), { headers: { 'Content-Type': 'application/json' } }));
    }
    return originalFetch(input, init);
  };
  globalThis.fetch = wrappedFetch;
  return () => {
    if (globalThis.fetch === wrappedFetch) globalThis.fetch = originalFetch;
    for (const restore of restorers) restore();
  };
}
