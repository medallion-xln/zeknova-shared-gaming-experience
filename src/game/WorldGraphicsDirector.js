import * as TNs from "../../assets/vendor/three.module.min.js";
const T = /** @type {any} */ (TNs);
import {
  createCausticTexture,
  createDecalScorchTexture,
  createFoliageAlphaMask,
  createHeightDisplacementTexture,
  createSplatWeightTexture,
  createTerrainDetailTexture,
  createWornMetalTexture,
} from "./ProceduralTextures.js";

const MAX_DECALS = 48;

function hashUnit(seed) {
  let n = Math.imul(seed | 0, 1597334677);
  n = Math.imul(n ^ (n >>> 15), 2246822519);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967295;
}

/**
 * Computes Rayleigh/Mie-inspired atmospheric scattering color and fog density
 * from normalized daylight [0..1] and storm strength [0..1].
 * @param {number} daylight
 * @param {number} [storm]
 */
export function computeAtmosphericScattering(daylight, storm = 0) {
  const d = Math.max(0, Math.min(1, Number(daylight) || 0));
  const s = Math.max(0, Math.min(1, Number(storm) || 0));
  const twilight = Math.sin(d * Math.PI); // peaks at dawn/dusk
  const zenith = new T.Color("#0e1f3a").lerp(new T.Color("#5ca8dc"), d);
  const horizon = new T.Color("#1f3048")
    .lerp(new T.Color("#df9b6c"), twilight * 0.55)
    .lerp(new T.Color("#b8dced"), d * 0.72)
    .lerp(new T.Color("#6b7f8d"), s * 0.45);
  const sunColor = new T.Color("#88a8e6")
    .lerp(new T.Color("#ffbe7a"), twilight * 0.65)
    .lerp(new T.Color("#fff4dc"), d * 0.8);
  const fogDensity = 0.0042 + (1 - d) * 0.0028 + s * 0.0026;
  return { zenith, horizon, sunColor, fogDensity, twilight };
}

/**
 * Scene-wide graphics upgrade director:
 *  - Procedural textures, displacement, texture splatting, worn-down PBR materials
 *  - Soft shadows, water caustics, planar reflection pass, atmospheric scattering
 *  - Alpha-masked foliage, terrain-conformal decal projection, bioluminescence
 */
export class WorldGraphicsDirector {
  /**
   * @param {object} [options]
   * @param {any} [options.game]
   * @param {number} [options.maxDecals]
   */
  constructor({ game, maxDecals = MAX_DECALS } = {}) {
    this.game = game;
    this.maxDecals = Math.max(4, maxDecals);
    this.installed = false;
    this.disposed = false;
    this.time = 0;
    this.daylight = 0.75;
    this.storm = 0;
    /** @type {any[]} */
    this.textures = [];
    /** @type {any[]} */
    this.decals = [];
    this.decalCursor = 0;
    /** @type {Array<{ mesh: any, baseIntensity: number, phase: number, freq: number }>} */
    this.biolumNodes = [];
    /** @type {Array<() => void>} */
    this.restorers = [];
    /** @type {any} */
    this.group = new T.Group();
    this.group.name = "ZEK_WORLD_GRAPHICS";
    /** @type {any} */
    this.causticMesh = null;
    /** @type {any} */
    this.causticTex = null;
    /** @type {any} */
    this.planarReflection = null;
    this.rafId = 0;
    this.lastTick = 0;
    this._onImpact = (/** @type {any} */ ev) => {
      const p = ev?.detail?.position ?? ev?.detail;
      if (p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.z))) {
        this.projectDecal(Number(p.x), Number(p.z), {
          radius: Number(ev?.detail?.radius) || 1.15,
          kind: ev?.detail?.kind || "scorch",
        });
      }
    };
  }

  install() {
    if (this.installed || this.disposed || !this.game?.scene) return this;
    this.installed = true;

    const seed = Number(this.game.terrain?.seed ?? 1337) || 1337;
    const terrainDetail = createTerrainDetailTexture(128, seed + 1);
    const wornMetal = createWornMetalTexture(128, seed + 2);
    const displacementTex = createHeightDisplacementTexture(128, seed + 3);
    const splatTex = createSplatWeightTexture(128, seed + 4);
    const causticTex = createCausticTexture(128, seed + 5);
    const alphaMask = createFoliageAlphaMask(64, seed + 6);
    const scorchDecal = createDecalScorchTexture(64, seed + 7);
    this.textures.push(terrainDetail, wornMetal, displacementTex, splatTex, causticTex, alphaMask, scorchDecal);
    this.causticTex = causticTex;
    this.scorchDecalTex = scorchDecal;
    this.wornMetalTex = wornMetal;
    this.alphaMaskTex = alphaMask;

    this._configureSoftShadows();
    this._upgradeTerrainAndWater(terrainDetail, displacementTex, splatTex, causticTex);
    this._setupPlanarReflection();
    this._upgradeSceneMaterials(wornMetal, alphaMask);
    this._spawnBioluminescence(seed);

    this.game.scene.add(this.group);
    globalThis.window?.addEventListener?.("zeknova:combat-impact", this._onImpact);
    globalThis.window?.addEventListener?.("zeknova:explosion", this._onImpact);

    this.lastTick = globalThis.performance?.now?.() ?? Date.now();
    const loop = (now) => {
      if (this.disposed) return;
      const dt = Math.min(0.1, Math.max(0, (now - this.lastTick) / 1000));
      this.lastTick = now;
      if (!this.game.paused && !globalThis.document?.hidden) {
        this.update(dt);
      }
      if (typeof globalThis.requestAnimationFrame === "function") {
        this.rafId = globalThis.requestAnimationFrame(loop);
      }
    };
    if (typeof globalThis.requestAnimationFrame === "function") {
      this.rafId = globalThis.requestAnimationFrame(loop);
    }

    globalThis.ZekNovaWorldGraphics = Object.freeze({
      director: this,
      projectDecal: (x, z, opts) => this.projectDecal(x, z, opts),
      status: () => this.status(),
    });
    return this;
  }

  _configureSoftShadows() {
    const renderer = this.game.renderer;
    if (renderer?.shadowMap) {
      const prevEnabled = renderer.shadowMap.enabled;
      const prevType = renderer.shadowMap.type;
      renderer.shadowMap.enabled = true;
      if (typeof T.PCFSoftShadowMap !== "undefined") {
        renderer.shadowMap.type = T.PCFSoftShadowMap;
      }
      this.restorers.push(() => {
        renderer.shadowMap.enabled = prevEnabled;
        renderer.shadowMap.type = prevType;
      });
    }
    const highQuality = this.game.graphicsQuality !== "low";
    const mapSize = highQuality ? 2048 : 1024;
    for (const child of this.game.scene.children ?? []) {
      if (child?.isDirectionalLight && child.castShadow && child.shadow) {
        const s = child.shadow;
        const prev = { radius: s.radius, bias: s.bias, normalBias: s.normalBias, w: s.mapSize?.x, h: s.mapSize?.y };
        s.radius = 2.6;
        s.bias = -0.0004;
        s.normalBias = 0.025;
        if (s.mapSize?.set) s.mapSize.set(mapSize, mapSize);
        this.restorers.push(() => {
          s.radius = prev.radius;
          s.bias = prev.bias;
          s.normalBias = prev.normalBias;
          if (prev.w && prev.h && s.mapSize?.set) s.mapSize.set(prev.w, prev.h);
        });
      }
    }
  }

  _upgradeTerrainAndWater(terrainDetail, displacementTex, splatTex, causticTex) {
    const terrain = this.game.terrain;
    const groundMat = terrain?.mesh?.material;
    if (groundMat) {
      const prev = {
        displacementMap: groundMat.displacementMap,
        displacementScale: groundMat.displacementScale,
        displacementBias: groundMat.displacementBias,
        roughnessMap: groundMat.roughnessMap,
        detailMap: groundMat.userData?.zkSplatMap,
      };
      if (!groundMat.map) groundMat.map = terrainDetail;
      if (!groundMat.displacementMap) {
        groundMat.displacementMap = displacementTex;
        groundMat.displacementScale = 0.14;
        groundMat.displacementBias = -0.05;
      }
      if (!groundMat.roughnessMap) groundMat.roughnessMap = displacementTex;
      groundMat.userData = { ...(groundMat.userData ?? {}), zkSplatMap: splatTex, zkPbrUpgraded: true };
      groundMat.needsUpdate = true;
      this.restorers.push(() => {
        groundMat.displacementMap = prev.displacementMap;
        groundMat.displacementScale = prev.displacementScale;
        groundMat.displacementBias = prev.displacementBias;
        groundMat.roughnessMap = prev.roughnessMap;
        if (groundMat.userData) groundMat.userData.zkSplatMap = prev.detailMap;
        groundMat.needsUpdate = true;
      });
    }

    const water = terrain?.water;
    const waterMat = water?.material;
    if (waterMat) {
      const prev = {
        roughness: waterMat.roughness,
        metalness: waterMat.metalness,
        envMapIntensity: waterMat.envMapIntensity,
      };
      waterMat.roughness = Math.min(Number(waterMat.roughness ?? 0.2), 0.14);
      waterMat.metalness = Math.max(Number(waterMat.metalness ?? 0.15), 0.24);
      if ("clearcoat" in waterMat) waterMat.clearcoat = 0.85;
      waterMat.envMapIntensity = Math.max(Number(waterMat.envMapIntensity ?? 0.4), 0.68);
      waterMat.needsUpdate = true;
      this.restorers.push(() => {
        waterMat.roughness = prev.roughness;
        waterMat.metalness = prev.metalness;
        waterMat.envMapIntensity = prev.envMapIntensity;
        waterMat.needsUpdate = true;
      });

      // Caustic projection plane just beneath the water surface.
      causticTex.repeat.set(22, 22);
      const size = Number(terrain.worldSize ?? 180) * 1.05;
      const geo = new T.PlaneGeometry(size, size, 1, 1);
      geo.rotateX(-Math.PI / 2);
      const mat = new T.MeshBasicMaterial({
        map: causticTex,
        transparent: true,
        opacity: 0.36,
        blending: T.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new T.Mesh(geo, mat);
      mesh.name = "WaterCausticsOverlay";
      mesh.position.y = Number(water.position?.y ?? 0) - 0.04;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.causticMesh = mesh;
    }
  }

  _setupPlanarReflection() {
    const renderer = this.game.renderer;
    const water = this.game.terrain?.water;
    if (!renderer?.isWebGLRenderer || !water || this.game.graphicsQuality === "low") {
      return;
    }
    if (typeof T.WebGLRenderTarget !== "function" || typeof T.PerspectiveCamera !== "function") {
      return;
    }
    const target = new T.WebGLRenderTarget(512, 512);
    const mirrorCam = new T.PerspectiveCamera();
    const waterY = Number(water.position?.y ?? 0);
    this.planarReflection = {
      target,
      mirrorCam,
      waterY,
      render: (scene, camera) => {
        if (!scene || !camera || this.disposed) return;
        mirrorCam.copy(camera);
        mirrorCam.position.y = 2 * waterY - camera.position.y;
        mirrorCam.rotation.x = -camera.rotation.x;
        mirrorCam.rotation.z = -camera.rotation.z;
        mirrorCam.updateMatrixWorld();
        const prevTarget = renderer.getRenderTarget?.() ?? null;
        const prevWaterVis = water.visible;
        water.visible = false;
        try {
          renderer.setRenderTarget(target);
          renderer.render(scene, mirrorCam);
        } finally {
          water.visible = prevWaterVis;
          renderer.setRenderTarget(prevTarget);
        }
      },
      dispose: () => target.dispose(),
    };
    if (water.material) {
      water.material.userData = { ...(water.material.userData ?? {}), zkPlanarReflection: target.texture };
    }
  }

  _upgradeSceneMaterials(wornMetal, alphaMask) {
    let idx = 0;
    this.game.scene.traverse?.((obj) => {
      if (!obj?.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat || mat.userData?.zkGraphicsTouched) continue;
        mat.userData = { ...(mat.userData ?? {}), zkGraphicsTouched: true };
        const name = String(obj.name ?? mat.name ?? "").toLowerCase();

        // Deterministic color variation on static rocks/props.
        if ((name.includes("rock") || name.includes("stone") || name.includes("prop")) && mat.color?.offsetHSL) {
          const jitter = (hashUnit(idx + 19) - 0.5) * 0.04;
          mat.color.offsetHSL(jitter * 0.3, jitter * 0.5, jitter);
        }

        // Worn-down metal/stone roughness map on structural and rock PBR materials.
        if ((mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial) && !mat.roughnessMap && (name.includes("rock") || name.includes("wall") || name.includes("metal") || name.includes("hull"))) {
          mat.roughnessMap = wornMetal;
          mat.needsUpdate = true;
        }

        // Alpha masks on understory/foliage leaf cards.
        if ((name.includes("leaf") || name.includes("foliage") || name.includes("frond") || name.includes("fern")) && !mat.alphaMap && mat.transparent) {
          mat.alphaMap = alphaMask;
          mat.alphaTest = Math.max(Number(mat.alphaTest ?? 0), 0.35);
          mat.needsUpdate = true;
        }
        idx++;
      }
    });
  }

  _spawnBioluminescence(seed) {
    const terrain = this.game.terrain;
    if (!terrain?.heightAt) return;
    const geo = new T.SphereGeometry(0.11, 8, 6);
    const anchors = [
      // Forest AO bioluminescent spores
      [-74, -18, 0x5df1c4], [-68, 12, 0x72fff0], [-61, -24, 0x8ef59b], [-58, 22, 0x5df1c4],
      [-79, 5, 0x62e8d8], [-64, -6, 0x9ef7b0],
      // Wetlands AO bioluminescent flora
      [58, -14, 0x3bf0e4], [66, 16, 0x75efc7], [73, -22, 0x4ae0ff], [78, 9, 0x66ffcf],
      [62, 24, 0x3bf0e4], [82, -8, 0x75efc7],
    ];
    for (let i = 0; i < anchors.length; i++) {
      const [x, z, hex] = anchors[i];
      if (terrain.isWaterAt?.(x, z, 0.25)) continue;
      const y = Number(terrain.heightAt(x, z)) + 0.14;
      const mat = new T.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 0.25,
        roughness: 0.35,
        metalness: 0.05,
      });
      const mesh = new T.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.scale.setScalar(0.85 + hashUnit(seed + i * 31) * 0.65);
      mesh.name = "BioluminescentFlora";
      this.group.add(mesh);
      this.biolumNodes.push({
        mesh,
        baseIntensity: 0.9 + hashUnit(seed + i * 17) * 0.7,
        phase: hashUnit(seed + i * 43) * Math.PI * 2,
        freq: 1.4 + hashUnit(seed + i * 59) * 1.2,
      });
    }
    this.biolumGeo = geo;
  }

  /**
   * Projects a terrain-conformal scorch or wear decal onto the ground surface.
   * @param {number} x
   * @param {number} z
   * @param {{ radius?: number, kind?: string }} [options]
   */
  projectDecal(x, z, { radius = 1.15, kind = "scorch" } = {}) {
    if (this.disposed || !this.scorchDecalTex) return null;
    const terrain = this.game.terrain;
    const y = Number(terrain?.heightAt?.(x, z) ?? 0) + 0.04;
    // Estimate terrain surface normal via finite differences for slope alignment.
    const eps = 0.4;
    const hx1 = Number(terrain?.heightAt?.(x + eps, z) ?? y);
    const hx0 = Number(terrain?.heightAt?.(x - eps, z) ?? y);
    const hz1 = Number(terrain?.heightAt?.(x, z + eps) ?? y);
    const hz0 = Number(terrain?.heightAt?.(x, z - eps) ?? y);
    const normal = new T.Vector3(hx0 - hx1, 2 * eps, hz0 - hz1).normalize();

    let mesh;
    if (this.decals.length >= this.maxDecals) {
      mesh = this.decals[this.decalCursor % this.maxDecals];
      this.decalCursor++;
    } else {
      const geo = new T.PlaneGeometry(1, 1);
      geo.rotateX(-Math.PI / 2);
      const mat = new T.MeshBasicMaterial({
        map: this.scorchDecalTex,
        transparent: true,
        opacity: kind === "wear" ? 0.45 : 0.78,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      mesh = new T.Mesh(geo, mat);
      mesh.name = "ProjectedDecal";
      this.decals.push(mesh);
      this.group.add(mesh);
    }

    const r = Math.max(0.35, Math.min(6, Number(radius) || 1.15)) * 2;
    mesh.position.set(x, y, z);
    mesh.scale.set(r, 1, r);
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), normal);
    mesh.visible = true;
    return mesh;
  }

  update(dt) {
    if (this.disposed) return;
    this.time += dt;

    // 1. Animate water caustics.
    if (this.causticTex) {
      this.causticTex.offset.set((this.time * 0.032) % 1, (this.time * 0.021) % 1);
    }
    const seconds = Date.now() / 1000;
    const day = (seconds / 1140) % 1;
    const daylight = Math.max(0, Math.min(1, (1 - Math.cos(day * Math.PI * 2)) * 0.67));
    this.daylight = daylight;

    if (this.causticMesh?.material) {
      this.causticMesh.material.opacity = 0.14 + daylight * 0.3;
    }

    // 2. Atmospheric scattering on fog.
    const scatter = computeAtmosphericScattering(daylight, this.storm);
    if (this.game.scene?.fog) {
      this.game.scene.fog.color.lerp(scatter.horizon, Math.min(1, dt * 1.5));
    }

    // 3. Bioluminescence intensifies at dusk/night (daylight < 0.68).
    const nightFactor = Math.max(0.15, Math.min(1, 1 - daylight * 0.85));
    for (const node of this.biolumNodes) {
      const pulse = 0.65 + 0.35 * Math.sin(this.time * node.freq + node.phase);
      node.mesh.material.emissiveIntensity = node.baseIntensity * nightFactor * pulse;
    }
  }

  status() {
    return Object.freeze({
      installed: this.installed,
      disposed: this.disposed,
      textures: this.textures.length,
      decals: this.decals.length,
      biolumNodes: this.biolumNodes.length,
      planarReflection: Boolean(this.planarReflection),
      caustics: Boolean(this.causticMesh),
      daylight: Number(this.daylight.toFixed(3)),
    });
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId && typeof globalThis.cancelAnimationFrame === "function") {
      globalThis.cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    globalThis.window?.removeEventListener?.("zeknova:combat-impact", this._onImpact);
    globalThis.window?.removeEventListener?.("zeknova:explosion", this._onImpact);

    for (const restore of this.restorers.splice(0).reverse()) {
      try { restore(); } catch {}
    }
    this.planarReflection?.dispose?.();
    this.planarReflection = null;

    if (this.causticMesh) {
      this.causticMesh.geometry?.dispose?.();
      this.causticMesh.material?.dispose?.();
      this.causticMesh = null;
    }
    for (const decal of this.decals.splice(0)) {
      decal.geometry?.dispose?.();
      decal.material?.dispose?.();
    }
    for (const node of this.biolumNodes.splice(0)) {
      node.mesh.material?.dispose?.();
    }
    this.biolumGeo?.dispose?.();
    for (const tex of this.textures.splice(0)) {
      tex.dispose?.();
    }
    this.group.removeFromParent();
    if (globalThis.ZekNovaWorldGraphics?.director === this) {
      delete globalThis.ZekNovaWorldGraphics;
    }
  }
}
