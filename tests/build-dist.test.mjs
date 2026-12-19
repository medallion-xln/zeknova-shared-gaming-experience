import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

test("build-dist creates a clean, self-contained deployable web root without node_modules or source-art", () => {
  const tempRoot = mkdtempSync(path.join(os.tmpdir(), "zeknova-dist-test-"));
  const distDir = path.join(tempRoot, "dist");
  try {
    execFileSync(process.execPath, [path.join(root, "scripts", "build-dist.mjs")], {
      cwd: root,
      env: { ...process.env, DIST_DIR: distDir },
      stdio: "pipe",
    });

    // Zero node_modules references in dist/index.html or dist/examples/*/index.html.
    const indexHtml = readFileSync(path.join(distDir, "index.html"), "utf8");
    assert.equal(indexHtml.includes("node_modules/"), false, "dist/index.html must not reference node_modules/");
    assert.equal(indexHtml.includes("./assets/vendor/three/three.module.min.js"), true);
    assert.equal(existsSync(path.join(distDir, "assets", "vendor", "three", "three.module.min.js")), true);
    assert.equal(existsSync(path.join(distDir, "assets", "vendor", "three", "three.core.min.js")), true);

    for (const entry of readdirSync(path.join(distDir, "examples"), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const htmlPath = path.join(distDir, "examples", entry.name, "index.html");
      if (!existsSync(htmlPath)) continue;
      const html = readFileSync(htmlPath, "utf8");
      if (html.includes('type="importmap"')) {
        assert.equal(html.includes("../../node_modules/three/"), false, `dist/examples/${entry.name}/index.html still references ../../node_modules/three/`);
      }
    }

    // Forbidden paths must not exist in dist/.
    for (const forbidden of [".git", ".env", ".env.production", "node_modules", "assets/source-art", "scripts", "tests", "docs"]) {
      assert.equal(existsSync(path.join(distDir, forbidden)), false, `dist/ must not contain ${forbidden}`);
    }
    const allFiles = walk(distDir);
    assert.equal(
      allFiles.some((f) => /\.(?:blend1?|zip)$/i.test(f)),
      false,
      "dist/ must not contain .blend/.blend1/.zip files",
    );

    // Content-hashed CSS bundle and manifest exist and normalize asset URLs.
    const manifest = JSON.parse(readFileSync(path.join(distDir, "assets", "dist", "manifest.json"), "utf8"));
    assert.match(manifest.styles.bundle, /^assets\/dist\/game-styles\.[a-f0-9]{12}\.css$/);
    assert.equal(
      indexHtml.includes(`<link rel="stylesheet" href="./${manifest.styles.bundle}" data-zeknova-bundled-styles="1" />`),
      true,
      "dist/index.html must include the bundled content-hashed CSS stylesheet",
    );
    assert.equal(
      indexHtml.includes("data-zeknova-bundled-styles") && indexHtml.includes("HTMLHeadElement.prototype.appendChild"),
      true,
      "dist/index.html must deduplicate individual GAME_STYLES injections",
    );
    const css = readFileSync(path.join(distDir, manifest.styles.bundle), "utf8");
    assert.ok(css.length > 1000, "bundled CSS must be non-empty");
    assert.equal(css.includes("url(../assets/"), false, "bundled CSS URLs must be normalized relative to assets/dist/");

    // Source-built reconstructed runtimes are emitted and match provenance.json digests.
    const provenance = JSON.parse(readFileSync(path.join(root, "src", "runtime-reconstructed", "provenance.json"), "utf8"));
    assert.equal(manifest.runtime.source, "src/runtime-reconstructed");
    const distCompatSha = createHash("sha256").update(readFileSync(path.join(distDir, manifest.runtime.compatibility.path))).digest("hex");
    const distModelSha = createHash("sha256").update(readFileSync(path.join(distDir, manifest.runtime.model.path))).digest("hex");
    assert.equal(distCompatSha, provenance.compatibility.sha256, "dist compat runtime must come from src/runtime-reconstructed");
    assert.equal(distModelSha, provenance.model.sha256, "dist model runtime must come from src/runtime-reconstructed");

    // Private data/.htaccess exists and no JSON save files were copied.
    assert.equal(existsSync(path.join(distDir, "data", ".htaccess")), true);
    assert.equal(readdirSync(path.join(distDir, "data")).filter((f) => f.endsWith(".json")).length, 0);

    // All PHP files in dist/api/ pass php -l.
    const phpFiles = walk(path.join(distDir, "api")).filter((f) => f.endsWith(".php"));
    assert.ok(phpFiles.length > 10);
    for (const file of phpFiles) {
      execFileSync("php", ["-l", file], { stdio: "pipe" });
    }
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});
