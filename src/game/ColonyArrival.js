// A local, single-use video element per viewing. The campaign director owns
// pause, persistence and focus restoration for both the film and the report.
const movie = new URL("../../assets/cinematics/arrival.mp4", import.meta.url).href;

export function mountArrival({ overlay, panel, close, game, reduced }) {
  const doc = overlay.ownerDocument;
  if (!doc?.defaultView?.HTMLVideoElement) return null;
  const replay = doc.createElement("button");
  replay.type = "button";
  replay.className = "zk-arrival-replay";
  replay.textContent = reduced ? "Watch the arrival" : "Replay arrival";
  panel.append(replay);
  const skip = doc.createElement("button");
  skip.type = "button";
  skip.className = "zk-arrival-skip";
  skip.textContent = "Skip cinematic";
  const music = doc.defaultView.ZekNovaMusic?.director;
  let current = null;
  let timeout;
  function finish(video, disposing = false) {
    if (!video || video !== current) return;
    current = null;
    clearTimeout(timeout);
    video.pause();
    video.removeAttribute("src");
    video.load();
    video.remove();
    skip.remove();
    overlay.removeAttribute("data-arriving");
    overlay.removeAttribute("aria-label");
    overlay.setAttribute("aria-labelledby", "zk-finale-title");
    panel.hidden = false;
    if (music) {
      music.arrivalPlaying = false;
      if (!disposing) music.sync();
    }
    if (!disposing) close.focus({preventScroll:true});
  }
  function play() {
    if (current) return;
    const video = doc.createElement("video");
    current = video;
    const done = () => finish(video);
    const mix = game?.sound?.engine?.mix;
    video.className = "zk-arrival-film";
    video.playsInline = true;
    video.disablePictureInPicture = true;
    video.volume = Math.min(1, (mix?.master ?? .84) * (mix?.music ?? 1) *
      (music?.volume ?? 1) * (mix?.gentle ? .54 : 1));
    video.muted = !!(mix?.muted || music?.muted || !video.volume);
    video.setAttribute("aria-label", "The starship Horizon lands on ZekNova. The first human settlers walk down the ramp to meet their hosts.");
    video.addEventListener("ended", done, {once:true});
    video.addEventListener("error", done, {once:true});
    // Abandon a stalled load or decoder. A stale callback cannot end a replay.
    const watchdog = () => {
      if (video !== current) return;
      clearTimeout(timeout);
      timeout = setTimeout(done, 10000);
    };
    video.addEventListener("timeupdate", watchdog);
    watchdog();
    if (music) {
      music.arrivalPlaying = true;
      music.sync();
    }
    overlay.dataset.arriving = "true";
    overlay.removeAttribute("aria-labelledby");
    overlay.setAttribute("aria-label", "The first human colony");
    panel.hidden = true;
    overlay.append(video,skip);
    skip.focus({preventScroll:true});
    try {
      video.src = movie;
      video.play().catch(error => {
        if (current !== video) return;
        if (error.name !== "NotAllowedError" || video.muted) return done();
        video.muted = true;
        return video.play().catch(done);
      });
    } catch { done(); }
  }
  skip.onclick = () => finish(current);
  replay.onclick = play;
  if (!reduced) play();
  return {
    get playing() { return !!current; },
    skip: () => finish(current),
    tab: () => (current ? skip : doc.activeElement === close ? replay : close).focus(),
    dispose: () => finish(current,true),
  };
}
