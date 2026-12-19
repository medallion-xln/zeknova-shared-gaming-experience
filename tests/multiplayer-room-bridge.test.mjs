import test from "node:test";
import assert from "node:assert/strict";
import { installLiveMultiplayerStream } from "../src/multiplayer/MultiplayerRoomBridge.js";
import { MultiplayerClient } from "../src/multiplayer/MultiplayerClient.js";

test("installLiveMultiplayerStream skips disabled, demo, and file: launches", () => {
  const room = { lastRevision: 0, connected: false, applyWorld() {}, applyPlayers() {}, dispose() {} };
  const game = { multiplayerRoom: room, campaignId: "c1" };
  const user = { teamCode: "TEAM-1" };

  assert.equal(installLiveMultiplayerStream(game, user, { params: new URLSearchParams("sse=0") }).reason, "disabled");
  assert.equal(installLiveMultiplayerStream(game, user, { params: new URLSearchParams("demo=1") }).reason, "offline-mode");
  assert.equal(installLiveMultiplayerStream(game, user, { protocol: "file:" }).reason, "offline-mode");
  assert.equal(installLiveMultiplayerStream({}, user).reason, "unavailable");
});

test("installLiveMultiplayerStream pushes newer revisions, ignores stale ones, and cleans up via room.dispose", () => {
  const listeners = new Map();
  let closed = false;
  const fakeEs = {
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type) { listeners.delete(type); },
    close() { closed = true; },
  };
  const client = new MultiplayerClient({ eventSourceFactory: () => fakeEs });

  let appliedWorlds = 0;
  let appliedPlayers = 0;
  let originalDisposeCalls = 0;
  const originalDispose = () => { originalDisposeCalls++; };
  const room = {
    lastRevision: 2,
    connected: false,
    applyWorld() { appliedWorlds++; },
    applyPlayers() { appliedPlayers++; },
    dispose: originalDispose,
  };
  const game = { multiplayerRoom: room, campaignId: "camp-1", disposed: false };
  const handle = installLiveMultiplayerStream(game, { teamCode: "TEAM-1" }, { client });
  assert.equal(handle.active, true);

  // Stale revision (<= 2) is ignored.
  listeners.get("room")({ data: JSON.stringify({ revision: 2, world: {}, players: [] }) });
  assert.equal(appliedWorlds, 0);
  assert.equal(appliedPlayers, 0);

  // Newer revision updates room state.
  listeners.get("room")({ data: JSON.stringify({ revision: 3, world: { buildings: [] }, players: [{ clientId: "p2" }] }) });
  assert.equal(room.lastRevision, 3);
  assert.equal(room.connected, true);
  assert.equal(appliedWorlds, 1);
  assert.equal(appliedPlayers, 1);

  // Disposing the room also closes the SSE stream and restores room.dispose cleanly.
  room.dispose();
  assert.equal(closed, true);
  assert.equal(originalDisposeCalls, 1);
  assert.equal(room.dispose, originalDispose);

  // Second handle.dispose() is a safe no-op.
  handle.dispose();
  assert.equal(originalDisposeCalls, 1);
});
