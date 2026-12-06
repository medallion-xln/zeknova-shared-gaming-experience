import { AnimationMixer, LoopOnce, LoopRepeat } from '../../../assets/vendor/three.module.min.js';

/**
 * One mixer per model. This owns presentation time and clip weights only.
 * The caller selects the base and sends accepted attack/defeat cues.
 */
export function createCharacterMotion(root, clips, { fadeSeconds = .14, onMarker } = {}) {
  const mixer = new AnimationMixer(root);
  const clipsByName = new Map();
  const active = new Map();
  for (const clip of clips) {
    if (!Number.isFinite(clip.duration) || clip.duration <= 0 || clipsByName.has(clip.name)) {
      throw new Error('Invalid or duplicate character clip: ' + clip.name);
    }
    clipsByName.set(clip.name, clip);
  }

  let base = null;
  let current = null;
  let cue = null;
  let fade = null;
  let finished = null;
  let defeated = false;
  let disposed = false;

  function requireClip(name) {
    const clip = clipsByName.get(name);
    if (!clip) throw new Error('Missing character clip: ' + name);
    return clip;
  }

  function transition(name, once, phase = 0) {
    const action = mixer.clipAction(requireClip(name));
    const first = current === null;
    const source = new Map(active);
    action.reset().setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Infinity);
    action.clampWhenFinished = once;
    action.time = action.getClip().duration * phase;
    action.setEffectiveWeight(first ? 1 : source.get(action) ?? 0).play();
    active.set(action, first ? 1 : source.get(action) ?? 0);
    current = action;
    fade = first ? null : { source, elapsed: 0 };
  }

  function advanceFade(delta) {
    if (!fade) return;
    fade.elapsed += delta;
    const progress = fadeSeconds <= 0 ? 1 : Math.min(1, fade.elapsed / fadeSeconds);
    for (const action of active.keys()) {
      const weight = (fade.source.get(action) ?? 0) * (1 - progress) + (action === current ? progress : 0);
      action.setEffectiveWeight(weight);
      active.set(action, weight);
      if (progress === 1 && action !== current) {
        action.stop();
        active.delete(action);
      }
    }
    if (progress === 1) fade = null;
  }

  function onFinished(event) {
    if (event.action === current) finished = event.action;
  }
  mixer.addEventListener('finished', onFinished);

  return {
    setBase(name, { phase = 0, preservePhase = false } = {}) {
      if (disposed || base === name) return;
      requireClip(name);
      base = name;
      if (!cue && !defeated) {
        const nextPhase = preservePhase && current ? current.time / current.getClip().duration : phase;
        transition(name, false, Math.max(0, Math.min(.9999, nextPhase)));
      }
    },
    playCue(name, { markers = [], terminal = false, restart = true } = {}) {
      if (disposed || defeated) return false;
      if (!base) throw new Error('Set a base clip before playing a cue');
      if (!restart && cue?.name === name) return false;
      const clip = requireClip(name);
      for (const marker of markers) {
        if (!Number.isFinite(marker.at) || marker.at < 0 || marker.at > clip.duration) {
          throw new Error('Marker falls outside character clip: ' + name);
        }
      }
      transition(name, true);
      cue = { name, markers: [...markers].sort((a, b) => a.at - b.at), next: 0 };
      defeated = terminal;
      finished = null;
      return true;
    },
    reset() {
      if (disposed) return;
      for (const action of active.keys()) action.stop();
      active.clear();
      current = cue = finished = fade = null;
      defeated = false;
      if (base) transition(base, false);
    },
    update(delta, { advancePlayback = true, playbackRate = 1 } = {}) {
      if (disposed || !Number.isFinite(delta) || delta < 0) return;
      advanceFade(delta);
      const rate = Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1;
      mixer.update(advancePlayback ? delta * rate : 0);
      const played = cue;
      if (played && current) {
        const time = current.time;
        while (cue === played && played.next < played.markers.length && played.markers[played.next].at <= time) {
          const marker = played.markers[played.next++];
          onMarker?.(marker, played.name);
        }
      }
      if (finished && finished === current && cue && !defeated) {
        cue = null;
        transition(base, false);
      }
      finished = null;
    },
    get state() {
      return { base, active: current?.getClip().name ?? null, cue: cue?.name ?? null, defeated,
        phase: current ? current.time / current.getClip().duration : null,
        weights: [...active].map(([action, weight]) => [action.getClip().name, weight]) };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      mixer.removeEventListener('finished', onFinished);
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      active.clear();
      current = cue = finished = fade = null;
    },
  };
}
