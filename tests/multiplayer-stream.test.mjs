import test from "node:test";
import assert from "node:assert/strict";
import { localProjectServer, localClient } from "./helpers/local-project-server.mjs";
import { MultiplayerClient } from "../src/multiplayer/MultiplayerClient.js";

test("multiplayer-stream.php enforces authentication and team isolation", async () => {
  const server = await localProjectServer();
  try {
    // Unauthenticated must be 401.
    const unauth = await fetch(server.base + "api/multiplayer-stream.php?teamCode=TEAM-1");
    assert.equal(unauth.status, 401);

    // Sign in as TEAM-A and try to subscribe to TEAM-B → 403.
    const a = localClient(server.base);
    const enrolled = await a("api/session.php", {
      body: { displayName: "Officer A", email: "a@example.invalid", teamName: "Alpha", teamCode: "ALPHA-1111" },
    });
    assert.equal(enrolled.status, 201);
    const crossTeam = await a("api/multiplayer-stream.php?teamCode=BRAVO-2222&once=1");
    assert.equal(crossTeam.status, 403);
  } finally {
    await server.close();
  }
});

test("multiplayer-stream.php pushes SSE room updates after teammate heartbeat", async () => {
  const server = await localProjectServer();
  try {
    let cookie = "";
    const enrollRes = await fetch(server.base + "api/session.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ displayName: "Stream Officer", email: "s@example.invalid", teamName: "Stream Team", teamCode: "STREAM-1234" }),
    });
    assert.equal(enrollRes.status, 201);
    const setCookie = enrollRes.headers.get("set-cookie");
    if (setCookie) cookie = setCookie.split(";")[0];

    // Write a room revision via multiplayer.php FIRST so single-threaded php -S responds immediately with once=1.
    const mpRes = await fetch(server.base + "api/multiplayer.php", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        teamCode: "STREAM-1234",
        clientId: "client-stream-1",
        player: { x: 12, y: 2, z: -8, rotation: 0.5, health: 95, moving: true },
        world: { buildings: [] },
      }),
    });
    assert.equal(mpRes.status, 200);

    const sseRes = await fetch(
      server.base + "api/multiplayer-stream.php?teamCode=STREAM-1234&since=0&once=1&maxSeconds=3",
      { headers: { Cookie: cookie } },
    );
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get("content-type") || "", /^text\/event-stream/);
    const body = await sseRes.text();
    assert.match(body, /retry: 1500/);
    assert.match(body, /event: room/);
    const dataLine = body.split("\n").find((line) => line.startsWith("data: ") && line.includes("client-stream-1"));
    assert.ok(dataLine, "expected SSE room event containing player state");
    const parsed = JSON.parse(dataLine.slice(6));
    assert.ok(parsed.revision >= 1);
    assert.equal(parsed.players[0].clientId, "client-stream-1");
    assert.equal(parsed.players[0].x, 12);
    assert.match(body, /event: close/);
  } finally {
    await server.close();
  }
});

test("MultiplayerClient.subscribe manages SSE lifecycle and degrades gracefully without EventSource", () => {
  // Without EventSource support → graceful fallback.
  const noSse = new MultiplayerClient({ eventSourceFactory: null });
  const fallback = noSse.subscribe({ teamCode: "TEAM-1" });
  if (typeof globalThis.EventSource !== "function") {
    assert.equal(fallback.active, false);
    assert.equal(fallback.reason, "unsupported");
  }
  fallback.close();

  // With mock EventSource → receives room updates, tracks state, cleans up on re-subscribe and unsubscribe.
  const instances = [];
  class FakeEventSource {
    constructor(url, init) {
      this.url = url;
      this.init = init;
      this.listeners = new Map();
      this.closed = false;
      instances.push(this);
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) {
      this.listeners.get(type)?.delete(fn);
    }
    emit(type, event) {
      for (const fn of this.listeners.get(type) ?? []) fn(event);
    }
    close() {
      this.closed = true;
    }
  }

  const client = new MultiplayerClient({
    streamEndpoint: "/api/multiplayer-stream.php",
    credentials: "include",
    eventSourceFactory: (url, init) => new FakeEventSource(url, init),
  });

  const updates = [];
  const errors = [];
  const sub1 = client.subscribe({
    teamCode: "TEAM-X",
    campaignId: "camp-1",
    sinceRevision: 4,
    onUpdate: (d) => updates.push(d),
    onError: (e) => errors.push(e),
  });
  assert.equal(sub1.active, true);
  assert.equal(instances.length, 1);
  assert.equal(client.status().streaming, true);
  assert.match(instances[0].url, /teamCode=TEAM-X/);
  assert.match(instances[0].url, /campaignId=camp-1/);
  assert.match(instances[0].url, /since=4/);
  assert.equal(instances[0].init.withCredentials, true);

  instances[0].emit("room", { data: JSON.stringify({ revision: 5, players: [] }) });
  assert.equal(client.status().state, "online");
  assert.deepEqual(updates, [{ revision: 5, players: [] }]);

  instances[0].emit("error", { type: "error" });
  assert.equal(client.status().state, "recovering");
  assert.equal(errors.length, 1);

  // Re-subscribing must close the previous EventSource cleanly.
  client.subscribe({ teamCode: "TEAM-X", sinceRevision: 5 });
  assert.equal(instances[0].closed, true);
  assert.equal(instances.length, 2);

  client.unsubscribe();
  assert.equal(instances[1].closed, true);
  assert.equal(client.status().streaming, false);
});
