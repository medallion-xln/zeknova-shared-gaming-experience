import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT_DIR = join(ROOT, "scripts", "intro-briefing", "cache", "voices");

// Standard ElevenLabs pre-made voice IDs:
// Captain: Adam (deep, weathered command voice)
// Lieutenant: Rachel (crisp, tactical)
// Ensign: Liam (younger, brighter rookie cadence — clearly distinct from Captain)
export const CAST_VOICES = Object.freeze({
  captain: { voiceId: "pNInz6obpgDQGcFmaJgB", stability: 0.62, similarity_boost: 0.78, style: 0.22 },
  lieutenant: { voiceId: "21m00Tcm4TlvDq8ikWAM", stability: 0.68, similarity_boost: 0.8, style: 0.15 },
  ensign: { voiceId: "TX3LPaxmHKxFdv7VOQHJ", stability: 0.52, similarity_boost: 0.75, style: 0.3 },
});

export const SCRIPT_LINES = Object.freeze([
  { id: "45s-01-captain-orbit", speaker: "captain", startSec: 1.0, endSec: 9.5, text: "Ensign, step to the viewport. Below us is ZekNova, our first real foothold past the Frontier." },
  { id: "45s-02-lt-planet", speaker: "lieutenant", startSec: 10.2, endSec: 20.8, text: "Atmosphere is breathable, soil is mineral-rich, and the valley holds surface water. Anchor a Solar Grid first, then link Water Works before nightfall." },
  { id: "45s-03-ensign-ask", speaker: "ensign", startSec: 21.3, endSec: 26.2, text: "Copy, Lieutenant. What about the native signatures Command flagged?" },
  { id: "45s-04-captain-mechs", speaker: "captain", startSec: 26.8, endSec: 36.2, text: "Stormbacks and Guardians guard the ridges. We're dropping in our heavy Mechs to hold the perimeter while you build the grid." },
  { id: "45s-05-captain-drop", speaker: "captain", startSec: 36.8, endSec: 43.8, text: "Keep your SCOUT drone close. Suit up, Ensign. Let's make ZekNova home." },
]);

function readElevenLabsKey() {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY.trim();
  const envPath = join(ROOT, ".env");
  if (!existsSync(envPath)) return "";
  const raw = readFileSync(envPath, "utf8");
  const match = raw.match(/^ELEVENLABS_API_KEY=(.+)$/m);
  return match ? match[1].trim().replace(/^["']|["']$/g, "") : "";
}

export async function synthesizeVoices({ force = false } = {}) {
  const apiKey = readElevenLabsKey();
  if (!apiKey) {
    throw new Error("ELEVENLABS_API_KEY is missing in environment or .env");
  }
  mkdirSync(OUT_DIR, { recursive: true });
  const results = [];

  for (const line of SCRIPT_LINES) {
    const outPath = join(OUT_DIR, `${line.id}.mp3`);
    if (!force && existsSync(outPath)) {
      results.push({ id: line.id, path: outPath, cached: true });
      continue;
    }
    const voice = CAST_VOICES[line.speaker];
    const body = JSON.stringify({
      text: line.text,
      model_id: "eleven_multilingual_v2",
      voice_settings: {
        stability: voice.stability,
        similarity_boost: voice.similarity_boost,
        style: voice.style,
        use_speaker_boost: true,
      },
    });
    const url = `https://api.elevenlabs.io/v1/text-to-speech/${voice.voiceId}?output_format=mp3_44100_128`;
    execFileSync("curl", [
      "-4", "-sS", "--fail", "--connect-timeout", "15", "--max-time", "30",
      "--retry", "4", "--retry-delay", "1", "--retry-all-errors",
      "-X", "POST", url,
      "-H", `xi-api-key: ${apiKey}`,
      "-H", "Content-Type: application/json",
      "-d", body,
      "-o", outPath,
    ], { stdio: ["ignore", "pipe", "pipe"] });
    results.push({ id: line.id, path: outPath, cached: false });
  }
  return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const force = process.argv.includes("--force");
  synthesizeVoices({ force })
    .then((rows) => {
      console.log(`Synthesized ${rows.length} voice lines in ${OUT_DIR}`);
    })
    .catch((err) => {
      console.error("ElevenLabs synthesis error:", err.message);
      process.exit(1);
    });
}
