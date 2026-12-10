import * as T from '../../../assets/vendor/three.module.min.js';
import {clone} from '../../../assets/vendor/SkeletonUtils.js';
import {getThreeAssetService} from '../../../packages/assets/src/threeAssetService.js';
import {shoulderMovement} from '../ShoulderMovement.js';
import {createCharacterMotion} from '../animation/CharacterMotion.js';
import {serephinaClips,SEREPHINA_PHASE_CUES} from '../animation/SerephinaClips.js';
import {visitNotes} from './ForestPattern.js';
import {authorityWalkable} from '../../multiplayer/AuthorityClient.js';

const KIT='assets/models/environment/zek-world/';
const leafColor=0xe1abff, echoColor=0xffdd9d;
const phaseNames=['First Antiphon','Rising Chorus','Full Canticle'];
const sections={
  waiting:['The choir garden','Answer the first note to enter.'],intro:['Listen','The choir is finding its pitch.'],
  rest:['Breath · heart exposed','Fire on the rest. Alternate voices for a duet.'],
  complete:['Harmony restored','Serephina lowers her staff. The garden falls quiet.'],
  fallen:['The chorus fades','Begin another rehearsal from the garden.']
};

export class ForestChoirView{
  constructor(game,client,deck){
    this.game=game;this.client=client;this.root=new T.Group();this.root.name='Forest choir garden';deck.add(this.root);
    this.direction={x:1,z:0};this.resources=[];this.leases=[];this.matrix=new T.Object3D();
    this.reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.aim=new T.Vector3();this.pointerAim=false;this.ray=new T.Raycaster();
    this.plane=new T.Plane(new T.Vector3(0,1,0),-.75);
    this.walkPlane=new T.Plane(new T.Vector3(0,1,0),-client.replica.layout.y);
  }
  own(resource){this.resources.push(resource);return resource;}
  mesh(geometry,material){const o=new T.Mesh(this.own(geometry),this.own(material));this.root.add(o);return o;}
  async load(){
    try{
      const service=getThreeAssetService().service;
      const acquire=async url=>{const lease=await service.acquire(url,{type:'gltf',owner:'forest-choir'});this.leases.push(lease);return lease.value;};
      const loadScore = async () => {
        const response = await fetch(new URL('./forest-score.json', import.meta.url));
        if (!response.ok) throw Error('Missing Forest combat score');
        return response.json();
      };
      const [boss,kit,score]=await Promise.allSettled([acquire('assets/models/boss-serephina.glb'),acquire(KIT+'planet-kit.glb'),loadScore()]);
      if(boss.status==='rejected')throw boss.reason;if(kit.status==='rejected')throw kit.reason;
      if(score.status==='rejected')throw score.reason;
      this.score=score.value;this.boss=clone(boss.value.scene);this.boss.scale.setScalar(2.0);this.root.add(this.boss);
      this.motion=createCharacterMotion(this.boss,serephinaClips(boss.value.animations),{fadeSeconds:.16});
      this.motion.setBase('Reverie');this.motion.update(0);
      await this.environment(kit.value.scene);
      this.effects();
      await this.game.renderer.compileAsync?.(this.display,this.game.camera);
      this.interface();
      this.sync();return this;
    }catch(err){this.dispose();throw err;}
  }
  async environment(kit){
    // Late native spawns can appear after launch. Render a separate scene so they cannot
    // enter the rehearsal camera or obscure an authoritative threat.
    const scene=new this.game.scene.constructor(),deck=this.root.parent,player=this.game.player.group,renderer=this.game.renderer;
    this.display=scene;
    this.hosts=[[deck,deck.parent],[player,player.parent]];
    scene.add(deck,player);this.renderBefore=renderer.render;
    const before=this.renderBefore,world=this.game.scene;
    this.renderChoir=function(subject,camera,...args){return before.call(this,subject===world?scene:subject,camera,...args);};
    renderer.render=this.renderChoir;
    const loader = new T.TextureLoader();
    const [sky, reflection, grain, relief] = await Promise.all(
      ['vesper-daylight','vesper-reflection','regolith-grain','regolith-normal']
        .map(async name => this.own(await loader.loadAsync(KIT+name+'.webp')))
    );
    sky.colorSpace = T.SRGBColorSpace;
    const dome = this.mesh(new T.SphereGeometry(130,40,20), new T.MeshBasicMaterial({
      map:sky, side:T.BackSide, fog:false, depthWrite:false, toneMapped:false, color:0xb3c6cb,
    }));
    dome.rotation.y = 2.6;
    dome.renderOrder = -100;
    reflection.colorSpace = T.SRGBColorSpace;
    reflection.mapping = T.EquirectangularReflectionMapping;
    scene.environment = reflection;
    scene.environmentIntensity = .46;
    scene.background=new T.Color(0x8ca3a6);scene.fog=new T.FogExp2(0x789898,.025);
    // The flagship renderer embeds its light-node constructors. Clone its supported
    // lights so both its WebGPU and fallback backends illuminate the GLB materials.
    this.game.scene.traverse(light=>{
      if(!light.isHemisphereLight&&!light.isDirectionalLight&&!light.isAmbientLight)return;
      const copy=light.clone();copy.visible=true;copy.castShadow=false;
      if(copy.isDirectionalLight){
        if(light.castShadow){copy.position.set(-8,9,5);copy.color.setHex(0xffe4b5);copy.intensity=2.7;}
        else {copy.position.set(4,6,-7);copy.color.setHex(0xa4cddd);copy.intensity=.85;}
      } else {
        copy.color.setHex(0xd4e2ee);copy.groundColor?.setHex(0x465a45);copy.intensity=.92;
      }
      scene.add(copy);
    });
    const floor=this.mesh(new T.CylinderGeometry(16,17,1.4,64),new T.MeshStandardMaterial({color:0x888d70,roughness:.87}));
    floor.position.y=-.72;
    grain.colorSpace=T.SRGBColorSpace;
    grain.wrapS=grain.wrapT=T.RepeatWrapping;grain.repeat.set(9,9);grain.anisotropy=4;floor.material.map=grain;
    relief.wrapS=relief.wrapT=T.RepeatWrapping;relief.repeat.copy(grain.repeat);relief.anisotropy=4;
    floor.material.normalMap=relief;floor.material.normalScale.setScalar(.53);
    // Visible square boundary corresponds to the server's collision envelope.
    const geo=new T.BufferGeometry().setFromPoints([[-10,-10],[-10,10],[10,10],[10,-10],[-10,-10]].map(([x,z])=>new T.Vector3(x,.045,z)));
    this.root.add(new T.Line(this.own(geo),this.own(new T.LineBasicMaterial({color:0xa1cab2}))));
    const placements=new Map();
    const plant=(name,x,z,scale,angle)=>{if(!placements.has(name))placements.set(name,[]);placements.get(name).push([x,z,scale,angle]);};
    for(let i=0;i<39;i++){
      const angle=i*2.39996,r=15+i%6*2.1;const x=Math.cos(angle)*r,z=Math.sin(angle)*r;
      if(z>7 && Math.abs(x)<12)continue;
      plant(i%8===0?'MotherTree_L2':'CrownFern_L1',x,z,.83+(i%4)*.17,angle);
    }
    for(let i=0;i<5;i++)plant('MotherTree_L2',(i-2)*12,-24-i%2*8,1.1+(i%3)*.19,i*.82);
    plant('RootReliquary_L1',0,-13,1.1,.2);
    for(let i=0;i<42;i++){const a=i*2.39996,r=10.8+i%3*.55;plant('ChoirFlower_L1',Math.cos(a)*r,Math.sin(a)*r,.68,a);}
    for(const s of [-1,1]){
      plant('ChoirCrown_L1',s*7,-9,.68,s*.3);
      const plinth = this.mesh(new T.CylinderGeometry(.56,.71,1.48,8),new T.MeshStandardMaterial({
        color:0xb2a590,map:grain,normalMap:relief,roughness:.86,
      }));
      plinth.scale.z=1.46;plinth.position.set(s*5.8,.74,-1);
      const cap=this.mesh(new T.CylinderGeometry(.7,.78,.18,8),new T.MeshStandardMaterial({color:0xb4b294}));
      cap.position.set(s*5.8,1.56,-1);cap.scale.z=1.46;
      plant('ChoirFlower_L1',s*5.8,-1,1.1,s);
    }
    kit.updateMatrixWorld(true);
    for(const [name,rows] of placements){
      const asset=kit.getObjectByName(name);if(!asset)throw Error('Missing Forest kit piece '+name);
      asset.traverse(part=>{if(!part.isMesh)return;
        const batch=new T.InstancedMesh(part.geometry,part.material,rows.length);
        rows.forEach(([x,z,k,a],i)=>{this.matrix.position.set(x,0,z);this.matrix.scale.setScalar(k);this.matrix.rotation.set(0,a,0);this.matrix.updateMatrix();batch.setMatrixAt(i,this.matrix.matrix.clone().multiply(part.matrixWorld));});
        batch.computeBoundingSphere();this.root.add(batch);this.own(batch);
      });
    }
  }
  effects(){
    const make=(color,shape)=>{
      const o=new T.InstancedMesh(this.own(shape),this.own(new T.MeshBasicMaterial({color})),48);
      o.count=0;o.frustumCulled=false;this.root.add(o);this.own(o);return o;
    };
    this.heart=this.mesh(new T.TorusGeometry(.38,.052,6,24),new T.MeshBasicMaterial({color:0xffe9b2}));
    this.notes=[make(leafColor,new T.OctahedronGeometry(.48)),make(echoColor,new T.TorusGeometry(.36,.11,6,12))];
    this.guide=this.mesh(new T.RingGeometry(.63,.76,6),new T.MeshBasicMaterial({color:0xd9f8cf,side:T.DoubleSide}));
    this.guide.rotation.x=-Math.PI/2;
    this.bolt=this.mesh(new T.CylinderGeometry(.042,.042,1,6),new T.MeshBasicMaterial({color:0xffe6a8}));this.bolt.visible=false;
    this.flash=0;this.shotAge=1;this.shotDir=new T.Vector3();this.up=new T.Vector3(0,1,0);
  }
  interface(){
    const el=document.createElement('section');el.id='forest-choir';
    const link=document.createElement('link');link.rel='stylesheet';link.href=new URL('./forest-choir.css',import.meta.url).href;document.head.append(link);this.style=link;
    document.body.classList.add('forest-rehearsal');document.body.append(el);this.panel=el;
    el.innerHTML='<header><small>FOREST · CHOIR GARDEN</small><h1>Serephina</h1><p>The Harmony Goddess</p><progress data-boss aria-label="Guardian resonance" max="180"></progress><span data-phase></span></header><aside aria-live="polite"><strong data-call></strong><span data-hint></span></aside><footer><span data-suit></span><span data-link></span><div><button data-act="ready">Begin rehearsal</button><button data-act="fire">Fire</button><button data-act="dash">Dodge</button><button data-act="rescue">Revive</button></div><small>WASD move · Alt-click to walk · Shift sprint · Right-drag or ←/→ turn · Space heart-lock · Click aim and fire · V dodge · E revive</small><label><input type="checkbox" data-reduce> Reduced effects</label> <a href="?game=zeknova">Return to campaign</a></footer>';
    this.fields=Object.fromEntries(['boss','phase','call','hint','suit','link','reduce'].map(k=>[k,el.querySelector('[data-'+k+']')]));
    if(this.client.release){
      const {name, revision, run}=this.client.release;
      el.querySelector('header small').textContent=`${name} · r${revision} · ${run}`;
      this.reward=document.createElement('small');el.querySelector('footer').prepend(this.reward);
      const back=el.querySelector('footer a');back.href=new URL('../../../#worlds',import.meta.url);back.textContent='World Library';
    }
    this.ready=el.querySelector('[data-act=ready]');this.fields.reduce.checked=this.reduced;
    this.onClick=e=>{const kind=e.target.closest('[data-act]')?.dataset.act;if(kind)this.action(kind);};
    this.onChange=()=>{this.reduced=this.fields.reduce.checked;};
    this.onKey=e=>{
      if(e.target.closest?.('input,textarea,select') || (e.code==='Space' && e.target.closest?.('button')))return;
      const kind={Space:'fire',KeyV:'dash',KeyE:'rescue'}[e.code];if(!kind)return;
      e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)this.action(kind);
    };
    this.onPointer=e=>{
      if(e.button!==0 || e.target!==this.game.renderer.domElement)return;
      if(e.altKey){
        e.preventDefault();e.stopImmediatePropagation();
        if(this.game.paused||this.client.state!=='online'||this.client.predicted.hp===0||
           document.documentElement.hasAttribute('data-game-input-modal'))return;
        const point=this.pointAt(e.clientX,e.clientY,this.walkPlane);
        if(point&&authorityWalkable(point.x,point.z,this.client.replica.layout)){
          this.game.renderer.domElement.focus({preventScroll:true});
          this.game.player.setMoveTarget(point);
        }
        return;
      }
      if(this.fireAt(e.clientX,e.clientY))e.stopImmediatePropagation();
    };
    el.addEventListener('click',this.onClick);this.fields.reduce.addEventListener('change',this.onChange);
    window.addEventListener('keydown',this.onKey,true);window.addEventListener('pointerdown',this.onPointer,true);
  }
  pointAt(clientX, clientY, plane) {
    const box = this.game.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera({
      x: (clientX - box.left) / box.width * 2 - 1,
      y: 1 - (clientY - box.top) / box.height * 2,
    }, this.game.camera);
    return this.ray.ray.intersectPlane(plane, this.aim);
  }
  fireAt(clientX, clientY) {
    const target = this.pointAt(clientX, clientY, this.plane);
    if (!target) return false;
    this.action('fire', target);
    return true;
  }
  action(kind,aim=null){
    if(this.game.paused||this.client.state!=='online')return;
    const o=this.client.replica.state.objective,p=this.client.predicted,player=this.game.player;
    const dodge=kind==='dash';
    if(dodge&&(p.hp===0||o.tick<p.dashAt||!['warning','flight','rest'].includes(o.stage)||
       this.client.pending.some(input=>input.kind==='dash')))return false;
    const travel = dodge ? shoulderMovement(player.controls, player.group.rotation.y) : null;
    let x=travel?.x??((aim?.x??o.bossX)-p.x);
    let z=travel?.z??((aim?.z??o.bossZ)-p.z);
    if(dodge&&!x&&!z){
      const target=player.moveTarget;
      if(target){x=target.x-p.x;z=target.z-p.z;}
      if(!x&&!z)({x,z}=this.direction);
    }
    const len=Math.hypot(x,z)||1;
    const queued=this.client.intent(kind==='fire'||dodge?{kind,x:x/len,z:z/len}:{kind});
    if(queued && kind==='fire')this.game.sound?.play('weapon.pulse');
    if(queued && dodge){
      player.setMoveTarget(null);
      this.game.sound?.play('move.dodge');
    }
    return queued;
  }
  sync(){
    const c=this.client,o=c.replica.state.objective,p=c.replica.state.players[c.playerId],key=o.round+'/'+o.phase+'/'+o.stage+'/'+o.phrase;
    const live=c.state==='online' && this.audioEpoch===c.replica.epoch;
    this.audioEpoch=c.state==='online'?c.replica.epoch:null;
    if(this.tick!==o.tick){this.tick=o.tick;this.received=performance.now();}
    if(key!==this.key){
      const call=sections[o.stage]??[this.score.patterns[o.pattern].label,this.score.patterns[o.pattern].hint];
      this.fields.call.textContent=call[0];this.fields.hint.textContent=call[1];this.key=key;
      if(o.stage==='warning'){this.motion.playCue(SEREPHINA_PHASE_CUES[o.phase-1],{restart:false});if(live)this.game.sound?.play('boss.forest_serephina.'+o.phase,{point:{x:o.bossX,y:2,z:o.bossZ}});}
      if(live && o.stage==='flight'){
        this.game.sound?.play('impact.shield',{pitch:1.5});
        const color = [0x59ded0, 0xa77aff, 0xff638a][o.phase - 1];
        this.game.effekseer?.play('guardian', {x:o.bossX,y:1,z:o.bossZ}, {color, scale:1.6});
      }
      if(live && o.stage==='rest')this.game.sound?.play('ui.confirm');
    }
    this.fields.boss.value=o.hp;this.fields.phase.textContent='Phase '+o.phase+' / 3 · '+phaseNames[o.phase-1];
    this.fields.suit.textContent=p.hp?'Suit '+p.hp+' / 100':'Suit down · ally revive within 2 m';
    this.fields.link.textContent=c.state+' · '+Object.keys(c.replica.state.players).length+' officer(s) · '+o.duets+' duets';
    this.ready.hidden=!['waiting','fallen','complete'].includes(o.stage);
    this.ready.textContent=o.stage==='waiting'?'Begin rehearsal':'Rehearse again';
    if(this.client.release){
      this.ready.hidden=o.stage!=='waiting'&&o.stage!=='fallen';
      this.ready.textContent=o.stage==='waiting'?'Begin expedition':'Retry expedition';
      this.reward.textContent=o.resolution ? (p.rewardGranted ? `Rewards saved · ${p.credits} credits · ${p.timber} timber · ${p.iron} iron` : 'Expedition completed') : '';
    }
    if(live && this.hp!=null&&p.hp<this.hp){this.flash=.15;this.game.sound?.once(p.hp===0?'suit.death':'suit.light',300);}
    if(live && this.lastShot!==undefined&&p.lastShot>this.lastShot){this.shotAge=0;if(p.shotHit)this.game.sound?.play('weapon.confirm');}
    this.hp=p.hp;this.lastShot=p.lastShot;
  }
  frame(dt,direction){
    const o=this.client.replica.state.objective,p=this.client.predicted;
    if(direction.x||direction.z)this.direction={...direction};
    const age=o.tick-o.at+Math.min(1.6,(performance.now()-this.received)/50);
    this.boss.position.lerp(this.shotDir.set(o.bossX,0,o.bossZ),Math.min(1,dt*9));this.boss.rotation.y=Math.atan2(p.x-o.bossX,p.z-o.bossZ);
    this.motion.update(dt);for(const mesh of this.notes)mesh.count=0;
    const warning=o.stage==='warning',live=o.stage==='flight';
    if(warning||live){
      const phase=warning?(this.score.patterns[o.pattern].family==='lanes'?this.score.flight*.24:6):age;
      visitNotes(this.score,o,phase,(x,z,v)=>{
        const mesh=this.notes[v];this.matrix.position.set(x,warning?.18:.8,z);this.matrix.rotation.set(0,o.angle,0);
        if(warning)this.matrix.scale.set(.8,.18,.8);else this.matrix.scale.setScalar(1);
        this.matrix.updateMatrix();mesh.setMatrixAt(mesh.count++,this.matrix.matrix);
      });
      for(const mesh of this.notes)mesh.instanceMatrix.needsUpdate=true;
    }
    this.guide.visible=warning||live;
    if(this.score.patterns[o.pattern].family==='lanes')this.guide.position.set(0,.06,0);
    else this.guide.position.set(o.bossX+6*Math.cos(o.angle),.06,o.bossZ+6*Math.sin(o.angle));
    this.heart.visible=o.stage==='rest';this.heart.position.copy(this.boss.position);this.heart.position.y+=2.9;this.heart.position.z+=.38;
    this.heart.scale.setScalar(this.reduced?1:1+.12*Math.sin(age*.3));
    this.shotAge+=dt;this.bolt.visible=this.shotAge<.13;
    if(this.bolt.visible){
      const from=this.game.player.group.position;const self=this.client.replica.state.players[this.client.playerId],len=self.shotHit?Math.hypot(o.bossX-from.x,o.bossZ-from.z):12;
      this.shotDir.set((self.shotX??0)*len,self.shotHit?2.4:0,(self.shotZ??-1)*len);
      this.bolt.position.copy(from).addScaledVector(this.shotDir,.5);this.bolt.position.y+=.85;
      this.bolt.scale.y=this.shotDir.length();this.bolt.quaternion.setFromUnitVectors(this.up,this.shotDir.normalize());
    }
    this.flash=Math.max(0,this.flash-dt);this.panel.classList.toggle('hurt',this.flash>0&&!this.reduced);
  }
  dispose(){
    window.removeEventListener('keydown',this.onKey,true);window.removeEventListener('pointerdown',this.onPointer,true);
    this.panel?.remove();this.style?.remove();document.body.classList.remove('forest-rehearsal');
    this.motion?.dispose();
    const bones=new Set();this.boss?.traverse(o=>{if(o.skeleton)bones.add(o.skeleton);});for(const b of bones)b.dispose();
    this.root.removeFromParent();for(const r of this.resources)r.dispose();for(const l of this.leases)l.release();
    if(this.hosts){for(const [obj,parent] of this.hosts)parent?.add(obj);}
    if(this.game.renderer.render===this.renderChoir)this.game.renderer.render=this.renderBefore;
  }
}
