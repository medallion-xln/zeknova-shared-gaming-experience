# ZGE-26 universal character rigging and animation

The follow-up implementation and current test evidence are recorded in the [ZGE-26 rigging implementation report](ZGE_26_RIGGING_IMPLEMENTATION.md).

**Verdict · PARTIAL. Production release readiness · false.** This pass integrates officer ground correction and recovery, replaces the presentation mixers for Serephina and Sentinel Prime, smooths Max's mechanical gait, and adds the Studio rig inspector. It preserves all 122 inventoried original GLBs and the existing encounter and player control paths. The full roster still requires motion authoring, deformation review and cross-platform gameplay qualification.

Audited checkout HEAD `01c1bf3edcadcec82c9cf283362ca3172f69eacd`. Tests used the local working tree, including the pre-existing ZGE gameplay and world changes. Browser data is from disposable local sessions. Changes were left in the working tree.

## Roster and asset qualification

| Category | Count | Evidence and disposition |
|---|---:|---|
| Playable officers | 3 | Ensign, Lieutenant and Captain use the existing 24-bone biped and the new grounded overlay. All three were sampled in native gameplay. The 1.82 m model target and 0.34 m collider radius verified on all six sampled world rows. |
| Support units | 3 | The Ensign scout is rigid art. The Lieutenant and Captain mechs are skinned and have walk/run source assets. Source and structural validation completed. Command-mode motion review remains open. |
| Native enemy archetypes | 6 | Stalker, Saboteur, Spitter, Skyray, Burrower and Juggernaut. All were inventoried and decoded. The Juggernaut's native approach, damage, defeat and skeletal death were recorded on one published map. Other role-specific combat and full motion sets remain open in this pass. |
| Campaign guardians | 12 | All twelve native guardian encounters loaded their HQ asset, entered the three scripted phases, emitted phase patterns, and exited in local staged browser practice. This used staged phase health, and Max also exercised stand-down. No earned campaign or per-guardian visual certification claim. |
| Residents, network, fallbacks and alternate source | 7 | Two resident role archetypes cover biome palettes and promotion to existing enemy rigs. One network representation, three procedural loading/fallback classes, and an alternate Lieutenant companion asset are explicitly inventoried. Live multiplayer animation and resident gait reviews are open. |
| **Total** | **31** | Archetypes/asset variants, excluding individual spawned actors. There are 21 skinned and two articulated rigid models among the 24 core officer/support/enemy/guardian entries. The static scout is the remaining core entry. No replacement production rigs were created. |

The inventory includes source paths, actual skeleton parents, vertex and indexed-triangle counts, weighted primitives, material and texture counts, root transforms, original and standard clip IDs, affected joints, structural flags and per-row certification. Classification as retargetable means the named joint map is available for local review. It does not certify shoulder deformation or Adobe acceptance. Full runtime collider values for enemies and guardian hit volumes remain tied to their individual game handlers and require per-route verification. [Machine-readable roster](evidence/zge26-rigging/character-inventory.json).

The expanded Three.js decode checked 122 GLBs and 111 clip entries. 105 clip entries passed structural/timing/binding validation. Six known standalone bad-timing exports remain quarantined. The original native loader audit independently passed 71 referenced assets and 68 clips. Decoding used headless image stubs and does not certify texture appearance. Blender also imported all three decoded officer bodies, finding no unweighted skin vertices, sums outside tolerance, or vertices exceeding four influences in that sample. [Decoded audit](evidence/zge26-rigging/decoded-assets.json) · [Original animation audit](evidence/zge26-rigging/native-animation-audit.txt) · [Officer Blender checks](evidence/zge26-rigging/blender-ensign.txt).

## What changed in gameplay

- **Officers.** The native mixer still supplies the base pose. Ground correction then samples the existing walk surface, estimates a stance foot, retains bounded world-space targets, solves thigh/shin angles, and applies a capped pelvis shift and foot tilt. The next native update restores every overridden transform first. Airborne, dodge, recovery, water traversal, flight, unsupported rigs and unreliable ground samples fall back to the native pose. Weapon aiming and two-hand placement execute after the ground layer.
- **Recovery.** The presentation layer recognizes a native health reset after death or extraction displacement. It clears transient grounded state and adds a short recovery pose after extraction. Native behavior controls the spawn location, health reset, credits and timing. Rolling-fire presentation now exposes its dodge state during the accepted native Ensign action. Other ranks' rolling-fire restriction is preserved. All twelve practice encounters recorded their existing tactical dodge cue.
- **Serephina and Sentinel Prime.** One mixer owns each attached visual graph. Crossfade weights remain normalized through interruptions. One-shot cues return to the latest accepted base stance, stale actions stop, and disposal uncaches the root. Serephina retains Reverie and Resonance on her 47-joint skin. Sentinel Prime retains its three rigid stance clips and three attack cues. The runtime uses accepted encounter inputs and never uses clip markers to decide damage, movement or phases.
- **Max and other custom rigs.** Max retains its rigid articulated asset, with exponential stride blending between movement and rest and the existing mechanical recoil. The Burrower keeps its 13-joint native skinned rig and authored walk/run. No new wings, fingers, quadruped rig, attack mechanics, or guardian mesh substitutions were introduced. Existing creature and procedural fallbacks remain available.

Gameplay positions, colliders and combat authority remain in the existing local or server path. Runtime mixers write presentation descendants only. The Blender candidate uses in-place animation with zero changing translation channels. Canonical network playback, complete foot locking and stair/sole calibration, full aim/look layering, upper/lower clip masks and all-gait state coverage are still open. [Officer integration](../../src/game/OfficerPresentation.js) · [Ground solver](../../src/game/animation/OfficerGrounding.js) · [Mixer controller](../../src/game/animation/CharacterMotion.js) · [Staged guardian results](evidence/zge26-rigging/guardians-staged.json).

## Browser and visual evidence

| Evidence | Result |
|---|---|
| World and officer matrix | Six native world rows passed movement/jump/land and sampled three equipped weapons. Verdant, Ancient Convergence, Ashfall, Eclipse and Shattered Frontier also passed staged lethal-health injection followed by native extraction and recovery. The canonical protected opening suppresses combat updates and its extraction case is outside this check. |
| Aiming and combat | 18 shots across the three ranks. Max observed barrel-to-endpoint angle under 0.000002 degrees, and max measured secondary grip gap under 0.000001 m. These are measurements at the accepted shot callback. Target hit volumes, weapon finger contact and complete continuous alignment were outside this measurement. |
| Juggernaut | Native Verdant encounter in an authored slot, keyed player movement and firing, actual damage and native kill count with a 24-bone death trace. The screenshot records field context. It does not provide all model views or a full locomotion/attack visual review. |
| Guardian closure | Twelve staged native browser rows saw all three phases, phase projectiles, tactical dodge and encounter exit. Full earned progress through the campaign, every transformation and every pose under normal play remain outside the staged evidence. |
| Studio | Existing inspector extended with roster/compatibility reports, embedded clip and cue preview, raw-versus-blended view, hierarchy/local rotations, bone and attachment axes, front/side/rear viewpoints, and local project-scoped settings. Browser reopened Serephina with clip, comparison, view and speed retained and loaded Sentinel Prime afterward. Studio output is inspection state. Authored runtime rig overrides, separately exported clip preview, and live IK/collider visualization are pending. |

Ashfall's first movement route did not register takeoff. The retry used the existing World Survey desert visit before performing the same movement/jump/shot checks. Canonical respawn was retried after observing the installed training gate. Both earlier attempts are retained in the raw evidence. [Six-world receipts](evidence/zge26-rigging/native-six-worlds.json) · [Earlier attempts](evidence/zge26-rigging/native-respawn-initial-attempt.json) · [Juggernaut](evidence/zge26-rigging/juggernaut.json) · [Studio](evidence/zge26-rigging/studio.json).

### Grounding comparison

In one matched Captain run on Verdant revision 5, mean heuristic ankle-to-target error across five planted samples fell from **12.9 cm to 2.9 cm**. This measures the target applied by the rig layer. It does not measure boot-sole contact against terrain or long-term slide. Some uneven or rejected samples intentionally preserve the base animation. In the single route, mean officer CPU ms per frame measured **0.080 → 0.099** by the walking snapshot and **0.131 → 0.145** through the weapon sequence. Device variance and renderer cost remain uncharacterized. Broad GPU/CPU/memory and long-session regressions, compression/LOD tradeoffs and a separately identified WebGPU run remain open. [Numeric A/B](evidence/zge26-rigging/grounding-comparison.json) · [Before](evidence/zge26-rigging/grounding-before-idle.jpg) · [After](evidence/zge26-rigging/grounding-after-idle.jpg).

[Serephina transition preview](evidence/zge26-rigging/studio-serephina-comparison.jpg) · [Front](evidence/zge26-rigging/studio-serephina-front.jpg) · [Side](evidence/zge26-rigging/studio-serephina-side.jpg) · [Rear](evidence/zge26-rigging/studio-serephina-rear.jpg) · [Sentinel Prime in native practice](evidence/zge26-rigging/highlands_sentinel_prime.jpg) · [Max in native practice](evidence/zge26-rigging/forest_max_orphanage.jpg).

## Local Blender and Adobe handoff

The canonical [humanoid map](../../scripts/zge26-rigging/humanoid.json) names 22 body joints, optional fingers and IK controls, runtime axes, metre units, sockets and displacement authority. The native GLB skeleton remains in its original naming scheme and materials. Blender first decodes the original meshopt geometry through the installed glTF Transform tool, imports it, selects the original weighted body geometry separately from rigid props, and exports the rest body at the 1.82 m reference height for Adobe review. All three FBXs were reimported locally. The underlying original assets did not change.

Adobe Mixamo uses an Adobe ID and accepts FBX, OBJ or ZIP for compatible humanoids. Its preparation rules call for a clear, neutral humanoid mesh with a consistent orientation, isolated limbs and no extra attached props. Review the local bind pose and orientation in the Adobe preview and choose the marked wrist, elbow, knee, chin and groin locations. Download a source rig and motion FBXs only under the owner's account and asset permission. Serephina and the mechanical/nonhuman cases retain their local custom rigs. [Adobe upload and rig workflow](https://helpx.adobe.com/creative-cloud/help/mixamo-rigging-animation.html) · [Adobe Mixamo FAQ](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html).

Handoff files are in `.local/zge26-rigging-handoff/` with SHA-256 recorded in the [artifact manifest](evidence/zge26-rigging/blender-handoff.json). The three `*-neutral.fbx` files are ready for human pose/axis review before upload. No Adobe upload or download occurred. The local Lieutenant candidate retargets an original Ensign walk using explicit source/target rest-joint mapping and no root translation. Blender exported a reviewable .blend and .glb. The GLB retains one skin and 22 changing rotation channels and zero changing translation channels. It is a reproducible wiring candidate, not an approved new gameplay clip. [Blender tooling](../../scripts/zge26-rigging/blender_pipeline.py).

From the repository root, the exact reproducible preparation steps are:

```sh
node_modules/.bin/gltf-transform dequantize assets/models/ensign-engineer.glb /tmp/zge-ensign-decoded.glb
blender -b --python-exit-code 1 --python scripts/zge26-rigging/blender_pipeline.py -- neutral-fbx /tmp/zge-ensign-decoded.glb --output /tmp/zge-ensign-neutral.fbx
blender -b --python-exit-code 1 --python scripts/zge26-rigging/blender_pipeline.py -- inspect /tmp/zge-ensign-neutral.fbx
```

For local retarget validation use the `retarget` mode with a decompressed target GLB, a legitimate motion FBX or decompressed source GLB, a chosen `--source-profile mixamo|zge`, a defined `--frames START END` window, explicit `--fps` and a new `--output` path. Confirm the neutral source/target rest alignment, material/texture fidelity, joint range, skinning at extremes and gameplay envelope before any optional runtime integration.

## Verification and rollback

- 23 targeted gameplay/controller tests and 83 SDK, asset and authority tests passed. [Targeted tests](evidence/zge26-rigging/targeted-tests.txt) · [SDK and authority](evidence/zge26-rigging/sdk-authority-tests.txt).
- Native browser commands are `node scripts/zge26-rigging/browser.mjs <output-directory>`, plus the corresponding `guardians.mjs`, `juggernaut.mjs` and `studio.mjs` commands. `browser.mjs` takes an optional published world ID and then `--legacy-grounding`. Each fixture serves loopback and uses disposable local state.
- Offline reproduction commands are `python3 scripts/zge26-rigging/inventory.py --output <inventory.json>` and `node scripts/zge26-rigging/validate-assets.mjs <inventory.json> <results.json>`.
- `?rigGrounding=0` (or `&rigGrounding=0`) disables the ground solver during boot. The [scoped rollback patch](evidence/zge26-rigging/rollback.patch) reverses the officer, two guardian mixer, Max gait and Studio entry adjustments to their exact recorded pre-edit bytes; `git apply --check` passed. The two imported asset previews continue using their original art. No original asset change requires rollback.

## Remaining acceptance gates

| Rating | Score | Basis |
|---|---:|---|
| Visual quality | **6/10** | Original art retained, sampled officer contact improves and named guardian previews load. Full deformation, sole, weapon, joint extremes and gameplay angles lack roster-wide visual signoff. |
| Animation quality | **5/10** | Deterministic cue and recovery behavior demonstrated on sampled surfaces. Many exact directional, recoil/reload, stagger, NPC motion, creature attacks and defeat clips still lack authored or per-role evidence. |
| Gameplay readiness | **6/10** | Six native world samples, 18 shot checks, one Juggernaut and twelve staged guardian runs passed the named criteria. Earned campaigns, multiplayer playback, long-session, full interiors and renderer/performance gates remain open. |

Prioritize full authored directional/turn/landing/dodge and defeat coverage, continuous sole/grip and native interior ground geometry, direct NPC and network representation tests, and visual signoff across the complete roster. Use Adobe motion only after the human handoff. Production release remains gated. No deploy, protected-branch merge, or replacement of an original production model occurred.
