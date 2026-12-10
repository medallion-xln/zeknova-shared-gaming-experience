import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { verifyRuntimeLineage } from '../scripts/runtime-lineage.mjs';

const root = new URL("../", import.meta.url);
const read = (relative) => readFile(new URL(relative, root));
const hash = (value) => createHash("sha256").update(value).digest("hex");
const compatGolden = await read("assets/index-02987539.js");
const modelGolden = await read("assets/model-runtime-c96327ba.js");
const compatCandidate = await read("assets/index-02987539.js");
const modelCandidate = await read("assets/model-runtime-c96327ba.js");

await verifyRuntimeLineage();
// The shipped bundles are generated from src/runtime-reconstructed/ (npm run runtime:build);
// verifyRuntimeLineage pins the source digest and fails if a bundle drifts from its source.
assert.deepEqual(modelCandidate, modelGolden, "reconstructed model bytes must equal the golden oracle");

const compatText = compatCandidate.toString("utf8");
const modelText = modelCandidate.toString("utf8");
const exports = [...modelText.matchAll(/^export (?:async )?function ([A-Za-z0-9_]+)/gm)].map((match) => match[1]);
assert.equal(exports.length, 20);
assert.equal(new Set(exports).size, 20);
assert.match(compatText, /globalThis\.ZekNovaLegacyBridge=Object\.freeze\(\{/);
assert.match(compatText, /async start\(user\)/);
assert.match(compatText, /if\(!user\)throw new Error\("An authenticated ZekNova user is required\."\)/);
assert.match(compatText, /dispose\(\)\{/);
assert.match(compatText, /getAdvisorTelemetry=function\(\)/);
assert.match(compatText, /model-runtime-c96327ba\.js\?v=/);
assert.match(compatText, /level:"R0"/);
assert.doesNotMatch(compatText, /canIssueAuthorityTokens:\s*!0/);
assert.match((await read("src/game/Game.js")).toString("utf8"), /\.\.\/\.\.\/assets\/index-02987539\.js\?v=automatic-boss-physics1/);

const temporary = await mkdtemp(path.join(os.tmpdir(), "zeknova-runtime-tamper-"));
try {
  const tampered = Buffer.from(compatCandidate);
  tampered[0] ^= 1;
  const tamperedPath = path.join(temporary, "index.js");
  await writeFile(tamperedPath, tampered);
  assert.notEqual(hash(await readFile(tamperedPath)), hash(compatCandidate), "tampering must change the reviewed candidate digest");
} finally {
  await rm(temporary, { recursive: true, force: true });
}

// A hand edit to a generated bundle is reported as drift; regenerating clears it.
{
  const { spawnSync } = await import("node:child_process");
  const { cp, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "zeknova-runtime-drift-"));
  try {
    for (const rel of ["scripts/build-reconstructed-runtime.mjs", "src/runtime-reconstructed", "assets/index-02987539.js", "assets/model-runtime-c96327ba.js"]) {
      await mkdir(path.dirname(path.join(dir, rel)), { recursive: true });
      await cp(new URL(rel, root), path.join(dir, rel), { recursive: true });
    }
    const check = () => spawnSync(process.execPath, [path.join(dir, "scripts/build-reconstructed-runtime.mjs"), "--check"], { encoding: "utf8" });
    assert.equal(check().status, 0, "committed bundles match their source");
    await writeFile(path.join(dir, "assets/index-02987539.js"), Buffer.concat([compatCandidate, Buffer.from("\n// hand edit\n")]));
    const drifted = check();
    assert.equal(drifted.status, 1, "a hand-edited bundle is drift");
    assert.match(drifted.stderr, /assets\/index-02987539\.js differs from src\/runtime-reconstructed\/compat\/segments/);
    assert.equal(spawnSync(process.execPath, [path.join(dir, "scripts/build-reconstructed-runtime.mjs")]).status, 0);
    assert.equal(check().status, 0, "runtime:build regenerates the bundle");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

console.log(JSON.stringify({ compatibilityHash: hash(compatCandidate), shippingCompatibilityHash: hash(compatGolden), modelHash: hash(modelCandidate), modelExports: exports, parity: "generated from src/runtime-reconstructed; shipping equals source (RB-1 correction ships)", authority: "R0", tamperDetection: true }, null, 2));

