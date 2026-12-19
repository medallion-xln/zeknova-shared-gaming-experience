import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

function walk(dir, filter, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "dist" || entry.name === ".git") continue;
      // Reconstructed compat segments intentionally split lexical scope across files.
      if (full.endsWith(path.join("runtime-reconstructed", "compat", "segments"))) continue;
      walk(full, filter, out);
    } else if (entry.isFile() && filter(full)) {
      out.push(full);
    }
  }
  return out;
}

function sha256(filePath) {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

const errors = [];

// 1. JS/MJS syntax check across src/, packages/ (excluding dist), platform/, and scripts/.
const jsFiles = [
  ...walk(path.join(root, "src"), (f) => /\.(?:js|mjs)$/.test(f)),
  ...walk(path.join(root, "packages"), (f) => /\.(?:js|mjs)$/.test(f)),
  ...walk(path.join(root, "platform"), (f) => /\.(?:js|mjs)$/.test(f)),
  ...walk(path.join(root, "scripts"), (f) => /\.(?:js|mjs)$/.test(f)),
];
for (const file of jsFiles) {
  try {
    execFileSync(process.execPath, ["--check", file], { stdio: ["ignore", "ignore", "pipe"] });
  } catch (error) {
    const rel = path.relative(root, file);
    errors.push(`JS syntax error in ${rel}: ${String(error.stderr || error.message).trim()}`);
  }
}

// 2. PHP syntax lint across root entrypoints, api/, and scripts/*.php.
const phpFiles = [
  path.join(root, "index.php"),
  path.join(root, "version.php"),
  ...walk(path.join(root, "api"), (f) => f.endsWith(".php")),
  ...walk(path.join(root, "scripts"), (f) => f.endsWith(".php")),
].filter((f) => existsSync(f));
for (const file of phpFiles) {
  try {
    execFileSync("php", ["-l", file], { stdio: ["ignore", "ignore", "pipe"] });
  } catch (error) {
    const rel = path.relative(root, file);
    errors.push(`PHP syntax error in ${rel}: ${String(error.stderr || error.message).trim()}`);
  }
}

// 3. Verify SHA-256 pins in api/sentinel-policy.php still match disk.
const policyPath = path.join(root, "api", "sentinel-policy.php");
let pinCount = 0;
if (existsSync(policyPath)) {
  const policyText = readFileSync(policyPath, "utf8");
  for (const match of policyText.matchAll(/'([^']+)'\s*=>\s*'([a-f0-9]{64})'/g)) {
    pinCount++;
    const [, relPath, expected] = match;
    const full = path.join(root, relPath);
    if (!existsSync(full)) {
      errors.push(`Sentinel policy pinned file missing: ${relPath}`);
      continue;
    }
    const actual = sha256(full);
    if (actual !== expected) {
      errors.push(`Sentinel policy hash mismatch for ${relPath}: expected ${expected}, got ${actual}`);
    }
  }
}

// 4. Run asset hygiene audit.
try {
  execFileSync(process.execPath, [path.join(root, "scripts", "audit-assets.mjs")], {
    cwd: root,
    stdio: "inherit",
  });
} catch {
  errors.push("Asset audit failed (scripts/audit-assets.mjs).");
}

console.log(`Lint summary: ${jsFiles.length} JS/MJS files checked, ${phpFiles.length} PHP files linted, ${pinCount} Sentinel policy pins verified.`);
if (errors.length > 0) {
  for (const error of errors) console.error(`ERROR: ${error}`);
  process.exitCode = 1;
} else {
  console.log("Lint passed.");
}
