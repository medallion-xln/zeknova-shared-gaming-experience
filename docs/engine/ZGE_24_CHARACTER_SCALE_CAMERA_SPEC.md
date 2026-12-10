# Officer scale and third-person camera

One horizontal world unit represents one meter for officer movement and collision. Construction kits, support mechs and guardian dimensions retain their existing scale. The Ensign's previous rig normalized to 3.35 world units. The three officer model loaders now normalize the biped to a 1.82 m neutral target. The rendered action envelope can extend above the neutral height. The same-coordinate Verdant Reclamation comparison uses the original camera position and orientation. [Before measurements](evidence/zge24/before-officer.json) · [Matched after capture](evidence/zge24/zeknova-verdant-reclamation/officer-same-baseline-camera.jpg)

| Property | Contract |
| --- | --- |
| Neutral visual height | 1.82 m target, calibrated at the skeleton root |
| Native ground obstacle bound | 0.34 m horizontal collision radius |
| Physics bridge capsule | 0.34 m radius, 0.57 m axial half-height, center 0.91 m above the feet |
| Locomotion | Ensign 4.25 m/s, Lieutenant 4.05 m/s, Captain 3.90 m/s, 1.55× sprint when stamina permits |
| Jump | 5.15 m/s takeoff velocity and 17 m/s² gravity, about 0.78 m theoretical height above flat ground |
| Weapon origin | Weapon-mounted muzzle plus a 1.27 m fallback |
| Follow camera | 5 m default boom, 1.38 m pivot height, 3.4–8 m adjustable follow distance |
| Aim camera | 3.4 m boom with 0.42 m shoulder offset |

Space jumps. Z and the existing Fire button use the native weapon path. Hold the right mouse button to aim and middle mouse to orbit. The pause menu exposes distance, sensitivity and inverted vertical look. Camera yaw drives movement orientation when aiming. Frame-rate-independent easing follows vertical movement. The boom contracts against the native terrain and obstruction proxies, then eases back out. Existing guardian tracking remains in use when the player is outside shoulder aim.

The world still represents buildings and vegetation with coarse obstacle proxies. Full interior clearance, low-obstacle vaults, elevated-ceiling collision and all-rank hand alignment need focused playtests. The local runtime owns jump physics. Shared-authority jump reconciliation is outside the current certification.
