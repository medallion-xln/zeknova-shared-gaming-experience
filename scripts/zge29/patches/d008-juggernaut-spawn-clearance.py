import sys
old = """function worldJuggernautSpawnPoint(game,definition){
    const area=zkAreasOfOperation.find(function(item){return item.id===definition.biome});
    if(!area)return null;
    const angle=(definition.index*Math.PI+(definition.biome.length*1.91))%(Math.PI*2),distance=Math.max(8,Number(area.radius??18)*.62);
    const x=Number(area.center.x)+Math.cos(angle)*distance,z=Number(area.center.z)+Math.sin(angle)*distance;
    try{
      const safe=game.terrain.findSafeSpawn(x,z);
      if(safe&&!game.terrain.isWaterAt(safe.x,safe.z,.6)&&!game.terrain.isObstacleAt(safe.x,safe.z,1.5))return safe;
      return new w(x,game.terrain.heightAt(x,z),z);
    }catch{return null}
  }
  """
new = """// ZGE-29 D008: both Highlands slots resolved 0.4-15 m from the colony extraction point (0,6),
  // inside the Juggernaut's 15 m engage range, so officers were rammed on arrival and killed again
  // after extraction. Slots now keep ZK_JUGGERNAUT_SPAWN_CLEARANCE from every officer arrival point.
  const ZK_JUGGERNAUT_SPAWN_CLEARANCE=26;
  function zkOfficerArrivalPoints(game){
    const terrain=game.terrain,points=[{x:0,z:6}];
    try{const team=terrain.findSafeSpawn(0,24);points.push({x:team.x,z:team.z});for(const item of zkAreasOfOperation){const arrival=terrain.findSafeSpawn(Number(item.center.x),18);points.push({x:arrival.x,z:arrival.z})}}catch{}
    return points;
  }
  function worldJuggernautSpawnPoint(game,definition){
    const area=zkAreasOfOperation.find(function(item){return item.id===definition.biome});
    if(!area)return null;
    const angle=(definition.index*Math.PI+(definition.biome.length*1.91))%(Math.PI*2),base=Math.max(8,Number(area.radius??18)*.62);
    const arrivals=zkOfficerArrivalPoints(game),clear=function(p){return arrivals.every(function(a){return Math.hypot(a.x-p.x,a.z-p.z)>=ZK_JUGGERNAUT_SPAWN_CLEARANCE})};
    try{
      // The original slot position is kept whenever it is already clear; otherwise step outward along
      // the slot bearing, then the opposite bearing, staying inside the slot's biome band.
      for(const turn of [0,Math.PI])for(let distance=base;distance<=base+64;distance+=4){
        if(turn&&distance===base)continue;
        const bearing=angle+turn,x=Kt.clamp(Number(area.center.x)+Math.cos(bearing)*distance,-80,80),z=Kt.clamp(Number(area.center.z)+Math.sin(bearing)*distance,-80,80);
        if((turn||distance>base)&&zkAOAt(x,z)?.id!==definition.biome)continue;
        const safe=game.terrain.findSafeSpawn(x,z);
        const point=safe&&!game.terrain.isWaterAt(safe.x,safe.z,.6)&&!game.terrain.isObstacleAt(safe.x,safe.z,1.5)?safe:new w(x,game.terrain.heightAt(x,z),z);
        if(clear(point)&&(distance===base&&!turn||zkAOAt(point.x,point.z)?.id===definition.biome))return point;
      }
      return null;
    }catch{return null}
  }
  """
for p in sys.argv[1:]:
    s = open(p, encoding='utf-8').read()
    assert s.count(old) == 1, p
    open(p, 'w', encoding='utf-8').write(s.replace(old, new, 1))
    print('patched', p)
