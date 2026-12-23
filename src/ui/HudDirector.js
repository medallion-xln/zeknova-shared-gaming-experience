import { PlayerCameraPip } from "./PlayerCameraPip.js";

const IMMERSIVE_HUD_KEY = "zeknova.immersiveHud.v1";

function readImmersivePreference() {
  try {
    return globalThis.localStorage?.getItem?.(IMMERSIVE_HUD_KEY) !== "0";
  } catch {
    return true;
  }
}

// Re-tiers the legacy bundle's HUD around three attention levels: active
// gameplay, context-sensitive panels, and a tabbed pause interface. All
// styling lives in assets/hud-focus.css behind html.zk-hud; this module only
// toggles state classes and observes the bundle's own mode/pause elements, so
// the generated runtime keeps updating its panels by id untouched.
const TABS = [
  ["overview", "OVERVIEW"],
  ["missions", "MISSIONS"],
  ["map", "WORLD MAP"],
  ["colony", "COLONY"],
  ["relations", "RELATIONS"],
  ["sentinel", "SENTINEL GRID"],
  ["forest", "CIVILIZATIONS"],
  ["comms", "TEAM COMMS"],
  ["log", "MESSAGE LOG"],
  ["traversal", "TRAVERSAL"],
  ["picasso", "PICASSO"],
  ["controls", "CONTROLS"],
];

export class HudDirector {
  constructor({ chat = null } = {}) {
    this.chat = chat;
    this.unread = 0;
    this.armed = false;
  }

  arm() {
    if (this.armed) return;
    this.armed = true;
    const attempt = () => this.init();
    if (!attempt()) {
      window.addEventListener("zeknova:gameplay-ready", () => {
        if (this.init()) return;
        let tries = 0;
        const timer = setInterval(() => {
          if (this.init() || ++tries > 30) clearInterval(timer);
        }, 500);
      }, { once: true });
    }
  }

  init() {
    if (this.ready) return true;
    const shell = document.getElementById("game-shell");
    const objective = document.querySelector(".objective-card");
    if (!shell || !objective) return false;
    this.ready = true;
    this.shell = shell;
    const html = document.documentElement;
    html.classList.add("zk-hud", "zk-obj-collapsed", "zk-controls-off");
    html.classList.toggle("zk-immersive", readImmersivePreference());

    this.playerCam = new PlayerCameraPip();
    this.playerCam.mount(this.shell);
    globalThis.ZekNovaHud = Object.freeze({
      director: this,
      playerCam: this.playerCam,
      isImmersive: () => html.classList.contains("zk-immersive"),
      setImmersive: (enabled) => this.setImmersive(enabled),
    });

    objective.addEventListener("click", () => {
      if (html.classList.contains("zk-paused")) return;
      html.classList.toggle("zk-obj-collapsed");
    });

    this.setupControlsCollapse(html);
    this.setupLogChip(html);
    this.observeClass("build-dock", (hidden) => html.classList.toggle("zk-command", !hidden));
    this.observeClass("pause-overlay", (hidden) => {
      html.classList.toggle("zk-paused", !hidden);
      if (!hidden) this.openPauseTabs();
      else { this.chat?.toggle(false); delete html.dataset.zkTab; }
    });
    return true;
  }

  observeClass(id, onToggle) {
    const node = document.getElementById(id);
    if (!node) return;
    const report = () => onToggle(node.classList.contains("hidden"));
    new MutationObserver(report).observe(node, { attributes: true, attributeFilter: ["class"] });
    report();
  }

  setupControlsCollapse(html) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "zk-controls-toggle";
    button.textContent = "?";
    button.title = "Show controls";
    button.addEventListener("click", () => html.classList.toggle("zk-controls-off"));
    this.shell.append(button);

    const collapse = () => html.classList.add("zk-controls-off");
    window.addEventListener("keydown", (event) => {
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(event.key.toLowerCase())) collapse();
    }, { once: true });
    document.querySelector(".movement-pad")?.addEventListener("pointerdown", collapse, { once: true });
  }

  setupLogChip(html) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "zk-log-chip";
    chip.innerHTML = '<span>LOG</span><b data-zero="true">0</b>';
    const badge = chip.querySelector("b");
    const paint = () => {
      badge.textContent = this.unread > 9 ? "9+" : String(this.unread);
      badge.dataset.zero = String(this.unread < 1);
    };
    chip.addEventListener("click", () => {
      const open = html.classList.toggle("zk-log-open");
      if (open) { this.unread = 0; paint(); }
    });
    this.shell.append(chip);

    const stack = document.getElementById("toast-stack");
    if (stack) {
      new MutationObserver((muts) => {
        for (const m of muts) {
          if (m.addedNodes.length && !html.classList.contains("zk-log-open")) this.unread += m.addedNodes.length;
        }
        paint();
      }).observe(stack, { childList: true });
    }
  }

  openPauseTabs() {
    const overlay = document.getElementById("pause-overlay");
    if (!overlay) return;
    if (!this.tabBar) {
      this.tabBar = document.createElement("nav");
      this.tabBar.className = "zk-pause-tabs";
      for (const [id, label] of TABS) {
        if(id==="traversal" && !globalThis.ZekNovaGame?.traversal)continue;
        if(id==="sentinel" && !overlay.querySelector('.zk-grid-panel'))continue;
        if(id==="forest" && !overlay.querySelector('.zk-forest'))continue;
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.tab = id;
        button.textContent = label;
        button.addEventListener("click", () => this.selectTab(id));
        this.tabBar.append(button);
      }
      overlay.append(this.tabBar);
    }
    this.setupPicassoPanel(overlay);
    this.selectTab("overview");
  }

  setupPicassoPanel(overlay) {
    if (this.picassoPanel) return;
    const panel = document.createElement("section");
    panel.className = "zk-picasso-panel";
    panel.dataset.testid = "picasso-visualizer";
    panel.innerHTML = `
      <header>
        <div><small>ART DIRECTION</small><h2>Picasso</h2></div>
        <span class="zk-picasso-authority">LIVE PREVIEW</span>
      </header>
      <div class="zk-picasso-themes" role="group" aria-label="Visual themes"></div>
      <div class="zk-picasso-status" aria-live="polite">
        <span>Active style</span><strong>Loading…</strong>
        <small></small>
      </div>
      <div class="zk-picasso-ramp" aria-hidden="true"></div>
      <label class="zk-picasso-mix">Palette strength <output></output>
        <input type="range" min="0" max="100" step="1" aria-label="Palette strength">
      </label>
      <button type="button" class="zk-picasso-resume">Resume game</button>`;
    panel.querySelector(".zk-picasso-resume").addEventListener("click", () => {
      document.getElementById("resume-button")?.click();
    });
    const themes = panel.querySelector(".zk-picasso-themes");
    const labels = {
      zeknova: ["ZekNova Default", "Original lighting"],
      anime: ["Anime", "Soft cel tones"],
      cartoon: ["Cartoon", "Bold color blocks"],
      cinematic: ["Cinematic", "Warm film grain"],
      ultra_realistic: ["Ultra Realistic", "Natural contrast"],
      alien_dream: ["Alien Dream", "Iridescent color"],
    };
    for (const [id, [title,description]] of Object.entries(labels)) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.theme = id;
      button.innerHTML = `<i aria-hidden="true"></i><span><b>${title}</b><small>${description}</small></span>`;
      button.addEventListener("click", () => {
        const manager = globalThis.ZekNovaVisualThemeManager;
        if (manager && manager.activeThemeId() !== id) manager.setTheme(id);
      });
      themes.append(button);
    }
    panel.querySelector("input").addEventListener("input",event => {
      globalThis.ZekNovaVisualThemeManager?.setPaletteMix(event.target.valueAsNumber / 100);
    });
    overlay.append(panel);
    this.picassoPanel = panel;
    this.paintPicassoPanel();
    for (const event of ["zeknova:visual-theme-changed","zeknova:picasso-palette"]) {
      window.addEventListener(event, () => this.paintPicassoPanel());
    }
  }

  paintPicassoPanel() {
    const panel = this.picassoPanel;
    const manager = globalThis.ZekNovaVisualThemeManager;
    if (!panel) return;
    const active = manager?.activeThemeId() || "zeknova";
    const report = manager?.paletteReport();
    for (const button of panel.querySelectorAll("[data-theme]")) {
      const selected = button.dataset.theme === active;
      button.dataset.active = String(selected);
      button.setAttribute("aria-pressed", String(selected));
      if (selected) panel.querySelector("strong").textContent = manager
        ? button.querySelector("b").textContent : "Visualizer unavailable";
    }
    const region = report?.biome || "";
    const status = {
      native: "Choose a style to generate a palette.",
      pending: "Generating palette…",
      "deterministic-shader-fallback": "Palette unavailable. Using the base style.",
      "diffusion-style-target": `Diffusion palette · ${region.charAt(0).toUpperCase() + region.slice(1)}`,
    };
    panel.querySelector(".zk-picasso-status small").textContent = status[report?.source] || "";
    const ramp = panel.querySelector(".zk-picasso-ramp");
    ramp.hidden = !report?.colors;
    if (report?.colors) ramp.style.background = `linear-gradient(90deg, ${report.colors.map(rgb => 'rgb('+rgb.join(',')+')').join(',')})`;
    const slider = panel.querySelector("input");
    slider.disabled = !report?.colors;
    slider.value = Math.round((report?.mix ?? 1) * 100);
    panel.querySelector("output").textContent = slider.disabled ? "Off" : slider.value + "%";
  }

  selectTab(id) {
    const html = document.documentElement;
    const previous = html.dataset.zkTab;
    html.dataset.zkTab = id;
    for (const button of this.tabBar.querySelectorAll("button")) {
      button.dataset.active = String(button.dataset.tab === id);
    }
    // The bundle's own archive panel backs the Message Log tab.
    if (id === "log") document.getElementById("pause-messages-button")?.click();
    else if (previous === "log") document.getElementById("pause-messages-close")?.click();
    this.chat?.toggle(id === "comms");
    if (id === "picasso") this.paintPicassoPanel();
    window.dispatchEvent(new CustomEvent("zeknova:hud-tab", { detail: { id } }));
  }

  setImmersive(enabled) {
    const on = Boolean(enabled);
    document.documentElement.classList.toggle("zk-immersive", on);
    try {
      globalThis.localStorage?.setItem?.(IMMERSIVE_HUD_KEY, on ? "1" : "0");
    } catch {}
    return on;
  }
}
