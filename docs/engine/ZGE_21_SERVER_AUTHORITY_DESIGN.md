# ZGE-21 server authority design

## Implemented scope

The opt-in ZekNova outpost calibration deck uses the existing game entry, character, camera, WebGL renderer, PHP session, HTTP requests, and file checkpoint infrastructure pattern. `api/authority/WorldAuthority.php` contains game rules; `api/authority.php` supplies session authorization, admission, serialization and persistence. `src/multiplayer/AuthorityClient.js` handles prediction, replication and recovery; `AuthorityGame.js` attaches presentation to the existing game. No reusable engine or SDK interface was changed, and no Node gameplay service was added.

The deck is a versioned planar world at y=40, x/z in [-12,12], with an authoritative 0.45 m player radius and one static rectangular obstacle. Two distinct server-created principals must each reach and calibrate a different relay at x=-4 or x=4 within 1 m. Completion awards exactly 10 **isolated calibration credits** to each contributor. This is a new bounded cooperative training activity, not the campaign first-outpost mission or an authoritative campaign economy.

Intent contains only normalized direction or station selection plus a sequence. Authority validates identity, world, epoch, schema, sequence, time budget, collision and contribution predicates. Canonical state includes accepted player pose/velocity, sequence floors, objective participants and reward flags. Presentation predicts positions and interpolates remote markers; it cannot write final poses or results. Checkpoints persist accepted state and replay receipts.

## Server execution

PHP resolves fixed 50 ms steps on demand, speed <=4 m/s, acceleration <=12 m/s². Input magnitude is normalized. Two collision substeps prevent tunnelling at the declared speed. Client clocks, sprint multipliers, dt and final positions are not accepted. Server elapsed time funds at most 200 ms (four ticks) per principal; reconnect resets the budget and velocities without resetting progression. No free-running background simulation exists. Idle players do not coast while disconnected.

All world operations serialize on a stable `.lock` file, with a 200 ms admission deadline and 503 backpressure. A candidate world is computed transactionally, encoded before commit, written to a private pending file, flushed/fsynced, then renamed under the lock. Failure before rename leaves the prior checkpoint intact. A successful commit whose HTTP response is lost is recovered by identical sequence receipts or a snapshot. Every accepted batch is a checkpoint; no in-memory queue needs graceful shutdown draining. Pending files are ignored on restart and replaced on the next accepted write. Directory rename durability across power failure is not claimed; no directory fsync or replicated store is provided. Corrupt checkpoints fail closed and require operator recovery.

## Identity and boundaries

The existing PHP session/enrollment is required. A random principal is stored in that session per user/world binding; another session enrolling the same demo email receives a different principal. Grants contain 256-bit random secrets, are hashed at rest, bind to session ID and world, and expire after 15 minutes. Rejoining with the same still-authenticated PHP session rotates the grant and resumes the same principal/sequence/rewards. A stolen grant in another PHP session is rejected. Logging out removes access. Loss/expiry of the underlying PHP cookie/session does **not** provide account-level principal recovery; that is a production identity prerequisite.

Local demo enrollment is not proof of human/account identity. A local user can create multiple sessions, team codes or worlds, consume the 16-player capacity, or cooperate with themselves. The system is isolated for local certification, and is not a production authentication or anti-Sybil solution. Production Medallion enrollment is audited but intentionally cannot activate this endpoint.

## Feature gate and local execution

`npm run dev:authority` starts only loopback PHP through a Node process launcher. It supplies `ZEKNOVA_ENV=local`, `ZEKNOVA_AUTHORITY_ENABLED=1`, an explicit private repository-local `ZEKNOVA_AUTHORITY_DIR`, and isolated `ZEKNOVA_DATA_DIR`/PHP session paths. The printed URL includes `?game=zeknova&webgl=1&authority=1`. Open independent browser profiles, enlist separate officers on the same team, then launch. Private manual checkpoints survive stopping/restarting this launcher. Tests create and remove private fixture directories under `.local/zge21/`.

The endpoint evaluates its gate before normal bootstrap, and rejects production/default/remote calls with 404. The normal launch has no authority imports or requests. An explicit client opt-in must receive a server grant before the adapter runs. During the slice, browser fallback storage is shadowed in memory (existing campaign saves are neither imported nor overwritten), legacy campaign save/room/progression/reset traffic is intercepted and campaign simulation/actions are disabled locally. The server's security does not depend on these UI restrictions: legacy endpoints never read or write the separate authority checkpoint.

## Reliability and bounds

Maximum 16 principals/world, four unacknowledged client inputs, four intents/request, 8 KiB requests, 128 retained world updates, 32 receipts/principal, 256 recent metric samples/client. The durable sequence floor outlives receipt eviction: old inputs then reject instead of applying again. World directories are not automatically garbage-collected; number of locally created worlds is not globally quota-controlled. A full manual world requires an explicit isolated reset or future membership lifecycle design.

Clients use one in-flight request, a 2.5 s timeout, retry backoff up to 5 s, and stop generating prediction during recovery. An identical pending batch retries after response loss. Semantic rejection discards unaccepted prediction and requests a full snapshot. Expired authority grants or epoch changes rejoin through the PHP session. Authentication rejection stops polling. Remote markers interpolate toward accepted positions with a 10/s factor; there is no lag compensation, historical interpolation buffer, dynamic body collision or campaign terrain validation.

## Infrastructure prerequisites and deferred work

This slice needs PHP 8.1+ (8.5.9 tested), working same-host flock/atomic rename, a writable private local directory, and same-origin HTTP. CLI multiworker tests run on Unix. No WebSockets or high-frequency production PHP loop is assumed. Browser display used software WebGL; hardware renderer performance, internet hosting, proxy auth and multi-host locking are untested. Expanding to combat requires a supported simulation cadence, canonical terrain/entity manifests, validated damage/cooldowns and canonical inventory/mission transactions first.
