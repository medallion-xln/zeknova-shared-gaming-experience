import { build } from "esbuild";
import { fileURLToPath } from "node:url";

await build({
  absWorkingDir: fileURLToPath(new URL("../", import.meta.url)),
  entryPoints: ["src/game/navigation/RecastWorker.js"],
  outfile: "assets/vendor/recast-navigation/worker.js",
  bundle: true,
  platform: "browser",
  format: "esm",
  minify: true,
  legalComments: "none",
  banner: { js: "/* Recast Navigation via recast-navigation-js 0.44.0. See LICENSE files in this directory. */" },
});
