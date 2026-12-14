// Atmosphere: per-area colour grade, vignette, darkness colour, ambient particles, warm light glow,
// and the slow drift / falling ash over cutscene pictures.
import { IMG, toScreen, sfx, duck, audio } from "./engine.js";

// tint: soft-light colour + strength (mid grey = no change); vig: vignette strength;
// dark: rgb of the darkness layer; pt: ambient particle kind, n: how many on screen; glow: flame light colour
const MOOD = {
  altar:   { tint: ["#5a6c9c", 0.5], vig: 0.62, dark: "6,8,20", pt: "ash", n: 80 },
  village: { tint: ["#6c7486", 0.38], vig: 0.5, pt: "ash", n: 45 },
  river:   { tint: ["#6a8088", 0.32], vig: 0.45, pt: "ash", n: 26 },
  mon:     { tint: ["#5a6278", 0.42], vig: 0.62, dark: "4,6,14", pt: "dust", n: 34 },
  forest:  { tint: ["#6a7a52", 0.42], vig: 0.56, dark: "4,9,6", pt: "leaf", n: 20, pt2: "ember", n2: 10 },
  den:     { tint: ["#6c84a4", 0.45], vig: 0.64, dark: "4,8,16", pt: "mist", n: 9, pt2: "ash", n2: 22 },
  tombtop: { tint: ["#6e6e82", 0.38], vig: 0.52, pt: "ash", n: 34 },
  tomb:    { tint: ["#8a6c52", 0.36], vig: 0.7, dark: "10,6,3", pt: "dirt", n: 26, pt2: "dust", n2: 14 },
  witch:   { tint: ["#7a5c92", 0.42], vig: 0.72, dark: "10,4,16", pt: "wisp", n: 12, pt2: "dirt", n2: 14, glow: "150,90,230" },
  ritual:  { tint: ["#a08a54", 0.38], vig: 0.66, dark: "10,8,4", pt: "mote", n: 34 },
  plaza:   { tint: ["#c08a68", 0.36], vig: 0.48, dark: "16,8,10", pt: "firefly", n: 16, pt2: "ember", n2: 8 },
};
// WP-08 brief 1.2 (MS-06/CA-06): rim colour (1 lpx outline) and ground shadow [dx, dy, stretch, alpha] per area.
// shadow dx/dy null = "away from the nearest light, 3 px". Drawn by actors.js later (WP-05/06); data only here.
const RIM_LIGHTS = { altar: ["#9aa4b0", [0, 2, 1.2, 0.4]], village: ["#9aa4b0", [-3, 2, 1.3, 0.3]], river: ["#9aa4b0", [-3, 2, 1.3, 0.3]],
  mon: ["#7f8fa8", [0, 3, 1.1, 0.38]], forest: ["#9aa4b0", [0, 2, 1.0, 0.35]], den: ["#9aa4b0", [2, 2, 1.0, 0.3]],
  tombtop: ["#9aa4b0", [5, 1, 1.8, 0.35]], tomb: ["#7f8fa8", [null, null, 1.5, 0.45]], witch: ["#8a6fb0", [null, null, 1.0, 0.45]],
  ritual: ["#c9a85a", [null, null, 1.0, 0.45]], plaza: ["#9aa4b0", [0, 2, 1.0, 0.35]] };
for (const [k, [rim, shadow]] of Object.entries(RIM_LIGHTS)) if (MOOD[k]) { MOOD[k].rim = rim; MOOD[k].shadow = shadow; }
const ROOM_MOOD = { v0: "altar", f5: "den", ts: "tombtop", t2: "witch", t3: "ritual" };
// f4 is lit from both sides by the kilns: warm rim, shadow stretched sideways
const ROOM_RIM = { f4: ["#e0a060", [0, 2, 1.2, 0.38]] };
const WARM_SRC = new Set(["brazier", "ms_inn_lantern", "kiln", "campfire", "torch", "torchstand"]);
// rim colour for a body standing at (x, y): within 3 tiles of a flame it turns warm (#e0a060); the forge in v2
// goes dark when the hero comes within 3 tiles (irony 6, shots v2). game is optional (for the v2 forge rule).
export function rimAt(room, x, y, game) {
  if (!room) return "#9aa4b0";
  const base = ROOM_RIM[room.id] || [moodOf(room).rim, moodOf(room).shadow];
  if (moodKey(room) === "witch") return base[0]; // the witch's room keeps its purple (her spell alone is green)
  for (const pr of room.props) {
    if (!WARM_SRC.has(pr.kind) || pr.out) continue;
    if (Math.hypot(pr.x + pr.fw / 2 - x, pr.y + pr.fh / 2 - y) < 3) return "#e0a060";
  }
  if (room.id === "v2" && Math.hypot(25 - x, 6 - y) < 3 && !(game && Math.hypot(game.player.x - 25, game.player.y - 6) < 3)) return "#e0a060";
  return base[0] || "#9aa4b0";
}
export function shadowOf(room) { return (room && ROOM_RIM[room.id]) ? ROOM_RIM[room.id][1] : moodOf(room).shadow || [0, 2, 1, 0.35]; }
export function moodKey(room) {
  if (!room) return null;
  return ROOM_MOOD[room.id] || { village: "village", river: "river", mon: "mon", forest: "forest", tomb: "tomb", plaza: "plaza" }[room.def.area] || "village";
}
export function moodOf(room) { return MOOD[moodKey(room)] || MOOD.village; }
export function darkRGB(room) { return moodOf(room).dark || "6,4,9"; }

// ---------- screen-wide grade + vignette (device pixels) ----------
const vigCache = {};
function vignette(w, h, a) {
  const key = `${w}x${h}:${a}`;
  if (vigCache[key]) return vigCache[key];
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(w / 2, h * 0.52, h * 0.28, w / 2, h * 0.52, h * 0.82);
  gr.addColorStop(0, "rgba(0,0,0,0)");
  gr.addColorStop(0.6, `rgba(4,3,6,${a * 0.45})`);
  gr.addColorStop(1, `rgba(4,3,6,${a})`);
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  return (vigCache[key] = c);
}
export function drawGrade(g, room, w, h, extraVig = 0) {
  const m = moodOf(room);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (m.tint) {
    g.globalCompositeOperation = "soft-light";
    g.globalAlpha = m.tint[1];
    g.fillStyle = m.tint[0];
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
  }
  g.globalCompositeOperation = "source-over";
  const v = Math.min(1, Math.round(((m.vig || 0.5) + extraVig) * 20) / 20);
  g.drawImage(vignette(w, h, v), 0, 0);
  g.restore();
}

// ---------- warm light around flames (world transform, after the darkness layer) ----------
const FLAME_Y = { campfire: () => -4, torch: () => 8 - IMG.prop.torch.height, torchstand: () => 10 - IMG.prop.torchstand.height, brazier: () => 7 - IMG.prop.brazier.height };
export function drawGlow(g, room, t) {
  const m = moodOf(room), col = m.glow || "255,140,50";
  const dark = room.def.dark || 0;
  g.save();
  g.globalCompositeOperation = "lighter";
  msGlow(g, room, t, dark);
  for (const pr of room.props) {
    const fy = FLAME_Y[pr.kind];
    if (!fy || pr.out) continue;
    const q = toScreen(pr.x + 0.5, pr.y + 0.5), y = q.y + fy();
    const fl = 0.86 + 0.08 * Math.sin(t * 9 + pr.x * 3) + 0.06 * Math.sin(t * 23 + pr.y);
    const r = (pr.kind === "campfire" ? 58 : 44) * fl, a = (0.13 + dark * 0.14) * fl;
    const gr = g.createRadialGradient(q.x, y, 0, q.x, y, r);
    gr.addColorStop(0, `rgba(${col},${a})`);
    gr.addColorStop(0.45, `rgba(${col},${a * 0.4})`);
    gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr;
    g.fillRect(q.x - r, y - r, r * 2, r * 2);
  }
  g.restore();
}

// WP-08 light sources drawn here (composite "lighter", world transform, after the darkness layer):
// - t2 green lanterns: rgb(158,240,106), radius 36 (the only green light in the game, MS-04)
// - m0 south-east door: a trapezoid of light the width of the door (1.6 tiles), reaching 3 tiles into the room (shots 1.4)
// - t3 candles: one small flame per spared cultist (set by content.js as pr.lit)
function msGlow(g, room, t, dark) {
  for (const pr of room.props) {
    if (pr.kind === "ms_green_lantern") {
      const im = IMG.prop.ms_green_lantern;
      const q = toScreen(pr.x + 0.5, pr.y + 0.5), y = q.y + 3 - (im ? im.height * 0.62 : 14);
      const fl = 0.9 + 0.1 * Math.sin(t * 5 + pr.x * 2), r = 36 * fl, a = (0.16 + dark * 0.16) * fl;
      const gr = g.createRadialGradient(q.x, y, 0, q.x, y, r);
      gr.addColorStop(0, `rgba(158,240,106,${a})`); gr.addColorStop(0.45, `rgba(158,240,106,${a * 0.35})`); gr.addColorStop(1, "rgba(158,240,106,0)");
      g.fillStyle = gr; g.fillRect(q.x - r, y - r, r * 2, r * 2);
    } else if (pr.kind === "ms_candles" && pr.lit) {
      const q = toScreen(pr.x + 0.5, pr.y + 0.5), y = q.y - 8;
      const fl = 0.85 + 0.15 * Math.sin(t * 11 + pr.y * 3), r = 16 * fl;
      const gr = g.createRadialGradient(q.x, y, 0, q.x, y, r);
      gr.addColorStop(0, `rgba(255,170,70,${0.3 * fl})`); gr.addColorStop(1, "rgba(255,170,70,0)");
      g.fillStyle = gr; g.fillRect(q.x - r, y - r, r * 2, r * 2);
      g.fillStyle = "#ffd890"; g.fillRect(Math.round(q.x) - 1, Math.round(y - 1 - fl), 1, 2); g.fillRect(Math.round(q.x) + 2, Math.round(y + fl), 1, 2);
    }
  }
  if (room.id === "m0") {
    // the door at the SE edge spans y 14.2..15.8 on x = 30; the pool narrows to 1.0 tile three tiles inwards (NW)
    const n = room.n, P = (x, y) => toScreen(x, y);
    const a = P(n, 14.2), b = P(n, 15.8), c = P(n - 3, 15.3), d = P(n - 3, 14.7);
    const m0 = P(n, 15), m1 = P(n - 3, 15);
    const gr = g.createLinearGradient(m0.x, m0.y, m1.x, m1.y);
    const k = 0.2 + 0.03 * Math.sin(t * 0.7);
    gr.addColorStop(0, `rgba(200,205,215,${k})`); gr.addColorStop(1, "rgba(200,205,215,0)");
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.lineTo(d.x, d.y); g.closePath(); g.fill();
  }
}

// ---------- ambient particles (toScreen units, follow the camera view) ----------
let parts = [], partKey = null;
const rnd = (a, b) => a + Math.random() * (b - a);
function spawn(kind, v, anywhere) {
  const w = v.x1 - v.x0, h = v.y1 - v.y0;
  const p = { kind, x: v.x0 + Math.random() * w, y: anywhere ? v.y0 + Math.random() * h : v.y0 - 6, ph: Math.random() * 6.28, life: 0 };
  switch (kind) {
    case "ash": p.vx = rnd(-3, 4); p.vy = rnd(5, 11); p.s = rnd(0.8, 1.6); p.a = rnd(0.5, 0.95); break;
    case "dust": p.vx = rnd(-1.5, 1.5); p.vy = rnd(-1.2, 1.5); p.s = rnd(0.6, 1.1); p.a = rnd(0.4, 0.75); break;
    case "dirt": p.vx = rnd(-0.5, 0.5); p.vy = rnd(14, 26); p.s = rnd(0.6, 1.1); p.a = rnd(0.4, 0.8); break;
    case "leaf": p.vx = rnd(4, 9); p.vy = rnd(6, 10); p.s = rnd(0.9, 1.5); p.a = rnd(0.6, 0.9); p.c = ["#7a4a20", "#8c6a28", "#5a3a1c", "#6a5a24"][(Math.random() * 4) | 0]; break;
    case "ember": p.vx = rnd(-2, 2); p.vy = rnd(-9, -4); p.s = rnd(0.4, 0.8); p.a = rnd(0.5, 0.9); if (!anywhere) p.y = v.y1 + 4; break;
    case "mote": p.vx = rnd(-1, 1); p.vy = rnd(-5, -2); p.s = rnd(0.4, 0.8); p.a = rnd(0.4, 0.8); if (!anywhere) p.y = v.y1 + 4; break;
    case "wisp": p.vx = rnd(-2, 2); p.vy = rnd(-3, -1); p.s = rnd(1.2, 2.2); p.a = rnd(0.35, 0.6); if (!anywhere) p.y = v.y1 + 4; p.c = Math.random() < 0.5 ? "170,110,240" : "150,230,120"; break;
    case "firefly": p.vx = rnd(-3, 3); p.vy = rnd(-2, 2); p.s = rnd(0.5, 0.9); p.a = rnd(0.5, 0.9); p.y = v.y0 + h * rnd(0.35, 1); break;
    case "mist": p.vx = rnd(2, 5); p.vy = rnd(-0.4, 0.4); p.s = rnd(40, 70); p.a = rnd(0.05, 0.1); p.y = v.y0 + h * rnd(0.2, 1); if (!anywhere) p.x = v.x0 - p.s; break;
  }
  return p;
}
export function updateParticles(room, v, dt) {
  const key = room ? room.id : null;
  const m = moodOf(room);
  if (key !== partKey) {
    partKey = key; parts = [];
    if (!room) return;
    for (let i = 0; i < (m.n || 0); i++) parts.push(spawn(m.pt, v, true));
    for (let i = 0; i < (m.n2 || 0); i++) parts.push(spawn(m.pt2, v, true));
  }
  const pad = 12;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    p.life += dt;
    const sway = Math.sin(p.life * 1.3 + p.ph);
    p.x += (p.vx + sway * (p.kind === "leaf" ? 6 : p.kind === "ash" ? 3 : 1.5)) * dt;
    p.y += p.vy * dt;
    if (p.kind === "firefly") { p.vx += rnd(-8, 8) * dt; p.vy += rnd(-8, 8) * dt; p.vx *= 0.99; p.vy *= 0.99; }
    if (p.x < v.x0 - pad - (p.kind === "mist" ? p.s * 2 : 0) || p.x > v.x1 + pad + (p.kind === "mist" ? p.s : 0) || p.y < v.y0 - pad - 10 || p.y > v.y1 + pad) {
      const anyw = p.kind === "dust" || p.kind === "firefly";
      parts[i] = spawn(p.kind, v, anyw);
    }
  }
}
export function drawParticles(g, t, dim = 0) {
  if (!parts.length) return;
  g.save();
  for (const p of parts) {
    const tw = 0.65 + 0.35 * Math.sin(t * 3 + p.ph * 5);
    switch (p.kind) {
      case "ash": g.fillStyle = `rgba(214,208,200,${p.a * (1 - dim * 0.4)})`; g.fillRect(p.x, p.y, p.s, p.s); break;
      case "dust": g.fillStyle = `rgba(230,214,180,${p.a * tw})`; g.fillRect(p.x, p.y, p.s, p.s); break;
      case "dirt": g.fillStyle = `rgba(150,122,92,${p.a})`; g.fillRect(p.x, p.y, p.s, p.s * 1.6); break;
      case "leaf": {
        const k = Math.abs(Math.sin(p.life * 4 + p.ph));
        g.fillStyle = p.c; g.globalAlpha = p.a;
        g.fillRect(p.x, p.y, p.s * (0.3 + k * 0.7), p.s * 0.6);
        g.globalAlpha = 1;
        break;
      }
      case "mist": {
        const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.s);
        gr.addColorStop(0, `rgba(190,205,220,${p.a})`); gr.addColorStop(1, "rgba(190,205,220,0)");
        g.fillStyle = gr; g.fillRect(p.x - p.s, p.y - p.s, p.s * 2, p.s * 2);
        break;
      }
      default: {
        // glowing kinds: ember, mote, wisp, firefly
        const col = p.kind === "ember" ? "255,140,50" : p.kind === "mote" ? "240,210,130" : p.kind === "firefly" ? "220,240,120" : p.c;
        const a = p.a * (p.kind === "firefly" ? Math.max(0, Math.sin(t * 2 + p.ph * 3)) : tw);
        g.globalCompositeOperation = "lighter";
        const r = p.s * 3;
        const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(0.35, `rgba(${col},${a * 0.4})`); gr.addColorStop(1, `rgba(${col},0)`);
        g.fillStyle = gr; g.fillRect(p.x - r, p.y - r, r * 2, r * 2);
        g.globalCompositeOperation = "source-over";
      }
    }
  }
  g.restore();
}

// ---------- cutscene pictures: slow push-in, and ash (or light) drifting over them ----------
const CG_FX = { title: "ash", wake: "ash", end_a: "ash", end_b: "ember", reveal: "mote", end_c: "mote" };
let cgParts = [], cgKey = null;
export function cgZoom(age) { return 1 + 0.045 * Math.min(1, age / 14); }
export function drawCgFx(g, name, W, H, dt, t) {
  const kind = CG_FX[name];
  const v = { x0: 0, y0: 0, x1: W, y1: H };
  if (cgKey !== name) { cgKey = name; cgParts = []; if (kind) for (let i = 0; i < 60; i++) cgParts.push(spawn(kind, v, true)); }
  if (!kind) return;
  for (let i = 0; i < cgParts.length; i++) {
    const p = cgParts[i];
    p.life += dt;
    p.x += (p.vx + Math.sin(p.life * 1.3 + p.ph) * 3) * dt;
    p.y += p.vy * dt * 1.4;
    if (p.x < -8 || p.x > W + 8 || p.y < -14 || p.y > H + 8) cgParts[i] = spawn(kind, v, false);
  }
  const keep = parts;
  parts = cgParts;
  drawParticles(g, t);
  parts = keep;
}

// =====================================================================================================
// WP-09 (V1 scene transitions and camera language; shots.md 1.1, 1.2, 4; MS-02, MS-07, MS-10)
// main.js calls camTarget() in updateCam, transitionKind/Out/In() in goRoom and drawWipe() in render.
// =====================================================================================================
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (u) => u * u * (3 - 2 * u);
// story-moment frames: room.def.ms.frame {focus:[x,y], z} (WP-08 table); f2/f5 boss clearings use z1.2 on the boss
export function storyFrame(room, boss) {
  const f = room && room.def.ms && room.def.ms.frame;
  if (f) return { x: f.focus[0], y: f.focus[1], z: f.z };
  if (boss) return { x: boss.x, y: boss.y, z: 1.2 };
  return null;
}
// hold the camera on a fixed frame; cut = hard cut (snap on the next frame, letterbox at once)
export function holdFrame(game, fr, cut = true) {
  if (!fr) return;
  game.camHold = { x: fr.x, y: fr.y, z: fr.z, snap: cut, room: game.room };
  game.lb = 1;
  if (cut) game.lbV = 1;
}
export function releaseFrame(game) { game.camHold = null; game.camEase = game.time + 1.2; }

// void target (AD-L, shots 1.1): at most 15% of the picture may be the black outside of the room. The camera target
// is pulled toward the room centre just enough for that, but never so far that the hero leaves the middle 60%.
function voidShare(room, p, z) {
  const n = room.n, o = toScreen(0, 0), q = toScreen(p.x, p.y), cx = q.x, cy = q.y - 18 - (room.def.camLift || 0);
  let out = 0, all = 0;
  for (let j = 0; j < 6; j++) for (let i = 0; i < 8; i++) {
    const X = cx + ((i + 0.5) / 8 - 0.5) * (340 / z) - o.x, Y = cy + ((j + 0.5) / 6 - 0.5) * (207 / z) - o.y;
    const ax = (X / 16 + Y / 8) / 2, ay = (Y / 8 - X / 16) / 2;
    all++; if (ax < 0 || ay < 0 || ax > n || ay > n) out++;
  }
  return out / all;
}
function heroMid(p, hero, z) {
  const a = toScreen(hero.x, hero.y), b = toScreen(p.x, p.y);
  const sx = 170 + (a.x - b.x) * z, sy = 127.5 + (a.y - 12 - (b.y - 18)) * z;
  return sx >= 34 && sx <= 306 && sy >= 51 && sy <= 204;
}
function keepRoomInView(game, p) {
  const room = game.room, z = room.def.camZoom || 1.5;
  if (room.def.sky || voidShare(room, p, z) <= 0.15) return p;
  const c = { x: room.n / 2, y: room.n / 2 };
  let best = p;
  for (let k = 0.1; k <= 1.0001; k += 0.1) {
    const q = { x: lerp(p.x, c.x, k), y: lerp(p.y, c.y, k) };
    if (!heroMid(q, game.player, z)) break;
    best = q;
    if (voidShare(room, q, z) <= 0.15) break;
  }
  return best;
}
// entry camera (shots 1.1): E1 lean 0.35 toward the room centre for 1.0 s, then 0.8 s back to the hero; off when a
// live (not frozen) enemy is in the room. E2: story rooms lean toward their story focus instead. v0 at the very
// start (no sword yet) shows its story frame for the first 2 s.
let entryRoom = null, entryT = 0, entryOn = false;
export function camTarget(game) {
  tickHold(game);
  deathCut(game);
  const room = game.room;
  if (game.camHold && game.camHold.room !== room) { game.camHold = null; game.camHoldUntil = 0; } // a hold never follows into another room
  if (game.camHold) {
    const h = game.camHold, snap = !!h.snap;
    h.snap = false;
    return { hold: true, p: h, z: h.z, snap };
  }
  if (room !== entryRoom) {
    entryRoom = room; entryT = game.time;
    entryOn = !game.enemies.some((e) => !e.dead && !e.frozen && e.state !== "kneel");
    if (room.id === "v0" && game.state && !game.state.weapon) { holdFrame(game, storyFrame(room), true); game.lb = 0; game.lbV = 0; game.camHoldUntil = game.time + 2; return camTarget(game); }
  }
  if (!entryOn) return game.camFocus ? {} : { p: keepRoomInView(game, game.player) };
  const t = game.time - entryT;
  if (t > 1.8) return game.camFocus ? {} : { p: keepRoomInView(game, game.player) };
  const k = 0.35 * (t <= 1.0 ? 1 : 1 - ease((t - 1.0) / 0.8));
  const fr = storyFrame(room);
  const c = fr || { x: room.n / 2, y: room.n / 2 }, p = game.player;
  return { p: keepRoomInView(game, { x: lerp(p.x, c.x, k), y: lerp(p.y, c.y, k) }) };
}
// the v0 opening frame lets go after 2 s (called from the play loop through camTarget's caller each frame)
export function tickHold(game) { if (game.camHoldUntil && game.time >= game.camHoldUntil) { game.camHoldUntil = 0; releaseFrame(game); } }

// ---------- transitions (shots 4) ----------
// kinds: wipe (ordinary exit, ash band in the travel direction), match (lost in the maze: same frame, no wipe),
// cut (ts <-> t0 stairs: sound first, hard cut, a small downward jolt going down), fade (everything else: cutscenes,
// rests, warps, loads — unchanged)
const EDGE_SCREEN = { ne: [1, -0.5], sw: [-1, 0.5], nw: [-1, -0.5], se: [1, 0.5] }; // world edge -> screen direction
const OPP = { ne: "sw", sw: "ne", nw: "se", se: "nw" };
export function transitionKind(game, id, edge, pos, info, cam) {
  if (!game.room || game.cg || game.fadeV > 0.01) return { kind: "fade" };
  if (info && info.lost) return { kind: "match", keepCam: cam ? { x: cam.x, y: cam.y } : null };
  if (info && info.cut) return { kind: "cut", down: info.cut === "down" };
  if (edge && !pos) return { kind: "wipe", dir: EDGE_SCREEN[OPP[edge]] }; // travel = out through the opposite edge
  return { kind: "fade" };
}
let wipe = null; // { t0, dur, dir, phase: "in"|"out", done }
function runWipe(game, tr, phase, dur) {
  return new Promise((res) => { wipe = { t0: null, dur, dir: tr.dir, phase, done: res }; });
}
export async function transitionOut(game, tr) {
  if (tr.kind === "fade") return game.fade(1, 0.2);
  if (tr.kind === "wipe") return runWipe(game, tr, "in", 0.18);
  if (tr.kind === "cut") await game.wait(0.15); // the stair sound (content.js) leads the picture by 0.15 s
  // match: nothing — the next room appears in the same frame
}
export async function transitionIn(game, tr) {
  if (tr.kind === "fade") return game.fade(0, 0.25);
  if (game.fadeV > 0) game.fade(0, 0.1);
  if (tr.kind === "wipe") { await game.wait(0.04); return runWipe(game, tr, "out", 0.2); }
  if (tr.kind === "cut" && tr.down) game.shake(2, 0.1);
}
// drawn over everything but the fade (logical px)
export function drawWipe(g, W, H, game) {
  if (!wipe) return;
  if (wipe.t0 === null) wipe.t0 = game.time;
  const u = Math.min(1, (game.time - wipe.t0) / wipe.dur);
  // the band comes in from the side we leave through and runs to the far side; then it pulls away the same way
  const [dx, dy] = wipe.dir, l = Math.hypot(dx, dy), ux = -dx / l, uy = -dy / l;
  const R = Math.hypot(W, H) / 2 + 4, lead = -R + 2 * R * ease(u);
  g.save();
  g.translate(W / 2, H / 2); g.rotate(Math.atan2(uy, ux));
  g.fillStyle = "#3a3a40";
  if (wipe.phase === "in") g.fillRect(-R, -R, lead + R, 2 * R);
  else g.fillRect(lead, -R, R - lead, 2 * R);
  // a ragged ash edge on the moving front
  const ex = wipe.phase === "in" ? lead : lead;
  for (let k = -R; k < R; k += 3) {
    const j = (Math.sin(k * 12.9898 + 7) * 43758.5453) % 1, a = Math.abs(j);
    g.fillStyle = a > 0.5 ? "rgba(200,196,188,0.7)" : "rgba(58,58,64,0.9)";
    g.fillRect(ex + (wipe.phase === "in" ? 1 : -3) + a * 4 * (wipe.phase === "in" ? 1 : -1), k, 2, 2);
  }
  g.restore();
  if (u >= 1) {
    const d = wipe.done;
    if (wipe.phase === "out") wipe = null; else wipe.full = true; // stay covered until the "out" phase starts
    if (d) { d(); if (wipe) wipe.done = null; }
  }
}
// death = story hard cut (shots 4): the sound drops for 0.15 s, then the frame snaps tight on the fallen hero with the
// letterbox in at once; it lets go when the hero stands again (respawn builds a new room, which also clears it)
function deathCut(game) {
  const p = game.player;
  if (!p || !game.room) return;
  if (p.state === "dead" && !game.deathCutT) {
    game.deathCutT = game.time;
    if (audio.musDuck) duck(audio.musDuck, -18, 0.02, 0.15, 0.6, "cut");
  }
  if (game.deathCutT && p.state === "dead" && !game.camHold && game.time - game.deathCutT >= 0.15) { holdFrame(game, { x: p.x, y: p.y, z: 1.3 }, true); game.camHold.death = true; }
  if (game.deathCutT && p.state !== "dead") { game.deathCutT = 0; if (game.camHold && game.camHold.death) { releaseFrame(game); game.lb = 0; } }
}
