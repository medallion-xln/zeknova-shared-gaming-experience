import * as T from '../../assets/vendor/three.module.min.js';
import { getThreeAssetService } from '../../packages/assets/src/threeAssetService.js';
import { regionMix, REGIONS } from './PlanetLayout.js';
import { climateStrength } from './Civilizations.js';
import { loadSurfaces, PlanetSurfaces, KIT } from './PlanetSurfaces.js';
import { PlanetEcology } from './PlanetEcology.js';
import { RampartWalk } from './RampartWalk.js';
import { EncounterGround } from './EncounterGround.js';
import { PlanetWeather } from './PlanetWeather.js';

export class PlanetDirector {
  constructor(game){this.game=game;this.group=new T.Group();this.group.name='ZEK_WORLD';}
  install(){
    if(!this.game?.terrain?.mesh)return this;
    this.game.planetArt=this;this.load().catch(e=>{console.warn('Planet art failed to initialize',e);this.dispose();});return this;
  }
  async load(){
    const service=getThreeAssetService().service;
    const [art,maps]=await Promise.allSettled([service.acquire(KIT+'planet-kit.glb',{type:'gltf',owner:'campaign-planet',retries:1}),loadSurfaces()]);
    if(art.status==='fulfilled')this.lease=art.value;
    if(this.closed||art.status==='rejected'||maps.status==='rejected'){
      this.lease?.release();this.lease=null;
      if(maps.status==='fulfilled')Object.values(maps.value).forEach(t=>t.dispose());
      if(!this.closed)throw (art.reason??maps.reason);
      return;
    }
    this.surfaces=new PlanetSurfaces(this.game,this.group,maps.value);this.ecology=new PlanetEcology(this.game,this.group,this.lease.value.scene,maps.value);
    this.walkway=new RampartWalk(this.game.terrain,this.ecology.sites.get('Stronghold'),this.group);
    this.discovered=new Set();
    const school=this.ecology.sites.get('Orphanage'),paint=maps.value['watch-dock-mural'];
    paint.colorSpace=T.SRGBColorSpace;
    this.mural=new T.Mesh(new T.PlaneGeometry(1.24,.89),new T.MeshStandardMaterial({map:paint,roughness:.91,side:T.DoubleSide}));
    this.mural.name='The children’s portrait of Max';this.mural.position.set(school.x+2.7,school.y+1.25,school.z+1.25);this.group.add(this.mural);
    this.courtFloor=new EncounterGround(this.game,this.group,this.surfaces.env);
    this.weather=new PlanetWeather(this.game,this.group);this.game.scene.add(this.group);this.ready=true;
    this.motion=matchMedia('(prefers-reduced-motion: reduce)');
    this.time=0;
    this.tick();this.timer=setInterval(()=>this.tick(),180);
  }
  tick(){
    if(this.game.disposed)return this.dispose();
    const regionalEnvironment=this.game.aoEnvironment;
    if(regionalEnvironment!==this.regionalEnvironment){
      this.regionalEnvironment?.setCampaignSurfaceActive?.(false);
      this.regionalEnvironment=regionalEnvironment;regionalEnvironment?.setCampaignSurfaceActive?.(true);
    }
    if(this.game.paused)return;
    const p=this.game.player.group.position;
    // A common day and storm clock keeps clients looking at the same sky.
    const seconds=Date.now()/1000;
    this.update(p,(seconds/1140+this.game.terrain.seed%83/83)%1);
    this.updateLods(this.game.camera.position);
    // Preview and spectator sessions can run without the campaign player loop.
    if(!this.game.officerPresentation)this.animate(.18);
  }
  animate(dt){
    if(!this.ready||this.region===undefined||this.game.paused||document.hidden||!(dt>0))return;
    const p=this.game.player.group.position,reduced=this.motion.matches;
    const delta=Math.min(.18,dt);
    this.time+=delta;
    const wind=(.38+.62*this.strength)*(.76+.24*Math.sin(this.time*.74));
    this.weather.update(p,this.region,this.time,this.strength,delta,reduced);
    this.surfaces.animate(this.time,reduced);
    this.ecology.animate(p,this.time,reduced?0:wind);
  }
  update(p,day){
    const seconds=Date.now()/1000,localTime=seconds%36000,[a,b,blend]=regionMix(p.x,p.z),region=blend<.5?a:b;
    const climate=this.game.civilizations?.[REGIONS[region].id]?.weather;
    const natural=climateStrength[climate] ??
      .5+.5*Math.sin(seconds/58+region*1.67+this.game.terrain.seed%19);
    const weather=this.game.sentinelGrid?.weather(natural)??natural;
    this.region=region;this.strength=weather;
    this.surfaces.update(p,day,weather,localTime);
    this.ecology.refreshSuppression();this.ecology.setCourt(this.game.bossManager);this.courtFloor.update(this.game.bossManager,p);
    for(const [m,base] of this.ecology.emissions)m.emissiveIntensity=base*(1.3+.52*Math.cos(day*2*Math.PI));
    this.updateWatch(p);
    this.walkway.deck.visible=!this.walkway.site.suppressed;this.mural.visible=!this.ecology.sites.get('Orphanage').suppressed;
    if(!this.game.bossManager?.active&&!this.game.paused){
      for(const [type,description] of [['Orphanage','The smallest bootprints climb to the top of the guardian’s watch dock.'],['Stronghold','The gate was rebuilt from the inside. A ramp leads to the old watch.'],['ClimateVault','Behind the ice, one instrument still keeps time.']]){
        const s=this.ecology.sites.get(type);
        if(!s.suppressed&&!this.discovered.has(type)&&Math.hypot(p.x-s.x,p.z-s.z)<8){
          this.discovered.add(type);this.game.ui?.showToast?.(s.label,description,'info');
        }
      }
    }
    const manager=this.game.bossManager,sim=manager?.active&&manager.config.missionId==='advanced-research';
    if(sim){
      const proximity=1-T.MathUtils.smoothstep(Math.hypot(p.x-manager.center.x,p.z-manager.center.z),13,45);
      const fog=this.game.scene.fog;fog?.color.lerp(new T.Color('#193338'),proximity*.91);if(fog)fog.density+=proximity*.012;
      this.surfaces.skies[1].visible=true;this.surfaces.skies[1].material.opacity=Math.max(this.surfaces.skies[1].material.opacity,proximity*.87);
    }
  }
  updateLods(p){this.ecology.updateLods(p);}
  updateWatch(player){
    const site=this.ecology.sites.get('Orphanage'),close=Math.hypot(player.x-site.x,player.z-site.z)<33&&!site.suppressed;
    const onWatch=close&&!(this.game.bossManager?.active&&this.game.bossManager.config.missionId==='stronghold');
    if(this.watch){this.watch.visible=onWatch;return;}
    if(!onWatch||this.watchPending||performance.now()<(this.retryWatch??0))return;
    this.watchPending=true;getThreeAssetService().service.acquire('assets/models/boss-max-orphanage.glb',{type:'gltf',owner:'orphanage-watch'}).then(lease=>{
      if(this.closed){lease.release();return;}
      this.watchLease=lease;const root=lease.value.scene.clone(true);root.name='Max at the painted watch dock';root.scale.setScalar(.69);
      root.position.set(site.x-5.66,site.y+.20,site.z+1.86);
      for(const [side,s] of [['L',1],['R',-1]]){
        root.getObjectByName('Shoulder_'+side).rotation.z=-s*1.25;
        root.getObjectByName('Elbow_'+side).rotation.y=-s*.34;
      }
      this.group.add(root);this.watch=root;
    }).catch(()=>{this.retryWatch=performance.now()+30000;}).finally(()=>{this.watchPending=false;});
  }
  dispose(){
    if(this.closed)return;
    this.closed=true;this.ready=false;this.regionalEnvironment?.setCampaignSurfaceActive?.(false);clearInterval(this.timer);
    this.group.removeFromParent();this.mural?.geometry.dispose();this.mural?.material.dispose();this.walkway?.dispose();this.courtFloor?.dispose();this.weather?.dispose();this.ecology?.dispose();this.surfaces?.dispose();this.watchLease?.release();this.lease?.release();this.lease=null;
    if(this.game.planetArt===this)delete this.game.planetArt;
  }
}
