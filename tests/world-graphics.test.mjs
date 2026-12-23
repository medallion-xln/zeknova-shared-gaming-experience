import test from "node:test";
import assert from "node:assert/strict";
import * as T from "../assets/vendor/three.module.min.js";
import {
  createTerrainDetailTexture,
  createWornMetalTexture,
  createHeightDisplacementTexture,
  createSplatWeightTexture,
  createCausticTexture,
  createFoliageAlphaMask,
  createDecalScorchTexture,
  createInteriorWindowTexture,
  fbm2D,
} from "../src/game/ProceduralTextures.js";
import { WorldGraphicsDirector, computeAtmosphericScattering } from "../src/game/WorldGraphicsDirector.js";

test("ProceduralTextures generates deterministic, valid textures for every rendering layer", () => {
  assert.equal(fbm2D(1.5, 2.5, 4, 99), fbm2D(1.5, 2.5, 4, 99));
  const factories = [
    createTerrainDetailTexture,
    createWornMetalTexture,
    createHeightDisplacementTexture,
    createSplatWeightTexture,
    createCausticTexture,
    createFoliageAlphaMask,
    createDecalScorchTexture,
    createInteriorWindowTexture,
  ];
  for (const make of factories) {
    const tex = make(32, 42);
    assert.equal(tex.isDataTexture, true);
    assert.equal(tex.image.width, 32);
    assert.equal(tex.image.height, 32);
    assert.equal(tex.image.data.length, 32 * 32 * 4);
    tex.dispose();
  }
});

test("computeAtmosphericScattering adapts sky, horizon, sun, and fog density across day/night/storm", () => {
  const noon = computeAtmosphericScattering(1, 0);
  const dusk = computeAtmosphericScattering(0.5, 0);
  const stormNight = computeAtmosphericScattering(0, 1);

  assert.ok(noon.fogDensity < stormNight.fogDensity);
  assert.ok(dusk.twilight > noon.twilight);
  assert.ok(noon.sunColor.r >= stormNight.sunColor.r);
});

test("WorldGraphicsDirector installs PBR, soft shadows, caustics, decals, bioluminescence, and disposes cleanly", () => {
  const scene = new T.Scene();
  scene.fog = new T.FogExp2(0x102030, 0.005);
  const dirLight = new T.DirectionalLight(0xffffff, 1);
  dirLight.castShadow = true;
  scene.add(dirLight);

  const groundMat = new T.MeshStandardMaterial({ color: 0x557755 });
  const ground = new T.Mesh(new T.PlaneGeometry(100, 100), groundMat);
  const waterMat = new T.MeshStandardMaterial({ color: 0x336688, roughness: 0.4, metalness: 0.05 });
  const water = new T.Mesh(new T.PlaneGeometry(100, 100), waterMat);
  water.position.y = -0.5;
  const rock = new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({ color: 0x888888 }));
  rock.name = "HighlandRockProp";
  const leaf = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshStandardMaterial({ color: 0x338833, transparent: true }));
  leaf.name = "ForestFoliageFrond";
  scene.add(ground, water, rock, leaf);

  const game = {
    scene,
    graphicsQuality: "high",
    renderer: { shadowMap: { enabled: false, type: 0 } },
    terrain: {
      seed: 77,
      worldSize: 180,
      mesh: ground,
      water,
      heightAt: (x, z) => Math.sin(x * 0.05) * 0.5 + Math.cos(z * 0.05) * 0.5,
      isWaterAt: () => false,
    },
  };

  const director = new WorldGraphicsDirector({ game, maxDecals: 4 }).install();
  const status = director.status();
  assert.equal(status.installed, true);
  assert.equal(status.caustics, true);
  assert.ok(status.biolumNodes > 0);
  assert.equal(game.renderer.shadowMap.enabled, true);
  assert.equal(dirLight.shadow.radius, 2.6);
  assert.ok(groundMat.displacementMap);
  assert.ok(groundMat.userData.zkSplatMap);
  assert.ok(rock.material.roughnessMap);
  assert.ok(leaf.material.alphaMap);
  assert.ok(waterMat.roughness <= 0.14);

  // Project 6 decals with maxDecals = 4 → bounded ring buffer.
  for (let i = 0; i < 6; i++) {
    const decal = director.projectDecal(i * 2, i * -2, { radius: 1.5, kind: "scorch" });
    assert.ok(decal);
  }
  assert.equal(director.status().decals, 4);

  director.update(0.016);
  director.dispose();
  director.dispose(); // idempotent

  assert.equal(director.status().disposed, true);
  assert.equal(game.renderer.shadowMap.enabled, false);
  assert.equal(groundMat.displacementMap, null);
  assert.equal(scene.getObjectByName("ZEK_WORLD_GRAPHICS"), undefined);
});
