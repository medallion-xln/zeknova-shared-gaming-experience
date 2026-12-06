# ZGE-22 encounter design

An officer should be able to answer three questions before taking damage. Where will the attack go? Which movement escapes it? When can I turn back and fire? Serephina teaches those decisions with a phrase, a traveling formation and a rest. Max uses the same rhythm to communicate protective intent. Sentinel Prime tests whether the officer can recognize that rhythm when the geometry changes.

## The Forest choir garden

Begin the rehearsal inside a square garden court. Serephina raises her staff, a short tone sounds, and flattened marks preview the notes. A ring marks the opening. Solid notes become dangerous in flight. The second voice uses a different shape. Flower beds and the tree line frame the court outside its playable boundary. Two low plinths interrupt officer movement and fire. Resonance waves cross them. The camera looks over the officer’s shoulder and the effects control suppresses the damage flash and heart pulse.

| Beat | What the player reads | What the simulation does |
| --- | --- | --- |
| Introduction | Staff and HUD announce the phrase | 1.5 s without projectile damage |
| Warning | Floor marks, opening, movement hint and pitch | 1.6 s before the first live note |
| Flight | Traveling petal spokes, parallel reeds or a delayed second ring | 2.4 s with server-side collision centers |
| Rest | Heart appears, the pitch resolves and the HUD calls the rest | 1.4 s. Aimed hits deal 9 instead of 3. Alternating officers in the same rest adds 3. |
| Transition | Staff and HUD reset at 120 and 60 resonance | Old formation ends. The next phrase starts with an introduction. |
| Resolution | Serephina lowers her staff and the garden falls quiet | Server records one completed round. An officer can explicitly start another. |

WASD moves, V dodges in the last movement direction, Space fires toward the heart, clicking fires toward the ground aim point, and E rescues a nearby fallen officer. Each dash covers at most 2.4 m, checks four collision substeps, protects for 200 ms and recharges in 1.4 s. The host checks aim, range, cover, fire cadence and life state. The solo path uses the same health thresholds. Duets accelerate successful cooperation. Players may hear original synthesized guide tones. The remote capsule, guide rings and synthetic sounds are presentation placeholders.

## Campaign practice

Each of the twelve existing guardian models has a three-phase score. Each phrase fixes its origin and direction during a 1.35 s wind-up. The player sees the counter in words and either an escape marker or a danger marker. Beats are separated by 480 ms. After the last projectile lifetime, a 1.55 s recovery opens the native weak point. A change of health band clears outstanding projectiles and warnings. X adds a short camera-relative dodge during boss practice. The practice camera frames officer and guardian together during strafing and samples terrain behind the officer for clearance. Introduction framing yields to movement or reduced-motion preference. Serephina traces a shallow lateral path, Sentinel opens a wider orbit as facets fracture, and Max braces for his backbeam. Existing weapons, defenses, career moves and encounter-grade calculations remain available.

The shapes include radial spokes, rotating arms, successive rings, translating walls, delayed marked bursts, briefly turning scouts, terrain-following shock fronts, intersecting lanes, descending curtains and inward-moving rims with an open sector. Scores combine them in order at different health bands. Each arena samples up to twelve directions at two distances from the officer’s feet before casting. An aquatic guardian can therefore project an open sector toward a reachable bank. If terrain boxes the officer in, the score keeps a clear pocket at their current position and suspends homing. Parallel waves leave a break around the marked refuge. Aimed fans and scouts instead commit to the officer’s position at wind-up. Each encounter admits at most 48 score projectiles. The authority garden uses its own shared JSON score and an exact server/client position parity test.

## Regional pressure and the existing roster

| Region | Practice composition and terrain |
| --- | --- |
| Forest | Stalker can close from foliage. Burrower controls an approach and Spitter punishes long sightlines. Existing canopy geometry can break a route. |
| Desert | Spitter and Saboteur press open lanes. Juggernaut enters later where the arena offers room. The showcase uses existing dunes and rock, with solid cover checked for escape lanes. |
| Highlands | Skyray strafes above the approach, supported by Spitter or a later Juggernaut. Ground arcs follow the relief. |
| Arctic | Stalker, Spitter and Skyray alternate pursuit, volleys and airborne passes. Shade and Screecher add overhead pressure. |
| Wetlands | Burrower constrains dry crossings while Stalker and Saboteur exploit the banks. The director checks water and available exits before adding pressure. |

The bounded regional director follows the existing diplomacy policy. It reads health, biome, dry exits, defeated mission count, current enemies and recent roles. It holds spawns during mission routing and guardian staging. Roster decisions sample at most four times per simulated second. Its seed comes from the team code. Exploration moves to suspicion before contact. Existing hostiles permit escalation, a guardian sets climax and a cleared group earns recovery. Protected training and civilian mode retain their gates. Native AI still owns individual detection, pursuit, infantry shots, burrowing, strafing, stagger and retreats. A hostile Saboteur paired with a ranged ally can defend it for 4.5 s by moving between it and the officer. Damage interrupts the escort. Stalker serves as both hunter and ambusher, Spitter is artillery, Burrower is the controller, Skyray is aerial support, Saboteur is a raider or defender, and Juggernaut is the elite.

## Design work still open

Shared regional AI, isolated-player target switching, destructible guardian components, new arena transformations, bespoke cinematic introductions for all twelve, bridgeable water routes, moving dune cover, control-device-specific aim tuning and authored production audio need further work. Regional role selection is seedable. The underlying campaign agents still use their native timing and random choices. Physical fidelity, difficulty at each officer rank and whether players discover the counters without coaching require longer playtests.
