# ZGE-22 combat audit

Reviewed the live launch in src/main.js, the README, mission objectives and ordered boss definitions, the twelve-model encounter attachment evidence, the reconstructed runtime's movement, weapons and guardian manager, and the ZGE-21 certification and browser test report.

| System | Current behavior | Decision for the Forest slice |
| --- | --- | --- |
| Player | Campaign exploration has WASD, sprint, companion movement, and a rank-dependent rolling shot. The native boss roll can grant 760 ms of immunity. | Give every rehearsal officer a direction-selected, short protected sidestep. Keep career unlocks intact. |
| Weapons | Campaign weapons already handle firing, reload, special attacks, weak points, impacts and role-specific reactions. | Rehearse one aimed pulse and a timed vulnerability. The server owns cooldown and damage. |
| Boss logic | The native manager owns three health bands, seeded attack orders, a 140/250 projectile pool, telegraphs, movement, and a reward ledger. New guardian IDs can fall back to a generic orbit. Serephina still schedules spore patterns. | Make the Forest slice an authored sequence of notes, breath and reply. |
| Art | Twelve Blender models loaded in their local campaign encounters. Serephina's embedded clips are Reverie and Resonance. The Forest kit includes canopy rosettes, choir crowns and a Mother Tree. | Reuse the model, clips and Forest meshes. |
| Ordinary enemies | Stalker ambushes, Saboteur raids, Spitter volleys, Skyray strafes, Burrower eruptions, Juggernaut tackles. | Preserve each archetype. A regional coordination pass depends on the Forest gate. |
| Multiplayer | Campaign room accepts client-reported damage and completion. The local ZGE-21 transport instead has authenticated epochs, durable snapshots, sequenced inputs, deduplicated receipts and a two-station exercise. | Extend that transport behind its existing local gate, using a distinct team world and checkpoint. No new campaign reward path. |
| Persistence and editor | Production progression, buildings, diplomacy and project playtests have existing owners. ZGE-21 reports a remaining extended Studio browser regression. | Isolate the combat rehearsal and exercise the existing regression lanes. |
| Performance | World report recorded a 58 ms Forest worst frame on M1 Pro. An encounter timing sample cannot substitute for full-device certification. | Use a fixed tick, finite pattern cardinality and two instanced projectile batches. Measure actual foreground render intervals. |

## Evidence used for the decisions

The canonical roster and health bands come from src/game/GameplayStates.js, Missions.js and BossSystem.js. The operating manager, projectile collision, defenses and reward integration were traced in src/runtime-reconstructed/compat/segments/06-world-missions-and-bosses.js and checked through the native browser runtime. Regional AI and the opening protection gate are in the gameplay compatibility segments and GameModeDirector.js. The asset and terrain review used artifacts/boss-rebuild/encounters.json and docs/world/WORLD_REBUILD_REPORT.md. The authority and Studio baseline used ZGE_21_SERVER_AUTHORITY_DESIGN.md, ZGE_21_CERTIFICATION.md and ZGE_21_TEST_REPORT.md. The combat changes were attached through the source launch layer without editing the governed compatibility bundle.
