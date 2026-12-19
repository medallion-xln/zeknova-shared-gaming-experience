import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, DynamicDrawUsage } from '../../assets/vendor/three.module.min.js';

// One translucent draw for the near field, independent of the shadow-map tier.
// Each footprint follows the terrain and fades as its owner leaves the ground.
export function createContactShadows(game, group) {
  const capacity = 24, steps = 12, stride = steps * 2 + 1;
  const geometry = new BufferGeometry();
  const points = new Float32BufferAttribute(new Float32Array(capacity * stride * 3), 3);
  const color = new Float32BufferAttribute(new Float32Array(capacity * stride * 4), 4);
  geometry.setAttribute('position', points.setUsage(DynamicDrawUsage));
  geometry.setAttribute('color', color.setUsage(DynamicDrawUsage));
  const indices = [], ring = [];
  for (let i = 0; i < steps; i++) {
    const angle = i * Math.PI * 2 / steps;
    ring.push([Math.cos(angle), Math.sin(angle)]);
  }
  for (let n = 0; n < capacity; n++) {
    for (let i = 0; i < steps; i++) {
      const center = stride * n, a = center + 1 + i, b = center + 1 + (i + 1) % steps;
      indices.push(center, b, a, a, b, a + steps, b, b + steps, a + steps);
    }
  }
  geometry.setIndex(indices);
  geometry.setDrawRange(0, 0);
  const material = new MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'Surface contact shadows';
  mesh.frustumCulled = false;
  mesh.visible = false;
  group.add(mesh);
  let count;
  const terrain = game.terrain;
  function place(actor, radius) {
    if (!actor?.visible || count >= capacity) return;
    const {x,y,z} = actor.position, player = game.player.group.position;
    const distance = Math.hypot(x - player.x, z - player.z);
    if (distance >= 27) return;
    const ground = terrain.heightAt(x, z);
    if (ground < terrain.water.position.y || Math.abs(ground - y) > 3) return;
    const height = Math.max(0, y - ground);
    const alpha = .72 * (1 - height / 3) * Math.min(1, (27 - distance) / 7);
    const start = count++ * stride;
    points.setXYZ(start, x, ground + .029, z);
    color.setXYZW(start, .004, .009, .018, alpha);
    radius *= 1 + height * .15;
    for (let i = 0; i < steps; i++) {
      const [dx,dz] = ring[i], outer = start + 1 + i + steps, inner = outer - steps;
      const u = x + dx * radius, v = z + dz * radius * .83;
      const h = terrain.heightAt(u,v);
      points.setXYZ(outer, u, h + .036, v);
      points.setXYZ(inner, x + (u-x)*.46, ground + (h-ground)*.46 + .032, z + (v-z)*.46);
      color.setXYZW(inner, .004, .009, .018, alpha * .58);
      color.setXYZW(outer, .004, .009, .018, 0);
    }
  }
  return {
    update() {
      count = 0;
      place(game.player.group, .84);
      for (const actor of game.enemies ?? []) place(actor, actor.userData.isMissionBoss ? 2.45 : .93);
      for (const actor of game.residentNPCs ?? []) place(actor.group ?? actor, .66);
      mesh.visible = count > 0;
      geometry.setDrawRange(0, count * steps * 9);
      points.needsUpdate = color.needsUpdate = true;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
