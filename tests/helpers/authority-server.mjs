import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

export async function authorityServer({ enabled = true, persistent = false, environment = 'local', directory = null, port = 0 } = {}) {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const fixtureRoot = root + '.local/zge21/'; await mkdir(fixtureRoot, { recursive: true, mode: 0o700 });
  const own = !directory;
  directory ||= await mkdtemp(fixtureRoot + 'run-');
  for (const sub of ['data','authority','sessions']) await mkdir(directory+'/'+sub, { recursive:true, mode:0o700 });
  if (!port) port = await new Promise((resolve,reject) => { const s=net.createServer(); s.once('error',reject); s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));}); });
  const child = spawn('php',['-d','session.save_path='+directory+'/sessions','-S',`127.0.0.1:${port}`,'-t',root], {
    cwd:root, detached:true, stdio:['ignore','ignore','pipe'],
    env:{...process.env,ZEKNOVA_ENV:environment,ZEKNOVA_AUTHORITY_ENABLED:enabled?'1':'0',ZEKNOVA_PERSISTENT_COOP:persistent?'1':'0',ZEKNOVA_AUTHORITY_DIR:directory+'/authority',ZEKNOVA_DATA_DIR:directory+'/data',PHP_CLI_SERVER_WORKERS:'4'},
  });
  let logs=''; child.stderr.on('data',chunk=>{logs=(logs+chunk).slice(-16000);});
  const base=`http://127.0.0.1:${port}/`;
  let closed=false;
  const close = async ({ preserve = false } = {}) => {
    if (closed) return; closed=true;
    if (child.exitCode===null && child.signalCode===null) { const exit=new Promise(resolve=>child.once('exit',resolve)); try { process.kill(-child.pid,'SIGTERM'); } catch {} await exit; }
    if (own && !preserve) await rm(directory,{recursive:true,force:true});
  };
  for (let i=0;i<100;i++) { try { if ((await fetch(base+'api/session.php')).ok) return {base,directory,store:directory+'/authority',close,logs:()=>logs}; } catch {} await new Promise(r=>setTimeout(r,30)); }
  await close(); throw new Error('PHP fixture failed: '+logs);
}

export function authorityHttpClient(base) {
  let cookie='';
  const request=async (path, body, options={}) => {
    const response=await fetch(base+path,{method:options.method||'POST',headers:{Cookie:cookie,'Content-Type':'application/json','X-ZGE-Authority':'1',...options.headers},body:body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body)});
    if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
    return {status:response.status,body:await response.json()};
  };
  return {request, cookie:()=>cookie, async enroll(name,teamCode='ZGE21-LOCAL') { return (await request('api/session.php',{displayName:name,email:name+'@example.invalid',teamName:teamCode,teamCode})).body.user; }};
}
