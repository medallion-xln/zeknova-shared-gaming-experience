import { readFile, writeFile, stat } from 'node:fs/promises';
const root = process.argv[2] + '/';
const { HUMAN_BUILDINGS } = await import(root + 'src/game/Buildings.js');
const { BUILDING_COLLISION_RADII } = await import(root + 'src/world/Collision.js');
const seg = await readFile(root + 'src/runtime-reconstructed/compat/segments/01-vendor-and-bootstrap.js', 'utf8');
const cert = JSON.parse(await readFile('/tmp/zge27/building-cert-summary.json', 'utf8'));
const aid = {};
for (const m of seg.matchAll(/\{type:"(zek_[a-z]+)",label:"([^"]+)",icon:"[^"]*",audience:"zeknovan",description:"([^"]+)"[^}]*?,cost:\{([^}]*)\}/g)) {
  aid[m[1]] = { label: m[2], description: m[3], cost: Object.fromEntries(m[4].split(',').map(kv => kv.split(':')).map(([k, v]) => [k, Number(v)])) };
  const t = m[3].match(/reduces tension by (\d+) and adds (\d+) trust/); if (t) Object.assign(aid[m[1]], { tensionDelta: -Number(t[1]), trustDelta: Number(t[2]) });
}
const legacyBespoke = new Set(['power', 'water', 'habitat', 'defense', 'bridge', 'boat']);
const zek = ['zek_clinic', 'zek_watershed', 'zek_beacon', 'zek_grove', 'zek_habitat', 'zek_archive', 'zek_market', 'zek_watch', 'zek_transit'];
const rows = [];
for (const type of [...Object.keys(HUMAN_BUILDINGS), ...zek]) {
  const file = `assets/models/buildings/${type}.glb`, bytes = await readFile(root + file);
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  const node = name => json.nodes.find(n => n.name === name);
  const tris = name => { const n = node(name); if (n?.mesh === undefined) return null; return json.meshes[n.mesh].primitives.reduce((s, p) => s + (p.indices !== undefined ? json.accessors[p.indices].count / 3 : 0), 0); };
  const rootNode = node('ZK_' + type), human = HUMAN_BUILDINGS[type];
  const colliders = json.nodes.filter(n => new RegExp(`^${type}_COL_\\d+$`).test(n.name)).length;
  rows.push({
    id: type,
    label: human?.label ?? aid[type]?.label,
    audience: human ? 'colony' : 'zeknovan',
    purpose: human?.description ?? aid[type]?.description,
    rankRequired: human?.rank ?? 'any',
    cost: human?.cost ?? aid[type]?.cost,
    ...(aid[type]?.tensionDelta !== undefined ? { tensionDelta: aid[type].tensionDelta, trustDelta: aid[type].trustDelta } : {}),
    utilitiesRequired: human?.utilities ?? [],
    placement: type === 'bridge' || type === 'boat' ? 'river channel / shoreline (water infrastructure site)' : type === 'habitat' ? 'habitat site + utility connections' : type === 'water' ? 'buildable ground within 50 m of the river' : 'buildable ground; utility connection rules',
    footprintRadiusM: rootNode.extras.zk_radius,
    heightM: rootNode.extras.zk_height,
    nativeCollisionRadiusM: BUILDING_COLLISION_RADII[type] ?? (type === 'bridge' || type === 'boat' ? null : 1.3),
    wallColliderBoxes: colliders,
    lod0Triangles: tris(`${type}_LOD0`), lod1Triangles: tris(`${type}_LOD1`),
    upgradeModule: !!node(`${type}_UPGRADE`),
    model: file, modelBytes: (await stat(root + file)).size, kit: rootNode.extras.zk_kit,
    previousVisual: legacyBespoke.has(type) ? 'procedural primitives (bespoke)' : zek.includes(type) ? 'procedural primitives (bespoke aid shape)' : 'procedural generic tower (shared fallback branch)',
    worldCompatibility: type === 'bridge' || type === 'boat' ? 'all biomes with river water' : 'all five land biome bands + settlement; biome weathering tint',
    interactions: type === 'bridge' ? 'walkable deck / water traversal' : type === 'boat' ? 'enables waterborne traversal' : zek.includes(type) ? 'diplomatic aid: tension/trust effect, cooldown' : 'utility network node; damage, repair at half cost',
    certifiedInBrowserBy: cert.certifiedBy[type] ?? [],
  });
}
const manifest = {
  schema: 'zge27.building-manifest.v1', generatedAt: new Date().toISOString(),
  discovered: rows.length, roster: { colony: rows.filter(r => r.audience === 'colony').length, zeknovan: rows.filter(r => r.audience === 'zeknovan').length },
  notes: [
    'Building records (type, position, rotation, level, health) are unchanged; saved worlds keep loading and upgrade to the new models on load.',
    'The native circular collision footprint (src/world/Collision.js) remains the gameplay authority; wall collider boxes add officer/camera collision where walls extend beyond it.',
    'No building upgrade gameplay exists in the runtime (records are always level 1). The habitat ships a level-2 module that is shown only if a record reports level >= 2.',
    'Construction is instant in the runtime; no in-progress state is rendered, to avoid misrepresenting progress.',
  ],
  buildings: rows,
};
await writeFile(root + 'docs/engine/ZGE_27_SCC_BUILDING_MANIFEST.json', JSON.stringify(manifest, null, 2) + '\n');
console.log(rows.length, rows.filter(r => r.certifiedInBrowserBy.length).length, rows.reduce((s, r) => s + r.modelBytes, 0));
