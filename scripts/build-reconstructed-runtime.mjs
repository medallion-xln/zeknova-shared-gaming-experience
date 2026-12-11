// Generates the two legacy runtime bundles the game loads from their only source,
// src/runtime-reconstructed/ (see its README):
//
//   compat/segments/*.js (concatenated, in runtime-build.json order) -> assets/index-02987539.js
//   model/model-runtime.js (verbatim)                               -> assets/model-runtime-c96327ba.js
//
//   node scripts/build-reconstructed-runtime.mjs          write the bundles (npm run runtime:build)
//   node scripts/build-reconstructed-runtime.mjs --check  fail if a committed bundle differs from its
//                                                         source (npm run runtime:check, part of npm run check)
//
// Edit the sources, never the bundles: a hand edit to a bundle is reported as drift by --check.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(await readFile(path.join(root, "src/runtime-reconstructed/runtime-build.json"), "utf8"));
const check = process.argv.includes("--check");

async function bytes(relative) {
  return readFile(path.join(root, relative));
}

const compatibility = Buffer.concat(await Promise.all(config.compatibility.segments.map(bytes)));
const model = await bytes(config.model.entrypoint);

const drift = [];
for (const [relative, content, sources] of [
  [config.compatibility.output, compatibility, "src/runtime-reconstructed/compat/segments/*.js"],
  [config.model.output, model, config.model.entrypoint],
]) {
  const output = path.join(root, relative);
  if (check) {
    const committed = await readFile(output).catch(() => null);
    if (committed === null) { drift.push(`${relative} is missing`); continue; }
    if (!committed.equals(content)) {
      const a = committed.toString("utf8").split("\n"), b = content.toString("utf8").split("\n");
      let line = 0; while (line < Math.min(a.length, b.length) && a[line] === b[line]) line += 1;
      drift.push(`${relative} differs from ${sources} (first difference at line ${line + 1})`);
    }
    continue;
  }
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, content);
}

if (check) {
  if (drift.length) {
    console.error("Generated runtime drift:\n  " + drift.join("\n  ") +
      "\nThe bundles are generated. Edit src/runtime-reconstructed/ and run: npm run runtime:build");
    process.exit(1);
  }
  console.log("runtime bundles match src/runtime-reconstructed/");
}
