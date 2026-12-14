// A 24-second stereo cue in D major, with engine wash, touchdown, door servos
// and a chime motif that resolves as the settlers see the colony.
export function score(){
  const rate=48000, n=24*rate, left=new Float32Array(n),right=left.slice();
  let seed=1729;
  const noise=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/2147483648-1);
  const tau=2*Math.PI;
  function sound(start,len,pan,fn){
    const k=Math.round(start*rate),limit=Math.min(n-k,Math.round(len*rate));
    for(let i=0;i<limit;i++){
      const v=fn(i/rate)*Math.min(1,i/160,(limit-i)/320);
      left[k+i]+=v*(1-pan);right[k+i]+=v*(1+pan);
    }
  }
  const freq=m=>440*2**((m-69)/12);
  const sin=Math.sin;
  const chords=[[38,45,57,61,66],[35,42,54,62,69],[31,38,55,59,66],[33,40,52,57,62],[31,38,50,59,66],[38,45,54,61,69]];
  chords.forEach((chord,i)=>chord.forEach((m,j)=>{
    for(const side of [-1,1]){
      const f=freq(m)*tau*(1+side*.00165);
      sound(i*4+j*.054,5.25,side*.46,t=>{
        const theta=t*f+.036*sin(t*28);
        const env=Math.min(1,t/1.3,(5.25-t)/1.68);
        return (.032-j*.002)*env*(sin(theta)+.35*sin(2*theta)+.16*sin(3*theta)+.095*sin(theta*5));
      });
    }
  }));
  for(const [time,m] of [[.58,69],[1.68,74],[3,76],[5,78],[7.26,73],[8,74],[10.5,71],[12.15,69],[13.2,74],[14.28,76],[16,78],[16.85,81],[18,83],[19,81],[20,78],[20.55,81],[21.1,86]]){
    const f=freq(m)*tau;
    sound(time,3.7,.23*noise(),t=>.075*Math.min(1,t*28)*Math.exp(-t*1.13)*
      (sin(f*t)+.3*sin(f*t*2.001)+.12*sin(f*t*3.01)+.11*sin(f*t*.5)));
  }
  function roar(start,len,gain,cutoff,fall){
    for(const s of [-1,1]){
      let a=0,b=0;
      sound(start,len,s*.6,t=>{
        a+=cutoff*(noise()-a);b+=cutoff*(a-b);
        return gain*b*Math.min(1,t*8,(len-t)*2)*Math.exp(-fall*t);
      });
    }
  }
  roar(0,5.75,.52,.018,.2);
  roar(4.72,6.18,.88,.028,.09);
  sound(4.85,5.94,0,t=>.05*sin(tau*(83*t-3.8*t*t))*Math.min(1,t*3,(5.94-t)*.8));
  for(const t of [9.67,9.78,13.6]){
    roar(t,.68,.87,.16,7);
    sound(t,1.3,0,u=>.24*Math.exp(-4*u)*sin(tau*(45*u+2*(1-Math.exp(-15*u)))));
  }
  roar(11.14,1.85,.085,.52,1.01);
  sound(11.2,2.45,-.22,t=>.021*sin(t*520+t*t*215)*Math.min(1,t*4,(2.45-t)*2));
  for(let j=0;j<15;j++)roar(13.46+j*.4425,.13,.29,.22,28);
  const pcm=Buffer.alloc(n*4);
  for(let i=0;i<n;i++){
    const fade=Math.min(1,i/rate*2,(n-i)/rate);
    for(const [ch,track] of [left,right].entries()){
      const v=track[i]+.19*(track[i-11955]||0)+.11*(track[i-23277]||0);
      pcm.writeInt16LE(Math.round(32766*fade*Math.tanh(v*1.8)),i*4+ch*2);
    }
  }
  return pcm;
}
