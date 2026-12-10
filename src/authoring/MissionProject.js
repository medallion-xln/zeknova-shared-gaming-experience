import { gameEntity, validateGameProject } from './GameProject.js';

export const OBJECTIVE_LABELS={reach:'Reach a location',collect:'Collect resources',build:'Build a structure'};
export function missionEntity({id,name='New mission',order=1}){
  const entity=gameEntity({id,name,kind:'mission'});
  entity.components.zeknovaMission={description:'Complete the objectives in order.',order};return entity;
}
export function objectiveEntity({id,missionId,type='reach',order=1,position=[0,0,6],name=OBJECTIVE_LABELS[type]}){
  const entity=gameEntity({id,name,kind:'objective',position,color:type==='reach'?'#a7e486':type==='collect'?'#72d6e8':'#e5bf79'});
  entity.components.zeknovaObjective={missionId,type,order,description:'',radius:6,target:1,resource:'minerals',buildingType:'power',rewardResource:'credits',rewardAmount:5};
  return entity;
}
export function missionSequence(project){
  const entities=project.worlds.main.entities,enabled=e=>e.components.zeknova.enabled&&!e.components.editor?.hidden;
  const sort=(a,b)=>a.order-b.order||a.id.localeCompare(b.id);
  return entities.filter(e=>e.components.zeknova.kind==='mission'&&enabled(e)).map(entity=>({id:entity.id,name:entity.name,...entity.components.zeknovaMission,objectives:entities.filter(e=>e.components.zeknovaObjective?.missionId===entity.id&&enabled(e)).map(e=>({id:e.id,name:e.name,transform:structuredClone(e.components.transform),...e.components.zeknovaObjective})).sort(sort)})).sort(sort);
}
export function validatePlayableMissions(project){
  validateGameProject(project);
  for(const mission of missionSequence(project))if(!mission.objectives.length)throw Error(`Add an enabled objective to “${mission.name}” before playing, or disable that mission.`);
  return project;
}
export function inObjectiveArea(objective,position){
  const [x,,z]=objective.transform.position,[sx,,sz]=objective.transform.scale;
  return Math.hypot((position.x-x)/sx,(position.z-z)/sz)<=objective.radius;
}
/** Validate mission references and sequence before committing one SDK undo step. */
export function commitMissionEdits(scene,project,operations){
  if(operations.some(op=>scene.findEntity(op.id)?.components.editor?.locked))throw Error('Unlock the mission or objective before editing it.');
  const changeset=scene.changeset(operations),diff=scene.preview(changeset),next=structuredClone(project);
  const removed=new Set(diff.remove.map(e=>e.id)),changed=new Map(diff.change.map(e=>[e.after.id,e.after]));
  next.worlds.main={...scene.serialize(),entities:[...scene.entities().filter(e=>!removed.has(e.id)).map(e=>changed.get(e.id)??e),...diff.add]};
  validateGameProject(next);return scene.commit(changeset);
}

/** Deterministic, playtest-only mission state. No campaign or save authority. */
export class MissionRun {
  constructor({project,onReward=()=>{},onEvent=()=>{}}){
    validatePlayableMissions(project);this.missions=missionSequence(project);this.steps=this.missions.flatMap(mission=>mission.objectives.map(objective=>({mission,objective})));
    this.onReward=onReward;this.onEvent=onEvent;this.index=0;this.progress=0;this.started=false;this.completed=[];this.rewards={};this.buildingBaseline=new Set();
  }
  get active(){return this.started?this.steps[this.index]??null:null;}
  start(buildings=[]){if(this.started)return;this.started=true;this.buildingBaseline=new Set(buildings.map(b=>b.id));this.onEvent({type:'started'});}
  collect(resource,amount){const o=this.active?.objective;if(o?.type==='collect'&&o.resource===resource&&Number.isFinite(amount)&&amount>0)this.progress=Math.min(o.target,this.progress+amount);}
  tick({position,buildings=[]}){
    const step=this.active;if(!step)return;
    const o=step.objective;
    this.distance=Math.hypot(position.x-o.transform.position[0],position.z-o.transform.position[2]);
    if(o.type==='reach')this.progress=inObjectiveArea(o,position)?1:0;
    if(o.type==='build')this.progress=new Set(buildings.filter(b=>!this.buildingBaseline.has(b.id)&&b.type===o.buildingType&&Number(b.health??1000)>0&&inObjectiveArea(o,b)).map(b=>b.id)).size;
    const target=o.type==='reach'?1:o.target;
    if(this.progress<target)return;
    this.completed.push(o.id);
    // Advance before issuing rewards. Rewards never count as collection events.
    this.index++;this.progress=0;this.buildingBaseline=new Set(buildings.map(b=>b.id));
    if(o.rewardAmount){this.rewards[o.rewardResource]=(this.rewards[o.rewardResource]??0)+o.rewardAmount;this.onReward(o.rewardResource,o.rewardAmount);}
    this.onEvent({type:'objective-complete',objective:o,mission:step.mission});
    if(this.steps[this.index]?.mission.id!==step.mission.id)this.onEvent({type:'mission-complete',mission:step.mission});
    if(this.index===this.steps.length)this.onEvent({type:'complete'});
  }
  snapshot(){return{started:this.started,complete:this.started&&this.index===this.steps.length,index:this.index,total:this.steps.length,progress:this.progress,distance:this.distance===undefined?null:Math.round(this.distance),completed:[...this.completed],rewards:{...this.rewards},active:this.active};}
}
