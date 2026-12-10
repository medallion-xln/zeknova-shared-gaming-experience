# World selection and authoring

The original campaign remains the default at `/?game=zeknova`. Its source is `games/zeknova/project.json`. Its team, save and shared-encounter transports retain their existing gates. The platform navigation, Studio header and game pause screen link to the World Library at `/#worlds`.

## Ownership

| Concern | Owner and behaviour |
| --- | --- |
| Authoring | ZekNova Studio opens an SDK v2 project and its native game iframe. Its existing transform controls, hierarchy and component inspector edit placements. The Landscape command accepts terrain controls and an entity list and reopens the real viewport before saving. |
| Discovery | The PHP world library scans committed files by stable ID and includes the canonical project. Local authors see their draft heads. Published play URLs identify a specific released revision. |
| Persistence | Each variation has one versioned PHP-guarded document in `games/zeknova/worlds`. A file contains the head, published pointer, release list, versioned SDK projects, SHA-256 digests, timestamps and Studio cover images. |
| Publication | Localhost, local environment, origin and per-session editor token checks reuse the canonical editor domain. A filesystem lock covers compare-and-save, restore, duplicate and publish. The server validates the complete replacement, writes it to a temporary file, and renames it on the same volume before acknowledging. A restore appends a revision. |
| Terrain | The selected project supplies relief controls, channel widths, lakes, route vertices, five regional centres, construction clearings and twelve ordered encounter pads. Native collision and visible terrain both read the rebuilt height grid. Routes interpolate between their endpoint elevations. Harvestable anchors are relocated from water and reserved plots before spatial indexes are rebuilt. |
| Scenery | Buildings retain the game construction system. Architecture and plants reference the existing planet GLB kit. Shared geometry and instanced regional tree canopies reduce submissions. Published placement transforms remain individually editable. The surface renderer owns water, terrain textures, sky and horizon. |
| Play | An ordinary variation link enters a fresh solo session. The survey menu supports viewpoints, travel and guardian rehearsals. On-foot movement, resources, construction and encounter mechanics still run in the native game. Normal campaign readiness routes to the authored arena approach. Only mission encounters award campaign credit. The local rank service derives promotions from standing construction in the visit's private save. Publication persists the **world definition**. Player progress in a variation lasts for the visit. |
| Team isolation | Variation gameplay and Studio playtests use synthetic officers, in-memory saves, window-private storage and intercepted game API calls and unload beacons. A variation cannot enter a canonical team session. Canonical server-side shared boss migration remains open under ZGE-22. |

## Baseline audit

Before ZGE-23 the editor had one PHP project endpoint, stable game entity transforms, mission components and isolated browser playtests. The original terrain was generated at runtime. Studio had no independent world ID, publication pointer, release history, terrain authoring contract or world picker. The team persistence protocol did not pin a world/revision pair. These constraints determined the storage model and the local-exploration release scope.

The terrain field can be reproduced from full authored control sets. The stored scene includes individual prop, resource, spawn and landmark transforms. The native five campaign biome bands retain their established order along the X axis. Authored regional centres and the river influence the visible transitions. Scene and asset caches are runtime derivatives. Deleting browser storage leaves the published worlds intact.
