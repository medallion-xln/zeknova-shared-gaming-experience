# ZGE-34 Sentinel R0 interface review

ZekNova retains gameplay authority. Sentinel operates at R0 with read-only local observation and offline recommendations. ZGE-34 exercised existing local diagnostics in a disposable browser world. It made no Sentinel source changes, enabled no collector, ran no authentic capture, and issued zero Sentinel commands. Local fixture authority and external capture qualification are separate gates.

## Native interfaces and evidence

| Step | Current evidence | Requirement for owner review |
|---|---|---|
| Z1 perception | `NativePerceptionProducers` samples structure status after native interaction updates. The wreck entered the observer's structure slot within 5.5 units. The restored wreck was unknown from outside range and to the other faction. Resource discovery uses the nearest visible resource. The enemy hook uses visibility and distance. Combat admission requires applied damage and an identifiable subject. | Review occlusion expectations for the enemy visibility check, event deduplication, and absence of raw game state from the export before capture. Keep producer changes separately authorized. |
| Z2 legality | `captureForestDecisionMenu` uses the native Forest command context and one canonical V2 candidate set, including crew/patrol availability, target handles, recipients, legality and refusal reasons. Prime and the local baseline receive the same captured menu. | Bind one closed vocabulary end to end. The active local Strategic V2 menu contains thirteen actions. The older Forest V1 handoff and the development Prime catalog describe other vocabularies. Require mapping by semantic action and parameters under a versioned review. |
| Z3 incumbent | The native recorder observed a Spitter's projectile creation. The Forest ledger preserves genuine command lifecycle evidence where it exists. The fixture's authored enemy action has no same-window Forest action handle. | Require caller-attributed decision and execution from the actual scripted policy, the matching observation and native handle, and one unambiguous active or completed execution event. Player recovery input cannot furnish that provenance. |
| Z4 export | The synthetic R0 envelope produced the same record hash on replay. | Require a reviewed runtime identity, independent session manifest, exact observation and menu, separate recommendation and incumbent evidence, and a sealed integrity digest. Keep the legacy Stage 2F archive and ingestion contract separate. Apply export wiring after approval. |

[Native producers](../../src/game/NativePerceptionProducers.js) · [Native menu](../../src/game/ForestDecisionMenu.js) · [Recorder](../../src/game/ForestIncumbentRecorder.js) · [Local browser evidence](evidence/zge34/chromium-hub-r0.log)

## Noninterference and refusal results

The detached Forest integration tests compare command runtime snapshots with and without the read-only recorder around matched command execution. The local browser fixture checks game hull, command ledger, and Prime execution count across recommendation and replay. The Sentinel observatory passed 68 tests, including stale, missing, ambiguous and corrupted evidence, source mismatch, and rejection of acting authority. The earlier historical runtime binding still matches 25 of 43 paths. The matches are 15 of 31 ZekNova paths and 10 of 12 Sentinel paths.

The authentic noninterference gate remains open. Use two independent runs of a reviewed source-bound release with an identical initial save, input stream, seed and clock. Only the local read-only diagnostic flag differs. Hash per-quantum authoritative progression, combat, rewards, world and command records outside the observer. Compare action order, timing, and overhead against a currently agreed budget. Preserve uncertainty around missing/ambiguous data and require zero command dispatch. Seek separate owner authorization for the first authentic multi-action window after the matched run passes.

[Detached test results](evidence/zge34/r0-tests.log) · [Observatory regression](evidence/zge34/sentinel-observatory.log) · [Historical binding comparison](evidence/zge34/sentinel-historical-binding.json)
