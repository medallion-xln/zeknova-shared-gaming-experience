import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PlayerCameraPip } from "../src/ui/PlayerCameraPip.js";
import { buildPlayerCameraControl, buildImmersiveHudControl } from "../src/ui/PauseMenuDirector.js";

function createFakeDom() {
  const mkEl = (tag) => {
    const listeners = new Map();
    const el = {
      tagName: tag.toUpperCase(),
      id: "",
      className: "",
      type: "",
      disabled: false,
      hidden: false,
      textContent: "",
      autoplay: false,
      muted: false,
      playsInline: false,
      srcObject: null,
      children: [],
      parentNode: null,
      attrs: {},
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k] ?? null; },
      addEventListener(t, fn) {
        if (!listeners.has(t)) listeners.set(t, new Set());
        listeners.get(t).add(fn);
      },
      removeEventListener(t, fn) { listeners.get(t)?.delete(fn); },
      dispatchEvent(ev) {
        for (const fn of listeners.get(ev.type) ?? []) fn(ev);
      },
      async click() {
        for (const fn of listeners.get("click") ?? []) await fn({ type: "click" });
      },
      append(...nodes) {
        for (const n of nodes) { n.parentNode = this; this.children.push(n); }
      },
      remove() {
        if (!this.parentNode) return;
        this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
        this.parentNode = null;
      },
      play: async () => {},
    };
    return el;
  };
  const body = mkEl("body");
  const shell = mkEl("div");
  shell.id = "game-shell";
  body.append(shell);
  return {
    shell,
    doc: {
      body,
      createElement: mkEl,
      getElementById: (id) => (id === "game-shell" ? shell : null),
    },
  };
}

function memStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test("PlayerCameraPip mounts hidden by default, enables webcam, stops tracks on disable/dispose", async () => {
  const { shell, doc } = createFakeDom();
  const storage = memStorage();
  let stopped = 0;
  const fakeStream = { getTracks: () => [{ stop: () => { stopped++; } }] };
  const pip = new PlayerCameraPip({
    doc,
    storage,
    mediaDevices: { getUserMedia: async () => fakeStream },
  });

  const el = pip.mount(shell);
  assert.equal(el.id, "zk-player-cam");
  assert.equal(el.hidden, true);
  assert.equal(pip.snapshot().status, "off");

  const ok = await pip.enable();
  assert.equal(ok, true);
  assert.equal(el.hidden, false);
  assert.equal(pip.snapshot().status, "live");
  assert.equal(storage.getItem("zeknova.playerCam.v1"), "1");
  assert.equal(pip.video.srcObject, fakeStream);

  pip.disable();
  assert.equal(stopped, 1);
  assert.equal(el.hidden, true);
  assert.equal(pip.video.srcObject, null);
  assert.equal(storage.getItem("zeknova.playerCam.v1"), "0");

  await pip.enable();
  pip.dispose();
  assert.equal(stopped, 2);
  assert.equal(shell.children.length, 0);
});

test("PlayerCameraPip degrades cleanly when camera permission is denied or unavailable", async () => {
  const { shell, doc } = createFakeDom();
  const pip = new PlayerCameraPip({
    doc,
    storage: memStorage(),
    mediaDevices: { getUserMedia: async () => { throw new Error("Permission denied"); } },
  });
  pip.mount(shell);
  const ok = await pip.enable();
  assert.equal(ok, false);
  assert.equal(pip.snapshot().status, "error");
  assert.equal(pip.snapshot().visible, false);
  pip.dispose();
});

test("PauseMenuDirector controls toggle PlayerCameraPip and Immersive HUD cleanly", async () => {
  const { shell, doc } = createFakeDom();
  const pip = new PlayerCameraPip({
    doc,
    storage: memStorage(),
    mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) },
  });
  pip.mount(shell);

  let immersive = true;
  const hud = {
    playerCam: pip,
    isImmersive: () => immersive,
    setImmersive: (v) => { immersive = Boolean(v); return immersive; },
  };

  const camControl = buildPlayerCameraControl({ hud, doc });
  const camBtn = camControl.children[1];
  assert.equal(camBtn.getAttribute("aria-pressed"), "false");
  assert.equal(camBtn.textContent, "Off");
  await camBtn.click();
  assert.equal(camBtn.getAttribute("aria-pressed"), "true");
  assert.equal(camBtn.textContent, "On");
  camControl.dispatchEvent({ type: "zk-dispose" });

  const hudControl = buildImmersiveHudControl({ hud, doc });
  const hudBtn = hudControl.children[1];
  assert.equal(hudBtn.getAttribute("aria-pressed"), "true");
  assert.equal(hudBtn.textContent, "Minimal");
  await hudBtn.click();
  assert.equal(immersive, false);
  assert.equal(hudBtn.getAttribute("aria-pressed"), "false");
  assert.equal(hudBtn.textContent, "Full");

  pip.dispose();
});

test("field-interface.css defines circular camera PIP and immersive HUD rules", () => {
  const css = readFileSync(new URL("../assets/field-interface.css", import.meta.url), "utf8");
  assert.match(css, /\.zk-player-cam\s*\{[^}]*border-radius:\s*50%/s);
  assert.match(css, /html\.zk-hud\.zk-immersive:not\(\.zk-paused\):not\(\.zk-command\)\s+\.top-hud/);
  assert.match(css, /html\.zk-hud\.zk-immersive:not\(\.zk-paused\):not\(\.zk-command\)\s+\.resources-card/);
  assert.match(css, /html\.zk-hud\.zk-immersive:not\(\.zk-paused\):not\(\.zk-command\)\s+\.readiness-card/);
  assert.match(css, /html\.zk-hud\.zk-immersive:not\(\.zk-paused\):not\(\.zk-command\)\s+\.zk-minimap/);
  // Essential elements (.status-card, .objective-card, .zk-guide-waypoint, .zk-log-chip, #weapon-system-status) remain visible.
  assert.doesNotMatch(css, /html\.zk-hud\.zk-immersive[^}]*\.status-card\s*,/);
  assert.doesNotMatch(css, /html\.zk-hud\.zk-immersive[^}]*\.zk-log-chip/);
  assert.doesNotMatch(css, /html\.zk-hud\.zk-immersive[^}]*#weapon-system-status/);
  assert.match(css, /\.zk-player-cam\s*\{[^}]*width:\s*144px/s);
});
