import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const production = process.argv.includes("--production");
const pilot = process.argv.includes("--amber-ford");
if (pilot && production) throw Error("Amber Ford trials run locally only.");
const environment = production ? "production" : "local";
const host = pilot ? "127.0.0.1" : process.env.HOST || "127.0.0.1";
const port = process.env.PORT || (pilot ? "8791" : "8790");
const address = `http://${host}:${port}`;

console.log(`ZekNova ${environment} environment: ${address}`);
if (!production) console.log("Medallion authentication is disabled for this local development process.");

const env = { ...process.env, ZEKNOVA_ENV: environment };
const options = [];
if (pilot) {
  env.ZEKNOVA_DATA_DIR = mkdtempSync(join(tmpdir(), "zeknova-ford-"));
  env.ZK_AMBER_FORD = "1";
  options.push("-d", "session.name=ZKFord"+port);
  execFileSync("php", ["scripts/amber-ford-pilot.php"], { env, stdio:"inherit" });
  console.log("Trial data in",env.ZEKNOVA_DATA_DIR);
}
const server = spawn("php", [...options,"-S", `${host}:${port}`, "scripts/dev-router.php"], {
  stdio: "inherit",
  env,
});

// Run independently of requests. A failed sweep can retry from the committed
// world clock without replaying any completed step or blocking HTTP traffic.
let worker, timer, stopping = false;
function sweep() {
  if (stopping) return;
  worker = spawn("php", ["scripts/forest-tick.php"], { env, stdio: ["ignore", "ignore", "inherit"] });
  worker.on("error", error => console.error("World worker unavailable", error.message));
  worker.on("close", code => {
    worker = null;
    if (stopping) return;
    if (code !== 0) console.error("World sweep failed. Retrying in 30 seconds.");
    timer = setTimeout(sweep, 30000);
  });
}
function stopForest() {
  stopping = true;
  clearTimeout(timer);
  worker?.kill();
}
server.once("spawn", sweep);
server.on("error", (error) => {
  stopForest();
  console.error("Unable to start PHP. Install PHP and ensure `php` is available on PATH.");
  console.error(error.message);
  process.exitCode = 1;
});

server.on("exit", (code, signal) => {
  stopForest();
  process.exitCode = code ?? (signal === "SIGTERM" || signal === "SIGINT" ? 0 : 1);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => { stopForest(); server.kill(signal); });
}
