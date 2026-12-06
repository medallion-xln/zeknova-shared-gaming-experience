/** Source-owned opening policy. Reads facts; never grants supplies or health. */
export const OPENING_STEPS = Object.freeze(['move', 'harvest', 'mine', 'command', 'build', 'connect', 'ready']);

export function openingFacts(game = {}) {
  const records = game.buildings?.records ?? [];
  const active = records.filter(record => Number(record.health ?? 1000) > 0);
  const resources = game.simulation?.resources ?? {};
  return {
    distance: Number(game._ffDistance ?? 0),
    harvested: Number(game.missionStats?.resourcesCollected ?? 0) + Number(game.missionStats?.treesChopped ?? game.harvestedTreeIds?.size ?? 0),
    mined: Number(game.minedRockIds?.size ?? game.missionStats?.rocksMined ?? 0),
    iron: Number(resources.iron ?? 0), credits: Number(resources.credits ?? 0),
    command: game.mode === 'command' || Boolean(game._ffCommandMode),
    power: active.some(record => record.type === 'power'),
    water: active.some(record => record.type === 'water'),
    connectedWater: active.some(water => water.type === 'water' && active.some(power => power.type === 'power' && Math.hypot(water.x - power.x, water.z - power.z) <= 30)),
  };
}

export function openingStepComplete(step, facts) {
  switch (step) {
    case 'move': return facts.distance >= 10;
    case 'harvest': return facts.harvested >= 2;
    case 'mine': return facts.iron >= 8 || facts.power;
    case 'command': return facts.command || facts.power;
    case 'build': return facts.power;
    case 'connect': return facts.connectedWater;
    case 'ready': return false; // The player explicitly chooses when to meet threats.
    default: return false;
  }
}

export function openingStorageKey(user = {}) {
  return `zeknova.opening.v2.${encodeURIComponent(user.id || 'local')}.${encodeURIComponent(user.teamCode || 'solo')}` + (globalThis.ZekNovaWorldGeneration ? "." + globalThis.ZekNovaWorldGeneration : "");
}
