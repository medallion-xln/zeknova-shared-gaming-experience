// ZGE-30 shared probe helpers: real player boot through the title screen, then
// in-page measurement of the companion (player.machine) against the live camera.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

export const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function bootGame({ rank = 'captain', renderer = 'default', published = false, outDir, extra = '' }) {
  mkdirSync(outDir, { recursive: true });
  const flag = renderer === 'webgl' ? '&webgl=1' : renderer === 'webgpu' ? '&webgpu=1' : '';
  const server = await authorityServer({ enabled: false });
  const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-unsafe-webgpu', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await context.request.post(server.base + 'api/session.php', { data: { displayName: 'ZGE30 Probe', email: `zge30-${rank}@example.invalid`, teamName: 'ZGE30 ' + rank, teamCode: 'ZGE30-' + rank.toUpperCase() } });
  for (const rel of (process.env.ZGE30_ORIGINALS ?? '').split(',').filter(Boolean)) {
    const { readFileSync } = await import('node:fs');
    const body = readFileSync(new URL('../../artifacts/zge30/phase0/originals/' + rel, import.meta.url), 'utf8');
    await context.route('**/' + rel + '*', route => route.fulfill({ status: 200, contentType: 'text/javascript', body }));
  }
  const page = await context.newPage();
  const log = { errors: [], warnings: [], pageErrors: [], http4xx: [] };
  page.on('console', m => { const t = m.type(), text = m.text().slice(0, 300); if (t === 'error') log.errors.push(text); else if (t === 'warning') log.warnings.push(text); });
  page.on('pageerror', e => log.pageErrors.push(String(e.stack || e.message).slice(0, 500)));
  page.on('response', r => { if (r.status() >= 400) log.http4xx.push({ url: r.url().replace(server.base, '/'), status: r.status() }); });
  const url = published
    ? server.base + `?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=${rank}${flag}${extra}`
    : server.base + `?game=zeknova&qaRank=${rank}${flag}${extra}`;
  await page.goto(url);
  if (!published) {
    const launch = page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true });
    if (await launch.waitFor({ state: 'visible', timeout: 40000 }).then(() => true, () => false)) await launch.click();
  }
  await page.waitForFunction(() => window.ZekNovaGame?.player && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  // companion HQ mesh attaches after gameplay-ready + 3.2 s
  await page.waitForFunction(() => {
    const m = ZekNovaGame.player?.machine; if (!m) return false;
    let hq = false; m.traverse(o => { if (/HighQualityModel/.test(o.name)) hq = true; }); return hq;
  }, null, { timeout: 60000 }).catch(() => {});
  await sleep(800);
  return { server, browser, context, page, log, close: async () => { await browser.close(); await server.close(); } };
}

export async function dismissModals(page) {
  const modal = page.locator('#diplomacy-modal');
  if (await modal.isVisible().catch(() => false)) { await page.locator('#diplomacy-modal button').filter({ hasText: /Negotiate/i }).first().click({ timeout: 4000 }).catch(() => {}); await sleep(400); }
}

/** In-page: companion screen box, aim-zone overlap, officer box, world yaw. */
export const measureFn = () => {
  const g = ZekNovaGame, cam = g.camera, m = g.player.machine, canvas = g.renderer.domElement;
  const W = canvas.clientWidth || 1280, H = canvas.clientHeight || 800;
  cam.updateMatrixWorld(); m.updateWorldMatrix(true, true);
  const V = m.position.constructor;
  const box = (root, filter) => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, n = 0, behind = 0;
    const v = new V();
    root.traverseVisible(o => {
      if (!o.isMesh || !o.geometry || (filter && !filter(o))) return;
      const pos = o.geometry.attributes.position; if (!pos) return;
      const step = Math.max(1, Math.floor(pos.count / 400));
      for (let i = 0; i < pos.count; i += step) {
        v.fromBufferAttribute(pos, i);
        if (o.isSkinnedMesh && o.applyBoneTransform) o.applyBoneTransform(i, v);
        v.applyMatrix4(o.matrixWorld).project(cam);
        if (v.z > 1) { behind++; continue; }
        const x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * H;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); n++;
      }
    });
    if (!n) return null;
    const cx0 = Math.max(0, minX), cx1 = Math.min(W, maxX), cy0 = Math.max(0, minY), cy1 = Math.min(H, maxY);
    return { x0: +minX.toFixed(0), y0: +minY.toFixed(0), x1: +maxX.toFixed(0), y1: +maxY.toFixed(0), heightFrac: +(Math.max(0, cy1 - cy0) / H).toFixed(3), areaFrac: +((Math.max(0, cx1 - cx0) * Math.max(0, cy1 - cy0)) / (W * H)).toFixed(3), behind };
  };
  // Calibrated local box (skinned HQ rigs measured by their calibration contract, since
  // CPU skinning is off by a unit factor for these rigs), projected by its 8 corners.
  const calibrated = (() => {
    const inv = m.matrixWorld.clone().invert(), lb = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    const grow = (x, y, z) => { const a = [x, y, z]; for (let i = 0; i < 3; i++) { lb.min[i] = Math.min(lb.min[i], a[i]); lb.max[i] = Math.max(lb.max[i], a[i]); } };
    const tmp = new V(), M = m.matrixWorld.constructor;
    for (const child of m.children) {
      if (!child.visible || /ZGE30/.test(child.name)) continue;
      let skinned = false; const lmin = [Infinity, Infinity, Infinity], lmax = [-Infinity, -Infinity, -Infinity];
      child.traverseVisible(o => {
        if (!o.isMesh) return; skinned ||= !!o.isSkinnedMesh;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        const bb = o.geometry.boundingBox, mm = new M().multiplyMatrices(inv, o.matrixWorld);
        for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
          tmp.set(x, y, z).applyMatrix4(mm); const a = [tmp.x, tmp.y, tmp.z];
          for (let i = 0; i < 3; i++) { lmin[i] = Math.min(lmin[i], a[i]); lmax[i] = Math.max(lmax[i], a[i]); }
        }
      });
      if (!isFinite(lmin[0])) continue;
      const H = Number(child.userData?.targetHeight);
      if (skinned && H > 0) {
        const sx = lmax[0] - lmin[0], sy = lmax[1] - lmin[1], sz = lmax[2] - lmin[2], k = H / sy, p = child.position;
        grow(p.x - sx * k / 2, p.y, p.z - sz * k / 2); grow(p.x + sx * k / 2, p.y + H, p.z + sz * k / 2);
      } else { grow(...lmin); grow(...lmax); }
    }
    if (!isFinite(lb.min[0])) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, behind = 0;
    for (const x of [lb.min[0], lb.max[0]]) for (const y of [lb.min[1], lb.max[1]]) for (const z of [lb.min[2], lb.max[2]]) {
      tmp.set(x, y, z).applyMatrix4(m.matrixWorld).project(cam);
      if (tmp.z > 1) { behind++; continue; }
      const sx = (tmp.x + 1) / 2 * W, sy = (1 - tmp.y) / 2 * H;
      minX = Math.min(minX, sx); maxX = Math.max(maxX, sx); minY = Math.min(minY, sy); maxY = Math.max(maxY, sy);
    }
    const worldHeight = (lb.max[1] - lb.min[1]) * m.scale.y;
    if (behind === 8) return { behind, worldHeight };
    const cx0 = Math.max(0, minX), cx1 = Math.min(W, maxX), cy0 = Math.max(0, minY), cy1 = Math.min(H, maxY);
    return { x0: +minX.toFixed(0), y0: +minY.toFixed(0), x1: +maxX.toFixed(0), y1: +maxY.toFixed(0), heightFrac: +(Math.max(0, cy1 - cy0) / H).toFixed(3), areaFrac: +((Math.max(0, cx1 - cx0) * Math.max(0, cy1 - cy0)) / (W * H)).toFixed(3), behind, worldHeight: +worldHeight.toFixed(2) };
  })();
  const drone = box(m);
  const officerRoot = g.player.hqModels?.marine ?? g.player.group;
  const officer = box(g.player.group, o => { let p = o; while (p) { if (p === m) return false; p = p.parent; } return true; });
  // central aim zone: middle 24% x 30% of the viewport around the crosshair
  const az = { x0: W * .38, x1: W * .62, y0: H * .35, y1: H * .65 };
  let aimOverlap = 0;
  if (drone) {
    const ox = Math.max(0, Math.min(drone.x1, az.x1) - Math.max(drone.x0, az.x0)), oy = Math.max(0, Math.min(drone.y1, az.y1) - Math.max(drone.y0, az.y0));
    aimOverlap = +((ox * oy) / ((az.x1 - az.x0) * (az.y1 - az.y0))).toFixed(3);
  }
  let aimOverlapCalibrated = 0;
  if (calibrated && calibrated.behind > 0 && calibrated.behind < 8) aimOverlapCalibrated = 1; // crosses the camera plane
  else if (calibrated?.x0 !== undefined) {
    const ox = Math.max(0, Math.min(calibrated.x1, az.x1) - Math.max(calibrated.x0, az.x0)), oy = Math.max(0, Math.min(calibrated.y1, az.y1) - Math.max(calibrated.y0, az.y0));
    aimOverlapCalibrated = +((ox * oy) / ((az.x1 - az.x0) * (az.y1 - az.y0))).toFixed(3);
  }
  const wp = new V(); m.getWorldPosition(wp);
  const camDist = +wp.distanceTo(cam.position).toFixed(2);
  const e = m.matrixWorld.elements; const worldYaw = Math.atan2(e[8], e[10]);
  let hqName = null, hqHeight = null;
  m.traverse(o => { if (/HighQualityModel/.test(o.name)) { hqName = o.name; hqHeight = o.userData?.targetHeight ?? null; } });
  return {
    W, H, fov: cam.fov, officerClass: g.user.officerClass, calibrated, aimOverlapCalibrated, drone, officer, aimOverlap, camDist, worldYaw: +worldYaw.toFixed(4),
    local: { x: +m.position.x.toFixed(2), y: +m.position.y.toFixed(2), z: +m.position.z.toFixed(2), ry: +m.rotation.y.toFixed(3), scale: +m.scale.x.toFixed(3) },
    hqName, hqHeight, playerYaw: +g.player.group.rotation.y.toFixed(4),
  };
};

export function save(path, data) { writeFileSync(path, JSON.stringify(data, null, 1)); }
