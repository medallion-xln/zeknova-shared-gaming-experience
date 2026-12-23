import test from "node:test";
import assert from "node:assert/strict";
import { findBriefingCaption, installIntroBriefing } from "../src/game/IntroBriefing.js";

function makeFakeDom() {
  const listeners = new Map();
  const bodyChildren = [];
  const createEl = (tag) => {
    const elListeners = new Map();
    const el = {
      tagName: tag.toUpperCase(),
      className: "",
      textContent: "",
      currentTime: 0,
      style: { cssText: "", display: "" },
      children: [],
      attributes: new Map(),
      addEventListener(type, fn) {
        if (!elListeners.has(type)) elListeners.set(type, []);
        elListeners.get(type).push(fn);
      },
      dispatch(type, evt = {}) {
        for (const fn of elListeners.get(type) || []) fn(evt);
      },
      setAttribute(k, v) { this.attributes.set(k, v); },
      removeAttribute(k) { this.attributes.delete(k); },
      append(...nodes) { this.children.push(...nodes); },
      remove() {
        const idx = bodyChildren.indexOf(this);
        if (idx >= 0) bodyChildren.splice(idx, 1);
      },
      focus() {},
      pause() {},
      load() {},
      play() { return Promise.resolve(); },
    };
    return el;
  };
  const doc = {
    defaultView: { HTMLVideoElement: function () {} },
    body: {
      children: bodyChildren,
      append(node) { bodyChildren.push(node); },
    },
    createElement: createEl,
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type) { listeners.delete(type); },
  };
  return { doc, bodyChildren };
}

test("findBriefingCaption returns active speaker cue for timestamp", () => {
  assert.equal(findBriefingCaption(0.2), null);
  const captainCue = findBriefingCaption(3.0);
  assert.equal(captainCue?.speaker, "CAPTAIN");
  const ltCue = findBriefingCaption(14.0);
  assert.equal(ltCue?.speaker, "LIEUTENANT");
  const ensignCue = findBriefingCaption(23.0);
  assert.equal(ensignCue?.speaker, "ENSIGN");
});

test("installIntroBriefing displays synchronized captions, toggles CC, skips cleanly, and disposes", () => {
  const store = new Map();
  const storage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
  };

  // Fresh campaign -> opens overlay
  const { doc, bodyChildren } = makeFakeDom();
  const game = {};
  const handle = installIntroBriefing({
    game,
    projectSession: { hasSavedGame: false },
    params: new URLSearchParams(),
    doc,
    storage,
  });

  assert.equal(bodyChildren.length, 1);
  assert.equal(typeof game.playIntroBriefing, "function");

  const overlay = bodyChildren[0];
  const [video, captionBar, controlsRow] = overlay.children;
  const [ccBtn, skipBtn] = controlsRow.children;

  // Verify WebVTT track attached
  assert.equal(video.children[0].tagName, "TRACK");
  assert.equal(video.children[0].kind, "captions");

  // Simulate playback at t=14s -> Lieutenant caption visible
  video.currentTime = 14.0;
  video.dispatch("timeupdate");
  assert.equal(captionBar.style.display, "block");
  assert.ok(captionBar.textContent.includes("[LIEUTENANT]"));

  // Toggle captions off -> hidden
  ccBtn.dispatch("click");
  assert.equal(ccBtn.textContent, "Captions: Off");
  assert.equal(captionBar.style.display, "none");

  // Click Skip Briefing
  skipBtn.dispatch("click");
  assert.equal(bodyChildren.length, 0);
  assert.equal(store.get("zk.introBriefingSeen.v1"), "1");

  // Second launch with seen flag -> does not auto-open
  const second = makeFakeDom();
  installIntroBriefing({
    game: {},
    projectSession: { hasSavedGame: false },
    params: new URLSearchParams(),
    doc: second.doc,
    storage,
  });
  assert.equal(second.bodyChildren.length, 0);

  handle.dispose();
  assert.equal(game.playIntroBriefing, undefined);
});
