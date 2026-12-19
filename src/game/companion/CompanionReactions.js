import { CanvasTexture, MathUtils, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from '../../../assets/vendor/three.module.min.js';

const cues={
  ready:   {duration:1.15,priority:1,color:'#80eeff'},
  alert:   {duration:1.12,priority:2,color:'#ffbf56'},
  assist:  {duration:.74,priority:2,color:'#74ebff'},
  concern: {duration:1.35,priority:4,color:'#ff987a'},
  relief:  {duration:1.18,priority:3,color:'#79ffbe'},
  cheer:   {duration:1.25,priority:5,color:'#94f9cc'},
  victory: {duration:2.15,priority:6,color:'#ffda78'},
};

// Consume edges, never the persistent flags themselves. Loading an officer
// with a full reward history should not replay twelve celebrations.
export class CompanionReactions {
  kind=null;
  age=0;
  clock=0;
  last=Object.create(null);

  show(kind){
    if(this.kind&&cues[this.kind].priority>=cues[kind].priority)return;
    if(this.clock-(this.last[kind]??-Infinity)<cues[kind].duration+.45)return;
    this.kind=kind;
    this.age=0;
    this.last[kind]=this.clock;
  }

  advance(dt,game,charging){
    if(game.paused)return;
    this.clock+=dt;
    this.age+=dt;
    if(this.kind&&this.age>=cues[this.kind].duration)this.kind=null;
    const player=game.player,health=player.health;
    const mask=game.traversal?.mask??0,support=game.traversal?.support;
    const won=!!game.guardianCounters?.active?.won;
    const danger=!!game.bossManager?.active;
    if(this.player===player){
      if(mask&~this.mask)this.show('victory');
      if(won&&!this.won)this.show('cheer');
      if(health<this.health)this.show('concern');
      if(health>this.health&&(health-this.health>=5||this.health<=0))this.show('relief');
      if(support&&support!==this.support)this.show('assist');
      if(charging&&!this.charging)this.show('ready');
      if(danger&&!this.danger)this.pendingAlert=true;
      if(!danger)this.pendingAlert=false;
      if(this.pendingAlert&&game.bossManager.elapsed>=1.9){
        this.pendingAlert=false;
        this.show('alert');
      }
    }else{
      this.player=player;
      this.kind=null;this.pendingAlert=danger;
      this.last=Object.create(null);
    }
    this.health=health;this.mask=mask;this.support=support;
    this.charging=charging;this.danger=danger;this.won=won;
  }
  get progress(){return this.kind?this.age/cues[this.kind].duration:0;}
  get nod(){
    const beat=Math.sin(this.progress*Math.PI);
    switch(this.kind){
      case 'concern':return -.23*beat;
      case 'alert':return .12*beat;
      case 'assist':return .18*beat;
      case 'relief':return -.14*beat*Math.sin(this.progress*Math.PI*2);
      case 'cheer':case 'victory':return .18*beat*Math.sin(this.progress*Math.PI*4);
      default:return 0;
    }
  }
}

// A tiny projected face, drawn only when its expression or eyelids change.
function draw(ctx,kind,blink){
  const ink=cues[kind].color;
  ctx.clearRect(0,0,192,128);
  ctx.lineCap=ctx.lineJoin='round';
  ctx.strokeStyle=ink;ctx.lineWidth=4;ctx.fillStyle='#051725';
  ctx.beginPath();ctx.roundRect(12,10,168,94,36);
  ctx.fill();ctx.stroke();
  ctx.fillStyle=ink;
  ctx.beginPath();ctx.moveTo(84,103);ctx.lineTo(96,116);ctx.lineTo(108,103);ctx.fill();
  function stroke(points,width=9){
    ctx.lineWidth=width;ctx.beginPath();
    for(const [x,y] of points)ctx.lineTo(x,y);
    ctx.stroke();
  }
  function spark(x,y,r){
    ctx.beginPath();
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,k=i%2?r*.38:r;
      ctx.lineTo(x+k*Math.cos(a),y+k*Math.sin(a));
    }
    ctx.fill();
  }
  for(const side of [-1,1]){
    const x=96+side*35;
    if(blink)stroke([[x-10,57],[x+10,57]],7);
    else if(kind==='victory')spark(x,51,23);
    else if(kind==='cheer'||kind==='relief')stroke([[x-15,58],[x,42],[x+15,58]]);
    else if(kind==='concern')stroke([[x-13*side,39],[x+12*side,52],[x+13*side,60]]);
    else if(kind==='assist')stroke([[x-12,66],[x+6,52],[x-12,38]]);
    else if(kind==='ready')stroke([[x-13*side,60],[x+13*side,46]]);
    else {stroke([[x,34],[x,53]],12);stroke([[x,70],[x,71]],10);}
  }
  if(['cheer','victory','relief'].includes(kind))stroke([[83,72],[96,80],[109,72]],6);
  if(kind==='concern')stroke([[82,79],[96,71],[110,79]],6);
}

export function createCompanionDisplay(game){
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const state=new CompanionReactions();
  const canvas=document.createElement('canvas');canvas.width=192;canvas.height=128;
  const ctx=canvas.getContext('2d');
  const map=new CanvasTexture(canvas);map.colorSpace=SRGBColorSpace;
  const material=new SpriteMaterial({map,transparent:true,depthWrite:false,toneMapped:false});
  const face=new Sprite(material);
  face.name='SCOUT reaction';face.visible=false;
  game.scene.add(face);
  const ndc=new Vector3();
  let previous,blinked;
  return {
    state,
    get nod(){return motion.matches?0:state.nod;},
    sync(s,managed){
      const machine=game.player.machine,camera=game.camera;
      face.visible=false;
      if(!state.kind||!machine?.visible||!game.player.group.visible||game.mode!=='explore'||
         game.player.flightActive||document.documentElement.classList.contains('zk-introducing'))return;
      const t=state.progress,still=motion.matches;
      if(managed){
        if(!s.has||s.stowed||s.alpha<.3)return;
        face.position.copy(s.world);
        face.position.y+=s.measure.size.y*s.scale*.5+.22;
      }else{
        const body=machine.children.find(node=>node.visible&&node.userData.targetHeight>0);
        if(!body)return;
        body.getWorldPosition(face.position);
        face.position.y+=body.userData.targetHeight*machine.scale.y+.35;
      }
      if(!still)face.position.y+=.042*Math.sin(t*Math.PI);
      camera.updateMatrixWorld();
      ndc.copy(face.position).project(camera);
      if(Math.abs(ndc.z)>1||Math.abs(ndc.x)<.26&&Math.abs(ndc.y)<.33)return;
      const blink=!still&&t>.55&&t<.63;
      if(previous!==state.kind||blink!==blinked){
        draw(ctx,state.kind,blink);map.needsUpdate=true;
        previous=state.kind;blinked=blink;
      }
      const fade=still?1:Math.min(MathUtils.smoothstep(t,0,.12),1-MathUtils.smoothstep(t,.77,1));
      const size=MathUtils.clamp(camera.position.distanceTo(face.position)*.094,.34,1.08)*(.84+.16*fade);
      face.scale.set(size,size*2/3,1);
      material.opacity=fade*(managed?s.alpha:1);
      face.visible=true;
    },
    dispose(){face.removeFromParent();material.dispose();map.dispose();},
  };
}
