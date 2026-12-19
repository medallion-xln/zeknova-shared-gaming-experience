import assert from 'node:assert/strict';
import { setImmediate as flush } from 'node:timers/promises';
import { Picasso, PICASSO_THEMES } from '../src/game/Picasso.js';
import { samplePalette, isPalette } from '../src/game/PicassoDiffusion.js';
import { rampTables } from '../src/game/PicassoRuntimeStyleCompiler.js';
import { VisualThemeManager } from '../src/game/VisualThemeManager.js';
import { BIOMES } from '../src/world/Biomes.js';

const unique = new Set();
for (const theme of PICASSO_THEMES.slice(1)) {
  for (const {id} of BIOMES) {
    const ramp = samplePalette(theme,id);
    assert.ok(isPalette(ramp));
    assert.deepEqual(samplePalette(theme,id),ramp);
    unique.add(JSON.stringify(ramp));
    const luminance = ramp.colors.map(([r,g,b])=>.213*r+.715*g+.072*b);
    assert.ok(luminance.every((y,i)=>!i || y > luminance[i-1]),theme+' '+id);
    for (const table of rampTables(ramp.colors,4)) {
      const values = table.split(' ').map(Number);
      assert.equal(values.length,97);
      assert.ok(values.every(v=>v >= 0 && v <= 1));
    }
  }
}
assert.equal(unique.size,25);
assert.equal(samplePalette('zeknova','forest'),null);
const first = await Picasso.prepareTheme('anime',{biome:'arctic'});
const second = await Picasso.prepareTheme('anime',{biome:'arctic',mission:3});
assert.equal(first.assets,second.assets);
assert.ok(Object.isFrozen(first.assets[0].colors[0]));
assert.notEqual(first.profile,second.profile);

let attempts = 0;
Picasso.configureDiffusion({generateStyleTarget() {
  attempts++;
  return attempts === 1 ? [{kind:'palette',colors:[[999]]}] : first.assets;
}});
assert.match((await Picasso.prepareTheme('anime')).fallbackReason,/Invalid palette/);
await Promise.all([Picasso.prepareTheme('anime'),Picasso.prepareTheme('anime')]);
assert.equal(attempts,2);
Picasso.configureDiffusion({generateStyleTarget:()=>new Promise(()=>{})});
assert.match((await Picasso.prepareTheme('anime',{}, {timeoutMs:5})).fallbackReason,/budget/);
const controller = new AbortController();
const cancelled = Picasso.prepareTheme('cartoon',{}, {signal:controller.signal});
controller.abort();
assert.match((await cancelled).fallbackReason,/cancelled/);

const game = {player:{group:{position:{x:0}}}};
const manager = new VisualThemeManager({game}).init();
const pending = new Map();
Picasso.configureDiffusion({generateStyleTarget:({profile})=>new Promise(resolve=>pending.set(profile.id,resolve))});
manager.setTheme('cinematic');
manager.setTheme('anime');
await flush();
pending.get('anime')(first.assets);
await flush();
manager.setPaletteMix(.35);
manager.setAdaptiveQuality('Balanced',{postScale:.8});
pending.get('cinematic')([samplePalette('cinematic','highlands')]);
await flush();
assert.deepEqual(manager.runtimeCompiler.palette,first.assets[0].colors);
assert.equal(manager.runtimeCompiler.paletteMix,.35);
manager.setTheme('cartoon');
await flush();
manager.reset();
pending.get('cartoon')([samplePalette('cartoon','forest')]);
await flush();
assert.equal(manager.runtimeCompiler.palette,null);
assert.equal(manager.paletteReport().colors,null);

Picasso.configureDiffusion();
manager.setTheme('alien_dream');
await flush();
assert.equal(manager.paletteReport().biome,'highlands');
game.player.group.position.x = 72;
await manager.refreshBiome();
assert.equal(manager.paletteReport().biome,'wetlands');
assert.deepEqual(manager.runtimeCompiler.palette,samplePalette('alien_dream','wetlands').colors);
assert.equal(Picasso.cacheStats().preparedAssets,2);
manager.setTheme('zeknova');
await flush();
assert.equal(manager.paletteReport().source,'native');
assert.equal(manager.runtimeCompiler.palette,null);
manager.reset();
console.log('Picasso local diffusion, palette cache, regional refresh and asynchronous switches passed.');
