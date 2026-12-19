import { readGameState } from '../MusicDirector.js';

const finale='arctic_white_screecher';
export const THEMES = {
  desert_sunscar_colossus:'Brass at High Noon',
  wetlands_mire_siren:'Under the Reeds',
  highlands_stormback:'Five Beats of Thunder',
  forest_ancient_thornwarden:'Heartwood',
  desert_cinder_scrapper:'Obsidian Forge',
  wetlands_broodwarden:'The Hive Stirs',
  arctic_archive_shade:'Glass Memory',
  forest_serephina:'Chorus of the Canopy',
  wetlands_drowned_tremor:'Below the Waterline',
  forest_max_orphanage:'Max’s Music Box',
  highlands_sentinel_prime:'The Last Circuit',
  arctic_white_screecher:'Cry of the Frozen Reach',
};
const slots=['theme','drive','threat','win'];
const clamp=x=>Math.min(1,Math.max(0,x));

export function combatPressure(manager, health, recent, countered) {
  const phase=manager?.config?.phases?.findIndex(p=>p.id===manager.phase?.id)??0;
  const danger=clamp((manager?.pool?.active?.length??0)/32);
  const boss=manager?.active;
  const tension=boss ? .17+Math.max(0,phase)*.19+danger*.26 : 0;
  const surge=recent*(boss ? .28 : .88);
  return clamp(tension+surge+(1-clamp(health))*.24)*(countered ? .24 : 1);
}

// MusicDirector owns the persisted preference and the two long fallback tracks.
// This layer hands them back the moment an encounter stops or decoding fails.
export class AdaptiveScore {
  constructor(engine) {
    this.engine=engine;
    this.pressure=0;
    this.id=null;
    this.winUntil=0;
  }

  bind(elements) {
    if(!elements?.exploration || this.elements===elements)return;
    this.elements=elements;
    const e=this.engine;
    this.bed??=e.context.createGain();
    if(!this.tracks)this.bed.connect(e.bus.music);
    for(const node of this.tracks??[])node.disconnect();
    this.tracks=Object.values(elements).map(el=>{
      const node=e.context.createMediaElementSource(el);
      node.connect(this.bed);
      return node;
    });
  }

  prepare(id) {
    this.engine.preload(['theme','drive','win'].map(part=>'score.'+id+'.'+part));
  }

  // Stream the long orchestral track so it cannot evict the short effects bank.
  startFinale(offset) {
    const e=this.engine, c=e.context;
    if(!this.orchestra){
      const audio=new Audio();
      audio.loop=true;
      audio.src=new URL('../../../assets/audio/performance/white-screecher.mp3',import.meta.url).href;
      this.orchestra=audio;
      this.source=c.createMediaElementSource(audio);
      this.filter=c.createBiquadFilter();
      this.filter.Q.value=.3;
      this.output=c.createGain();
      this.output.gain.value=0;
      this.source.connect(this.filter).connect(this.output).connect(e.bus.music);
    }
    // Leave a paused element at its current frame. Hosts without HTTP range
    // requests can rewind the stream on a redundant seek, even to the same time.
    if(offset===0 && this.orchestra.currentTime>0)this.orchestra.currentTime=0;
    this.orchestra.play().catch(()=>{}); // Local stems remain active until audio advances.
  }

  change(id,actor) {
    if(this.id===id&&this.actor===actor)return;
    this.id=id;
    this.actor=actor;
    for(const name of ['theme','drive'])this.engine.stop(name,.35);
    if(this.orchestra){
      this.orchestra.pause();
      this.output.gain.value=0;
    }
    this.loading=null;
    this.offset=this.suspended?.actor===actor ? this.suspended?.offset??0 : 0;
    this.suspended=null;
    if(id){
      this.winUntil=0;
      this.engine.stop('win',.24);
      this.engine.stop('threat',.23);
      this.prepare(id);
      if(id===finale)this.startFinale(this.offset);
    }
  }

  async startPair(id) {
    const e=this.engine;
    const keys=['theme','drive'].map(part=>'score.'+id+'.'+part);
    if(this.loading || keys.some(k=>!e.assets?.[k]||e.failures.has(k)))return;
    const request=this.loading={};
    try {
      const buffers=await Promise.all(keys.map(k=>e.buffer(k)));
      if(this.loading!==request || !buffers.every(Boolean))return;
      // Both buffers must be ready before selecting a common sample clock.
      e.stop('theme');e.stop('drive');
      const at=e.context.currentTime+.036;
      const voices=await Promise.all(keys.map((key,i)=>
        e.play(key,{slot:i?'drive':'theme',loop:true,at,offset:this.offset,gain:0})));
      if(this.loading===request && !voices.every(Boolean)){
        e.stop('theme');e.stop('drive');
      }
    }finally{
      if(this.loading===request)this.loading=null;
    }
  }

  victory(id) {
    this.change(null);
    this.suspended=null;
    if(!this.volume)return;
    this.winUntil=performance.now()+3600;
    this.engine.play('score.'+id+'.win',{slot:'win',gain:this.volume});
  }

  get volume(){
    const music=globalThis.ZekNovaMusic?.director;
    if(music?.muted||music?.started===false||this.engine.mix.muted)return 0;
    return music?.volume??1;
  }

  tick(game,health,lastCombatAt,now) {
    const e=this.engine,c=e.context;
    if(!c || c.state!=='running')return;
    const {bossActive,bossDefeated}=readGameState(game);
    const manager=game.bossManager;
    const vol=this.volume;
    if(!vol){this.hush();return;}
    const id=bossActive&&!bossDefeated ? manager.config?.id??null : null;
    this.change(id,id ? manager.boss : undefined);
    if(!id)this.suspended=null;
    const recent=clamp(1-(now-lastCombatAt)/4200);
    const target=combatPressure(manager,health,recent,game.guardianCounters?.active?.won);
    this.pressure+=(target-this.pressure)*(target>this.pressure ? .44 : .17);
    let bed=1;
    if(id) {
      const live=id===finale && this.orchestra?.currentTime>0 && !this.orchestra.paused && this.orchestra.readyState>=3;
      if(id===finale){
        const level=vol*(.31+this.pressure*.21)*(e.mix.gentle ? .62 : 1);
        this.output.gain.setTargetAtTime(live?level:0,c.currentTime,.14);
        this.filter.frequency.setTargetAtTime(3400+15500*this.pressure,c.currentTime,.21);
      }
      if(live){
        e.stop('theme',.45);e.stop('drive',.45);
        bed=0;
      }else if(e.slots.get('theme')?.voice && e.slots.get('drive')?.voice){
        bed=0;
        e.level('theme',vol*(.81+this.pressure*.19));
        e.level('drive',vol*(.035+this.pressure));
      }else this.startPair(id);
    }else if(now<this.winUntil){
      e.level('win',vol);
      bed=clamp((now-this.winUntil+1100)/1100);
    }else if(recent>0&&!bossDefeated) {
      e.play('score.threat',{slot:'threat',loop:true,gain:vol*this.pressure});
      e.level('threat',vol*this.pressure);
      bed=1-.37*this.pressure;
    }else e.stop('threat',.54);
    this.bed?.gain.setTargetAtTime(bed,c.currentTime,.145);
  }

  hush() {
    if(this.id){
      const theme=this.engine.slots.get('theme')?.voice;
      const offset=this.id===finale ? this.orchestra.currentTime : theme
        ? theme.offset+Math.max(0,this.engine.context.currentTime-theme.startedAt) : 0;
      const {actor,id}=this;
      this.change(null);
      this.suspended={actor,id,offset};
    }
    for(const slot of slots)this.engine.stop(slot,.045);
    this.winUntil=0;
    this.pressure=0;
    if(this.bed)this.bed.gain.setTargetAtTime(0,this.engine.context.currentTime,.018);
  }

  get title() {
    const id=this.id??this.suspended?.id;
    return THEMES[id];
  }

  dispose() {
    this.hush();
    this.suspended=null;
    if(this.orchestra){
      this.orchestra.pause();
      this.orchestra.removeAttribute('src');
      this.orchestra.load();
    }
    for(const node of [this.source,this.filter,this.output,this.bed,...this.tracks??[]])node?.disconnect();
  }
}
