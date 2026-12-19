import { MultiplayerClient } from "./MultiplayerClient.js";

/**
 * Connects the live compatibility `game.multiplayerRoom` loop to the real-time
 * Server-Sent Events push endpoint (`api/multiplayer-stream.php`) so peer
 * movements, builds, and authoritative commands arrive without waiting for the
 * next HTTP poll interval.
 *
 * @param {any} game
 * @param {any} user
 * @param {object} [options]
 * @param {URLSearchParams} [options.params]
 * @param {MultiplayerClient | null} [options.client]
 * @param {string} [options.protocol]
 * @param {((event: any) => void) | null} [options.onError]
 */
export function installLiveMultiplayerStream(
  game,
  user,
  {
    params = new URLSearchParams(),
    client = null,
    protocol = globalThis.location?.protocol ?? "http:",
    onError = null,
  } = {},
) {
  const room = game?.multiplayerRoom ?? null;
  if (!room || !user?.teamCode) {
    return { active: false, reason: "unavailable", client: null, dispose() {} };
  }
  if (params.get("sse") === "0") {
    return { active: false, reason: "disabled", client: null, dispose() {} };
  }
  if (params.has("demo") || protocol === "file:") {
    return { active: false, reason: "offline-mode", client: null, dispose() {} };
  }

  const streamClient = client ?? new MultiplayerClient();
  let disposed = false;

  const originalDispose = typeof room.dispose === "function" ? room.dispose : null;
  const wrappedDispose = function (...args) {
    dispose();
    return originalDispose?.apply(this, args);
  };

  const sub = streamClient.subscribe({
    teamCode: String(user.teamCode),
    campaignId: String(game.campaignId ?? "initial"),
    sinceRevision: Number(room.lastRevision ?? 0),
    onUpdate(data) {
      if (disposed || game.disposed) return;
      const incomingRevision = Number(data?.revision ?? 0);
      if (!Number.isFinite(incomingRevision) || incomingRevision <= Number(room.lastRevision ?? 0)) {
        return;
      }
      room.lastRevision = incomingRevision;
      room.connected = true;
      if (data.world && typeof data.world === "object") {
        room.applyWorld?.(data.world);
      }
      if (Array.isArray(data.players)) {
        room.applyPlayers?.(data.players);
      }
    },
    onError(event) {
      if (disposed) return;
      onError?.(event);
    },
  });

  if (!sub.active) {
    return { active: false, reason: sub.reason ?? "unsupported", client: streamClient, dispose() {} };
  }

  room.dispose = wrappedDispose;

  function dispose() {
    if (disposed) return;
    disposed = true;
    sub.close();
    if (room.dispose === wrappedDispose) {
      room.dispose = originalDispose;
    }
  }

  return { active: true, reason: null, client: streamClient, dispose };
}
