import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import { fileURLToPath } from "node:url";
import { localProjectServer, localClient } from "./helpers/local-project-server.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

test("API enforces same-origin / Fetch-Metadata CSRF rules and sets security headers", async () => {
  const server = await localProjectServer();
  try {
    const baseUrl = new URL(server.base);
    const sameOrigin = baseUrl.origin;

    const getRes = await fetch(server.base + "api/session.php");
    assert.equal(getRes.status, 200);
    assert.equal(getRes.headers.get("x-content-type-options"), "nosniff");
    assert.equal(getRes.headers.get("x-frame-options"), "SAMEORIGIN");
    assert.equal(getRes.headers.get("referrer-policy"), "strict-origin-when-cross-origin");

    // Cross-origin Origin header must be rejected on mutating requests.
    const crossOrigin = await fetch(server.base + "api/session.php", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://evil.example" },
      body: JSON.stringify({ displayName: "Mallory", email: "m@example.invalid", teamName: "Evil" }),
    });
    assert.equal(crossOrigin.status, 403);

    // Null Origin must be rejected on mutating requests.
    const nullOrigin = await fetch(server.base + "api/session.php", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "null" },
      body: JSON.stringify({ displayName: "Mallory", email: "m@example.invalid", teamName: "Evil" }),
    });
    assert.equal(nullOrigin.status, 403);

    // Sec-Fetch-Site: cross-site and same-site must be rejected.
    for (const site of ["cross-site", "same-site"]) {
      const res = await fetch(server.base + "api/session.php", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Sec-Fetch-Site": site },
        body: JSON.stringify({ displayName: "Mallory", email: "m@example.invalid", teamName: "Evil" }),
      });
      assert.equal(res.status, 403, `expected 403 for Sec-Fetch-Site: ${site}`);
    }

    // Valid same-origin POST succeeds.
    const client = localClient(server.base);
    const ok = await client("api/session.php", {
      headers: { Origin: sameOrigin, "Sec-Fetch-Site": "same-origin" },
      body: { displayName: "Alice", email: "alice@example.invalid", teamName: "Origin Crew" },
    });
    assert.equal(ok.status, 201);
  } finally {
    await server.close();
  }
});

test("dev-router.php blocks private data, dotfiles, source-art, and blend/sqlite paths with 404", async () => {
  const port = await new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
  });
  const child = spawn("php", ["-S", `127.0.0.1:${port}`, "scripts/dev-router.php"], {
    cwd: root,
    env: { ...process.env, ZEKNOVA_ENV: "local" },
    stdio: ["ignore", "ignore", "pipe"],
  });
  const base = `http://127.0.0.1:${port}/`;
  try {
    let ready = false;
    for (let i = 0; i < 80; i++) {
      try {
        const res = await fetch(base + "api/session.php");
        if (res.ok) {
          ready = true;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 30));
    }
    assert.equal(ready, true, "dev-router PHP server should start");

    for (const blocked of [
      "data/",
      ".git/HEAD",
      ".env.example",
      "assets/source-art/",
      "assets/models/boss-sunscar-colossus.blend1",
      "data/zeknova-index.sqlite",
      "data/zeknova-index.sqlite-wal",
    ]) {
      const res = await fetch(base + blocked);
      assert.equal(res.status, 404, `expected 404 for ${blocked}, got ${res.status}`);
    }
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((r) => child.once("exit", r));
      child.kill("SIGTERM");
      await exited;
    }
  }
});
