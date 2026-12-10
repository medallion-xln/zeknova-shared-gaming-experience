# Character animation and rigging

The Ensign, Lieutenant and Captain use their existing skinned officer models and locomotion clips. The officer update layers temporary bone rotations over the base pose. It restores the previous offsets before the mixer steps, then applies the current motion. Each model keeps its existing mixer. Bone transforms follow the native actor and do not decide combat outcomes.

| Action | Presentation source |
| --- | --- |
| Idle, walk and sprint | Native locomotion mixer with a subtle breathing overlay and moving state from velocity |
| Aim and strafe | Shoulder aim, upper-arm alignment toward the view vector, and hip rotation during lateral movement |
| Jump and landing | Integrated vertical velocity and terrain contact, driving leg tuck, flexed knees and landing compression |
| Fire and hit | Confirmed weapon timestamp or health change drives recoil or a brief torso reaction |
| Reload and interact | Native reload, chop and mining timers drive arm poses |
| Dodge and death | Existing Ensign roll-fire and death clips, with a procedural death pose for compatible rigs |
| Enemy patrol, pursuit and attack | Existing role locomotion clip plus procedural reaction on the compatible torso, jaw or arm bones |
| Enemy defeat | Health reaches zero, skeletal collapse leads into native removal |

The muzzle lives under the equipped weapon's hand mount. The aim camera projects toward a target and uses native combat selection and damage handling. The current aiming layer supports a single-arm orientation correction. Weapon-specific two-handed IK, full reload sequences for each weapon, and direction-specific reactions across all ranks remain open.

The ambient Burrower previously only had a procedural fallback. Its Blender source generator builds a 13-joint skeleton, 27 weighted mesh primitives, two locomotion clips and animated legs, jaw and tail. The exported GLB is loaded as the regular Burrower prefab. The Drowned Tremor guardian retains its own asset and phase logic. Skinned data and clip names were read from the actual GLBs. [Rig inventory](evidence/zge24/rig-inventory.json) · [Guardian motion recording](evidence/zge24/guardian-motion.webm)
