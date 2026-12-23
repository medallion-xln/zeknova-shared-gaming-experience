/**
 * IntroBriefing — plays the 45-second ZekNova deployment briefing cinematic
 * (`assets/cinematics/intro-briefing.mp4`) on first campaign launch, with
 * synchronized WebVTT + live HUD captions, a Captions toggle, and Skip Briefing.
 */

const INTRO_MOVIE_URL = new URL("../../assets/cinematics/intro-briefing.mp4", import.meta.url).href;
const INTRO_CAPTIONS_URL = new URL("../../assets/cinematics/intro-briefing.vtt", import.meta.url).href;
const SEEN_STORAGE_KEY = "zk.introBriefingSeen.v1";

export const BRIEFING_CAPTIONS = Object.freeze([
  {
    start: 1.0,
    end: 9.5,
    speaker: "CAPTAIN",
    text: "Ensign, step to the viewport. Below us is ZekNova, our first real foothold past the Frontier.",
  },
  {
    start: 10.2,
    end: 20.8,
    speaker: "LIEUTENANT",
    text: "Atmosphere is breathable, soil is mineral-rich, and the valley holds surface water. Anchor a Solar Grid first, then link Water Works before nightfall.",
  },
  {
    start: 21.3,
    end: 26.2,
    speaker: "ENSIGN",
    text: "Copy, Lieutenant. What about the native signatures Command flagged?",
  },
  {
    start: 26.8,
    end: 36.2,
    speaker: "CAPTAIN",
    text: "Stormbacks and Guardians guard the ridges. We're dropping in our heavy Mechs to hold the perimeter while you build the grid.",
  },
  {
    start: 36.8,
    end: 43.8,
    speaker: "CAPTAIN",
    text: "Keep your SCOUT drone close. Suit up, Ensign. Let's make ZekNova home.",
  },
]);

/**
 * Returns the active briefing caption for a given timestamp in seconds.
 * @param {number} timeSec
 */
export function findBriefingCaption(timeSec) {
  const t = Number(timeSec) || 0;
  return BRIEFING_CAPTIONS.find((cue) => t >= cue.start && t <= cue.end) ?? null;
}

/**
 * Mounts and optionally plays the intro briefing overlay.
 * @param {object} [options]
 * @param {any} [options.game]
 * @param {any} [options.projectSession]
 * @param {URLSearchParams} [options.params]
 * @param {Document} [options.doc]
 * @param {Storage} [options.storage]
 */
export function installIntroBriefing({
  game,
  projectSession,
  params = new URLSearchParams(globalThis.location?.search || ""),
  doc = globalThis.document,
  storage = globalThis.localStorage,
} = {}) {
  if (!game || !doc?.body || !doc.defaultView?.HTMLVideoElement) {
    return { dispose() {} };
  }

  let disposed = false;
  let overlay = null;
  let video = null;
  let keyHandler = null;
  let captionsEnabled = true;

  function cleanup(markSeen = true) {
    if (markSeen) {
      try { storage?.setItem?.(SEEN_STORAGE_KEY, "1"); } catch { /* ignore storage errors */ }
    }
    if (keyHandler) {
      doc.removeEventListener("keydown", keyHandler);
      keyHandler = null;
    }
    if (video) {
      video.pause();
      video.removeAttribute("src");
      video.load?.();
      video = null;
    }
    if (overlay) {
      overlay.remove();
      overlay = null;
    }
    const music = /** @type {any} */ (doc.defaultView)?.ZekNovaMusic?.director;
    if (music) {
      music.arrivalPlaying = false;
      music.sync?.();
    }
  }

  function play({ force = false } = {}) {
    if (disposed || overlay) return false;
    if (!force && params.get("introBriefing") === "0") return false;
    let alreadySeen = false;
    try { alreadySeen = storage?.getItem?.(SEEN_STORAGE_KEY) === "1"; } catch { /* ignore */ }
    if (!force && alreadySeen && params.get("introBriefing") !== "1") return false;

    overlay = doc.createElement("div");
    overlay.className = "zk-intro-briefing-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-label", "ZekNova Deployment Briefing");
    overlay.style.cssText = [
      "position:fixed", "inset:0", "z-index:9999",
      "background:#050b12", "display:flex", "align-items:center", "justify-content:center",
    ].join(";");

    video = doc.createElement("video");
    video.className = "zk-intro-briefing-video";
    video.playsInline = true;
    video.controls = false;
    video.disablePictureInPicture = true;
    video.style.cssText = "width:100%;height:100%;object-fit:contain;background:#000;";

    const track = doc.createElement("track");
    track.kind = "captions";
    track.label = "English";
    track.srclang = "en";
    track.default = true;
    track.src = INTRO_CAPTIONS_URL;
    video.append(track);

    const captionBar = doc.createElement("div");
    captionBar.className = "zk-intro-briefing-captions";
    captionBar.setAttribute("aria-live", "polite");
    captionBar.style.cssText = [
      "position:fixed", "left:50%", "bottom:74px", "transform:translateX(-50%)",
      "z-index:10000", "max-width:min(760px, calc(100vw - 48px))",
      "padding:10px 18px", "border-radius:10px",
      "background:rgba(5,12,20,0.82)", "border:1px solid rgba(90,210,255,0.28)",
      "color:#f2f9ff", "font:500 15px/1.45 system-ui,sans-serif",
      "text-align:center", "pointer-events:none", "backdrop-filter:blur(6px)",
      "display:none",
    ].join(";");

    const controlsRow = doc.createElement("div");
    controlsRow.className = "zk-intro-briefing-controls";
    controlsRow.style.cssText = [
      "position:fixed", "right:24px", "bottom:24px", "z-index:10000",
      "display:flex", "gap:10px", "align-items:center",
    ].join(";");

    const ccBtn = doc.createElement("button");
    ccBtn.type = "button";
    ccBtn.className = "zk-intro-briefing-cc";
    ccBtn.textContent = "Captions: On";
    ccBtn.style.cssText = [
      "padding:10px 14px", "border-radius:8px", "border:1px solid rgba(120,220,255,0.35)",
      "background:rgba(8,18,28,0.82)", "color:#cfe9ff", "font:600 13px/1.2 system-ui,sans-serif",
      "cursor:pointer", "backdrop-filter:blur(6px)",
    ].join(";");

    const skipBtn = doc.createElement("button");
    skipBtn.type = "button";
    skipBtn.className = "zk-intro-briefing-skip";
    skipBtn.textContent = "Skip Briefing";
    skipBtn.style.cssText = [
      "padding:10px 18px", "border-radius:8px", "border:1px solid rgba(120,220,255,0.5)",
      "background:rgba(8,18,28,0.88)", "color:#e8f6ff", "font:600 13px/1.2 system-ui,sans-serif",
      "cursor:pointer", "backdrop-filter:blur(6px)",
    ].join(";");

    const syncCaptions = () => {
      if (!video) return;
      const cue = captionsEnabled ? findBriefingCaption(video.currentTime) : null;
      if (!cue) {
        captionBar.style.display = "none";
        captionBar.textContent = "";
      } else {
        captionBar.style.display = "block";
        captionBar.textContent = `[${cue.speaker}] ${cue.text}`;
      }
    };

    ccBtn.addEventListener("click", () => {
      captionsEnabled = !captionsEnabled;
      ccBtn.textContent = captionsEnabled ? "Captions: On" : "Captions: Off";
      syncCaptions();
    });

    const finish = () => cleanup(true);
    skipBtn.addEventListener("click", finish);
    video.addEventListener("timeupdate", syncCaptions);
    video.addEventListener("ended", finish, { once: true });
    video.addEventListener("error", finish, { once: true });

    keyHandler = (e) => {
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        finish();
      }
    };
    doc.addEventListener("keydown", keyHandler);

    const music = /** @type {any} */ (doc.defaultView)?.ZekNovaMusic?.director;
    if (music) {
      music.arrivalPlaying = true;
      music.sync?.();
    }

    controlsRow.append(ccBtn, skipBtn);
    overlay.append(video, captionBar, controlsRow);
    doc.body.append(overlay);
    skipBtn.focus?.({ preventScroll: true });

    try {
      video.src = INTRO_MOVIE_URL;
      const playPromise = video.play?.();
      if (playPromise?.catch) {
        playPromise.catch((err) => {
          if (disposed || !video) return;
          if (err?.name === "NotAllowedError" && !video.muted) {
            video.muted = true;
            video.play?.().catch(finish);
          } else {
            finish();
          }
        });
      }
    } catch {
      finish();
    }
    return true;
  }

  game.playIntroBriefing = () => play({ force: true });

  const isFreshCampaign = !projectSession?.hasSavedGame;
  if (params.get("introBriefing") === "1" || (isFreshCampaign && params.get("introBriefing") !== "0")) {
    play({ force: params.get("introBriefing") === "1" });
  }

  return {
    play,
    dispose() {
      if (disposed) return;
      disposed = true;
      cleanup(false);
      if (game.playIntroBriefing) delete game.playIntroBriefing;
    },
  };
}
