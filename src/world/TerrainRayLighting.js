import { DataTexture, LinearFilter, NoColorSpace } from '../../assets/vendor/three.module.min.js';

function lightTexture(data, resolution) {
  const texture = new DataTexture(data, resolution, resolution);
  texture.colorSpace = NoColorSpace;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Bake skylight visibility in a worker. The live terrain mesh owns the result. */
export function installTerrainRayLighting(terrain) {
  if (!terrain.heightGrid || typeof Worker === 'undefined' ||
      new URLSearchParams(location.search).get('terrainLighting') === 'raster') return null;

  const material = terrain.mesh.material;
  const heights = terrain.heightGrid.slice();
  const original = {
    aoMap: material.aoMap, aoMapIntensity: material.aoMapIntensity,
    lightMap: material.lightMap, lightMapIntensity: material.lightMapIntensity,
  };
  const worker = new Worker(new URL('./TerrainLightWorker.js', import.meta.url), { type: 'module' });
  const textures = [];
  const result = {
    day: 1,
    update(daylight) {
      result.day = daylight;
      if (textures.length) material.lightMapIntensity = .07 + daylight * .29;
    },
    dispose() {
      worker.terminate();
      if (textures.length) {
        Object.assign(material, original);
        material.needsUpdate = true;
        for (const texture of textures) texture.dispose();
      }
      if (terrain.rayLighting === result) delete terrain.rayLighting;
    },
  };
  terrain.rayLighting = result;
  worker.onmessage = ({ data }) => {
    worker.terminate();
    if (terrain.mesh.material !== material) return;
    textures.push(lightTexture(data.occlusion, data.resolution), lightTexture(data.irradiance, data.resolution));
    [material.aoMap, material.lightMap] = textures;
    material.aoMapIntensity = .92;
    result.update(result.day);
    material.needsUpdate = true;
    result.bake = { rays: data.rays, minimum: data.minimum, maximum: data.maximum, resolution: data.resolution };
  };
  worker.onerror = () => {
    worker.terminate();
    console.warn('Terrain skylight bake unavailable. Using the existing terrain lighting.');
  };
  worker.postMessage({ heights, gridSize: terrain.heightGridSize, worldSize: terrain.worldSize }, [heights.buffer]);
  return result;
}
