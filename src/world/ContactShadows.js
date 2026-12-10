import * as T from '../../assets/vendor/three.module.min.js';

// Ground contact remains readable when the adaptive tier drops shadow maps.
export function installContactShadows(game, group) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const penumbra = ctx.createRadialGradient(32,32,0,32,32,32);
  penumbra.addColorStop(0, 'rgba(23,15,11,.68)');
  penumbra.addColorStop(.34, 'rgba(30,20,16,.46)');
  penumbra.addColorStop(.72, 'rgba(34,28,24,.13)');
  penumbra.addColorStop(1, 'rgba(34,28,24,0)');
  ctx.fillStyle = penumbra;
  ctx.fillRect(0,0,64,64);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  const material = new T.MeshBasicMaterial({map:texture, transparent:true, depthWrite:false,
    polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1, toneMapped:false});
  const geometry = new T.PlaneGeometry(2,2).rotateX(-Math.PI/2);
  const shadows = new T.InstancedMesh(geometry,material,2);
  shadows.name = 'Officer and Guardian ground contact';
  shadows.frustumCulled = false;
  shadows.instanceMatrix.setUsage(T.DynamicDrawUsage);
  shadows.raycast = () => {};
  group.add(shadows);

  const transform = new T.Matrix4(), terrain = game.terrain;
  function place(actor, width, length) {
    if (!actor?.visible) return;
    const {x,y,z} = actor.position;
    const h = terrain.heightAt(x,z);
    if (h < terrain.water.position.y || y-h > 2.3) return;
    const dx = (terrain.heightAt(x+.25,z)-terrain.heightAt(x-.25,z))*2;
    const dz = (terrain.heightAt(x,z+.25)-terrain.heightAt(x,z-.25))*2;
    transform.set(width,0,0,x, dx*width,1,dz*length,h+.027, 0,0,length,z, 0,0,0,1);
    shadows.setMatrixAt(shadows.count++, transform);
  }
  const scene = game.scene, previous = scene.onBeforeRender;
  function update(...args) {
    previous?.apply(this,args);
    shadows.count = 0;
    place(game.player?.group,.76,.58);
    if (game.bossManager?.active) place(game.bossManager.boss,2.0,1.55);
    shadows.instanceMatrix.needsUpdate = true;
  }
  scene.onBeforeRender = update;
  return () => {
    if(scene.onBeforeRender === update) scene.onBeforeRender = previous;
    shadows.removeFromParent(); shadows.dispose(); geometry.dispose(); material.dispose(); texture.dispose();
  };
}
