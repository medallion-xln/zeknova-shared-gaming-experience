# ZGE-23 acceptance report

**Verdict — PARTIAL.** All five worlds are available in the local World Library at revision 4. They survive a PHP and browser restart and open in Studio and the game. The measured frame-time and quality targets remain below their release gates.

| Gate | Result | Evidence |
| --- | --- | --- |
| World count | PASS | Five variations plus the canonical campaign appear in the library. |
| Editor authoring | PASS | Five Studio projects created, edited, saved and published through the supported editor workflow. Verdant Reclamation passed a full restart before the other four were authored. |
| Persistence | PASS | Five published revision digests matched after stopping and relaunching PHP and Chromium. Native terrain digests matched after refresh. |
| Accessibility | PASS | All five open from their game and Studio links. Five nested-path Studio playtests also loaded and moved an officer with keyboard input. |
| Distinctiveness | PASS | Five different native height grids, road and channel geometries, and authored hubs. The gallery shows variations in relief, silhouette, settlement placement and atmosphere. |
| Biomes | PASS | Five active biome regions in each variant. The browser traversed the native route graph and rendered twenty-five biome views. |
| Campaign | PARTIAL | Twelve correct native guardian identities and ordered, reachable arenas in each world. All three combat phases and recovery windows were exercised in each arena. Normal progression staged the first guardian after an in-memory readiness fixture. A player-earned twelve-mission progression remains unverified. |
| Construction | PASS | Clear, reachable starter plots, six reachable authored deposits per world, and working native Solar Grid and Water Works placement in each world. Late-game utility placement across the entire campaign remains part of the campaign gate. |
| Integrity | PASS | The canonical world source SHA-256 is unchanged. |
| Isolation | PASS | Variation playtests and launches made zero outbound team mutations. The five Studio playtests preserved the enrolled team's save and used the selected world identity. Persistent team campaigns continue to use the canonical world. |
| Studio | PASS | Controlled edits survived acknowledgement, reload and publication. Historical releases retained their digests. The browser opened a separate gameplay tab from each Studio. A disposable Studio publication check rejected working-copy edits until the new draft was saved. |
| Quality | FAIL | Rubric scores ranged from 7.63 to 8.13 of 10. The available browser and visual evidence supports a local assessment. Independent human release certification remains open. |
| Performance | FAIL | See the measured p95 gate, per-biome intervals and memory in the performance report. |
| Recovery | PASS | The storage regression exercised stale concurrent writes, invalid projects and prefab references, unauthorized writes, revision restore, stored digest corruption, and a pending file left by an interrupted commit. |

The game survey tested 60 rehearsals and 180 combat phases with the native combat manager. It checked the live heightfield and collision system and sampled up to eight escape directions per arena. Rehearsals awarded zero campaign rewards. The first-mission readiness fixture then exercised normal encounter routing and one reward in every world. The guardian capture for each world uses an active Serephina rehearsal. [Browser evidence](evidence/zge23/review.json) · [Full capture gallery](evidence/zge23/gallery.html)

| Regression or evidence suite | Outcome |
| --- | --- |
| Engine package suite | 347 passed, 0 failed |
| Studio game and missions | 16 passed, 0 failed |
| World Library storage lifecycle | 1 passed, 0 failed |
| Existing campaign feasibility, recovery and construction objectives | 51 feasibility checks passed. Stormback recovery, supply route and 63 aid checks passed. |
| Existing guardian routing and physics | 12 canonical routes verified. Fixed-step, sweep, beam and cone checks passed. |
| World surveys | 5 successful launches, 5 refreshes, 55 screenshots and 25 timed biome scenes. |
| Studio playtests | 5 successful isolated visits. Ancient Convergence's three proximity-driven alignment stations resolved in order. |
| Source checks | Structural validation passed. |

The first survey detected steep and wet arena approaches. Graded paths were added, and all 60 final approaches passed. The construction probe later caught insufficient starting credits for the Solar Grid. A collectible settlement reserve and an expanded Highlands iron deposit resolved the fresh-visit purchase. [Earlier approach audit](evidence/zge23/approach-audit.json) · [Final release restart](evidence/zge23/release-restart.json)
