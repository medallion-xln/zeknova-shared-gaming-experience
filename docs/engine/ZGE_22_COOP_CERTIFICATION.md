# ZGE-22 cooperative certification

**Local Forest authority and final two-client runs pass. Persistent campaign combat certification is blocked.**

| Boundary | Decision | Evidence |
| --- | --- | --- |
| Admission | PASS for local rehearsal | Requires the local server switch, loopback client, authenticated officer, team-derived Forest world and current session grant. The calibration world remains separate. |
| Combat ownership | PASS for local rehearsal | Clients submit sequenced move, fire, dash, rescue and ready intents. PHP computes contact, position, aim acceptance, damage, phase and resolution. Rejected batches leave the checkpoint untouched. |
| Cooperation | PASS for two officers | Two independently authenticated browser profiles joined the same round, used the HUD fire action, alternated shots during a rest and observed the identical final objective. |
| Solo and rescue | PASS for server rules | Solo input simulation traversed all three phases. The rule test covers a nearby teammate revive, dash collision and immunity, cooldown, replay, rematch and an absent teammate at wipe. |
| Reconnect | PASS for local browser reload | One context lost its network, then reopened with the same authenticated session while the other officer kept the round alive. Both subsequently finished together. The server drops unattended tick backlogs. |
| Settlement and rewards | PASS for practice isolation | The browser test checks the temporary PHP data directory for team-save and room records after completion. The Forest awards zero campaign credits. Solo practice records outcomes in memory. |
| Twelve-boss shared campaign | BLOCKED | The persistent multiplayer room still accepts client-authored damage and completions. The new campaign profiles are confined to a loopback, transport-isolated solo visit. Shared promotion requires server-owned actors and collision plus an atomic, idempotent progression transaction. |
| Deployment and load | Unverified | Two loopback browser contexts do not exercise hosted latency, a full 16-slot roster, mobile loss patterns, long session renewal, or sustained server throughput. |

One earlier WebGL2 run completed with matching authoritative results but reported four uncaught fetch errors during the test that interrupted connectivity. The instrumented rerun finished with zero page exceptions. The earlier failure is retained in evidence/zge22/webgl-reconnect-errors.json. Its cause remains unconfirmed.

Joining and reloading reuse the session principal and issue a fresh grant. A server checkpoint preserves the roster, input sequence, current phrase and outcome. A 6 s absence grace period prevents a disconnected officer from keeping a failed round open. Separate real HTTP tests restarted PHP and reopened both Forest and calibration checkpoints. The Forest test verified the original epoch, round, accepted sequence and health after restart. The browser evidence exercises client reconnect during a live fight.

Reproduce with `npm run test:combat22` and `node scripts/zge22-forest-browser.mjs`. The browser script writes the final phase list, duet count, errors and status in evidence/zge22/forest-browser.json. Its WebGL2 counterpart is forest-browser-webgl.json. The campaign browser audit checks actual practice reward records and the absence of persistent team and room writes.
