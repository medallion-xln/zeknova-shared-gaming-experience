// Coordinates use the campaign's X/Z plane. The northern row sits beyond building plots.
export const REGIONS = [
  { id: "forest", x: -72, tree: "CrownFern", ground: ["#293b32","#5d6242","#283d37"], fog: "#889e8a", sky: "#527f91", plant: "ChoirFlower", house: "BarkHouse", ruin: "RootReliquary" },
  { id: "desert", x: -36, tree: "GlassAcacia", ground: ["#a36b45","#dbc096","#644837"], fog: "#c4a68e", sky: "#678ca7", plant: "GlassRosette", house: "KilnHouse", ruin: "SunGate" },
  { id: "highlands", x: 0, tree: "AntennaPine", ground: ["#515961","#76766d","#393e48"], fog: "#8994aa", sky: "#586f8d", plant: "RelayBloom", house: "RelayHouse", ruin: "Armillary" },
  { id: "arctic", x: 36, tree: "RimeCoral", ground: ["#abbfc5","#e1e5db","#566e84"], fog: "#b2c2c9", sky: "#67869c", plant: "IceFans", house: "IceHouse", ruin: "ClimateVault" },
  { id: "wetlands", x: 72, tree: "StiltPalm", ground: ["#484b39","#74806a","#314a49"], fog: "#8bafa0", sky: "#618e93", plant: "TidalLily", house: "WeirHouse", ruin: "TideEngine" },
];

export const LANDMARKS = [
  ["Mother of Spores", "MotherTree", -79,-88, 1.75],
  ["The Mended Table", "Orphanage", -67,-59, 1],
  ["Rampart of the First Watch", "Stronghold", -71,61, 1.15],
  ["Strait of the Sun Gates", "SunGate", -37,-88, 1.7],
  ["The Stranded Leviathan", "Fossil", -43,86, 1.25],
  ["Horizon Observatory", "Armillary", 0,-87, 1.5],
  ["Severed Equator", "OrbitalWreck", 7,103, 1.65],
  ["Archive Beneath the Ice", "ClimateVault", 36,-87, 1.4],
  ["The Thaw Chimneys", "VentField", 39,86, 1.3],
  ["The Nine Tides", "TideEngine", 72,-87, 1.4],
  ["Pilgrim Root Crossing", "RootReliquary", 72,86, 1.35],
];

// The left and right edges stay open for lateral player movement.
// Each arrangement describes the approach, back wall and debris outside the fighting floor.
export const COURTS = {
  grid: ["SunGate","GlassRosette","SolarDial"],
  water: ["TideEngine","TidalLily","TideGauge"],
  "tower-one": ["RelayMast","RelayBloom","SolarDial"],
  habitat: ["RootReliquary","ChoirFlower","MotherTree"],
  governance: ["Fossil","GlassRosette","KilnHouse"],
  population: ["StiltPalm","TidalLily","WeirHouse"],
  research: ["ClimateVault","IceFans","TideGauge"],
  culture: ["ChoirCrown","ChoirFlower","RootReliquary"],
  "supply-route": ["TideGauge","StiltPalm","Fossil"],
  stronghold: ["Stronghold","Bunting","Orphanage"],
  "advanced-research": ["SimAperture","SimFragment","Armillary"],
  "tower-ring": ["VentField","IceFans","RimeCoral"],
};

export function regionMix(x, z) {
  const edge = x + 2 * Math.sin(z * .085) + 1.5 * Math.sin(z * .033 + .5);
  const u = Math.max(0, Math.min(4, (edge + 72) / 36));
  const left = Math.floor(u), blend = Math.max(0, Math.min(1, (u - left - .30) / .40));
  return [left, Math.min(4, left+1), blend*blend*(3-2*blend)];
}

export function roadDistance(x, z, terrain) {
  const primary = Math.abs(z - (terrain.riverCenterAt(x) + 17 + 2.3 * Math.sin(x*.088)));
  const center = REGIONS[Math.max(0, Math.min(4, Math.floor((x+90)/36)))].x;
  const branch = Math.abs(x - (center + 2.2*Math.sin(z*.073) + 1.1*Math.sin(z*.16)));
  return Math.min(primary*.67, branch);
}
