import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { localProjectServer, localClient } from "./helpers/local-project-server.mjs";

test("SQLite WAL index hydrates pre-existing JSON files and tracks save/archive/reset", async () => {
  const server = await localProjectServer();
  try {
    // Seed a legacy team JSON and two enrollment JSONs BEFORE any API call hits the index.
    const legacyTeamHash = createHash("sha256").update("LEGACY-0001").digest("hex");
    await writeFile(
      path.join(server.data, `team-${legacyTeamHash}.json`),
      JSON.stringify({
        campaignId: "legacy-run",
        version: 1,
        buildings: [],
        summary: { schema: "zeknova.team-summary.v1", teamName: "Legacy Pioneers", teamCode: "LEGACY-0001", score: 15, phase: 2 },
        updatedAt: "2026-01-01T00:00:00Z",
      }),
    );
    for (const [id, code, name] of [
      ["1", "LEGACY-0001", "Legacy Pioneers"],
      ["2", "LEGACY-0001", "Legacy Pioneers"],
      ["3", "ALPHA-0002", "Alpha Squad"],
    ]) {
      const hash = createHash("sha256").update(`xln:${id}`).digest("hex");
      await writeFile(
        path.join(server.data, `enroll-${hash}.json`),
        JSON.stringify({ displayName: `User ${id}`, teamCode: code, teamName: name, updatedAt: "2026-01-01T00:00:00Z" }),
      );
    }

    const client = localClient(server.base);
    const enrolled = await client("api/session.php", {
      body: { displayName: "Index Officer", email: "idx@example.invalid", teamName: "Index Crew", teamCode: "INDEX-9000" },
    });
    assert.equal(enrolled.status, 201);
    const user = enrolled.body.user;

    // Save a score and confirm the SQLite index file is created.
    const saved = await client("api/save.php", {
      body: { version: 4, user, buildings: [], worldProgress: {}, civilizationScore: 88, phase: 3 },
    });
    assert.equal(saved.status, 200);
    const sqlitePath = path.join(server.data, "zeknova-index.sqlite");
    assert.equal(existsSync(sqlitePath), true, "zeknova-index.sqlite should be created");

    // Leaderboard query must hydrate legacy JSON and sort descending by score.
    const lb1 = await client("api/leaderboard.php");
    assert.equal(lb1.status, 200);
    assert.equal(lb1.body.leaderboard.length, 2);
    assert.equal(lb1.body.leaderboard[0].teamCode, "INDEX-9000");
    assert.equal(lb1.body.leaderboard[0].score, 88);
    assert.equal(lb1.body.leaderboard[1].teamCode, "LEGACY-0001");
    assert.equal(lb1.body.leaderboard[1].score, 15);

    // Reset must archive the 88-score row and reset the active INDEX-9000 row to 0.
    const reset = await client("api/reset.php", { body: {} });
    assert.equal(reset.status, 200);
    const lb2 = await client("api/leaderboard.php");
    assert.equal(lb2.status, 200);
    assert.equal(lb2.body.leaderboard.some((r) => r.teamCode === "INDEX-9000" && r.archived && r.score === 88), true);
    assert.equal(lb2.body.leaderboard.some((r) => r.teamCode === "INDEX-9000" && !r.archived && r.score === 0), true);

    // Team catalog query via PHP CLI confirms lazy enrollment hydration and aggregation.
    const catalogJson = execFileSync(
      "php",
      [
        "-r",
        "require 'api/bootstrap.php'; echo json_encode(zeknova_team_catalog());",
      ],
      { env: { ...process.env, ZEKNOVA_ENV: "local", ZEKNOVA_DATA_DIR: server.data }, encoding: "utf8" },
    );
    const catalog = JSON.parse(catalogJson);
    assert.deepEqual(catalog, [
      { teamCode: "ALPHA-0002", teamName: "Alpha Squad", members: 1 },
      { teamCode: "LEGACY-0001", teamName: "Legacy Pioneers", members: 2 },
    ]);
  } finally {
    await server.close();
  }
});
