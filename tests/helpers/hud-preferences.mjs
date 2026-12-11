// ZGE-35 hides every HUD part during play until the player turns it on under
// "Show during play" in the pause menu (src/ui/HudDirector.js). Browser checks
// play as a player who has turned all of them on: this writes the same
// browser-local preference that the pause menu saves, before the game loads.
export const HUD_PREFERENCE_KEY = 'zeknova.hud.parts.v1';
export const ALL_HUD_PARTS = ['vitals', 'weapons', 'boss', 'aim', 'mission', 'map', 'colony', 'team', 'messages', 'prompts', 'actions', 'expedition'];

export async function showFullHud(context) {
  await context.addInitScript(([key, parts]) => {
    try { localStorage.setItem(key, JSON.stringify(parts)); } catch {}
  }, [HUD_PREFERENCE_KEY, ALL_HUD_PARTS]);
}
