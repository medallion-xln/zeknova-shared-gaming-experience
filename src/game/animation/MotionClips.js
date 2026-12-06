/** Keep the target's bind translations and scales when applying a source clip. */
export function rotationClip(clip) {
  if (!clip) return null;
  const safeClip = clip.clone();
  // Meshy exports scale keys on every bone. Cross-file walk/run clips can use
  // different bind scales, which makes a skinned model explode to giant size.
  // Bone translation is also authored in each source file's coordinate system;
  // applying those keys to another imported bind pose moves the mesh off camera.
  // Rotation keys retain the walk/run motion without the destructive offsets.
  safeClip.tracks = safeClip.tracks.filter((track) => (
    !track.name.endsWith('.scale')
    && !track.name.endsWith('.position')
  ));
  // Renormalize rotation keys. The separate `.anim.glb` clips are meshopt-quantized,
  // which stores quaternions as 16-bit integers; decoding them yields values that are
  // no longer unit length. A quaternion of length L scales the bone it drives by L^2,
  // and that compounds down the chain - measured on the Captain mech, 20 of 24 bones
  // decoded with |q| up to 1.51 and the rig inflated ~10x on sprint. Rotation tracks
  // are deliberately kept by the filter above, so this is the one place the corruption
  // survives. Normalizing here fixes every rig that loads a quantized clip.
  for (const track of safeClip.tracks) {
    if (!track.name.endsWith('.quaternion')) continue;
    // The glTF cubic quaternion interpolant normalizes its sampled value.
    // Its tangent vectors must retain their authored magnitudes.
    if (track.createInterpolant.isInterpolantFactoryMethodGLTFCubicSpline) continue;
    const values = track.values;
    for (let i = 0; i + 3 < values.length; i += 4) {
      const x = values[i], y = values[i + 1], z = values[i + 2], w = values[i + 3];
      const length = Math.sqrt(x * x + y * y + z * z + w * w);
      if (!Number.isFinite(length) || length < 1e-6) {
        values[i] = 0; values[i + 1] = 0; values[i + 2] = 0; values[i + 3] = 1;
        continue;
      }
      values[i] = x / length;
      values[i + 1] = y / length;
      values[i + 2] = z / length;
      values[i + 3] = w / length;
    }
  }
  return safeClip;
}

