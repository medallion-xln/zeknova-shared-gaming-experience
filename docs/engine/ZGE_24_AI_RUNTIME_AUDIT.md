# Enemy AI runtime audit

The five revision 4 projects defined twelve guardian arenas each, alongside terrain, settlements and resources. They contained no ambient enemy encounters. Local variants used the ZGE-22 regional pressure director. It drew a role after a probabilistic delay and applied open-lane, count, diplomacy and guardian gates. Travel from one biome to another could leave the previous region's encounter occupying the available spawn budget. An empty visit was therefore possible with the native AI code intact.

## Runtime path

1. The library pins the published world ID and revision. ProjectSession validates the selected world and isolates variation play from team storage and networking.
2. WorldLandscape installs the selected height grid and collision. Studio saves the patrol IDs, biome, archetype and center with the rest of the landscape definition.
3. WorldPatrols runs from the existing gameplay spawn tick in battle mode. It checks the authored biome and finds a dry, connected approach using native terrain and obstacle queries. It holds one authored patrol active at a time and releases a distant patrol when the officer leaves.
4. The patrol starts with the native enemy archetype. It roams until proximity or damage is detected, then hands movement, projectiles, damage and defeat back to the native role controller.
5. The combat loader reuses the single asset queue and per-role source cache. The audited live override avoids an old dependency on complete environment readiness and the older 4.5 second queue delay. A rejected source promise now leaves the cache so a later spawn can retry. The Burrower had a separate explicit skip in native role spawning. Its new weighted GLB uses the same calibrated attach path as the other ambient roles.
6. Native defeat owns XP and game rewards. The patrol director observes removal and cleans up its resources. Leaving patrol range releases the actor without a defeat reward. Starting a new variation visit resets patrols. Guardian encounters retain their own director and chronology.

Canonical enrollment, training, diplomacy, native spawn and team-save contracts remain in effect. The new authored patrol system runs in variation visits. Its combat path is local client simulation. The opt-in server-authoritative ZGE-21/ZGE-22 encounter retains its existing owners and qualification limits. [Publication records](evidence/zge24/patrol-publication.json) · [Restart evidence](evidence/zge24/restart.json)
