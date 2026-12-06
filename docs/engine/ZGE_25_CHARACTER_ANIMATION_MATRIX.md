# Officer and enemy rig inventory

The playable ranks are **Ensign**, **Lieutenant** and **Captain**. Each officer retains the original skinned biped and support unit. The inventory records source roots, position-accessor bounds, skin joints, weighted primitives, clips and channels for the player, companion, combat roles and weapons. Static accessor bounds are in source space and may be quantized. Live measurements are in world meters. [Rig inventory](evidence/zge25/rig-inventory.json) · [Three-rank browser matrix](evidence/zge25/rank-matrix.json)

| Action | Ensign | Lieutenant | Captain |
| --- | --- | --- | --- |
| Idle, forward walk, backward sprint | Browser and skeletal trace | Browser and skeletal trace | Browser and skeletal trace |
| Jump takeoff, fall and grounded landing | Browser trace | Browser trace | Browser trace |
| Aim and fire all three weapons | Browser shot and grip trace | Browser shot and grip trace | Browser shot and grip trace |
| Moving rifle fire and reload | Browser shot, blend and magazine traces | Browser shot, blend and magazine traces | Browser shot, blend and magazine traces |
| Airborne pistol and grounded rocket mode | Browser shots with phase and ammunition assertions | Browser shots with phase and ammunition assertions | Browser shots with phase and ammunition assertions |
| Injury | Live health drop and skeletal hit trace | Live health drop and skeletal hit trace | Live health drop and skeletal hit trace |
| Directional strafe, dodge and recovery | Shared procedural layers. Full directional and respawn review remains open. | Shared procedural layers. Full directional and respawn review remains open. | Shared procedural layers. Full directional and respawn review remains open. |
| Interaction and construction | Native event state and compatible pose layer | Native event state and compatible pose layer | Native event state and compatible pose layer |

## Height discrepancy

ZGE-24's 1.73 m Verdant observation sampled the current posed model's bounds. ZGE-25 reproduces distinct posed heights during rest, walking and sprinting in one visit while keeping the officer's model target at 1.82 m, root scale at 1, and capsule radius at 0.34 m. Bounds also include equipment. The measurements point to pose and equipment bounds as the source of the discrepancy. The Captain's walking sample had a lower bound 0.09 m below the player root. Contact at the actual boot sole remains unverified. The ZGE-24 report's other 1.83 m samples should likewise be read as render envelopes.

## Weapon checks

Voidsting uses a dominant hand grip. Singularity and Thunderclaw also use independent support grips. The pistol, rifle, minigun and rocket mode fired from each rig and were measured at the accepted shot. The right hand owns the weapon mount throughout. The left elbow is analytically solved to its grip, with a reach correction for proportions such as the Captain's longer mount. Weapon-specific finger contact, complete support-hand coverage through locomotion cycles, and full directional injury poses remain open. [Supplemental rank evidence](evidence/zge25/rank-actions.json)
