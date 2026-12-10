import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

const [output, snapshot, rankOnly] = process.argv.slice(2);
assert(output, 'Provide output directory');
await mkdir(output, { recursive: true });
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const ranks = rankOnly ? [rankOnly] : ['ensign', 'lieutenant', 'captain'];
const rows = [];
const reporting = async () => writeFile(join(output, 'continuous.json'), JSON.stringify(rows, null, 2) + '\n');
function stats(records) {
  const sorted = records.filter(Number.isFinite).toSorted((a, b) => a - b);
  if (!sorted.length) return null;
  return { count: sorted.length, mean: sorted.reduce((a, b) => a + b, 0) / sorted.length,
    p50: sorted[Math.ceil(sorted.length * .50) - 1], p95: sorted[Math.ceil(sorted.length * .95) - 1],
    p99: sorted[Math.ceil(sorted.length * .99) - 1], max: sorted.at(-1) };
}
try {
  for (const rank of ranks) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const row = { rank, errors: [], segments: {}, keys: [] };
    rows.push(row);
    page.on('pageerror', error => row.errors.push(error.message));
    try {
      if (snapshot && snapshot !== '-') {
        const paths = JSON.parse(await readFile(join(snapshot, 'paths.json'), 'utf8'));
        const files = new Map(await Promise.all(paths.map(async path => ['/' + path, await readFile(join(snapshot, path))])));
        await page.route('**/*.js*', route => {
          const body = files.get(new URL(route.request().url()).pathname);
          return body ? route.fulfill({ contentType: 'text/javascript', body }) : route.continue();
        });
      }
      await page.goto(server.base + '?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=' + rank);
      await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions.bones >= 20
        && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 50000 });
      const canvas = page.locator('#viewport canvas');
      const survey = page.getByRole('combobox', { name: 'World survey' });
      await survey.selectOption('visit/desert-patrol'); await canvas.focus();
      await page.evaluate(async () => {
        const { Vector3 } = await import('./assets/vendor/three.module.min.js');
        const g = ZekNovaGame, officer = g.officerPresentation, actor = g.player.group;
        const root = g.player.hqModels?.marine ?? actor.children.find(node => node.userData.targetHeight === 1.82);
        const vector = new Vector3();
        const world = node => node.getWorldPosition(new Vector3());
        const feet = ['Left', 'Right'].map(side => {
          const joints = ['UpLeg', 'Leg', 'Foot', 'ToeBase'].map(name => root.getObjectByName(side + name));
          const vertices = [];
          root.traverse(mesh => {
            if (!mesh.isSkinnedMesh) return;
            const ids = joints.slice(2).map(bone => mesh.skeleton.bones.indexOf(bone)).filter(id => id >= 0);
            const indices = mesh.geometry.getAttribute('skinIndex'), weights = mesh.geometry.getAttribute('skinWeight');
            if (!ids.length || !indices || !weights) return;
            for (let i = 0; i < indices.count; i++) {
              let total = 0;
              for (let j = 0; j < 4; j++) if (ids.includes(indices.getComponent(i,j))) total += weights.getComponent(i,j);
              if (total < .55) continue;
              const y = mesh.localToWorld(mesh.getVertexPosition(i, vector)).y;
              vertices.push({ mesh, i, y });
            }
          });
          vertices.sort((a, b) => a.y - b.y);
          return { side, joints, vertices: vertices.slice(0, 28) };
        });
        const initial = performance.now(), frames = [];
        let label = 'idle', ticking = true, aimSince = null, lastMount;
        const floor = (x,z) => g.terrain.walkHeightAt(x,z,false);
        function update() {
          if (!ticking) return;
          const aim = g.officerAimDirection?.();
          const id = g.weaponState.equipped, mount = root.getObjectByName('weapon-' + id);
          const now = performance.now();
          if (!aim) aimSince = null;
          else if (aimSince === null || mount !== lastMount) aimSince = now;
          lastMount = mount;
          const support = mount?.getObjectByName('ZGE support grip');
          const muzzle = mount?.getObjectByName('ZGE muzzle'), barrel = mount?.getObjectByName('ZGE barrel base');
          let hands = null;
          if (aim && muzzle && barrel && mount.visible) {
            const origin = world(muzzle), direction = origin.clone().sub(world(barrel));
            const target = g.camera.position.clone().addScaledVector(aim,32).sub(origin);
            hands = { heldMs: now - aimSince, angle: direction.angleTo(target) * 180/Math.PI,
              gap: support ? world(root.getObjectByName('LeftHand')).distanceTo(world(support)) : null };
          }
          frames.push({ t: performance.now()-initial, label, action: officer.state?.action, phase: officer.state?.phase, paused:g.paused,
            id, mode:g.weaponState.thunderMode, hands, position:actor.position.toArray(), yaw:actor.rotation.y,
            speed:Math.hypot(g.player.velocity.x,g.player.velocity.z), reload:g.weaponReloadUntil>performance.now(),
            feet:feet.map(({side,joints,vertices},i) => {
              const [hip,knee,ankle] = joints.slice(0,3).map(world);
              let sole = Infinity;
              for (const {mesh,i} of vertices) {
                mesh.localToWorld(mesh.getVertexPosition(i,vector));
                sole = Math.min(sole,vector.y-floor(vector.x,vector.z));
              }
              return { side, ankle:ankle.toArray(), knee:knee.clone().sub(hip).angleTo(ankle.clone().sub(knee))*180/Math.PI,
                sole:Number.isFinite(sole)?sole:null, ...officer.footIK?.[i] };
            }), lastShot:officer.shots.at(-1)?.t ?? null });
          requestAnimationFrame(update);
        }
        requestAnimationFrame(update);
        window.rigContinuous = { move(name) { label=name; }, finish() { ticking=false; return { frames, shots:officer.shots,
          vertices:feet.map(foot=>foot.vertices.length), transitions:officer.animations }; } };
      });
      const label = name => page.evaluate(name => rigContinuous.move(name), name);
      const hold = async (name, keys, ms) => {
        await label(name); row.keys.push({ name, keys, ms });
        for (const key of keys) await page.keyboard.down(key);
        try { await page.waitForTimeout(ms); }
        finally { for (const key of keys.toReversed()) await page.keyboard.up(key); }
      };
      await hold('idle', [], 350);
      await page.screenshot({ path: join(output, rank+'-idle.jpg'), quality:79 });
      await hold('walk', ['w'], 950);
      await hold('sprint', ['w','Shift'], 1050);
      await hold('stop', [], 850);
      await hold('backward', ['s'], 900);
      await hold('strafe-right', ['d'], 900);
      await hold('pivot', ['ArrowLeft'], 630);
      await hold('strafe-left', ['a'], 900);
      await page.keyboard.press('2');
      await label('armed-jump'); await page.keyboard.press('Space'); await page.waitForTimeout(1250);
      await survey.selectOption('visit/highlands'); await canvas.focus();
      await hold('slope', ['w'], 1100);
      for (const [weapon, name, wait] of [['2','rifle',1850],['3','minigun',2800],['3','rocket',1000]]) {
        await page.keyboard.press(weapon);
        if (name === 'rocket') await page.keyboard.press('x');
        await page.mouse.move(710,400); await page.mouse.down({button:'right'});
        try {
          await page.mouse.move(721,382,{steps:4}); await page.waitForTimeout(420);
          await label(name); await page.keyboard.down('w');
          try {
            await page.keyboard.down('Shift'); await page.keyboard.press('z'); await page.waitForTimeout(420);
            await page.screenshot({ path: join(output, rank+'-'+name+'-moving.jpg'), quality:79 });
            await page.waitForTimeout(200);
          }
          finally { await page.keyboard.up('Shift'); await page.keyboard.up('w'); }
          await page.waitForTimeout(wait);
          await page.screenshot({ path: join(output, rank+'-'+name+'.jpg'), quality:79 });
        } finally { await page.mouse.up({button:'right'}); }
        await label(name+'-release');
      }
      if(rank==='ensign') { await label('rolling-fire'); await page.keyboard.press('v'); await page.waitForTimeout(1050); }
      await label('extraction'); await page.evaluate(() => { ZekNovaGame.player.health=0; });
      await page.waitForFunction(() => ZekNovaGame.officerPresentation.animations.some(row=>row.action==='respawn'),null,{timeout:10000});
      await page.waitForTimeout(550);
      const trace = await page.evaluate(()=>rigContinuous.finish());
      row.frameCount=trace.frames.length; row.meshSamplesPerFoot=trace.vertices;
      row.shots=trace.shots; row.transitions=trace.transitions;
      for (const name of [...new Set(trace.frames.map(frame=>frame.label))]) {
        const locus=trace.frames.filter(frame=>frame.label===name&&!frame.paused);
        const feet=locus.flatMap(frame=>frame.feet.filter(foot=>foot.planted&&foot.weight>=.75));
        const slip=[], sameContactSlip=[], knee=[], snaps=[];
        for (let i=1;i<locus.length;i++) {
          const current=locus[i], former=locus[i-1];
          if(current.t-former.t>70||former.phase!=='grounded'||current.phase!=='grounded')continue;
          for(const [j,b] of current.feet.entries()){
            const a=former.feet[j];
            const step=Math.hypot(b.ankle[0]-a.ankle[0],b.ankle[2]-a.ankle[2]);
            if(Math.hypot(current.position[0]-former.position[0],current.position[2]-former.position[2])>.55)continue;
            if(a.planted&&a.weight>=.75&&b.planted&&b.weight>=.75) {
              slip.push(step);
              if (a.contact !== undefined && a.contact === b.contact) sameContactSlip.push(step);
              knee.push(Math.abs(b.knee-a.knee));
            }
            snaps.push(Math.hypot(step,b.ankle[1]-a.ankle[1]));
          }
        }
        const aimed = locus.filter(frame => frame.hands && !frame.reload);
        const held = aimed.filter(frame => frame.hands.heldMs >= 240);
        row.segments[name] = {
          frames:locus.length, ankleError:stats(feet.map(foot=>foot.correctedError)),
          plantedSlipPerFrame:stats(slip), sameContactSlipPerFrame:stats(sameContactSlip),
          kneeChangeDegrees:stats(knee), ankleStepPerFrame:stats(snaps),
          penetration:stats(feet.filter(foot=>foot.sole!==null).map(foot=>Math.max(0,-foot.sole))),
          aimAngle:stats(aimed.map(frame=>frame.hands.angle)), grip:stats(aimed.map(frame=>frame.hands.gap)),
          settledAimAngle:stats(held.map(frame=>frame.hands.angle)), settledGrip:stats(held.map(frame=>frame.hands.gap)),
        };
      }
      await writeFile(join(output,rank+'-frames.json.gz'),gzipSync(JSON.stringify(trace)));
      assert(row.frameCount>300 && row.meshSamplesPerFoot.every(count=>count>0));
      assert(row.shots.length>30);
      assert.deepEqual(row.errors,[]);
      row.status='MEASURED';
    } catch (error) { row.status='INCOMPLETE'; row.failure=error.stack??error.message; process.exitCode=1; }
    finally { await page.close(); await reporting(); console.log(rank,row.status,row.frameCount??0,row.failure?.split('\n')[0]??''); }
  }
} finally { await browser.close(); await server.close(); }
