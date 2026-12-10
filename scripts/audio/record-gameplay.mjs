import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

const label = process.argv[2];
if (!['before', 'after', 'arsenal'].includes(label)) throw new Error('Choose before, after or arsenal');
const folder = new URL('../../docs/engine/evidence/zge28/', import.meta.url);
await mkdir(folder, { recursive: true });
const server = await authorityServer({ enabled: false });
let browser;
try {
  browser = await chromium.launch({ args: ['--use-angle=metal'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 640 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const Native = window.AudioContext;
    const recording = new Native();
    const output = recording.createMediaStreamDestination();
    const branches = new WeakMap();
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target, ...args) {
      if (target === this.context.destination && this.context !== recording) {
        let branch = branches.get(this.context);
        if (!branch) {
          branch = this.context.createMediaStreamDestination();
          recording.createMediaStreamSource(branch.stream).connect(output);
          branches.set(this.context, branch);
        }
        connect.call(this, branch, ...args);
      }
      return connect.call(this, target, ...args);
    };
    document.addEventListener('pointerdown', () => recording.resume(), { once: true });
    window.startCapture = () => {
      for (const el of (window.ZekNovaGame?.sound?.tracks?.length ? [] : document.querySelectorAll('[data-zeknova-track]'))) {
        const track = recording.createMediaElementSource(el);
        track.connect(output);
        track.connect(recording.destination);
      }
      const video = document.querySelector('#viewport canvas').captureStream(24);
      const stream = new MediaStream([...video.getVideoTracks(), ...output.stream.getAudioTracks()]);
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8,opus', videoBitsPerSecond: 900000 });
      const pieces = [];
      recorder.ondataavailable = event => pieces.push(event.data);
      window.finishCapture = () => new Promise(resolve => {
        recorder.onstop = async () => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.readAsDataURL(new Blob(pieces));
        };
        recorder.stop();
      });
      recorder.start();
    };
  });
  await page.goto(server.base + '?game=zeknova&webgl=1');
  await page.getByRole('textbox', {name:'Callsign',exact:true}).fill('Soundstage');
  await page.getByRole('textbox', {name:'Email',exact:true}).fill('soundstage@example.invalid');
  await page.getByRole('textbox', {name:'New team name',exact:true}).fill('Audio QA');
  await page.getByRole('button', {name:'COMPLETE ENLISTMENT',exact:true}).click();
  await page.getByRole('button', {name:'LAUNCH ZEKNOVA',exact:true}).click();
  await page.waitForFunction(()=>globalThis.ZekNovaGame?.officerPresentation && !document.querySelector('#zeknova-startup-cover'), null, {timeout:120000});
  await page.locator('#viewport canvas').focus();
  await page.evaluate(()=>window.startCapture());
  await page.keyboard.down('w');
  await page.waitForTimeout(1800);
  await page.keyboard.down('Shift');
  await page.waitForTimeout(1700);
  await page.keyboard.up('Shift');
  await page.keyboard.up('w');
  await page.keyboard.press('Space');
  await page.waitForTimeout(1100);
  for (const key of ['1','2','3']) {
    await page.keyboard.press(key);
    await page.keyboard.press('z');
    await page.waitForTimeout(label==='arsenal'?{1:650,2:1850,3:3100}[key]:850);
  }
  if(label==='arsenal'){
    await page.keyboard.press('x');await page.keyboard.press('z');await page.waitForTimeout(1500);
    await page.keyboard.press('2');await page.keyboard.press('c');await page.waitForTimeout(1200);
  }
  const data = await page.evaluate(()=>window.finishCapture());
  await writeFile(new URL(label+'-gameplay.webm',folder),Buffer.from(data,'base64'));
  const runtime = await page.evaluate(()=>({
    shots:ZekNovaGame.officerPresentation.shots.map(({weapon,style})=>({weapon,style})),
    actions:ZekNovaGame.officerPresentation.animations.map(({action})=>action),
    audio:ZekNovaGame.sound?.snapshot?.(), renderer:ZekNovaGame.renderer.constructor.name,
  }));
  await writeFile(new URL(label+'-gameplay.json',folder),JSON.stringify({runtime,errors},null,2)+'\n');
  console.log(label,runtime,errors);
} finally { await browser?.close(); await server.close(); }
