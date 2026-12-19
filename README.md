# ZekNova: Prepare the Planet — WebGPU Vertical Slice V7

A cooperative browser game and reusable engine/Studio workspace. The live game uses Three.js `WebGPURenderer`, browser ES modules, PHP session/save adapters, and a deterministic procedural lush-highland biome. Node tooling builds and verifies the reconstructed runtime and public SDK.

The default `/` entry opens the engine platform. Launch the flagship with
`?game=zeknova`; recognized legacy links such as `?demo=1`, `?safe`, and `?v=7`
remain supported. Marketing parameters such as `utm_source` leave the platform
entry unchanged. Platform, Studio, and sample links also support deployment
beneath `/zeknova/`.

**Sentinel Grid** adapts local campaigns to the way you play. Open **Pause → Sentinel Grid** to see regional memories and current orders. The [v8 utility planner](docs/SENTINEL_GRID_V3.md) compares three-step service plans with the nine experts. With R1 active, you can approve one quoted site and resource cost at a time. [R1 campaign behavior and controls](docs/SENTINEL_GRID_R1.md)

**Amber Ford** is playable under **Pause → Civilizations → Amber Ford**. Run `npm run dev:ford` for a [separate local trial](docs/SENTINEL_FOREST.md#local-playtest) with the first dispute already open.

**Sentinel Grid’s persistent world** keeps five civilizations growing and trading between sessions. Open **Pause → Civilizations** to see what changed, what each settlement needs next and which local buildings can help. Select **Strategy** to see [your standing and each civilization’s long-term plans](docs/SENTINEL_FOREST.md#phase-3-strategy). Select **Diplomacy** to inspect [learned trade preferences, alliances and contested frontiers](docs/SENTINEL_FOREST.md#phase-2-councils). The development server runs the simulation automatically. [Civilizations and offline verification](docs/SENTINEL_FOREST.md)

## Physics, navigation, and terrain authoring

Run `npm ci` and `npm run dev` to launch the updated browser game.

- **Jolt Physics** sweeps enemy, officer, and Guardian projectiles against character capsules. Add `physics=legacy` to the launch query to compare with the JavaScript fallback.
- **Recast Navigation** builds a walkable mesh from terrain, obstacles, and living structures in a worker. Stalkers, advancing Spitters, and Saboteurs follow Detour waypoints through their native movement controls. Add `navigation=0` to use the original steering. Run `npm run build:navigation` to regenerate the bundled worker.
- **Effekseer** adds world-positioned impacts, explosions, and Guardian attack cues to WebGPU and WebGL play. Add `effekseer=0` to disable the extra effects.
- **Terrain and voxels** are edited in Studio. Open any of the five authored worlds in Studio and choose **Play ZekNova** to try its refined Terrain3D draft and voxel approach markers. Use **Terrain3D heightmap** to bring an R16 export into a project, or **Voxel tool** to place, paint, and erase solid blocks. [Terrain3D and voxel workflow](docs/engine/TERRAIN3D_AND_VOXELS.md)

## Edit ZekNova in Studio

Run `npm run dev`, then open `http://127.0.0.1:8790/examples/studio/`.
Studio opens **ZekNova · actual game** by default and renders the real game
world inside its viewport. Select a tree, rock, resource, building, or officer
spawn in the hierarchy or viewport. Drag the transform gizmo, or edit the
transform fields and choose **Apply transform**. Grounded objects use Y as an
offset above the terrain. Use the object menu and **Add to game** to place
ZekNova buildings, resource deposits, and props. **Game settings** exposes
starting supplies, ambient threats, field training, and the preview officer rank.

**Save** writes `games/zeknova/project.json` through the local development
server. New game launches read that source project. Unchanged procedural trees
and rocks keep their team seed; only authored changes are saved. Existing
campaigns keep their saved officer position and resources.

**Play ZekNova** opens the actual game with the current edits, including unsaved
changes. Each playtest has isolated API responses and browser fallback storage;
it cannot overwrite a team campaign. Use **Reload** to reopen the saved source
project, and **Export JSON** for a portable project. Orbital Outpost and Beacon
Haven remain available in the project menu (or `?project=orbital` / `?project=haven`).

Repository writes are available only on the loopback local development server,
with session-bound tokens and revision checks. A hosted production instance can
read and preview the project but cannot write repository files through this API.
The bridge edits world layout, the reflected settings above, and authored
mission sequences. Terrain generation algorithms, built-in campaign logic,
and combat code remain source-code systems.

### Author playable missions

Choose **Missions** in the Studio toolbar, then **New mission**. Set its title
and briefing, choose an objective type, and select **Add objective**. Objectives
appear as selectable markers in the real world. **Place marker in world** lets
you click the terrain; the transform gizmo and **Marker X/Y/Z** fields also move
markers. **Focus marker** frames the selected objective.

- **Reach a location:** enter the green radius around its marker.
- **Collect resources:** collect the selected resource after the objective
  starts. Production, starting supplies, and objective rewards do not count.
- **Build a structure:** place new matching buildings inside the amber radius
  after the objective starts. Preplaced or previously built structures do not count.

Use **Add to game** to place resource deposits along the route when you need a
guaranteed supply. Starting supplies or earlier objective rewards can fund
construction; buildings still use the native terrain and placement requirements.

Set required amounts, marker radius, instructions, and a resource reward, then
choose **Apply objective**. **Move up / Move down** arrange objectives; **Earlier
mission / Later mission** arrange missions. These edits and mission deletion
use the same undo history as world editing. Deleting a mission also deletes its
objectives in one undo step. Disabled missions and objectives are skipped. An
enabled mission needs at least one enabled objective before playing.

**Save** persists missions in `games/zeknova/project.json`; **Reload** and
**Export JSON** include the complete sequence. **Play ZekNova** opens an isolated
playtest with **Start mission**, an objective checklist, progress, reward feedback,
and **Restart playtest**. **Walk to marker** uses the native movement target;
**Collect nearby …** collects a matching deposit within the native harvest range,
and **Build …** selects the native construction tool. WASD, E, and command mode
remain available. Restarting begins a
fresh world and fresh mission progress. Normal campaign launches retain the
built-in mission system; authored missions run only in Studio playtests.

Validate world and mission authoring with `npm run test:studio:game`.
The CI browser smoke also authors, saves, reloads, completes, and restarts a
three-objective mission using temporary projects at root and subpath deployments.

## Starting and resuming a team campaign

On the local PHP server, choose **Create a new team**, launch, and save once.
Share the team code shown before launch. Other officers can choose **Join an
existing team** and enter that code. Use the same email and team code to resume
a local officer. Hosted Medallion enrollment uses the existing team picker.

The browser checks the active team run before starting. If the connection drops
during play, keep the tab open. Saves retry on reconnect. **Campaign saved**
confirms that the server acknowledged a manual save. If another session has
advanced the same officer or restarted the team world, **Load current campaign**
returns to the current checkpoint. The previous offline snapshot stays separate
on that device. Restarting affects everyone on the team.

Deploy the PHP and browser changes together. Older pages must reload after a
team restart. Existing worlds use their original save until their first reset.

## Gameplay and validation

New officers receive seven-step field training with ambient combat, regional
hazards, and first-contact prompts held until they choose **Begin patrol** or
explicitly leave training. Guidance follows the current officer/team and stays
above the construction dock. The shared **First Outpost** objective tracks living,
connected power, water, communications, and defense. Team location signals
(rally, supplies, build, defend) use the existing heartbeat, expire after 90
seconds, and enforce a server-side cooldown.
Tree meshes blocking the exploration camera fade temporarily; collision,
harvesting, and shared materials remain unchanged.

Public leaderboard summaries are persisted alongside shared buildings. A
teammate's earlier personal campaign cannot reduce the team's best score/phase
within the run; resetting creates a fresh summary and preserves the archived run.
These prototype scores and world snapshots remain client reported. Record
validation and authenticated team signals do not replace the separate supervised
engine's server command authority; full flagship authority transfer remains open.

Regression and browser checks:

```bash
npm run test:improvements
npm test
npm run test:engine
npm run test:sdk
npx playwright install chromium
npm run test:campaign:recovery
npm run test:browser:smoke
```

The ordinary browser smoke lane uses software WebGL, real PHP sessions, and
temporary saves at both `/` and `/zeknova/`. It checks launch, training health,
construction layout, and missing assets. Hardware WebGPU performance and a full
human campaign playthrough remain separate certifications. Diagnostics at
`?game=zeknova&zge=overlay` expose startup and foreground frame-time samples;
paused/background intervals are excluded and long foreground stalls are retained.

Authentication and team enrollment run in a lightweight standalone bootstrap.
The Three.js runtime, source gameplay modules, models, terrain, WASM core, and
multiplayer simulation are loaded only after an enrolled player presses
**Launch ZekNova**.

## Hackathon source layout

The browser now starts from `src/main.js`. Gameplay rules that have completed the progressive migration are edited in the following modules:

```text
src/
├── game/
│   ├── Game.js
│   ├── Player.js
│   ├── Enemies.js
│   └── Missions.js
├── world/
│   ├── Terrain.js
│   ├── Collision.js
│   └── Biomes.js
├── multiplayer/
│   └── MultiplayerClient.js
├── ui/
│   └── MessageCenter.js
└── main.js
```

Biomes, mission definitions, player progression, enemy profiles, and collision radii in these modules are consumed by the live game. The generated Three.js renderer and main simulation loop remain in `assets/index-02987539.js` as a compatibility layer while their classes are migrated incrementally. See `CONTRIBUTING.md` before opening a pull request.

Runtime budgets, automatic quality tiers, and asset delivery rules are documented in [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md).

## V7 gameplay

- Hybrid third-person exploration and overhead command mode
- Correctly displaced terrain mesh so players, locals, buildings, and grounded machines sit on the visible surface
- Guaranteed central west-to-east river that divides the biome and makes crossings strategically necessary
- Captain-only command-mech flight; Ensign and Lieutenant officers remain terrain-bound
- Exact resource deficit messages such as “12 more biomass and 8 more credits” when construction fails
- Ensign + support scout, Lieutenant + construction biped, Captain + command mech
- Career progression replaces class selection: every new officer begins as an Ensign, earns Lieutenant after four completed team missions plus four personal contribution goals, and earns Captain after eight missions plus eight goals
- Registration selects Forest, Desert, Highlands, Arctic, or Wetlands as the player's initial deployment AO instead of granting an immediate rank
- High-quality Ensign/support-scout and Lieutenant/companion-mech GLBs lazy-load only for their matching officer sessions; optimized browser assets and procedural offline/loading fallbacks keep startup responsive
- Companion locomotion stays class-specific: the Ensign scout hovers, while the rigged Lieutenant mech remains ground-anchored and switches between real walking and running clips
- Holding Shift selects dedicated running clips for every loaded rig that provides one; walk-cycle speed scaling is reserved for fallback models without a run clip
- The Captain and construction mech use optimized skinned GLBs with dedicated walking/running animation clips, replacing their procedural placeholder meshes
- Browser-optimized model delivery: the Ensign is 1.3 MB with its skinned walking animation, and the scout is 1.5 MB after geometry, texture, quantization, and Meshopt optimization
- Deterministic five-region world generated from the internal team identifier
- Mineral and biomass collection, companion-robot rock mining, and individually harvestable alien trees
- Collidable stones and highland formations that become passable after the companion robot mines them
- Size-based tree chopping: small trees fall in one chop, while medium and large trees take longer and award more timber
- Seventeen human construction systems spanning planetary utilities, civic institutions, and Captain-scale corporate infrastructure
- A separate ZekNovan Aid construction tab provides nine shared projects: Field Clinic, Watershed Renewal, Peace Beacon, Sacred Grove Nursery, Village Habitat, Cultural Archive, Trade Pavilion, Guardian Watch, and Transit Gate. Every project costs minerals plus Colony Credits, remains destructible and repairable, and reduces tension by 10–20 points without counting toward human colony missions.
- Local bridge crossings and automatic boat deployment over open water
- Phase III hydro-suit traversal remains a later technology upgrade
- Guaranteed ZekNovan patrol encounter after roughly 14 seconds, followed by recurring 26–44 second encounter windows with up to three active defenders
- More detailed Space Monkey armor, drone/biped/mech assemblies, ZekNovan defenders, buildings, trees, resources, villages, rocks, bridge, and boat models
- Concept-art-aligned class palettes and silhouettes: olive Ensign/recon drone, blue-and-gold Lieutenant/construction biped, and teal-purple Captain/command mech
- Lightweight layered armor, emissive equipment details, and faceted materials for procedural fallback classes without post-processing passes
- Enemy health indicators, visible defense projectiles, material-transfer beams, and impact effects
- Six distinct ZekNovan roles: high-fidelity Stalker ambushers, Saboteur infrastructure raiders, ranged Spitter Gunners, flying Skyray Screechers, the rigged Juggernaut bruiser, and subterranean Burrower threats
- Browser-optimized enemy delivery: four new rigged Meshy enemy families use 1024px WebP textures, quantized Meshopt geometry/animation, shared source caches, skinned clones, lazy loading, and procedural offline fallbacks
- Animated models are measured from their actual skinned pose at unit scale, unsafe cross-file bone-scale keys are removed, and the normalization wrapper is set once from those raw bounds to prevent oversized or exploded spawns
- The eight new walk/run enemy assets total about 3.4 MB after optimization, down from roughly 250 MB of supplied source GLBs
- The Burrower uses a lightweight procedural seismic/emergence model because no dedicated Burrower rig was included; its warning, eruption, infrastructure damage, and rare-mineral reward systems are active
- Role-specific combat includes camouflage ambushes, suppressive volleys, marked targets, burrowing repositioning, strafing runs, signal cries, drone disruption, temporary utility sabotage, seismic emergence warnings, and rare-mineral exposure
- The Juggernaut “Ram” telegraphs committed tackles, performs ground slams, braces against frontal fire, prioritizes vulnerable infrastructure, crashes into world obstacles, and exposes rear/leg joints during recovery
- Shared Water or Safe Zone peace converts active Juggernauts into territorial guardians that intercept hostile units and suppress nearby AO hazard losses
- Full pause state on `P` or `Escape` that freezes production, movement, mining recovery, hazards, enemies, and all projectiles
- Gameplay updates are contained beneath Hackathon Standings instead of blocking the center of the world view
- Rock mining produces 5 iron ore per completed formation; Ensign robots cool for 10 seconds, Lieutenants for 5 seconds, and Captains for 2 seconds
- Five personal ammunition caches are guaranteed in every biome. A collected cache replenishes after one hour for that authenticated player and remains available to other crew members unless it is deposited into a future shared armory.
- Every construction recipe requires iron ore in addition to its other resources
- Direct utility networks: Water Works must be river-adjacent and directly connected to a Solar Grid; dependent buildings only operate when their required power, water, and data sources are within cable range
- Visible color-coded utility runs connect every consumer directly to its source, while disconnected structures stop contributing production, readiness, and mission progress
- Interconnected colony production, readiness indicators, four mission phases, and Civilization Readiness Score
- Twelve installation-driven missions across three career eras: Planetary Infrastructure (Ensign, missions 1–4), Public Civilization (Lieutenant, missions 5–9), and Corporate Power (Captain, missions 10–12)
- Every mission has three field-and-construction sub-objectives with live counters; the mission renders complete only after its full checklist is finished
- Environmental hazards, protected local territories, diplomacy choices, and defensive encounters
- Recurring ZekNovan diplomatic incidents appear at randomized 7–10 minute intervals after First Contact; every incident offers three choices that raise or lower persistent tension, trust, hostility, patrol pressure, and related colony systems
- Persistent First Contact outcomes: Shared Water transfers watershed control and steadily restores ecology/biomass while making patrols rare; Negotiation creates a visible 18-meter safe work zone that enemies will not enter or attack; Force Access begins all-out war with continuous 4.5–7.5 second reinforcement waves
- AI colony-advisor UI with deterministic offline advice and a secure server-side provider hook
- Click the in-world robot companion to open the SCOUT-01 conversation console; multi-turn chat automatically receives current resources, readiness, mission tier, diplomacy status, and installed structures
- AlphaGo-inspired AZL strategic advisor: SCOUT-01 captures live colony telemetry and runs a browser-safe, six-expert policy through a depth-7 PUCT search of up to 320 simulations in a Web Worker. It returns ranked macro-actions and a projected sequence without controlling the player or spending resources. This is inference-only and heuristic-guided; it does not claim to be a trained AlphaZero neural network.
- Team save data, prototype leaderboard endpoint, autosave, and local fallback persistence
- Persistent team multiplayer rooms: concurrent players on the same team see each other's live positions, online roster count, construction, harvested trees, mined rocks, and collected power-ups
- Conflict-safe PHP file locking and stable-ID world merging prevent simultaneous saves from erasing another player's installations or completed world interactions
- WebGPU-first rendering with WebGL 2 fallback through Three.js

## Controls

- `WASD` or the left controller stick — move. Left/right arrows or `J`/`L` turn the camera.
- Hold `Shift` or press the left stick while moving — sprint
- `E` — context action: collect a deposit, chop the nearest tree, direct the companion to mine a rock, or pick up a power-up
- `Space` — jump
- Point the mouse to aim. Left-click or press `Z` to fire. Right-drag to turn the camera.
- `Tab` — switch between exploration and command mode
- `R` — reset to safe terrain
- `F` — Captain-only Heavy Command Mech flight toggle
- `P` or `Escape` — pause or resume the simulation
- Alt-click or tap terrain to auto-walk, or SCOUT-01 to open the companion console. In Civilian Mode, a plain click also works.

To cross water before the advanced hydro upgrade, earn Colony Credits through tree harvesting or power-ups, mine minerals, and construct either:

- **Canopy Bridge:** creates a local walkable crossing over the illuminated bridge deck and costs 8 iron ore.
- **Survey Skiff:** unlocks automatic boat deployment whenever the officer enters open water and costs 12 iron ore.

## Direct utility connections

- **Solar Grid:** primary power source; consumers must be placed within 30 meters.
- **Water Works:** must be placed beside the river, within 30 meters of a Solar Grid. Water consumers must be within 26 meters of the Water Works.
- **AI Research Lab:** requires direct power and water, then acts as a data source with a 24-meter connection range.
- **Habitat, Creator Commons, and AI Research Lab:** require direct power and water connections.
- **Civic Hall:** requires direct power, water, and Research Lab data connections.
- **Defense Beacon and Survey Skiff:** require a direct Solar Grid connection.
- **Canopy Bridge:** is passive infrastructure and does not require an active utility connection.

The Utility Network panel beneath Hackathon Standings reports online and disconnected structures. Yellow cables carry power, blue pipes carry water, and violet lines carry research data. Existing saves remain compatible; connections are recalculated from building positions when the mission loads.

## Local development

```bash
npm run dev
```

This starts PHP's development server at `http://127.0.0.1:8790` with
`ZEKNOVA_ENV=local`. Contributors go directly to local officer/team setup—no
Medallion account or query-string flag is required. Local sessions exercise
the same PHP save, progression, team, and multiplayer endpoints as production.

To test the production authentication gate locally instead, run:

```bash
npm run dev:production
```

Production remains the default whenever `ZEKNOVA_ENV=local` is absent. The old
`?demo=1` browser-only mode remains available as an offline fallback.

For end-to-end multiplayer testing, use two authenticated Medallion accounts on a staging or production server. Create a team with the first account and join it from the second. Local `?demo=1` mode remains intended for single-browser gameplay testing.

## Multiplayer architecture

- `api/multiplayer.php` maintains one persistent room per internal team identifier.
- Clients send lightweight presence and world snapshots approximately once per second.
- Inactive players expire from the room roster after 20 seconds.
- Presence is deduplicated by authenticated account, so stale tabs do not inflate the online player count.
- Buildings and completed environmental interactions merge by stable IDs under an exclusive file lock.
- Remote players use inexpensive animated field avatars with visible beacons. The live roster reports name, rank, health, range, and bearing and can track a selected teammate without loading another high-fidelity character model.
- ZekNovan tension and trust use deduplicated relationship events, so simultaneous hostility or reconciliation actions accumulate instead of overwriting one another.
- `api/save.php` also merges shared-world arrays under a lock, so autosaves cannot remove another player's work.

This first multiplayer version is designed for small cooperative teams on ordinary PHP hosting. It does not require WebSockets or a dedicated game-server process. Combat enemies and rapidly changing physics remain local to each client; shared construction and persistent world progress are synchronized.

Production validation:

```bash
php -l api/multiplayer.php
php -l api/save.php
```

## Deploy to `medallionxln.com/zeknova/`

1. Back up `/domains/medallionxln.com/public_html/zeknova/`.
2. Upload the **contents** of the deployment package into that directory.
3. Choose **overwrite existing files**, but preserve the existing `data/` directory and saved JSON files.
4. Make `data/` writable by PHP but inaccessible from the web. Typical permissions are `0750` for the directory and `0640` for generated files, adjusted for the hosting account.
5. Confirm the URL is served over HTTPS.
6. Open `/zeknova/?v=7` and hard-refresh.
7. Confirm the Readiness Matrix says `WEBGPU ACTIVE · V7` or `WEBGL 2 FALLBACK · V7`.
8. For unattended progression across all five biomes, include `scripts/forest-tick.php` and schedule its [one-minute cron job](docs/SENTINEL_FOREST.md#hosting) with access to the same private campaign data.

The included `index.php` serves the built `index.html` with no-cache headers.

## Medallion XLN authentication (connected)

`ZEKNOVA_AUTH_MODE = 'medallion'` in `api/bootstrap.php` shares the parent
site's login session. The passwordless OTP login at `/api/auth/login` stores
`user_id`, `user_email`, and `user_name` in `$_SESSION` with the cookie on
path `/`, so ZekNova (served from `/zeknova/`) reads the same session — no
second password database exists.

How it works:

- Identity (id, email, display name) always comes from the shared XLN session.
- The production landing screen is a hard gate: no Medallion session means no
  crew form and no browser-created fallback officer.
- Game enrollment (callsign and team membership) is collected by the in-game
  form and stored per account in `data/enroll-<hash>.json`.
- Players create a named team or join an existing team from the enrollment
  dropdown. Internal team identifiers are generated automatically and are not
  exposed as signup fields.
- Every team shares one persistent five-region world; biome is no longer a
  player deployment choice.
- Officer rank is read from the progression profile in `data/`.
- Signing out inside ZekNova sets a `zeknova_signed_out` flag only; the
  Medallion XLN login is untouched. Enlisting again clears the flag and
  rejoins the same team.
- An unauthenticated `POST /api/session.php` returns
  `401 Sign in through Medallion XLN before entering ZekNova.`
- Set `ZEKNOVA_LOGIN_URL` or `ZEKNOVA_REGISTER_URL` if the parent sign-in and
  account-creation pages are not at `/auth/login/` and `/auth/register`.

For local development without the parent site, open the static `index.html`
file directly, or serve the project on localhost and append `?demo=1`. The UI
labels this as local-only mode. A normal localhost URL (without `?demo=1`)
still exercises the production gate, which makes the authentication behavior
testable before deployment.

## Connect DeepSeek to SCOUT-01

The browser never receives an API key. DeepSeek is now the default provider. Configure the key in the PHP server environment or copy `.env.example` to a Git-ignored `.env.production` file in the ZekNova application root:

```text
ZEKNOVA_AI_PROVIDER=deepseek
DEEPSEEK_API_KEY=your-server-side-key
DEEPSEEK_MODEL=deepseek-v4-flash
```

For another OpenAI-compatible provider, use:

```text
ZEKNOVA_AI_PROVIDER=custom
ZEKNOVA_AI_API_URL=https://provider.example/v1/chat/completions
ZEKNOVA_AI_API_KEY=your-server-side-key
ZEKNOVA_AI_MODEL=provider-model-id
```

Restart PHP or the hosting runtime after changing environment variables. Without a configured provider, SCOUT-01 remains available through its deterministic local reasoning fallback.

On shared Apache hosting, upload `.env.production` separately from the public
application bundle and set its permissions to `600`. The root `.htaccess`
denies web access to `.env` files, and host-level environment variables take
precedence over file values. Deployment bundles intentionally exclude the
secret file so updates cannot publish or overwrite production credentials.

## Persistence and multiplayer status

This is a playable live-service vertical slice. It provides near-real-time team presence, interpolated teammate avatars, team chat, synchronized construction and harvesting, and shared ZekNovan relationship events through ordinary PHP hosting. Combat enemies and projectile physics remain client-local. Before a larger public launch, move file-backed rooms into the existing database and add server-authoritative combat, stronger conflict resolution, team permissions, and rate limiting.

V7 save snapshots use schema version 4. The PHP endpoint accepts versions 1–4. Old saves remain compatible; version 4 persists mined rocks, mission activity counters, and the permanent First Contact outcome in addition to harvested trees and collected power-ups.

## Important files

- `src/main.ts` — application bootstrap, encounters, harvesting, input, and game loop
- `src/game/Terrain.ts` — procedural biome, harvestable trees, collectible power-ups, villages, resources, and environmental art
- `src/game/Player.ts` — movement, classes, detailed player/machine models, axe, boat traversal, and defense
- `src/game/Buildings.ts` — construction rules, detailed models, bridge crossing, and Survey Skiff unlock
- `src/game/Simulation.ts` — resources, timber, hazards, phases, scoring, and diplomacy
- `src/ui.ts` / `src/styles.css` — landing flow, HUD, construction dock, advisor, and controls
- `api/bootstrap.php` — authentication integration point
- `api/save.php` — prototype team persistence
- `api/leaderboard.php` — saved-team ranking endpoint
- `api/ai-advisor.php` — server-side model-provider hook

## Next production layers

- Connect real Medallion XLN user and team tables
- Move saves and leaderboard data into SQL
- Move positional presence from polling to WebSockets when concurrent room sizes outgrow small cooperative teams
- Add officer permissions and promotion workflows
- Add high-quality GLB replacements for Lieutenant and Captain while keeping procedural low-poly fallback models
- Add utility connections, roads, worker task queues, research tree, biome expansion, reforestation, and judge-facing scoring dashboard
- Add automated browser tests on supported browsers and representative devices

## Lightweight runtime scaling

- Terrain elevation is generated once into a 161 × 161 `Float32Array` and sampled with bilinear interpolation for movement, collision, construction, water, and enemy grounding.
- A uniform 10-meter spatial hash indexes mineable rocks, harvestable trees, resource deposits, and power-ups for local interaction and collision queries.
- Building utility sources use an 18-meter spatial hash plus a cached adjacency graph and cached operational state.
- The installation campaign uses a cached mission dependency graph rather than rebuilding the mission sequence on every HUD update.
- Ensign ballistic spheres, Captain missiles and barrages, hostile projectiles, and impact effects reuse bounded object pools to reduce garbage-collection spikes during combat.
- All 672 logical trees render through five instanced silhouette batches, while a 24-model proximity pool moves the detailed Meshy trees among the nearest visible harvestable trees. Proximity selection refreshes only after meaningful movement or a short interval instead of sorting the forest every frame.
- The terrain cache uses roughly 101 KB per active game; the spatial indexes, graph caches, instance matrices, and bounded pools keep their memory cost predictable as content density rises.

## Five areas of operation

The biome is divided into Forest, Desert, Highlands, Arctic, and Wetlands operations. Each AO has a distinct terrain palette, perimeter beacons, resource table, environmental hazard, two tactical objectives, and a permanent strategic completion reward. Completing an AO grants 5 Colony Credits plus its regional bonus.

Six static Meshy environment models use browser-optimized textures, with Meshopt geometry compression retained where available. The world contains 672 fully harvestable trees divided evenly between angular triangular canopies and substantially larger faceted-spherical alien canopies. Eight sub-variants add continuous height, width, depth, lean, color, and rotation variation. Five instanced low-poly batches keep the complete forest visible even in direct `file://` mode. Over HTTP, a fixed pool of 24 detailed GLBs—12 per alien-tree species—moves among the nearest visible trees, so scene-object and GPU-resource counts stay bounded regardless of forest density. Three instanced alien flower species and three lightweight animated fauna types add ground-level life. The three Arctic village structures load sequentially only near their settlement and atomically replace the procedural fallback. Frustum culling, distance culling, idle loading, and hardware-aware fallback keep the environment scalable. The core deployed environment set is about 11.3 MB. The heavier coral landmark loads only on capable desktop-class devices. See `BIOME_ASSETS.md` for the complete inventory.


## V7 activity-credit economy

- New colonies begin with 0 Colony Credits.
- Every fully harvested alien tree grants exactly +1 Colony Credit once.
- Every stamina, shield, or XP power-up grants exactly +1 Colony Credit once.
- Every defeated enemy grants +1 Colony Credit.
- Harvested tree IDs, mined rock IDs, collected power-up IDs, and mission counters persist in save version 4.

## Class combat and special attacks

- Ensigns launch fast kinetic ballistic spheres; confirmed impacts add special charge.
- Lieutenants fire instant precision lasers with the longest lock range.
- Captains launch homing missiles with splash damage against grouped enemies.
- Hits and eliminations fill a persistent 100-point special gauge displayed below the standings. Press `Q` or the SPECIAL action button when full.
- Kinetic Singularity, Prismatic Laser Sweep, and Command Missile Storm deliver class-specific 15–23 meter AOE attacks with distance-based damage falloff.
- Canopy Bridge cost: 20 minerals + 8 iron ore + 5 Colony Credits.
- Survey Skiff cost: 30 minerals + 12 iron ore + 8 Colony Credits.
- Passive credit generation was removed so credits reflect player activity.
- Construction denial messages report the exact mineral and credit shortfall.

## Audio

Two authored tracks provide the background score, selected by what the player is
doing:

| track | when it plays |
|---|---|
| **Weightless Horizons** | exploration, building, travel — the default bed |
| **ZekNova Awakens** | a Guardian encounter is live |

`src/game/MusicDirector.js` owns the score. The decision (`trackFor`) is pure
and tested in Node; playback, crossfade and the `<audio>` elements are kept
separate so the state machine can be tested without a DOM. Track selection
polls `bossManager.active` at 250 ms and crossfades over 1.2 s.

Combat audio in `src/game/CombatAudioDirector.js` remains **procedural
synthesis** (`assetFilesAvailable: 0`) — short percussive hits keyed to
individual blows. It shares nothing with the score but the speakers, so a
combat stinger never waits on a music decode.

Players control the score from the pause menu: a mute toggle and a volume
slider, both real form controls with visible focus, state carried by text as
well as colour, persisted in `localStorage` under `zeknova.music.v1`. Audio
never starts before the LAUNCH gesture — browsers refuse autoplay, and a
rejected `play()` leaves the director silent rather than throwing. The score
crossfade is equal-power, so a Guardian arriving does not open a 3 dB hole in
the music, and the score bus ducks under blasts, phase warnings and player
death (see below).

### The mix

The sampled effects library and its gameplay routing are
[ZGE-28](docs/engine/ZGE_28_AUDIO.md): 228 original cue banks, every gameplay
event mapped. The signal path they run through is
[ZGE-31](docs/engine/ZGE_31_SOUND_DESIGN.md) — seven synthesized convolution
rooms selected by biome and interior, air absorption and geometry occlusion on
every world voice, a wet/dry ratio that rises with distance, ducking for the
handful of events the player must not miss, and a master limiter in place of
the broad compressor that was flattening loud scenes. `npm run test:audio`
grades the model and the graph in Node; `npm run test:audio:browser` measures
the real PCM in Chromium.

Files live in `assets/audio/` (~15 MB total) and are served as `audio/mpeg`
with range requests enabled, so seeking works.
