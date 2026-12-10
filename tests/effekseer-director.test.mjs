import test from "node:test";
import assert from "node:assert/strict";
import { EffekseerDirector, webGLProjection } from "../src/game/effects/EffekseerDirector.js";

function fixture() {
  const priorGl = {};
  const windowRef = { gl: priorGl, location: { search: "" } };
  const calls = [];
  const gl = { getExtension: () => ({ loseContext: () => calls.push("lose") }) };
  const canvas = {
    style: {},
    dataset: {},
    setAttribute() {},
    getContext: () => gl,
    addEventListener() {},
    removeEventListener() {},
    remove: () => calls.push("remove"),
  };
  const documentRef = {
    createElement: () => canvas,
    body: { append: () => calls.push("append") },
  };
  const context = {
    init(gl) { windowRef.gl = gl; },
    setRestorationOfStatesFlag() {},
    loadEffect(_url, _scale, onload) {
      // The real runtime looks up the GL pointer during native texture upload.
      queueMicrotask(() => { assert.equal(windowRef.gl, gl); onload(); });
      return {};
    },
    play(_effect, x, y, z) {
      calls.push([x, y, z]);
      return { exists: true, setScale() {}, setSpeed() {}, setAllColor() {}, stop() {} };
    },
    stopAll: () => calls.push("stop"),
    releaseEffect: () => calls.push("release-effect"),
  };
  const runtime = { createContext: () => context, releaseContext: () => calls.push("release-context") };
  const game = {
    renderer: { domElement: {} },
    spawnWeaponExplosion: () => "native-result",
    bossManager: {
      addTelegraph(_point, duration, _id, onFire) { this.fire = onFire; return duration; },
    },
  };
  return { game, windowRef, documentRef, gl, priorGl, runtime, calls };
}

test("the Effekseer presentation preserves results and releases texture upload ownership", async () => {
  const { game, windowRef, documentRef, gl, priorGl, runtime, calls } = fixture();
  const native = game.spawnWeaponExplosion;
  const director = new EffekseerDirector({ game, windowRef, documentRef, runtimeLoader: async () => runtime }).install();
  const point = { x: 1, y: 2, z: 3 };
  assert.equal(game.spawnWeaponExplosion(point, 0x333333), "native-result");
  await director.prepare();
  assert.equal(director.state, "ready");
  assert.equal(windowRef.gl, gl);
  assert.equal(director.snapshot().played.explosion, 1);
  let fired = 0;
  assert.equal(game.bossManager.addTelegraph(point, 2, "test", () => ++fired, { radius: 1 }), 2);
  assert.equal(game.bossManager.fire(point), 1);
  assert.equal(director.snapshot().played.guardian, 1);
  director.dispose();
  assert.equal(game.spawnWeaponExplosion, native);
  assert.equal(windowRef.gl, priorGl);
  assert.deepEqual(calls.slice(-7), ["stop", "release-effect", "release-effect", "release-effect", "release-context", "remove", "lose"]);
});

test("a failed runtime preserves the native effect path", async () => {
  const { game, windowRef, documentRef } = fixture();
  const director = new EffekseerDirector({
    game, windowRef, documentRef, runtimeLoader: async () => { throw new Error("unavailable"); },
  }).install();
  assert.equal(game.spawnWeaponExplosion({ x: 1, y: 2, z: 3 }), "native-result");
  await director.prepare();
  assert.equal(director.snapshot().state, "fallback");
  assert.equal(director.snapshot().played.explosion, 0);
  assert.equal(game.spawnWeaponExplosion({ x: 1, y: 2, z: 3 }), "native-result");
  director.dispose();
});

for (const [condition, configure] of Object.entries({
  "safe mode": ({ windowRef }) => { windowRef.location.search = "?safe=1"; },
  "explicit opt-out": ({ windowRef }) => { windowRef.location.search = "?effekseer=0"; },
  "reduced motion": ({ windowRef }) => { windowRef.matchMedia = () => ({ matches: true }); },
  "Studio edit": ({ documentRef }) => { documentRef.documentElement = { dataset: { studioMode: "edit" } }; },
})) {
  test(`${condition} retains the native effects without allocating an overlay`, () => {
    const options = fixture();
    configure(options);
    const native = options.game.spawnWeaponExplosion;
    const director = new EffekseerDirector({ ...options, runtimeLoader: () => assert.fail("unexpected native runtime") }).install();
    assert.equal(director.snapshot().state, "disabled");
    assert.equal(options.game.spawnWeaponExplosion, native);
    assert.deepEqual(options.calls, []);
  });
}

test("the game camera converts WebGPU depth to the WebGL clip range", () => {
  const camera = { coordinateSystem: 2001, projectionMatrix: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1.1, -1, 0, 0, -1.1, 0] } };
  const projection = webGLProjection(new Float32Array(16), camera);
  assert.ok(Math.abs(projection[10] + 1.2) < .00001);
  assert.ok(Math.abs(projection[14] + 2.2) < .00001);
  assert.equal(projection[11], -1);
  assert.equal(camera.projectionMatrix.elements[10], -1.1);
});
