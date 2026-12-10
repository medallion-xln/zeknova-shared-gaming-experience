const TABS = [
  ["overview", "OVERVIEW"],
  ["hud", "HUD"],
  ["officer", "OFFICER"],
  ["missions", "MISSIONS"],
  ["map", "WORLD MAP"],
  ["expedition", "EXPEDITION"],
  ["colony", "COLONY"],
  ["relations", "RELATIONS"],
  ["comms", "TEAM COMMS"],
  ["log", "MESSAGE LOG"],
  ["picasso", "PICASSO"],
  ["controls", "CONTROLS"],
];

// CSS gates apply to late-mounted panels too. Preferences belong to this
// browser and never enter a shared campaign save.
const HUD_KEY = "zeknova.hud.parts.v1";
const PARTS = [
  ["vitals", "Officer status", ".crew-card, .status-card"],
  ["weapons", "Weapons and ammo", "#weapon-system-status, #special-attack-status"],
  ["boss", "Guardian status", "#boss-encounter-hud, [aria-label='Local guardian practice']"],
  ["aim", "Aiming reticle and hit feedback", "#crosshair, .officer-aim, #combat-feedback-layer"],
  ["mission", "Mission and training", ".top-hud, .objective-card, .zeknova-first-fifteen, .studio-mission-hud"],
  ["map", "Minimap and waypoints", ".zk-minimap, .zk-guide-waypoint"],
  ["colony", "Colony and resources", ".resources-card, .readiness-card, #utility-network-status, #ao-operation-status, .zk-civilian-hud"],
  ["team", "Team and communications", ".team-chat, #multiplayer-status, #multiplayer-roster, .zk-cooperation"],
  ["messages", "Notifications", "#toast-stack"],
  ["prompts", "Interaction prompts", ".interaction-prompt"],
  ["actions", "On-screen controls", ".action-pad, .movement-pad, .mode-switcher, .advisor-orb, .zk-game-mode-badge"],
  ["expedition", "Expedition status and actions", "#forest-choir, #zge-authority-deck"],
];

const PAUSE_WIDGETS = {
  officer: ".top-hud, .crew-card, .status-card, #special-attack-status, #weapon-system-status, #boss-encounter-hud, [aria-label='Local guardian practice']",
  missions: ".objective-card, .zeknova-first-fifteen, .studio-mission-hud, .zk-mission-archive-panel",
  colony: ".resources-card, .readiness-card, #utility-network-status, #ao-operation-status, .zk-civilian-hud, #leaderboard",
  comms: "#multiplayer-status, #multiplayer-roster, .zk-cooperation, .team-chat",
  controls: ".controls-card, .mode-switcher, .zk-game-mode-badge",
  relations: ".zeknovan-relations-panel",
  expedition: "#forest-choir, #zge-authority-deck",
};

export class HudDirector {
  constructor({ chat = null } = {}) {
    this.chat = chat;
    this.movedWidgets = new Map();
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
    const html = document.documentElement;
    this.installHudPreferences(html);
    html.classList.add("zk-hud");
    // Keep the bound native button reachable even with all controls hidden.
    const pause = shell.querySelector('[data-action="pause"]');
    pause.classList.add("zk-field-pause");
    pause.setAttribute("aria-label", "Pause game");
    shell.append(pause);
    this.observeClass("build-dock", (hidden) => html.classList.toggle("zk-command", !hidden));
    this.observeClass("pause-overlay", (hidden) => {
      html.classList.toggle("zk-paused", !hidden);
      if (!hidden) this.openPauseTabs();
      else {
        this.restoreWidgets();
        this.chat?.toggle(false);
        if (html.dataset.zkTab) shell.querySelector("#viewport canvas")?.focus({ preventScroll: true });
        delete html.dataset.zkTab;
      }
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

  installHudPreferences(html) {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(HUD_KEY)); } catch {}
    this.parts = new Set(PARTS.map(([id]) => id).filter(id => Array.isArray(saved) && saved.includes(id)));
    html.dataset.zkHud = [...this.parts].join(" ");
    const style = document.createElement("style");
    style.textContent = PARTS.map(([id, , selectors]) =>
      `html.zk-hud:not(.zk-paused):not([data-zk-hud~="${id}"]) :is(${selectors}),
       html.zk-hud.zk-paused :is(${selectors}):not(#pause-overlay *) { display: none !important; }`
    ).join("\n");
    document.head.append(style);
  }

  buildHudSettings() {
    const panel = document.createElement("fieldset");
    panel.className = "zk-hud-settings";
    const title = document.createElement("legend");
    title.textContent = "Show during play";
    panel.append(title);
    for (const [id, name] of PARTS) {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = this.parts.has(id);
      input.addEventListener("change", () => {
        if (input.checked) this.parts.add(id);
        else this.parts.delete(id);
        const enabled = [...this.parts];
        document.documentElement.dataset.zkHud = enabled.join(" ");
        try { localStorage.setItem(HUD_KEY, JSON.stringify(enabled)); } catch {}
      });
      label.append(input, name);
      panel.append(label);
    }
    return panel;
  }

  restoreWidgets() {
    for (const [widget, anchor] of this.movedWidgets) {
      // Directors can retire a widget while its pause section is open.
      if (widget.parentElement === this.content) anchor.replaceWith(widget);
      else anchor.remove();
    }
    this.movedWidgets.clear();
    this.content?.replaceChildren();
  }

  showWidgets(id) {
    this.restoreWidgets();
    const selector = PAUSE_WIDGETS[id];
    this.content.hidden = !selector;
    if (!selector) return;
    for (const widget of document.querySelectorAll(selector)) {
      if (widget.matches(".mode-switcher") && globalThis.ZekNovaGame?.bossManager?.active) {
        const message = document.createElement("p");
        message.textContent = "Construction unlocks after the Guardian fight.";
        this.content.append(message);
        continue;
      }
      const anchor = document.createComment("HUD position");
      widget.before(anchor);
      this.movedWidgets.set(widget, anchor);
      this.content.append(widget);
    }
    this.content.scrollTop = 0;
  }

  openPauseTabs() {
    const overlay = document.getElementById("pause-overlay");
    if (!overlay) return;
    if (!this.tabBar) {
      this.tabBar = document.createElement("nav");
      this.tabBar.className = "zk-pause-tabs";
      this.tabBar.setAttribute("aria-label", "Pause menu sections");
      for (const [id, label] of TABS) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.tab = id;
        button.textContent = label;
        button.addEventListener("click", () => this.selectTab(id));
        this.tabBar.append(button);
      }
      this.content = document.createElement("section");
      this.content.className = "zk-pause-content";
      overlay.append(this.tabBar, this.buildHudSettings(), this.content);
      this.content.addEventListener("click", event => {
        if (event.target.closest("[data-act], [data-station], [data-ff-command], #mode-button")) {
          document.getElementById("resume-button").click();
        }
      }, true);
      overlay.addEventListener("keydown", event => {
        if (event.code === "Escape" && event.target.matches("input[type=checkbox], input[type=range]")) {
          event.stopPropagation();
          event.preventDefault();
          document.getElementById("resume-button").click();
        }
      });
      // One persistent exit works with keyboard, mouse and touch on every tab.
      const resume = document.getElementById("resume-button");
      overlay.append(resume);
    }
    this.tabBar.querySelector('[data-tab="expedition"]').hidden = !document.querySelector(PAUSE_WIDGETS.expedition);
    this.tabBar.querySelector("button").focus({ preventScroll: true });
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
        <div><small>SENTINEL GRID · R0</small><h2>Picasso Visualizer</h2></div>
        <span class="zk-picasso-authority">APPEARANCE ONLY</span>
      </header>
      <p>Transform rendering, materials, lighting, and VFX without changing gameplay.</p>
      <div class="zk-picasso-themes" role="list" aria-label="Visual themes"></div>
      <div class="zk-picasso-status" aria-live="polite">
        <span>Active style</span><strong>Loading…</strong>
        <small>Cached profile · no per-frame diffusion · WebGL2/WebGPU</small>
      </div>`;
    overlay.append(panel);
    this.picassoPanel = panel;
    this.paintPicassoPanel();
    window.addEventListener("zeknova:visual-theme-changed", () => this.paintPicassoPanel());
  }

  paintPicassoPanel() {
    const panel = this.picassoPanel;
    const manager = globalThis.ZekNovaVisualThemeManager;
    if (!panel) return;
    const themes = panel.querySelector(".zk-picasso-themes");
    const active = manager?.activeThemeId?.() || "zeknova";
    const labels = {
      zeknova: ["ZekNova Default", "Canonical neon frontier"],
      anime: ["Anime", "Cel shading and bold outlines"],
      cinematic: ["Cinematic", "Film-grade PBR and atmosphere"],
      ultra_realistic: ["Ultra Realistic", "High-fidelity material response"],
      cartoon: ["Cartoon", "Graphic color and simplified shading"],
      alien_dream: ["Alien Dream", "Iridescent surreal environment"],
    };
    themes.replaceChildren();
    for (const id of manager?.themes?.() || Object.keys(labels)) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.theme = id;
      button.dataset.active = String(id === active);
      button.setAttribute("role", "listitem");
      button.innerHTML = `<i aria-hidden="true"></i><span><b>${labels[id]?.[0] || id}</b><small>${labels[id]?.[1] || "Visual profile"}</small></span>`;
      button.addEventListener("click", () => {
        const liveManager = globalThis.ZekNovaVisualThemeManager;
        if (!liveManager) return;
        liveManager.setTheme(id);
        this.paintPicassoPanel();
      });
      themes.append(button);
    }
    const status = panel.querySelector(".zk-picasso-status strong");
    if (status) status.textContent = manager ? labels[active]?.[0] || active : "Visualizer unavailable";
  }

  selectTab(id) {
    const html = document.documentElement;
    const previous = html.dataset.zkTab;
    html.dataset.zkTab = id;
    this.showWidgets(id);
    for (const button of this.tabBar.querySelectorAll("button")) {
      button.dataset.active = String(button.dataset.tab === id);
      button.setAttribute("aria-pressed", button.dataset.active);
    }
    // The bundle's own archive panel backs the Message Log tab.
    if (id === "log") document.getElementById("pause-messages-button")?.click();
    else if (previous === "log") document.getElementById("pause-messages-close")?.click();
    this.chat?.toggle(id === "comms");
    if (id === "picasso") this.paintPicassoPanel();
    window.dispatchEvent(new CustomEvent("zeknova:hud-tab", { detail: { id } }));
  }
}
