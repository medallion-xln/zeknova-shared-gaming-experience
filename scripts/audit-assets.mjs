import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const modelsDir = path.join(root, "assets", "models");
const htaccessPath = path.join(root, ".htaccess");

function gitLsFiles(pathspec) {
  try {
    const out = execFileSync("git", ["ls-files", "--", pathspec], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return out.split("\n").map((line) => line.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

function walkFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const errors = [];
const warnings = [];

// 1. Ensure node_modules is never tracked in Git.
const trackedNodeModules = gitLsFiles("node_modules");
if (trackedNodeModules.length > 0) {
  errors.push(`Tracked node_modules/ files found in Git: ${trackedNodeModules.length}`);
}

// 2. Ensure non-runtime .blend/.blend1/.zip files inside assets/models/ are not tracked in Git.
const trackedModels = gitLsFiles("assets/models");
const forbiddenTracked = trackedModels.filter((file) => /\.(?:blend1?|zip)$/i.test(file));
if (forbiddenTracked.length > 0) {
  errors.push(`Non-runtime files tracked in assets/models/: ${forbiddenTracked.join(", ")}`);
}

// 3. Scan assets/models/ on disk for hygiene warnings and size metrics.
const allModelFiles = walkFiles(modelsDir);
let totalRuntimeBytes = 0;
const runtimeModels = [];
for (const file of allModelFiles) {
  const rel = path.relative(root, file).replaceAll(path.sep, "/");
  if (/\.(?:blend1?|zip)$/i.test(file)) {
    warnings.push(`Non-runtime file present on disk (excluded from dist): ${rel}`);
    continue;
  }
  const size = statSync(file).size;
  totalRuntimeBytes += size;
  runtimeModels.push({ rel, size });
}
runtimeModels.sort((a, b) => b.size - a.size);

// 4. Verify .htaccess denies sensitive/non-runtime paths.
if (!existsSync(htaccessPath)) {
  errors.push("Missing root .htaccess");
} else {
  const htaccess = readFileSync(htaccessPath, "utf8");
  const requiredTokens = [".env", ".git", "scripts", "tests", "docs", "assets/source-art"];
  for (const token of requiredTokens) {
    if (!htaccess.includes(token.replaceAll(".", "\\.")) && !htaccess.includes(token)) {
      errors.push(`.htaccess missing denial rule for: ${token}`);
    }
  }
}

console.log(`Asset audit: assets/models/ runtime total = ${formatMB(totalRuntimeBytes)} (${runtimeModels.length} files)`);
console.log("Top 5 largest runtime models:");
for (const item of runtimeModels.slice(0, 5)) {
  console.log(`  - ${item.rel}: ${formatMB(item.size)}`);
}
for (const warning of warnings) {
  console.warn(`WARN: ${warning}`);
}
if (errors.length > 0) {
  for (const error of errors) console.error(`ERROR: ${error}`);
  process.exitCode = 1;
} else {
  console.log("Asset hygiene checks passed.");
}
