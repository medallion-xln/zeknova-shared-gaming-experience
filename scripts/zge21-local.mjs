import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { authorityServer } from '../tests/helpers/authority-server.mjs';

// A process launcher only: gameplay executes in PHP, with no Node HTTP service.
const persistent=process.argv.includes('--persistent-coop');
const directory=fileURLToPath(new URL(persistent?'../.local/zge21/campaign/':'../.local/zge21/manual/',import.meta.url)).replace(/\/$/,'');
await mkdir(directory,{recursive:true,mode:0o700});
const server=await authorityServer({directory,persistent});
if(persistent)console.log('Persistent co-op World Library: '+server.base+'#worlds');
console.log('Local-only ZGE-21 calibration: '+server.base+'?game=zeknova&webgl=1&authority=1');
console.log('Forest choir rehearsal: '+server.base+'?game=zeknova&authority=1&encounter=forest');
console.log('Isolated solo campaign practice: '+server.base+'?game=zeknova&combat22=1');
console.log('Open two independent browser profiles, enlist separate officers on the same team, then launch.');
console.log('Private checkpoints/session files: '+directory);
console.log('Ctrl-C stops PHP and preserves the local checkpoint. No production activation.');
let stopping=false;
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{if(stopping)return;stopping=true;await server.close();process.exit(0);});
