// Public presentation for the shared settlement clock. Stocks and goals come
// exclusively from the server. The five keys match the campaign biome IDs.
export const civilizations = {
  forest:{
    label:'Forest',name:'Mossreach',culture:'Canopy stewards',color:'#83e1bc',sky:'#80b8a4',shade:'#0e2e31',
    sites:['Mossreach','River path','Fern terraces','Upper grove','Ridge trail','North lookout'],
    link:['deliveries','caravan delivery','caravan deliveries'],
    story:'Forest stewards protect the canopy and send charcoal to Reedhaven’s water filters.',
    stats:{food:'Food',water:'Water',timber:'Timber',canopy:'Canopy',wildlife:'Wildlife'},
    services:{
      irrigation:['Irrigation','Water Works irrigate local crops.'],
      nursery:['Nursery','A research center helps the canopy recover.'],
      trade:['Trade link','Communications double caravan water deliveries.'],
      housing:['Housing','A habitat adds four beds.'],
    },
  },
  desert:{
    label:'Desert',name:'Sunvault',culture:'The kiln guild',color:'#ffd087',sky:'#faab60',shade:'#4b291e',
    sites:['Ember well','Mirror fields','Ochre quarry','The long kiln','Glass arcade','Caravan gate'],
    link:['shipments','glass shipment','glass shipments'],
    story:'The guild uses sunlight to fire mineral glass for Stormwatch. Dust storms shut the kilns, and drinking water comes first.',
    stats:{sun:'Solar heat',water:'Water',ore:'Ore',glass:'Glass',shipments:'Shipments'},
    services:{
      wells:['Wells','Water Works refill the cisterns.'],
      mirrors:['Mirrors','A Solar Grid charges the kilns faster.'],
      assay:['Ore sorting','Research increases ore and glass yields.'],
    },
  },
  highlands:{
    label:'Highlands',name:'Stormwatch',culture:'Ridge surveyors',color:'#cbbaff',sky:'#9088dc',shade:'#272349',
    sites:['Crest camp','Lightning mast','Beacon pass','Echo ridge','Sky bridge','Forecast hall'],
    link:['forecasts','storm forecast','storm forecasts'],
    story:'Lightning charges the relay network but damages its towers. Crews fit Sunvault glass to keep storm warnings flowing to Stillwater.',
    stats:{charge:'Charge',integrity:'Integrity',panes:'Panes',coverage:'Coverage',forecasts:'Forecasts'},
    services:{
      repeaters:['Repeaters','Communications increase survey coverage.'],
      batteries:['Batteries','A Solar Grid recharges the relays.'],
      bracing:['Bracing','A defense tower halves storm damage.'],
    },
  },
  arctic:{
    label:'Arctic',name:'Stillwater',culture:'Keepers of the ice',color:'#9eeaff',sky:'#5cadcd',shade:'#0d3048',
    sites:['Ice harbor','Drill camp','Thermal refuge','Core library','Aurora dome','Deep vault'],
    link:['surveys','meltwater chart','meltwater charts'],
    story:'Archivists read climate records from ice cores and chart meltwater for Reedhaven. During whiteouts they stop drilling to heat the vaults.',
    stats:{heat:'Heat',cores:'Ice cores',records:'Records',warning:'Warning',surveys:'Charts'},
    services:{
      heaters:['Heaters','A Solar Grid prevents heat loss in fair weather.'],
      library:['Library','Research recovers more records from each core.'],
      shelter:['Shelter','A habitat helps crews stay warm and welcome more archivists.'],
    },
  },
  wetlands:{
    label:'Wetlands',name:'Reedhaven',culture:'Tidal boatwrights',color:'#9ce6cf',sky:'#4bb3ad',shade:'#10353d',
    sites:['Stilt landing','Marsh gates','Reed beds','Silver shoals','Ferry crossing','Delta gardens'],
    link:['exports','water delivery','water deliveries'],
    story:'Boat crews follow Stillwater’s charts to divert floods. They protect the fish nurseries before shipping clean water to Sunvault.',
    stats:{flood:'Flood risk',purity:'Purity',fish:'Fish',charts:'Gate cycles',exports:'Deliveries'},
    services:{
      filters:['Filters','Water Works double filtration.'],
      reeds:['Reed beds','Research helps fish stocks recover.'],
      ferries:['Ferries','A transit station doubles the sailing schedule.'],
    },
  },
};

export const climateStrength={
  Rain:.9,Mist:.58,Clear:.24,Dry:.08,'Twin suns':.32,'Dust storm':.98,'Cool dusk':.12,
  Thunderstorm:.98,'Low cloud':.48,Crosswind:.32,Snow:.64,Aurora:.18,Whiteout:1,
  'High tide':.37,Downpour:.99,'Ebb tide':.16,
};
