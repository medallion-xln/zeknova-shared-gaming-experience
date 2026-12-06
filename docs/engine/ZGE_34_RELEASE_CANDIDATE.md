# ZGE-34 release and integration review

**Verdict — PARTIAL.** The current isolated build can be used for a local playtest. A public release and authentic Sentinel capture remain gated. Campaign evidence covers the historical assisted playthrough and the current mechanical progression checks. The owner requested the human checklist for a later session.

## Release evidence

| Area | Result | Evidence and limits |
|---|---|---|
| Source and reproducibility | Scoped local pass | A freshly assembled copy installed from the lockfile, rebuilt the compatibility and model artifacts, and passed lineage and SDK checks. The served shipping and rebuilt candidate module hashes differ as documented. Each was launched in its respective browser lane. The active checkout still contains parallel work and the older Sentinel binding still matches 25 of 43 files. |
| Campaign progression | Mechanical pass, 12/12 | The current lifecycle suite passed 479 assertions. Its replay of the old cursor selects defeated Tower One while eight encounters still remain. The current director advances to eligible Governance with the Forest Communications Hub still absent. A completed campaign stays completed after infrastructure loss. The previously published browser run completed 12/12 using assisted travel, economy, and health. |
| Unassisted campaign and human playtest | Partial automation and deferred human session | An ordinary-input opening run enlisted, entered field training, walked 10 meters, harvested twice, and opened the construction HUD. The driver used scene information to route its movement. A repeat with a fresh world did not reach the harvest prompt within the route budget. No unassisted Guardian was completed. |
| Combat quality | Partial | The historical run observed all twelve Guardians and grades of C. The authored pattern checks passed for all twelve. Five input drills exercised one staged Serephina encounter. The weak-point drill recorded no verified weak-point aim and the combined drill attempted a special without a verified attribution. None earned an observed grade. The scoring function accepted fixed synthetic profiles from C through S+. |
| Communications Hub recovery | Local browser pass | Native sabotage destroyed the hub. Reload preserved the outage, HUD instructions, exact wreck waypoint, and prior Guardian victory. Ordinary repair input restored the data link and survived another reload. |
| Solar Grid recovery | Local browser pass | A 25-hull Solar Grid supplied power until native sabotage destroyed it. The downstream hub was unpowered and the HUD identified the Solar Grid dependency after reload. With the officer deliberately downed in the fixture, the native extraction sequence charged 15 credits and preserved the outage and Guardian reward. Insufficient minerals left the wreck at zero. Funded recovery restored service and persisted through reload. |
| Team reset and archive | Scoped pass after repair | Two independently authenticated officers submitted saves and observed the same shared buildings. Reset cleared the shared buildings for both. The first run archived the initiating officer's 150 instead of the team-best 400. The retest archived 400 and reset the active score to zero. An independent copy reproduced the corrected result. Stale-generation protection remains an open gate. |
| Forest authority expedition | Local two-officer browser pass | The pinned Forest world survived a PHP restart during combat, a disconnect and reconnect, concurrent duplicate intents, and fresh authentication. Both officers received the same server-owned settlement and the original reward receipt was retained. |
| Ordinary campaign multiplayer | Release blocker | Client-reported combat and scores remain a separate contract. Campaign qualification requires its own shared generation rejection and server-owned combat evidence. |
| Sentinel R0 | Local synthetic pass, authentic qualification pending | The local diagnostic fixture verified in-range and out-of-range structure observation, a native candidate menu, and deterministic Sentinel replay with zero dispatch and collector requests. A projectile record is available for the observed Spitter seam. Caller-attributed incumbent execution at a shared Forest decision window remains outstanding. |
| Performance | Scoped browser coverage | Chromium and WebKit exercised launch and construction controls. The Metal WebGPU workload ran 60 seconds each of open travel, combat, and Guardian activity. Browser performance observations and full memory certification are separate. |

[Source and rollback report](ZGE_34_REPRODUCTION.md) · [Unassisted protocol and human checklist](ZGE_34_UNASSISTED_PLAYTEST.md) · [R0 interface and noninterference review](ZGE_34_SENTINEL_R0_REVIEW.md)

## Guardian difficulty findings

The twelve-Guardian matrix records the grade, elapsed time, deaths, shots, specials, observed phases, and authored tactical forms per encounter. The assisted driver accumulated fifteen deaths. Five recorded encounters met or exceeded 300 seconds. The shipping grade formula assigns 25% to time and reduces that term to zero at 300 seconds. It also assigns 35% to avoidance, 20% to telegraph avoidance, 10% to team survival, and 10% to infrastructure protection. An officer death or repeated damage can therefore depress multiple terms during a long fight. The historical telemetry does not isolate the cause of each C. Difficulty changes need matched completed fights with per-component telemetry and a confirmed weak-point and weapon record.

[Twelve-Guardian and score matrix](evidence/zge34/guardian-matrix.json) · [Staged combat drills](evidence/zge34/combat-lanes.json) · [Pattern tests](evidence/zge34/guardian-patterns.log) · [Softlock regression](evidence/zge34/campaign-softlock.log)

## World recovery and multiplayer findings

| Check | Executed result |
|---|---|
| Structure hull, Utility graph, HUD and waypoint persistence | Communications fixture passed through two saves and reloads. Power fixture passed live grid sabotage, an unpowered surviving hub, targeted HUD dependency guidance, resource-shortage refusal, legitimate recovery, and another reload. |
| Death during an outage | Passed a staged downed officer through the shipping extraction lifecycle. The power grid stayed destroyed and the Guardian reward stayed recorded. The fixture starts extraction from zero health to isolate the persistence behavior. |
| Durable checkpoints and stale personal revision | Passed persistence and network regression. Restored distinct progression at campaign checkpoints 1, 4, 8 and 12, retried an identical save once, and rejected a stale personal revision. |
| Shared team reset and historical archive | Before the fix the published archive retained the initiating officer's score. After the fix the archive reads the shared team summary under the same lock used by ordinary saves. Regression and independent PHP retest passed. |
| Previous-generation writes and multiple persistence stores | Remains open. Client/server generation fencing and a consistent reset boundary spanning save and room state require a versioned compatibility design. |
| Other damaged infrastructure and prolonged recovery | Pending separate Water Works, transit, and larger multi-dependency layouts, as well as natural deaths during a human recovery. |

The bounded campaign migration is to define one server-issued world generation, validate it at the save and room write boundaries, and reconcile offline clients against the new generation before accepting progression data. Keep historical archives and private progression distinct from shared reset state. Migrate campaign combat and rewards by slice into server-owned outcomes with explicit replay and idempotency, using the Forest expedition as a reference. Review schema and rollout with both client and server owners before implementation.

[Communications regression](evidence/zge34/chromium-hub-r0.log) · [Power regression](evidence/zge34/power-recovery.json) · [Persistence regressions](evidence/zge34/persistence.log) · [Archive before](evidence/zge34/team-reset-before.json) · [Archive after](evidence/zge34/team-reset.json) · [Forest expedition](evidence/zge34/forest-coop/forest-expedition.json)

## Performance and memory

The local Chromium Metal WebGPU workload produced frame-time p50/p95/p99 of approximately **16.7/16.7/16.8 ms** in each 60-second scenario. Its main-frame CPU p95 was 5.4 ms during travel, 7.8 ms in combat, and 9.1 ms in the Guardian scenario. The travel lane recorded a 116.7 ms maximum frame gap and two long tasks, the largest 122 ms. Combat and Guardian maximum gaps were 66.6 and 33.3 ms. A refresh-limited frame distribution does not measure spare GPU capacity. The sample uses staged scenes on one Apple machine.

The unassisted opening diagnostic on Chromium WebGL observed approximately 16.7/16.8/33.3 ms p50/p95/p99 over its 30-second movement and UI window. The largest gap was 216.7 ms. Post-GC heap increased from 40.7 to 45.1 MB while loaded geometry and texture counts also rose. A separate 121-second WebGL input soak increased from 43.5 to 46.0 MB after GC, with textures rising from 47 to 72 and then holding at 72 in the last three samples. This short lane leaves long-session memory stability open. WebKit launched and rendered the construction HUD, with visible stalls in its short startup window. Concurrent lab load and different scenes limit comparisons across these runs. A repeated travel, construction, combat, and recovery soak with quiescent post-GC checkpoints is still needed.

[Sustained workload detail](evidence/zge34/sustained-detail.json) · [Chromium opening sample](evidence/zge34/isolated-chromium-webgl-initial.json) · [Post-GC WebGL soak](evidence/zge34/chromium-webgl-memory.json) · [Chromium WebGL binding](evidence/zge34/chromium-webgl-binding.json) · [Hardware WebGPU smoke](evidence/zge34/isolated-chromium-webgpu.json) · [Desktop WebKit smoke](evidence/zge34/isolated-webkit-webgl.json)

## Defect and repair registry

| Item | State | Evidence and decision |
|---|---|---|
| ZGE-34-A, reset loses team-best archive | P0 data integrity, fixed locally | Reproduced through normal team saves and reset. Corrected the shared score source and protected the snapshot with the shared save lock. PHP syntax, two-officer, persistence, and game reset checks passed. |
| ZGE-34-B, shared campaign generation fencing | P0 release blocker | Source review shows personal revision checks and a separate room generation. Complete shared previous-generation rejection requires a versioned compatibility change. |
| ZGE-34-C, complete runtime identity for Sentinel | Open | Current local served bytes are independently recorded. The historical binding still mismatches 18 files. Authentic capture is deferred until clean source review, matched noninterference and incumbent attribution. |
| ZGE-34-D, full player-experience and release ratings | Open | The assisted campaign and scoring test profiles cannot establish combat grade reachability, unassisted balance, or the 9/10 human quality target. |
| ZGE-34-E, profiling variability | Open | An aggregate test run under concurrent browser workload exceeded the visual theme switch budget at 5.273 ms. The isolated Picasso retry passed at 1.014 ms, and the subsequent full `npm test` passed at 1.995 ms. Browser samples also contain tail stalls. |

Validation found snapshot and harness issues during execution. The SDK snapshot initially omitted a committed movement baseline input. The browser byte reader now retries a same-origin GET when the protocol cannot retrieve an audio body. The power probe now follows the unpowered-hub HUD and advances the native extraction scheduler using a nonzero step. These corrections are recorded separately from gameplay product defects.

## Next release-gate decisions

1. **Local human playtest is available.** Set aside a dedicated fresh save for the checklist, record the historical and human campaigns separately, and review any blockers against the candidate digest.
2. **Source control remains at review.** Confirm the scoped archive fix and baseline manifest with the owners of the existing working-tree changes. Preserve the traceable rollback patch. No commit or deployment was performed.
3. **Public campaign multiplayer remains blocked.** Review the generation and scoring authority plan, then add clean two-officer reconnect, reset, and previous-generation compatibility evidence.
4. **Sentinel remains read-only R0.** Complete source binding and matched noninterference. Resolve the common vocabulary and incumbent attribution before seeking separate capture approval.
5. **Campaign experience and roadmap maturity remain unscored.** The full human campaign and higher-grade evidence are pending, and the sustained memory/platform matrix is partial.

**Release-candidate readiness — 4/10 evidence gates.** The four passing gates cover the isolated scoped build, campaign mechanics, core utility recovery, and platform smoke. The six open gates are release-bound identity, the full unassisted human run, higher grades observed through play, campaign multiplayer integrity, sustained memory/platform qualification, and authentic Sentinel integration. This count measures evidence coverage for this milestone.

[Complete final test rerun](evidence/zge34/npm-test-release-rerun.log)
