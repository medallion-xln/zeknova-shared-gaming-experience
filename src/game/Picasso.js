/** Picasso — Sentinel Grid visual diffuser expert (R0 appearance-only). */
import { isPalette, localDiffusion } from './PicassoDiffusion.js';
import { BOSS_VISUAL_IDENTITIES, COMBAT_READABILITY_PRIORITY, IMPACT_READABILITY, PICASSO_CERTIFICATION_AUTHORITY, PICASSO_EFFECT_BUDGETS, ROLE_COMBAT_SIGNATURES, THEME_READABILITY_VARIANTS, WEAK_POINT_SEMANTICS } from "./PicassoCombatCertification.js";
export const PICASSO_EXPERT_ID = "sentinel.picasso.visual.v1";
export const PICASSO_AUTHORITY = Object.freeze({
  level: "R0",
  role: "visual-only",
  canDispatchGameplay: false,
  canMutateWorld: false,
  canModifyMissionState: false,
  canModifyPhysics: false,
  canModifySaveState: false,
  canModifyCollision: false,
  canModifyCombatOutcomes: false,
  canModifyEconomy: false,
  canModifyMultiplayerSync: false,
});
export const PICASSO_CAPABILITIES = Object.freeze(["visual_style","diffusion","material_generation","environment_art","vfx_design","combat_visualization","combat_readability","encounter_identity","projectile_art","supermove_art","gaussian_splat"]);
export const PICASSO_THEMES = Object.freeze(["zeknova","anime","cartoon","cinematic","ultra_realistic","alien_dream"]);

const PROFILES = Object.freeze({
  zeknova:{id:"zeknova",label:"ZekNova Default",verticalSlice:true,material:{pbrIntensity:.82,roughness:.72,metalness:.15,emissiveBoost:1,flatShading:false},shading:{cel:false,outlines:false,outlineWidth:0,steps:0},lighting:{exposure:1.08,toneMapping:"ACESFilmic",fogDensity:.0075,fogColor:0x0a2a33},grading:{contrast:1.02,saturation:1.05,tint:0xffffff,bloom:.35,grain:0},particles:{cap:120,intensity:1},projectileTrails:{width:1,opacity:.72,colorBoost:1},bossVfx:{shockScale:1,weakPointGlow:1,electricIntensity:1},combatVfx:{beamStyle:"focused-plasma",trailStyle:"segmented-energy",impactStyle:"radial-spark",telegraphStyle:"circuit-ring",geometryScale:1,beamCoreWidth:.12,beamGlowWidth:.42,impactScale:1,sparkCount:4,trailSegments:4,flareOpacity:.72},splat:{enabled:false,quality:"off",sceneryOnly:true,authoritativeGeometry:false}},
  anime:{id:"anime",label:"Anime",verticalSlice:true,material:{pbrIntensity:.45,roughness:.85,metalness:.02,emissiveBoost:1.35,flatShading:true},shading:{cel:true,outlines:true,outlineWidth:1.8,steps:3},lighting:{exposure:1.18,toneMapping:"Reinhard",fogDensity:.0055,fogColor:0x8ec8ff},grading:{contrast:1.12,saturation:1.28,tint:0xaee3ff,bloom:.55,grain:0},particles:{cap:90,intensity:.85,stylized:true},projectileTrails:{width:1.6,opacity:.92,colorBoost:1.3,cel:true},bossVfx:{shockScale:1.15,weakPointGlow:1.6,electricIntensity:1.45,animeRim:true},combatVfx:{beamStyle:"cel-ribbon",trailStyle:"speed-line",impactStyle:"anime-starburst",telegraphStyle:"ink-ring",geometryScale:1.16,beamCoreWidth:.14,beamGlowWidth:.5,impactScale:1.2,sparkCount:3,trailSegments:3,flareOpacity:.9},splat:{enabled:false,quality:"off",sceneryOnly:true,authoritativeGeometry:false}},
  cinematic:{id:"cinematic",label:"Cinematic / Ultra Realistic",verticalSlice:true,material:{pbrIntensity:1.12,roughness:.58,metalness:.22,emissiveBoost:.95,flatShading:false},shading:{cel:false,outlines:false,outlineWidth:0,steps:0},lighting:{exposure:.96,toneMapping:"ACESFilmic",fogDensity:.0092,fogColor:0x0f1a2a},grading:{contrast:1.18,saturation:1.08,tint:0xffe8cc,bloom:1.4,grain:.06},particles:{cap:160,intensity:1.25,volumetric:true},projectileTrails:{width:1.15,opacity:.68,colorBoost:1.08,bloom:1.4},bossVfx:{shockScale:1.35,weakPointGlow:2.2,electricIntensity:1.35,bloom:1.35},combatVfx:{beamStyle:"volumetric-core",trailStyle:"smoke-spark",impactStyle:"debris-bloom",telegraphStyle:"ground-haze",geometryScale:1.02,beamCoreWidth:.1,beamGlowWidth:.62,impactScale:1.42,sparkCount:6,trailSegments:6,flareOpacity:.64},splat:{enabled:true,quality:"high",maxLayers:2,sceneryOnly:true,authoritativeGeometry:false}},
  ultra_realistic:{id:"ultra_realistic",label:"Ultra Realistic",verticalSlice:false,material:{pbrIntensity:1.18,roughness:.52,metalness:.28,emissiveBoost:.88,flatShading:false},shading:{cel:false,outlines:false,outlineWidth:0,steps:0},lighting:{exposure:.92,toneMapping:"ACESFilmic",fogDensity:.0105,fogColor:0x0e1e2e},grading:{contrast:1.22,saturation:1.02,tint:0xffffff,bloom:1.5,grain:.08},particles:{cap:180,intensity:1.35},projectileTrails:{width:1.05,opacity:.62,colorBoost:1.05},bossVfx:{shockScale:1.45,weakPointGlow:1.9,electricIntensity:1.3},combatVfx:{beamStyle:"physical-plasma",trailStyle:"ion-smoke",impactStyle:"spark-debris",telegraphStyle:"heat-ring",geometryScale:.98,beamCoreWidth:.09,beamGlowWidth:.56,impactScale:1.5,sparkCount:7,trailSegments:7,flareOpacity:.58},splat:{enabled:true,quality:"ultra",maxLayers:2,sceneryOnly:true,authoritativeGeometry:false}},
  cartoon:{id:"cartoon",label:"Cartoon (preview)",verticalSlice:false,material:{pbrIntensity:.38,roughness:.92,metalness:0,emissiveBoost:1.45,flatShading:true},shading:{cel:true,outlines:true,outlineWidth:2.4,steps:2},lighting:{exposure:1.22,toneMapping:"Linear",fogDensity:.0045,fogColor:0xc8f0ff},grading:{contrast:1.15,saturation:1.42,tint:0xfff0a0,bloom:.4,grain:0},particles:{cap:80,intensity:.75,stylized:true},projectileTrails:{width:1.8,opacity:.95,colorBoost:1.4},bossVfx:{shockScale:1.05,weakPointGlow:1.8,electricIntensity:1.25},combatVfx:{beamStyle:"chunky-ray",trailStyle:"rubber-streak",impactStyle:"comic-burst",telegraphStyle:"dashed-ring",geometryScale:1.28,beamCoreWidth:.18,beamGlowWidth:.48,impactScale:1.18,sparkCount:3,trailSegments:4,flareOpacity:.86},splat:{enabled:false,quality:"off",sceneryOnly:true,authoritativeGeometry:false}},
  alien_dream:{id:"alien_dream",label:"Alien Dream (preview)",verticalSlice:false,material:{pbrIntensity:.68,roughness:.78,metalness:.08,emissiveBoost:1.55,flatShading:false,iridescence:.6},shading:{cel:false,outlines:false,outlineWidth:0,steps:0,hologram:true},lighting:{exposure:1.08,toneMapping:"Reinhard",fogDensity:.013,fogColor:0x3a0a5c},grading:{contrast:1.25,saturation:1.35,tint:0xff6bff,bloom:1.65,grain:.02,hueShift:18},particles:{cap:200,intensity:1.45,alien:true},projectileTrails:{width:1.25,opacity:.78,colorBoost:1.5,chromatic:true},bossVfx:{shockScale:1.5,weakPointGlow:2.6,electricIntensity:1.55,alienPulse:true},combatVfx:{beamStyle:"iridescent-ribbon",trailStyle:"helix-echo",impactStyle:"refractive-pulse",telegraphStyle:"glyph-ring",geometryScale:1.1,beamCoreWidth:.13,beamGlowWidth:.72,impactScale:1.62,sparkCount:5,trailSegments:8,flareOpacity:.76},splat:{enabled:true,quality:"dream",maxLayers:2,sceneryOnly:true,authoritativeGeometry:false}},
});

const themeCache=new Map(),assetCache=new Map(); let diffusionAdapter=localDiffusion;
function assertR0(){for(const [key,value] of Object.entries(PICASSO_AUTHORITY))if(key.startsWith("can")&&value!==false)throw new Error(`Picasso R0 authority violation: ${key}`)}
function contextSignature(context={}){return Object.keys(context).sort().map(key=>`${key}:${String(context[key]??"")}`).join("|")}
function deepFreeze(value){if(!value||typeof value!=="object"||Object.isFrozen(value))return value;Object.freeze(value);Object.values(value).forEach(deepFreeze);return value}
function themeId(theme){const id=String(theme||"zeknova").toLowerCase();return PICASSO_THEMES.includes(id)?id:"zeknova"}

export const Picasso=Object.freeze({
  id:PICASSO_EXPERT_ID,authority:PICASSO_AUTHORITY,capabilities:PICASSO_CAPABILITIES,
  canHandle(request={}){return PICASSO_CAPABILITIES.includes(String(request.capability||request.type||""))},
  generateTheme(theme,sceneContext={}){assertR0();const id=themeId(theme),signature=contextSignature(sceneContext),key=`${id}::${signature}`;if(themeCache.has(key))return themeCache.get(key);const result=deepFreeze({...structuredClone(PROFILES[id]),expertId:PICASSO_EXPERT_ID,authority:PICASSO_AUTHORITY,contextSignature:signature,deterministicFallback:true,diffusionPerFrame:false});if(themeCache.size>=128)themeCache.delete(themeCache.keys().next().value);themeCache.set(key,result);return result},
  styleFrame(reference={}){return this.generateTheme(reference.theme,reference.sceneContext)},styleReference(reference={}){return this.styleFrame(reference)},
  generateMaterialProfile(theme,context){return this.generateTheme(theme,context).material},
  generateVFXProfile(theme,context){const p=this.generateTheme(theme,context);return deepFreeze({particles:p.particles,projectileTrails:p.projectileTrails,bossVfx:p.bossVfx,combatVfx:p.combatVfx})},
  generateCombatVFXProfile(theme,context){return this.generateTheme(theme,context).combatVfx},
  generateCombatReadabilityProfile(theme,context){const p=this.generateTheme(theme,context);return deepFreeze({theme:p.id,variant:THEME_READABILITY_VARIANTS[p.id],priorities:COMBAT_READABILITY_PRIORITY,budgets:PICASSO_EFFECT_BUDGETS,roles:ROLE_COMBAT_SIGNATURES,weakPoints:WEAK_POINT_SEMANTICS,impacts:IMPACT_READABILITY,authority:PICASSO_CERTIFICATION_AUTHORITY,appearanceOnly:true})},
  generateEncounterVisualProfile(bossId){return BOSS_VISUAL_IDENTITIES[String(bossId)]??null},
  generateEnvironmentProfile(theme,context){const p=this.generateTheme(theme,context);return deepFreeze({lighting:p.lighting,grading:p.grading,splat:p.splat})},
  configureDiffusion(adapter = localDiffusion) {
    diffusionAdapter = typeof adapter?.generateStyleTarget === "function" ? adapter : null;
    assetCache.clear();
  },
  async prepareTheme(theme, sceneContext = {}, options = {}) {
    const profile = this.generateTheme(theme,sceneContext);
    const adapter = diffusionAdapter;
    const fallback = fallbackReason => deepFreeze({profile, assets:[], source:"deterministic-shader-fallback", fallbackReason});
    if (profile.id === "zeknova") return fallback("native profile");
    if (!adapter) return fallback("diffusion disabled");
    if (options.signal?.aborted) return fallback("cancelled");
    const key = profile.id + "::" + (adapter === localDiffusion ? sceneContext.biome : profile.contextSignature);
    // A caller with its own cancellation or deadline must not cancel other users of the cache.
    const cacheable = !options.signal && options.timeoutMs === undefined;
    let pending = cacheable && assetCache.get(key);
    if (!pending) {
      const controller = new AbortController();
      const cancel = () => controller.abort("cancelled");
      options.signal?.addEventListener("abort",cancel,{once:true});
      const timer = setTimeout(() => controller.abort("budget exceeded"), options.timeoutMs ?? 1800);
      const deadline = new Promise((_,reject) => controller.signal.addEventListener("abort",
        () => reject(Error(controller.signal.reason)),{once:true}));
      pending = Promise.race([
        Promise.resolve().then(() => adapter.generateStyleTarget({profile,sceneContext,signal:controller.signal})),
        deadline,
      ]).then(assets => {
        const palette = Array.isArray(assets) && assets.find(isPalette);
        if (!palette) throw Error("Invalid palette");
        return deepFreeze([{kind:"palette", colors:palette.colors.map(rgb => [...rgb])}]);
      }).finally(() => {
        clearTimeout(timer);
        options.signal?.removeEventListener("abort",cancel);
      });
      if (cacheable) {
        if (assetCache.size >= 64) assetCache.delete(assetCache.keys().next().value);
        assetCache.set(key,pending);
      }
    }
    try {
      return deepFreeze({profile, assets:await pending, source:"diffusion-style-target"});
    } catch (error) {
      if (assetCache.get(key) === pending) assetCache.delete(key);
      return fallback(String(error?.message || error));
    }
  },
  getCachedTheme(theme,sceneContext={}){return themeCache.get(`${themeId(theme)}::${contextSignature(sceneContext)}`)||null},cacheStats(){return Object.freeze({profiles:themeCache.size,preparedAssets:assetCache.size})},reset(){themeCache.clear();assetCache.clear()},
});
export default Picasso;
