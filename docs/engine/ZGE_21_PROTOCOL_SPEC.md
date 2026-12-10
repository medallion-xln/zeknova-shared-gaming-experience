# ZGE-21 implemented protocol

Source of truth: `api/authority.php`, `api/authority/WorldAuthority.php`, `src/multiplayer/AuthorityClient.js`.

## Envelope and authorization

POST `api/authority.php`, same-origin JSON, `X-ZGE-Authority: 1`, existing authenticated PHP cookie. Declared or actual body >8192 bytes rejects with 413; invalid/deep JSON with 400; top-level non-object, unknown fields, unsupported protocol/action and invalid field types with 422. A supplied Origin must exactly match the request scheme/host. No CORS admission is granted. The custom header blocks simple cross-origin form requests. Feature/environment/loopback gate rejection is 404 before opening a PHP session/store.

Every request includes `protocol: "zeknova.authority.v1"`, `action`, `worldId`. The world ID is `calibration-` plus the first 24 hex characters of SHA-256 of the server-normalized authenticated team code (uppercase ASCII A-Z/0-9/underscore/hyphen). World selection never changes membership; mismatch is 403. A random persisted `epoch` identifies this checkpoint generation. Canonical `version` increments once per join/renewal or accepted input batch, including stationary movement ticks; polls and identical retries do not increment it.

## Join

```json
{"protocol":"zeknova.authority.v1","action":"join","worldId":"calibration-<team-hash>"}
```

No player ID is accepted. The server creates/resumes the PHP-session principal, rotates its secret, zeroes velocity/time credit, checkpoints, and returns a snapshot plus `grant: {token, expiresMs, playerId}`. Grant expiry is server Unix milliseconds (+900000). Secrets are returned only on join and held in client memory; checkpoint stores hashes. Join permits no extra fields. Capacity >16 distinct principals rejects with 429. The same principal can reconnect at capacity.

## Sync

```json
{"protocol":"zeknova.authority.v1","action":"sync","worldId":"calibration-<team-hash>","epoch":"<generation>","token":"<64-hex-secret>","afterVersion":12}
```

Token/session mismatch is 403; expired grant 401; expired underlying PHP login 401. Epoch mismatch or future cursor is 409. `afterVersion` is optional (or null) for a full snapshot, otherwise an integer 0..2147483647. No arbitrary filters/player selection are accepted.

## Input

The sync envelope with `action: "input"` adds a list of 1..4 `inputs`:

```json
[{"seq":1,"kind":"move","x":1,"z":0},
 {"seq":2,"kind":"calibrate","station":"east"}]
```

Movement directions are finite JSON numbers in [-1,1], normalized to unit magnitude. Each consumes exactly 50 ms of server-earned time (credit capped at 200 ms); insufficient credit is 429. Speed 4 m/s, acceleration 12 m/s², collision radius .45, bounds and obstacle rectangles are fixed in `layout`. No x/y/z final pose, dt, timestamps, health, damage, inventories, construction, mission results or scores are accepted. Those extra fields or intent kinds reject with 422.

Sequences are integers 1..2147483647, strictly next after the durable floor. Gaps reject with 409. Last 32 accepted per-principal inputs retain a normalized-payload digest: an identical retry is acknowledged without mutation; changed-payload or older-than-receipt replays reject with 409. Object key order and integer/float direction representation do not change the normalized digest. A batch rejects atomically if any intent fails. Duplicate prefixes can accompany subsequent next inputs.

Calibration requires `station` west/east, authoritative distance <=1 m, an unclaimed pad, a principal that has not contributed, and an incomplete objective. Violations are 409. Completion needs two distinct principal IDs. Reward flags and credits update in the same checkpoint as objective completion, exactly once. No reward-claim message exists.

## Replication responses

All successful messages include `protocol`, `worldId`, `epoch`, `version`, `kind`, `playerId`, `selfSeq`, `acks`, and measurement-only `metrics`. Public player records include id/displayName/x/z/vx/vz/seq/credits/rewardGranted; identity bindings, clocks, hashes and receipts are omitted. Y is the constant `layout.y`.

A snapshot includes `state: {players: {"<principal>": player}, objective}`, plus `layout` (id, bounds, y, radius, speed, acceleration, tickMs, obstacles, stations, stationRadius). Objective is `{id: "relay-calibration", stations: {west/east: principal}, complete}`; PHP serializes empty stations as `[]`, populated maps as objects. Clients use object keys/values for both forms.

A delta includes `fromVersion` and `updates`, each `{version, players: {principal: full-player-upsert}, objective: full-objective}`. Every version in the range must be present. Deltas replace player records rather than arithmetically adding progress. Cursor older than the retained 128 updates receives a full snapshot. No player deletions occur in this bounded slice.

Clients ignore stale/duplicate versions, reject foreign worlds/epochs, and never partially apply an invalid delta. A gap/overlap requests a snapshot; only explicit rejoin changes epoch/world. `selfSeq` retires pending inputs; remaining movement inputs replay over canonical state for prediction. Same-version snapshots may clear a recovery request. One outstanding request limits reordering; explicit replica tests also inject reordered/duplicate packets.

## Error and persistence semantics

Errors are JSON `{error: "reason"}`; 405 wrong method, 415 missing JSON/header, 400 malformed JSON, 401 expiry/login, 403 identity/world/origin, 404 disabled, 409 sequence/epoch/objective conflict, 413 body size, 422 invalid schema/intent, 429 time/capacity and 503 lock/store/checkpoint failure. No rejected input changes canonical checkpoint bytes. A lost HTTP response after commit is ambiguous to the client; retry the identical sequence or sync. The stable lock file may be created by an admitted invalid request but is not canonical world state.

Metrics report processingMs (after bootstrap/authentication), lockWaitMs, updateMs (validation/simulation/response projection), checkpointMs (encoding and optional write/fsync/rename), checkpointBytes (zero for read-only polls/retries). Network byte metrics in the client count UTF-8 JSON payloads only, excluding HTTP/TLS headers. They are not gameplay inputs or performance promises.
