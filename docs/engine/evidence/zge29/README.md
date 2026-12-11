# ZGE-29 evidence

Report: [ZGE_29_END_TO_END_BASELINE.md](../../ZGE_29_END_TO_END_BASELINE.md)

| Path | Contents |
| --- | --- |
| `defect-registry.json` | Eight defects (D001–D008) and seven observations (O01–O07), each with reproduction, root cause, fix, files, regression test, evidence, and before/after values |
| `fixed-file-manifest.json` | Every modified or added source file with baseline and final SHA-256, plus the backup location and lineage note |
| `ROLLBACK.md` | Restore commands and partial-rollback switches |
| `receipts/` | Per-command suite results, baseline and post-fix (`suites-*`, `unwired-*`, `zge29-tests-post`) |
| `memory/` | Leak-probe block series, retainer paths, heap-snapshot diffs, sampling-profiler allocations, RenderObject churn, and the final mixed soaks |
| `performance/` | WebGL long-task attribution traces before and after D005 (summaries only; raw traces were parsed in memory) |
| `gameplay/` | Boot/world/movement matrices per rank and renderer, guardians, spawn safety, construction (26 types), combat, trees, states, death, multiplayer reconnect, co-op expedition, persistence, audio PCM |
| `screenshots/` | Campaign boot and survey worlds on WebGPU and on WebGL with D005 active |

Larger raw outputs (logs, every screenshot, Phase 0 hash manifest, original-file backups) are in `artifacts/zge29/`. Probes and diagnostics are in `scripts/zge29/`. To serve original files for A/B comparisons, set `ZGE29_ORIGINALS=<repo paths>` when running `leak-probe.mjs` or `boot-worlds.mjs`.
