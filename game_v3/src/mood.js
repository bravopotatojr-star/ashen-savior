// Atmosphere: per-area colour grading, pixel-stepped light and darkness, vignette, ambient particles.
// Everything is drawn into the 320x240 buffer with dithered steps, so it stays pixel-crisp when scaled.
import { W, H, N, T, IMG, toScreen } from "./engine.js";

const RX = 40, RW = N * T, RH = N * T; // the room's screen rect
const TAU = Math.PI * 2;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const bayer = (x, y) => BAYER[(y & 3) * 4 + (x & 3)];
// quantize 0..1 into `lv` steps with ordered dithering
const dq = (v, x, y, lv) => Math.max(0, Math.min(lv, Math.floor(v * lv + bayer(x, y)))) / lv;

function canvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
function stamp(w, h, fn) {
  const c = canvas(w, h), g = c.getContext("2d"), d = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, gg, b, a] = fn(x, y);
    const i = (y * w + x) * 4;
    d.data[i] = r; d.data[i + 1] = gg; d.data[i + 2] = b; d.data[i + 3] = a;
  }
  g.putImageData(d, 0, 0);
  return c;
}

// ---------- light stamps ----------
// a hole in the darkness: full at the centre, 0.65 at half way, nothing at the rim (4 dithered steps)
const holeCache = {};
function holeStamp(r) {
  r = Math.max(4, Math.round(r));
  if (holeCache[r]) return holeCache[r];
  const s = r * 2;
  return (holeCache[r] = stamp(s, s, (x, y) => {
    const d = Math.hypot(x + 0.5 - r, y + 0.5 - r) / r;
    const v = d < 0.55 ? 1 - 0.35 * (d / 0.55) : Math.max(0, 0.65 * (1 - (d - 0.55) / 0.45));
    return [0, 0, 0, Math.round(255 * dq(v, x, y, 4))];
  }));
}
// a coloured pool of light, added on top ("lighter"): 3 dithered steps
const glowCache = {};
function glowStamp(r, rgb) {
  r = Math.max(4, Math.round(r));
  const key = r + ":" + rgb;
  if (glowCache[key]) return glowCache[key];
  const s = r * 2;
  return (glowCache[key] = stamp(s, s, (x, y) => {
    const d = Math.hypot(x + 0.5 - r, y + 0.5 - r) / r;
    const v = Math.max(0, 1 - d) ** 1.4;
    const q = dq(v, x, y, 3);
    return [rgb[0], rgb[1], rgb[2], Math.round(255 * q)];
  }));
}
export function glow(g, x, y, r, rgb, a) {
  const st = glowStamp(r, rgb), h = st.width / 2;
  g.save();
  g.globalCompositeOperation = "lighter";
  g.globalAlpha = a;
  g.drawImage(st, Math.round(x - h), Math.round(y - h));
  g.restore();
}

// ---------- per-area look ----------
// mul: multiply tint; sat: how much colour to take out; dark: colour of the darkness; vig: vignette strength
const LOOK = {
  village: { mul: "#e2d8ca", sat: 0.28, dark: [10, 8, 12], vig: 0.55 },
  river: { mul: "#c9d2d6", sat: 0.25, dark: [6, 9, 12], vig: 0.55 },
  mon: { mul: "#b6bfd0", sat: 0.22, dark: [6, 8, 16], vig: 0.7 },
  forest: { mul: "#a9b996", sat: 0.18, dark: [3, 9, 5], vig: 0.7 },
  tomb: { mul: "#d4c2a8", sat: 0.2, dark: [9, 6, 4], vig: 0.7 },
  seoul: { mul: null, sat: 0, warm: true, dark: [8, 6, 4], vig: 0.3 },
};
const ROOM_LOOK = {
  v0: { mul: "#dcd2cc", sat: 0.32, dark: [12, 6, 8], vig: 0.65 },
  t1: { mul: "#e2d6c2", sat: 0.15, dark: [9, 6, 4], vig: 0.55 },
  t2: { mul: "#bcc8aa", sat: 0.2, dark: [5, 9, 5], vig: 0.7 },
  t3: { mul: "#dccaa2", sat: 0.15, dark: [10, 8, 4], vig: 0.8 },
  f5: { mul: "#b0bcc4", sat: 0.3, dark: [4, 7, 10], vig: 0.8 },
};
export function lookOf(room) { return ROOM_LOOK[room.id] || LOOK[room.def.area] || LOOK.village; }

// grade the room area (call after the scene, before the darkness)
export function grade(g, game) {
  const L = lookOf(game.room);
  g.save();
  g.beginPath(); g.rect(RX, 0, RW, RH); g.clip();
  if (L.sat) { g.globalCompositeOperation = "saturation"; g.globalAlpha = L.sat; g.fillStyle = "#808080"; g.fillRect(RX, 0, RW, RH); }
  if (L.mul) { g.globalCompositeOperation = "multiply"; g.globalAlpha = 1; g.fillStyle = L.mul; g.fillRect(RX, 0, RW, RH); }
  if (L.warm) {
    // late sun: a warm wash and a band of light from the top, in dithered steps
    g.globalCompositeOperation = "soft-light"; g.globalAlpha = 0.35; g.fillStyle = "#ffc880"; g.fillRect(RX, 0, RW, RH);
    g.globalCompositeOperation = "lighter"; g.globalAlpha = 1; g.drawImage(sunBand(), RX, 0);
  }
  g.restore();
}
let sunC = null;
function sunBand() {
  return sunC || (sunC = stamp(RW, 120, (x, y) => [255, 200, 120, Math.round(255 * 0.1 * dq(1 - y / 120, x, y, 3))]));
}

const vigCache = {};
export function vignette(g, game) {
  const s = Math.round(lookOf(game.room).vig * 10) / 10;
  if (!s) return;
  const c = vigCache[s] || (vigCache[s] = stamp(RW, RH, (x, y) => {
    const dx = (x + 0.5 - RW / 2) / (RW / 2), dy = (y + 0.5 - RH / 2) / (RH / 2);
    const d = Math.hypot(dx * 0.92, dy);
    const v = Math.max(0, Math.min(1, (d - 0.62) / 0.6)) ** 1.3 * s;
    return [5, 3, 6, Math.round(255 * dq(v, x, y, 5))];
  }));
  g.drawImage(c, RX, 0);
}

// ---------- darkness with stepped light holes ----------
const darkC = canvas(W, H), dg = darkC.getContext("2d");
const WARM = [255, 140, 52];
function flameLights(room) {
  const out = [];
  for (const [lx, ly, lr, rgb] of room.def.lights || []) out.push([lx, ly, lr, rgb]); // (WP-14: optional tint, D-07)
  return out;
}
export function drawDarkness(bg, game, t) {
  const room = game.room, a = room.def.dark, L = lookOf(room);
  dg.globalCompositeOperation = "source-over";
  dg.clearRect(0, 0, W, H);
  dg.fillStyle = `rgba(${L.dark[0]},${L.dark[1]},${L.dark[2]},${a})`;
  dg.fillRect(0, 0, W, H);
  dg.globalCompositeOperation = "destination-out";
  const hole = (x, y, r) => { const s = holeStamp(r), h = s.width / 2; dg.drawImage(s, Math.round(x - h), Math.round(y - h)); };
  const pp = toScreen(game.player.x, game.player.y);
  hole(pp.x, pp.y - 10, 66);
  const lights = flameLights(room);
  // flicker in whole pixels: the radius jumps a step or two, like a real flame
  const fl = (k) => 0.94 + 0.06 * Math.sin(t * 9 + k) * (0.6 + 0.4 * Math.sin(t * 23 + k * 3));
  for (const [lx, ly, lr] of lights) { const q = toScreen(lx, ly); hole(q.x, q.y - 20, lr * fl(lx)); }
  if (room.def.fire) { const q = toScreen(room.def.fire[0] + 0.5, room.def.fire[1] + 0.5); hole(q.x, q.y - 6, 64 * (0.93 + 0.07 * Math.sin(t * 11))); }
  if (room.def.ritual) { const q = toScreen(5, 5); hole(q.x, q.y, 50); }
  for (const e of game.enemies) if (e.glow && !e.dead) { const q = toScreen(e.x, e.y); hole(q.x, q.y - 14, e.glow * Math.max(0.3, e.alpha ?? 1)); }
  dg.globalCompositeOperation = "source-over";
  bg.drawImage(darkC, 0, 0);
  // warm pools under every flame, cold-green round the witch
  bg.save();
  bg.beginPath(); bg.rect(RX, 0, RW, RH); bg.clip();
  for (const [lx, ly, lr, rgb] of lights) { const q = toScreen(lx, ly); glow(bg, q.x, q.y - 16, lr * 0.75 * fl(lx), rgb || WARM, 0.2 + 0.03 * Math.sin(t * 7 + lx)); }
  if (room.def.fire) { const q = toScreen(room.def.fire[0] + 0.5, room.def.fire[1] + 0.5); glow(bg, q.x, q.y - 6, 58 * (0.93 + 0.07 * Math.sin(t * 11)), WARM, 0.3); }
  if (room.def.ritual) { const q = toScreen(5, 5); glow(bg, q.x, q.y, 52, [230, 190, 110], 0.16 + 0.05 * Math.sin(t * 2)); }
  for (const e of game.enemies) if (e.type === "witch" && !e.dead && (e.alpha ?? 1) > 0.3) { const q = toScreen(e.x, e.y); glow(bg, q.x, q.y - 14, 30, [110, 230, 80], 0.14); }
  bg.restore();
}

// ---------- ambient particles ----------
// below: drawn under the darkness (ash, rain, leaves, dust, smoke, petals); above: glowing things (embers, fireflies, motes)
const ROOM_FX = {
  v0: { ash: 16 }, p0: { ash: 8 }, v1: { ash: 6 }, v2: { ash: 6 }, v3: { ash: 7 }, ts: { ash: 5, leaf: 0.8 },
  w0: { rain: 50 }, w1: { rain: 50 },
  m0: { dust: 4 }, m1: { dust: 3 }, m2: { dust: 4 }, m3: { dust: 5 },
  f0: { leaf: 2, flies: 3, smoke: [[6.5, 6.4]] }, f1: { leaf: 2.5, flies: 6 }, f2: { leaf: 2.5, flies: 5 }, f3: { leaf: 2.5, flies: 6 },
  f4: { leaf: 1.5, flies: 2, smoke: [[2, 1.4], [8, 1.4]] }, f5: { motes: [3, [200, 225, 255]] },
  t0: { dust: 2 }, t1: { dust: 2 }, t2: { spores: 5 }, t3: { motes: [5, [240, 205, 120]] },
  gw: { motes: [3, [255, 225, 160]], petals: 1.2 },
};
const P = { list: [], room: null, last: 0, acc: {}, fires: [] };
const rnd = (a, b) => a + Math.random() * (b - a);

function flameSources(game) {
  const out = [], room = game.room;
  for (const [kind, x] of room.def.deco || []) if (kind === "torch") out.push([toScreen(x + 0.5, 0).x, 4, 1.6]);
  for (const pr of room.props) {
    if (pr.kind === "campfire") { const p = toScreen(pr.x + 0.5, pr.y + 0.8); out.push([p.x, p.y - 8, 3.5]); }
    else if (pr.kind === "brazier" && IMG.prop.brazier) { const p = toScreen(pr.x + 0.5, pr.y + 0.8); out.push([p.x, p.y - IMG.prop.brazier.height + 3, 2]); }
    else if (pr.kind === "torchstand" && IMG.prop.torchstand) { const p = toScreen(pr.x + 0.5, pr.y + 0.8); out.push([p.x, p.y - IMG.prop.torchstand.height + 3, 1.4]); }
  }
  return out;
}

function spawn(kind, o) { P.list.push({ kind, age: 0, ph: Math.random() * TAU, ...o }); }
function spawnKind(kind, cfg, onCg) {
  const x0 = onCg ? 0 : RX, w = onCg ? W : RW;
  switch (kind) {
    case "ash": spawn("ash", { x: rnd(x0 - 30, x0 + w), y: -2, vx: rnd(4, 10), vy: rnd(9, 17), life: 30, a: rnd(0.3, 0.75), big: Math.random() < 0.18 }); break;
    case "rain": spawn("rain", { x: rnd(x0, x0 + w + 40), y: rnd(-10, 200), vx: -45, vy: 190, life: rnd(0.25, 0.9), a: rnd(0.18, 0.4) }); break;
    case "dust": spawn("dust", { x: rnd(x0, x0 + w), y: rnd(10, RH), vx: rnd(-3, 3), vy: rnd(-3, 1), life: rnd(3, 6), a: rnd(0.4, 0.8) }); break;
    case "leaf": spawn("leaf", { x: rnd(x0, x0 + w), y: -3, vx: rnd(-4, 8), vy: rnd(10, 16), life: 30, col: ["#6a5a2a", "#7a4a22", "#4e5a26", "#8a6a30"][Math.floor(Math.random() * 4)] }); break;
    case "flies": spawn("fly", { x: rnd(x0 + 10, x0 + w - 10), y: rnd(20, RH - 20), vx: rnd(-6, 6), vy: rnd(-6, 6), life: rnd(6, 11) }); break;
    case "spores": spawn("spore", { x: rnd(x0, x0 + w), y: rnd(RH * 0.4, RH + 4), vx: rnd(-2, 2), vy: rnd(-8, -4), life: rnd(3, 6) }); break;
    case "motes": spawn("mote", { x: rnd(x0, x0 + w), y: rnd(20, RH), vx: rnd(-3, 3), vy: rnd(-6, -2), life: rnd(3, 6), rgb: cfg[1] }); break;
    case "petals": spawn("petal", { x: rnd(x0 - 20, x0 + w), y: -3, vx: rnd(6, 12), vy: rnd(8, 13), life: 30, col: Math.random() < 0.5 ? "#f0c8cc" : "#e6aab2" }); break;
  }
}
function rateOf(kind, cfg) { return kind === "motes" ? cfg[0] : kind === "smoke" ? 0 : kind === "flies" ? 0 : cfg; }

// a puff of ash where a foe falls (screen-space burst)
export function burst(x, y, n = 12, boss = false) {
  const s = toScreen(x, y);
  for (let i = 0; i < n; i++) {
    const a = rnd(-Math.PI, 0), v = rnd(10, boss ? 46 : 30);
    spawn("burst", { x: s.x + rnd(-5, 5), y: s.y - rnd(4, 16), vx: Math.cos(a) * v, vy: Math.sin(a) * v - 6, life: rnd(0.6, boss ? 1.6 : 1.1), col: Math.random() < 0.3 ? [150, 34, 24] : [150, 140, 128] });
  }
}

export function resetRoom() { P.list = []; P.room = null; }

function update(game, cgKey) {
  const onCg = !!cgKey;
  const t = game.time;
  let dt = t - P.last; P.last = t;
  if (dt <= 0 || dt > 0.1) dt = dt > 0.1 ? 0.016 : 0;
  const key = onCg ? "cg:" + cgKey : game.room && game.room.id;
  if (P.room !== key) {
    P.room = key; P.list = []; P.acc = {};
    P.fires = !onCg && game.room ? flameSources(game) : [];
    // fill the screen with what would already be drifting there
    const cfg = fxCfg(game, cgKey);
    for (const k of Object.keys(cfg)) {
      const r = rateOf(k, cfg[k]);
      for (let i = 0; i < Math.round(r * 4); i++) {
        spawnKind(k, cfg[k], onCg);
        const p = P.list[P.list.length - 1];
        if (p && (p.kind === "ash" || p.kind === "leaf" || p.kind === "petal")) p.y = rnd(0, RH);
      }
    }
  }
  const cfg = fxCfg(game, cgKey);
  for (const k of Object.keys(cfg)) {
    const r = rateOf(k, cfg[k]);
    if (!r) continue;
    P.acc[k] = (P.acc[k] || 0) + r * dt;
    while (P.acc[k] >= 1) { P.acc[k] -= 1; spawnKind(k, cfg[k], onCg); }
  }
  if (cfg.flies && P.list.filter((p) => p.kind === "fly").length < cfg.flies && Math.random() < dt * 2) spawnKind("flies", cfg.flies, onCg);
  for (const [sx, sy] of (cfg.smoke || []).map(([x, y]) => { const q = toScreen(x, y); return [q.x, q.y - 8]; })) {
    if (Math.random() < dt * 2.2) spawn("smoke", { x: sx + rnd(-3, 3), y: sy, vx: rnd(2, 6), vy: rnd(-10, -6), life: rnd(1.6, 2.6) });
  }
  for (const [fx, fy, rate] of P.fires) {
    if (Math.random() < dt * rate) spawn("ember", { x: fx + rnd(-2, 2), y: fy, vx: rnd(-3, 3), vy: rnd(-24, -12), life: rnd(0.7, 1.5) });
  }
  for (const p of P.list) {
    p.age += dt;
    let sway = 0;
    if (p.kind === "ash") sway = Math.sin(t * 1.3 + p.ph) * 6;
    else if (p.kind === "leaf" || p.kind === "petal") sway = Math.sin(t * 2.4 + p.ph) * 14;
    else if (p.kind === "ember") sway = Math.sin(t * 7 + p.ph) * 6;
    else if (p.kind === "fly") { p.vx += rnd(-30, 30) * dt; p.vy += rnd(-30, 30) * dt; p.vx *= 0.98; p.vy *= 0.98; }
    else if (p.kind === "burst") { p.vx *= 1 - 2.2 * dt; p.vy = p.vy * (1 - 2.2 * dt) - 8 * dt; }
    p.x += (p.vx + sway) * dt; p.y += p.vy * dt;
  }
  const yMax = onCg ? H : RH;
  P.list = P.list.filter((p) => p.age < p.life && p.y < yMax + 4 && p.y > -20 && p.x > -40 && p.x < W + 40);
  if (P.list.length > 420) P.list.splice(0, P.list.length - 420);
}
function fxCfg(game, cgKey) {
  if (cgKey) return ["title", "wake", "end_a", "end_b"].includes(cgKey) ? { ash: cgKey === "title" ? 10 : 14 } : cgKey === "end_c" ? { motes: [5, [255, 230, 170]] } : {};
  return ROOM_FX[game.room.id] || {};
}

const px = (g, x, y, w = 1, h = 1) => g.fillRect(Math.round(x), Math.round(y), w, h);
export function drawBelow(g, game) {
  update(game, null);
  g.save();
  g.beginPath(); g.rect(RX, 0, RW, RH); g.clip();
  drawKinds(g, game, ["ash", "rain", "dust", "leaf", "smoke", "petal"]);
  g.restore();
}
export function drawAbove(g, game) {
  g.save();
  g.beginPath(); g.rect(RX, 0, RW, RH); g.clip();
  drawKinds(g, game, ["ember", "fly", "spore", "mote", "burst"]);
  g.restore();
}
// cutscene pictures and the title get ash too (the whole screen)
export function drawOnCg(g, game, key = game.cg) {
  update(game, key);
  drawKinds(g, game, ["ash", "mote"]);
}
function drawKinds(g, game, kinds) {
  const t = game.time;
  for (const p of P.list) {
    if (!kinds.includes(p.kind)) continue;
    const k = p.age / p.life;
    switch (p.kind) {
      case "ash":
        g.fillStyle = `rgba(214,208,200,${p.a})`; px(g, p.x, p.y, p.big ? 2 : 1, 1);
        if (p.big) { g.fillStyle = `rgba(150,144,138,${p.a})`; px(g, p.x, p.y + 1, 1, 1); }
        break;
      case "rain":
        g.fillStyle = `rgba(178,196,210,${p.a})`;
        px(g, p.x, p.y); px(g, p.x - 1, p.y + 2); px(g, p.x - 1, p.y + 3); px(g, p.x - 2, p.y + 5);
        if (p.life - p.age < 0.03) { g.fillStyle = `rgba(200,215,225,${p.a})`; px(g, p.x - 3, p.y + 6, 3, 1); }
        break;
      case "dust": {
        const a = p.a * Math.sin(Math.PI * k);
        g.fillStyle = `rgba(226,214,190,${a})`; px(g, p.x, p.y);
        break;
      }
      case "leaf": {
        g.fillStyle = p.col;
        const flip = Math.sin(t * 5 + p.ph) > 0;
        px(g, p.x, p.y, flip ? 2 : 1, flip ? 1 : 2);
        break;
      }
      case "petal": {
        g.fillStyle = p.col;
        const flip = Math.sin(t * 4 + p.ph) > 0;
        px(g, p.x, p.y, flip ? 2 : 1, 1);
        break;
      }
      case "smoke": {
        const s = 2 + Math.floor(k * 3), a = 0.22 * (1 - k);
        g.fillStyle = `rgba(110,104,100,${a})`; px(g, p.x - s / 2, p.y - s / 2, s, s);
        break;
      }
      case "ember": {
        g.fillStyle = k < 0.35 ? "#ffd27a" : k < 0.7 ? "#e8782a" : "#8a2c16";
        px(g, p.x, p.y);
        break;
      }
      case "fly": {
        const on = Math.max(0, Math.sin(t * 2.2 + p.ph)) * Math.min(1, p.age, (p.life - p.age));
        if (on < 0.05) break;
        g.fillStyle = `rgba(150,200,70,${0.35 * on})`;
        px(g, p.x - 1, p.y); px(g, p.x + 1, p.y); px(g, p.x, p.y - 1); px(g, p.x, p.y + 1);
        g.fillStyle = `rgba(230,250,150,${on})`; px(g, p.x, p.y);
        break;
      }
      case "spore": {
        const a = Math.sin(Math.PI * k) * (0.5 + 0.5 * Math.sin(t * 4 + p.ph));
        g.fillStyle = `rgba(158,240,106,${0.8 * a})`; px(g, p.x, p.y);
        break;
      }
      case "mote": {
        const a = Math.sin(Math.PI * k) * (0.55 + 0.45 * Math.sin(t * 3 + p.ph));
        const [r, gg, b] = p.rgb;
        g.fillStyle = `rgba(${r},${gg},${b},${0.85 * a})`; px(g, p.x, p.y);
        break;
      }
      case "burst": {
        const [r, gg, b] = p.col;
        g.fillStyle = `rgba(${r},${gg},${b},${1 - k})`; px(g, p.x, p.y, k < 0.3 ? 2 : 1, 1);
        break;
      }
    }
  }
}
