import { installCampaignRegions } from './CampaignRegions.js';

// Pin the page to the team run it actually loaded. Never learn a newer
// generation from a retry, another tab, or a queued snapshot.
export async function openCampaign(session, user) {
  const team = user.teamCode;
  const officerId = String(user.id);
  let checkpoint;
  try {
    const response = await fetch('./api/save.php?team=' + encodeURIComponent(team), {
      credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw Error();
    checkpoint = await response.json();
    if (checkpoint.ok === true && !response.headers.has('X-ZekNova-Environment') && !checkpoint.campaignId) return;
    if (!checkpoint.campaignId || checkpoint.officerId !== officerId || !('save' in checkpoint)) throw Error();
    // A freshly reset officer has no position or resource snapshot yet.
    if (checkpoint.save && !checkpoint.save.player) {
      if (checkpoint.save.resources || checkpoint.save.missionStats?.bossDefeats) throw Error();
      checkpoint.save = null;
    }
    if (checkpoint.save && !checkpoint.save.resources) throw Error();
  } catch {
    throw Error('campaign-unavailable');
  }
  const { campaignId, save } = checkpoint;
  session.checkpoint = checkpoint;
  installCampaignRegions(session, team, officerId, campaignId);
  // A teammate may have reset or rebuilt the world since our last session.
  if (checkpoint.rank) user.officerClass = checkpoint.rank;
  const key = team + '.' + officerId;
  const lastRun = 'zeknova.lastRun.' + key;
  try {
    const prior = localStorage.getItem(lastRun) ?? 'initial';
    if (prior !== campaignId) {
      for (const name of ['zeknova.ao.v1.' + team, 'zeknova.diplomacy.v2.' + team,
        'zeknova.reconciliation.v1.' + key, 'zeknova.opening.v2.' + encodeURIComponent(officerId) + '.' + encodeURIComponent(team)]) {
        localStorage.removeItem(name);
      }
    }
    if ((sessionStorage.getItem(lastRun) ?? 'initial') !== campaignId) {
      sessionStorage.removeItem('zeknova.bossRun.v1.' + team);
      sessionStorage.removeItem('zeknova.qa.bossDefeats.v1.' + team);
    }
    sessionStorage.setItem(lastRun, campaignId);
    localStorage.setItem(lastRun, campaignId);
  } catch { /* Storage may be restricted. The server still owns this run. */ }
  session.hasSavedGame = Boolean(save);
  const original = globalThis.fetch;
  let firstLoad = true;
  let conflict;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    if (url.origin !== location.origin || !/\/api\/(save|reset|multiplayer|progression)\.php$/.test(url.pathname)) {
      return original(input, init);
    }
    const method = (init.method ?? input.method ?? 'GET').toUpperCase();
    if (method === 'GET' && firstLoad && url.pathname.endsWith('/save.php')) {
      firstLoad = false;
      // The old loader falls back to a team-only browser key on a null GET.
      if (!save) localStorage.removeItem('zeknova.save.v1.' + team);
      return Response.json(checkpoint);
    }
    if (method !== 'POST' || typeof init.body !== 'string') return original(input, init);
    if (conflict) return Response.json({error:conflict},{status:409});
    const payload = JSON.parse(init.body);
    const response = await original(input, { ...init, body: JSON.stringify({ ...payload, campaignId, officerId, campaignTeam:team }) });
    if (response.ok && url.pathname.endsWith('/reset.php')) session.onReset?.();
    if (response.status === 409) {
      const { error } = await response.clone().json();
      if (error === 'campaign-changed' || error === 'save-changed') {
        conflict = error;
        session.onConflict?.(error);
      }
    }
    return response;
  };
}
