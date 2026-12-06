import { Raycaster, Vector3 } from '../../assets/vendor/three.module.min.js';

/** Fade only tree meshes blocking the officer. Collision/harvest flags stay intact. */
export class CanopyOcclusionDirector {
  constructor({ game } = {}) { this.game = game; this.raycaster = new Raycaster(); this.faded = new Map(); }
  install() {
    if (this.timer) return this;
    this.timer = setInterval(() => this.update(), 125);
    return this;
  }
  restore(mesh) {
    const entry = this.faded.get(mesh);
    if (!entry) return;
    if (mesh.material === entry.replacement) mesh.material = entry.original;
    for (const material of entry.clones) material.dispose();
    this.faded.delete(mesh);
  }
  update() {
    const camera = this.game?.camera, player = this.game?.player?.group;
    if (!camera || !player || this.game.mode === 'command' || this.game.paused) {
      for (const mesh of [...this.faded.keys()]) this.restore(mesh);
      return;
    }
    const origin = camera.getWorldPosition(new Vector3());
    const target = player.getWorldPosition(new Vector3()).add(new Vector3(0, 1.3, 0));
    const direction = target.sub(origin), distance = direction.length();
    if (distance < 1) return;
    const trees = (this.game.terrain?.harvestableTrees ?? [])
      .filter(tree => tree.visible !== false && !tree.userData?.falling && tree.position.distanceToSquared(origin) < 324)
      .sort((a, b) => a.position.distanceToSquared(origin) - b.position.distanceToSquared(origin)).slice(0, 64);
    this.raycaster.set(origin, direction.normalize());
    this.raycaster.near = 0; this.raycaster.far = distance - .5;
    const blocking = new Set(this.raycaster.intersectObjects(trees, true).map(hit => hit.object).filter(mesh => mesh.isMesh && mesh.material));
    for (const mesh of [...this.faded.keys()]) if (!blocking.has(mesh)) this.restore(mesh);
    for (const mesh of blocking) {
      if (this.faded.has(mesh)) continue;
      const original = mesh.material;
      const clones = (Array.isArray(original) ? original : [original]).map(material => {
        const copy = material.clone(); copy.transparent = true; copy.opacity = Math.min(copy.opacity, .18); copy.depthWrite = false; return copy;
      });
      const replacement = Array.isArray(original) ? clones : clones[0];
      this.faded.set(mesh, { original, replacement, clones });
      mesh.material = replacement;
    }
  }
  dispose() { clearInterval(this.timer); this.timer = null; for (const mesh of [...this.faded.keys()]) this.restore(mesh); }
}
