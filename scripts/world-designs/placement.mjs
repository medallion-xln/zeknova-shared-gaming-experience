import {gameEntity} from '../../src/authoring/GameProject.js';
import {REGIONS,COURTS} from '../../src/world/PlanetLayout.js';
import {biomeAt} from '../../src/world/Biomes.js';
export function designProject(d,project){
 const {name,description,settlement,landmark,village,groves,...landscape}=d;
 const entities=structuredClone(project.worlds.main.entities.filter(e=>['settings','spawn'].includes(e.components.zeknova.kind)));
 const add=(id,type,title,x,z,size=1,yaw=0,kind='prop')=>entities.push(gameEntity({id,name:title,kind,type:kind==='prop'?'kit:'+type:type,position:[x,kind==='resource'?.65:0,z],scale:[size,size,size],rotation:[0,yaw,0]}));
 const [sx,sz]=d.plots[0];entities.find(e=>e.id==='spawn').components.transform.position=[sx,0,sz];
 entities.find(e=>e.id==='settings').components.zeknovaSettings.training=false;
 for(const [id,v] of [['settlement',settlement],['landmark',landmark]]){add(id,v[0],v[1],...v.slice(2));landscape[id]=id;}
 village.forEach(([type,x,z,s=1,angle=0],i)=>add('village-'+i,type,type.replace(/([a-z])([A-Z])/g,'$1 $2'),x,z,s,angle));
 for(const [i,[x,z]] of d.arenas.entries()){
   const mission=Object.keys(COURTS)[i],type=COURTS[mission][0];
   add('court-'+mission,type,mission+' · court gateway',x-5,z-12,.86);
 }
 for(const [i,[x,z]] of d.regions.entries()){
   const r=REGIONS[i];add('region-'+r.id,r.ruin,r.id+' · regional landmark',x+5,z-8,1.17);
   add('deposit-'+r.id,['biomass','minerals','iron','data','water'][i],r.id+' deposit',x+3,z+5,1,0,'resource');
 }
 // Each brush stroke is expanded into editable, individually saved instances.
 groves.forEach(([cx,cz,rx,rz,count,scale],i)=>{
   for(let j=0;j<count;j++){
     const a=j*2.399963+i*.7,rad=Math.sqrt((j+.4)/count),x=+(cx+rx*rad*Math.cos(a)).toFixed(2),z=+(cz+rz*rad*Math.sin(a)).toFixed(2);
     if(Math.abs(x)>88||Math.abs(z)>88||[...d.arenas,...d.plots].some(([a,b])=>Math.hypot(x-a,z-b)<10))continue;
     const r=REGIONS.find(r=>r.id===biomeAt(x).id);add('grove-'+i+'-'+j,j%3===0?r.plant:r.tree,r.id+' · '+(j%3===0?'understory':'canopy'),x,z,+(scale*(.68+.35*Math.abs(Math.cos(j)))).toFixed(2),+(a%6.28).toFixed(2));
   }
 });
 add('settlement-escrow','credits','Settlement construction reserve',sx+3,sz+2,1,0,'resource');
 entities.at(-1).components.zeknova.amount=40;
 entities.find(e=>e.id==='deposit-highlands').components.zeknova.amount=32;
 add('exchange','TrailMarker','Chartered stock exchange site',d.plots.at(-1)[0]+7,d.plots.at(-1)[1]+7,1);
 return {landscape,entities};
}
