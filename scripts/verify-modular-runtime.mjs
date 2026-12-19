import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

const runtimeBuild = JSON.parse(readFileSync(path.join(root, "src/runtime-reconstructed/runtime-build.json"), "utf8"));
const provenance = JSON.parse(readFileSync(path.join(root, "src/runtime-reconstructed/provenance.json"), "utf8"));

// 1. Verify standalone model-runtime.js parses cleanly and exports all 20 loaders.
const modelPath = path.join(root, runtimeBuild.model.entrypoint);
const modelBytes = readFileSync(modelPath);
const modelSha = sha256(modelBytes);
assert.equal(modelSha, provenance.model.sha256, "model-runtime.js hash mismatch vs provenance.json");

const modelExports = [...modelBytes.toString("utf8").matchAll(/^export (?:async )?function ([A-Za-z0-9_]+)/gm)].map((m) => m[1]);
assert.equal(modelExports.length, 20, "model-runtime.js must export exactly 20 functions");
assert.equal(new Set(modelExports).size, 20, "model-runtime.js exports must be unique");

const tempDir = mkdtempSync(path.join(os.tmpdir(), "zeknova-modular-runtime-"));
try {
  const tempModel = path.join(tempDir, "model-runtime.mjs");
  writeFileSync(tempModel, modelBytes);
  execFileSync(process.execPath, ["--check", tempModel], { stdio: "pipe" });

  // 2. Assemble all 8 compat segments, verify provenance digest, and check ES module syntax.
  const compatBytes = Buffer.concat(
    runtimeBuild.compatibility.segments.map((rel) => readFileSync(path.join(root, rel))),
  );
  const compatSha = sha256(compatBytes);
  assert.equal(compatSha, provenance.compatibility.sha256, "assembled compat runtime hash mismatch vs provenance.json");

  const tempCompat = path.join(tempDir, "compat-runtime.mjs");
  writeFileSync(tempCompat, compatBytes);
  execFileSync(process.execPath, ["--check", tempCompat], { stdio: "pipe" });

  const compatText = compatBytes.toString("utf8");
  assert.doesNotMatch(compatText, /\beval\s*\(/, "compat runtime must not use eval()");
  assert.doesNotMatch(compatText, /\bnew\s+Function\s*\(/, "compat runtime must not use new Function()");

  console.log(JSON.stringify({
    ok: true,
    segments: runtimeBuild.compatibility.segments.length,
    compatibilitySha256: compatSha,
    modelExports: modelExports.length,
    modelSha256: modelSha,
  }, null, 2));
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
