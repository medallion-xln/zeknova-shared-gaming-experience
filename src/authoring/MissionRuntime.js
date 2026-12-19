import { Group, Mesh, RingGeometry, CylinderGeometry, SphereGeometry, MeshBasicMaterial } from '../../assets/vendor/three.module.min.js';
import { placementGuide } from '../game/PlacementGuide.js';
import { MissionRun, inObjectiveArea } from './MissionProject.js';
import { HUMAN_BUILDINGS } from '../game/Buildings.js';

const colors={reach:0xa7e486,collect:0x72d6e8,build:0xe5bf79};
export function createObjectiveMarker(entity){
  const group=new Group();group.name='Objective: '+entity.name;
  const material=new MeshBasicMaterial({color:colors[entity.components.zeknovaObjective.type],transparent:true,opacity:.85,depthTest:false});
  const ring=new Mesh(new RingGeometry(.96,1,64),material);ring.name='objectiveRadius';ring.rotation.x=-Math.PI/2;ring.position.y=.18;
  const pole=new Mesh(new CylinderGeometry(.06,.06,3,8),material);pole.position.y=1.5;
  const beacon=new Mesh(new SphereGeometry(.32,12,8),material);beacon.position.y=3.2;
  group.add(ring,pole,beacon);updateObjectiveMarker(group,entity);return group;
}
export function updateObjectiveMarker(group,entity){
  const objective=entity.components.zeknovaObjective;
  group.getObjectByName('objectiveRadius').scale.setScalar(objective.type==='collect'?1.5:objective.radius);
  group.traverse(object=>{if(object.material?.color)object.material.color.setHex(colors[objective.type]);});
}

/** Runs authored objectives only in an isolated Studio playtest. */
export class MissionRuntime {
  constructor({game,session,bindings}){this.game=game;this.session=session;this.bindings=bindings;this.lastRender='';}
  install(){
    if(this.session.mode!=='play'||!this.session.preview)return this;
    this.run=new MissionRun({project:this.session.project,onReward:(resource,amount)=>{
      const resources=this.game.simulation.resources;resources[resource]=Math.min(resource==='credits'?9999:999,Number(resources[resource]??0)+amount);this.game.updateHud?.(true);
    },onEvent:event=>{
      if(event.type==='objective-complete'){if(this.feedback)this.feedback.textContent='';this.game.ui?.showToast('Objective complete',event.objective.name,'success');}
      if(event.type==='mission-complete')this.game.ui?.showToast('Mission complete',event.mission.name,'success');
      this.render();
    }});
    if(!this.run.steps.length)return this;
    this.game.openingExperience?.teardown();
    clearTimeout(this.game.diplomacyTimer);clearTimeout(this.game.diplomacyIncidentTimer);
    this.storyGates=[];
    for(const name of ['showDiplomacy','showDiplomacyIncident'])if(typeof this.game.ui?.[name]==='function'){const original=this.game.ui[name],wrapper=()=>{};this.storyGates.push({name,original,wrapper});this.game.ui[name]=wrapper;}
    document.getElementById('diplomacy-modal')?.classList.add('hidden');
    document.documentElement.dataset.studioMissions='play';
    const panel=document.createElement('aside');panel.className='studio-mission-hud';panel.setAttribute('aria-label','Authored mission');
    const eyebrow=document.createElement('small');eyebrow.textContent='STUDIO MISSION PLAYTEST';
    this.heading=document.createElement('h2');this.description=document.createElement('p');
    this.progress=document.createElement('div');this.progress.className='studio-mission-progress';this.progress.setAttribute('role','status');this.progress.setAttribute('aria-live','polite');
    this.list=document.createElement('ol');this.list.setAttribute('aria-label','Mission sequence');
    this.reward=document.createElement('p');this.reward.className='studio-mission-reward';
    this.feedback=document.createElement('p');this.feedback.className='studio-mission-feedback';this.feedback.setAttribute('role','status');
    this.startButton=document.createElement('button');this.startButton.textContent='Start mission';
    this.startButton.onclick=()=>{
      if(this.run.started)return;
      // Native deployment/rank setup can finish after world loading. Starting a
      // custom mission deliberately uses the authored spawn on the current actor.
      const spawn=this.session.project.worlds.main.entities.find(e=>e.components.zeknova.kind==='spawn'),t=spawn.components.transform;
      this.game.player.clearControls?.();this.game.player.setMoveTarget?.(null);
      this.game.player.group.position.set(t.position[0],t.position[1]+(spawn.components.zeknova.grounded?this.game.terrain.heightAt(t.position[0],t.position[2]):0),t.position[2]);
      this.game.alignExploreCameraToPlayer?.();
      this.run.start(this.game.buildings.records);this.tick();
    };
    this.actionButton=document.createElement('button');this.actionButton.hidden=true;
    this.actionButton.onclick=()=>{
      const o=this.run.active?.objective;if(!o)return;if(this.game.paused){this.feedback.textContent='Resume the game before using mission actions.';return;}
      if(o.type==='reach'){if(this.game.mode==='command')this.game.toggleMode();const target=this.game.player.group.position.clone();target.set(o.transform.position[0],this.game.terrain.heightAt(o.transform.position[0],o.transform.position[2]),o.transform.position[2]);this.game.player.setMoveTarget(target);this.feedback.textContent='Walking toward the marker. Use WASD to steer around obstacles.';}
      if(o.type==='collect'){
        if(this.game.mode==='command')this.game.toggleMode();
        const position=this.game.player.group.position,range=this.game.user?.officerClass==='ensign'?9:7;
        const node=this.game.terrain.resourceNodes.filter(node=>node.visible&&node.userData.resource===o.resource).sort((a,b)=>a.position.distanceTo(position)-b.position.distanceTo(position))[0];
        if(node&&node.position.distanceTo(position)<=range){
          const before=Number(this.game.simulation.resources[o.resource]??0);this.game.collectResource(node);
          const gained=Number(this.game.simulation.resources[o.resource]??0)-before;this.feedback.textContent=gained>0?`Collected ${gained.toFixed(1).replace(/\.0$/,'')} ${o.resource}.`:'No resources gained. Check deposit availability or make room in storage.';
        }else this.feedback.textContent=`Move within ${range}m of a ${o.resource} deposit.${node?' Closest deposit: '+Math.ceil(node.position.distanceTo(position))+'m away.':' Add a deposit to your world in Studio.'}`;
      }
      if(o.type==='build'){if(this.game.mode!=='command')this.game.toggleMode();this.game.selectBuild(o.buildingType);this.feedback.textContent='Click buildable terrain inside the amber area. A green preview means the site is valid.';}
    };
    this.restartButton=document.createElement('button');this.restartButton.textContent='Restart playtest';this.restartButton.onclick=()=>location.reload();
    panel.append(eyebrow,this.heading,this.description,this.progress,this.list,this.reward,this.feedback,this.startButton,this.actionButton,this.restartButton);document.body.append(panel);this.panel=panel;
    const simulation=this.game.simulation,original=simulation.collect,runtime=this;this.originalCollect=original;
    this.collectWrapper=function(resource,...args){
      const before=Number(this.resources[resource]??0),result=original.call(this,resource,...args);
      if(!runtime.game.paused){runtime.run.collect(resource,Math.max(0,Number(this.resources[resource]??0)-before));runtime.tick();}
      return result;
    };
    simulation.collect=this.collectWrapper;
    this.timer=setInterval(()=>this.tick(),150);this.render();return this;
  }
  tick(){
    if(!this.run||!this.panel)return;
    if(!this.game.paused)this.run.tick({position:this.game.player.group.position,buildings:this.game.buildings.records});
    const objective = this.run.active?.objective;
    const manager = this.game.buildings;
    if (objective?.type === 'build' && this.game.mode === 'command' && manager.selectedType === objective.buildingType) {
      const site = placementGuide(this.game);
      const outside = manager.preview?.visible && !inObjectiveArea(objective,manager.preview.position);
      const text = outside ? 'Move inside the amber circle to count this building toward the mission.' : site.text;
      if (this.feedback.textContent !== text) this.feedback.textContent = text;
    }
    this.render();
  }
  render(){
    if(!this.panel)return;
    const state=this.run.snapshot(),signature=JSON.stringify([state,this.game.paused]);if(signature===this.lastRender)return;this.lastRender=signature;
    const step=state.active,first=this.run.missions[0];
    this.panel.dataset.state=state.complete?'complete':state.started?'active':'ready';
    this.panel.dataset.objectiveId=step?.objective.id??'';
    this.heading.textContent=state.complete?'All missions complete':step?.mission.name??first.name;
    this.description.textContent=step?.objective.description||step?.mission.description||first.description;
    const o=step?.objective,target=o?.type==='reach'?1:o?.target;
    const instruction=o?.type==='reach'?`Enter the green marker (${o.radius}m radius, ${state.distance??'—'}m away).`:o?.type==='collect'?`Collect ${o.resource} while this objective is active. Production and rewards do not count.`:o?`Place new ${HUMAN_BUILDINGS[o.buildingType]?.label??o.buildingType} structures inside the amber marker (${o.radius}m).`:'';
    this.progress.textContent=state.complete?`${state.total}/${state.total} objectives completed.`:step?`${state.index+1}/${state.total} · ${o.name} · ${Math.floor(state.progress)}/${target}. ${instruction}`:`${state.total} objectives. Start when you are ready.`;
    this.list.replaceChildren(...this.run.steps.map(({mission,objective},index)=>{
      const li=document.createElement('li');li.textContent=`${state.completed.includes(objective.id)?'✓':step?.objective.id===objective.id?'→':'○'} ${this.run.missions.length>1?mission.name+' · ':''}${objective.name}`;li.dataset.state=state.completed.includes(objective.id)?'complete':step?.objective.id===objective.id?'active':'waiting';return li;
    }));
    const earned=Object.entries(state.rewards).map(([key,amount])=>`+${amount} ${key}`).join(', ');
    this.reward.textContent=state.complete?`Rewards earned: ${earned||'none'}`:o?`Reward: +${o.rewardAmount} ${o.rewardResource}${earned?' · Earned: '+earned:''}`:'Progress and rewards stay in this playtest.';
    if(this.game.paused&&!state.complete)this.progress.textContent+=' Paused — resume the game to continue.';
    this.startButton.hidden=state.started;this.actionButton.hidden=!o;
    this.actionButton.textContent=o?.type==='reach'?'Walk to marker':o?.type==='collect'?`Collect nearby ${o.resource}`:`Build ${HUMAN_BUILDINGS[o?.buildingType]?.label??o?.buildingType??''}`;
    const enabledIds=new Set(this.run.steps.map(step=>step.objective.id));
    for(const binding of new Set(this.bindings.values()))if(binding.entity.components.zeknova.kind==='objective')binding.object.visible=state.started?binding.entity.id===o?.id:enabledIds.has(binding.entity.id);
  }
  dispose(){clearInterval(this.timer);if(this.game.simulation.collect===this.collectWrapper)this.game.simulation.collect=this.originalCollect;for(const {name,original,wrapper} of this.storyGates??[])if(this.game.ui[name]===wrapper)this.game.ui[name]=original;this.panel?.remove();if(typeof document!=='undefined')delete document.documentElement.dataset.studioMissions;}
}
