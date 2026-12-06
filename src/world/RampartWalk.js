import * as T from '../../assets/vendor/three.module.min.js';

// A sloped walkway inside the east wall leaves the main courtyard open.
// Both the drawing and the walk-height query use the same sampled support surface.
export class RampartWalk {
  constructor(terrain,site,group){
    this.site=site;this.terrain=terrain;
    const s=site.s,cx=site.x+3.35*s;
    this.bounds={cx,half:1.13*s,front:site.z+1.05*s,back:site.z-2.40*s};
    const pos=[],idx=[],colors=[],c=new T.Color();
    for(let row=0;row<=16;row++)for(let side=0;side<3;side++){
      const x=cx+(side-1)*this.bounds.half,z=this.bounds.front+(this.bounds.back-this.bounds.front)*row/16;
      pos.push(x,this.deckY(x,z),z);c.set(row%4===0?'#a6997e':'#68766b');colors.push(c.r,c.g,c.b);
      const i=row*3+side;if(row&&side)idx.push(i,i-3,i-4,i,i-4,i-1);
    }
    const geo=new T.BufferGeometry();geo.setIndex(idx);geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
    this.deck=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.79}));this.deck.name='Rampart ascent and watch platform';group.add(this.deck);
    const original=terrain.walkHeightAt;this.original=original;
    this.query=(x,z,overWater=false)=>{
      const ground=original.call(terrain,x,z,overWater),{half,front,back}=this.bounds;
      if(site.suppressed||Math.abs(x-cx)>half||z<back||z>front)return ground;
      return Math.max(ground,this.deckY(x,z));
    };terrain.walkHeightAt=this.query;
  }
  deckY(x,z){const {front,back}=this.bounds,t=T.MathUtils.clamp((front-z)/(front-back),0,1);return this.terrain.heightAt(x,z)+.035+Math.min(t/.70,1)*1.52*this.site.s;}
  dispose(){if(this.terrain.walkHeightAt===this.query)this.terrain.walkHeightAt=this.original;this.deck.removeFromParent();this.deck.geometry.dispose();this.deck.material.dispose();}
}
