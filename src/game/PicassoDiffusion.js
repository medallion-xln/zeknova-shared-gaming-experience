/** Conditional DDIM over a seven-stop RGB ramp. No images leave the renderer. */
import model from './PicassoWeights.js';

const layers = model.layers.map(({weights,scale,bias}) => ({
  matrix: Float32Array.from(weights, w => w * scale), bias,
}));

function denoise(x, cosine, sine, conditions) {
  let input = [...x, cosine, sine, ...conditions];
  for (const {matrix,bias} of layers) {
    const output = new Float32Array(bias.length);
    let offset = 0;
    for (let j = 0; j < output.length; j++) {
      let sum = bias[j];
      for (let k = 0; k < input.length; k++) sum += matrix[offset++] * input[k];
      output[j] = output.length === 21 ? sum : sum / (1 + Math.exp(-sum));
    }
    input = output;
  }
  return input;
}

export function samplePalette(theme, biome) {
  if (!model.styles.includes(theme)) return null;
  if (!model.biomes.includes(biome)) biome = 'highlands';
  const conditions = [...model.styles.map(id => Number(theme === id)), ...model.biomes.map(id => Number(biome === id))];
  // Common Gaussian starting noise keeps the lighting coherent across biome borders.
  let seed = 7291;
  const uniform = () => ((seed = Math.imul(1664525,seed) + 1013904223 >>> 0) + .5) / 4294967296;
  const x = Float32Array.from({length:21}, () => Math.sqrt(-2*Math.log(uniform())) * Math.cos(2*Math.PI*uniform()));
  const step = Math.PI / 24;
  for (let t = 12; t > 0; t--) {
    const a = Math.cos(t*step), b = Math.sin(t*step);
    const clean = denoise(x, a, b, conditions);
    for (let i = 0; i < x.length; i++) {
      const noise = (x[i] - a * clean[i]) / b;
      x[i] = Math.cos((t-1)*step) * clean[i] + Math.sin((t-1)*step) * noise;
    }
  }
  const colors = Array.from({length:7}, (_,i) => Array.from(x.subarray(i*3,i*3+3),
    residual => Math.round(255 * Math.min(1,Math.max(0,(i + residual)/6)))));
  return {kind:'palette', colors};
}

export function isPalette(asset) {
  return asset?.kind === 'palette' && Array.isArray(asset.colors) && asset.colors.length === 7 &&
    Array.from(asset.colors).every(row => Array.isArray(row) && row.length === 3 &&
      Array.from(row).every(v => Number.isInteger(v) && v >= 0 && v <= 255));
}

export const localDiffusion = {
  generateStyleTarget({profile,sceneContext}) {
    const palette = samplePalette(profile.id,sceneContext.biome);
    return palette ? [palette] : [];
  },
};
