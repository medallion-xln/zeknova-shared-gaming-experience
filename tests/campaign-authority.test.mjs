import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { localProjectServer, localClient } from "./helpers/local-project-server.mjs";
import { CampaignCommandClient } from "../src/multiplayer/CampaignCommandClient.js";

const root = fileURLToPath(new URL("../", import.meta.url));

test("api/command.php enforces auth, team isolation, rank gates, idempotency, revision control, and SSE mirroring", async () => {
  const server = await localProjectServer();
  try {
    // Unauthenticated → 401.
    const unauth = await fetch(server.base + "api/command.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "build", commandId: "c-unauth", building: { id: "b1", type: "power" } }),
    });
    assert.equal(unauth.status, 401);

    const a = localClient(server.base);
    const enroll = await a("api/session.php", {
      body: { displayName: "Cmd Officer", email: "cmd@example.invalid", teamName: "Cmd Team", teamCode: "CMD-1000" },
    });
    assert.equal(enroll.status, 201);

    // Cross-team → 403.
    const crossTeam = await a("api/command.php", {
      body: { teamCode: "OTHER-9999", commandId: "c-cross", action: "build", building: { id: "b0", type: "power" } },
    });
    assert.equal(crossTeam.status, 403);

    // Ensign cannot construct Captain-tier stock_exchange → 403 rank-required.
    const denied = await a("api/command.php", {
      body: { teamCode: "CMD-1000", commandId: "c-cap", action: "build", building: { id: "b-cap", type: "stock_exchange", x: 0, z: 0 } },
    });
    assert.equal(denied.status, 403);
    assert.equal(denied.body.error, "rank-required");
    assert.equal(denied.body.requiredRank, "captain");

    // Ensign can build power (200) and receive server-verified score/phase/rank.
    const built = await a("api/command.php", {
      body: { teamCode: "CMD-1000", commandId: "c-pow-1", action: "build", building: { id: "b-pow-1", type: "power", x: 0, z: 0 } },
    });
    assert.equal(built.status, 200);
    assert.equal(built.body.ok, true);
    assert.equal(built.body.duplicate, false);
    assert.equal(built.body.revision, 1);
    assert.equal(built.body.verified.buildings, 1);
    assert.equal(built.body.verified.biomesActive, 1);
    assert.equal(built.body.verified.score, 35); // 1 building (10) + 1 biome (25)

    // Duplicate commandId returns cached receipt with duplicate=true without double-building.
    const dup = await a("api/command.php", {
      body: { teamCode: "CMD-1000", commandId: "c-pow-1", action: "build", building: { id: "b-pow-1", type: "power", x: 0, z: 0 } },
    });
    assert.equal(dup.status, 200);
    assert.equal(dup.body.duplicate, true);
    assert.equal(dup.body.revision, 1);

    // Stale baseRevision → 409.
    const stale = await a("api/command.php", {
      body: { teamCode: "CMD-1000", commandId: "c-stale", baseRevision: 0, action: "build", building: { id: "b-pow-2", type: "power", x: 5, z: 0 } },
    });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error, "revision-conflict");

    // Repair restores health to 1000.
    const repaired = await a("api/command.php", {
      body: { teamCode: "CMD-1000", commandId: "c-rep-1", baseRevision: 1, action: "repair", buildingId: "b-pow-1" },
    });
    assert.equal(repaired.status, 200);
    assert.equal(repaired.body.revision, 2);
    assert.equal(repaired.body.building.health, 1000);

    // Demolish removes the building and drops verified score back to 0.
    const demolished = await a("api/command.php", {
      body: { teamCode: "CMD-1000", commandId: "c-dem-1", baseRevision: 2, action: "demolish", buildingId: "b-pow-1" },
    });
    assert.equal(demolished.status, 200);
    assert.equal(demolished.body.revision, 3);
    assert.equal(demolished.body.verified.buildings, 0);
    assert.equal(demolished.body.verified.score, 0);

    // Room file was mirrored so an SSE subscriber immediately receives the latest revision.
    let cookie = "";
    const loginRes = await fetch(server.base + "api/session.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ displayName: "Watcher", email: "watch@example.invalid", teamName: "Cmd Team", teamCode: "CMD-1000" }),
    });
    const setCookie = loginRes.headers.get("set-cookie");
    if (setCookie) cookie = setCookie.split(";")[0];
    const sseRes = await fetch(
      server.base + "api/multiplayer-stream.php?teamCode=CMD-1000&since=0&once=1&maxSeconds=2",
      { headers: { Cookie: cookie } },
    );
    assert.equal(sseRes.status, 200);
    const sseBody = await sseRes.text();
    assert.match(sseBody, /event: room/);
    assert.match(sseBody, /"revision":3/);
  } finally {
    await server.close();
  }
});

test("save.php + leaderboard.php attach server-verified fields and strict mode blocks forged scores", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "zeknova-strict-"));
  const data = path.join(dir, "data");
  await mkdir(data);
  const port = await new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
  });
  const child = spawn("php", ["-S", `127.0.0.1:${port}`, "-t", root], {
    cwd: root,
    env: { ...process.env, ZEKNOVA_ENV: "local", ZEKNOVA_DATA_DIR: data, ZEKNOVA_CAMPAIGN_AUTHORITY: "strict" },
    stdio: ["ignore", "ignore", "pipe"],
  });
  const base = `http://127.0.0.1:${port}/`;
  try {
    let ready = false;
    for (let i = 0; i < 80; i++) {
      try { const r = await fetch(base + "api/session.php"); if (r.ok) { ready = true; break; } } catch {}
      await new Promise((r) => setTimeout(r, 30));
    }
    assert.equal(ready, true);

    const a = localClient(base);
    const { user } = (await a("api/session.php", {
      body: { displayName: "Strict QA", email: "strict@example.invalid", teamName: "Strict Crew", teamCode: "STRICT-77" },
    })).body;

    // Attempt to forge civilizationScore: 999999, phase: 4 with 0 buildings.
    const saved = await a("api/save.php", {
      body: { version: 4, user, buildings: [], worldProgress: {}, civilizationScore: 999999, phase: 4 },
    });
    assert.equal(saved.status, 200);

    const lb = await a("api/leaderboard.php");
    assert.equal(lb.status, 200);
    const row = lb.body.leaderboard[0];
    assert.equal(row.score, 0, "strict mode must override forged score");
    assert.equal(row.phase, 1, "strict mode must override forged phase");
    assert.equal(row.verifiedScore, 0);
    assert.equal(row.verifiedPhase, 1);
    assert.equal(row.verifiedRank, "ensign");
    assert.equal(row.authorityVerified, true);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((r) => child.once("exit", r));
      child.kill("SIGTERM");
      await exited;
    }
    await rm(dir, { recursive: true, force: true });
  }
});

test("CampaignCommandClient tracks revisions across build, repair, and demolish", async () => {
  const seen = [];
  let rev = 0;
  const client = new CampaignCommandClient({
    teamCode: "TEAM-C",
    campaignId: "camp-9",
    endpoint: "/api/command.php",
    idFactory: () => `fixed-${seen.length + 1}`,
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(String(init.body));
      seen.push(body);
      rev++;
      return new Response(
        JSON.stringify({ ok: true, duplicate: false, commandId: body.commandId, revision: rev, verified: { score: 35, rank: "ensign" }, building: body.building ?? { id: body.buildingId } }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    },
  });

  const b = await client.build({ id: "b1", type: "power", x: 0, z: 0 });
  assert.equal(b.ok, true);
  assert.equal(b.revision, 1);
  assert.equal(seen[0].commandId, "fixed-1");
  assert.equal(seen[0].baseRevision, undefined);

  const r = await client.repair("b1");
  assert.equal(r.ok, true);
  assert.equal(seen[1].baseRevision, 1);

  const d = await client.demolish("b1");
  assert.equal(d.ok, true);
  assert.equal(seen[2].baseRevision, 2);
});
