// Core: renderer with toon outline post-process, materials, math helpers, input, audio.
import * as THREE from "three";
export { THREE };

// ---------- math ----------
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function angDiff(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
export function turnTo(cur, target, maxStep) {
  const d = angDiff(target, cur);
  return cur + clamp(d, -maxStep, maxStep);
}
export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
function vhash(x, z) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
export function noise2(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = vhash(xi, zi), b = vhash(xi + 1, zi), c = vhash(xi, zi + 1), d = vhash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < 4; i++) { s += a * noise2(x * f, z * f); f *= 2.03; a *= 0.5; }
  return s;
}
export function distToSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
export function distToPath(px, pz, pts) {
  let d = 1e9;
  for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, distToSeg(px, pz, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
  return d;
}

// ---------- toon materials ----------
let gradTex = null;
function gradient() {
  if (gradTex) return gradTex;
  const d = new Uint8Array([80, 80, 80, 255, 150, 150, 150, 255, 220, 220, 220, 255, 255, 255, 255, 255]);
  gradTex = new THREE.DataTexture(d, 4, 1, THREE.RGBAFormat);
  gradTex.minFilter = gradTex.magFilter = THREE.NearestFilter;
  gradTex.generateMipmaps = false;
  gradTex.needsUpdate = true;
  return gradTex;
}
const matCache = new Map();
export function toon(color, o = {}) {
  const key = String(color) + "|" + (o.emissive || "") + "|" + (o.ei || "") + "|" + (o.vc ? 1 : 0) + "|" + (o.side || 0) + "|" + (o.opacity ?? "");
  if (!o.unique && matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshToonMaterial({ color, gradientMap: gradient() });
  if (o.emissive) { m.emissive = new THREE.Color(o.emissive); m.emissiveIntensity = o.ei ?? 1; }
  if (o.vc) m.vertexColors = true;
  if (o.side) m.side = o.side;
  if (o.opacity != null) { m.transparent = true; m.opacity = o.opacity; }
  if (!o.unique) matCache.set(key, m);
  return m;
}
export function basic(color, o = {}) {
  return new THREE.MeshBasicMaterial({ color, transparent: o.opacity != null, opacity: o.opacity ?? 1, depthWrite: o.depthWrite ?? true, side: o.side || THREE.FrontSide, fog: o.fog ?? true });
}

// ---------- renderer + post ----------
export const R = {};
const LAYER_GRASS = 1, LAYER_FX = 2;
export const LAYERS = { GRASS: LAYER_GRASS, FX: LAYER_FX };

const POST_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const POST_FS = `
uniform sampler2D tColor; uniform sampler2D tDepth; uniform sampler2D tNormal;
uniform vec2 res; uniform float cnear; uniform float cfar; uniform float px;
uniform float sat; uniform float sepia; uniform float bright; uniform float vign; uniform float redEdge; uniform float fade; uniform float white;
uniform vec3 inkColor;
uniform float expo; uniform float contrast; uniform vec3 lift; uniform vec3 gain; uniform float grain; uniform float time;
varying vec2 vUv;
#include <packing>
float vz(vec2 uv){ float d = texture2D(tDepth, uv).x; return -perspectiveDepthToViewZ(d, cnear, cfar); }
vec3 nrm(vec2 uv){ return texture2D(tNormal, uv).xyz * 2.0 - 1.0; }
void main(){
  vec2 o = px / res;
  float d = vz(vUv);
  float dl = vz(vUv - vec2(o.x, 0.0)), dr = vz(vUv + vec2(o.x, 0.0));
  float du = vz(vUv + vec2(0.0, o.y)), dd = vz(vUv - vec2(0.0, o.y));
  float dEdge = (abs(dl + dr - 2.0 * d) + abs(du + dd - 2.0 * d)) / max(d, 0.001);
  vec3 n = nrm(vUv);
  float nd = min(min(dot(n, nrm(vUv - vec2(o.x, 0.0))), dot(n, nrm(vUv + vec2(o.x, 0.0)))),
                 min(dot(n, nrm(vUv + vec2(0.0, o.y))), dot(n, nrm(vUv - vec2(0.0, o.y)))));
  float e = max(smoothstep(0.06, 0.16, dEdge), smoothstep(0.25, 0.55, 1.0 - nd));
  e *= 1.0 - smoothstep(55.0, 150.0, d);
  vec3 c = texture2D(tColor, vUv).rgb;
  c = mix(c, inkColor, e * 0.85);
  // grade: soft filmic shoulder, split toning (cool shadows / warm highlights), contrast around mid grey
  c *= expo;
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  float l0 = dot(c, vec3(0.299, 0.587, 0.114));
  c *= mix(lift, gain, smoothstep(0.02, 0.55, l0));
  c = max(vec3(0.0), (c - 0.18) * contrast + 0.18);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, sat);
  c = mix(c, vec3(l) * vec3(1.08, 0.95, 0.76), sepia);
  c *= bright;
  float r = length((vUv - 0.5) * vec2(1.25, 1.0)) * 1.35;
  c *= 1.0 - vign * smoothstep(0.45, 1.15, r);
  c = mix(c, vec3(0.45, 0.04, 0.03), redEdge * smoothstep(0.55, 1.1, r));
  c *= 1.0 + (fract(sin(dot(floor(vUv * res) + fract(time) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * grain;
  c = mix(c, vec3(1.0, 0.99, 0.95), white);
  c = mix(c, vec3(0.0), fade);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

export function initRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 700);
  camera.layers.enable(LAYER_GRASS);
  camera.layers.enable(LAYER_FX);
  const normalMat = new THREE.MeshNormalMaterial();
  const mkRT = (withDepth) => {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    if (withDepth) rt.depthTexture = new THREE.DepthTexture(4, 4);
    return rt;
  };
  const rt = mkRT(false), rtN = mkRT(true);
  const post = new THREE.ShaderMaterial({
    vertexShader: POST_VS, fragmentShader: POST_FS, depthTest: false, depthWrite: false,
    uniforms: {
      tColor: { value: rt.texture }, tDepth: { value: rtN.depthTexture }, tNormal: { value: rtN.texture },
      res: { value: new THREE.Vector2(4, 4) }, cnear: { value: camera.near }, cfar: { value: camera.far }, px: { value: 1 },
      sat: { value: 1 }, sepia: { value: 0 }, bright: { value: 1 }, vign: { value: 0.35 }, redEdge: { value: 0 }, fade: { value: 0 }, white: { value: 0 },
      inkColor: { value: new THREE.Color(0.07, 0.05, 0.045) },
      expo: { value: 1 }, contrast: { value: 1 }, lift: { value: new THREE.Vector3(1, 1, 1) }, gain: { value: new THREE.Vector3(1, 1, 1) }, grain: { value: 0.025 }, time: { value: 0 },
    },
  });
  const postScene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post);
  quad.frustumCulled = false;
  postScene.add(quad);
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  Object.assign(R, { renderer, scene, camera, normalMat, rt, rtN, post, postScene, postCam, clearColor: new THREE.Color(0x8a9aa8) });
  resize();
  addEventListener("resize", resize);
  return R;
}
export function resize() {
  const { renderer, camera, rt, rtN, post } = R;
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const pr = renderer.getPixelRatio();
  const W = Math.floor(w * pr), H = Math.floor(h * pr);
  rt.setSize(W, H); rtN.setSize(W, H);
  post.uniforms.res.value.set(W, H);
  post.uniforms.px.value = Math.max(1, Math.round(H / 560));
}
export function render() {
  const { renderer, scene, camera, rt, rtN, normalMat, post, postScene, postCam } = R;
  // normals pass (only solid geometry on layer 0)
  camera.layers.set(0);
  const fog = scene.fog;
  scene.fog = null;
  scene.overrideMaterial = normalMat;
  renderer.setRenderTarget(rtN);
  renderer.setClearColor(0x000000, 1);
  renderer.clear();
  renderer.render(scene, camera);
  scene.overrideMaterial = null;
  scene.fog = fog;
  camera.layers.enable(LAYER_GRASS);
  camera.layers.enable(LAYER_FX);
  // colour pass
  renderer.shadowMap.needsUpdate = true;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(R.clearColor, 1);
  renderer.clear();
  renderer.render(scene, camera);
  // composite
  renderer.setRenderTarget(null);
  renderer.clear();
  post.uniforms.cnear.value = camera.near;
  post.uniforms.cfar.value = camera.far;
  renderer.render(postScene, postCam);
}

// ---------- input ----------
export const input = {
  keys: new Set(), pressed: new Set(), device: "kb", move: { x: 0, y: 0 }, look: { x: 0, y: 0 }, wheel: 0,
  last: "kb", // UI-CH (D-160 R1): the device the on-screen prompts follow - "kb" | "pad" | "touch"
  locked: false, touch: { active: false, stick: { x: 0, y: 0 }, buttons: new Set(), look: { x: 0, y: 0 }, lastT: -1e9 }, pad: { prev: [] },
  wantPointerLock: false,
};
const KEYMAP = {
  KeyW: "up", ArrowUp: "up", KeyS: "down", ArrowDown: "down", KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right",
  KeyJ: "attack", Space: "attack", KeyK: "roll", ShiftLeft: "roll", ShiftRight: "roll", KeyE: "interact", Enter: "confirm",
  Escape: "menu", Tab: "menu", KeyQ: "lock", KeyF: "lock", KeyM: "music", KeyL: "summon",
};
// ---------- UI-CH (D-160): the last-used device drives every prompt ----------
const lastHooks = [];
export const onLastChange = (f) => lastHooks.push(f);
export function setLast(d) {
  if (input.last === d) return;
  input.last = d;
  input.touch.active = d === "touch";
  const tb = document.getElementById("touch");
  if (tb) tb.classList.toggle("hidden", d !== "touch"); // R6: the touch strip shows only while touch is the device
  for (const f of lastHooks) { try { f(d); } catch (err) { console.error(err); } }
}
// R5: mouse events within 800 ms of a touch are the browser's copies of that touch
export const fakeMouse = () => performance.now() - input.touch.lastT < 800;
function touched() { input.touch.lastT = performance.now(); setLast("touch"); }
let mmAcc = 0, mmT = 0;
export function initInput(canvas) {
  addEventListener("touchstart", touched, { passive: true, capture: true });
  addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") touched(); }, { capture: true });
  addEventListener("mousemove", (e) => { // R2: 16 px of real mouse travel inside 0.25 s (pointer lock: movementX/Y)
    if (fakeMouse() || input.last === "kb") return;
    const now = performance.now();
    if (now - mmT > 250) mmAcc = 0;
    mmT = now; mmAcc += Math.hypot(e.movementX || 0, e.movementY || 0);
    if (mmAcc >= 16) { mmAcc = 0; setLast("kb"); }
  });
  addEventListener("keydown", (e) => {
    const a = KEYMAP[e.code];
    if (!a) return;
    e.preventDefault();
    input.device = "kb"; setLast("kb");
    if (!input.keys.has(a)) {
      input.pressed.add(a);
      if (a === "attack" || a === "interact") input.pressed.add("confirm");
    }
    input.keys.add(a);
  });
  addEventListener("keyup", (e) => { const a = KEYMAP[e.code]; if (a) input.keys.delete(a); });
  addEventListener("blur", () => input.keys.clear());
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  document.addEventListener("pointerlockchange", () => { input.locked = document.pointerLockElement === canvas; });
  canvas.addEventListener("mousedown", (e) => {
    if (fakeMouse()) return; // R5 (was: one touch turned the mouse off for good)
    input.device = "kb"; setLast("kb");
    if (!input.locked) {
      input.pressed.add("confirm");
      if (input.wantPointerLock) { try { canvas.requestPointerLock(); } catch { /* ignore */ } }
      return;
    }
    if (e.button === 0) { input.pressed.add("attack"); input.pressed.add("confirm"); }
    if (e.button === 2) input.pressed.add("roll");
    if (e.button === 1) input.pressed.add("lock");
  });
  addEventListener("mousemove", (e) => {
    if (!input.locked) { if ((e.buttons & 2) || ((e.buttons & 1) && input.wantPointerLock)) { input.look.x += e.movementX; input.look.y += e.movementY; } return; }
    input.look.x += e.movementX;
    input.look.y += e.movementY;
  });
  canvas.addEventListener("wheel", (e) => { input.wheel += Math.sign(e.deltaY); }, { passive: true });
}
const PAD = { 0: "attack", 1: "roll", 2: "interact", 3: "interact", 4: "lock", 5: "lock", 7: "summon", 8: "menu", 9: "menu", 12: "up", 13: "down", 14: "left", 15: "right" };
let padLook = { x: 0, y: 0 };
// every connected pad counts (some systems list a phantom device first); buttons are OR-ed, the strongest stick wins
function pollPad() {
  padLook = { x: 0, y: 0 };
  const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter((x) => x && x.connected !== false) : [];
  if (!pads.length) { input.pad.prev = []; return null; }
  const now = [];
  let x = 0, y = 0, rx = 0, ry = 0;
  for (const p of pads) {
    p.buttons.forEach((b, i) => { if (b.pressed || b.value > 0.5) now[i] = true; });
    const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
    if (Math.hypot(ax, ay) > Math.hypot(x, y)) { x = ax; y = ay; }
    const bx = p.axes[2] || 0, by = p.axes[3] || 0;
    if (Math.hypot(bx, by) > Math.hypot(rx, ry)) { rx = bx; ry = by; }
    // older DirectInput pads report the d-pad as one "hat" axis instead of buttons 12-15
    if (p.mapping !== "standard" && p.axes.length > 9) {
      const h = p.axes[9];
      if (h > -1.1 && h < 1.1 && Math.abs(h - 3.28571) > 0.1) {
        if (Math.abs(h + 1) < 0.15 || Math.abs(h - 1) < 0.15 || Math.abs(h + 0.71) < 0.15) now[12] = true;
        if (Math.abs(h + 0.43) < 0.15 || Math.abs(h + 0.71) < 0.15 || Math.abs(h + 0.14) < 0.15) now[15] = true;
        if (Math.abs(h - 0.14) < 0.15 || Math.abs(h + 0.14) < 0.15 || Math.abs(h - 0.43) < 0.15) now[13] = true;
        if (Math.abs(h - 0.71) < 0.15 || Math.abs(h - 0.43) < 0.15 || Math.abs(h - 1) < 0.15) now[14] = true;
      }
    }
  }
  for (const [i, a] of Object.entries(PAD)) {
    if (now[i] && !input.pad.prev[i]) {
      input.pressed.add(a);
      input.device = "pad";
      if (a === "attack" || a === "interact") input.pressed.add("confirm");
    }
  }
  // R3: a new press of any button (triggers too) or a stick past 0.5 makes the pad the prompt device
  if (now.some((b, i) => b && !input.pad.prev[i])) setLast("pad");
  else {
    // D-161 (가): only the moment a stick crosses 0.5 counts, so a stick held over 0.5 does not flip the prompts back on every key repeat
    let st = 0;
    for (const p of pads) st = Math.max(st, Math.hypot(p.axes[0] || 0, p.axes[1] || 0), p.mapping === "standard" ? Math.hypot(p.axes[2] || 0, p.axes[3] || 0) : 0);
    if (st >= 0.5 && !(input.pad.stickWas >= 0.5)) setLast("pad");
    input.pad.stickWas = st;
  }
  input.pad.prev = now;
  if (Math.hypot(x, y) < 0.2) { x = 0; y = 0; } else input.device = "pad";
  // the d-pad walks too (y is screen-down here; updateInput flips it)
  if (now[14]) x = -1; if (now[15]) x = 1; if (now[12]) y = -1; if (now[13]) y = 1;
  if (Math.hypot(rx, ry) > 0.18) padLook = { x: rx, y: ry };
  return { x, y };
}
export function updateInput(dt) {
  let x = 0, y = 0;
  if (input.keys.has("left")) x -= 1;
  if (input.keys.has("right")) x += 1;
  if (input.keys.has("up")) y += 1;
  if (input.keys.has("down")) y -= 1;
  const pv = pollPad();
  if (pv && (pv.x || pv.y)) { x = pv.x; y = -pv.y; }
  if (input.touch.active && (input.touch.stick.x || input.touch.stick.y)) { x = input.touch.stick.x; y = -input.touch.stick.y; }
  const l = Math.hypot(x, y);
  input.move = l > 1 ? { x: x / l, y: y / l } : { x, y };
  input.look.x += padLook.x * 900 * dt + input.touch.look.x;
  input.look.y += padLook.y * 600 * dt + input.touch.look.y;
  input.touch.look.x = 0; input.touch.look.y = 0;
  for (const b of input.touch.buttons) input.pressed.add(b);
  input.touch.buttons.clear();
}
export const wasPressed = (a) => input.pressed.has(a);
export function endFrameInput() { input.pressed.clear(); input.look.x = 0; input.look.y = 0; input.wheel = 0; }

// ---------- audio ----------
// AU-2 V2 port (D-176 5, D-181; the V1 engine block, only the pan input differs): five buses -> master -> limiter -> out. audio.bgmGain / audio.sfxGain keep their names (the event code
// uses them directly) and are the music / effects buses; audio.voxGain is the voice bus (AU-4b moves the event voices onto it).
export const audio = {
  ctx: null, buffers: {}, bgmGain: null, sfxGain: null, ambGain: null, uiGain: null, voxGain: null, master: null, limiter: null,
  current: null, currentName: null,
  bgmVol: 0.55, sfxVol: 0.45, ambVol: 0.5, // V1/V3 0.55; V2 0.45 (AU-2 V2 r1: gate boss 60 s at 0.55 = I -17.05 TP -0.68, at 0.45 = -17.72 TP -1.04; D-176 (na) V2 set apart)
  uiVol: 0.5, voxVol: 1.0, bgmOn: localStorage.getItem("ashen-bgm-off") !== "1",
};
const BGM = ["title", "village", "dungeon", "forest", "tomb", "boss", "truth", "end_a", "end_b", "end_c"];
// every base name; name_2 / name_3 load too when the file exists (rotation, 7.3)
const SFX = ["swing", "swing_mace", "hit", "clang", "die", "hurt", "levelup", "heal", "pickup", "pickup_herb", "bolt", "curse_bolt", "roar",
  "whistle", "kneel", "door", "step", "ui", "sting", "human_fall", "beast_fall", "hero_down", "fisher_struggle",
  "bear_bellow", "bear_huff", "bear_jawpop", "bear_moan", "wolf_growl", "wolf_howl", "wolf_snarl", "wolf_yelp", "dog_bark", "dog_snarl", "dog_whine",
  "chief_grunt", "chief_war_cry", "witch_chant", "witch_shriek",
  "hero_breath_low", "hero_breath_post", "hero_eff_atk", "hero_eff_cast", "hero_eff_hurt", "hero_eff_hurt_big", "hero_eff_roll", "hero_pickup_breath", "hero_wake",
  "step_dirt_1", "step_dirt_2", "step_dirt_3", "step_grass_1", "step_grass_2", "step_grass_3", "step_stone_1", "step_stone_2", "step_stone_3",
  "step_water_1", "step_water_2", "step_water_3", "step_wood_1", "step_wood_2", "step_wood_3"];
const ROT = ["swing", "hit", "hero_eff_atk", "hero_eff_hurt"]; // names with _2/_3 siblings
const PITCH = /^(swing|hit|step_|clang|bolt|gw_beam|gw_hit|gw_missile|cheol_impact)/; // +-3 % only these (7.3)
const UI_SFX = new Set(["ui"]);
const BIG = new Set(["sting", "gw_explosion", "gw_core_burst", "gw_body_fall", "roar", "bear_bellow", "chief_war_cry", "witch_shriek"]); // music -3 dB 0.3 s
const MAX_SAME = 3, MAX_ALL = 24;
const playing = []; // { name, src, g, vol, t }
window.__sndLog = [];
function sndLog(e) { const L = window.__sndLog; L.push(e); if (L.length > 2000) L.splice(0, L.length - 2000); }

function makeImpulse(ctx, secs) {
  const n = Math.max(1, Math.floor(ctx.sampleRate * secs)), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3); }
  return b;
}

export async function initAudio() {
  if (audio.ctx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = (audio.ctx = new AC());
  audio.limiter = ctx.createDynamicsCompressor();
  const L = audio.limiter; L.threshold.value = -3; L.ratio.value = 20; L.attack.value = 0.002; L.release.value = 0.12; L.knee.value = 0;
  L.connect(ctx.destination);
  audio.master = ctx.createGain(); audio.master.connect(L);
  // music: bgmGain (on/off + volume) -> musDuck (voice / big-event ducks) -> master
  audio.musDuck = ctx.createGain(); audio.musDuck.connect(audio.master);
  audio.bgmGain = ctx.createGain(); audio.bgmGain.gain.value = audio.bgmOn ? audio.bgmVol : 0; audio.bgmGain.connect(audio.musDuck);
  audio.ambDuck = ctx.createGain(); audio.ambDuck.connect(audio.master);
  audio.ambGain = ctx.createGain(); audio.ambGain.gain.value = audio.ambVol; audio.ambGain.connect(audio.ambDuck);
  audio.sfxGain = ctx.createGain(); audio.sfxGain.gain.value = audio.sfxVol; audio.sfxGain.connect(audio.master);
  audio.uiGain = ctx.createGain(); audio.uiGain.gain.value = audio.uiVol; audio.uiGain.connect(audio.master);
  audio.voxGain = ctx.createGain(); audio.voxGain.gain.value = audio.voxVol; audio.voxGain.connect(audio.master);
  // room reverb: a send from the effects and voice buses
  audio.verb = ctx.createConvolver(); audio.verbSend = ctx.createGain(); audio.verbSend.gain.value = 0;
  audio.verb.buffer = makeImpulse(ctx, 1.0); audio.verbSend.connect(audio.verb); audio.verb.connect(audio.master);
  audio.sfxGain.connect(audio.verbSend); audio.voxGain.connect(audio.verbSend);
  const load = async (path) => {
    try {
      const r = await fetch(path);
      if (!r.ok) return null;
      return await ctx.decodeAudioData(await r.arrayBuffer());
    } catch { return null; }
  };
  await Promise.all([
    ...SFX.map(async (n) => { audio.buffers["sfx_" + n] = await load(`assets/sfx/${n}.mp3`); }),
    ...ROT.flatMap((n) => [2, 3].map(async (k) => { const b = await load(`assets/sfx/${n}_${k}.mp3`); if (b) audio.buffers[`sfx_${n}_${k}`] = b; })),
    ...BGM.map(async (n) => { audio.buffers["bgm_" + n] = await load(`assets/bgm/${n}.mp3`); }),
  ]);
  if (audio.pendingBgm) playBgm(audio.pendingBgm);
}

// room reverb (7.3): send amount and tail seconds; the impulse is rebuilt only when the length changes
let verbLen = 1.0;
export function setReverb(amount, secs) {
  if (!audio.ctx) return;
  if (Math.abs(secs - verbLen) > 0.05) { verbLen = secs; audio.verb.buffer = makeImpulse(audio.ctx, secs); }
  audio.verbSend.gain.setTargetAtTime(amount, audio.ctx.currentTime, 0.2);
}
// a dip of `db` on a duck gain: down in `att`, held `hold`, back in `rel` (several dips overlap: the deepest wins while it lasts)
const dips = new Map();
export function duck(node, db, att, hold, rel, key = "x") {
  if (!audio.ctx || !node) return;
  const t = audio.ctx.currentTime, list = dips.get(node) || [];
  list.push({ v: Math.pow(10, db / 20), t0: t, t1: t + att + hold, key });
  dips.set(node, list.filter((d) => d.t1 > t - 1));
  const p = node.gain; p.cancelScheduledValues(t); p.setValueAtTime(p.value, t);
  const deepest = list.filter((d) => d.t1 > t).reduce((m, d) => Math.min(m, d.v), 1);
  p.linearRampToValueAtTime(deepest, t + att);
  const end = Math.max(...list.filter((d) => d.t1 > t).map((d) => d.t1), t + att);
  p.setValueAtTime(deepest, end); p.linearRampToValueAtTime(1, end + rel);
}
// voice on: music -6 dB, ambience -4 dB (0.15 s down, 0.4 s back), for `secs`
export function duckForVoice(secs) { duck(audio.musDuck, -2, 0.15, secs, 0.4, "vox"); /* D-181 2: music -6 -> -2 dB */ duck(audio.ambDuck, -4, 0.15, secs, 0.4, "vox"); }

function pick(name) {
  if (!ROT.includes(name)) return name;
  const opts = [name, name + "_2", name + "_3"].filter((n) => audio.buffers["sfx_" + n]);
  if (opts.length < 2) return name;
  const last = pick.last[name];
  const c = opts.filter((n) => n !== last);
  const n = c[Math.floor(Math.random() * c.length)];
  pick.last[name] = n; return n;
}
pick.last = {};

// sfx(name, vol, rate, x): x = stereo pan -1..1 (optional, V2). Same signature as before for old callers.
export function sfx(name, vol = 1, rate = 1, x) {
  if (!audio.ctx) return;
  const real = pick(name);
  const b = audio.buffers["sfx_" + real];
  if (!b) return;
  const ctx = audio.ctx, t = ctx.currentTime;
  // voice limits: 3 of one name, 24 in all - stop the oldest quietest first
  const same = playing.filter((p) => p.base === name);
  const cut = (p) => { try { p.g.gain.setTargetAtTime(0, t, 0.01); p.src.stop(t + 0.05); } catch { /* gone */ } p.cut = true; };
  if (same.length >= MAX_SAME) cut(same.sort((a, b2) => a.vol - b2.vol || a.t - b2.t)[0]);
  const live = playing.filter((p) => !p.cut);
  if (live.length >= MAX_ALL) cut(live.sort((a, b2) => a.vol - b2.vol || a.t - b2.t)[0]);
  const s = ctx.createBufferSource();
  s.buffer = b;
  const pr = PITCH.test(real) ? 0.97 + Math.random() * 0.06 : 1;
  s.playbackRate.value = rate * pr;
  const g = ctx.createGain(); g.gain.value = vol;
  let pan = 0;
  s.connect(g);
  if (x != null && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner(); pan = Math.max(-0.6, Math.min(0.6, x)); p.pan.value = pan; // V2: x is the pan itself (-1..1, from a 3D position by the caller)
    g.connect(p); p.connect(UI_SFX.has(name) ? audio.uiGain : audio.sfxGain);
  } else g.connect(UI_SFX.has(name) ? audio.uiGain : audio.sfxGain);
  const rec = { base: name, src: s, g, vol, t };
  playing.push(rec);
  s.onended = () => { const i = playing.indexOf(rec); if (i >= 0) playing.splice(i, 1); };
  s.start();
  if (BIG.has(name)) duck(audio.musDuck, -3, 0.05, 0.3, 0.3, "big");
  sndLog({ t: +t.toFixed(3), real: +(performance.now() / 1000).toFixed(3), name: real, bus: UI_SFX.has(name) ? "ui" : "sfx", vol: +vol.toFixed(3), rate: +(rate * pr).toFixed(3), pan: +pan.toFixed(2) });
}

// background music: a looped track crossfades its last 1.5 s into its own start (equal power), unless it is short
const XF = 1.5;
function startTrack(b, t, fadeIn, inCurve) {
  const ctx = audio.ctx, src = ctx.createBufferSource(), gain = ctx.createGain();
  const fader = ctx.createGain(); // D-174: room-change fades only on this node; the lap crossfade curves live on gain
  src.buffer = b; src.connect(gain); gain.connect(fader); fader.connect(audio.bgmGain);
  const tr = { src, gain, fader, b, timer: 0 };
  if (b.duration < XF * 4) { src.loop = true; gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(1, t + fadeIn); src.start(t); return tr; }
  // D-171 8: many tracks end on a fade into 1-2 s of near-silence; the loop runs from the first to the last audible sample (-50 dB)
  if (b._end == null) { // D-173 8-가: 50 ms windows, RMS >= -50 dBFS (one stray sample no longer counts)
    const chs = []; for (let c = 0; c < b.numberOfChannels; c++) chs.push(b.getChannelData(c));
    const n = Math.round(b.sampleRate * 0.05), thr = Math.pow(10, -50 / 20), nw = Math.floor(b.length / n);
    const rms = (k) => { let s = 0; for (const d of chs) for (let i = k * n; i < (k + 1) * n; i++) s += d[i] * d[i]; return Math.sqrt(s / (n * chs.length)); };
    let e = nw - 1, s = 0; while (e > 0 && rms(e) < thr) e--; while (s < e && rms(s) < thr) s++;
    b._head = (s * n) / b.sampleRate; b._end = Math.min(b.duration, ((e + 1) * n) / b.sampleRate);
  }
  const head = inCurve ? b._head : 0, span = b._end - head;
  if (inCurve) gain.gain.setValueCurveAtTime(inCurve, t, XF);
  else if (fadeIn > 0) { gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(1, t + fadeIn); } else gain.gain.setValueAtTime(1, t);
  src.start(t, head); src.stop(t + span + 0.05);
  const next = t + span - XF;
  // equal-power out over XF; the next lap starts with the matching in
  const N = 16;
  const outC = new Float32Array(N), inC = new Float32Array(N);
  for (let i = 0; i < N; i++) { const k = i / (N - 1); outC[i] = Math.cos(k * Math.PI / 2); inC[i] = Math.sin(k * Math.PI / 2); }
  gain.gain.setValueCurveAtTime(outC, next, XF);
  tr.timer = setTimeout(() => {
    if (audio.current !== tr) return;
    const lap = startTrack(b, next, 0, inC); lap.prev = tr; tr.prev = null;
    audio.current = lap;
  }, Math.max(0, (next - ctx.currentTime - 2.5) * 1000)); // D-171 8: book the next lap 2.5 s early (late timers in hidden tabs)
  return tr;
}
export function playBgm(name, fade = 1.2) {
  if (!audio.ctx) { audio.pendingBgm = name; return; }
  if (audio.currentName === name) return;
  const b = audio.buffers["bgm_" + name];
  const t = audio.ctx.currentTime;
  if (audio.current) {
    // D-173 8-나: the next lap is booked 2.5 s early and becomes audio.current before it sounds - fade the lap still playing (prev) too
    for (const old of [audio.current, audio.current.prev]) {
      if (!old) continue;
      clearTimeout(old.timer);
      const p = old.fader.gain; // D-174: no other automation on the fader, so the ramp starts from the value now
      try { p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); p.linearRampToValueAtTime(0, t + fade); } catch { p.value = 0; }
      try { old.src.stop(t + fade + 0.05); } catch { /* already stopped */ }
    }
  }
  audio.currentName = name;
  if (!b) { audio.current = null; return; }
  audio.current = startTrack(b, t, fade);
  sndLog({ t: +t.toFixed(3), real: +(performance.now() / 1000).toFixed(3), name: "bgm_" + name, bus: "bgm", vol: 1, rate: 1, pan: 0 });
}

// background music on/off, remembered between visits
export function setBgmOn(on) {
  audio.bgmOn = on;
  localStorage.setItem("ashen-bgm-off", on ? "0" : "1");
  if (audio.bgmGain) {
    const t = audio.ctx.currentTime;
    audio.bgmGain.gain.cancelScheduledValues(t);
    audio.bgmGain.gain.setTargetAtTime(on ? audio.bgmVol : 0, t, 0.08);
  }
}
// AU-2 V2: the event stops the area music outright (it plays its own tunes); stops the lap playing, the lap booked next and its timer
export function stopBgm(fade = 0) {
  if (!audio.ctx || !audio.current) { audio.current = null; return; }
  const t = audio.ctx.currentTime;
  for (const old of [audio.current, audio.current.prev]) {
    if (!old) continue;
    clearTimeout(old.timer);
    const p = old.fader.gain;
    try { p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); p.linearRampToValueAtTime(0, t + Math.max(0.02, fade)); } catch { p.value = 0; }
    try { old.src.stop(t + Math.max(0.02, fade) + 0.05); } catch { /* already stopped */ }
  }
  audio.current = null;
}
