import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { GAME_STYLES } from "../packages/zeknova-compat/src/directors.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const outDir = path.resolve(root, process.env.DIST_DIR || "dist");

function countFiles(dir) {
  let count = 0;
  if (!existsSync(dir)) return 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) count += countFiles(full);
    else if (entry.isFile()) count++;
  }
  return count;
}

function shouldSkipPath(srcPath, excludedDirs) {
  const base = path.basename(srcPath);
  if (excludedDirs.has(base)) return true;
  if (base === ".DS_Store" || /\.(?:blend1?|zip|sqlite(?:-(?:wal|shm))?)$/i.test(base)) return true;
  return false;
}

function copyFiltered(src, dest, excludedDirs = new Set()) {
  if (!existsSync(src)) return;
  cpSync(src, dest, {
    recursive: true,
    filter: (source) => !shouldSkipPath(source, excludedDirs),
  });
}

// 1. Clean output directory.
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

// 2. Copy runtime root files and directories (excluding bloat, tests, source art, and node_modules).
for (const file of ["index.php", "version.php", ".htaccess"]) {
  copyFiltered(path.join(root, file), path.join(outDir, file));
}
copyFiltered(path.join(root, "platform"), path.join(outDir, "platform"));
copyFiltered(path.join(root, "api"), path.join(outDir, "api"), new Set([".local"]));
copyFiltered(path.join(root, "src"), path.join(outDir, "src"));
copyFiltered(path.join(root, "packages"), path.join(outDir, "packages"), new Set(["test"]));
copyFiltered(path.join(root, "azl"), path.join(outDir, "azl"));
copyFiltered(
  path.join(root, "sentinel-grid"),
  path.join(outDir, "sentinel-grid"),
  new Set([".cursor", ".lingcode", ".playwright-mcp"]),
);
copyFiltered(path.join(root, "games"), path.join(outDir, "games"));
copyFiltered(path.join(root, "examples"), path.join(outDir, "examples"));
copyFiltered(path.join(root, "assets"), path.join(outDir, "assets"), new Set(["source-art", "dist"]));

// 3. Bundle GAME_STYLES into one content-hashed CSS artifact using esbuild.
const bundleDir = path.join(outDir, "assets", "dist");
mkdirSync(bundleDir, { recursive: true });
const stylePaths = GAME_STYLES.map(([href]) => path.join(root, href.split("?")[0].replace(/^\.\//, "")));
const entryCss = stylePaths.map((p) => `@import "${p.replaceAll(path.sep, "/")}";`).join("\n");
const cssResult = await build({
  stdin: {
    contents: entryCss,
    resolveDir: root,
    sourcefile: "game-styles-entry.css",
    loader: "css",
  },
  bundle: true,
  minify: true,
  external: ["*.webp", "*.png", "*.jpg", "*.svg", "*.woff2"],
  write: false,
  logLevel: "warning",
});
const rawCss = Buffer.from(cssResult.outputFiles[0].contents).toString("utf8");
// Normalize bundled CSS URLs from assets/<file> to relative to assets/dist/.
const normalizedCss = rawCss.replaceAll("url(../assets/", "url(../");
const cssBytes = Buffer.from(normalizedCss, "utf8");
const cssHash = createHash("sha256").update(cssBytes).digest("hex").slice(0, 12);
const cssFile = `game-styles.${cssHash}.css`;
writeFileSync(path.join(bundleDir, cssFile), cssBytes);

// 3b. Build compatibility and model runtimes directly from src/runtime-reconstructed/
// and verify SHA-256 digests against provenance.json before shipping in dist/assets/.
const runtimeBuild = JSON.parse(readFileSync(path.join(root, "src/runtime-reconstructed/runtime-build.json"), "utf8"));
const provenance = JSON.parse(readFileSync(path.join(root, "src/runtime-reconstructed/provenance.json"), "utf8"));
const compatBytes = Buffer.concat(
  runtimeBuild.compatibility.segments.map((rel) => readFileSync(path.join(root, rel))),
);
const modelBytes = readFileSync(path.join(root, runtimeBuild.model.entrypoint));
const compatSha256 = createHash("sha256").update(compatBytes).digest("hex");
const modelSha256 = createHash("sha256").update(modelBytes).digest("hex");
if (compatSha256 !== provenance.compatibility.sha256) {
  throw new Error(`Reconstructed compatibility runtime hash mismatch: expected ${provenance.compatibility.sha256}, got ${compatSha256}`);
}
if (modelSha256 !== provenance.model.sha256) {
  throw new Error(`Reconstructed model runtime hash mismatch: expected ${provenance.model.sha256}, got ${modelSha256}`);
}
writeFileSync(path.join(outDir, provenance.compatibility.deploymentPath), compatBytes);
writeFileSync(path.join(outDir, provenance.model.deploymentPath), modelBytes);

writeFileSync(
  path.join(bundleDir, "manifest.json"),
  JSON.stringify(
    {
      schema: "zge.dist-manifest.v1",
      builtAt: new Date().toISOString(),
      runtime: {
        source: "src/runtime-reconstructed",
        compatibility: {
          path: provenance.compatibility.deploymentPath,
          sha256: compatSha256,
        },
        model: {
          path: provenance.model.deploymentPath,
          sha256: modelSha256,
        },
      },
      styles: {
        bundle: `assets/dist/${cssFile}`,
        sha256: createHash("sha256").update(cssBytes).digest("hex"),
        sources: GAME_STYLES.map(([href, id]) => ({ id, href })),
      },
      threeVendor: "assets/vendor/three/",
    },
    null,
    2,
  ) + "\n",
);

// 4. Vendor Three.js runtime files so dist/ has zero dependency on node_modules/.
const threeSrc = path.join(root, "node_modules", "three", "build");
const threeDest = path.join(outDir, "assets", "vendor", "three");
mkdirSync(threeDest, { recursive: true });
for (const file of ["three.module.min.js", "three.core.min.js", "three.webgpu.min.js", "three.tsl.min.js"]) {
  const srcFile = path.join(threeSrc, file);
  if (existsSync(srcFile)) cpSync(srcFile, path.join(threeDest, file));
}
const threeJsmSrc = path.join(root, "node_modules", "three", "examples", "jsm");
if (existsSync(threeJsmSrc)) {
  cpSync(threeJsmSrc, path.join(threeDest, "jsm"), { recursive: true });
}

// 5. Rewrite import maps in dist/index.html and dist/examples/*/index.html to use vendored Three.js,
// and inject the single content-hashed CSS bundle + deduplication guard into dist/index.html.
const bundledStyleIds = GAME_STYLES.map(([, id]) => id);
const bundledCssTags = [
  `    <link rel="stylesheet" href="./assets/dist/${cssFile}" data-zeknova-bundled-styles="1" />`,
  `    <script>(function(){var bundled=new Set(${JSON.stringify(bundledStyleIds)});var orig=HTMLHeadElement.prototype.appendChild;HTMLHeadElement.prototype.appendChild=function(node){if(node&&node.tagName==="LINK"&&node.rel==="stylesheet"&&bundled.has(node.dataset&&node.dataset.zeknovaStyle)){node.dataset.zeknovaDeduplicated="1";return node;}return orig.call(this,node);};})();</script>`,
].join("\n");
const indexHtml = readFileSync(path.join(root, "index.html"), "utf8")
  .replaceAll("./node_modules/three/build/", "./assets/vendor/three/")
  .replace("</head>", `${bundledCssTags}\n  </head>`);
writeFileSync(path.join(outDir, "index.html"), indexHtml);

const examplesDir = path.join(outDir, "examples");
if (existsSync(examplesDir)) {
  for (const entry of readdirSync(examplesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const htmlPath = path.join(examplesDir, entry.name, "index.html");
    if (!existsSync(htmlPath)) continue;
    const updated = readFileSync(htmlPath, "utf8")
      .replaceAll("../../node_modules/three/build/", "../../assets/vendor/three/")
      .replaceAll("../../node_modules/three/examples/jsm/", "../../assets/vendor/three/jsm/")
      .replaceAll("/node_modules/three/build/", "../../assets/vendor/three/");
    writeFileSync(htmlPath, updated);
  }
}

// 6. Ensure private data directory exists with denial .htaccess and zero copied saves.
const dataDir = path.join(outDir, "data");
mkdirSync(dataDir, { recursive: true });
writeFileSync(path.join(dataDir, ".htaccess"), "Require all denied\n");

const fileCount = countFiles(outDir);
console.log(
  `Built dist/ at ${outDir}: ${fileCount} files, bundled CSS = assets/dist/${cssFile} (${(cssBytes.byteLength / 1024).toFixed(1)} KiB), excluded node_modules/source-art/*.blend*/data saves.`,
);
