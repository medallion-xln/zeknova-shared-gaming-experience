/**
 * ZGE-30 companion drone and energy cannon.
 *
 * Replaces the runtime bundle's companion presentation (Player#animateMachine:
 * a 1.8-4.75 m model parked behind-right of the officer, between the officer
 * and the over-the-shoulder camera, spinning or wobbling every frame) with:
 *  - a measured, rank-specific size (0.62-0.95 m),
 *  - a camera-frame follow slot to the left of and slightly behind the officer,
 *    smoothed in world space, clamped against terrain, walls, ceilings, trunks
 *    and rocks, and faded when the camera gets close,
 *  - one bounded yaw/pitch controller (no idle spin, no wobble, no roll shake),
 * and replaces the ensign/lieutenant super with a straight companion cannon:
 * stabilize, align, charge, fire one locked straight beam from the real muzzle,
 * shut down, return. Damage goes through the game's own damageWeaponTarget once
 * per hostile, stopping at the first cover. The captain keeps Missile Storm.
 *
 * Campaign combat is client-authoritative; this module does not claim server
 * authority. Expedition (authority=1) sessions never install it.
 *
 * The bundle (assets/index-02987539.js) is not edited. Disable with ?companion=native.
 */
import {
  AdditiveBlending, Box3, CanvasTexture, CircleGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4,
  Euler, Mesh, MeshBasicMaterial, Object3D, Quaternion, RingGeometry, SphereGeometry, BoxGeometry, Vector3,
} from '../../../assets/vendor/three.module.min.js';
import { coverCylinder, isHostileTarget } from '../AimAssist.js';
import { createCompanionDisplay } from './CompanionReactions.js';
import { mechAssistProfile } from '../MechAssist.js';
import {
  CANNON_TIMELINE, angleDelta, approach, beamDamage, cannonPhase, cannonRange, companionProfile, followSlot,
  juggernautArmorDamage, rayEntersBody, resolveBeam, SUPER_PROFILES, turnToward,
} from './CompanionMath.js';

const CORE = 0xfffaf0, SHEATH = 0x38e8ff, HAZE = 0x2f7dff;
const UP = new Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function radialTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(160,240,255,.55)'); g.addColorStop(1, 'rgba(40,120,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new CanvasTexture(c); t.needsUpdate = true; return t;
}

export function installCompanionDrone(game) {
  if (!game?.player?.machine || game.companionDrone) return game?.companionDrone ?? null;
  const proto = Object.getPrototypeOf(game.player);
  const nativeAnimate = proto.animateMachine;
  const nativeSpecial = game.specialAttack, hadSpecial = Object.prototype.hasOwnProperty.call(game, 'specialAttack');
  const nativeAssist = game.updateMechAssist, hadAssist = Object.prototype.hasOwnProperty.call(game, 'updateMechAssist');
  const nativeHud = game.updateHud, hadHud = Object.prototype.hasOwnProperty.call(game, 'updateHud');
  const nativeCamera = game.updateExploreCamera, hadCamera = Object.prototype.hasOwnProperty.call(game, 'updateExploreCamera');
  const nativeDispose = game.dispose;
  let disposed = false;

  // ---------- shared, allocated once ----------
  const display = createCompanionDisplay(game);
  const tex = radialTexture();
  const geo = {
    beam: new CylinderGeometry(1, 1, 1, 14, 1, true),
    orb: new SphereGeometry(1, 18, 12),
    ring: new RingGeometry(.82, 1, 48),
    disc: new CircleGeometry(1, 32),
    bit: new BoxGeometry(1, 1, 1),
  };
  const add = (color, opacity, extra = {}) => new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: AdditiveBlending, toneMapped: false, ...extra });
  const mat = {
    core: add(CORE, 1), sheath: add(SHEATH, .62), haze: add(HAZE, .24),
    flash: add(0xe8fdff, 1), charge: add(SHEATH, .85), arc: add(0xbff6ff, .8),
    shock: add(SHEATH, .9, { side: DoubleSide }), glow: add(0x8fdcff, .7, { map: tex, side: DoubleSide }), ground: add(0x7fd8ff, .6, { map: tex, side: DoubleSide }),
    spark: add(0xfff2c0, 1), lens: add(SHEATH, .95),
    debris: new MeshBasicMaterial({ color: 0x2b2f33, transparent: true, opacity: 1 }),
  };
  const vfx = new Group(); vfx.name = 'ZGE30CompanionCannonVFX'; vfx.visible = false;
  const beamCore = new Mesh(geo.beam, mat.core), beamSheath = new Mesh(geo.beam, mat.sheath), beamHaze = new Mesh(geo.beam, mat.haze);
  const beam = new Group(); beam.add(beamHaze, beamSheath, beamCore);
  const flash = new Mesh(geo.orb, mat.flash), charge = new Mesh(geo.orb, mat.charge);
  const arcs = [0, 1, 2].map(() => new Mesh(geo.beam, mat.arc));
  const shock = new Mesh(geo.ring, mat.shock), groundGlow = new Mesh(geo.disc, mat.ground), muzzleGlow = new Mesh(geo.disc, mat.glow);
  const SPARKS = 22, DEBRIS = 8;
  const sparks = new InstancedMesh(geo.bit, mat.spark, SPARKS), debris = new InstancedMesh(geo.bit, mat.debris, DEBRIS);
  sparks.frustumCulled = debris.frustumCulled = false;
  for (const o of [beamCore, beamSheath, beamHaze, flash, charge, ...arcs, shock, groundGlow, muzzleGlow, sparks, debris]) { o.renderOrder = 30; o.castShadow = o.receiveShadow = false; }
  groundGlow.rotation.x = -Math.PI / 2;
  vfx.add(beam, flash, charge, ...arcs, shock, groundGlow, muzzleGlow, sparks, debris);
  const particles = { spark: Array.from({ length: SPARKS }, () => ({ p: new Vector3(), v: new Vector3(), life: 0 })), debris: Array.from({ length: DEBRIS }, () => ({ p: new Vector3(), v: new Vector3(), r: new Vector3(), life: 0 })) };
  const tmpEuler = new Euler(), tmpM = new Matrix4(), tmpQ = new Quaternion(), tmpS = new Vector3(), tmpV = new Vector3(), tmpW = new Vector3(), tmpBox = new Box3();

  // ---------- companion state ----------
  const S = {
    world: new Vector3(), has: false, yaw: 0, pitch: 0, rate: 0, scale: 1, contentKey: '', measure: null,
    muzzle: new Object3D(), lens: null, fadeMats: null, alpha: 1, lift: 0, mountBlend: 0, lastPlayerPos: new Vector3(),
    aimTarget: null, aimUntil: 0, mode: 'follow', stats: { maxRate: 0, frames: 0, snaps: 0 },
  };
  S.muzzle.name = 'ZGE30 cannon muzzle';
  const cannon = { active: false, t: 0, rank: null, dir: new Vector3(), origin: new Vector3(), endpoint: new Vector3(), length: 0, impact: null, locked: false, target: null, hits: [], applied: false, startedAt: 0, watchdog: 0, log: [], fires: 0, aborted: 0 };
  const bodyCache = new WeakMap();
  const counters = { vfxShows: 0, vfxHides: 0, audioStarts: 0, audioStops: 0 };

  const rankOf = () => game.player?.officerClass ?? game.user?.officerClass ?? 'ensign';
  const profileOf = () => companionProfile(rankOf());

  function visibleMeshes(root, fn) {
    root.traverse(o => { if (o === S.muzzle || o === S.lens) return; if (o.isMesh && o.visible && isShown(o, root)) fn(o); });
  }
  function isShown(o, root) { for (let p = o; p && p !== root; p = p.parent) if (!p.visible) return false; return true; }

  /** Machine-local bounds at scale 1, rotation 0. Re-measured when the visible content changes. */
  function measure(machine) {
    const keyParts = []; visibleMeshes(machine, o => keyParts.push(o.uuid));
    const key = keyParts.join(',');
    // Re-measure twice after new content appears: the first frame is the bind pose,
    // and the walk clips pose the mechs ~0.5x smaller than their bind pose.
    if (key !== S.contentKey) S.contentFrames = 0; else S.contentFrames = (S.contentFrames ?? 0) + 1;
    // Calibration can finish a few frames after the mesh appears; measure again once.
    if (key === S.contentKey && S.measure && S.contentFrames !== 30) return S.measure;
    restoreFade(machine);
    const save = { p: machine.position.clone(), r: machine.rotation.clone(), s: machine.scale.clone() };
    machine.position.set(0, 0, 0); machine.rotation.set(0, 0, 0); machine.scale.setScalar(1);
    machine.updateWorldMatrix(true, true);
    const inv = new Matrix4().copy(machine.matrixWorld).invert(), box = new Box3();
    // Calibrated HQ roots (prepareModel/calibrateAttachedModel) stand targetHeight tall
    // with their feet at the root origin. CPU skinned bounds for these rigs are off by a
    // unit factor (the model runtime documents it), so skinned content is measured from
    // the calibration contract and only borrows the GLB's proportions.
    for (const child of machine.children) {
      if (!child.visible || child === S.muzzle || child === S.lens) continue;
      const loose = new Box3();
      let skinned = false;
      child.traverse(o => {
        if (!o.isMesh || !isShown(o, machine)) return;
        skinned ||= !!o.isSkinnedMesh;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        loose.union(tmpBox.copy(o.geometry.boundingBox).applyMatrix4(tmpM.multiplyMatrices(inv, o.matrixWorld)));
      });
      if (loose.isEmpty()) continue;
      const H = Number(child.userData?.targetHeight);
      if (skinned && H > 0) {
        const ls = loose.getSize(new Vector3()), k = H / Math.max(1e-6, ls.y), rp = child.position;
        box.union(tmpBox.set(new Vector3(rp.x - ls.x * k / 2, rp.y, rp.z - ls.z * k / 2), new Vector3(rp.x + ls.x * k / 2, rp.y + H, rp.z + ls.z * k / 2)));
      } else box.union(loose);
    }
    machine.position.copy(save.p); machine.rotation.copy(save.r); machine.scale.copy(save.s);
    if (box.isEmpty()) return null;
    const size = box.getSize(new Vector3()), center = box.getCenter(new Vector3());
    const profile = profileOf();
    const m = { key, size, center, min: box.min.clone(), max: box.max.clone(), scale: profile.height / Math.max(.05, size.y) };
    // The scout's cyan eye is its emitter (front, upper body); walkers fire from the chest port.
    const muzzleY = box.min.y + size.y * (profile.kind === 'drone' ? .74 : .66);
    S.muzzle.position.set(center.x, muzzleY, box.max.z - size.z * (profile.kind === 'drone' ? .04 : .02));
    if (S.muzzle.parent !== machine) machine.add(S.muzzle);
    if (profile.kind === 'walker') {
      S.lens ??= new Mesh(geo.disc, mat.lens);
      S.lens.name = 'ZGE30 chest emitter'; S.lens.renderOrder = 31;
      S.lens.position.copy(S.muzzle.position).add(tmpV.set(0, 0, .01 / m.scale));
      S.lens.scale.setScalar(.06 / m.scale);
      if (S.lens.parent !== machine) machine.add(S.lens);
      S.lens.visible = true;
    } else if (S.lens) S.lens.removeFromParent();
    S.contentKey = key; S.measure = m;
    return m;
  }

  // Private material copies only while the camera is close enough to fade.
  function applyFade(machine, alpha) {
    if (alpha >= .999) { restoreFade(machine); return; }
    if (!S.fadeMats) {
      S.fadeMats = new Map();
      visibleMeshes(machine, o => {
        const list = Array.isArray(o.material) ? o.material : [o.material];
        const copies = list.map(m => { const c = m.clone(); c.transparent = true; return c; });
        S.fadeMats.set(o, { original: o.material, copies });
        o.material = Array.isArray(o.material) ? copies : copies[0];
      });
    }
    for (const { copies } of S.fadeMats.values()) for (const c of copies) c.opacity = alpha;
  }
  function restoreFade() {
    if (!S.fadeMats) return;
    for (const [o, { original, copies }] of S.fadeMats) { o.material = original; for (const c of copies) c.dispose(); }
    S.fadeMats = null;
  }

  // ---------- bodies, cover ----------
  function bodyOf(enemy) {
    const u = enemy.userData;
    let ext = bodyCache.get(enemy);
    if (!ext) {
      let bottom = 0, top = Number(u.height) || (u.isMissionBoss ? 6 : 2);
      const box = tmpBox.setFromObject(enemy);
      if (!box.isEmpty() && box.max.y - box.min.y > .4) { bottom = box.min.y - enemy.position.y; top = box.max.y - enemy.position.y; }
      ext = { bottom: clamp(bottom, -1, 6), top: clamp(top, .8, 16) };
      bodyCache.set(enemy, ext);
    }
    return {
      x: enemy.position.x, z: enemy.position.z, bottom: enemy.position.y + ext.bottom, top: enemy.position.y + ext.top,
      radius: u.isMissionBoss ? clamp(Number(u.collisionRadius ?? 3.4) * .8, 1.6, 6) : clamp(Number(u.collisionRadius ?? .7), .55, 1.6),
    };
  }
  function hostiles() {
    const list = [];
    for (const e of game.enemies ?? []) if (isHostileTarget(e)) list.push(e);
    const boss = game.bossManager?.active && Number(game.bossManager.boss?.userData?.health) > 0 ? game.bossManager.boss : null;
    if (boss && boss.visible !== false && !list.includes(boss)) list.push(boss);
    return list;
  }
  /** First cover along a ray: terrain, trunks/rocks, world-kit solids, walls. */
  function traceCover(origin, dir, range) {
    const terrain = game.terrain;
    let best = range, kind = null;
    if (terrain?.heightAt) {
      const step = .5;
      let prev = 0;
      for (let t = step; t <= range + 1e-6; t += step) {
        const x = origin.x + dir.x * t, y = origin.y + dir.y * t, z = origin.z + dir.z * t;
        if (y < terrain.heightAt(x, z) - .02) {
          let lo = prev, hi = t;
          for (let i = 0; i < 8; i++) { const mid = (lo + hi) / 2; if (origin.y + dir.y * mid < terrain.heightAt(origin.x + dir.x * mid, origin.z + dir.z * mid) - .02) hi = mid; else lo = mid; }
          if (hi < best) { best = hi; kind = 'terrain'; }
          break;
        }
        prev = t;
      }
    }
    const mx = origin.x + dir.x * range / 2, mz = origin.z + dir.z * range / 2;
    for (const object of terrain?.nearby?.(mx, mz, range / 2 + 4) ?? []) {
      const c = coverCylinder(object); if (!c) continue;
      const t = rayEntersBody(origin, dir, best, c, 0);
      if (t !== null && t < best) { best = t; kind = object.userData?.harvestableTree ? 'wood' : 'stone'; }
    }
    for (const o of terrain?.worldEnvironmentObstacles ?? []) {
      const t = rayEntersBody(origin, dir, best, { x: o.x, z: o.z, radius: Number(o.radius ?? .7), bottom: -1e9, top: terrain.heightAt(o.x, o.z) + 4 }, 0);
      if (t !== null && t < best) { best = t; kind = 'stone'; }
    }
    const clip = game.interiorCollision?.clipCamera?.(origin, tmpW.copy(origin).addScaledVector(dir, best));
    if (clip !== undefined && clip < 1) { best *= Math.max(0, clip); kind = 'structure'; }
    return { distance: best, kind };
  }
  function lineOfFire(from, enemy) {
    const b = bodyOf(enemy), ty = b.bottom + (b.top - b.bottom) * .55;
    tmpV.set(b.x - from.x, ty - from.y, b.z - from.z);
    const d = tmpV.length(); if (d < 1e-3) return true;
    const dir = tmpV.clone().divideScalar(d);
    return traceCover(from, dir, Math.max(0, d - b.radius)).kind === null;
  }

  // ---------- follow + rotation ----------
  const camDir = new Vector3(), slotV = new Vector3(), head = new Vector3(), velFlat = new Vector3();
  function frameYaw(player) {
    if (game.mode === 'explore' && game.camera) {
      game.camera.getWorldDirection(camDir);
      if (camDir.x * camDir.x + camDir.z * camDir.z > 1e-6) return Math.atan2(camDir.x, camDir.z);
    }
    return player.group.rotation.y;
  }
  function blockedAt(x, z, r) { return !!game.terrain?.isObstacleAt?.(x, z, r); }

  /**
   * Follow model: the companion is RIGID in the camera's horizontal frame around a
   * tightly filtered officer anchor, and only its frame offset is smoothed. Camera
   * turns and strafes therefore carry it with the frame (it never swings toward the
   * lens), while slot changes (tight camera, walls, trunks) still ease in.
   */
  const chestV = new Vector3(), fitA = new Vector3(), fitB = new Vector3(), candV = new Vector3();
  function clip(a, b) { return game.interiorCollision?.clipCamera?.(a, b) ?? 1; }
  /** True when a body of half-width `half` / half-height `halfH` centred at `c` fits and is reachable from the chest. */
  function fits(c, half, halfH, chest, kind) {
    const pad = Math.max(0, half - .2), padH = Math.max(0, halfH - .2);
    if (game.interiorCollision?.clipCamera) {
      const dir = fitA.copy(c).sub(chest), len = dir.length();
      if (len > 1e-3) { dir.divideScalar(len); if (clip(chest, fitB.copy(chest).addScaledVector(dir, len + pad)) < 1) return false; }
      if (clip(fitA.set(c.x, c.y - padH, c.z), fitB.set(c.x, c.y + padH, c.z)) < 1) return false;
      if (clip(fitA.set(c.x - pad, c.y, c.z), fitB.set(c.x + pad, c.y, c.z)) < 1) return false;
      if (clip(fitA.set(c.x, c.y, c.z - pad), fitB.set(c.x, c.y, c.z + pad)) < 1) return false;
    }
    if (kind === 'walker' || c.y - halfH < (game.terrain?.heightAt?.(c.x, c.z) ?? -1e9) + 3.6) {
      if (blockedAt(c.x, c.z, Math.max(.25, half))) return false;
    }
    return true;
  }

  function solveSlot(player, profile, m, dt) {
    const p = player.group.position, yawF = frameYaw(player);
    const fx = Math.sin(yawF), fz = Math.cos(yawF), lx = Math.cos(yawF), lz = -Math.sin(yawF);
    // SCOUT lifts above the shoulder to glide and tucks in for a burst.
    // Pass these positions through the usual clearance and camera checks.
    const assist=cannon.active?null:game.traversal?.support;
    const lifting=assist==='hover'||assist==='glide'||assist==='double'||assist==='boost'||assist==='spring';
    const tucked=game.traversal?.burst&&!cannon.active;
    // Anchor: tightly filtered officer position with velocity lead (no steady-state lag).
    const vx = player.velocity?.x ?? 0, vz = player.velocity?.z ?? 0;
    S.anchor ??= p.clone();
    S.anchor.set(approach(S.anchor.x, p.x + vx / 20, dt, 20), p.y, approach(S.anchor.z, p.z + vz / 20, dt, 20));
    const camDist = game.camera ? game.camera.position.distanceTo(head.set(p.x, p.y + 1.44, p.z)) : 4.3;
    // Tuck progressively as the boom shortens below its 4.3 m default (aim zoom, terrain, walls),
    // so on-screen size stays roughly constant instead of growing as the lens closes in.
    const tight = clamp((4.25 - camDist) / 1.75, 0, 1);
    const half = Math.max(m.size.x, m.size.z) * m.scale * .5, halfH = m.size.y * m.scale * .5;
    const drone = profile.kind === 'drone';
    const hover = profile.hover + tight * .18;
    // The shoulder camera can swap to the officer's LEFT shoulder in tight spots; the
    // companion then mirrors to the right so it never sits beside the lens.
    let mirror = S.mirror ?? 1;
    if (game.camera) {
      const lat = (game.camera.position.x - p.x) * lx + (game.camera.position.z - p.z) * lz;
      if (lat > .2) mirror = -1; else if (lat < -.1) mirror = 1;
    }
    S.mirror = mirror;
    const list = drone ? [
      [profile.side + (.55 - profile.side) * tight, profile.back + (-.65 - profile.back) * tight, hover + .1 * tight],
      [.5, .15, hover],
      [0, .55 + half, 1.95 + halfH],
      [.45, -.45, 1.55],
      [-profile.side * .8, .6, hover],
    ] : [
      [profile.side + (.6 - profile.side) * tight, profile.back + (-.6 - profile.back) * tight, 0],
      [.55, .25, 0],
      [0, .6 + half, 0],
      [-.6, .45, 0],
      [.5, -.55, 0],
    ];
    if(tucked)list.unshift([.52,.65,drone?1.32:0]);
    else if(lifting)list.unshift([.65,.12,drone?2.38:0]);
    const chest = chestV.set(p.x, p.y + 1.2, p.z);
    let chosen = null, chosenIndex = -1;
    for (let i = 0; i < list.length; i++) {
      const [side0, back, up] = list[i], side = side0 * mirror;
      candV.set(p.x + lx * side - fx * back, 0, p.z + lz * side - fz * back);
      if (drone) candV.y = Math.max(p.y + up, (game.terrain?.heightAt?.(candV.x, candV.z) ?? -1e9) + .6) ;
      else {
        const ground = game.terrain?.heightAt?.(candV.x, candV.z);
        if (!Number.isFinite(ground) || Math.abs(ground - p.y) > .9 || game.terrain?.isWaterAt?.(candV.x, candV.z, .3)) continue;
        candV.y = ground;
      }
      const center = drone ? candV : fitA.set(candV.x, candV.y + halfH, candV.z);
      const cy = center.y;
      if (fits(drone ? candV : tmpW.set(candV.x, cy, candV.z), half, halfH, chest, profile.kind)) { chosen = [side, back, up]; chosenIndex = i; break; }
    }
    S.stowed = !chosen;
    if (!chosen) chosen = drone ? [0, .25, 1.35] : [0, .35, 0];
    S.slotIndex = chosenIndex;
    // Smooth only the frame offset.
    S.off ??= { side: chosen[0], back: chosen[1], up: chosen[2] };
    const k = assist ? 16 : 9;
    S.off.side = approach(S.off.side, chosen[0], dt, k); S.off.back = approach(S.off.back, chosen[1], dt, k); S.off.up = approach(S.off.up, chosen[2], dt, k);
    S.offsetError = Math.hypot(S.off.side - chosen[0], S.off.back - chosen[1], S.off.up - chosen[2]);
    const ax = S.anchor.x, az = S.anchor.z;
    slotV.set(ax + lx * chosen[0] - fx * chosen[1], 0, az + lz * chosen[0] - fz * chosen[1]);
    const wx = ax + lx * S.off.side - fx * S.off.back, wz = az + lz * S.off.side - fz * S.off.back;
    let wy;
    if (drone) {
      wy = p.y + S.off.up + Math.sin(performance.now() * .0021) * .05;
      if (player.mineAnimationUntil > performance.now()) wy += Math.sin(performance.now() * .03) * .03;
      wy = Math.max(wy, (game.terrain?.heightAt?.(wx, wz) ?? -1e9) + .6);
      slotV.y = p.y + chosen[2];
    } else {
      let ground = game.terrain?.heightAt?.(wx, wz);
      if (!Number.isFinite(ground) || Math.abs(ground - p.y) > .9 || game.terrain?.isWaterAt?.(wx, wz, .3)) ground = p.y;
      wy = ground; slotV.y = ground;
    }
    // Keep the drone off the camera->locked-target line.
    const target = S.aimTarget && isHostileTarget(S.aimTarget) ? S.aimTarget : null;
    let wantLift = 0;
    if (target && game.camera && drone && !S.stowed) {
      const b = bodyOf(target), cam = game.camera.position;
      const to = tmpW.set(b.x, (b.bottom + b.top) / 2, b.z).sub(cam), len = to.length();
      if (len > 1e-3) {
        to.divideScalar(len);
        const rel = tmpV.set(wx, wy, wz).sub(cam), along = rel.dot(to);
        if (along > 0 && along < len && rel.addScaledVector(to, -along).length() < halfH * 1.8 + .25) wantLift = .7;
      }
    }
    S.lift = approach(S.lift, wantLift, dt, 6);
    S.y = S.y === undefined || !S.has ? wy : approach(S.y, wy + S.lift, dt, drone ? 9 : 14);
    return { slot: slotV, world: tmpW.set(wx, S.y, wz), camDist, tight };
  }

  function chooseHeading(player, profile, dt) {
    const now = performance.now(), p = player.group.position;
    if (cannon.active) { S.mode = 'super'; return null; }
    // Combat: the same priority the mech assist uses (boss in range, else nearest hostile in range).
    const assist = mechAssistProfile(rankOf());
    let target = null, best = Infinity;
    const boss = game.bossManager?.active && Number(game.bossManager.boss?.userData?.health) > 0 ? game.bossManager.boss : null;
    // Hysteresis: acquire inside the assist range, release only 3 m beyond it, so a
    // hostile pacing the range edge cannot make the companion swing back and forth.
    const keep = S.aimTarget && (S.aimTarget === boss || isHostileTarget(S.aimTarget))
      && S.aimTarget.position.distanceTo(p) <= (S.aimTarget === boss ? assist.bossRange : assist.range) + 3 ? S.aimTarget : null;
    if (boss && boss.position.distanceTo(p) <= assist.bossRange) target = boss;
    else if (keep) target = keep;
    else {
      let candidate = null;
      for (const e of game.enemies ?? []) {
        if (e === boss || !isHostileTarget(e)) continue;
        const d = e.position.distanceTo(p); if (d <= assist.range && d < best) { best = d; candidate = e; }
      }
      // Acquisition dwell: a hostile must stay the candidate for 150 ms before the companion turns.
      if (candidate !== S.candidate) { S.candidate = candidate; S.candidateSince = now; }
      if (candidate && now - S.candidateSince >= 150) target = candidate;
    }
    if (!target && S.aimTarget && now < S.aimUntil && isHostileTarget(S.aimTarget)) target = S.aimTarget;
    if (target !== S.aimTarget) S.targetChanges = (S.targetChanges ?? 0) + 1;
    if (!target && S.aimTarget) S.releasedAt = now;
    S.aimTarget = target;
    // Brief hold after losing a target, then a smooth return to forward.
    if (!target && now - (S.releasedAt ?? -1e9) < 600) { S.mode = 'combat-hold'; return { yaw: S.yaw, pitch: 0, maxRate: 1, stiffness: 2 }; }
    if (target) {
      S.mode = 'combat';
      const b = bodyOf(target), from = S.world;
      const dx = b.x - from.x, dz = b.z - from.z, dy = (b.bottom + (b.top - b.bottom) * .55) - from.y;
      return { yaw: Math.atan2(dx, dz), pitch: profile.kind === 'drone' ? clamp(Math.atan2(dy, Math.hypot(dx, dz)), -.45, .35) : 0, maxRate: 4.5, stiffness: 8 };
    }
    velFlat.set(player.velocity?.x ?? 0, 0, player.velocity?.z ?? 0);
    if (velFlat.lengthSq() > .36) { S.mode = 'follow'; return { yaw: Math.atan2(velFlat.x, velFlat.z), pitch: 0, maxRate: 2.6, stiffness: 5 }; }
    S.mode = 'idle';
    return { yaw: player.group.rotation.y, pitch: 0, maxRate: 2, stiffness: 4 };
  }

  function writeLocal(player, m) {
    // world pose -> machine local transform under the (yaw-only) officer group
    const machine = player.machine, s = S.scale;
    const off = tmpV.copy(m.center).multiplyScalar(s);
    if (profileOf().kind === 'walker') off.y = m.min.y * s; // feet on the slot
    off.applyEuler(tmpEuler.set(-S.pitch, S.yaw, 0, 'YXZ'));
    const origin = tmpW.copy(S.world).sub(off);
    player.group.updateWorldMatrix(true, false);
    machine.position.copy(player.group.worldToLocal(origin));
    machine.rotation.order = 'YXZ';
    machine.rotation.set(-S.pitch, angleDelta(0, S.yaw - player.group.rotation.y), 0);
    machine.scale.setScalar(s);
  }

  /** Hand an unmanaged rank's companion back to the bundle exactly as it would have been. */
  function releaseToNative(machine) {
    if (cannon.active) abortCannon('rank');
    restoreFade(machine);
    S.muzzle.removeFromParent(); S.lens?.removeFromParent();
    machine.scale.setScalar(1); machine.rotation.order = 'XYZ'; machine.rotation.set(0, 0, 0); machine.visible = true;
    S.has = false; S.measure = null; S.contentKey = ''; S.off = null; S.anchor = null; S.y = undefined; S.aimTarget = null; S.mode = 'native';
    S.released = true;
  }

  function placeLieutenantWalker(player, dt) {
    const machine = player.machine;
    if (!machine || !player.group || machine.parent !== player.group) return;
    // Keep the full walker ahead of the shoulder camera, moving the
    // rig as one piece so the native walk and mining poses stay intact.
    machine.position.x = -2.3;
    machine.position.z = 1.65;
    const foot = player.group.localToWorld(tmpV.set(machine.position.x, 0, machine.position.z));
    const p = player.group.getWorldPosition(tmpW);
    const slope = game.terrain?.heightAt?.(foot.x, foot.z) - game.terrain?.heightAt?.(p.x, p.z);
    // Match the native rest-height lerp, so the offset doesn't accumulate.
    if (Number.isFinite(slope)) machine.position.y += clamp(slope, -.9, .9) * Math.min(1, dt * 6);
  }

  function update(player, dt) {
    const machine = player.machine; if (!machine) return;
    if (!profileOf().managed) {
      if (!S.released) releaseToNative(machine);
      return nativeAnimate.call(player, dt);
    }
    S.released = false;
    const m = measure(machine); if (!m) return nativeAnimate.call(player, dt);
    const profile = profileOf();
    S.stats.frames++;
    const mounted = !!(player.flightActive && player.canFly?.());
    S.mountBlend = approach(S.mountBlend, mounted ? 1 : 0, dt, 5);
    if (mounted || S.mountBlend > .02) {
      // Captain flight keeps the bundle's mount pose (the officer rides the mech); scale eases to the ride size.
      if (cannon.active) abortCannon('flight');
      nativeAnimate.call(player, dt);
      machine.rotation.z = 0;
      S.scale = m.scale + (1 - m.scale) * S.mountBlend;
      machine.scale.setScalar(S.scale);
      S.has = false;
      return;
    }
    S.scale = m.scale;
    const p = player.group.position;
    // Teleport, respawn, world travel: snap rather than fly across the map.
    if (!S.has || S.lastPlayerPos.distanceTo(p) > 6) { S.anchor = p.clone(); S.off = null; S.y = undefined; S.has = false; }
    const { slot, world } = solveSlot(player, profile, m, dt);
    S.slot = slot.toArray();
    if (!S.has) {
      S.world.copy(world); S.has = true; S.yaw = player.group.rotation.y; S.pitch = 0; S.rate = 0; S.stats.snaps++;
    } else if (!cannon.active || cannonPhase(cannon.t) === 'shutdown') {
      // Shutdown: ease back from the held firing position to the follow slot.
      if (cannon.active) S.world.lerp(world, 1 - Math.exp(-dt * 8)); else S.world.copy(world);
    }
    S.lastPlayerPos.copy(p);
    const heading = chooseHeading(player, profile, dt);
    if (heading) {
      const turn = turnToward(S.yaw, heading.yaw, dt, { maxRate: heading.maxRate, stiffness: heading.stiffness, previousRate: S.rate });
      S.yaw = turn.angle; S.rate = turn.rate;
      const pitch = heading.pitch + (cannon.active ? 0 : display.nod);
      S.pitch = turnToward(S.pitch, clamp(pitch, -.55, .45), dt, { maxRate: 1.6, stiffness: 6 }).angle;
    } else updateCannonAim(dt);
    S.stats.maxRate = Math.max(S.stats.maxRate, Math.abs(S.rate));
    S.yaw = angleDelta(0, S.yaw);
    writeLocal(player, m);
    // Close camera: fade out; hidden entirely only when the camera is almost inside it.
    const camD = game.camera ? game.camera.position.distanceTo(S.world) : 9;
    let alpha = S.stowed ? 0 : clamp((camD - 1.2) / 1, 0, 1);
    // Screen guard: if the companion's projected bounds ever reach the central aim zone
    // (24% x 30% around the reticle), ghost it so it cannot hide the reticle or a target.
    if (game.camera && alpha > 0) {
      const ndc = tmpV.copy(S.world).project(game.camera);
      const fovY = (game.camera.fov ?? 58) * Math.PI / 360, ry = (m.size.y * S.scale * .5) / Math.max(.1, camD * Math.tan(fovY)), rx = ry / Math.max(.5, game.camera.aspect ?? 1.6) * 1.4;
      const overlap = ndc.z < 1 && Math.abs(ndc.x) - rx < .24 && Math.abs(ndc.y) - ry < .3;
      S.guard = approach(S.guard ?? 0, overlap ? 1 : 0, dt, 14);
      alpha *= 1 - .8 * S.guard;
    }
    S.alpha = approach(S.alpha, alpha, dt, 12);
    applyFade(machine, S.alpha);
    machine.visible = S.alpha > .03;
    if (cannon.active) stepCannon(player, dt);
  }

  // Late sync after the camera moves, so a same-frame officer turn never twists the companion.
  const traversalDelta = new Vector3();
  function lateSync() {
    const player = game.player;
    if (!player?.machine || !S.has || !S.measure || S.mountBlend > .02 || !profileOf().managed) return;
    // The officer applies jumps and swept bursts after animateMachine.
    // Carry the companion through that accepted displacement exactly once.
    if(game.traversal?.mask && !cannon.active){
      traversalDelta.subVectors(player.group.position,S.lastPlayerPos);
      if(traversalDelta.lengthSq()<36){
        S.world.add(traversalDelta);
        S.anchor.x+=traversalDelta.x;
        S.anchor.z+=traversalDelta.z;
        S.lastPlayerPos.copy(player.group.position);
      }
    }
    writeLocal(player, S.measure);
  }

  // ---------- cannon ----------
  function muzzleWorld(out = new Vector3()) {
    if (!S.muzzle.parent) return game.player.machine.getWorldPosition(out);
    S.muzzle.updateWorldMatrix(true, false);
    return S.muzzle.getWorldPosition(out);
  }
  function aimDirectionTo(target, from) {
    const b = bodyOf(target);
    return new Vector3(b.x, b.bottom + (b.top - b.bottom) * .55, b.z).sub(from).normalize();
  }
  function pickCannonTarget(rank) {
    const range = cannonRange(rank), from = muzzleWorld(new Vector3()), p = game.player.group.position;
    const yawP = game.player.group.rotation.y, camF = game.camera ? game.camera.getWorldDirection(new Vector3()) : new Vector3(Math.sin(yawP), 0, Math.cos(yawP));
    let best = null, bestScore = Infinity;
    for (const e of hostiles()) {
      const b = bodyOf(e), d = Math.hypot(b.x - from.x, b.z - from.z) - b.radius;
      if (d > range) continue;
      if (!lineOfFire(from, e)) continue;
      const to = tmpV.set(b.x, (b.bottom + b.top) / 2, b.z).sub(game.camera?.position ?? from).normalize();
      const angle = Math.acos(clamp(to.dot(camF), -1, 1));
      // Reticle-near targets first; otherwise the nearest one the cannon can see.
      const score = angle < .21 ? angle : 10 + d;
      if (score < bestScore) { bestScore = score; best = e; }
    }
    return best;
  }

  function startCannon(rank) {
    const player = game.player;
    cannon.active = true; cannon.t = 0; cannon.rank = rank; cannon.locked = false; cannon.applied = false; cannon.hits = [];
    cannon.impact = null; cannon.startedAt = performance.now(); cannon.target = pickCannonTarget(rank);
    const from = muzzleWorld(new Vector3());
    if (cannon.target) cannon.dir.copy(aimDirectionTo(cannon.target, from));
    else {
      // No target: fire straight along the reticle, held near the horizon.
      const f = game.camera ? game.camera.getWorldDirection(new Vector3()) : new Vector3(Math.sin(player.group.rotation.y), 0, Math.cos(player.group.rotation.y));
      // Walkers fire level (their emitter is ~0.5 m off the ground); the drone follows the reticle pitch, held near the horizon.
      const flat = Math.hypot(f.x, f.z) || 1, pitch = profileOf().kind === 'walker' ? 0 : clamp(Math.atan2(f.y, flat), -.2, .12);
      cannon.dir.set(f.x / flat * Math.cos(pitch), Math.sin(pitch), f.z / flat * Math.cos(pitch)).normalize();
    }
    vfx.visible = true; for (const o of vfx.children) o.visible = false;
    if (vfx.parent !== game.scene) game.scene.add(vfx);
    counters.vfxShows++;
    clearTimeout(cannon.watchdog);
    const arm = () => { cannon.watchdog = setTimeout(() => { if (!cannon.active) return; if (game.paused) return arm(); abortCannon('watchdog'); }, CANNON_TIMELINE.watchdog * 1000 + 1500); };
    arm();
    sound('support.' + rank, { gain: .5, pitch: .85 });
    game.ui?.showToast?.(SUPER_PROFILES[rank].label, cannon.target ? 'Companion stabilizing on the locked hostile. Beam fires in a straight line and stops at cover.' : 'No hostile in the firing lane. The companion fires straight ahead.', 'warning');
  }

  function updateCannonAim(dt) {
    const T = CANNON_TIMELINE, t = cannon.t;
    if (!cannon.locked) {
      // Track the target until the lock point; nothing moves after it.
      if (cannon.target && isHostileTarget(cannon.target)) cannon.dir.copy(aimDirectionTo(cannon.target, muzzleWorld(tmpV)));
      if (t >= T.stabilize + T.charge * T.lockAt) { cannon.locked = true; cannon.lockTargetPos = cannon.target?.position?.toArray?.() ?? null; }
    }
    const yaw = Math.atan2(cannon.dir.x, cannon.dir.z), pitch = Math.asin(clamp(cannon.dir.y, -1, 1));
    const kind = profileOf().kind;
    if (!cannon.locked) {
      const turn = turnToward(S.yaw, yaw, dt, { maxRate: 7, stiffness: 14, previousRate: S.rate });
      S.yaw = turn.angle; S.rate = turn.rate;
      // Walkers lean (bounded) to bring the chest emitter onto the target; the drone pitches freely within limits.
      S.pitch = turnToward(S.pitch, kind === 'drone' ? clamp(pitch, -1.3, 1.4) : clamp(pitch, -.5, .8), dt, { maxRate: 5, stiffness: 14 }).angle;
    } else {
      // Locked: snap the residual (normally < 1 degree) once so the barrel and the beam agree exactly, then hold.
      if (!cannon.snapped) { S.yaw = yaw; S.pitch = kind === 'drone' ? clamp(pitch, -1.3, 1.4) : clamp(pitch, -.5, .8); cannon.snapped = true; }
      S.rate = 0;
    }
  }

  function placeCylinder(mesh, from, dir, length, radius) {
    mesh.position.copy(from).addScaledVector(dir, length / 2);
    mesh.quaternion.setFromUnitVectors(UP, dir);
    mesh.scale.set(radius, Math.max(.001, length), radius);
    mesh.visible = true;
  }

  function stepCannon(player, dt) {
    const T = CANNON_TIMELINE;
    if (player.health <= 0) return abortCannon('death');
    if (game.mode !== 'explore') return abortCannon('mode');
    cannon.t += dt;
    const phase = cannonPhase(cannon.t), muzzle = muzzleWorld(cannon.origin);
    const chargeT = clamp((cannon.t - T.stabilize) / T.charge, 0, 1);
    muzzleGlow.quaternion.copy(game.camera.quaternion);
    if (phase === 'stabilize' || phase === 'charge') {
      if (phase === 'charge' && !cannon.chargeAudio) { cannon.chargeAudio = true; startChargeAudio(); }
      const k = phase === 'charge' ? chargeT : 0;
      charge.visible = true; charge.position.copy(muzzle); charge.scale.setScalar(.04 + .13 * k * k);
      mat.charge.opacity = .35 + .55 * k;
      muzzleGlow.visible = true; muzzleGlow.position.copy(muzzle); muzzleGlow.scale.setScalar(.15 + .45 * k); mat.glow.opacity = .25 + .45 * k;
      // Subtle arcs: short, near the emitter, re-seeded ~14 times a second.
      const seed = Math.floor(cannon.t * 14);
      for (let i = 0; i < arcs.length; i++) {
        const show = phase === 'charge' && k > .25 && (seed + i) % 3 !== 0;
        arcs[i].visible = show;
        if (show) {
          const a = (seed * 2.399 + i * 2.09), dir = tmpV.set(Math.cos(a), Math.sin(a * 1.7) * .6, Math.sin(a)).normalize();
          placeCylinder(arcs[i], muzzle, dir, .12 + .18 * k, .006);
        }
      }
      mat.arc.opacity = .45 + .3 * k;
      return;
    }
    if (phase === 'fire' || phase === 'shutdown') {
      for (const a of arcs) a.visible = false;
      charge.visible = false;
      if (!cannon.applied) fireNow(player);
      const fireT = clamp((cannon.t - T.stabilize - T.charge) / T.fire, 0, 1);
      const shutT = phase === 'shutdown' ? clamp((cannon.t - T.stabilize - T.charge - T.fire) / T.shutdown, 0, 1) : 0;
      const width = phase === 'fire' ? (fireT < .12 ? fireT / .12 : 1) : 1 - shutT;
      const o = cannon.fireOrigin;
      beam.visible = true;
      placeCylinder(beamCore, o, cannon.dir, cannon.length, .055 * width + .001);
      placeCylinder(beamSheath, o, cannon.dir, cannon.length, .14 * width + .001);
      placeCylinder(beamHaze, o, cannon.dir, cannon.length, .3 * Math.max(.2, width));
      mat.core.opacity = phase === 'fire' ? .96 + Math.sin(cannon.t * 70) * .04 : 1 - shutT;
      mat.sheath.opacity = .62 * (phase === 'fire' ? 1 : 1 - shutT);
      mat.haze.opacity = .24 * (phase === 'fire' ? 1 - fireT * .3 : (1 - shutT) * .7);
      flash.visible = fireT < .35 && phase === 'fire';
      if (flash.visible) { flash.position.copy(o); flash.scale.setScalar(.22 * (1 - fireT / .35) + .05); mat.flash.opacity = 1 - fireT / .35; }
      muzzleGlow.visible = true; muzzleGlow.position.copy(o); muzzleGlow.scale.setScalar(.55 * (1 - shutT)); mat.glow.opacity = .7 * (1 - shutT);
      // Impact: shockwave ring + fake environment light + sparks + debris.
      const age = cannon.t - T.stabilize - T.charge;
      if (cannon.impact) {
        const ip = cannon.impact.point;
        shock.visible = age < .5; if (shock.visible) { shock.position.copy(ip); shock.quaternion.setFromUnitVectors(tmpW.set(0, 0, 1), tmpV.copy(cannon.dir).negate()); shock.scale.setScalar(.25 + age * 5.2); mat.shock.opacity = .9 * (1 - age / .5); }
        groundGlow.visible = age < .8;
        if (groundGlow.visible) { const gy = game.terrain?.heightAt?.(ip.x, ip.z) ?? ip.y - 1; groundGlow.position.set(ip.x, gy + .06, ip.z); groundGlow.scale.setScalar(2.6 * (1 - age * .6)); groundGlow.rotation.set(-Math.PI / 2, 0, 0); mat.ground.opacity = .6 * (1 - age / .8); }
        stepParticles(dt);
      }
      return;
    }
    finishCannon('done');
  }

  function fireNow(player) {
    cannon.applied = true;
    const rank = cannon.rank, range = cannonRange(rank), profile = SUPER_PROFILES[rank];
    cannon.fireOrigin = cannon.origin.clone();
    const origin = cannon.fireOrigin, dir = cannon.dir.clone();
    const cover = traceCover(origin, dir, range);
    const bodies = hostiles().map(target => ({ target, body: bodyOf(target) }));
    const outcome = resolveBeam({ origin, dir, range, stop: cover.distance, bodies });
    cannon.length = outcome.length;
    cannon.endpoint.copy(origin).addScaledVector(dir, cannon.length);
    const p = player.group.position;
    const applied = [];
    for (const { target, distance } of outcome.hits) {
      const u = target.userData, before = Number(u.health);
      const dmg = beamDamage(profile.damage, target.position.distanceTo(p), profile.radius);
      game.damageWeaponTarget?.(target, dmg, SHEATH, 'companion-cannon');
      // Same facing armour every player weapon gets against the Juggernaut.
      if (u.enemyType === 'juggernaut' && Number(u.health) < before) {
        const taken = before - Number(u.health);
        u.health = before - juggernautArmorDamage(taken, { playerX: p.x, playerZ: p.z, enemyX: target.position.x, enemyZ: target.position.z, enemyYaw: target.rotation.y, state: u.juggernautState });
      }
      applied.push({ id: u.enemyId ?? u.id ?? target.uuid, type: u.enemyType ?? (u.isMissionBoss ? 'boss' : 'enemy'), distance: +distance.toFixed(2), before: +before.toFixed(1), after: +Number(u.health).toFixed(1), boss: !!u.isMissionBoss });
    }
    if (applied.length) player.xp = Number(player.xp ?? 0) + applied.length * 8;
    const impactDistance = outcome.impact;
    cannon.impact = impactDistance === null ? null : { point: origin.clone().addScaledVector(dir, impactDistance), kind: outcome.hits.length ? 'hostile' : cover.kind };
    if (cannon.impact) seedParticles(cannon.impact.point, dir);
    // Muzzle alignment: angle between the barrel's forward and the beam.
    const machine = player.machine, fwd = new Vector3(0, 0, 1).applyQuaternion(machine.getWorldQuaternion(tmpQ));
    const row = {
      rank, t: Math.round(performance.now()), origin: origin.toArray().map(v => +v.toFixed(3)), dir: dir.toArray().map(v => +v.toFixed(4)),
      length: +cannon.length.toFixed(2), range, cover: cover.kind, coverDistance: +cover.distance.toFixed(2), hits: applied,
      target: cannon.target ? (cannon.target.userData.enemyType ?? 'boss') : null,
      barrelErrorDeg: +(Math.acos(clamp(fwd.dot(dir), -1, 1)) * 180 / Math.PI).toFixed(2),
      yawErrorDeg: +(Math.abs(angleDelta(Math.atan2(fwd.x, fwd.z), Math.atan2(dir.x, dir.z))) * 180 / Math.PI).toFixed(2),
      muzzleFromCenter: +origin.distanceTo(machine.getWorldPosition(tmpV)).toFixed(3),
      targetMovedSinceLockM: cannon.lockTargetPos && cannon.target ? +Math.hypot(cannon.target.position.x - cannon.lockTargetPos[0], cannon.target.position.z - cannon.lockTargetPos[2]).toFixed(2) : null,
      targetVisibleAtFire: cannon.target ? !!cannon.target.visible : null,
      impact: cannon.impact ? { kind: cannon.impact.kind, point: cannon.impact.point.toArray().map(v => +v.toFixed(2)) } : null,
    };
    cannon.log.push(row); if (cannon.log.length > 12) cannon.log.shift();
    cannon.fires++;
    // Audio: discharge + sustained beam + impact.
    sound('weapon.' + rank + '.special', { gain: .8, point: origin });
    sound('weapon.pulse', { gain: .45, pitch: .62, point: origin });
    rampLoop(1.65, .05);
    if (cannon.impact) {
      const key = cannon.impact.kind === 'hostile' ? 'impact.armor' : cannon.impact.kind === 'wood' ? 'impact.wood' : cannon.impact.kind === 'structure' ? 'impact.structure' : cannon.impact.kind === 'stone' ? 'impact.stone' : 'impact.terrain';
      sound(key, { gain: .75, point: cannon.impact.point });
      sound('weapon.explosion', { gain: .32, pitch: 1.3, point: cannon.impact.point });
    }
    game.ui?.showToast?.(profile.label + ' FIRED', applied.length ? `${applied.length} hostile${applied.length === 1 ? '' : 's'} struck by the straight beam.` : cover.kind ? `The beam struck ${cover.kind === 'structure' ? 'a structure' : cover.kind === 'wood' ? 'a tree' : cover.kind === 'stone' ? 'rock' : 'terrain'} and stopped.` : 'The beam discharged into open ground. No hostile was in the lane.', applied.length ? 'success' : 'warning');
    game.updateHud?.(true);
    try { game.save?.(); } catch {}
  }

  function seedParticles(point, dir) {
    for (const s of particles.spark) { s.p.copy(point); s.v.set(Math.random() - .5, Math.random() * .9 + .1, Math.random() - .5).normalize().multiplyScalar(3 + Math.random() * 5).addScaledVector(dir, -2.5); s.life = .35 + Math.random() * .3; }
    for (const d of particles.debris) { d.p.copy(point); d.v.set(Math.random() - .5, Math.random() * .8 + .5, Math.random() - .5).multiplyScalar(4.5).addScaledVector(dir, -1.5); d.r.set(Math.random(), Math.random(), Math.random()); d.life = .7 + Math.random() * .4; }
    sparks.visible = debris.visible = true;
  }
  function stepParticles(dt) {
    let alive = 0;
    particles.spark.forEach((s, i) => {
      s.life -= dt; s.v.y -= 9 * dt; s.p.addScaledVector(s.v, dt);
      const k = Math.max(0, s.life) > 0 ? .045 : 0; if (k) alive++;
      tmpQ.setFromUnitVectors(UP, tmpV.copy(s.v).normalize()); tmpS.set(k * .5, k * 3.2, k * .5);
      sparks.setMatrixAt(i, tmpM.compose(s.p, tmpQ, tmpS));
    });
    particles.debris.forEach((d, i) => {
      d.life -= dt; d.v.y -= 11 * dt; d.p.addScaledVector(d.v, dt);
      const floor = game.terrain?.heightAt?.(d.p.x, d.p.z); if (Number.isFinite(floor) && d.p.y < floor + .04) { d.p.y = floor + .04; d.v.multiplyScalar(.35); d.v.y = Math.abs(d.v.y) * .3; }
      const k = d.life > 0 ? .07 : 0; if (k) alive++;
      d.r.addScalar(dt * 6);
      tmpQ.setFromEuler(tmpEuler.set(d.r.x, d.r.y, d.r.z)); tmpS.setScalar(k);
      debris.setMatrixAt(i, tmpM.compose(d.p, tmpQ, tmpS));
    });
    sparks.instanceMatrix.needsUpdate = debris.instanceMatrix.needsUpdate = true;
    if (!alive) sparks.visible = debris.visible = false;
  }

  function hideVfx() {
    for (const o of vfx.children) o.visible = false;
    vfx.visible = false;
    vfx.removeFromParent();
    counters.vfxHides++;
  }
  function finishCannon(reason) {
    clearTimeout(cannon.watchdog);
    cannon.active = false; cannon.snapped = false; cannon.chargeAudio = false; cannon.lastEnd = reason;
    hideVfx();
    stopLoop(.35);
    if (reason === 'done') sound('support.' + cannon.rank, { gain: .4, pitch: .6 });
    S.rate = 0;
  }
  function abortCannon(reason) { if (!cannon.active) return; cannon.aborted++; finishCannon(reason); }

  // ---------- audio (ZGE-28 engine, existing banks) ----------
  const SLOT = 'zge30.cannon';
  let loopVoice = null;
  function sound(key, { gain = 1, pitch = 1, point } = {}) {
    try { return game.sound?.play?.(key, { gain, pitch, point: point ?? muzzleWorld(new Vector3()) }); } catch { return null; }
  }
  function startChargeAudio() {
    counters.audioStarts++;
    const voice = game.sound?.engine?.play?.('weapon.rotor', { loop: true, slot: SLOT, gain: .32, pitch: .55, point: muzzleWorld(new Vector3()) });
    Promise.resolve(voice).then(v => {
      loopVoice = v ?? null;
      if (!v || !cannon.active) { if (v) game.sound?.engine?.stop?.(SLOT, .1); return; }
      const c = v.source.context, now = c.currentTime;
      v.source.playbackRate.cancelScheduledValues(now);
      v.source.playbackRate.setValueAtTime(.55, now);
      v.source.playbackRate.linearRampToValueAtTime(1.35, now + CANNON_TIMELINE.charge * .95);
    }).catch(() => {});
  }
  function rampLoop(rate, seconds) {
    const v = loopVoice; if (!v?.source) return;
    try { const now = v.source.context.currentTime; v.source.playbackRate.cancelScheduledValues(now); v.source.playbackRate.linearRampToValueAtTime(rate, now + seconds); } catch {}
  }
  function stopLoop(fade) {
    if (loopVoice || game.sound?.engine?.slots?.has?.(SLOT)) counters.audioStops++;
    rampLoop(.5, fade);
    game.sound?.engine?.stop?.(SLOT, fade);
    loopVoice = null;
  }

  // ---------- installs ----------
  proto.animateMachine = function (dt) {
    if (disposed || this !== game.player) return nativeAnimate.call(this, dt);
    const step = Number.isFinite(dt) ? Math.min(.1, Math.max(0, dt)) : 0;
    const previous=display.state.kind;
    display.state.advance(step, game, cannon.active);
    const result=update(this, step);
    if (rankOf() === 'lieutenant') placeLieutenantWalker(this, step);
    if(display.state.kind && display.state.kind!==previous && this.machine?.visible){
      const point=profileOf().managed && S.has ? S.world : this.machine.getWorldPosition(new Vector3());
      game.sound?.scout?.(display.state.kind,point);
    }
    return result;
  };
  game.specialAttack = function (...args) {
    const rank = rankOf();
    if (!SUPER_PROFILES[rank]?.label || !companionProfile(rank).cannon) return nativeSpecial.apply(this, args);
    if (this.paused || !this.player || !this.terrain || this.mode !== 'explore') return;
    if (cannon.active) return;
    const gauge = Number(this.specialAttackGauge ?? 0);
    if (gauge < 100) { this.ui?.showToast?.('Companion cannon charging', `${Math.round(100 - gauge)}% charge remains. Land attacks and defeat enemies to fill the gauge.`, 'info'); return; }
    if (this.player.flightActive) { this.ui?.showToast?.('Companion mounted', 'Land before firing the companion cannon.', 'info'); return; }
    this.specialAttackGauge = 0; this.specialAttackReadyAnnounced = false;
    this.updateHud?.(true);
    startCannon(rank);
  };
  if (typeof nativeAssist === 'function') game.updateMechAssist = function (delta) {
    if (cannon.active) return;
    if (!profileOf().managed) return nativeAssist.call(this, delta);
    const beamOwn = Object.prototype.hasOwnProperty.call(this, 'createBeamEffect'), beamFn = this.createBeamEffect;
    this.createBeamEffect = function (start, end, color) {
      if (end && S.aimTarget) S.aimUntil = performance.now() + 900;
      return beamFn.call(this, S.muzzle.parent && profileOf().managed ? muzzleWorld(new Vector3()) : start, end, color);
    };
    try { return nativeAssist.call(this, delta); }
    finally { if (beamOwn) this.createBeamEffect = beamFn; else delete this.createBeamEffect; }
  };
  game.updateHud = function (...args) {
    const result = nativeHud.apply(this, args);
    const rank = rankOf(), label = SUPER_PROFILES[rank]?.label;
    if (label && companionProfile(rank).cannon) {
      const el = document.getElementById('special-attack-status');
      const strong = el?.querySelector('strong'), small = el?.querySelector('small');
      if (strong && strong.textContent !== label) strong.textContent = label;
      const sub = `COMPANION ENERGY CANNON · ${Math.round(cannonRange(rank))}m straight beam · hits and eliminations add charge`;
      if (small && small.textContent !== sub) small.textContent = sub;
    }
    return result;
  };
  if (typeof nativeCamera === 'function') game.updateExploreCamera = function (...args) { const r = nativeCamera.apply(this, args); lateSync(); display.sync(S, profileOf().managed); return r; };

  function dispose() {
    if (disposed) return; disposed = true;
    abortCannon('dispose'); clearTimeout(cannon.watchdog);
    proto.animateMachine = nativeAnimate;
    if (hadSpecial) game.specialAttack = nativeSpecial; else delete game.specialAttack;
    if (hadAssist) game.updateMechAssist = nativeAssist; else delete game.updateMechAssist;
    if (hadHud) game.updateHud = nativeHud; else delete game.updateHud;
    if (hadCamera) game.updateExploreCamera = nativeCamera; else delete game.updateExploreCamera;
    restoreFade(); S.muzzle.removeFromParent(); S.lens?.removeFromParent();
    const machine = game.player?.machine; if (machine) { machine.scale.setScalar(1); machine.rotation.set(0, 0, 0); machine.visible = true; }
    display.dispose();
    vfx.removeFromParent();
    for (const g of Object.values(geo)) g.dispose();
    for (const m of Object.values(mat)) m.dispose();
    sparks.dispose(); debris.dispose(); tex.dispose();
    delete game.companionDrone;
  }
  game.dispose = function (...args) { dispose(); game.dispose = nativeDispose; return nativeDispose.apply(this, args); };

  game.companionDrone = {
    version: 'zge30-1',
    get state() {
      return {
        traversal: game.traversal?.support??null, reaction: display.state.kind,
        rank: rankOf(), profile: profileOf(), mode: S.mode, yaw: S.yaw, pitch: S.pitch, rate: S.rate, scale: S.scale, alpha: S.alpha,
        world: S.world.toArray(), slot: S.slot ?? null, measured: S.measure && { size: S.measure.size.toArray(), scale: S.measure.scale }, mountBlend: S.mountBlend,
        stowed: !!S.stowed, mirror: S.mirror ?? 1, guard: +(S.guard ?? 0).toFixed(2), slotIndex: S.slotIndex ?? null, offsetError: S.offsetError ?? 0,
        stats: { ...S.stats, targetChanges: S.targetChanges ?? 0 }, aimTarget: S.aimTarget?.userData?.enemyType ?? null,
      };
    },
    get cannon() { return { active: cannon.active, t: cannon.t, phase: cannon.active ? cannonPhase(cannon.t) : 'idle', locked: !!cannon.locked, dir: cannon.dir.toArray(), fires: cannon.fires, aborted: cannon.aborted, lastEnd: cannon.lastEnd ?? null, log: cannon.log.slice() }; },
    get vfx() { return { inScene: !!vfx.parent, visibleChildren: vfx.children.filter(o => o.visible).length, ...counters }; },
    muzzleWorld: () => muzzleWorld(new Vector3()).toArray(),
    /** Machine-local bounds at scale 1 (multiply by machine.matrixWorld for world space). */
    localBox: () => S.measure ? { min: S.measure.min.toArray(), max: S.measure.max.toArray() } : null,
    traceCover: (o, d, r) => traceCover(new Vector3(...o), new Vector3(...d).normalize(), r),
    abort: reason => abortCannon(reason ?? 'api'),
    dispose,
  };
  return game.companionDrone;
}
