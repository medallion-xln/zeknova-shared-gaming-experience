// 45-second ZekNova Intro Briefing Cutscene — Spaceship Bridge hovering above ZekNova.
// Features: procedural textures, color variation, worn surfaces, interior mapping,
// displacement mapping, texture splatting, alpha masks, decal projection, PBR + PMREM env,
// soft shadows, animated caustics, planar reflections, atmospheric scattering,
// emissive materials, and bioluminescence.
import * as T from "../../assets/vendor/three.module.min.js";
import { GLTFLoader } from "../../assets/vendor/GLTFLoader.js";
import { MeshoptDecoder } from "../../assets/vendor/meshopt_decoder.module.js";
import { KTX2Loader } from "../../assets/vendor/KTX2Loader.bundle.js";

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, t) => {
  const u = clamp((t - a) / Math.max(1e-5, b - a));
  return u * u * (3 - 2 * u);
};
const lerp = (a, b, t) => a + (b - a) * t;
const mixVec = (a, b, t) => new T.Vector3(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t));

// Deterministic PRNG + 2D Value Noise / FBM
function hash2(ix, iy) {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}
function noise2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
function fbm(x, y, octaves = 4) {
  let sum = 0, amp = 0.5, freq = 1;
  for (let i = 0; i < octaves; i += 1) {
    sum += amp * noise2(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return sum;
}

const scene = new T.Scene();
scene.background = new T.Color(0x02050a);

const camera = new T.PerspectiveCamera(42, 16 / 9, 0.1, 1000);
const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
document.body.append(renderer.domElement);

// 1. PBR Environment Map via PMREMGenerator (space + cool bridge bounce)
function buildBridgeEnvironment() {
  const envScene = new T.Scene();
  envScene.background = new T.Color(0x081320);
  const topPanel = new T.Mesh(
    new T.PlaneGeometry(30, 30),
    new T.MeshBasicMaterial({ color: 0x7fd2ff, side: T.DoubleSide })
  );
  topPanel.position.set(0, 12, 0);
  topPanel.rotation.x = Math.PI / 2;
  envScene.add(topPanel);

  const planetGlow = new T.Mesh(
    new T.SphereGeometry(8, 16, 12),
    new T.MeshBasicMaterial({ color: 0x3ec8ff })
  );
  planetGlow.position.set(0, -6, -18);
  envScene.add(planetGlow);

  const warmStrip = new T.Mesh(
    new T.BoxGeometry(14, 0.8, 1),
    new T.MeshBasicMaterial({ color: 0xffa852 })
  );
  warmStrip.position.set(0, 4, 12);
  envScene.add(warmStrip);

  const pmrem = new T.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0.04);
  scene.environment = rt.texture;
  pmrem.dispose();
}
buildBridgeEnvironment();

// Lighting + Soft Shadows
const bridgeKey = new T.DirectionalLight(0xe6f2ff, 2.3);
bridgeKey.position.set(5, 9.5, 6.5);
bridgeKey.castShadow = true;
bridgeKey.shadow.mapSize.set(2048, 2048);
bridgeKey.shadow.radius = 3.2;
Object.assign(bridgeKey.shadow.camera, { left: -13, right: 13, bottom: -13, top: 13, near: 0.5, far: 36 });
bridgeKey.shadow.normalBias = 0.022;
bridgeKey.shadow.bias = -0.0004;
scene.add(bridgeKey);

const planetBounce = new T.DirectionalLight(0x52caff, 1.55);
planetBounce.position.set(-4, -2, -16);
scene.add(planetBounce);

const amberConsole = new T.PointLight(0xff9c42, 2.1, 14);
amberConsole.position.set(0, 1.5, -1.3);
scene.add(amberConsole);

const hemiLight = new T.HemisphereLight(0xa4ccff, 0x16202b, 1.05);
scene.add(hemiLight);

// 2. Procedural Canvas Texture Helpers
function makeCanvasTex(w, h, draw, { repeatX = 1, repeatY = 1, srgb = true } = {}) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const tex = new T.CanvasTexture(c);
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (srgb) tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

// Worn metallic hull/deck textures (albedo + color variation + scratches + roughness + bump)
const deckAlbedo = makeCanvasTex(512, 512, (ctx, w, h) => {
  ctx.fillStyle = "#1c2733";
  ctx.fillRect(0, 0, w, h);
  const tile = 128;
  for (let gx = 0; gx < w; gx += tile) {
    for (let gy = 0; gy < h; gy += tile) {
      const v = hash2(gx, gy);
      const shade = Math.round(24 + v * 16);
      ctx.fillStyle = `rgb(${shade}, ${shade + 10}, ${shade + 22})`;
      ctx.fillRect(gx + 3, gy + 3, tile - 6, tile - 6);
      // Seam bevel
      ctx.strokeStyle = "rgba(8, 12, 18, 0.85)";
      ctx.lineWidth = 3;
      ctx.strokeRect(gx + 1.5, gy + 1.5, tile - 3, tile - 3);
      // Corner rivets
      ctx.fillStyle = "rgba(130, 165, 195, 0.32)";
      for (const [rx, ry] of [[10, 10], [tile - 10, 10], [10, tile - 10], [tile - 10, tile - 10]]) {
        ctx.beginPath();
        ctx.arc(gx + rx, gy + ry, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Worn scuff marks & scratches
  for (let i = 0; i < 160; i += 1) {
    const sx = hash2(i, 1.3) * w;
    const sy = hash2(i, 7.9) * h;
    const len = 10 + hash2(i, 3.7) * 34;
    const ang = hash2(i, 5.1) * Math.PI;
    ctx.strokeStyle = i % 3 === 0 ? "rgba(180,210,235,0.14)" : "rgba(10,14,20,0.28)";
    ctx.lineWidth = 1 + (i % 2);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    ctx.stroke();
  }
}, { repeatX: 5, repeatY: 4, srgb: true });

const deckRoughness = makeCanvasTex(512, 512, (ctx, w, h) => {
  ctx.fillStyle = "#5a5a5a";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 240; i += 1) {
    const x = hash2(i, 2.1) * w;
    const y = hash2(i, 9.4) * h;
    const r = 8 + hash2(i, 4.4) * 28;
    const g = Math.round(55 + hash2(i, 6.2) * 120);
    ctx.fillStyle = `rgba(${g},${g},${g},0.35)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}, { repeatX: 5, repeatY: 4, srgb: false });

const deckBump = makeCanvasTex(512, 512, (ctx, w, h) => {
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, w, h);
  const tile = 128;
  ctx.strokeStyle = "#202020";
  ctx.lineWidth = 4;
  for (let gx = 0; gx < w; gx += tile) {
    for (let gy = 0; gy < h; gy += tile) {
      ctx.strokeRect(gx + 2, gy + 2, tile - 4, tile - 4);
    }
  }
}, { repeatX: 5, repeatY: 4, srgb: false });

// 3. Caustics texture (animated across bridge deck from holo-emitter & ocean bounce)
const causticsTex = makeCanvasTex(256, 256, (ctx, w, h) => {
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const n1 = Math.abs(fbm(x * 0.045, y * 0.045, 3) - 0.5);
      const n2 = Math.abs(fbm(x * 0.045 + 11.3, y * 0.045 + 5.7, 3) - 0.5);
      const ridge = Math.pow(Math.max(0, 1 - (n1 + n2) * 3.4), 2.4);
      if (ridge > 0.02) {
        const c = Math.round(ridge * 255);
        ctx.fillStyle = `rgb(${Math.round(c * 0.38)}, ${Math.round(c * 0.88)}, ${c})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
}, { repeatX: 3, repeatY: 3, srgb: true });

// 4. Interior Mapping Window Texture (parallax-lit adjacent ship bays on side bulkheads)
const interiorWindowTex = makeCanvasTex(256, 256, (ctx, w, h) => {
  ctx.fillStyle = "#071019";
  ctx.fillRect(0, 0, w, h);
  // Perspective room walls
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "#10283d");
  grad.addColorStop(0.5, "#194466");
  grad.addColorStop(1, "#091826");
  ctx.fillStyle = grad;
  ctx.fillRect(22, 22, w - 44, h - 44);
  // Ceiling & floor perspective lines
  ctx.strokeStyle = "rgba(82, 228, 255, 0.45)";
  ctx.lineWidth = 2;
  ctx.strokeRect(54, 54, w - 108, h - 108);
  for (const [x1, y1, x2, y2] of [[22, 22, 54, 54], [w - 22, 22, w - 54, 54], [22, h - 22, 54, h - 54], [w - 22, h - 22, w - 54, h - 54]]) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  // Glowing console banks inside the mapped room
  ctx.fillStyle = "#4ff0ff";
  ctx.fillRect(72, 136, 42, 14);
  ctx.fillStyle = "#ffb44d";
  ctx.fillRect(142, 136, 38, 14);
}, { repeatX: 1, repeatY: 1, srgb: true });

// 5. Starfield outside viewport
const starGeo = new T.BufferGeometry();
const starCount = 650;
const starPos = new Float32Array(starCount * 3);
for (let i = 0; i < starCount; i += 1) {
  starPos[i * 3] = Math.sin(i * 12.9898) * 210;
  starPos[i * 3 + 1] = Math.cos(i * 78.233) * 120 + 18;
  starPos[i * 3 + 2] = -95 - ((i * 19.7) % 150);
}
starGeo.setAttribute("position", new T.BufferAttribute(starPos, 3));
scene.add(new T.Points(starGeo, new T.PointsMaterial({ color: 0xe6f4ff, size: 0.46 })));

// 6. Planet ZekNova: Texture Splatting + Displacement Mapping + Bioluminescent Night Veins + Atmospheric Scattering
const planetAlbedo = makeCanvasTex(1024, 512, (ctx, w, h) => {
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y += 1) {
    const lat = Math.abs(y / h - 0.5) * 2;
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4;
      const elevation = fbm(x * 0.011, y * 0.014, 5);
      const moisture = fbm(x * 0.018 + 31.2, y * 0.018 + 9.4, 4);
      const cloud = fbm(x * 0.024 + 7.1, y * 0.032 + 19.8, 3);

      let r, g, b;
      if (lat > 0.84 - elevation * 0.12) {
        // Polar ice cap splat
        r = 215; g = 232; b = 244;
      } else if (elevation < 0.48) {
        // Ocean splat (deep to shallow shelf)
        const depth = clamp((0.48 - elevation) / 0.25);
        r = lerp(28, 11, depth);
        g = lerp(115, 48, depth);
        b = lerp(155, 86, depth);
      } else {
        // Land biome splat: emerald jungle vs ochre desert vs rocky highland
        const arid = clamp((0.58 - moisture) * 2.4);
        const highland = clamp((elevation - 0.68) * 3.5);
        r = lerp(lerp(42, 178, arid), 124, highland);
        g = lerp(lerp(132, 128, arid), 116, highland);
        b = lerp(lerp(76, 72, arid), 108, highland);
      }

      // Cloud band splat
      const cloudAlpha = clamp((cloud - 0.56) * 2.2) * 0.65;
      r = lerp(r, 240, cloudAlpha);
      g = lerp(g, 248, cloudAlpha);
      b = lerp(b, 255, cloudAlpha);

      img.data[idx] = r;
      img.data[idx + 1] = g;
      img.data[idx + 2] = b;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}, { srgb: true });

const planetDisp = makeCanvasTex(512, 256, (ctx, w, h) => {
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4;
      const e = fbm(x * 0.022, y * 0.028, 4);
      const val = e < 0.48 ? 20 : Math.round(clamp((e - 0.45) * 2.2) * 255);
      img.data[idx] = img.data[idx + 1] = img.data[idx + 2] = val;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}, { srgb: false });

const planetBioEmissive = makeCanvasTex(512, 256, (ctx, w, h) => {
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, w, h);
  // Bioluminescent river/fungal veins glowing on ZekNova's surface
  for (let i = 0; i < 65; i += 1) {
    const x = hash2(i, 4.1) * w;
    const y = 40 + hash2(i, 8.7) * (h - 80);
    ctx.strokeStyle = i % 2 === 0 ? "rgba(65, 255, 210, 0.72)" : "rgba(75, 195, 255, 0.65)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 18, y - 12, x + 36, y + 6);
    ctx.stroke();
  }
}, { srgb: true });

const planet = new T.Mesh(
  new T.SphereGeometry(48, 96, 64),
  new T.MeshStandardMaterial({
    map: planetAlbedo,
    displacementMap: planetDisp,
    displacementScale: 1.45,
    bumpMap: planetDisp,
    bumpScale: 0.45,
    emissiveMap: planetBioEmissive,
    emissive: new T.Color(0x38ffd8),
    emissiveIntensity: 0.55,
    roughness: 0.76,
    metalness: 0.06,
  })
);
planet.position.set(0, -34, -74);
scene.add(planet);

// Custom Rayleigh/Mie Atmospheric Scattering Rim Shader
const atmoShader = new T.ShaderMaterial({
  uniforms: {
    uSunDir: { value: new T.Vector3(0.45, 0.65, 0.55).normalize() },
    uDayColor: { value: new T.Color(0x4be0ff) },
    uSunsetColor: { value: new T.Color(0xff9c4a) },
  },
  vertexShader: `
    varying vec3 vNormalW;
    varying vec3 vPosW;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vPosW = wp.xyz;
      vNormalW = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: `
    uniform vec3 uSunDir;
    uniform vec3 uDayColor;
    uniform vec3 uSunsetColor;
    varying vec3 vNormalW;
    varying vec3 vPosW;
    void main() {
      vec3 viewDir = normalize(cameraPosition - vPosW);
      float rim = pow(clamp(1.0 - abs(dot(viewDir, vNormalW)), 0.0, 1.0), 2.6);
      float sunAlign = clamp(dot(vNormalW, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
      vec3 col = mix(uSunsetColor, uDayColor, smoothstep(0.15, 0.85, sunAlign));
      gl_FragColor = vec4(col * (0.75 + sunAlign * 0.65), rim * 0.68);
    }
  `,
  transparent: true,
  blending: T.AdditiveBlending,
  side: T.BackSide,
  depthWrite: false,
});
const atmoRim = new T.Mesh(new T.SphereGeometry(50.2, 64, 48), atmoShader);
atmoRim.position.copy(planet.position);
scene.add(atmoRim);

// 7. Spaceship Bridge Deck with Planar Reflection RenderTarget + PBR Worn Metal
const reflectionRT = new T.WebGLRenderTarget(1024, 576, {
  minFilter: T.LinearFilter,
  magFilter: T.LinearFilter,
  format: T.RGBAFormat,
});
const reflectionCam = new T.PerspectiveCamera(42, 16 / 9, 0.1, 1000);

const deckMat = new T.MeshPhysicalMaterial({
  map: deckAlbedo,
  roughnessMap: deckRoughness,
  bumpMap: deckBump,
  bumpScale: 0.025,
  metalness: 0.78,
  roughness: 0.34,
  clearcoat: 0.35,
  clearcoatRoughness: 0.28,
});
const deck = new T.Mesh(new T.BoxGeometry(24, 0.5, 18), deckMat);
deck.position.set(0, -0.25, 0.5);
deck.receiveShadow = true;
scene.add(deck);

// Planar reflection overlay plane on the polished bridge floor
const reflectionPlaneMat = new T.MeshBasicMaterial({
  map: reflectionRT.texture,
  transparent: true,
  opacity: 0.24,
  blending: T.AdditiveBlending,
  depthWrite: false,
});
const reflectionPlane = new T.Mesh(new T.PlaneGeometry(24, 18), reflectionPlaneMat);
reflectionPlane.rotation.x = -Math.PI / 2;
reflectionPlane.position.set(0, 0.004, 0.5);
scene.add(reflectionPlane);

// Animated Caustic overlay on the bridge deck
const causticOverlay = new T.Mesh(
  new T.PlaneGeometry(18, 13),
  new T.MeshBasicMaterial({
    map: causticsTex,
    transparent: true,
    opacity: 0.26,
    blending: T.AdditiveBlending,
    depthWrite: false,
  })
);
causticOverlay.rotation.x = -Math.PI / 2;
causticOverlay.position.set(0, 0.007, -1.0);
scene.add(causticOverlay);

// 8. Decal Projection on Deck (Landing Bay stencil, hazard stripes, scuff decals)
function makeDecalTex(draw) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  draw(c.getContext("2d"), 256, 256);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
const hazardDecalTex = makeDecalTex((ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "rgba(255, 178, 48, 0.85)";
  for (let i = -h; i < w + h; i += 36) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 18, 0);
    ctx.lineTo(i - 28, h);
    ctx.lineTo(i - 46, h);
    ctx.closePath();
    ctx.fill();
  }
});
const bayStencilTex = makeDecalTex((ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = "rgba(72, 232, 255, 0.68)";
  ctx.lineWidth = 6;
  ctx.strokeRect(16, 16, w - 32, h - 32);
  ctx.fillStyle = "rgba(180, 240, 255, 0.72)";
  ctx.font = "bold 36px monospace";
  ctx.textAlign = "center";
  ctx.fillText("BAY 01", w / 2, 110);
  ctx.font = "bold 22px monospace";
  ctx.fillText("DROP READY", w / 2, 152);
});

for (const sx of [-4.2, 4.2]) {
  const hazard = new T.Mesh(
    new T.PlaneGeometry(0.42, 12.5),
    new T.MeshBasicMaterial({ map: hazardDecalTex, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 })
  );
  hazard.rotation.x = -Math.PI / 2;
  hazard.position.set(sx, 0.01, -0.8);
  scene.add(hazard);
}
const stencil = new T.Mesh(
  new T.PlaneGeometry(2.6, 1.4),
  new T.MeshBasicMaterial({ map: bayStencilTex, transparent: true, opacity: 0.65, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 })
);
stencil.rotation.x = -Math.PI / 2;
stencil.position.set(0, 0.01, 2.35);
scene.add(stencil);

// Structural Hull, Interior-Mapped Windows, & Emissive Strips
const hullMat = new T.MeshStandardMaterial({
  map: deckAlbedo,
  roughnessMap: deckRoughness,
  metalness: 0.68,
  roughness: 0.42,
});
const trimMat = new T.MeshStandardMaterial({ color: 0x111922, metalness: 0.82, roughness: 0.28 });
const cyanStripMat = new T.MeshBasicMaterial({ color: 0x42e8ff });

for (const x of [-4.45, 4.45]) {
  const strip = new T.Mesh(new T.BoxGeometry(0.08, 0.025, 13.5), cyanStripMat);
  strip.position.set(x, 0.012, -0.5);
  scene.add(strip);
}

const sill = new T.Mesh(new T.BoxGeometry(24, 0.85, 0.7), trimMat);
sill.position.set(0, 0.42, -7.6);
scene.add(sill);

const header = new T.Mesh(new T.BoxGeometry(24, 1.2, 0.9), trimMat);
header.position.set(0, 6.2, -7.6);
scene.add(header);

// Subtle clearcoat viewport glass
const viewportGlass = new T.Mesh(
  new T.PlaneGeometry(22.5, 5.1),
  new T.MeshPhysicalMaterial({
    color: 0x8ad8ff,
    transparent: true,
    opacity: 0.07,
    roughness: 0.08,
    metalness: 0.1,
    clearcoat: 1.0,
    depthWrite: false,
  })
);
viewportGlass.position.set(0, 3.35, -7.45);
scene.add(viewportGlass);

for (const x of [-9.5, -5.8, 5.8, 9.5]) {
  const rib = new T.Mesh(new T.BoxGeometry(0.55, 6.5, 0.85), hullMat);
  rib.position.set(x, 3.2, -7.5);
  rib.castShadow = true;
  scene.add(rib);
}

// Side bulkheads with Interior-Mapped Windows
for (const sx of [-11.5, 11.5]) {
  const wall = new T.Mesh(new T.BoxGeometry(0.6, 6.8, 18), hullMat);
  wall.position.set(sx, 3.2, 0.5);
  scene.add(wall);

  const intWindow = new T.Mesh(
    new T.PlaneGeometry(2.6, 1.8),
    new T.MeshBasicMaterial({ map: interiorWindowTex })
  );
  intWindow.position.set(sx > 0 ? sx - 0.32 : sx + 0.32, 2.5, -1.6);
  intWindow.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
  scene.add(intWindow);
}

for (const z of [-4.0, 0.5, 5.0]) {
  const beam = new T.Mesh(new T.BoxGeometry(23, 0.45, 0.6), trimMat);
  beam.position.set(0, 6.2, z);
  scene.add(beam);
}

// Aft bridge bulkhead (z = +9.4) with interior-mapped bay window & status strips
const aftWall = new T.Mesh(new T.BoxGeometry(23.5, 6.8, 0.6), hullMat);
aftWall.position.set(0, 3.2, 9.4);
scene.add(aftWall);

for (const ax of [-3.6, 3.6]) {
  const aftWindow = new T.Mesh(
    new T.PlaneGeometry(3.4, 2.1),
    new T.MeshBasicMaterial({ map: interiorWindowTex })
  );
  aftWindow.position.set(ax, 2.6, 9.05);
  aftWindow.rotation.y = Math.PI;
  scene.add(aftWindow);
}
const aftStrip = new T.Mesh(new T.BoxGeometry(14, 0.08, 0.08), cyanStripMat);
aftStrip.position.set(0, 4.3, 9.06);
scene.add(aftStrip);

// Central Holographic Briefing Table (Alpha-masked reticle + emissive holo-planet)
const holoBase = new T.Mesh(new T.CylinderGeometry(1.35, 1.65, 0.72, 24), trimMat);
holoBase.position.set(0, 0.36, -1.3);
holoBase.castShadow = true;
holoBase.receiveShadow = true;
scene.add(holoBase);

const holoReticleTex = makeDecalTex((ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = "#48f0ff";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 112, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([12, 10]);
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 86, 0, Math.PI * 2);
  ctx.stroke();
});
const holoRing = new T.Mesh(
  new T.PlaneGeometry(2.5, 2.5),
  new T.MeshBasicMaterial({ map: holoReticleTex, transparent: true, opacity: 0.85, side: T.DoubleSide, depthWrite: false })
);
holoRing.rotation.x = -Math.PI / 2;
holoRing.position.set(0, 0.74, -1.3);
scene.add(holoRing);

const holoPlanet = new T.Mesh(
  new T.SphereGeometry(0.32, 20, 16),
  new T.MeshBasicMaterial({ color: 0x52f2ff, wireframe: true, transparent: true, opacity: 0.68 })
);
holoPlanet.position.set(0, 1.28, -1.3);
scene.add(holoPlanet);

// 9. Bioluminescent ZekNova Flora Specimen Pod on the bridge flank
const bioPodGroup = new T.Group();
bioPodGroup.position.set(-4.3, 0, -0.6);
scene.add(bioPodGroup);
const bioBase = new T.Mesh(new T.CylinderGeometry(0.45, 0.52, 0.3, 20), trimMat);
bioBase.position.y = 0.15;
bioPodGroup.add(bioBase);
const bioGlass = new T.Mesh(
  new T.CylinderGeometry(0.38, 0.38, 1.35, 20),
  new T.MeshPhysicalMaterial({ color: 0x8ef5ff, transparent: true, opacity: 0.18, roughness: 0.08, clearcoat: 1.0, depthWrite: false })
);
bioGlass.position.y = 0.96;
bioPodGroup.add(bioGlass);
const bioFloraMat = new T.MeshStandardMaterial({
  color: 0x1e6b58,
  emissive: new T.Color(0x3affc8),
  emissiveIntensity: 1.6,
  roughness: 0.4,
});
for (let i = 0; i < 5; i += 1) {
  const stalk = new T.Mesh(new T.ConeGeometry(0.06, 0.55 + (i % 3) * 0.14, 8), bioFloraMat);
  const ang = (i / 5) * Math.PI * 2;
  stalk.position.set(Math.cos(ang) * 0.12, 0.58, Math.sin(ang) * 0.12);
  bioPodGroup.add(stalk);
}

// 10. Alpha-masked floating bridge dust motes
const moteTex = makeDecalTex((ctx, w, h) => {
  const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
  g.addColorStop(0, "rgba(180,245,255,0.95)");
  g.addColorStop(0.5, "rgba(100,220,255,0.35)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
});
const moteGeo = new T.BufferGeometry();
const motePos = new Float32Array(90 * 3);
for (let i = 0; i < 90; i += 1) {
  motePos[i * 3] = (hash2(i, 1.1) - 0.5) * 14;
  motePos[i * 3 + 1] = 0.4 + hash2(i, 3.3) * 4.2;
  motePos[i * 3 + 2] = (hash2(i, 5.5) - 0.5) * 10 - 1.5;
}
moteGeo.setAttribute("position", new T.BufferAttribute(motePos, 3));
const motes = new T.Points(
  moteGeo,
  new T.PointsMaterial({ map: moteTex, size: 0.14, transparent: true, alphaTest: 0.05, depthWrite: false, blending: T.AdditiveBlending })
);
scene.add(motes);

// 11. End Title Screen Overlay ("ZEKNOVA: Prepare The Planet")
const titleCardTex = makeDecalTex((ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
});
titleCardTex.dispose();

const titleTex = (() => {
  const c = document.createElement("canvas");
  c.width = 1280;
  c.height = 720;
  const ctx = c.getContext("2d");

  // Subtle dark cinematic backdrop
  const bg = ctx.createRadialGradient(640, 360, 80, 640, 360, 680);
  bg.addColorStop(0, "rgba(4, 11, 20, 0.72)");
  bg.addColorStop(1, "rgba(2, 6, 12, 0.94)");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1280, 720);

  // Accent divider line
  const lineGrad = ctx.createLinearGradient(340, 0, 940, 0);
  lineGrad.addColorStop(0, "rgba(66, 232, 255, 0)");
  lineGrad.addColorStop(0.5, "rgba(66, 232, 255, 0.95)");
  lineGrad.addColorStop(1, "rgba(66, 232, 255, 0)");
  ctx.fillStyle = lineGrad;
  ctx.fillRect(340, 376, 600, 3);

  // Main Title
  ctx.textAlign = "center";
  ctx.shadowColor = "rgba(66, 232, 255, 0.55)";
  ctx.shadowBlur = 24;
  ctx.fillStyle = "#eef9ff";
  ctx.font = "800 96px system-ui, -apple-system, sans-serif";
  ctx.fillText("ZEKNOVA", 640, 352);

  // Subtitle
  ctx.shadowColor = "rgba(255, 168, 72, 0.45)";
  ctx.shadowBlur = 14;
  ctx.fillStyle = "#ffbe6b";
  ctx.font = "600 34px system-ui, -apple-system, sans-serif";
  ctx.fillText("PREPARE THE PLANET", 640, 428);

  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
})();

const titleMat = new T.MeshBasicMaterial({
  map: titleTex,
  transparent: true,
  opacity: 0,
  depthTest: false,
  depthWrite: false,
});
const titleCard = new T.Mesh(new T.PlaneGeometry(1.6, 0.9), titleMat);
titleCard.position.set(0, 0, -1.15);
titleCard.renderOrder = 999;
titleCard.visible = false;
camera.add(titleCard);
scene.add(camera);

// Loaders & Cast
const ktx2 = new KTX2Loader().setTranscoderPath("/assets/vendor/basis/");
ktx2.detectSupport(renderer);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(ktx2);

const actors = {};

function attachMouthRig(root, jawColor) {
  let headBone = null;
  let headFront = null;
  root.traverse((obj) => {
    if (obj.name === "Head") headBone = obj;
    if (obj.name === "headfront") headFront = obj;
  });
  if (!headBone) return null;

  const frontLocal = new T.Vector3(0, -0.04, 0.34);
  if (headFront) {
    headBone.updateMatrixWorld(true);
    const frontWorld = new T.Vector3();
    headFront.getWorldPosition(frontWorld);
    headBone.worldToLocal(frontWorld);
    frontLocal.set(frontWorld.x, frontWorld.y - 0.085, frontWorld.z + 0.085);
  }

  const mouthGroup = new T.Group();
  mouthGroup.position.copy(frontLocal);
  headBone.add(mouthGroup);

  const cavity = new T.Mesh(
    new T.BoxGeometry(0.145, 0.06, 0.055),
    new T.MeshBasicMaterial({ color: 0x180505 })
  );
  cavity.position.set(0, 0.006, 0.015);
  mouthGroup.add(cavity);

  const jaw = new T.Mesh(
    new T.BoxGeometry(0.15, 0.046, 0.065),
    new T.MeshStandardMaterial({ color: jawColor, roughness: 0.72, metalness: 0.05 })
  );
  jaw.position.set(0, -0.02, 0.022);
  mouthGroup.add(jaw);

  return { headBone, baseHeadRotX: headBone.rotation.x, jaw, cavity, baseJawY: jaw.position.y };
}

async function loadActor(id, path, pos, rotY, scale = 1, jawColor = null) {
  const gltf = await loader.loadAsync(`/assets/models/${path}`);
  const root = gltf.scene;
  root.position.set(...pos);
  root.rotation.y = rotY;
  root.scale.setScalar(scale);
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (obj.material && "envMapIntensity" in obj.material) {
        obj.material.envMapIntensity = 1.25;
      }
    }
  });
  scene.add(root);

  const mouth = jawColor != null ? attachMouthRig(root, jawColor) : null;
  actors[id] = { root, basePos: [...pos], baseRotY: rotY, mouth };
  return actors[id];
}

export async function prepare() {
  await Promise.all([
    loadActor("captain", "captain-engineer-walk.glb", [-1.65, 0, -1.55], 0.65, 1.0, 0xc79572),
    loadActor("lieutenant", "lieutenant-astronaut.glb", [1.75, 0, -1.45], -0.68, 1.0, 0xc59270),
    loadActor("ensign", "ensign-engineer.glb", [0.05, 0, 0.65], Math.PI, 1.0, 0xc28e6b),
    loadActor("scoutDrone", "ensign-support-scout.high.glb", [1.25, 1.25, 0.85], Math.PI - 0.35, 0.78),
    loadActor("captainMech", "captain-mech-walk.high.glb", [-4.9, 0, -3.5], 0.42, 1.32),
    loadActor("lieutenantMech", "lieutenant-mech-walk.high.glb", [4.9, 0, -3.5], -0.42, 1.32),
    loadActor("companionMech", "lieutenant-companion-mech.glb", [3.3, 0, -2.4], -0.5, 0.96),
  ]);
}

const SPEECH_WINDOWS = [
  { speaker: "captain", start: 1.0, end: 9.5 },
  { speaker: "lieutenant", start: 10.2, end: 20.8 },
  { speaker: "ensign", start: 21.3, end: 26.2 },
  { speaker: "captain", start: 26.8, end: 36.2 },
  { speaker: "captain", start: 36.8, end: 43.8 },
];

const SHOTS = [
  { start: 0, end: 10, posA: [-4.6, 2.35, 4.4], posB: [-2.4, 2.0, 3.3], lookA: [0, 1.25, -3.2], lookB: [-0.3, 1.35, -2.2] },
  { start: 10, end: 21, posA: [-0.15, 1.68, 0.85], posB: [0.25, 1.66, 0.45], lookA: [1.65, 1.48, -1.4], lookB: [1.75, 1.48, -1.45] },
  { start: 21, end: 26.5, posA: [-0.95, 1.62, -1.15], posB: [-0.65, 1.6, -0.95], lookA: [0.05, 1.45, 0.65], lookB: [0.05, 1.45, 0.65] },
  { start: 26.5, end: 36.5, posA: [-0.35, 1.72, 0.75], posB: [-0.55, 1.7, 0.25], lookA: [-1.75, 1.38, -1.55], lookB: [-1.95, 1.42, -1.65] },
  { start: 36.5, end: 45, posA: [0.2, 1.85, 2.4], posB: [0, 3.1, 6.2], lookA: [0, 1.3, -2.5], lookB: [0, 0.8, -12.0] },
];

export function frame(t, width = 1280) {
  const height = Math.round((width * 9) / 16);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();

  planet.rotation.y = t * 0.015;
  holoPlanet.rotation.y = t * 0.45;
  holoRing.rotation.z = t * 0.4;
  holoRing.material.opacity = 0.66 + Math.sin(t * 3.5) * 0.16;

  // Animate caustics UV & bioluminescent pulse
  causticsTex.offset.set(t * 0.025, t * 0.018);
  bioFloraMat.emissiveIntensity = 1.35 + Math.sin(t * 2.8) * 0.4;
  motes.rotation.y = t * 0.025;

  if (actors.scoutDrone) {
    actors.scoutDrone.root.position.y = actors.scoutDrone.basePos[1] + Math.sin(t * 2.2) * 0.08;
  }

  // Lip-sync mouth movement
  const activeSpeech = SPEECH_WINDOWS.find((w) => t >= w.start && t <= w.end);
  for (const id of ["captain", "lieutenant", "ensign"]) {
    const mouth = actors[id]?.mouth;
    if (!mouth) continue;
    const speaking = activeSpeech?.speaker === id;
    if (speaking) {
      const env = Math.max(0, 0.5 + 0.35 * Math.sin(t * 17.5) + 0.25 * Math.cos(t * 29.0));
      mouth.jaw.position.y = mouth.baseJawY - env * 0.036;
      mouth.jaw.rotation.x = env * 0.38;
      mouth.cavity.scale.y = 0.45 + env * 1.15;
      mouth.headBone.rotation.x = mouth.baseHeadRotX + Math.sin(t * 4.2) * 0.04;
    } else {
      mouth.jaw.position.y = mouth.baseJawY;
      mouth.jaw.rotation.x = 0;
      mouth.cavity.scale.y = 0.08;
      mouth.headBone.rotation.x = mouth.baseHeadRotX;
    }
  }

  const shot = SHOTS.find((s) => t >= s.start && t < s.end) || SHOTS[SHOTS.length - 1];
  const u = smooth(shot.start, shot.end, t);
  const camPos = mixVec(shot.posA, shot.posB, u);
  const lookTarget = mixVec(shot.lookA, shot.lookB, u);
  camera.position.copy(camPos);
  camera.lookAt(lookTarget);

  // Planar Reflection pass (mirror camera across Y=0 deck plane)
  reflectionCam.aspect = camera.aspect;
  reflectionCam.fov = camera.fov;
  reflectionCam.updateProjectionMatrix();
  reflectionCam.position.set(camPos.x, -camPos.y, camPos.z);
  reflectionCam.lookAt(lookTarget.x, -lookTarget.y, lookTarget.z);

  reflectionPlane.visible = false;
  deck.visible = false;
  causticOverlay.visible = false;
  renderer.setRenderTarget(reflectionRT);
  renderer.render(scene, reflectionCam);
  renderer.setRenderTarget(null);
  deck.visible = true;
  reflectionPlane.visible = true;
  causticOverlay.visible = true;

  // Fade in End Title Screen ("ZEKNOVA: Prepare The Planet") from 41.0s to 45.0s
  const titleAlpha = smooth(41.0, 42.3, t);
  titleCard.visible = titleAlpha > 0.005;
  titleMat.opacity = titleAlpha;

  renderer.render(scene, camera);
  return renderer.domElement.toDataURL("image/jpeg", 0.92).split(",")[1];
}
