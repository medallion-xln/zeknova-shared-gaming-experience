# Picasso Visual Diffuser Expert

Open **Pause → Picasso** to preview ZekNova Default, Anime, Cartoon, Cinematic, Ultra Realistic, or Alien Dream. **Palette strength** blends the generated colors into the selected style. At 0% the style retains its lighting and materials. At 100% the blend reaches the style's designed maximum so some original surface color remains visible. **ZekNova Default** bypasses diffusion. **Resume game** returns to play.

The browser saves the style and strength locally as `zeknova.visualTheme.v1` and `zeknova.picasso.paletteMix.v1`. Campaign resets preserve both preferences.

## Runtime architecture

The Sentinel visual router passes a style request to Picasso. The manager immediately applies its immutable profile to Three.js materials, fog, exposure, shading and post-processing. A separate local model generates a seven-stop RGB palette for the style and biome. An SVG filter on the world canvas maps luminance through that ramp on both WebGPU and WebGL2. The HTML interface stays outside the filter.

The local model uses a 12-step deterministic DDIM sampler. It generates palettes only. It does not synthesize frames or textures, read back pixels, or send player data to a server. The manager checks the region every 1.2 seconds during play. A region change requests a palette without traversing the scene again. Repeated requests share cached results. A generation counter discards stale completions after a switch or disposal.

### Model and adapters

- `scripts/train-picasso.py` contains the authored color ramps and synthetic lighting variations for five styles and five biomes. Run `python3 scripts/train-picasso.py` with CPU PyTorch installed to regenerate `src/game/PicassoWeights.js`. The browser loads the bundled quantized weights directly.
- `Picasso.configureDiffusion(adapter)` accepts an object with `generateStyleTarget({profile, sceneContext, signal})`. Return an array, or a promise for one, containing `{kind: "palette", colors: [[r,g,b], ...]}` with exactly seven RGB triples of integers from 0 to 255, ordered darkest to lightest.
- `Picasso.configureDiffusion(null)` disables the model. `Picasso.configureDiffusion()` restores it. Adapter changes clear the palette cache. Reapply a style to request a fresh palette.
- Missing, invalid, rejected, cancelled or timed-out responses leave the base profile in place. The default asynchronous deadline is 1.8 seconds. Pass `signal` or `timeoutMs` to `Picasso.prepareTheme(theme, context, options)` for an independent request.
- `ZekNovaVisualThemeManager.paletteReport()` exposes the current source, region, colors and mix. The panel listens for `zeknova:picasso-palette` updates.

## Authority contract

All `can*` fields in `PICASSO_AUTHORITY` are permanently `false` at R0, including gameplay dispatch, world mutation, missions, physics, collision, combat outcomes, saves, economy, and multiplayer synchronization. `SentinelExpertRouter` only accepts:

- `visual_style`
- `diffusion`
- `material_generation`
- `environment_art`
- `vfx_design`
- `gaussian_splat`

Combat strategy, mission progression, NPC control, world mutation, physics, collision, economy, saves, and multiplayer synchronization return no route. A future authority increase requires a separate gate and must not modify this R0 expert in place.

## Themes and vertical slice

Scene traversal identifies and styles player meshes, settlement meshes, the Drowned Tremor arena, Spore Cantor projectiles, and Sentinel Prime electrical effects. Dynamic content can request a non-frame-based refresh by dispatching `zeknova:visual-refresh`. Theme changes emit `zeknova:visual-theme-changed` with immutable material, VFX, and environment profiles for renderer subsystems.

## Gaussian splats

`VisualThemeManager.splatLayer` is a dedicated Three.js `Group`. Every layer and child is marked `zkVisualOnly`, `sceneryOnly`, `authoritativeGeometry:false`, and `collisionEnabled:false`. Splats may depict distant scenery, structures, vegetation, atmosphere, or boss-arena dressing. Canonical Three.js meshes remain the only collision/world geometry.

## Performance and compatibility

- Profiles and prepared style targets are cached by deterministic theme/context keys.
- Existing materials are updated only on theme selection or explicit visual refresh.
- No per-frame diffusion or theme traversal is installed.
- Particle caps are 90 (Anime), 120 (Default), and 160 (Cinematic).
- Cinematic splats are capped at two layers.
- WebGPU is detected when present and WebGL2 remains the fallback.
- `measureFrameBudget()` measures browser FPS, JS heap when exposed, and renderer geometry/texture counts.

## Verification

Run `npm run test:picasso` for the model, cache, cancellation, fallback, switch ordering, visual authority, readability and 300-switch stress checks. The headless stress test measures synchronous profile application over 250 materials. Its limits are 5 ms average switch time and 32 MB heap growth. It does not measure browser FPS.

Run `npm run test:picasso:browser` and `npm run test:picasso:browser -- --webgl` with PHP and Playwright Chromium available. Each launch uses isolated campaign data, reports the actual backend and writes screenshots under the printed temporary directory. For device-specific measurements use `ZekNovaVisualThemeManager.measureFrameBudget({durationMs:3000})` during gameplay.
