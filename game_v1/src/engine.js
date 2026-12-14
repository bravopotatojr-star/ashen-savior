// Core helpers: screen, isometric projection, assets, input, audio, pixel text.

export const W = 340, H = 255;
export const N = 10;            // design grid: room map strings are N x N chars
export const RS = 3;            // room scale: every map char becomes an RS x RS block of tiles
export const ROOM_N = N * RS;   // tiles per room side (30); a built room carries its own size in room.n
// screen position (toScreen units) of the room's top corner; all room corners land at positive coordinates
export const OX = ROOM_N * 16 + 32, OY = 48;
export const TOPBAR = 18;

// tiles per side of a built room (or of a room definition)
export function roomSize(room) { return (room && (room.n || (room.def && room.def.n))) || ROOM_N; }
// screen-space (toScreen units) bounding box of the room diamond
export function roomBounds(room) {
  const n = roomSize(room);
  return { x0: OX - n * 16, y0: OY, x1: OX + n * 16, y1: OY + n * 16 };
}

// ---------- isometric projection ----------
export function toScreen(wx, wy) {
  return { x: OX + (wx - wy) * 16, y: OY + (wx + wy) * 8 };
}
export function screenVecToWorld(sx, sy) {
  return { x: sx / 32 + sy / 16, y: sy / 16 - sx / 32 };
}
export function screenToWorld(sx, sy) {
  return screenVecToWorld(sx - OX, sy - OY);
}
export function worldVecToScreen(x, y) {
  return { x: (x - y) * 16, y: (x + y) * 8 };
}
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export function norm(x, y) {
  const l = Math.hypot(x, y);
  return l > 1e-6 ? { x: x / l, y: y / l } : { x: 0, y: 0 };
}
export function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return Math.abs(h ^ (h >>> 16));
}

// ---------- assets ----------
export const IMG = { spr: {}, prop: {}, tile: {}, cg: {} };
export const FLASH = {};   // white silhouettes for hit flashes
export const GRAY = {};    // grayscale copies (withered herb etc.)

function loadImage(src) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error("image " + src));
    im.src = src;
  });
}

// ---------- high-resolution images ----------
// Art is stored at k times its logical size. A hi-res image reports its logical size through
// .width/.height (so all layout code keeps working in logical pixels), and drawImage draws the
// full-resolution bitmap at that logical size.
export function markHires(im, k) {
  const nw = im.naturalWidth || im.width, nh = im.naturalHeight || im.height;
  im.__k = k; im.__nw = nw; im.__nh = nh;
  Object.defineProperty(im, "width", { get: () => nw / k, configurable: true });
  Object.defineProperty(im, "height", { get: () => nh / k, configurable: true });
  return im;
}
const _drawImage = CanvasRenderingContext2D.prototype.drawImage;
CanvasRenderingContext2D.prototype.drawImage = function (im, ...a) {
  const k = im && im.__k;
  if (!k) return _drawImage.call(this, im, ...a);
  if (a.length === 2) return _drawImage.call(this, im, 0, 0, im.__nw, im.__nh, a[0], a[1], im.__nw / k, im.__nh / k);
  if (a.length === 4) return _drawImage.call(this, im, 0, 0, im.__nw, im.__nh, a[0], a[1], a[2], a[3]);
  return _drawImage.call(this, im, a[0] * k, a[1] * k, a[2] * k, a[3] * k, a[4], a[5], a[6], a[7]);
};
// ---------- easing (WP-02): u in 0..1 ----------
export const EASE = {
  linear: (u) => u,
  in: (u) => u * u,
  out: (u) => 1 - (1 - u) * (1 - u),
  inOut: (u) => u * u * (3 - 2 * u),
  outCubic: (u) => 1 - Math.pow(1 - u, 3),
  // overshoots a little, then settles
  outBack: (u) => { const c = 1.6; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); },
};
// 0 -> 1 -> 0 bump over u in 0..1 (ease-out attack, ease-in-out settle)
export function easeBump(u) {
  u = Math.max(0, Math.min(1, u));
  return u < 0.3 ? EASE.out(u / 0.3) : 1 - EASE.inOut((u - 0.3) / 0.7);
}

// Draw im into (x, y, w, h) with the upper body lifted by `lift` px (idle breathing):
// head band [0, c1] moves up rigidly, chest band [c1, c2] stretches to close the gap, legs stay put.
// c1/c2 are fractions of the image height from the top. Bands are cut on whole logical rows.
export function drawLifted(g, im, x, y, w, h, lift, c1 = 0.3, c2 = 0.58) {
  if (!lift) return g.drawImage(im, x, y, w, h);
  const ih = im.height, iw = im.width, s = h / ih;
  const r1 = Math.round(ih * c1), r2 = Math.max(r1 + 1, Math.round(ih * c2));
  g.drawImage(im, 0, r2, iw, ih - r2, x, y + r2 * s, w, h - r2 * s);
  g.drawImage(im, 0, r1, iw, r2 - r1, x, y + r1 * s - lift, w, (r2 - r1) * s + lift);
  g.drawImage(im, 0, 0, iw, r1, x, y - lift, w, r1 * s);
}

// a full-resolution copy of a (possibly hi-res) image as a canvas, plus its scale
function rawCopy(im) {
  const k = im.__k || 1, c = makeCanvas(im.__nw || im.width, im.__nh || im.height), g = c.getContext("2d");
  _drawImage.call(g, im, 0, 0);
  return { c, g, k };
}

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}

function silhouette(im, rgb) {
  const { c, g, k } = rawCopy(im);
  const d = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) {
    if (d.data[i + 3] > 0) { d.data[i] = rgb[0]; d.data[i + 1] = rgb[1]; d.data[i + 2] = rgb[2]; }
  }
  g.putImageData(d, 0, 0);
  return k > 1 ? markHires(c, k) : c;
}

function grayscale(im) {
  const { c, g, k } = rawCopy(im);
  const d = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) {
    const l = d.data[i] * 0.3 + d.data[i + 1] * 0.55 + d.data[i + 2] * 0.15;
    d.data[i] = l * 0.95 + 12; d.data[i + 1] = l * 0.85 + 6; d.data[i + 2] = l * 0.7;
  }
  g.putImageData(d, 0, 0);
  return k > 1 ? markHires(c, k) : c;
}

// The hero wakes empty-handed: cut the greatsword out of the armed sprites,
// and reuse the cut-out as the sword lying in the ruins.
function deriveSword() {
  const cut = (src, rows) => {
    const c = makeCanvas(src.width, src.height), g = c.getContext("2d");
    g.drawImage(src, 0, 0);
    for (const [y0, y1, x1] of rows) g.clearRect(0, y0, x1 + 1, y1 - y0 + 1);
    return c;
  };
  const gs = IMG.spr.hero_gs, gb = IMG.spr.hero_gs_back;
  if (gs && gb) {
    IMG.spr.hero_none = cut(gs, [[19, 22, 3], [23, 25, 5], [26, 27, 3]]);
    IMG.spr.hero_none_back = cut(gb, [[20, 23, 3], [24, 25, 3], [26, 27, 2]]);
  }
  // hi-res art: the greatsword image itself, upside down with the point buried, stands in the ash
  const w = IMG.spr.wpn_gs;
  if (w && w.__k) {
    const nw = w.__nw, nh = w.__nh, bury = Math.round(nh * 0.18);
    const c = makeCanvas(nw, nh - bury), g = c.getContext("2d");
    g.translate(0, nh); g.scale(1, -1); // point down; the canvas clips the buried tip
    g.drawImage(w, 0, 0, nw, nh);
    IMG.prop.sword = markHires(c, nh / 32);
    return;
  }
  // the greatsword standing in the ash, point buried: dark steel, red veins
  const art = [
    "....o....",
    "...oKo...",
    "....k....",
    "....k....",
    ".kkkKkkk.",
    "kKKkRkKKk",
    "..kSRSk..",
    "..kSsSk..",
    "..kSRSk..",
    "..kSsRk..",
    "..kSRSk..",
    "..kRsSk..",
    "..kSRSk..",
    "..kSsSk..",
    "..kSRSk..",
    "..kSsSk..",
    "..kSRSk..",
    "..kSsSk..",
    "..kSsSk..",
    ".aaSsSaa.",
    "aaaakaaaa",
  ];
  const col = { k: "#141012", K: "#4a4048", o: "#3a1c18", S: "#5c5a62", s: "#8a8892", R: "#9c2a1e", a: "#2a2420" };
  const b = makeCanvas(9, art.length), bg = b.getContext("2d");
  art.forEach((row, y) => [...row].forEach((ch, x) => { if (col[ch]) { bg.fillStyle = col[ch]; bg.fillRect(x, y, 1, 1); } }));
  IMG.prop.sword = b;
}

export async function loadAssets(onProgress) {
  const man = await (await fetch("assets/img/manifest.json")).json();
  const jobs = [];
  for (const kind of ["spr", "prop", "tile", "cg"]) {
    for (const name of Object.keys(man[kind])) jobs.push([kind, name]);
  }
  let done = 0;
  await Promise.all(jobs.map(async ([kind, name]) => {
    const im = await loadImage(`assets/img/${kind}/${name}.png`);
    const k = man[kind][name].k;
    IMG[kind][name] = k > 1 ? markHires(im, k) : im;
    done++;
    onProgress && onProgress(done / jobs.length);
  }));
  deriveSword();
  for (const name of Object.keys(IMG.spr)) FLASH[name] = silhouette(IMG.spr[name], [255, 255, 255]);
  for (const name of ["gateknight", "bear"]) FLASH[name + "_red"] = silhouette(IMG.spr[name], [200, 40, 30]);
  GRAY.herb = grayscale(IMG.prop.herb);
  GRAY.smithy = grayscale(IMG.prop.smithy);
}

// ---------- pixel text (digits / LV only) ----------
const GLYPH = {
  L: ["1..", "1..", "1..", "1..", "111"], E: ["111", "1..", "11.", "1..", "111"], V: ["1.1", "1.1", "1.1", "1.1", ".1."],
  "0": ["111", "1.1", "1.1", "1.1", "111"], "1": [".1.", "11.", ".1.", ".1.", "111"],
  "2": ["111", "..1", "111", "1..", "111"], "3": ["111", "..1", ".11", "..1", "111"],
  "4": ["1.1", "1.1", "111", "..1", "..1"], "5": ["111", "1..", "111", "..1", "111"],
  "6": ["111", "1..", "111", "1.1", "111"], "7": ["111", "..1", ".1.", ".1.", ".1."],
  "8": ["111", "1.1", "111", "1.1", "111"], "9": ["111", "1.1", "111", "..1", "111"],
  " ": ["...", "...", "...", "...", "..."],
};
export function pixelText(g, x, y, s, col, shadow = "#120e0c") {
  for (const ch of s) {
    const gl = GLYPH[ch] || GLYPH[" "];
    for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
      if (gl[r][c] === "1") {
        if (shadow) { g.fillStyle = shadow; g.fillRect(x + c + 1, y + r + 1, 1, 1); }
        g.fillStyle = col; g.fillRect(x + c, y + r, 1, 1);
      }
    }
    x += 4;
  }
}

// ---------- input ----------
// Actions: move (vector), attack, roll, interact, confirm, menu, up/down (menus), dash (held)
// move: direction (length <= 1); moveMag: how far the stick is tilted (0..1, 1 for keys/d-pad);
// analog: true when an analog stick (pad or touch) drives the move this frame; dashKey: Shift held
export const input = {
  keys: new Set(), pressed: new Set(), device: "kb",
  last: "kb", // UI-CH (D-160 R1): the device the on-screen prompts follow - "kb" | "pad" | "touch"
  mouse: { x: 0, y: 0, down: false, right: false, used: false },
  touch: { active: false, stick: { x: 0, y: 0 }, buttons: new Set(), lastT: -1e9 },
  pad: { prev: [] },
  move: { x: 0, y: 0 }, moveMag: 0, analog: false, dashKey: false,
};

const KEYMAP = {
  KeyW: "up", ArrowUp: "up", KeyS: "down", ArrowDown: "down", KeyA: "left", ArrowLeft: "left",
  KeyD: "right", ArrowRight: "right", KeyJ: "attack", Space: "attack", KeyK: "roll", ShiftLeft: "dash",
  ShiftRight: "dash", KeyE: "interact", Enter: "confirm", Escape: "menu", Tab: "menu", KeyM: "music",
  KeyL: "summon", // the reward magic (cheolmissile.js, DESIGN_ADD 5.5)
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

export function initInput(canvas, toCanvas) {
  window.addEventListener("touchstart", touched, { passive: true, capture: true });
  window.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") touched(); }, { capture: true });
  window.addEventListener("mousemove", (e) => { // R2: 16 px of real mouse travel inside 0.25 s
    if (fakeMouse() || input.last === "kb") return;
    const now = performance.now();
    if (now - mmT > 250) mmAcc = 0;
    mmT = now; mmAcc += Math.hypot(e.movementX || 0, e.movementY || 0);
    if (mmAcc >= 16) { mmAcc = 0; setLast("kb"); }
  });
  window.addEventListener("keydown", (e) => {
    const a = KEYMAP[e.code];
    if (!a) return;
    e.preventDefault();
    input.device = "kb"; setLast("kb");
    if (!input.keys.has(a)) input.pressed.add(a);
    input.keys.add(a);
    if (a === "attack" || a === "interact") input.pressed.add("confirm");
    if (e.code === "Enter") input.pressed.add("enterKey"); // the warp button listens for Enter itself
  });
  window.addEventListener("keyup", (e) => {
    const a = KEYMAP[e.code];
    if (a) input.keys.delete(a);
  });
  // a held Shift (dash) or arrow must not stick when the window loses focus
  window.addEventListener("blur", () => input.keys.clear());
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("mousemove", (e) => {
    const p = toCanvas(e.clientX, e.clientY);
    input.mouse.x = p.x; input.mouse.y = p.y;
  });
  canvas.addEventListener("mousedown", (e) => {
    if (fakeMouse()) return; // R5 (was: one touch turned the mouse off for good)
    const p = toCanvas(e.clientX, e.clientY);
    input.mouse.x = p.x; input.mouse.y = p.y;
    input.device = "kb"; setLast("kb");
    if (e.button === 0) { input.pressed.add("attackMouse"); input.pressed.add("confirm"); }
    if (e.button === 2) input.pressed.add("roll");
    if (e.button === 1) { e.preventDefault(); input.pressed.add("summon"); } // middle click: the reward magic
  });
}

const PAD = { 0: "attack", 1: "roll", 2: "interact", 3: "interact", 8: "menu", 9: "menu", 12: "up", 13: "down", 14: "left", 15: "right", 7: "summon" }; // 7 = RT: the reward magic

// every connected pad counts (some systems list a phantom device first); buttons are OR-ed, the strongest stick wins
function pollPad() {
  const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter((x) => x && x.connected !== false) : [];
  if (!pads.length) { input.pad.prev = []; return null; }
  const now = [];
  let x = 0, y = 0;
  for (const p of pads) {
    p.buttons.forEach((b, i) => { if (b.pressed || b.value > 0.5) now[i] = true; });
    const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
    if (Math.hypot(ax, ay) > Math.hypot(x, y)) { x = ax; y = ay; }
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
      input.pressed.add(a); input.device = "pad";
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
  if (Math.hypot(x, y) < 0.25) { x = 0; y = 0; } else input.device = "pad";
  let digital = false;
  if (now[14] || now[15] || now[12] || now[13]) {
    digital = true;
    if (now[14]) x = -1; if (now[15]) x = 1; if (now[12]) y = -1; if (now[13]) y = 1;
    if (!now[14] && !now[15]) x = 0;
    if (!now[12] && !now[13]) y = 0;
  }
  return { x, y, digital };
}

export function updateInput() {
  let x = 0, y = 0, analog = false;
  if (input.keys.has("left")) x -= 1;
  if (input.keys.has("right")) x += 1;
  if (input.keys.has("up")) y -= 1;
  if (input.keys.has("down")) y += 1;
  const pv = pollPad();
  if (pv && (pv.x || pv.y)) { x = pv.x; y = pv.y; analog = !pv.digital; }
  if (input.touch.active && (input.touch.stick.x || input.touch.stick.y)) { x = input.touch.stick.x; y = input.touch.stick.y; analog = true; }
  const l = Math.hypot(x, y);
  input.move = l > 1 ? { x: x / l, y: y / l } : { x, y };
  // keys and the d-pad always count as a full tilt; a stick reports how far it is pushed
  input.analog = analog && l > 0;
  input.moveMag = l > 0 ? (analog ? Math.min(1, l) : 1) : 0;
  input.dashKey = input.keys.has("dash");
  for (const b of input.touch.buttons) input.pressed.add(b);
  input.touch.buttons.clear();
}
export const wasPressed = (a) => input.pressed.has(a);
export function endFrameInput() { input.pressed.clear(); }

// ---------- audio ----------
// AU-2 (DESIGN_ADD 7.3): five buses -> master -> limiter -> out. audio.bgmGain / audio.sfxGain keep their names (the event code
// uses them directly) and are the music / effects buses; audio.voxGain is the voice bus (AU-4b moves the event voices onto it).
export const audio = {
  ctx: null, buffers: {}, bgmGain: null, sfxGain: null, ambGain: null, uiGain: null, voxGain: null, master: null, limiter: null,
  current: null, currentName: null,
  bgmVol: 0.55, sfxVol: 0.55, ambVol: 0.5, // sfxVol 0.8 -> 0.55 (AU-2 r2: a main boss fight measured -14.2 LUFS, TP -0.96)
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

// sfx(name, vol, rate, x): x = screen x for the pan (optional). Same signature as before for old callers.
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
    const p = ctx.createStereoPanner(); pan = Math.max(-0.6, Math.min(0.6, ((x - W / 2) / (W / 2)) * 0.6)); p.pan.value = pan;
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
