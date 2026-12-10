export const TERRAIN3D_SCHEMA = 'zeknova.terrain3d-r16.v1';
const MAX_SIDE = 513;
const MAX_HEIGHT = 80;

export function decodeTerrain3DHeightmap(map) {
  const { width, height, origin, spacing, minHeight, maxHeight, data } = map ?? {};
  const size = dimension => Number.isInteger(dimension) && dimension >= 2 && dimension <= MAX_SIDE;
  if (map?.schema !== TERRAIN3D_SCHEMA || !size(width) || !size(height) ||
      !Array.isArray(origin) || origin.length !== 2 || origin.some(value => !Number.isFinite(value) || Math.abs(value) > 320) ||
      !Number.isFinite(spacing) || spacing < .25 || spacing > 8 ||
      !Number.isFinite(minHeight) || !Number.isFinite(maxHeight) ||
      minHeight < -MAX_HEIGHT || maxHeight > MAX_HEIGHT || maxHeight <= minHeight ||
      typeof data !== 'string' || data.length !== Math.ceil(width * height * 2 / 3) * 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
    throw new Error('Invalid Terrain3D heightmap metadata.');
  }
  let bytes;
  try { bytes = atob(data); } catch { throw new Error('Invalid R16 heightmap encoding.'); }
  if (bytes.length !== width * height * 2) throw new Error('R16 file size does not match its dimensions.');
  const levels = new Uint16Array(width * height);
  for (let i = 0; i < levels.length; i++) levels[i] = bytes.charCodeAt(i * 2) | bytes.charCodeAt(i * 2 + 1) << 8;
  const [originX, originZ] = origin;
  const elevation = (x, z) => minHeight + levels[z * width + x] * (maxHeight - minHeight) / 65535;
  return (x, z, fallback) => {
    const u = (x - originX) / spacing, v = (z - originZ) / spacing;
    if (u < 0 || u > width - 1 || v < 0 || v > height - 1) return fallback;
    const ix = Math.min(Math.floor(u), width - 2), iz = Math.min(Math.floor(v), height - 2);
    const tx = u - ix, tz = v - iz;
    const north = elevation(ix, iz) * (1 - tx) + elevation(ix + 1, iz) * tx;
    const south = elevation(ix, iz + 1) * (1 - tx) + elevation(ix + 1, iz + 1) * tx;
    const weight = Math.min(1, Math.min(u, v, width - 1 - u, height - 1 - v) / 3);
    return fallback * (1 - weight) + (north * (1 - tz) + south * tz) * weight;
  };
}

export function createTerrain3DHeightmap(bytes, metadata) {
  // Chunk the conversion so a legitimate 513×513 export cannot overflow
  // the argument stack before validation.
  if (bytes.length > MAX_SIDE * MAX_SIDE * 2) throw new Error('Terrain3D exports may contain up to 513 by 513 samples.');
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  const map = { schema: TERRAIN3D_SCHEMA, ...metadata, data: btoa(binary) };
  decodeTerrain3DHeightmap(map);
  return map;
}

export function applyTerrain3DHeightmap(terrain, sample) {
  const { heightGrid, heightGridSize: size, heightGridStep: step, worldSize, mesh } = terrain;
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const at = row * size + column;
      heightGrid[at] = sample(column * step - worldSize / 2, row * step - worldSize / 2, heightGrid[at]);
    }
  }
  const { geometry } = mesh;
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) position.setY(i, terrain.heightAt(position.getX(i), position.getZ(i)));
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  terrain.navigationRevision = (terrain.navigationRevision ?? 0) + 1;
}
