import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

const root='docs/engine/evidence/zge26';
const summaries=[];
for(const name of process.argv.slice(2)){
  const row=JSON.parse(await readFile(`${root}/${name}.json`,'utf8'));
  if(row.failure){summaries.push({name,failure:row.failure});continue;}
  const profile=JSON.parse(gunzipSync(await readFile(`${root}/${name}.cpuprofile.gz`)));
  const methods=new Map(profile.nodes.map(node=>[node.id,node]));
  const parents=new Map();
  for(const parent of profile.nodes)for(const child of parent.children??[])parents.set(child,parent.id);
  let sampleTime=0;
  const samples=profile.samples.map((id,index)=>({id,at:(sampleTime+=profile.timeDeltas[index])/1000,ms:profile.timeDeltas[index]/1000}));
  const names=id=>{
    const stack=[];
    while(methods.has(id)&&stack.length<24){
      const {callFrame}=methods.get(id);
      stack.push({fn:callFrame.functionName||'(anonymous)',source:callFrame.url?new URL(callFrame.url,'http://local.invalid').pathname:'',line:callFrame.lineNumber+1});
      id=parents.get(id);
    }
    return stack;
  };
  const relevant=(from,to)=>{
    const groups=new Map();
    for(const sample of samples){
      if(sample.at<from||sample.at>to)continue;
      const stack=names(sample.id).slice(0,8);
      const key=JSON.stringify(stack);
      groups.set(key,(groups.get(key)??0)+Math.min(sample.ms,3));
    }
    return [...groups].sort((a,b)=>b[1]-a[1]).slice(0,10).map(([stack,weightedMs])=>({weightedMs,stack:JSON.parse(stack)}));
  };
  const notable=row.longTasks.toSorted((a,b)=>b.ms-a.ms).slice(0,12).map(t=>({...t,cpu:relevant(t.at-10,t.at+t.ms+10),
    overlappingHooks:Object.fromEntries(Object.entries(row.calls).map(([label,value])=>[label,value.spikes.filter(([at,ms])=>at<t.at+t.ms&&at+ms>t.at)]).filter(([,values])=>values.length)),
    nearbyResources:row.resources.filter(r=>r.at< t.at+t.ms+250&&r.at+r.ms>t.at-250).map(r=>r.path),
    browserFrames:row.browserFrames.filter(f=>f.at<t.at+t.ms&&f.at+f.ms>t.at),
  }));
  let frameAt=row.snapshots[0]?.at??0;
  const gaps=[];
  for(const ms of row.frames){
    if(ms>=25)gaps.push({at:frameAt,ms});
    frameAt+=ms;
  }
  const largestGaps=gaps.toSorted((a,b)=>b.ms-a.ms).slice(0,6).map(t=>({
    ...t,cpu:relevant(t.at-10,t.at+t.ms+10),longTasks:row.longTasks.filter(task=>task.at<t.at+t.ms&&task.at+task.ms>t.at),
  }));
  summaries.push({name,display:row.display,frameCpu:row.frameCpu,renderCpu:row.renderCpu,notable,largestGaps});
}
await writeFile(`${root}/profile-analysis.json`,JSON.stringify(summaries,null,2)+'\n');
console.log(summaries.map(r=>[r.name,r.failure??r.notable?.map(t=>[t.at,t.ms,t.cpu[0]?.stack[0]?.fn])]));
