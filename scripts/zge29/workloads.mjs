// ZGE-29 shared gameplay workloads for leak and stall diagnostics (published-world route).
// Each workload drives the real game through UI/keyboard input, with only the minimum staging
// needed to repeat an action (ammo, resources, enemy placement on the aim ray).
export function workloads(page, { sleep = ms => new Promise(r => setTimeout(r, ms)), record = {} } = {}) {
  const worlds = ['forest', 'desert', 'highlands', 'arctic', 'wetlands', 'settlement'];
  let cycle = 0;
  const ensureExplore = () => page.evaluate(() => { const g = ZekNovaGame; g.buildings.select(null); if (g.mode === 'command') g.toggleMode(); if (g.paused) g.togglePause?.(); });
  const W = {
    async idle() { await sleep(3000); },
    async travel() { await ensureExplore(); await page.getByRole('combobox', { name: 'World survey' }).selectOption('visit/' + worlds[cycle % worlds.length]); await sleep(2200); },
    async sprint() {
      await ensureExplore(); await page.locator('#viewport canvas').focus();
      for (const keys of [['Shift', 'w'], ['Shift', 'd'], ['s'], ['Shift', 'a']]) { for (const k of keys) await page.keyboard.down(k); await sleep(900); for (const k of [...keys].reverse()) await page.keyboard.up(k); }
      await page.keyboard.press('Space'); await sleep(600);
    },
    async combat() {
      await ensureExplore();
      const r = await page.evaluate(async () => {
        const g = ZekNovaGame, e = g.enemies.find(x => x.visible && x.userData.health > 0 && !x.userData.isMissionBoss && x.userData.enemyType !== 'burrower'); if (!e) return { shots: 0, hits: 0 };
        let hits = 0; const dmg = g.damageWeaponTarget; g.damageWeaponTarget = function (...a) { const res = dmg.apply(this, a); if (res) hits++; return res; };
        try {
          for (let i = 0; i < 3; i++) {
            const dir = g.officerAimDirection?.() ?? g.camera.getWorldDirection(g.camera.position.clone());
            const p = g.camera.position.clone().addScaledVector(dir, 10); e.visible = true; e.userData.health = Math.max(80, e.userData.health); e.position.set(p.x, Math.max(p.y - 1, g.terrain.heightAt(p.x, p.z)), p.z);
            g.lastShotAt = 0; g.pistolRechargeUntil = 0; g.weaponState.equipped = 'voidsting'; g.weaponState.ammo.voidsting.mag = 9;
            window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ', key: 'z', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyZ', key: 'z', bubbles: true }));
            await new Promise(r => setTimeout(r, 450));
          }
        } finally { g.damageWeaponTarget = dmg; }
        return { shots: 3, hits };
      });
      record.shots = (record.shots ?? 0) + r.shots; record.hits = (record.hits ?? 0) + r.hits;
    },
    async select() {
      await page.evaluate(() => { const g = ZekNovaGame; if (g.mode !== 'command') g.toggleMode(); });
      for (const type of ['power', 'water', 'communications', 'habitat', 'defense', 'research']) { await page.locator(`[data-build="${type}"]`).first().click({ timeout: 3000, force: true }).catch(() => {}); await sleep(120); await page.mouse.move(500 + Math.random() * 200, 350 + Math.random() * 100); await sleep(80); }
      await page.evaluate(() => { const g = ZekNovaGame; g.buildings.select(null); g.toggleMode(); });
    },
    async death() {
      await ensureExplore(); await page.evaluate(() => { ZekNovaGame.player.health = 0; });
      try { await page.waitForFunction(() => ZekNovaGame.player.health >= 100, null, { timeout: 15000 }); }
      catch { (record.respawnFailures ??= []).push(await page.evaluate(() => { const g = ZekNovaGame; return { health: g.player.health, paused: !!g.paused, mode: g.mode, deathStateUntil: g.deathStateUntil ?? null }; })); await page.evaluate(() => { ZekNovaGame.player.health = 100; }); }
      await sleep(400);
    },
  };
  W.mixed = async () => { await W.travel(); await W.sprint(); await W.combat(); await W.select(); if (cycle % 3 === 0) await W.death(); };
  W.noTravel = async () => { await W.sprint(); await W.combat(); await W.select(); if (cycle % 3 === 0) await W.death(); };
  return { run: async name => { cycle++; await W[name](); }, names: Object.keys(W) };
}
