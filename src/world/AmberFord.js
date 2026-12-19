import * as T from '../../assets/vendor/three.module.min.js';

// Decorative meshes do not own collision, harvest nodes, buildings or save ids.
export function buildFord(game){
  const root=new T.Group(),t=game.terrain,resources=new Set();
  root.name='Amber Ford';
  game.scene.add(root);
  const materials=new Map();
  function part(parent,geometry,color,x,y,z,lit=false){
    const key=color+':'+lit;
    if(!materials.has(key))materials.set(key,lit?new T.MeshBasicMaterial({color}):new T.MeshStandardMaterial({color,roughness:.74}));
    const mesh=new T.Mesh(geometry,materials.get(key));
    resources.add(geometry);mesh.position.set(x,y,z);parent.add(mesh);return mesh;
  }
  const box=(parent,x,y,z,w,h,d,c)=>part(parent,new T.BoxGeometry(w,h,d),c,x,y,z);
  const post=(parent,x,y,z,r,h,c)=>part(parent,new T.CylinderGeometry(r,r,h,10),c,x,y,z);
  const ring=(parent,r,c)=>part(parent,new T.TorusGeometry(r,.06,6,36),c,0,0,0,true);
  const group=(x,z)=>{
    const g=new T.Group();g.position.set(x,t.heightAt(x,z),z);root.add(g);return g;
  };
  const dark=0x183744,brass=0xefaa50,aqua=0x60efda;
  const pump=group(-49,-10);
  post(pump,0,.22,0,1.35,.54,dark);
  post(pump,0,1.26,0,.84,1.64,0x56838a);
  for(const y of [.53,1.84,2.09])post(pump,0,y,0,.93,.13,brass);
  const impeller=ring(pump,.52,brass);impeller.position.set(0,1.27,.89);
  for(let i=0;i<3;i++)box(impeller,0,0,0,1.04,.055,.06,brass).rotation.z=i*Math.PI/3;
  const light=part(pump,new T.SphereGeometry(.22,10,6),aqua,0,2.31,0,true);
  const cart=group(-47,-11);
  box(cart,0,.58,0,2.55,.24,1.42,dark);
  post(cart,0,1.2,0,.59,2.12,0x50a7ad).rotation.z=Math.PI/2;
  for(const x of [-.81,.81]){
    post(cart,x,1.2,0,.61,.14,brass).rotation.z=Math.PI/2;
    for(const z of [-.75,.75])post(cart,x,.42,z,.42,.19,dark).rotation.x=Math.PI/2;
  }
  const grove=group(-69,-18);
  for(let i=0;i<7;i++){
    const x=Math.cos(i*2.4)*(1.6+i*.45),z=Math.sin(i*2.4)*(1.6+i*.45);
    const y=t.heightAt(-69+x,-18+z)-grove.position.y;
    post(grove,x,y+.6,z,.13,1.5,0x775448);
    for(let j=0;j<2;j++)part(grove,new T.IcosahedronGeometry(1.18-j*.32,0),j?0x95e5ad:0x309678,x,y+1.6+j*.82,z);
  }
  const gate=group(-54,-17);
  for(const x of [-1.3,1.3]){
    box(gate,x,1.1,0,.42,2.6,.62,dark);
    box(gate,x,2.4,0,.54,.2,.75,brass);
  }
  box(gate,0,1.9,0,2.6,.19,.4,brass);
  const dial=ring(gate,.55,aqua);dial.position.y=1.3;
  const flow=group(-54,t.riverCenterAt(-54));
  flow.position.y=t.water.position.y+.055;
  const ripples=Array.from({length:7},(_,i)=>{
    const mesh=part(flow,new T.RingGeometry(.89,1,28),aqua,0,0,0,true);
    mesh.rotation.x=-Math.PI/2;mesh.position.z=(i%3-1)*.8;return mesh;
  });
  const beacon=group(0,0);
  const halo=ring(beacon,1.65,0xffcf78);
  halo.rotation.x=Math.PI/2;halo.position.y=.19;
  const gem=part(beacon,new T.OctahedronGeometry(.52),0xffcb71,0,3.3,0,true);
  const stones=[];
  for(let i=0;i<12;i++)stones.push(part(root,new T.OctahedronGeometry(.14),0xffdd85,0,0,0,true));
  let lastTime=0,cartRun=null;
  function show(f,guide,pos,now){
    const dt=Math.min(.15,(now-lastTime)/1000);lastTime=now;
    const a=f.active,work=f.works,open=f.sharedUntil>f.tick;
    root.visible=!game.bossManager?.active;
    grove.visible=work.grove;
    gate.visible=!!a||work.sluice;dial.visible=work.sluice;
    pump.visible=!!a||work.pump;light.visible=work.pump;
    if(work.pump)impeller.rotation.z+=dt*1.4;
    const escort=guide?.route==='desert' && guide.step>0;
    if(escort && cartRun!==a.id){
      cartRun=a.id;
      const [x,z]=f.routes.desert[guide.step-1];
      cart.position.set(x,t.heightAt(x,z),z);
    }
    cart.visible=!!a||work.pump;
    const destination=escort?pos:work.pump?{x:-35,z:-16}:{x:-47,z:-11};
    const dx=destination.x-cart.position.x,dz=destination.z-cart.position.z,d=Math.hypot(dx,dz);
    if((!escort||d>2.3) && !(a?.mine?.route==='desert' && a.mine.step<3 && !escort)){
      const fraction=escort?Math.min(1,dt*6/Math.max(d,.01)):1;
      cart.position.x+=dx*fraction;cart.position.z+=dz*fraction;
      cart.position.y=t.heightAt(cart.position.x,cart.position.z);
      if(d>.1)cart.rotation.y=Math.atan2(-dz,dx);
    }
    flow.visible=open||work.pump;
    for(const [i,r] of ripples.entries()){
      const phase=(now*.00023+i/7)%1;
      r.position.x=phase*7-3.5;r.scale.setScalar((open?.92:.56)*Math.sin(phase*Math.PI));
    }
    beacon.visible=!!guide;
    if(guide){
      beacon.position.set(guide.x,Math.max(t.heightAt(guide.x,guide.z),t.water.position.y),guide.z);
      gem.rotation.y+=dt;gem.position.y=3.3+Math.sin(now*.003)*.23;
    }
    for(const [i,stone] of stones.entries()){
      stone.visible=!!guide;
      if(!guide)continue;
      const k=(i+1)/13,x=pos.x+(guide.x-pos.x)*k,z=pos.z+(guide.z-pos.z)*k;
      stone.position.set(x,Math.max(t.heightAt(x,z),t.water.position.y)+.35,z);
    }
    for(const g of [gate,cart,pump,grove]){
      if(g.visible)g.visible=!game.buildings?.records?.some(b=>{
        const p=b.position??b;return Math.hypot(p.x-g.position.x,p.z-g.position.z)<3;
      });
    }
    return escort && Math.hypot(cart.position.x-guide.x,cart.position.z-guide.z)>7.4;
  }
  return {show,dispose(){root.removeFromParent();for(const r of [...resources,...materials.values()])r.dispose();}};
}
