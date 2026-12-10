const TAU = Math.PI * 2;
const directions = Array.from({ length: 16 }, (_, i) => {
  const bearing = TAU * (i * .61803398875 % 1);
  // Low rays resolve shelter at the base of cliffs. Higher rays preserve the
  // contribution of the open sky to the same point.
  const rise = [.13, .22, .36, .58][i % 4];
  return [Math.cos(bearing), Math.sin(bearing), rise];
});

export function traceTerrainLight({ heights, gridSize, worldSize, resolution = 192 }) {
  const horizon = worldSize / 2;
  const step = worldSize / (gridSize - 1);
  const occlusion = new Uint8Array(resolution * resolution * 4);
  const irradiance = new Uint8Array(occlusion.length);
  let minimum = 255, maximum = 0;
  function sample(x, z) {
    const gx = (x + horizon) / step, gz = (z + horizon) / step;
    const lx = Math.min(gridSize - 2, Math.floor(gx)), lz = Math.min(gridSize - 2, Math.floor(gz));
    const index = lz * gridSize + lx;
    const fx = gx - lx, fz = gz - lz;
    const a = heights[index] + (heights[index + 1] - heights[index]) * fx;
    const b = heights[index + gridSize] + (heights[index + gridSize + 1] - heights[index + gridSize]) * fx;
    return a + (b - a) * fz;
  }
  for (let row = 0; row < resolution; row++) {
    // PlaneGeometry v=1 is the north edge after rotation onto the X/Z plane.
    const z = horizon - (row + .5) * worldSize / resolution;
    for (let column = 0; column < resolution; column++) {
      const x = (column + .5) * worldSize / resolution - horizon;
      const y = sample(x, z) + .23;
      let visible = 0;
      for (const [dx, dz, rise] of directions) {
        let hit = false;
        for (let distance = step; distance < 34; distance += Math.max(step * .78, distance * .17)) {
          const px = x + dx * distance, pz = z + dz * distance;
          if (Math.abs(px) >= horizon || Math.abs(pz) >= horizon) break;
          if (sample(px, pz) > y + rise * distance) {
            hit = true;
            break;
          }
        }
        if (!hit) visible++;
      }
      const sky = visible / directions.length;
      const ambient = Math.round(255 * (.36 + .64 * sky));
      minimum = Math.min(minimum, ambient);
      maximum = Math.max(maximum, ambient);
      const index = 4 * (row * resolution + column);
      occlusion.set([ambient, ambient, ambient, 255], index);
      irradiance.set([
        Math.round(38 + 81 * sky),
        Math.round(32 + 101 * sky),
        Math.round(27 + 124 * sky),
        255,
      ], index);
    }
  }
  return { occlusion, irradiance, resolution, minimum, maximum, rays: resolution ** 2 * directions.length };
}
