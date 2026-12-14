import { BIOMES, missionItems } from './CampaignPlan.js';

const count = n => Number.isSafeInteger(n) && n > 0 ? n : 0;

// Collection and one-time regional rewards belong to the officer's run.
// A retried or older snapshot must never add the same pickups twice.
export function mergeRegions(...sources) {
  const collected = {}, completed = new Set();
  for (const source of sources) {
    for (const id of BIOMES) {
      const n = count(source?.aoResourceCollected?.[id]);
      if (n) collected[id] = Math.max(collected[id] ?? 0, n);
    }
    const areas = source?.completedAOs;
    if (Array.isArray(areas) || areas instanceof Set) {
      for (const id of areas) if (BIOMES.includes(id)) completed.add(id);
    }
  }
  return { aoResourceCollected: collected, completedAOs: [...completed] };
}

export function restoreRegions(stats = {}, legacy) {
  if (stats.aoResourceCollected != null) return mergeRegions(stats);
  const recovered = mergeRegions({aoResourceCollected:legacy?.collected,
    completedAOs:Array.isArray(legacy?.completed) ? legacy.completed : []});
  // A shared Guardian reward alone cannot prove personal collection.
  // Recover only the minimums backed by the officer's saved pickup total.
  const claims = Array.isArray(stats.claimedBossRewards) ? stats.claimedBossRewards : [];
  const minimums = {};
  for (const claim of claims) {
    if (typeof claim !== 'string') continue;
    for (const item of missionItems(claim.split(':')[0])) {
      if (item.kind !== 'recover') continue;
      minimums[item.biome] = Math.max(minimums[item.biome] ?? 0, item.target);
    }
  }
  const inferred = mergeRegions(recovered, {aoResourceCollected:minimums});
  const total = Object.values(inferred.aoResourceCollected).reduce((a,b) => a+b, 0);
  return total <= count(stats.resourcesCollected) ? inferred : recovered;
}

// Seed the old loader before it reads its team-only key. Hydrate again from
// the selected snapshot on ready so local storage is never authoritative.
export function installCampaignRegions(session, team, officerId, campaignId) {
  const key = 'zeknova.ao.v1.' + team;
  let legacy, regions;
  try {
    const owner = JSON.parse(localStorage.getItem('zeknova.save.v1.' + team) ?? 'null');
    const run = localStorage.getItem('zeknova.lastRun.' + team + '.' + officerId) ?? 'initial';
    if (run === campaignId && String(owner?.user?.id) === officerId && owner?.user?.teamCode === team) {
      legacy = JSON.parse(localStorage.getItem(key) ?? 'null');
    }
  } catch { /* Ignore a damaged browser cache. */ }
  session.loadRegions = save => {
    regions = restoreRegions(save?.missionStats ?? {}, save ? legacy : null);
    try {
      localStorage.setItem(key, JSON.stringify({collected:regions.aoResourceCollected, completed:regions.completedAOs}));
    } catch { /* The live fields are also initialized below. */ }
  };
  let ready = false;
  session.restoreRegions = game => {
    if (!regions) return;
    game.aoResourceCollected = {...regions.aoResourceCollected};
    game.completedAOs = new Set(regions.completedAOs);
    ready = true;
  };
  session.captureRegions = (snapshot, game) => {
    if (!regions) return;
    regions = mergeRegions(regions, ready ? game : null);
    snapshot.missionStats = {...snapshot.missionStats, ...regions};
  };
}
