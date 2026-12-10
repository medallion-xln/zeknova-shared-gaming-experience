// ZGE-30 diagnostic: orbit the live companion model from 4 sides to learn its facing.
// usage: node scripts/zge30/inspect-companion.mjs <outDir> <rank>
import { bootGame, save, sleep } from './lib.mjs';
const [outDir, rank = 'ensign'] = process.argv.slice(2);
const run = await bootGame({ rank, outDir });
const { page } = run;
const out = {};
try {
  await page.addStyleTag({ content: 'body > *:not(#app), .hud, header, aside, section, nav, footer, [class*=toast], [class*=panel], [class*=hud] { visibility:hidden !important } #viewport, #viewport canvas { visibility:visible !important }' });
  out.info = await page.evaluate(() => {
    const g = ZekNovaGame; g.__nativeCam = g.updateExploreCamera; g.updateExploreCamera = () => {};
    g.player.animateMachine = () => {}; g.player.machine.rotation.set(0, 0, 0);
    g.__saved = g.enemies.splice(0); for (const e of g.__saved) e.visible = false;
    const m = g.player.machine; let hq; m.traverse(o => { if (/HighQualityModel/.test(o.name) && !hq) hq = o; });
    const Box = g.player.group.position.constructor;
    const mesh = []; hq?.traverse(o => { if (o.isMesh) mesh.push({ name: o.name, verts: o.geometry.attributes.position.count, mat: o.material?.name, matType: o.material?.type }); });
    return { hqName: hq?.name, hqRot: hq && [hq.rotation.x, hq.rotation.y, hq.rotation.z], hqScale: hq?.scale.toArray(), children: hq?.children.map(c => c.name), mesh: mesh.slice(0, 10) };
  });
  for (const [label, ang] of [['front', 0], ['right', Math.PI / 2], ['back', Math.PI], ['left', -Math.PI / 2], ['top', null]]) {
    await page.evaluate(([ang]) => {
      const g = ZekNovaGame, m = g.player.machine, cam = g.camera; const c = m.getWorldPosition(m.position.clone());
      // machine-local +Z rotated into world
      const yaw = m.getWorldQuaternion(cam.quaternion.clone());
      const fwd = new c.constructor(0, 0, 1).applyQuaternion(yaw);
      if (ang === null) { cam.position.set(c.x, c.y + 6, c.z + .01); }
      else { const d = fwd.clone().applyAxisAngle(new c.constructor(0, 1, 0), ang).multiplyScalar(5.5); cam.position.copy(c).add(d).add(new c.constructor(0, .6, 0)); }
      cam.lookAt(c);
      g.player.machine.userData.__freeze = true;
    }, [ang]);
    await sleep(500);
    await page.screenshot({ path: `${outDir}/inspect-${rank}-${label}.png`, clip: { x: 340, y: 150, width: 600, height: 500 } });
  }
} catch (e) { out.failure = String(e.stack || e).slice(0, 600); }
finally { save(`${outDir}/inspect-${rank}.json`, out); await run.close(); console.log(JSON.stringify(out).slice(0, 1500)); }
