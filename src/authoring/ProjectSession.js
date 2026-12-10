import { createGameProject, validateGameProject } from './GameProject.js';
import { rankFromRecords, RANK_ORDER } from '../game/OfficerRank.js';

export async function createProjectSession({ params = new URLSearchParams(location.search), fetchImpl = globalThis.fetch.bind(globalThis), storage = globalThis.localStorage } = {}) {
  const world=params.get('world');
  const mode = params.get('studio') || (world?'play':null);
  if(world&&!['edit','play'].includes(mode))throw Error('Unknown variation launch mode.');
  const run = params.get('run');
  const cooperative = run !== null && params.get('authority') === '1' && params.get('encounter') === 'forest';
  const requestedRevision = params.get('rev');
  if (cooperative && (params.has('studio') || params.has('draft') || !/^[a-z0-9][a-z0-9-]{0,31}$/.test(run)
    || requestedRevision === null || !/^\d{1,10}$/.test(requestedRevision))) throw Error('Invalid cooperative launch.');
  const preview = !cooperative && ['edit','play'].includes(mode);
  let project;
  const draft = params.get('draft');
  if (preview && draft) {
    const raw = storage.getItem('zeknova.studio.preview.' + draft);
    if (!raw) throw new Error('This Studio preview expired. Launch it again from Studio.');
    const record = JSON.parse(raw);
    if (!record.createdAt || Date.now() - record.createdAt > 86400000) throw new Error('This Studio preview expired. Launch it again from Studio.');
    project = validateGameProject(record.project);
  } else {
    const url=new URL(world?'../../api/world-library.php':'../../api/editor-project.php',import.meta.url);
    if(world){url.searchParams.set('world',world);if(params.has('rev'))url.searchParams.set('rev',params.get('rev'));}
    const response = await fetchImpl(url, { credentials:'same-origin', cache:'no-store' });
    if (!response.ok) throw new Error('The ZekNova game project could not be loaded.');
    const result = await response.json();
    // The explicitly supported static/offline launcher has no PHP project API.
    project = result.project ? validateGameProject(result.project) : !response.headers.get('X-ZekNova-Environment') && result.ok === true ? createGameProject() : validateGameProject(result.project);
  }
  if((project.metadata.game.worldId??null)!==world)throw Error('Selected world does not match the project.');
  if (cooperative && project.metadata.game.revision !== Number(requestedRevision)) throw Error('Selected cooperative revision is unavailable.');
  const settings = project.worlds.main.entities.find(e=>e.components.zeknova.kind==='settings').components.zeknovaSettings;
  const user = preview ? { id:'studio-preview', displayName:'Studio preview', email:'studio@example.invalid', teamName:'ZekNova Studio', teamCode:world||'STUDIO-WORLD', officerClass:settings.startingRank, biome:'highlands', rankXp:0 } : null;
  let saved = null, revision = 0;
  const campaign = cooperative ? { world: world ?? 'zeknova', revision: Number(requestedRevision), run } : undefined;
  const session = { project, preview, mode, user, campaign, hasSavedGame:false, nativeFetch:fetchImpl };
  const wrapped = async (input, init={}) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    const method = String(init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    if (url.origin === location.origin && /\/api\//.test(url.pathname) && !url.pathname.endsWith('/editor-project.php')) {
      if (preview) {
        let body = {}; try { body = JSON.parse(init.body || '{}'); } catch {}
        let result = { ok:true };
        if (url.pathname.endsWith('/session.php')) result={user,environment:'local',auth:{authenticated:true,enrolled:true,enrollment:user,identity:user,mode:'demo'}};
        else if (url.pathname.endsWith('/save.php')) {
          if(method==='GET')result={save:saved};else{saved=body;result={ok:true,revision:++revision};}
        } else if (url.pathname.endsWith('/multiplayer.php')) result={ok:true,revision:0,players:[],world:{buildings:[]},chat:{seq:0,messages:[]}};
        // The synthetic officer is already deployed in the authored world.
        // Omitting this flag makes the native runtime redeploy on every sync.
        else if (url.pathname.endsWith('/progression.php')) {
          const earned=world?rankFromRecords(saved?.buildings).rank:settings.startingRank;
          const rank=RANK_ORDER[earned]>RANK_ORDER[settings.startingRank]?earned:settings.startingRank;
          result={ok:true,rank,biome:'highlands',deployed:true,personalObjectives:Array.isArray(body.personalObjectives)?body.personalObjectives:[],teamCompleted:0};
        }
        else if (url.pathname.endsWith('/leaderboard.php')) result={leaderboard:[]};
        else if (url.pathname.endsWith('/reset.php')) {saved=null;result={ok:true};}
        else if (url.pathname.endsWith('/teams.php')) result={teams:[]};
        return new Response(JSON.stringify(result),{status:200,headers:{'Content-Type':'application/json'}});
      }
      if (method==='GET' && url.pathname.endsWith('/save.php')) {
        const response=await fetchImpl(input,init);
        if(response.ok){try{session.hasSavedGame=Boolean((await response.clone().json()).save?.player);}catch{}}
        return response;
      }
    }
    return fetchImpl(input,init);
  };
  if (preview) {
    // The runtime also writes browser fallback keys. Keep the entire preview's
    // storage private to its own window, in addition to intercepting all APIs.
    const values=new Map();
    // The HUD layout is this browser's display preference, not game state:
    // carry it into the playtest so it shows what the author has turned on.
    try { const hud=storage?.getItem('zeknova.hud.parts.v1'); if(hud!==null&&hud!==undefined) values.set('zeknova.hud.parts.v1',hud); } catch {}
    const memory={getItem:k=>values.get(String(k))??null,setItem:(k,v)=>values.set(String(k),String(v)),removeItem:k=>values.delete(String(k)),clear:()=>values.clear(),key:i=>[...values.keys()][i]??null,get length(){return values.size;}};
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:memory});
    if(world){
      const sessionValues=new Map();
      Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:k=>sessionValues.get(String(k))??null,setItem:(k,v)=>sessionValues.set(String(k),String(v)),removeItem:k=>sessionValues.delete(String(k)),clear:()=>sessionValues.clear(),key:i=>[...sessionValues.keys()][i]??null,get length(){return sessionValues.size;}}});
    }
    // Unload beacons bypass fetch entirely. The production save transport and
    // future game clients must not send these with the real browser session.
    const navigator=globalThis.navigator;
    if(typeof navigator?.sendBeacon==='function'){
      const nativeBeacon=navigator.sendBeacon.bind(navigator);
      Object.defineProperty(navigator,'sendBeacon',{configurable:true,writable:true,value:(input,data)=>{
        const url=new URL(String(input),location.href);
        if(url.origin===location.origin&&/\/api\//.test(url.pathname))return true;
        return nativeBeacon(input,data);
      }});
    }
  }
  globalThis.fetch=wrapped;
  return session;
}
