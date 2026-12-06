// Ephemeral officer Foley rides the existing team heartbeat. A new stream or a
// reconnect establishes a cursor first, so old rounds never burst out on rejoin.
const ALLOWED=/^(?:step\.(?:grass|dirt|sand|rock|snow|metal|floor|water)|weapon\.(?:(?:(?:captain|lieutenant)\.)?(?:pulse|rifle|minigun)|rocket)|move\.(?:takeoff|land|dodge))$/;
const HISTORY=18;
export class RoomSounds {
  constructor(){
    this.stream=crypto.randomUUID();this.seq=0;this.recent=[];this.peers=new WeakMap();this.pending=[];
  }
  record(key){
    if(!ALLOWED.test(key))return;
    this.recent.push({key,seq:++this.seq,t:performance.now()});
    if(this.recent.length>HISTORY)this.recent.shift();
  }
  snapshot(){
    const now=performance.now();
    return {stream:this.stream,events:this.recent.filter(row=>now-row.t<1450)
      .map(({key,seq,t})=>({key,seq,age:Math.round(now-t)}))};
  }
  receive(players,room){
    const now=performance.now();
    for(const player of players){
      if(player.clientId===room.clientId)continue;
      const actor=room.remotePlayers.get(player.clientId), packet=player.sound;
      if(!actor || !packet || !Array.isArray(packet.events))continue;
      const events=packet.events.slice(-HISTORY);
      const previous=this.peers.get(actor);
      const last=events.reduce((max,row)=>Math.max(max,Number(row.seq)||0),0);
      if(!previous || previous.stream!==packet.stream || now-previous.seen>2600){
        this.peers.set(actor,{stream:packet.stream,seq:last,seen:now});continue;
      }
      previous.seen=now;
      const fresh=events.filter(row=>Number.isSafeInteger(row.seq)&&row.seq>previous.seq&&row.age<=2650&&row.age>=0&&ALLOWED.test(row.key));
      const first=fresh[0]?.age??0;
      for(const row of fresh){
        if(this.pending.length>=40)break;
        this.pending.push({actor,key:row.key,due:now+Math.max(0,first-row.age)});
      }
      previous.seq=Math.max(previous.seq,last);
    }
  }
  update(room,play){
    if(!room?.connected){this.reset();return;}
    this.online=true;
    const now=performance.now();
    for(let i=0;i<this.pending.length;){
      const event=this.pending[i];
      if(event.due>now){i++;continue;}
      this.pending.splice(i,1);
      if(event.actor.parent && now-event.due<230)play(event.key,{point:event.actor.position});
    }
  }
  reset(){
    if(this.recent.length || this.pending.length || this.online)this.peers=new WeakMap();
    this.recent.length=0;this.pending.length=0;this.online=false;
  }
}
