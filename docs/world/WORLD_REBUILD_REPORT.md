# ZekNova world rebuild report

The campaign now loads five rebuilt regional environments, eleven navigation landmarks, and scenery specific to each of the twelve boss encounters. The Blender survey scene contains the playable terrain and the placements from the test world. This is a playable local build. My overall assessment is **7.7/10**. Several categories fall below the requested 9/10 release threshold, so I have withheld release certification.

[Regional landmark gallery](../../artifacts/world-rebuild/regional-landmarks.jpg) · [Editable campaign scene](../../assets/source-art/world/Campaign-Planet.blend) · [Modular Blender library](../../assets/source-art/world/ZEK_WORLD.blend) · [Initial audit](WORLD_AUDIT.md)

## Regional changes

| Region | In the game | Matched captures |
| --- | --- | --- |
| Forest | A buttressed mother tree, hanging seed lights, canopy rosettes and a flower understory lead into the orphanage and fortified courtyard. Serephina’s choir crowns mark her arena. | [Forest comparison](../../artifacts/world-rebuild/forest-comparison.jpg) |
| Desert | Striated sun gates, a stranded fossil rib cage, ceramic homes, glass rosettes and windblown sand mark the old infrastructure. | [Desert comparison](../../artifacts/world-rebuild/desert-comparison.jpg) |
| Highlands | Conductor towers, armillary instruments, modular laboratory wings and storm precipitation frame the research approach. | [Highlands comparison](../../artifacts/world-rebuild/highlands-comparison.jpg) |
| Arctic | Ice fins enclose a circular vault door. Rime coral, geothermal chimneys, snow and a night aurora mark the cold basin. | [Arctic comparison](../../artifacts/world-rebuild/arctic-comparison.jpg) |
| Wetlands | Stilt palms, a raised tidal engine, a spillway, floating lily colonies, shallow-water coloration and low mist trace the river. | [Wetlands comparison](../../artifacts/world-rebuild/wetlands-comparison.jpg) |

Each comparison contains front, aerial, player-eye, landmark and night views from the same seed and camera coordinates. The original renderer had one lighting state at the night camera. The after image uses the new night lighting. These are game captures. The gallery also includes closer views from inside the world.

## Spaces and preservation decisions

The playable map keeps its 180-unit footprint and authoritative interior height grid. The new terrain presentation follows those elevations. The outer shelf begins at the sampled boundary, then rises into distant ridges. The rebuild adds vertical traversal inside the Stronghold through a walkable ramp connecting its courtyard to a watch platform. A ground route follows the river and secondary tracks turn toward regional landmarks. Each dynamic arena keeps multiple entrances.

The orphanage has sleeping huts, benches around a shared table, a lesson board, a child-painted portrait of Max, a swing, a garden and a repaired watch dock. His actual mech model rests there when approached and leaves the dock during his encounter. The Stronghold has walls with solid footings, towers, a covered passage and a courtyard. The four historical layers appear as stone gates and root monuments, tidal works, climate and observatory machinery, and broken orbital and defensive structures. [Orphanage](../../artifacts/world-rebuild/Orphanage.jpg) · [Stronghold](../../artifacts/world-rebuild/Stronghold.jpg)

Mission 11 keeps Sentinel Prime in the Highlands. The arena forms around the encounter manager’s actual starting position. Broken dark plates follow the ground, turquoise seams register their edges, and flowers, ice, glass and technology from the five regions hang behind the aperture. Proximity changes the sky and fog. The boss manager continues to choose the fighting position and control health, attacks and rewards. [Final Simulation](../../artifacts/world-rebuild/SimAperture.jpg)

The runtime replaces the old harvestable-tree display batches while keeping their interaction anchors, timber values and IDs. Native high-detail tree upgrades retain their own visuals. Each of the 37 new asset families has four mesh detail levels. Regional instances share geometry, and foliage near the officer-camera line can clear the view. The new terrain surface takes ownership of desert ground detail after loading. Profiling identified two redundant legacy ground pools submitting more than nine million triangles together. They are disabled while the replacement surface is active.

The sky, precipitation and regional audio follow a shared wall clock. Rain streaks, snow, airborne pollen, mist, a polar curtain and Highlands lightning are pooled visual effects. Ambient audio starts after player input and follows the existing mute and volume settings. Landscape discoveries offer local lore. The resource and reward economy remains under the existing campaign systems.

## Verification

| Check | Observed result |
| --- | --- |
| Navigation | On three campaign seeds the real officer movement update traversed ten regional checkpoints and approached all twelve encounter locations. Across 66 checks there were zero blocked steps. The largest distance from the requested checkpoint was 3.18 units. |
| Encounter staging | All twelve configurations started on each seed. The run scheduled every configured phase pattern. Each starting area had at least eight mutually spaced, dry, clear candidate positions on the surveyed staging ring. |
| Mission and boss entry | All 24 native mission and boss entry paths opened the matching encounter or mission, with zero browser errors recorded. [Entry results](../../artifacts/world-rebuild/qa/mission-entry.json) |
| Multiplayer | Two separately authenticated campaign clients in the same room saw one another and computed the same eleven landmark positions on each seed. This covers two local clients. |
| Construction | The real preview and placement paths accepted a power, water, communications, habitat and defense chain in each biome on each seed, for 75 accepted placements. The construction tests used supplied resources. |
| Collision | The samples hit the permanent building and fort proxies. Nine samples on the ramp matched the raised walking surface and were clear on every seed. A saved structure overlapping a new permanent site suppresses the site and its proxies. |
| Footprint cost | On seed 846807056 the Forest changed from 222 to 186 accepted points in a three-unit buildability grid. Desert changed from 355 to 354. Highlands, Arctic and Wetlands retained 203, 380 and 238. These are grid samples, not counts of buildings a player can erect. |
| Runtime regression | Encounter routing, compatibility reconstruction, source structure, mission pipeline, construction policy, director lifecycle and local authority checks passed. The separate authority training deck and authored project previews use their existing environments. |
| Blender | The composed file reopened with 1,042 scene objects, a saved camera at the orphanage and the terrain albedo packed. The browser loads the compact kit and instantiates it from the campaign seed. |

[Primary campaign evidence](../../artifacts/world-rebuild/qa/validation.json) · [Second seed](../../artifacts/world-rebuild/qa/tide-survey/validation.json) · [Third seed](../../artifacts/world-rebuild/qa/vault-survey/validation.json)

### Frame-time comparison

Chromium rendered the same five locations on an Apple M1 Pro at 1280 × 800 through WebGPU. Each row uses 150 measured world-render submissions after 60 warm-up submissions. Lower frame time is better. Values are milliseconds.

| Biome | Before P95 | After P95 | After P99 | Longest after |
| --- | ---: | ---: | ---: | ---: |
| Forest | 18.5 | 18.7 | 35.5 | 58 |
| Desert | 17.7 | 17.1 | 18.6 | 19 |
| Highlands | 18.0 | 17.2 | 17.4 | 18 |
| Arctic | 18.2 | 17.5 | 18.0 | 18 |
| Wetlands | 17.9 | 17.5 | 19.1 | 30 |

Median intervals were 16.6–16.7 ms in the rebuilt world. The Forest showed the longest intervals. A second set of samples exercised WebGL at 1000 × 660. These short, single-device runs do not establish a sustained frame-time guarantee. [WebGPU baseline](../../artifacts/world-rebuild/qa/desktop-before.json) · [WebGPU rebuild](../../artifacts/world-rebuild/qa/desktop.json) · [WebGL comparison](../../artifacts/world-rebuild/qa/validation.json)

## Art and gameplay scorecard

These scores are my assessment of the local build from the captures, traversal and test evidence. Player research and production art review are outstanding.

| Category | /10 | Category | /10 |
| --- | ---: | --- | ---: |
| World identity | 8 | Biome differentiation | 8 |
| Terrain | 7 | Settlements | 7 |
| Architecture | 7 | Vegetation | 7 |
| Water | 7 | Lighting | 7 |
| Weather | 7 | Landmarks | 8 |
| Exploration | 7 | Mission integration | 9 |
| Boss arenas | 7 | Camera readability | 7 |
| Multiplayer readiness | 8 | Performance | 8 |
| Material quality | 7 | Environmental storytelling | 8 |
| Alien ecology | 7 | ZekNovan civilization | 7 |
| Emotional locations | 8 | Final Simulation | 8 |

The arch, vault, observatory and weir have recognizably different silhouettes in matched views. Procedural silhouettes, stock pickups and visible repetition still limit close-range quality. Some foreground vegetation obscures landmarks at low camera heights. The shelter, workshop and covered passages suggest occupation. Fully explorable interiors, a connected underground route, a richer settlement activity cycle, and deeper water and shoreline interaction remain unfinished. The photographs document orientation cues. They cannot establish how reliably new players navigate using those cues.

## Delivery status

```text
WORLD_REBUILD_STATUS=PLAYABLE_LOCAL_BUILD
BIOMES_COMPLETE=5/5 integrated and locally exercised, 0/5 release certified
DESERT_STATUS=PLAYABLE_VALIDATED_LOCALLY
WETLANDS_STATUS=PLAYABLE_VALIDATED_LOCALLY
FOREST_STATUS=PLAYABLE_VALIDATED_LOCALLY
HIGHLANDS_STATUS=PLAYABLE_VALIDATED_LOCALLY
ARCTIC_STATUS=PLAYABLE_VALIDATED_LOCALLY
SETTLEMENTS_STATUS=Regional kit and native village footprints integrated, activity and interior work open
ORPHANAGE_STATUS=Modeled and playable, Max watch dock and children's courtyard present
STRONGHOLD_STATUS=Modeled and playable, wall proxies and ramp ascent checked on three seeds
LANDMARKS_STATUS=11 located and integrated
MISSION_ARENAS_STATUS=12 campaign approaches exercised
BOSS_ARENAS_STATUS=12 encounter arrangements exercised
SENTINEL_PRIME_ARENA_STATUS=Mission 11 simulation transition integrated and captured
DAY_NIGHT_STATUS=Playable and captured
WEATHER_STATUS=Regional effects and ambient audio integrated
PERFORMANCE_STATUS=Single-device WebGPU and WebGL samples complete, sustained release target open
MULTIPLAYER_VALIDATION=Two local peers, three seeds, matching layouts and mutual visibility
MISSION_VALIDATION=24 native entry paths verified, 12 encounters staged on three seeds, full unaided progression unverified
CONSTRUCTION_VALIDATION=75 successful preview and placement operations
COLLISION_VALIDATION=Route, staging, footprint and ramp samples passed
WORLD_VISUAL_SCORE=7.3/10
WORLD_GAMEPLAY_SCORE=8.2/10
WORLD_TECHNICAL_SCORE=7.8/10
OVERALL_SCORE=7.7/10
KNOWN_ISSUES=Foreground occlusion, repeated modules, limited interiors, occasional long frames
REMAINING_WORK=Close-range hero polish, playable interior depth, navigation playtests, full-campaign soak and additional desktop GPU coverage
FINAL_VERDICT=HOLD_FOR_PRODUCTION_POLISH
```

The overall assessment weights visuals at 50%, gameplay at 30% and technical delivery at 20%, rounded to one decimal. No release deployment was performed.

## Source and reproduction

The Blender blockout records region scale, approach widths and staging envelopes. The library contains editable meshes and the composed scene reuses them across one sampled seed. The game combines the Blender models with runtime terrain, light, weather, dynamic encounter floors, actors and HUD. [Blockout](../../assets/source-art/world/01-campaign-blockout.blend) · [Blender library](../../assets/source-art/world/ZEK_WORLD.blend) · [Composed scene](../../assets/source-art/world/Campaign-Planet.blend) · [Runtime GLB](../../assets/models/environment/zek-world/planet-kit.glb)

The built-in imagegen tool produced the ground atlas. The offline bake blends its nine cells across the five regions, trails and exposed rock. The source image and exact prompt are included. [Source atlas](../../assets/source-art/world/ground-material-atlas.png) · [Prompt and provenance](MATERIAL_SOURCE.txt)

From the project root, the following commands regenerate the kit, material maps and sampled Blender scene.

```sh
blender -b --python-exit-code 1 --python scripts/world/build_planet_kit.py -- /tmp/zeknova-world-kit.glb
node scripts/world/pack-kit.mjs /tmp/zeknova-world-kit.glb
node scripts/world/bake-surfaces.mjs
node scripts/world/bake-ground.mjs
node scripts/world/bake-mural.mjs
node scripts/world/capture-regions.mjs before
node scripts/world/capture-regions.mjs after /tmp/zeknova-planet-survey.json
blender -b --python-exit-code 1 --python scripts/world/compose-blender.py -- /tmp/zeknova-planet-survey.json
node scripts/world/capture-landmarks.mjs
node scripts/world/contact-sheets.mjs
```
