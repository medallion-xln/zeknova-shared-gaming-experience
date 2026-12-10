# ZGE-24 gameplay recovery

**Release verdict — PARTIAL.** The local application adds regional patrols to the five world variants, reduces officer dimensions, and restores jump, firing poses and a player-scale follow camera. Revision 5 is published for each variant. The original six-world library and pinned revision 4 snapshots remain available. [World Library](http://127.0.0.1:8790/#worlds)

## Changes

| Area | Implementation |
| --- | --- |
| Runtime and world definitions | WorldPatrols.js, CampaignCombatDirector.js, WorldLandscape.js, GameProjectRuntime.js and world-library.php bind stable authored patrols to world selection, terrain, combat and disposal. Five new revision snapshots were created through Studio. |
| Character and camera | OfficerScale.js, OfficerPresentation.js, PhysicsRuntimeBridge.js, main.js and experience.css align the native controller, collision dimensions, input and camera. |
| Model loading and reconstruction | The live compatibility and model modules and their source counterparts use the same measured dimensions, muzzle marker, rig load fixes and scoped roster updates. The reconstruction manifest records the previous and current hashes. |
| New enemy art | The ambient Burrower was rigged and exported in Blender. Its reusable generator is scripts/character-art/build-burrower.py. |
| Qualification | The patrol authoring script, world survey, guardian recording and baseline checks are under scripts and the ZGE-24 evidence directory. |

The Ensign's neutral model target changed from 3.35 m to 1.82 m. The existing rig and native player movement remain in use. Light melee and ranged patrols retain their native roles. A live Serephina sequence recorded player takeoff and recoil, a registered guardian attack phrase, and guardian health falling from 1730 to 1715 after firing through the real controls. The recording did not force a phase or enemy defeat. [Live guardian trace](evidence/zge24/guardian-live.json)

The canonical project was checked before and after. The five revision 4 snapshots still match their ZGE-23 content digests. Studio reopened all six projects in a fresh PHP/browser session. Revision 5 was reachable from the library on the same restarted stack. [Baseline](evidence/zge24/baseline.sha256) · [Restart evidence](evidence/zge24/restart.json)

Persistent variant co-op, all-rank animation and interior collision coverage, a full earned campaign and a strict frame-time pass remain release work. ZGE-24 stayed local.
