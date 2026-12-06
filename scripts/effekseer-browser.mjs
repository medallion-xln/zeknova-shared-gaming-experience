import assert from "node:assert/strict";
import { chromium } from "playwright";
import { authorityServer } from "../tests/helpers/authority-server.mjs";

const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-unsafe-webgpu"] });
try {
  for (const mode of ["webgpu", "webgl"]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const failures = [];
    page.on("pageerror", error => failures.push(error.stack ?? error.message));
    page.on("response", response => {
      if (response.status() >= 400 && response.url().includes("effekseer")) failures.push(response.url());
    });
    await page.goto(server.base + "?game=zeknova&world=zeknova-verdant-reclamation&rev=5"
      + (mode === "webgl" ? "&webgl=1" : ""));
    await page.waitForFunction(() => globalThis.ZekNovaGame?.effekseer && !document.querySelector("#zeknova-startup-cover"),
      null, { timeout: 120000 });
    await page.evaluate(() => { void ZekNovaGame.effekseer.prepare(); });
    await page.waitForFunction(() => ["ready", "fallback"].includes(ZekNovaGame.effekseer.state), null, { timeout: 18000 });
    const result = await page.evaluate(async () => {
      const game = ZekNovaGame, effects = game.effekseer;
      if (effects.state !== "ready") return effects.snapshot();
      const point = game.camera.getWorldDirection(game.camera.position.clone()).multiplyScalar(11).add(game.camera.position);
      game.spawnImpactPulse(point, 0x52e8f0);
      game.spawnWeaponExplosion(point, 0xffa63a, 3.5);
      const gl = effects.gl;
      const samples = [];
      for (let i = 0; i < 10; i++) {
        await new Promise(requestAnimationFrame);
        effects.draw(performance.now());
        const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        let colored = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 24) colored++;
        }
        samples.push(colored);
      }
      return { ...effects.snapshot(), maxEffectPixels: Math.max(...samples),
        renderer: game.renderer.backend?.isWebGPUBackend ? "webgpu" : "webgl" };
    });
    assert.equal(result.state, "ready", JSON.stringify(result));
    assert.equal(result.renderer, mode);
    assert.ok(result.played.impact && result.played.explosion, JSON.stringify(result));
    assert.ok(result.maxEffectPixels > 12, JSON.stringify(result));
    await page.getByRole("combobox", { name: "World survey" }).selectOption("boss/1");
    await page.waitForFunction(() => globalThis.ZekNovaGame?.effekseer?.snapshot().played.guardian >= 1,
      null, { timeout: 40000 });
    const played = await page.evaluate(() => ZekNovaGame.effekseer.snapshot().played);
    assert.equal(await page.locator("#viewport canvas").count(), 1);
    await page.evaluate(() => ZekNovaGame.effekseer.dispose());
    assert.equal(await page.locator("[data-zeknova-effekseer]").count(), 0);
    assert.deepEqual(failures, []);
    console.log(JSON.stringify({ mode, renderer: result.renderer, played, maxEffectPixels: result.maxEffectPixels }));
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
