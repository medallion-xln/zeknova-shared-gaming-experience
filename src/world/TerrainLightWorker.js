import { traceTerrainLight } from './TerrainLightBake.js';

self.onmessage = ({ data }) => {
  const bake = traceTerrainLight(data);
  self.postMessage(bake, [bake.occlusion.buffer, bake.irradiance.buffer]);
};
