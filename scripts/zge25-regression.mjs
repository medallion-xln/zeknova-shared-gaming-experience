import {readFile, writeFile,unlink} from 'node:fs/promises';
import {spawn} from 'node:child_process';

const out='docs/engine/evidence/zge25';
const scripts=['zge24-browser','zge24-guardian-assets','zge24-guardian-motion','zge22-forest-browser'];
const report=[];
for(const name of scripts){
  const temporary='scripts/.zge25-'+name+'.mjs';
  const source=await readFile('scripts/'+name+'.mjs','utf8');
  await writeFile(temporary,source
    .replaceAll('docs/engine/evidence/zge24',out)
    .replaceAll('docs/engine/evidence/zge22',out+'/authority'));
  try{
    const child=spawn(process.execPath,[temporary,...name==='zge24-browser'?['zeknova']:[]],{stdio:'inherit'});
    const status=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);});
    report.push({script:name,status});
    await writeFile(out+'/regression-scripts.json',JSON.stringify(report,null,2));
  }finally{await unlink(temporary);}
}
