// ZGE-30 debug: boot a rank and evaluate a JS expression file in the page.
import { readFileSync } from 'node:fs';
import { bootGame, sleep } from './lib.mjs';
const [rank = 'lieutenant', file, extra = ''] = process.argv.slice(2);
const run = await bootGame({ rank, outDir: 'artifacts/zge30/debug', extra });
try { await sleep(1000); const src = readFileSync(file, 'utf8'); console.log(JSON.stringify(await run.page.evaluate(src), null, 1)); console.log('pageErrors', run.log.pageErrors); }
finally { await run.close(); }
