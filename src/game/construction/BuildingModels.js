import { Box3, CylinderGeometry, LOD, Mesh, MeshStandardMaterial } from '../../../assets/vendor/three.module.min.js';
import { getThreeAssetService } from '../../../packages/assets/src/threeAssetService.js';
import { OFFICER_HEIGHT, OFFICER_RADIUS } from '../OfficerScale.js';
import { createInteriorWindowTexture, createWornMetalTexture } from '../ProceduralTextures.js';
import { WATER_BUILDING_TYPES, biomeAt, clipSegment, overlappingRecord, worldBoxes } from './buildingGeometry.js';

/**
 * ZGE-27: Blender-built construction models (assets/models/buildings/*.glb).
 *
 * The game's own building manager stays authoritative: records, costs,
 * placement rules, persistence and damage are unchanged. This layer only
 * replaces the visual contents of each building group, adds footprint overlap
 * checks, and feeds building colliders to the officer/camera collision chain.
 * A type whose model fails to load keeps its procedural fallback.
 */
export const BUILDING_MODEL_TYPES = Object.freeze([
  'power', 'water', 'communications', 'habitat', 'defense', 'bridge', 'boat',
  'capitol', 'hospital', 'university', 'transit', 'commerce', 'planetary_capitol',
  'war_economy', 'defense_contractor', 'corporate_hq', 'stock_exchange',
  'zek_clinic', 'zek_watershed', 'zek_beacon', 'zek_grove', 'zek_habitat',
  'zek_archive', 'zek_market', 'zek_watch', 'zek_transit',
]);
export const BUILDING_MODEL_VERSION = 'zge27-2';

const LOD_DISTANCE = 55;
const FOUNDATION_SINK = .12; // seats the pad into uneven ground
const FOUNDATION_SKIRT = 2.4; // modelled skirt depth below the pad (zge27_kit.foundation)
const VALID_HOLO = 0x68f4c1, INVALID_HOLO = 0xff5c74;
const MAX_HEALTH = 1000;
// Small biome-appropriate weathering on structural materials (multiplied in).
const WEATHERING = {
  forest: { Foundation: [0.82, 0.95, 0.80], HullLight: [0.94, 0.98, 0.93] },
  desert: { Foundation: [1.18, 1.0, 0.80], HullLight: [1.06, 1.0, 0.90], HullWhite: [1.0, 0.95, 0.86] },
  highlands: {},
  arctic: { Foundation: [1.25, 1.3, 1.38], HullLight: [1.08, 1.1, 1.14], Frame: [1.1, 1.12, 1.18] },
  wetlands: { Foundation: [0.78, 0.92, 0.86], HullLight: [0.92, 0.97, 0.95], Frame: [0.9, 0.95, 0.92] },
};
const officerPadding = { min: { x: OFFICER_RADIUS, y: OFFICER_HEIGHT - .016, z: OFFICER_RADIUS }, max: { x: OFFICER_RADIUS, y: 0, z: OFFICER_RADIUS } };
const cameraPadding = { min: { x: .2, y: .2, z: .2 }, max: { x: .2, y: .2, z: .2 } };

function disposeTree(object) {
  object.traverse(node => {
    node.geometry?.dispose?.();
    for (const material of [node.material].flat()) material?.dispose?.();
  });
}

function parsePrototype(type, gltf) {
  const scene = gltf.scene;
  scene.updateMatrixWorld(true);
  const root = scene.getObjectByName('ZK_' + type) ?? scene.children[0];
  const lod0 = root?.getObjectByName(type + '_LOD0');
  if (!lod0) throw new Error('Missing LOD0 in building model ' + type);
  const colliders = [];
  root.traverse(node => {
    if (!/_COL_\d+$/.test(node.name)) return;
    const box = new Box3().setFromObject(node);
    colliders.push({ min: { ...box.min }, max: { ...box.max } });
  });
  // Radius of the modelled skirt (vertices well below the pad) for steep-site extensions.
  let skirtRadius = 0;
  lod0.updateMatrixWorld(true);
  lod0.traverse(node => {
    const position = node.geometry?.attributes?.position;
    if (!position) return;
    for (let i = 0; i < position.count; i++) if (position.getY(i) < -.5) skirtRadius = Math.max(skirtRadius, Math.hypot(position.getX(i), position.getZ(i)));
  });
  return {
    type, lod0, skirtRadius,
    lod1: root.getObjectByName(type + '_LOD1') ?? null,
    upgrade: root.getObjectByName(type + '_UPGRADE') ?? null,
    colliders,
    radius: Number(root.userData.zk_radius) || new Box3().setFromObject(lod0).getSize({}).x / 2 || 2.8,
    height: Number(root.userData.zk_height) || 4,
    kit: root.userData.zk_kit ?? null,
  };
}

export function installBuildingModels(game, { basePath = 'assets/models/buildings/' } = {}) {
  const manager = game?.buildings;
  if (!manager) return null;
  if (manager.zkBuildingModels) return manager.zkBuildingModels;
  const service = getThreeAssetService().service;
  const prototypes = new Map(), leases = new Map(), failures = new Map(), loadMs = {};
  const native = {
    createModel: manager.createModel, isValidSite: manager.isValidSite, updatePreview: manager.updatePreview,
  };
  let disposed = false, collisionBoxes = [], collisionSignature = '', lastBlock = null;
  const managed = new Set(); // building and hologram groups this layer dressed
  let disposedMaterials = 0;
  // One material per palette entry and biome, shared by every healthy building. A
  // building receives private clones only while damaged or destroyed; see applyState.
  const shared = new Map();
  let wornTexture = null;
  let interiorTexture = null;
  const paletteName = material => String(material?.name ?? '').replace(/^ZK_/, '') || material.uuid;
  function canonical(source, biome) {
    const name = paletteName(source), key = biome + '|' + name;
    let material = shared.get(key);
    if (!material) {
      material = source.clone();
      const tint = WEATHERING[biome]?.[name];
      if (tint) material.color.setRGB(material.color.r * tint[0], material.color.g * tint[1], material.color.b * tint[2]);
      if (/^(?:Foundation|HullLight|HullWhite|Frame)$/i.test(name) && !material.roughnessMap) {
        wornTexture ??= createWornMetalTexture(128, 2026);
        material.roughnessMap = wornTexture;
        material.needsUpdate = true;
      } else if (/glass|window|viewport/i.test(name)) {
        interiorTexture ??= createInteriorWindowTexture(128, 4048);
        material.emissiveMap = interiorTexture;
        material.emissive?.setHex?.(0x98e6d8);
        material.emissiveIntensity = Math.max(Number(material.emissiveIntensity ?? 0), 0.38);
        material.roughness = Math.min(Number(material.roughness ?? 0.4), 0.16);
        material.metalness = Math.max(Number(material.metalness ?? 0.2), 0.45);
        material.needsUpdate = true;
      }
      material.userData.zkName = name; material.userData.zkShared = true;
      shared.set(key, material);
    }
    return material;
  }
  const NEUTRAL_BIOME = 'highlands';

  const footprint = type => {
    const proto = prototypes.get(type);
    // Placement footprint is the foundation, not antennae or barrels.
    return proto ? Math.min(proto.radius, 3.9) * .92 : 2.6;
  };

  function hologram() {
    return new MeshStandardMaterial({
      color: VALID_HOLO, emissive: VALID_HOLO, emissiveIntensity: .45, roughness: .4, metalness: .1,
      transparent: true, opacity: .5, depthWrite: false,
    });
  }

  function instantiate(proto, preview) {
    const holo = preview ? hologram() : null;
    const prepare = node => {
      const copy = node.clone(true);
      copy.traverse(o => {
        if (!o.isMesh) return;
        o.userData.zkSource = o.material; // prototype material: the key for shared/private swaps
        o.material = holo ?? canonical(o.material, NEUTRAL_BIOME);
        o.castShadow = !preview; o.receiveShadow = !preview;
      });
      return copy;
    };
    const parts = [];
    if (preview || !proto.lod1) parts.push(prepare(proto.lod0));
    else {
      const lod = new LOD();
      lod.addLevel(prepare(proto.lod0), 0);
      lod.addLevel(prepare(proto.lod1), LOD_DISTANCE);
      lod.name = 'zk-building-lod';
      parts.push(lod);
    }
    if (proto.upgrade && !preview) {
      const upgrade = prepare(proto.upgrade);
      upgrade.name = 'zk-building-upgrade';
      upgrade.visible = false;
      parts.push(upgrade);
    }
    const sink = WATER_BUILDING_TYPES.has(proto.type) ? 0 : -FOUNDATION_SINK;
    for (const part of parts) part.position.y = sink;
    return { parts, materials: holo ? [holo] : [] };
  }

  /** Swap a building group's procedural children for the Blender model. */
  function applyModel(group, type, preview) {
    const proto = prototypes.get(type);
    if (!proto || group.userData.zkBuildingModel === BUILDING_MODEL_VERSION) return false;
    for (const child of [...group.children]) { group.remove(child); disposeTree(child); }
    const { parts, materials } = instantiate(proto, preview);
    group.add(...parts);
    group.scale.set(1, 1, 1);
    group.userData.baseScale = { x: 1, y: 1, z: 1 };
    group.userData.zkBuildingModel = BUILDING_MODEL_VERSION;
    group.userData.zkBuildingType = type;
    group.userData.zkMaterials = materials;
    delete group.userData.zkBuildingPending;
    managed.add(group);
    return true;
  }

  manager.createModel = function (type, preview) {
    const group = native.createModel.call(this, type, preview);
    if (prototypes.has(type)) applyModel(group, type, preview);
    else if (BUILDING_MODEL_TYPES.includes(type)) { group.userData.zkBuildingPending = type; ensure(type); }
    return group;
  };

  manager.updatePreview = function (...args) {
    const valid = native.updatePreview.apply(this, args);
    const tint = valid ? VALID_HOLO : INVALID_HOLO;
    for (const material of this.preview.children[0]?.userData?.zkMaterials ?? []) {
      material.color.setHex(tint); material.emissive.setHex(tint);
    }
    return valid;
  };

  manager.isValidSite = function (type, x, z, terrain) {
    const valid = native.isValidSite.call(this, type, x, z, terrain);
    if (!valid) return valid;
    const blocker = overlappingRecord(type, x, z, this.records, footprint);
    lastBlock = blocker ? { type, x, z, blocker: blocker.id, blockerType: blocker.type } : null;
    return !blocker;
  };

  // ---- collision: building colliders join whatever interior collision exists
  let baseCollision = game.interiorCollision ?? null, guard = false;
  const composite = {
    clipOfficer(from, to) {
      const own = clipSegment(collisionBoxes, from, to, officerPadding);
      if (guard) return own;
      guard = true;
      try { return Math.min(own, baseCollision?.clipOfficer?.(from, to) ?? 1); } finally { guard = false; }
    },
    clipCamera(from, to) {
      const own = clipSegment(collisionBoxes, from, to, cameraPadding);
      if (guard) return own;
      guard = true;
      try { return Math.min(own, baseCollision?.clipCamera?.(from, to) ?? 1); } finally { guard = false; }
    },
  };
  Object.defineProperty(game, 'interiorCollision', {
    configurable: true, enumerable: true,
    get: () => composite,
    set: value => { baseCollision = value === composite ? null : value; },
  });

  function rebuildCollision() {
    const boxes = [];
    for (const record of manager.records) {
      if (WATER_BUILDING_TYPES.has(record.type) || Number(record.health ?? MAX_HEALTH) <= 0) continue;
      const proto = prototypes.get(record.type);
      if (!proto?.colliders.length) continue;
      // Walls only: podium steps and plinths under a metre stay walkable. The
      // native circular footprint (src/world/Collision.js) remains the gameplay
      // authority; these boxes cover walls that extend beyond it and keep the
      // camera out of geometry.
      // Walls continue into the foundation skirt so they still meet downhill ground.
      const walls = proto.colliders.filter(box => box.max.y - box.min.y >= 1)
        .map(box => ({ min: { ...box.min, y: box.min.y - FOUNDATION_SKIRT }, max: box.max }));
      boxes.push(...worldBoxes(walls, Number(record.x), Number(record.y) - FOUNDATION_SINK, Number(record.z), Number(record.rotation) || 0));
    }
    collisionBoxes = boxes;
  }

  // ---- per-building visual state (damage, upgrade, biome weathering)
  /** Native placement allows edge drops up to ~2.9 m; extend the skirt where terrain falls away further. */
  function extendSkirt(group, record) {
    const proto = prototypes.get(record.type), terrain = game.terrain;
    if (!proto?.skirtRadius || WATER_BUILDING_TYPES.has(record.type) || !terrain?.heightAt) return;
    let lowest = Infinity;
    for (let k = 0; k < 16; k++) lowest = Math.min(lowest, terrain.heightAt(Number(record.x) + Math.cos(k / 16 * Math.PI * 2) * proto.skirtRadius, Number(record.z) + Math.sin(k / 16 * Math.PI * 2) * proto.skirtRadius));
    const skirtBottom = Number(record.y) - FOUNDATION_SINK - FOUNDATION_SKIRT, depth = skirtBottom - lowest + .3;
    group.userData.zkSkirtExtension = depth > 0 ? +depth.toFixed(2) : 0;
    if (depth <= 0) return;
    let source = null;
    group.traverse(o => { if (!source && o.isMesh && ['Foundation', 'ZekResin'].includes(paletteName(o.userData.zkSource))) source = o.userData.zkSource; });
    if (!source) return;
    const sides = record.type.startsWith('zek_') ? 9 : 8;
    const extension = new Mesh(new CylinderGeometry(proto.skirtRadius, proto.skirtRadius, depth, sides, 1, true), canonical(source, NEUTRAL_BIOME));
    extension.userData.zkSource = source;
    extension.name = 'zk-skirt-extension';
    extension.position.y = -FOUNDATION_SINK - FOUNDATION_SKIRT - depth / 2 + .05;
    extension.receiveShadow = true;
    group.add(extension);
  }

  /** Point every mesh of a group at the shared biome set. */
  function useShared(group) {
    const biome = group.userData.zkBiome ?? NEUTRAL_BIOME;
    group.traverse(o => { if (o.isMesh && o.userData.zkSource) o.material = canonical(o.userData.zkSource, biome); });
  }
  function releasePrivate(group) {
    for (const material of group.userData.zkPrivate ?? []) { material.dispose(); disposedMaterials++; }
    delete group.userData.zkPrivate;
  }

  function weather(group, record) {
    extendSkirt(group, record);
    group.userData.zkBiome = biomeAt(record.x, game.terrain?.worldSize ?? 180);
    useShared(group);
  }

  function applyState(group, record, now) {
    if (group.userData.zkWeathered !== record.id) { weather(group, record); group.userData.zkWeathered = record.id; }
    const health = Number(record.health ?? MAX_HEALTH), ratio = health / Number(record.maxHealth ?? MAX_HEALTH);
    const destroyed = health <= 0, damaged = !destroyed && ratio < .5;
    if (damaged || destroyed) {
      // Private clones so this building's state never leaks into the shared set.
      if (!group.userData.zkPrivate) {
        const clones = new Map();
        group.traverse(o => {
          if (!o.isMesh || !o.userData.zkSource) return;
          if (!clones.has(o.material)) { const copy = o.material.clone(); copy.userData.zkShared = false; copy.userData.zkBase = { color: o.material.color.clone(), emissive: o.material.emissiveIntensity ?? 1 }; clones.set(o.material, copy); }
          o.material = clones.get(o.material);
        });
        group.userData.zkPrivate = [...clones.values()];
      }
      const flicker = damaged ? .35 + .65 * Math.abs(Math.sin(now * .011 + record.x)) : 1;
      for (const material of group.userData.zkPrivate) {
        const base = material.userData.zkBase;
        material.transparent = destroyed; material.opacity = destroyed ? .48 : 1;
        material.emissiveIntensity = destroyed ? 0 : base.emissive * flicker;
        material.color.copy(base.color).multiplyScalar(destroyed ? .45 : .72);
      }
    } else if (group.userData.zkPrivate) { useShared(group); releasePrivate(group); }
    group.scale.y = destroyed ? .18 : 1;
    group.rotation.z = destroyed ? .08 : 0;
    const upgrade = group.getObjectByName('zk-building-upgrade');
    if (upgrade) upgrade.visible = !destroyed && Number(record.level ?? 1) >= 2;
    group.userData.zkState = destroyed ? 'destroyed' : damaged ? 'damaged' : Number(record.level ?? 1) >= 2 ? 'upgraded' : 'complete';
  }

  /** Building or hologram groups removed by the game release their cloned materials. */
  function releaseDetached() {
    for (const group of managed) {
      if (group.parent === manager.group || group.parent === manager.preview) continue;
      for (const material of group.userData.zkMaterials ?? []) { material.dispose(); disposedMaterials++; } // hologram
      releasePrivate(group);
      group.getObjectByName('zk-skirt-extension')?.geometry.dispose();
      group.userData.zkMaterials = [];
      managed.delete(group);
    }
  }

  function sync() {
    if (disposed) return;
    releaseDetached();
    const now = performance.now();
    const records = new Map(manager.records.map(record => [String(record.id), record]));
    for (const group of manager.group.children) {
      const id = group.userData?.buildingId;
      if (id === undefined) continue;
      const record = records.get(String(id));
      if (!record) continue;
      // Includes buildings restored from a save before this layer was installed.
      if (group.userData.zkBuildingModel !== BUILDING_MODEL_VERSION && prototypes.has(record.type)) applyModel(group, record.type, false);
      if (group.userData.zkBuildingModel === BUILDING_MODEL_VERSION) applyState(group, record, now);
    }
    const preview = manager.preview.children[0];
    if (preview?.userData?.zkBuildingPending && manager.selectedType && prototypes.has(manager.selectedType)) manager.select(manager.selectedType);
    const signature = manager.records.map(r => `${r.id}:${Number(r.health ?? 1) > 0 ? 1 : 0}:${r.x}:${r.z}`).join('|') + '#' + prototypes.size;
    if (signature !== collisionSignature) { collisionSignature = signature; rebuildCollision(); }
  }
  const timer = setInterval(sync, 200);

  const loading = new Map();
  async function load(type) {
    const began = performance.now();
    try {
      const lease = await service.acquire(basePath + type + '.glb', { type: 'gltf', owner: 'zge27-construction-buildings', retries: 1 });
      if (disposed) { lease.release(); return; }
      leases.set(type, lease);
      prototypes.set(type, parsePrototype(type, lease.value));
      loadMs[type] = Math.round(performance.now() - began);
      sync();
    } catch (error) {
      failures.set(type, String(error?.message ?? error));
      console.warn(`ZekNova building model ${type} unavailable; procedural fallback retained.`, error);
    }
  }
  /** Loads a type once; memory grows only with the types a session actually uses. */
  function ensure(type) {
    if (disposed || prototypes.has(type) || failures.has(type) || !BUILDING_MODEL_TYPES.includes(type)) return Promise.resolve();
    if (!loading.has(type)) loading.set(type, load(type));
    return loading.get(type);
  }
  // Placed types load at boot so restored outposts upgrade immediately; every other
  // type loads the first time it is selected or created.
  const placed = [...new Set(manager.records.map(r => r.type))].filter(t => BUILDING_MODEL_TYPES.includes(t));
  const loadStarted = performance.now();
  const ready = Promise.all(placed.map(ensure)).then(() => { sync(); return api.status(); });
  const preloadAll = () => Promise.all(BUILDING_MODEL_TYPES.map(ensure)).then(() => api.status());

  const nativeDispose = game.dispose;
  function dispose() {
    if (disposed) return;
    disposed = true;
    clearInterval(timer);
    Object.assign(manager, native);
    delete game.interiorCollision;
    game.interiorCollision = baseCollision;
    for (const lease of leases.values()) lease.release();
    for (const material of shared.values()) material.dispose();
    wornTexture?.dispose?.();
    interiorTexture?.dispose?.();
    wornTexture = null;
    interiorTexture = null;
    shared.clear();
    leases.clear(); prototypes.clear();
    delete manager.zkBuildingModels;
  }
  game.dispose = function (...args) { dispose(); game.dispose = nativeDispose; return nativeDispose.apply(this, args); };

  const api = {
    ready, preloadAll, ensure, dispose, sync,
    get collisionBoxes() { return collisionBoxes; },
    get lastPlacementBlock() { return lastBlock; },
    footprint,
    prototype: type => prototypes.get(type) ?? null,
    status() {
      const groups = manager.group.children.filter(g => g.userData?.buildingId !== undefined);
      return {
        version: BUILDING_MODEL_VERSION, loaded: [...prototypes.keys()], failed: Object.fromEntries(failures), loadMs,
        totalLoadMs: Math.round(performance.now() - loadStarted),
        placed: groups.length, upgraded: groups.filter(g => g.userData.zkBuildingModel === BUILDING_MODEL_VERSION).length,
        collisionBoxes: collisionBoxes.length, managedGroups: managed.size, disposedMaterials, sharedMaterials: shared.size,
        privateMaterialGroups: [...managed].filter(g => g.userData.zkPrivate).length,
      };
    },
  };
  manager.zkBuildingModels = api;
  return api;
}
