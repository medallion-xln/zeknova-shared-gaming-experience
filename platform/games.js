/**
 * ZGE Game Portal — game registry (data-driven).
 *
 * The portal renders whatever is registered here. Registering or launching a new
 * game must NOT require editing core engine internals: a game is a data entry
 * plus a launch URL. The flagship ZekNova is the first registered game; the two
 * `engine-sample` entries are existing, real SDK-built sample games already in
 * this repository (Beacon Haven, Orbital Outpost) — they are not fabricated.
 */
import { applicationPath } from './paths.js';

export const PORTAL_SCHEMA = "zge.game-registry.v1";

export const games = [
  {
    id: "zeknova",
    name: "ZekNova: Prepare the Planet",
    kind: "flagship",
    status: "playable",
    tagline: "Cooperative WebGPU colony-simulation flagship",
    description:
      "Form or join a team, deploy into a persistent five-region world, and build one shared civilization. Twelve installation missions, twelve boss encounters, authenticated persistence, and cooperative multiplayer — the original ZekNova experience, launched through the portal.",
    categories: ["colony-simulation", "cooperative", "campaign"],
    engine: {
      compatible: true,
      minimum: "0.1.0",
      runtime: "@zge/core + @zge/zeknova-compat",
      rendering: "WebGPU (WebGL 2 fallback)",
      notes: "Boots the authoritative ZekNova runtime under the ZGE kernel via the compatibility adapter.",
    },
    launch: {
      url: applicationPath('?game=zeknova'),
      mode: "full-page",
      target: "_self",
      rel: "nofollow",
      passesQuery: false,
      note: "Handed to the index router, which serves the original game entry (index.html) unchanged.",
    },
    save: {
      integration: "php-session",
      transport: "api/save.php (file-backed, flock merge)",
      schemaVersions: [1, 2, 3, 4],
      notes: "Save state, officer profile and shared world are keyed by authenticated account/team; independent of the portal URL.",
    },
    deepLinks: [
      "/?v=7",
      "/?demo=1",
      "/?demo=1&mission=1",
      "/?demo=1&boss=1",
      "/?safe",
      "/?webgl",
      "/?qaRank=captain",
      "/?worldclaw=1",
    ],
    lifecycle: {
      entryStates: ["portal", "launch", "authenticate", "enlist", "gameplay-ready"],
      errorHandling:
        "The game entry has its own login gate and fatal-error shell; a launch failure renders an in-page error and never corrupts save state.",
    },
    artwork: { glyph: "◈", accent: "zeknova" },
  },
  {
    id: "beacon-haven",
    name: "Beacon Haven",
    kind: "engine-sample",
    status: "playable",
    tagline: "Independent SDK-built sample game",
    description:
      "A cohesive Studio+SDK sample: terrain, imported multi-mesh shelters, a player, three collectibles, build-with-cost, one-shot interact, an objective, and save/export — built entirely on the public @zge/sdk.",
    categories: ["engine-sample", "sdk"],
    engine: {
      compatible: true,
      minimum: "0.1.0-preview.13",
      runtime: "@zge/sdk",
      rendering: "WebGPU / WebGL",
      notes: "Consumes public package exports only; no ZekNova imports.",
    },
    launch: { url: applicationPath('examples/beacon-haven/'), mode: "full-page", target: "_blank", rel: "noopener" },
    save: { integration: "local-project", transport: "export/import project JSON", schemaVersions: [2], notes: "Local authoring project; export via Studio." },
    lifecycle: { entryStates: ["portal", "launch", "play"], errorHandling: "Static sample page; load errors surface in the browser console only." },
    artwork: { glyph: "⬡", accent: "sample" },
  },
  {
    id: "orbital-outpost",
    name: "Orbital Outpost",
    kind: "engine-sample",
    status: "playable",
    tagline: "Independent SDK sample game",
    description:
      "An independent SDK game that consumes public @zge/sdk exports only and runs an edited exported project independently of the monorepo.",
    categories: ["engine-sample", "sdk"],
    engine: {
      compatible: true,
      minimum: "0.1.0-preview.13",
      runtime: "@zge/sdk",
      rendering: "WebGPU / WebGL",
      notes: "Referenced by ZekNova Studio as its Play target; consumes public package exports only.",
    },
    launch: { url: applicationPath('examples/orbital-outpost/'), mode: "full-page", target: "_blank", rel: "noopener" },
    save: { integration: "local-project", transport: "export/import project JSON", schemaVersions: [2], notes: "Local authoring project." },
    lifecycle: { entryStates: ["portal", "launch", "play"], errorHandling: "Static sample page; load errors surface in the browser console only." },
    artwork: { glyph: "◆", accent: "sample" },
  },
];

export function flagship() {
  return games.find((g) => g.kind === "flagship") ?? null;
}

export function byId(id) {
  return games.find((g) => g.id === id) ?? null;
}

export function validateRegistry(entries = games) {
  const ids = new Set();
  for (const g of entries) {
    if (!g || typeof g.id !== "string" || !/^[a-z0-9-]{1,64}$/.test(g.id)) throw new TypeError(`invalid game id: ${g?.id}`);
    if (ids.has(g.id)) throw new TypeError(`duplicate game id: ${g.id}`);
    ids.add(g.id);
    if (!g.name || !g.launch || typeof g.launch.url !== "string") throw new TypeError(`incomplete game entry: ${g.id}`);
    if (g.engine && typeof g.engine.compatible !== "boolean") throw new TypeError(`invalid engine metadata: ${g.id}`);
  }
  return true;
}
