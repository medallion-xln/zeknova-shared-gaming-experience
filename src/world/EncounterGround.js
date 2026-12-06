import * as T from '../../assets/vendor/three.module.min.js';

// Tessellated contact surfaces sample the same terrain interpolation as the officer.
function pavement(terrain,center,wedges,mat,lift,name) {
  const vertices=[],idx=[];
  const emit=(r,a)=>{const x=center.x+r*Math.cos(a),z=center.z+r*Math.sin(a);vertices.push(x,terrain.heightAt(x,z)+lift,z);};
  for(const [inner,outer,start,span] of wedges){
    const steps=Math.max(2,Math.ceil(span*outer/1.15)),rings=Math.max(1,Math.ceil((outer-inner)/1.2));
    const offset=vertices.length/3;
    for(let row=0;row<=rings;row++)for(let j=0;j<=steps;j++){
      emit(inner+(outer-inner)*row/rings,start+span*j/steps);
      if(row&&j){const k=offset+row*(steps+1)+j;idx.push(k,k-steps-1,k-steps-2,k,k-steps-2,k-1);}
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setIndex(idx);g.computeVertexNormals();
  const o=new T.Mesh(g,mat);o.name=name;return o;
}

export class EncounterGround{
  constructor(game,group,env){this.game=game;this.env=env;this.root=new T.Group();this.root.name='Encounter floor';group.add(this.root);}
  clear(){
    for(const o of [...this.root.children]){o.removeFromParent();o.geometry.dispose();o.material.dispose();}
  }
  update(manager,p){
    const id=manager?.active?manager.encounterId:null;
    if(id!==this.id){
      this.clear();this.id=id;
      if(id)this.build(manager);
    }
    if(!id)return;
    if(this.simulation){
      const near=1-T.MathUtils.smoothstep(Math.hypot(p.x-this.center.x,p.z-this.center.z),13,43);
      for(const o of this.root.children)o.material.opacity=o.userData.alpha*(.08+.92*near);
    }
  }
  build(manager){
    const config=manager.config,terrain=this.game.terrain;this.center=manager.center.clone();
    this.simulation=config.missionId==='advanced-research';
    const rings=[],seams=[],c=this.center;
    if(this.simulation){
      // Five broken orbital courses echo the five biomes. Staggered missing plates
      // expose the original Highlands as the player approaches the reactor aperture.
      for(let i=0;i<5;i++){
        const r=1.0+i*3.25,n=5+i*2;
        for(let j=0;j<n;j++){
          if((j+2*i)%6===0&&i>1)continue;
          const a=2*Math.PI*j/n+i*.64,span=2*Math.PI/n-.060;
          rings.push([r,r+2.95,a,span]);seams.push([r+.05,r+.12,a+.055,span*.65]);
        }
      }
    }else{
      const n=5+Object.keys(manager.attackOrders??{}).length;
      for(let j=0;j<n;j++){const a=j*2*Math.PI/n;seams.push([14.5,14.68,a+.08,.35],[15.2,15.33,a+.19,.16]);}
    }
    const common={transparent:true,depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2};
    if(rings.length){
      const mat=new T.MeshStandardMaterial({...common,color:'#19262b',metalness:.59,roughness:.23,envMap:this.env,envMapIntensity:.54,opacity:.86});
      const floor=pavement(terrain,c,rings,mat,.043,'Reconstructing obsidian plates');floor.userData.alpha=.86;floor.renderOrder=-1;this.root.add(floor);
    }
    const marker=new T.MeshBasicMaterial({...common,color:config.color,opacity:this.simulation?.51:.25});
    const rim=pavement(terrain,c,seams,marker,.068,this.simulation?'Turquoise registration seams':'Worn outer course');rim.userData.alpha=marker.opacity;this.root.add(rim);
  }
  dispose(){this.clear();this.root.removeFromParent();}
}
