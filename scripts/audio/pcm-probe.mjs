// Tap admitted voices after spatialization. The measurement branch contributes zero to the speaker mix.
export async function attachProbe() {
  const g=ZekNovaGame,e=g.sound.engine,c=e.context;
  const url=URL.createObjectURL(new Blob([`class Meter extends AudioWorkletProcessor {
    process(inputs){const line=inputs[0];if(!line?.length)return true;
      this.n=(this.n||0)+1;let peak=0,left=0,right=0;
      for(let i=0;i<line[0].length;i++){const a=line[0][i],b=(line[1]||line[0])[i];peak=Math.max(peak,Math.abs(a),Math.abs(b));left+=a*a;right+=b*b;}
      this.p=Math.max(this.p||0,peak);this.l=(this.l||0)+left;this.r=(this.r||0)+right;
      if(this.n%8===0){this.port.postMessage([this.p,this.l,this.r,currentTime]);this.p=this.l=this.r=0;}return true;
    }}registerProcessor('qa-pcm',Meter)`],{type:'text/javascript'}));
  await c.audioWorklet.addModule(url);URL.revokeObjectURL(url);
  const silent=c.createGain();silent.gain.value=0;silent.connect(c.destination);
  const seen=new WeakSet();window.measured=[];const original=e.play.bind(e);
  e.play=async(key,options)=>{
    const request=performance.now(),voice=await original(key,options);
    if(!voice||seen.has(voice))return voice;
    seen.add(voice);
    const row={key,at:request,admissionMs:performance.now()-request,peak:0,left:0,right:0};
    const meter=new AudioWorkletNode(c,'qa-pcm');meter.connect(silent);
    const tail=voice.pan||voice.level;tail.connect(meter);
    meter.port.onmessage=({data:[peak,l,r]})=>{row.peak=Math.max(row.peak,peak);row.left+=l;row.right+=r;};
    const ended=voice.source.onended;
    voice.source.onended=()=>{row.ended=performance.now();meter.port.close();meter.disconnect();ended?.();};
    window.measured.push(row);return voice;
  };
}

/**
 * Bring the audio context up before attaching the meter.
 *
 * ZGE-31: the engine creates its context synchronously inside the first
 * gesture, but `running` is a state the browser reaches on its own clock, and a
 * gesture that lands a frame before the canvas takes focus is simply lost.
 * Probes that pressed a key and attached the worklet in the same breath read
 * `engine.context` as undefined and failed with no audio fault behind it.
 * Pressing again costs nothing and ends the whole class of flake.
 */
export async function arm(page, key = 'j', attempts = 10) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    await page.locator('#viewport canvas').focus();
    await page.keyboard.press(key);
    try {
      await page.waitForFunction(() => ZekNovaGame.sound.engine.context?.state === 'running', null, { timeout: 3000 });
      return true;
    } catch { /* the gesture was lost; press again */ }
  }
  throw new Error('The audio context never reached running after ' + attempts + ' gestures');
}
