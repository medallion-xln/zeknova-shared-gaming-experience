# ZGE-26 campaign integration

The native campaign uses the current twelve entries in CampaignPlan, mission objectives from Missions.js, and the native BossEncounterDirector. A genuine run has to satisfy each authored objective before its guardian can unlock. The current campaign saves its progress through the legacy save path, which still accepts snapshots from the player client. The authority service owns the separate Forest expedition.

A fresh canonical officer was unable to move from the authored spawn on a low river seed. The game adapter now checks the authored grounded entry against water and terrain obstructions and uses the existing safe-spawn search when necessary. The source project, Studio position and previously saved player positions retain their recorded values. [Initial failure](evidence/zge26/earned-opening-before-spawn-fix.json) · [Live shoreline recovery](evidence/zge26/canonical-spawn-recovery.json) · [Spawn regression](evidence/zge26/automated-tests.json)

## Earned browser progression

The canonical opening ran with normal enlistment, keyboard movement and harvesting, and mouse construction. Status is **PASS for earned opening and reload**.

The ordinary save endpoint persisted the constructed Solar Grid. Reload verification is recorded in the trace.
First mission attempt recorded 5/5 regional Solar Grid checks. Guardian entry was observed and durable victory was verified.
The earned Sunscar entry exposed a first-contact modal that could intercept combat input. Automatic routing now waits for an already-visible first-contact decision. When the first-contact request arrives during a guardian fight, the game defers it until the encounter concludes. [Original live encounter failure](evidence/zge26/earned-sunscar-before-dialogue-fix.json)

| World | Completed earned campaign | Earned guardian victories recorded |
| --- | --- | --- |
| zeknova | Open | 1/12 |
| zeknova-verdant-reclamation | Open | 0/12 |
| zeknova-shattered-frontier | Open | 0/12 |
| zeknova-ashfall-meridian | Open | 0/12 |
| zeknova-ancient-convergence | Open | 0/12 |
| zeknova-eclipse-basin | Open | 0/12 |

The separate staged asset regression qualified 12/12 guardian registrations with three phase definitions. The persistent Forest expedition has a direct entry in the World Library and its own reward settlement. Main-campaign objective and guardian sequencing remain open in all six worlds.

[Earned opening trace](evidence/zge26/earned-opening.json) · [First mission attempt](evidence/zge26/earned-first-mission.json) · [Mission-by-world evidence](evidence/zge26/earned-mission-matrix.json) · [Staged guardian registrations](evidence/zge26/guardian-asset-staging.json)
