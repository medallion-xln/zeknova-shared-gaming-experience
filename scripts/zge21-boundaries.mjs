import assert from 'node:assert/strict';
import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
const root=process.cwd(),files=[];
async function walk(directory){for(const entry of await readdir(directory,{withFileTypes:true})){const next=path.join(directory,entry.name);if(entry.isDirectory())await walk(next);else if(/\.(m?js|php|ts)$/.test(entry.name))files.push(next);}}
const packages=(await readdir('packages',{withFileTypes:true})).filter(e=>e.isDirectory());
for(const p of packages)try{await walk(path.join(root,'packages',p.name,'src'));}catch(error){if(error.code!=='ENOENT')throw error;}
const violations=[],compat=[];
for(const file of files){const source=await readFile(file,'utf8');for(const match of source.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*|\brequire\s*\(\s*)['"]([^'"]+)['"]/g)){
 const specifier=match[1];if(!specifier.startsWith('.'))continue;
 const resolved=path.resolve(path.dirname(file),specifier);
 if(resolved.startsWith(root+'/src/')){const row={file:path.relative(root,file),specifier};(file.includes('/zeknova-compat/')?compat:violations).push(row);}
}}
assert.deepEqual(violations,[],'reusable engine packages must not import game source');
const report={schema:'zge21.boundaries.v1',packages:packages.length,files:files.length,forbiddenEngineToGameImports:violations,existingCompatImports:compat,limitation:'Static literal import scan; does not prove absence of computed runtime loads.'};
await mkdir('docs/engine/evidence/zge21',{recursive:true});await writeFile('docs/engine/evidence/zge21/boundaries.json',JSON.stringify(report,null,2)+'\n');
console.log(`ZGE-21 import boundaries: PASS (${files.length} source files, no forbidden engine-to-game imports)`);
