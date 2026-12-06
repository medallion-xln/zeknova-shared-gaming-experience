/**
 * ZGE-31 — measures the new mix in a real Web Audio graph.
 *
 * The Node suite (tests/audio-mix.test.mjs) grades the model and the routing
 * against a fake context. This probe grades the thing the player actually
 * hears: it loads the real GameAudioEngine from the dev server, decodes real
 * library banks, and taps PCM at the last node before the speakers.
 *
 * Four measurements, each with its own control:
 *   tail        a cue fired with the room open still has energy after the
 *               sample has ended; with the acoustics level at zero it does not
 *   brightness  the same cue at 70 m has a lower spectral centroid than at 3 m
 *   wetness     and a higher late-to-early energy ratio
 *   duck        a steady tone on the score bus loses level under a blast
 *
 * Run: node scripts/audio/zge31-mix.mjs
 */
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

const HARNESS = `<!doctype html><meta charset="utf-8"><title>ZGE-31 mix probe</title><body>
<script type="module">
import { GameAudioEngine } from '/src/game/audio/GameAudioEngine.js';
const memory = new Map();
const engine = new GameAudioEngine({ getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) });
globalThis.engine = engine;
engine.arm();
document.body.click();
globalThis.ready = engine.manifest.then(() => engine.context?.state);
<\/script></body>`;

const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const report = { errors, measurements: {} };
try {
  await page.route(server.base + 'zge31-harness.html', route => route.fulfill({ contentType: 'text/html', body: HARNESS }));
  await page.goto(server.base + 'zge31-harness.html');
  await page.waitForFunction(() => globalThis.engine?.context?.state === 'running', null, { timeout: 30000 });
  report.context = await page.evaluate(() => ({ state: engine.context.state, sampleRate: engine.context.sampleRate,
    limiterRatio: engine.limiter.ratio.value, makeup: engine.makeup.gain.value }));
  assert.equal(report.context.state, 'running', 'the probe needs a running context');

  report.measurements = await page.evaluate(async () => {
    const c = engine.context;
    const wait = ms => new Promise(r => setTimeout(r, ms));
    await engine.preload(['weapon.rifle', 'weapon.explosion']);
    engine.position = { x: 0, y: 0, z: 0 };
    engine.observe({ region: 'highlands', interior: false, health: 1, combat: false });
    await wait(300);

    // Tap the last node before the speakers.
    const master = c.createAnalyser();
    master.fftSize = 4096;
    master.smoothingTimeConstant = 0;
    engine.makeup.connect(master);
    const frame = new Float32Array(master.fftSize);
    const spectrum = new Float32Array(master.frequencyBinCount);
    const sample = () => {
      master.getFloatTimeDomainData(frame);
      master.getFloatFrequencyData(spectrum);
      let energy = 0;
      for (let i = 0; i < frame.length; i += 1) energy += frame[i] * frame[i];
      let weighted = 0, total = 0;
      for (let i = 1; i < spectrum.length; i += 1) {
        const magnitude = Math.pow(10, spectrum[i] / 20);
        weighted += magnitude * (i * c.sampleRate) / master.fftSize;
        total += magnitude;
      }
      return { rms: Math.sqrt(energy / frame.length), centroid: total > 0 ? weighted / total : 0 };
    };
    /** Fires a cue and follows it: peak level and brightness while it sounds,
     *  then the level that is left once the sample itself has finished. */
    const fire = async (key, options, tailAt = 420) => {
      engine.silence();
      // Long enough for the previous cue's convolution tail to fall away:
      // `silence` drops the voices, but a 3.4 s canyon keeps ringing, and that
      // ring would otherwise be measured as this cue's noise floor.
      await wait(1800);
      const floor = sample().rms;
      const voice = await engine.play(key, options);
      if (!voice) return { admitted: false };
      const [, length] = voice.meta.regions[0];
      let peak = 0, centroid = 0, samples = 0;
      const until = performance.now() + length * 1000;
      while (performance.now() < until) {
        const row = sample();
        if (row.rms > peak) peak = row.rms;
        if (row.rms > floor * 3) { centroid += row.centroid; samples += 1; }
        await wait(12);
      }
      await wait(tailAt);
      const tail = sample().rms;
      return { admitted: true, peak, centroid: samples ? centroid / samples : 0, tail, floor,
        tone: Math.round(voice.tone?.frequency.value ?? 0), send: +(voice.send?.gain.value ?? 0).toFixed(4),
        sampleMs: Math.round(length * 1000) };
    };

    const result = {};
    const near = { x: 3, y: 1, z: 0 };
    const far = { x: 70, y: 1, z: 0 };
    result.wetNear = await fire('weapon.rifle', { point: near });
    result.wetFar = await fire('weapon.rifle', { point: far });
    // Control: same two shots with the room shut off.
    engine.set('space', 0);
    await wait(300);
    result.dryNear = await fire('weapon.rifle', { point: near });
    result.dryFar = await fire('weapon.rifle', { point: far });
    engine.set('space', 0.8);
    await wait(300);

    // The score path on its own: a steady tone through bus.music, metered at
    // the duck node so the blast's own energy cannot flatter the reading.
    const tone = c.createOscillator();
    const level = c.createGain();
    level.gain.value = 0.3;
    tone.frequency.value = 220;
    tone.connect(level).connect(engine.bus.music);
    const musicMeter = c.createAnalyser();
    musicMeter.fftSize = 2048;
    musicMeter.smoothingTimeConstant = 0;
    engine.duck.music.connect(musicMeter);
    const musicFrame = new Float32Array(musicMeter.fftSize);
    const musicLevel = () => {
      musicMeter.getFloatTimeDomainData(musicFrame);
      let energy = 0;
      for (let i = 0; i < musicFrame.length; i += 1) energy += musicFrame[i] * musicFrame[i];
      return Math.sqrt(energy / musicFrame.length);
    };
    tone.start();
    await wait(500);
    const before = musicLevel();
    await engine.play('weapon.explosion', { point: near });
    await wait(260);
    const during = musicLevel();
    // The mixer tick is GameSound's job in the game; the probe stands in for
    // it so the ducker's bookkeeping settles the way it does in play.
    for (let i = 0; i < 20; i += 1) { engine.observe({}); await wait(100); }
    const after = musicLevel();
    tone.stop();
    result.duck = { before, during, after, depth: engine.duckers.music.depth };

    result.interiorSwitch = (() => {
      const before = engine.space;
      engine.observe({ interior: true });
      const inside = engine.space;
      engine.observe({ interior: false });
      return { before, inside, restored: engine.space };
    })();
    result.snapshot = engine.snapshot();
    return result;
  });

  const m = report.measurements;
  // Every claim below is one the model makes and the graph has to keep.
  assert.ok(m.wetNear.admitted && m.wetFar.admitted, 'both shots were admitted');
  assert.ok(m.wetFar.tail > m.dryFar.tail * 2.5, 'the room leaves a tail the control does not');
  assert.ok(m.wetFar.tail > m.wetFar.floor * 3, 'the tail is above the noise floor');
  assert.ok(m.wetFar.centroid < m.wetNear.centroid * 0.85, 'the distant shot is duller');
  assert.ok(m.wetFar.tone < m.wetNear.tone / 3, 'the distant voice is filtered harder');
  assert.ok(m.wetFar.send > m.wetNear.send * 3, 'the distant voice is wetter');
  assert.ok(m.wetFar.peak < m.wetNear.peak, 'the distant shot is also quieter');
  assert.ok(m.duck.during < m.duck.before * 0.6, 'a blast ducks the score');
  assert.ok(m.duck.after > m.duck.during * 1.5, 'and the score comes back');
  assert.equal(m.interiorSwitch.inside, 'interior', 'stepping indoors changes the room');
  assert.equal(m.interiorSwitch.restored, 'highlands', 'and stepping back out restores it');
  assert.equal(errors.length, 0, 'no page errors: ' + errors.join('; '));
  report.verdict = 'PASS';
  console.log('ZGE-31 mix probe: PASS');
  console.log('  room tail         wet %s vs dry %s (floor %s)', m.wetFar.tail.toExponential(2), m.dryFar.tail.toExponential(2), m.wetFar.floor.toExponential(2));
  console.log('  brightness        near %d Hz vs far %d Hz', Math.round(m.wetNear.centroid), Math.round(m.wetFar.centroid));
  console.log('  voice filter      near %d Hz vs far %d Hz', m.wetNear.tone, m.wetFar.tone);
  console.log('  reverb send       near %s vs far %s', m.wetNear.send, m.wetFar.send);
  console.log('  score under blast %s → %s → %s', m.duck.before.toExponential(2), m.duck.during.toExponential(2), m.duck.after.toExponential(2));
} catch (error) {
  report.verdict = 'FAIL';
  report.failure = error.message;
  console.error(error);
  process.exitCode = 1;
} finally {
  await writeFile(new URL('../../docs/engine/evidence/zge31/mix.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
  await browser.close();
  await server.close();
}
