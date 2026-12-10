// Canonical footprint is defined in ForestEncounter::points. The cross-language parity
// test checks every phase and tick. The client interpolates only presentation time.
export function visitNotes(score,o,age,visit){
  const p=score.patterns[o.pattern],t=age/score.flight,a=o.angle,c=Math.cos(a),s=Math.sin(a);
  if(p.family==='lanes'){
    for(let i=0;i<p.count;i++){
      const side=i-10;if(Math.abs(side)<2)continue;
      const v=-11+t*p.reach;visit(side*c-v*s,side*s+v*c,0);
    }
  }else{
    for(let voice=0;voice<(p.family==='echo'?2:1);voice++){
      const delay=voice*.32;if(t<delay)continue;
      for(let i=2;i<p.count-1;i++){
        const u=i*2*Math.PI/p.count,r=.8+(t-delay)*(p.reach+p.wobble*Math.cos(p.lobes*u));
        visit(o.bossX+r*Math.cos(a+u),o.bossZ+r*Math.sin(a+u),voice);
      }
    }
  }
}
