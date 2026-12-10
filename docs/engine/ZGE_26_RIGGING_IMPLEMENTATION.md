# ZGE-26 universal rigging and animation implementation

**Verdict · PARTIAL.** All 31 roster entries have an inventory and a qualification record. All three officer ranks passed the sampled gameplay sequence in each of the six worlds. Full character certification remains open because the authored library and visual acceptance checks do not yet cover every required motion.

[Character inventory](evidence/zge26-rigging/character-inventory.json) · [Per-character results](evidence/zge26-rigging-followup/roster-results.json) · [Humanoid joint and socket standard](../../scripts/zge26-rigging/humanoid.json)

## Asset and runtime changes

| Area | Implementation and evidence |
| --- | --- |
| Native run clips | The animation-only exporter now decodes Meshopt-compressed buffer views before writing them. Six new run GLBs retain all 432 original tracks and their decoded samples exactly. Original assets remain available. The runtime checks track binding and falls back to the original GLB if the compact clip fails. The browser exercised the fallback by denying the compact asset request. [Exact comparison](evidence/zge26-rigging-followup/compact-runs.json) · [Browser transfer and fallback](evidence/zge26-rigging-followup/compact-browser.json) |
| Officer presentation | Ground correction and extraction recovery are connected to the native officer. Sideways pose offsets run before foot IK. Grounded contact uses the native walking surface. Directional pose and bounded neck and head offsets follow the accepted movement and aim states. Existing weapon IK and projectile alignment remain in place. Locomotion still uses the original native clips with procedural directional corrections. [Native results](evidence/zge26-rigging-followup/native-worlds.json) |
| Native enemies and residents | Their shared mixer keeps cycle phase when switching between walk and run, settles a stationary blend, and releases each instance’s mixer and skeleton. The six enemy rigs used real native spawns and combat, including the Juggernaut. Both resident types moved with their animated rigs. [Enemy loads](evidence/zge26-rigging-followup/enemy-archetypes.json) · [Patrol victories](evidence/zge26-rigging-followup/patrols.json) · [Juggernaut](evidence/zge26-rigging-followup/juggernaut.json) · [Residents](evidence/zge26-rigging-followup/residents.json) |
| Guardians | Serephina and Sentinel Prime use a single mixer per render graph, with normalized interruption weights and recovery to the latest accepted stance. Max keeps the existing mechanical pivots, smoothed stride and recoil. The other guardian models retain their established armatures, effects and native encounter logic. [Staged phase, dodge and exit checks](evidence/zge26-rigging-followup/guardian-practice.json) |
| Forest authority | Remote officers use the existing Ensign body and a capsule fallback. Accepted replica movement and fire events drive the render pose. Serephina uses the same clip controller to respond to accepted warning cues. The expedition completed with two independently authenticated officers after a server restart and a phase-two reconnect. Both browsers observed peer walking and firing and all three Serephina cast phases. Server movement, damage, encounter outcomes and single rewards were preserved. [Forest browser trace](evidence/zge26-rigging-followup/forest-expedition.json) |
| Studio | The existing workspace previews embedded and compatible companion clips, raw and blended playback, joint hierarchy and local rotations, camera presets, and available socket axes. The officer preview applies the native grounding solver against a flat floor and displays planted ankle targets. The capsule uses the native 1.82 m height and 0.34 m radius. Posed bounds are evaluated before fitting the view. Clip, viewpoint, speed and display settings persist by project in local storage. Studio currently saves review preferences, with runtime motion selected by the versioned asset registry. [Reload and foot-target test](evidence/zge26-rigging-followup/studio.json) · [Ensign guide before](evidence/zge26-rigging-followup/studio-ensign-before.jpg) · [Ensign guide after](evidence/zge26-rigging-followup/studio-ensign-collider.jpg) |

The controller applies playback and render-only pose corrections. Native gameplay or the authoritative replica owns actor placement, collision, health, and rewards. The retarget export tool preserves target bind translations and authors rotation channels for mapped joints.

## Browser qualification

| Surface | Result |
| --- | --- |
| Six worlds × Ensign, Lieutenant and Captain | **18/18 passed on WebGPU.** Movement, backward and lateral actions, jump and landing, three weapon configurations, and native extraction and recovery were sampled. The lethal-health precondition was injected for the recovery cases. All six Ensign runs used the existing rolling-fire action. The other ranks retained their existing abilities. |
| WebGL | The Verdant Captain route also passed using the existing WebGL fallback. |
| Interior | The browser used movement keys to pass the doorway, contract and recover the shoulder camera, and rise 0.36 m under the test ceiling. The fixture adds a corridor to a private Verdant visit. |
| Enemy motion | The five Verdant patrol roles were defeated through gameplay input. A separate native Juggernaut encounter also passed. The native spawner load fixture sampled changing joints for all six roles and confirmed compact requests for the five mapped enemy run clips. |
| All 12 campaign guardians | The browser loaded their HQ assets, exercised their three phases and native pattern output, sampled the existing dodge action, and verified encounter exit. The fixture selected phases with staged health and used native rehearsal rules. Max’s stand-down was exercised in that fixture. |
| NPCs and multiplayer | Two resident types exercised live roaming. Five villagers and two travelers had both world displacement and changing skeletal playback in the sample. Both Forest peers rendered each other’s walk and firing events after reconnect. |

The first captured matrix had three jump or landing timeouts. In the final matrix, when the spawn approach obstructed the jump route, the harness used the published map’s existing desert patrol travel point and then normal keys. Landing takes presentation priority over transient hit and fire overlays so the native landing pose can be observed. The browser checks cover the specified routes. [Pre-edit baseline](evidence/zge26-rigging-followup/native-before.json) · [First matrix](evidence/zge26-rigging-followup/native-first-matrix.json) · [Final matrix](evidence/zge26-rigging-followup/native-worlds.json) · [WebGL](evidence/zge26-rigging-followup/webgl.json) · [Interior](evidence/zge26-rigging-followup/interior.json)

All 54 sampled shots emitted with maximum barrel-to-endpoint error below 0.000002 degrees. The 36 sampled two-handed configurations stayed below the existing 8 cm secondary grip threshold. These readings come from the accepted shot callback. Continuous finger contact and all target hit volumes still need visual review.

[Serephina front](evidence/zge26-rigging-followup/studio-serephina-front.jpg) · [Side](evidence/zge26-rigging-followup/studio-serephina-side.jpg) · [Rear](evidence/zge26-rigging-followup/studio-serephina-rear.jpg) · [Serephina in gameplay](evidence/zge26-rigging-followup/gameplay-forest_serephina.jpg) · [Sentinel Prime in gameplay](evidence/zge26-rigging-followup/gameplay-highlands_sentinel_prime.jpg) · [Max in gameplay](evidence/zge26-rigging-followup/gameplay-forest_max_orphanage.jpg)

## Structural and performance comparisons

- **Original model integrity.** SHA-256 matches the pre-edit inventory for all 122 original GLBs. The six compatible motion-only GLBs bring the decode inventory to 128 assets and 117 clip entries. Of these, 111 passed. The six original corrupt standalone exports remain quarantined. [Asset decode audit](evidence/zge26-rigging-followup/assets.json)
- **Blender audit.** All 25 unique roster models with asset paths imported. Twenty-two had active animation bounds sampled at up to five frames. Bound skin vertices passed the weight sum and four-influence checks. Rigid and fallback cases have separate structural results. Motion at extremes, deformation quality and high-resolution texture appearance require review. [Blender roster audit](evidence/zge26-rigging-followup/blender-roster.json)
- **Run data.** Combined full run files measured **2,605,884 bytes** versus **152,780 bytes** for the motion-only files, a 94.1% reduction. The Juggernaut browser transferred **466,968 → 25,232 bytes** with matching run samples. Native load timing varied across the two trials per variant, so this is a transfer-size result. [Run data](evidence/zge26-rigging-followup/compact-runs.json) · [Browser transfers](evidence/zge26-rigging-followup/compact-browser.json)
- **Ground correction.** Across 106 sampled planted ankle targets on the final matrix, mean error against the solver target went from **14.0 cm to 2.4 cm** within the same pose. This metric uses the solver’s estimated sole offset. Continuous boot contact and slide remain open. In one matched Verdant Captain route with the feature off and on, the observed cumulative officer CPU averages were **0.167 and 0.160 ms/frame**. Device-wide CPU and GPU budgets remain open. [Off](evidence/zge26-rigging-followup/grounding-off.json) · [On](evidence/zge26-rigging-followup/grounding-on.json) · [Visual comparison](evidence/zge26-rigging-followup/grounding-on.jpg)

## Blender and Mixamo handoff

The three existing neutral FBXs under `.local/zge26-rigging-handoff/` remain available for Ensign, Lieutenant and Captain. Their manifest records the source files and SHA-256. The local retarget example uses repository-authored motion. The Mixamo workflow remains at local handoff. Adobe’s auto-rigger needs a compatible neutral humanoid model and a signed-in Adobe ID. An authorized owner can review the FBX, upload it, place the markers, and return the exported motion FBX for the existing Blender retarget command. [Handoff manifest](evidence/zge26-rigging/blender-handoff.json) · [Preparation and retarget commands](ZGE_26_RIGGING_CERTIFICATION.md#local-blender-and-adobe-handoff) · [Adobe workflow](https://helpx.adobe.com/creative-cloud/help/mixamo-rigging-animation.html) · [Mixamo requirements](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html)

## Reproduction and release gates

```sh
EVIDENCE=docs/engine/evidence/zge26-rigging-followup
INVENTORY=docs/engine/evidence/zge26-rigging/character-inventory.json
python3 scripts/zge26-rigging/inventory.py --output "$INVENTORY"
node scripts/zge26-rigging/compact-runs.mjs "$EVIDENCE/compact-runs.json" --verify
node scripts/zge26-rigging/validate-assets.mjs "$INVENTORY" "$EVIDENCE/assets.json"
node scripts/zge26-rigging/blender-roster.mjs "$INVENTORY" "$EVIDENCE/blender-roster.json"
node scripts/zge26-rigging/browser.mjs .local/rig-evidence --all-ranks
node scripts/zge26-rigging/browser.mjs .local/rig-webgl zeknova-verdant-reclamation --rank=captain --webgl
node scripts/zge26-rigging/guardians.mjs .local/rig-guardians
node scripts/zge26-rigging/enemies.mjs .local/rig-enemies
node scripts/zge26-rigging/juggernaut.mjs .local/rig-juggernaut
node scripts/zge26-rigging/residents.mjs .local/rig-residents.json
node scripts/zge26-rigging/studio.mjs .local/rig-studio
ZGE25_PATROL_EVIDENCE=.local/rig-patrols node scripts/zge25-patrols.mjs zeknova-verdant-reclamation
node scripts/zge25-interior.mjs .local/rig-interior
node scripts/zge26-rigging/compact-browser.mjs .local/compact-browser.json
node scripts/zge26-coop-browser.mjs .local/rig-forest
node scripts/zge26-rigging/roster-results.mjs "$INVENTORY" "$EVIDENCE"
npm run test:gameplay-release
```

`rigCompact=0` selects the original run GLBs and `rigGrounding=0` disables the officer ground correction for comparison. Source reconstruction and lineage checks passed. All 25 focused rigging, alignment, lineage and authority tests passed. The gameplay release suite and 93 SDK, asset and compatibility tests also passed. The implementation remains local to the working tree.

Full production acceptance still requires authored directional, pivot, attack, defeat and recovery clips for incomplete characters, continuous sole and grip/contact signoff, clip masking, custom creature deformation review, Studio-authored runtime edits, support-command coverage, and long-session renderer and asset-memory budgets. The original art stays available for these reviews. Ratings reflect the samples in this report, with visual quality **7/10**, animation quality **6/10**, and gameplay readiness **7/10**. Full character certification count is zero under the requested roster-wide criteria. Production release readiness remains false.
