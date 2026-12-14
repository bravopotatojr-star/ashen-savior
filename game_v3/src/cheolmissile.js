// The reward magic 「철화 소환(鐵火召喚)」 for V3 (EV-W3 summon, DESIGN_ADD 5, D-34/D-35; port of V1 cheolmissile.js after D-129/D-131).
// After the first win at the plaza (flags.gwVictory) the hero lays a palm toward the ground: a blood-red circle with the armour's
// furnace grating in front of the feet, four far-too-mechanical steel missiles pop out of it like toast, curve up and home on the
// nearest hostile enemies. Four missiles on one target = one ordinary blow. 12 s cooldown (game time).
// V3 numbers (5.2/5.3): range 5 tiles (10x10 room), 7 tiles/s, circle radius 8 px, 1 px grating bars, 4 px missile,
// a pixel-font 「鐵火召喚」. Hooks (main.js): tick (inside the world update), guard (every frame), drawFloor, drawTop, drawHud, drawScreen.
// Input "summon" (engine.js: L, middle click, pad RT, touch 「鐵」). The event's missile sprite lives here too (drawMissile).
import { W, H, T, audio, toScreen, norm, wasPressed, input } from "./engine.js";
import { damageEnemy, WEAPONS } from "./actors.js";

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const rnd = (a, b) => a + Math.random() * (b - a);

// ---- numbers (DESIGN_ADD 5.2, V3 column) ----
const CAST = 0.30, POP = 0.10, FIRE0 = 0.40, FIRE_GAP = 0.06;
// D-177 (user): the summon grows with every plaza win (flags.gwWins, counted apart from the retry taunts): missiles min(4 + wins, 7),
// power min(1 + 0.5 x wins, 2.5); the blow x power is split evenly over the missiles. off(i, n) = bar / launch offset (n = 4: i - 1.5)
export function growth(game) { const f = (game.state && game.state.flags) || {}; const w = f.gwWins ?? (f.gwVictory ? 1 : 0); return { n: Math.min(4 + w, 7), k: Math.min(1 + 0.5 * w, 2.5), wins: w }; }
const off = (i, n = 4) => (i - (n - 1) / 2) * (n > 4 ? 3 / (n - 1) : 1);
const RANGE = 5;            // tiles (V3)
const SPEED = 7;            // tiles/s top speed (V3)
const TURN = (540 * Math.PI) / 180;
const COOL = 12, PIP = 3;
const FIZZLE_AT = 0.20;
const CIRCLE_AHEAD = 0.6;   // tiles in front of the feet
const WITHER = 5;
const STORE = "ashen-cheol-cast"; // a settings key, not a save key (TE-08)
const R_CIRCLE = 8;         // px

window.__cheolSummon = true; // D-122: the first-win card may now name the input

// ---- sounds: own loader, into the game's sfx bus with screen panning ----
const SND = {};
const FILES = ["summon_chant", "summon_circle", "summon_pop", "summon_fizzle", "cheol_impact", "cheol_impact_2", "cheol_impact_3",
  "gw_missile", "hero_eff_cast", "gw_armor_lock2"];
let loading = null;
function loadSounds() {
  if (loading || !audio.ctx) return;
  loading = Promise.all(FILES.map(async (n) => {
    try { const r = await fetch(`assets/sfx/${n}.mp3`); if (r.ok) SND[n] = await audio.ctx.decodeAudioData(await r.arrayBuffer()); } catch { /* stay silent */ }
  }));
}
const LOG = (window.__cmLog = window.__cmLog || []);
const log = (k, extra = {}) => LOG.push({ v: 3, k, t: +(S.clock || 0).toFixed(3), ac: audio.ctx ? +audio.ctx.currentTime.toFixed(4) : null, ...extra });
let impactsLive = 0;
function play(name, vol, o = {}) {
  if (!audio.ctx || !SND[name]) return null;
  const c = audio.ctx;
  if (o.impact) { if (impactsLive >= 3) return null; impactsLive++; } // 5.4: three impacts at once at most
  const s = c.createBufferSource(); s.buffer = SND[name];
  s.playbackRate.value = o.rate || 1;
  const g = c.createGain(); g.gain.value = vol;
  s.connect(g);
  let out = audio.sfxGain;
  if (o.pan != null && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(o.pan, -1, 1); p.connect(out); out = p; }
  g.connect(out);
  s.onended = () => { if (o.impact) impactsLive--; };
  s.start();
  log("snd:" + name, { vol: +vol.toFixed(2) });
  return { s, g };
}
function cut(h, fade = 0.02) {
  if (!h) return;
  try { const t = audio.ctx.currentTime; h.g.gain.cancelScheduledValues(t); h.g.gain.setValueAtTime(h.g.gain.value, t); h.g.gain.linearRampToValueAtTime(0, t + fade); h.s.stop(t + fade + 0.01); } catch { /* done */ }
}
const panAt = (x) => clamp((toScreen(x, 0).x - W / 2) / (W / 2 - 40), -1, 1) * 0.8; // the room spans x 40-280

// ---- state (never saved) ----
const S = { cool: 0, ready: true, cast: null, missiles: [], booms: [], withers: [], clock: 0, firstLine: null, smoke: [] };
window.__CM = S; // console testing only
function seen() { try { return parseInt(localStorage.getItem(STORE) || "0", 10) || 0; } catch { return 99; } }
function markSeen(n) { try { localStorage.setItem(STORE, String(n)); } catch { /* private mode */ } }

export function unlocked(game) { return !!(game.state && game.state.flags && game.state.flags.gwVictory); }

// hostile, alive, hittable: kneeling cultists, villagers/NPCs (not in the enemy list), fleeing or downed beasts are never targets
function hostile(e) {
  return e && !e.dead && !e.intangible && !e.frozen && !e.hidden && e.hp > 0 && !["kneel", "down", "dying", "flee", "rise", "appear"].includes(e.state);
}
function inRoom(e) { return e.x >= 0 && e.x <= 10 && e.y >= 0 && e.y <= 10; } // V3 shows the whole room: "on screen" = in the room
function pickTargets(game) {
  const p = game.player;
  return game.enemies.filter((e) => hostile(e) && inRoom(e) && Math.hypot(e.x - p.x, e.y - p.y) <= RANGE)
    .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y)).slice(0, 4);
}
// 1 -> 4, 2 -> 2+2, 3 -> 2+1+1, 4+ -> 1 each (5.2)
function spread(ts, n = 4) {
  if (n > 4) { const b = spread(ts, 4); for (let i = 4; i < n; i++) b.push(ts[i % ts.length]); return b; } // D-177: missiles 5-7 go round the targets
  if (!ts.length) return [];
  if (ts.length === 1) return [ts[0], ts[0], ts[0], ts[0]];
  if (ts.length === 2) return [ts[0], ts[1], ts[0], ts[1]];
  if (ts.length === 3) return [ts[0], ts[1], ts[0], ts[2]];
  return ts.slice(0, 4);
}
const weapon = (game) => WEAPONS[game.state.weapon] || WEAPONS.gs;

// ---- per-target damage pool: one damageEnemy per target per summon, on its last missile (5.2, D-129 ①) ----
function poolOf(c, e) { let r = c.pools.get(e); if (!r) { r = { e, left: 0, dmg: 0 }; c.pools.set(e, r); } return r; }
function settle(game, c, r) {
  if (r.left > 0 || r.done) return;
  r.done = true;
  if (r.dmg <= 0 || !hostile(r.e)) return;
  const p = game.player, d = norm(r.e.x - p.x, r.e.y - p.y);
  const hp0 = r.e.hp;
  damageEnemy(game, r.e, r.dmg, d, weapon(game)); // hit sound, flash, stagger, shield, kneel rules exactly as one ordinary blow
  log("damage", { type: r.e.type, dmg: +r.dmg.toFixed(3), hp0: +hp0.toFixed(2), hp1: +r.e.hp.toFixed(2) });
}

// ---- tick (game time, inside the world update: pauses, dialogue, menus and cutscenes stop it) ----
export function tick(game, dt, eventOn) {
  const p = game.player;
  if (!p || !game.state || !game.room) return;
  dt = Math.max(0, dt);
  const has = unlocked(game);
  if (has) loadSounds();
  if (S.btnShown !== has) { const b = document.getElementById("tsummon"); if (b) b.classList.toggle("hidden", !has); S.btnShown = has; } // touch: only once earned
  S.clock += dt;
  if (S.room !== game.room) { if (S.cast) cancel(game, "room"); reset(); S.withers = []; S.room = game.room; }
  if (!S.ready) {
    const before = Math.floor(S.cool / PIP);
    S.cool = Math.min(COOL, S.cool + dt);
    if (Math.floor(S.cool / PIP) > before && S.cool >= COOL) { S.ready = true; play("gw_armor_lock2", 0.2, { rate: 1.3 }); log("ready"); }
  }
  const blocked = eventOn || game.room.id === "gw" || game.scripting > 0 || game.dialog || game.menu || game.paused;
  if (S.cast) castTick(game, dt, blocked);
  else if (wasPressed("summon") && has && !blocked && S.ready && p.state === "idle" && !p.carrying) begin(game);
  for (const m of S.missiles) flyTick(game, m, dt);
  S.missiles = S.missiles.filter((m) => !m.gone);
  for (const b of S.booms) b.t += dt;
  S.booms = S.booms.filter((b) => b.t < 0.9);
  for (const s of S.smoke) s.t += dt;
  S.smoke = S.smoke.filter((s) => s.t < 0.8);
  for (const w of S.withers) w.t += dt;
  S.withers = S.withers.filter((w) => w.t < WITHER && w.room === game.room);
  if (S.firstLine) { S.firstLine.t += dt; if (S.firstLine.t > 3.2) S.firstLine = null; }
}

function begin(game) {
  const p = game.player, f = norm(p.face.x, p.face.y);
  const targets = pickTargets(game);
  const n = seen();
  const c = {
    t: 0, x: p.x + f.x * CIRCLE_AHEAD, y: p.y + f.y * CIRCLE_AHEAD, face: f, targets, fizzle: !targets.length,
    brush: n < 3, first: n === 0, popped: false, fired: 0, pools: new Map(), room: game.room,
  };
  S.cast = c;
  p.castSlow = 0.5; // walking allowed at half speed (actors.js)
  const pan = panAt(c.x);
  c.chant = play("summon_chant", 0.9, { pan });
  c.circle = play("summon_circle", 0.8, { pan });
  log("cast", { targets: targets.length, types: targets.map((e) => e.type).join(","), brush: c.brush });
}

// every frame, outside the world update (D-129 (마)): a dialogue, menu, script or pause inside the 0.30 s cancels at no cost
export function guard(game) {
  const c = S.cast;
  if (!c || c.popped || (c.fizzle && c.t >= FIZZLE_AT)) return;
  if (game.mode !== "play" || game.scripting > 0 || game.dialog || game.menu || game.paused || game.room !== c.room) cancel(game, "blocked");
}
function cancel(game, why) {
  const c = S.cast; if (!c) return;
  cut(c.chant, 0.05); cut(c.circle, 0.05);
  if (game.player) game.player.castSlow = null;
  S.cast = null;
  log("cancel", { why });
}

function castTick(game, dt, blocked) {
  const c = S.cast, p = game.player, t0 = c.t;
  c.t += dt;
  const at = (x) => t0 < x && c.t >= x;
  if (!c.popped) {
    if (p.state !== "idle" || blocked || game.room !== c.room) { cancel(game, p.state); return; }
    c.x = p.x + c.face.x * CIRCLE_AHEAD; c.y = p.y + c.face.y * CIRCLE_AHEAD;
  }
  if (at(0.05) && !c.fizzle) play("hero_eff_cast", 0.55, { pan: panAt(p.x) });
  if (c.fizzle) {
    if (at(FIZZLE_AT)) { cut(c.chant, 0.02); cut(c.circle, 0.02); play("summon_fizzle", 0.8, { pan: panAt(c.x) }); p.castSlow = null; log("fizzle"); }
    if (c.t >= FIZZLE_AT + 0.25) S.cast = null;
    return;
  }
  if (at(CAST)) {
    const alive = c.targets.filter((e) => hostile(e));
    const ts = alive.length ? alive : pickTargets(game);
    if (!ts.length) { c.fizzle = true; c.t = FIZZLE_AT - 0.001; return; }
    c.popped = true;
    p.castSlow = null;
    cut(c.chant, 0.02); cut(c.circle, 0.02); // the joke: the choir is cut dead and the toaster dings
    play("summon_pop", 1.0, { pan: panAt(c.x) });
    S.ready = false; S.cool = 0;
    const G = growth(game); c.n = G.n; c.k = G.k; // D-177
    const per = ((weapon(game).dmg + (game.state.smith || 0)) * G.k) / G.n;
    spread(ts, G.n).forEach((e, i) => {
      const r = poolOf(c, e); r.left++;
      S.missiles.push({ i, c, tgt: e, pool: r, per, state: "pop", t: 0, x: c.x, y: c.y, z: 0, vx: 0, vy: 0, vz: 0, sp: 0, gone: false });
    });
    if (c.brush) markSeen(seen() + 1);
    if (c.first) S.firstLine = { t: 0 };
    log("pop", { n: S.missiles.length });
  }
  if (c.t >= FIRE0 + FIRE_GAP * ((c.n || 4) - 1) + 0.4 + 0.4) S.cast = null; // the circle crumbles 0.4 s after the last launch
  else if (c.t >= FIRE0 + FIRE_GAP * ((c.n || 4) - 1) + 0.4 && !c.crumbled) { c.crumbled = true; S.withers.push({ x: c.x, y: c.y, t: 0, room: c.room }); }
}

// grating bar i's spot inside the circle (tiles): four bars across the circle, 3 px apart
function barSpot(c, i) { return { x: c.x + (off(i, c.n) * 3) / T, y: c.y }; }

function flyTick(game, m, dt) {
  m.t += dt;
  const c = m.c;
  if (m.state === "pop") {
    const b = barSpot(c, m.i); m.x = b.x; m.y = b.y;
    const k = clamp((c.t - CAST) / POP, 0, 1);
    m.stretch = k < 0.5 ? lerp(0, 1.2, k / 0.5) : k < 0.8 ? lerp(1.2, 0.9, (k - 0.5) / 0.3) : lerp(0.9, 1.0, (k - 0.8) / 0.2);
    m.z = 3 + 2 * m.stretch;
    if (c.t >= FIRE0 + FIRE_GAP * m.i) {
      m.state = "fly"; m.t = 0;
      const a0 = Math.atan2(c.face.y, c.face.x) + off(m.i, c.n) * 0.7 + rnd(-0.15, 0.15);
      m.sp = 1.3; m.vx = Math.cos(a0) * m.sp; m.vy = Math.sin(a0) * m.sp; m.vz = 100;
      play("gw_missile", 0.35 * Math.sqrt(4 / (c.n || 4)), { /* D-177: 5-7 launches sum to the 4-launch level */  pan: panAt(m.x), rate: rnd(0.97, 1.03) });
      log("launch", { i: m.i });
    }
    return;
  }
  // in flight: a lost target hands over to the nearest other hostile not yet paid (D-129 (라)), else bursts in the air
  if (!hostile(m.tgt)) {
    const old = m.pool; m.pool = null; old.left--; settle(game, c, old);
    const nx = game.enemies.filter((e) => hostile(e) && !(c.pools.get(e) && c.pools.get(e).done) && Math.hypot(e.x - game.player.x, e.y - game.player.y) <= RANGE + 2)
      .sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y))[0];
    if (nx) { m.tgt = nx; m.pool = poolOf(c, nx); m.pool.left++; log("retarget", { i: m.i, type: nx.type }); }
    else { burst(game, m, false); return; }
  }
  const want = Math.atan2(m.tgt.y - m.y, m.tgt.x - m.x), cur = Math.atan2(m.vy, m.vx);
  let d = want - cur; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
  const na = cur + clamp(d, -TURN * dt, TURN * dt);
  m.sp = Math.min(SPEED, m.sp + 9 * dt);
  m.vx = Math.cos(na) * m.sp; m.vy = Math.sin(na) * m.sp;
  m.x += m.vx * dt; m.y += m.vy * dt;
  // height: up first, then down onto the target's chest (10 px)
  const left = Math.hypot(m.tgt.x - m.x, m.tgt.y - m.y);
  m.vz -= 360 * dt;
  if (left < 1.0) m.vz = Math.min(m.vz, ((10 - m.z) / Math.max(0.05, left / m.sp)));
  m.z = Math.max(5, m.z + m.vz * dt);
  if (m.t > 0.04 && Math.floor(m.t / 0.03) !== m.lastPuff) { m.lastPuff = Math.floor(m.t / 0.03); S.smoke.push({ x: m.x, y: m.y, z: m.z, t: 0 }); }
  const hr = Math.max(0.3, (m.tgt.hitR || m.tgt.r || 0.3) * 0.8);
  if (left < hr) burst(game, m, true);
  else if (m.t > 2.0) burst(game, m, false);
}

function burst(game, m, hit) {
  m.gone = true;
  S.booms.push({ x: m.x, y: m.y, z: m.z, t: 0, bits: Array.from({ length: 8 }, () => ({ a: rnd(0, TAU), v: rnd(8, 18) })) });
  const name = ["cheol_impact", "cheol_impact_2", "cheol_impact_3"][Math.floor(Math.random() * 3)];
  play(name, 0.7, { pan: panAt(m.x), rate: rnd(0.97, 1.03), impact: true });
  log(hit ? "impact" : "airburst", { i: m.i, type: m.tgt && m.tgt.type });
  if (m.pool) { if (hit) m.pool.dmg += m.per; m.pool.left--; settle(game, m.c, m.pool); m.pool = null; } // D-129 (다)
}

// ---- drawing (V3: whole pixels) ----
// the steel missile, shared with the plaza event (gwevent.js): len px long (V3 4), 3 px wide; dark nose, white band, ember tail
export function drawMissile(g, x, y, ang, len = 4, stretch = 1) {
  x = Math.round(x); y = Math.round(y);
  const ux = Math.cos(ang), uy = Math.sin(ang), L = Math.max(1, Math.round(len * stretch)), wide = Math.abs(ux) > 0.38 && Math.abs(uy) > 0.38 ? 0 : 1;
  const px = (a, b, col) => { g.fillStyle = col; g.fillRect(Math.round(x + ux * a - uy * b), Math.round(y + uy * a + ux * b), 1, 1); };
  for (let k = 0; k < L; k++) for (let w = -wide; w <= wide; w++) px(k - L / 2, w, k === L - 1 ? "#3c3634" : k === Math.floor(L / 2) - 1 ? "#e8e8ec" : w < 0 ? "#c8c8d0" : "#8a8a92");
  px(-L / 2 - 1, 0, Math.random() < 0.5 ? "#ffb24a" : "#ff6a10");
  if (Math.random() < 0.6) px(-L / 2 - 2, 0, "#ff8a2a");
}

// on the floor, before the actors: the circle and the dry grass
export function drawFloor(g, game) {
  for (const w of S.withers) {
    if (w.room !== game.room) continue;
    const q = toScreen(w.x, w.y), a = 0.32 * Math.min(1, (WITHER - w.t) / 1.2);
    g.fillStyle = `rgba(96,84,52,${a})`;
    g.beginPath(); g.ellipse(Math.round(q.x), Math.round(q.y), 9, 6, 0, 0, TAU); g.fill();
  }
  const c = S.cast;
  if (!c || c.room !== game.room) return;
  const q = toScreen(c.x, c.y), cx = Math.round(q.x), cy = Math.round(q.y);
  const grow = 1 - (1 - clamp(c.t / 0.2, 0, 1)) ** 3;
  let alpha = 1, crumble = 0;
  if (c.fizzle) alpha = clamp(1 - (c.t - FIZZLE_AT) / 0.2, 0, 1);
  const tEnd = FIRE0 + FIRE_GAP * ((c.n || 4) - 1) + 0.4;
  if (c.t > tEnd) crumble = clamp((c.t - tEnd) / 0.4, 0, 1);
  const R = Math.max(1, Math.round(R_CIRCLE * grow)), RY = Math.max(1, Math.round(R * 0.75));
  g.save(); g.globalAlpha = alpha;
  // the ring, pixel by pixel, crumbling from the outside like ash
  g.fillStyle = "#7a1c18";
  const steps = 48;
  for (let i = 0; i < steps; i++) {
    if (crumble > 0 && ((i * 7919) % steps) / steps < crumble) continue;
    const a = (i / steps) * TAU;
    g.fillRect(cx + Math.round(Math.cos(a) * R), cy + Math.round(Math.sin(a) * RY) + Math.round(crumble * 2), 1, 1);
  }
  g.fillStyle = "#3c3634";
  for (let i = 0; i < 8 && crumble < 0.6; i++) { const a = (i / 8) * TAU + 0.2; g.fillRect(cx + Math.round(Math.cos(a) * R), cy + Math.round(Math.sin(a) * RY), 1, 1); }
  // the furnace grating: four 1 px bars light one by one, 0.05 s apart
  const nb = c.n || growth(game).n; // D-177: one bar per missile
  for (let i = 0; i < nb; i++) {
    const on = clamp((c.t - 0.1 - 0.05 * i) / 0.05, 0, 1) * (1 - crumble);
    if (on <= 0) continue;
    g.fillStyle = on > 0.5 ? "#ff8a2a" : "#a8481c";
    const o = off(i, nb), bx = cx + Math.round(o * 3), h = Math.max(1, Math.round(Math.sqrt(Math.max(0, 1 - (o / 2.4) ** 2)) * RY * 0.6));
    g.fillRect(bx, cy - h, 1, h * 2 + 1);
  }
  g.restore();
  // the palm glow while casting (radius 2 -> 4 px, blood red)
  if (!c.popped && !(c.fizzle && c.t > FIZZLE_AT)) {
    const p = game.player, pq = toScreen(p.x, p.y);
    const hx = Math.round(pq.x + c.face.x * 6), hy = Math.round(pq.y - 9 + c.face.y * 3), r = Math.round(2 + 2 * clamp(c.t / CAST, 0, 1));
    g.fillStyle = "rgba(160,24,20,0.45)"; g.fillRect(hx - r, hy - r, r * 2 + 1, r * 2 + 1);
    g.fillStyle = "rgba(220,60,44,0.9)"; g.fillRect(hx - 1, hy - 1, 3, 3);
  }
}

// the pixel brush title 「鐵火召喚」 (D-144 1): hand-set 16x16 1-bit glyphs (no system font, same on every machine), ink with
// a light 1 px rim
const GLYPHS = [
  [ // 鐵
    "...#........#...", "..#.#.......#.#.", ".#...#......#...", "#####..#########", "..#.........#...", "#####.#####.#...",
    "..#...#...#.#...", "#.#.#.#####..#..", "..#..........#.#", "..#...#####..##.", "#####...#...##..", "........#..##.#.",
    "......#####...#.", "........#.....#.", "......#####....#", "...............#",
  ],
  [ // 火
    "................", ".......##.......", ".......##.......", "..#....##....#..", "..##...##...##..", "...##..##..##...",
    "....#..##..#....", ".......##.......", ".......##.......", "......####......", ".....##..##.....", "....##....##....",
    "...##......##...", "..##........##..", ".##..........##.", "................",
  ],
  [ // 召
    "................", ".############...", "......#.....#...", ".....#......#...", "....#.......#...", "..##........#...",
    ".##.......###...", "................", "..###########...", "..#.........#...", "..#.........#...", "..#.........#...",
    "..#.........#...", "..###########...", "................", "................",
  ],
  [ // 喚
    ".........#......", "........#####...", ".......#....#...", "......#########.", "......#.......#.", "#####.#.#...#.#.",
    "#...#.#..#.#..#.", "#...#.#.......#.", "#...#.#########.", "#####.....#.....", "..........#.....", "......#########.",
    ".........#.#....", "........#...#...", "......##.....##.", ".....#.........#",
  ],
];
let brushImg = null;
function brush() {
  if (brushImg) return brushImg;
  const G = 16, GAP = 2, w = GLYPHS.length * G + (GLYPHS.length - 1) * GAP, h = G, ink = new Uint8Array(w * h);
  GLYPHS.forEach((rows, k) => rows.forEach((r, j) => { for (let i = 0; i < G; i++) if (r[i] === "#") ink[j * w + k * (G + GAP) + i] = 1; }));
  const o = document.createElement("canvas"); o.width = w + 2; o.height = h + 2;
  const y = o.getContext("2d");
  y.fillStyle = "rgba(255,244,224,0.7)"; // a 1 px light rim on the four sides of every ink pixel
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (ink[j * w + i]) { y.fillRect(i, j + 1, 1, 1); y.fillRect(i + 2, j + 1, 1, 1); y.fillRect(i + 1, j, 1, 1); y.fillRect(i + 1, j + 2, 1, 1); }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (ink[j * w + i]) { y.fillStyle = "#1a0c0a"; y.fillRect(i + 1, j + 1, 1, 1); }
  return (brushImg = o);
}

// over the world: the brush title, missiles, smoke, bursts
export function drawTop(g, game) {
  const c = S.cast;
  if (c && c.brush && c.room === game.room && !c.fizzle && c.t < 0.35) {
    // D-129 (가)(나): up and gone within 0.35 s, above the hero's head (not over the face)
    const pq = toScreen(game.player.x, game.player.y), a = c.t < 0.1 ? c.t / 0.1 : clamp(1 - (c.t - 0.1) / 0.25, 0, 1);
    const im = brush(), ty = Math.max(2, Math.round(pq.y - 40 - 3 * Math.min(1, c.t / 0.1)));
    g.save(); g.globalAlpha = a; g.drawImage(im, Math.round(pq.x - im.width / 2), ty - im.height); g.restore();
  }
  for (const s of S.smoke) {
    const q = toScreen(s.x, s.y), k = s.t / 0.8;
    g.fillStyle = `rgba(200,196,188,${0.35 * (1 - k)})`; g.fillRect(Math.round(q.x), Math.round(q.y - s.z - k * 3), 1, 1);
  }
  for (const m of S.missiles) {
    const q = toScreen(m.x, m.y);
    if (m.state === "pop") { if (m.c.t >= CAST) drawMissile(g, q.x, q.y - m.z, -Math.PI / 2, 4, m.stretch || 1); continue; }
    drawMissile(g, q.x, q.y - m.z, Math.atan2(m.vy * T - m.vz * 0.4, m.vx * T), 4);
  }
  for (const b of S.booms) {
    const q = toScreen(b.x, b.y), x = Math.round(q.x), y = Math.round(q.y - b.z);
    if (b.t < 0.15) { const r = Math.round(2 + 2 * (b.t / 0.15)); g.fillStyle = `rgba(255,138,42,${0.9 * (1 - b.t / 0.15)})`; g.fillRect(x - r, y - r, r * 2 + 1, r * 2 + 1); }
    for (let i = 0; i < 8; i++) {
      const it = b.bits[i], k = clamp(b.t / 0.9, 0, 1);
      g.fillStyle = `rgba(120,116,112,${0.5 * (1 - k)})`;
      g.fillRect(Math.round(x + Math.cos(it.a) * it.v * k * 0.6 - 1), Math.round(y + Math.sin(it.a) * it.v * k * 0.3 - k * 5 - 1), 2, 2);
    }
    for (let i = 0; i < 3 && b.t < 0.4; i++) {
      const it = b.bits[i], k = b.t / 0.4;
      g.fillStyle = "#b8bcc4"; g.fillRect(Math.round(x + Math.cos(it.a) * it.v * k), Math.round(y + Math.sin(it.a) * it.v * k * 0.5 + 24 * k * k), 1, 1);
    }
  }
}

// HUD (right panel, under the EXP gauge's label): four small missile pips, one fills every 3 s
export function drawHud(g, game) {
  if (!unlocked(game)) return;
  const x0 = 286, y0 = 40;
  for (let i = 0; i < 4; i++) {
    const fill = S.ready ? 1 : clamp((S.cool - i * PIP) / PIP, 0, 1), x = x0 + i * 5;
    g.fillStyle = "#120e0c"; g.fillRect(x, y0, 4, 9);
    g.fillStyle = "#3a2c28"; g.fillRect(x + 1, y0 + 1, 2, 7);
    if (fill > 0) {
      const h = Math.max(1, Math.round(7 * fill));
      g.fillStyle = fill >= 1 ? "#8a8a92" : "#5a5650"; g.fillRect(x + 1, y0 + 8 - h, 2, h);
      if (fill >= 1) { g.fillStyle = "#c8c8d0"; g.fillRect(x + 1, y0 + 1, 2, 2); g.fillStyle = "#ff8a2a"; g.fillRect(x + 1, y0 + 8, 2, 1); }
    }
  }
}

// screen: the hero's one quiet line, the first time only (5.5) - a DOM line so the Korean stays sharp above the 320x240 canvas
let lineEl = null;
export function drawScreen(g, game) {
  const on = !!S.firstLine;
  if (!lineEl && on) {
    lineEl = document.createElement("div");
    lineEl.style.cssText = "position:absolute;pointer-events:none;z-index:6;left:0;width:100%;bottom:calc(var(--s) * 14px);text-align:center;" +
      "font-size:calc(var(--s) * 7px);color:#e8dcc8;";
    lineEl.innerHTML = `<span style="background:rgba(8,6,6,.6);padding:0 calc(var(--s) * 6px)">…불렀더니, 정말 왔다.</span>`;
    (document.getElementById("wrap") || document.body).appendChild(lineEl);
  }
  if (!lineEl) return;
  lineEl.style.display = on ? "" : "none";
  if (on) { const t = S.firstLine.t; lineEl.style.opacity = String(clamp(Math.min(1, t / 0.3, (3.2 - t) / 0.4), 0, 1)); }
}

// the control hint's tail, matched to the device in use (5.5)
export function hintTail(game) {
  if (!game || !unlocked(game)) return "";
  if (input.last === "touch") return " · 鐵 철화 소환"; // UI-CH D-160
  if (input.last === "pad") return " · RT 철화 소환";
  return " · L/가운데 클릭 철화 소환";
}
export function reset() { S.cast = null; S.missiles = []; S.booms = []; S.smoke = []; }
