// Renders the 90-second ZekNova Intro Briefing cutscene to assets/cinematics/intro-briefing.mp4.
// Pass positional timestamps (e.g. `node scripts/intro-briefing/render.mjs 2 15 48 80`) to render contact JPEGs only.
import { chromium } from "playwright";
import { localProjectServer } from "../../tests/helpers/local-project-server.mjs";
import { SCRIPT_LINES } from "./voices.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const VOICE_DIR = join(ROOT, "scripts", "intro-briefing", "cache", "voices");
const OUTPUT_MP4 = join(ROOT, "assets", "cinematics", "intro-briefing.mp4");
const DURATION_SEC = 45;
const FPS = 24;

function buildFfmpegArgs() {
  const args = [
    "-hide_banner", "-loglevel", "error", "-y",
    "-f", "image2pipe", "-framerate", String(FPS), "-vcodec", "mjpeg", "-i", "pipe:0",
  ];

  const voiceInputs = [];
  for (const line of SCRIPT_LINES) {
    const file = join(VOICE_DIR, `${line.id}.mp3`);
    if (existsSync(file)) {
      voiceInputs.push({ file, delayMs: Math.round(line.startSec * 1000) });
      args.push("-i", file);
    }
  }

  // Subtle atmospheric frontier wind + low rig hum underscore
  args.push("-f", "lavfi", "-t", String(DURATION_SEC), "-i", "anoisesrc=c=pink:r=44100:a=0.04");
  const ambientIndex = 1 + voiceInputs.length;

  const filters = [];
  const mixLabels = [];
  voiceInputs.forEach((v, idx) => {
    const inIdx = 1 + idx;
    const label = `v${idx}`;
    filters.push(`[${inIdx}:a]aresample=44100,aformat=channel_layouts=stereo,adelay=${v.delayMs}|${v.delayMs},volume=1.15[${label}]`);
    mixLabels.push(`[${label}]`);
  });

  filters.push(`[${ambientIndex}:a]lowpass=f=280,afade=t=in:st=0:d=1.2,afade=t=out:st=43:d=2,volume=0.32[amb]`);
  mixLabels.push("[amb]");

  filters.push(`${mixLabels.join("")}amix=inputs=${mixLabels.length}:duration=longest:normalize=0,alimiter=limit=0.92[aout]`);
  filters.push(`[0:v]fade=in:st=0:d=0.5,fade=out:st=43.5:d=1.5,format=yuv420p[vout]`);

  args.push(
    "-filter_complex", filters.join(";"),
    "-map", "[vout]", "-map", "[aout]",
    "-t", String(DURATION_SEC),
    "-c:v", "libx264", "-crf", "21", "-preset", "fast", "-movflags", "+faststart",
    "-c:a", "aac", "-b:a", "192k",
    OUTPUT_MP4
  );
  return args;
}

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const server = await localProjectServer();
const browser = await chromium.launch({
  ...(existsSync(CHROME_PATH) ? { executablePath: CHROME_PATH } : {}),
  args: ["--use-angle=metal"],
});
try {
  const page = await browser.newPage();
  page.on("console", (m) => console.log(m.text().slice(0, 200)));
  page.on("pageerror", (e) => console.error(e));
  await page.route(`${server.base}briefing-film`, (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" }));
  await page.goto(`${server.base}briefing-film`);
  await page.evaluate(async () => {
    window.briefing = await import("/scripts/intro-briefing/scene.js");
    await window.briefing.prepare();
  });

  const shot = async (t, w) => Buffer.from(await page.evaluate(([ts, width]) => window.briefing.frame(ts, width), [t, w]), "base64");

  if (process.argv.length > 2) {
    for (const t of process.argv.slice(2)) {
      const path = join(tmpdir(), `intro-briefing-${t}.jpg`);
      await writeFile(path, await shot(+t, 960));
      console.log(path);
    }
  } else {
    const ffmpegArgs = buildFfmpegArgs();
    const proc = spawn("ffmpeg", ffmpegArgs, { stdio: ["pipe", "ignore", "inherit"] });
    const done = once(proc, "exit");
    const totalFrames = DURATION_SEC * FPS;
    for (let i = 0; i < totalFrames; i += 1) {
      const buf = await shot(i / FPS, 1280);
      if (!proc.stdin.write(buf)) await once(proc.stdin, "drain");
      if (i % (FPS * 10) === 0) console.log(`Rendered ${i / FPS}s / ${DURATION_SEC}s`);
    }
    proc.stdin.end();
    const [code] = await done;
    if (code) throw new Error(`ffmpeg exited with code ${code}`);
    console.log(`Built ${OUTPUT_MP4}`);
  }
} finally {
  await browser.close();
  await server.close();
}
