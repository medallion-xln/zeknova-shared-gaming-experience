# Camera and character collision

The over-the-shoulder camera uses an exponential follow pivot, terrain ray samples and a separate swept collision for any registered interior solid. Exact collision time contracts the boom. Clearance recovery blends over time. Level designers can register static boxes in world coordinates. The camera uses a 0.20 m clearance proxy. The walking sweep uses the existing 0.34 m horizontal radius and 1.82 m character height.

A browser fixture inserted visible jambs, corridor walls and a low ceiling into a private Verdant Reclamation visit. The player walked through a 1.14 m doorway using native keyboard controls. The wall blocked a lateral move. The roof limited jump ascent to about 0.36 m. Camera length contracted from 4.30 m to 1.71 m at entry and increased from a further-contracted 0.63 m to 2.16 m on exit. The fixture reused visible solid dimensions for collision. [Interior trace](evidence/zge25/interior.json)

| Scenario | Evidence |
| --- | --- |
| Open ground and shoulder aiming | Three playable ranks used the live shoulder rig, with elevation changes in the weapon tests. |
| Door, wall, and low ceiling | Separate native character and camera sweeps against the fixture. |
| Narrow passage and recovery | Timed keyboard path with camera contraction and release. |
| Uneven forest approaches and moving targets | Patrol scenes and native combat captures. |
| Oversized guardian | Live Serephina combat and two-officer rehearsals. |

Published architectural kits still use their existing obstacle proxies. Outstanding checks cover individual doors, platform interiors, exact foliage meshes, and server-authoritative indoor movement. Registering solids on published interiors requires per-asset validation.
