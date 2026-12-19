// Ask the same building manager that colours the preview. Its utility message
// belongs to the current pointer, so never probe an unrelated location here.
export function placementGuide(game) {
  const manager = game?.buildings;
  const type = manager?.selectedType;
  const point = manager?.preview?.position;
  const terrain = game?.terrain;
  if (!type || !point || !manager.preview.visible || !terrain || !manager.isValidSite) {
    return {ready:false, text:'Point at the terrain to check a building site.'};
  }
  const {x,z} = point;
  if (game.diplomacyOutcome === 'share' && !type.startsWith('zek_') && terrain.protectedTerritoryAt?.(x,z)) {
    return {ready:false, text:'Protected watershed. Move outside the boundary or select a ZekNovan aid project.'};
  }
  if (manager.isValidSite(type,x,z,terrain)) {
    const cost = manager.effectiveCost?.(type) ?? {};
    const needs = Object.entries(cost).filter(([key,n]) => n > (game.simulation?.resources?.[key] ?? 0));
    if (needs.length) return {ready:false, text:'Gather more ' + needs.map(([key]) => key).join(' and ') + ' before building.'};
    return {ready:true, text:'Site ready. Click the green preview to build.'};
  }
  if (manager.lastConnectionRequirement) return {ready:false, text:'Move closer. This site needs ' + manager.lastConnectionRequirement + '.'};
  if (type === 'water') return {ready:false, text:'Choose clear ground within 50 m of the river.'};
  if (type === 'boat' || type === 'bridge') return {ready:false, text:'Move into the river channel or along its shore.'};
  if (terrain.isObstacleAt?.(x,z,3)) return {ready:false, text:'Rock in the way. Move the preview to clear ground.'};
  if (terrain.isWaterAt?.(x,z)) return {ready:false, text:'Too close to water. Move farther up the bank.'};
  return {ready:false, text:'Choose flatter, open ground away from the bank and map edge.'};
}
