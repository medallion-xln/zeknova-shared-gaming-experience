const repo = process.argv[2];
const { chromium } = await import(repo + '/node_modules/playwright/index.mjs');
const { authorityServer } = await import(repo + '/tests/helpers/authority-server.mjs');
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = []; page.on('pageerror', e => errors.push(e.message));
try {
  await page.goto(server.base + '?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=captain');
  await page.waitForFunction(() => window.ZekNovaGame?.buildings?.zkBuildingModels && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  const r = await page.evaluate(async () => {
    const g = ZekNovaGame, m = g.buildings, t = g.terrain, p = g.player.group.position, api = m.zkBuildingModels;
    const ids = ['healthy', 'damaged', 'destroyed'];
    ids.forEach((id, i) => { const x = p.x + (i - 1) * 9, z = p.z + 12; m.addRecord({ id: 's-' + id, type: 'habitat', x, y: t.heightAt(x, z), z, rotation: 0, level: 1, health: 1000, maxHealth: 1000, healthSchemaVersion: 1 }); });
    await api.ensure('habitat'); api.sync();
    const grp = id => m.group.children.find(c => c.userData.buildingId === 's-' + id), rec = id => m.records.find(r => r.id === 's-' + id);
    const mats = id => { const s = new Set(); grp(id).traverse(o => o.isMesh && s.add(o.material)); return [...s]; };
    const before = { shared: mats('healthy').every(mm => mm.userData.zkShared), sameAsDamaged: mats('healthy')[0] === mats('damaged')[0] };
    rec('damaged').health = 400; rec('destroyed').health = 0;
    await new Promise(r => setTimeout(r, 600));
    const during = {
      healthyStillShared: mats('healthy').every(mm => mm.userData.zkShared && mm.opacity === 1 && !mm.transparent),
      damagedPrivate: mats('damaged').every(mm => !mm.userData.zkShared), damagedState: grp('damaged').userData.zkState,
      destroyedPrivate: mats('destroyed').every(mm => !mm.userData.zkShared && mm.transparent && mm.opacity === .48), destroyedScaleY: grp('destroyed').scale.y, destroyedState: grp('destroyed').userData.zkState,
      noLeak: mats('healthy').every(mm => mm.opacity === 1),
    };
    const emissive = []; for (let i = 0; i < 6; i++) { await new Promise(r => setTimeout(r, 220)); emissive.push(+Math.max(...mats('damaged').map(mm => mm.emissiveIntensity)).toFixed(2)); }
    rec('damaged').health = 1000; rec('destroyed').health = 1000;
    await new Promise(r => setTimeout(r, 600));
    const after = { bothShared: ['damaged', 'destroyed'].every(id => mats(id).every(mm => mm.userData.zkShared)), destroyedScaleY: grp('destroyed').scale.y, status: api.status() };
    // removal releases private/hologram clones
    rec('damaged').health = 300; await new Promise(r => setTimeout(r, 400));
    const g2 = grp('damaged'); m.group.remove(g2); m.records.splice(m.records.indexOf(rec('damaged')), 1);
    await new Promise(r => setTimeout(r, 400));
    return { before, during, damagedEmissiveSamples: emissive, after: { bothShared: after.bothShared, destroyedScaleY: after.destroyedScaleY, sharedMaterials: after.status.sharedMaterials, privateGroups: after.status.privateMaterialGroups }, afterRemoval: (({ disposedMaterials, privateMaterialGroups, managedGroups }) => ({ disposedMaterials, privateMaterialGroups, managedGroups }))(api.status()) };
  });
  console.log(JSON.stringify({ ...r, errors }, null, 1));
} finally { await browser.close(); await server.close?.(); }
