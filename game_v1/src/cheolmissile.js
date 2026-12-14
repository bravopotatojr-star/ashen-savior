// The reward magic 「철화 소환(鐵火召喚)」 (EV-W1 stage 2, DESIGN_ADD 5, D-34/D-35).
// After the first win at the plaza (flags.gwVictory) the hero lays a palm toward the ground: a solemn circle with the armour's
// furnace grating is drawn in front of the feet, four far-too-mechanical steel missiles pop out of it like toast, curve up and
// home on the nearest hostile enemies. Four missiles on one target = one ordinary blow. 12 s cooldown (game time).
// Hooks (main.js): tick (inside the world update), drawFloor (before the actors), drawTop (over the world), drawHud (top bar),
// drawScreen (first-use line). Input: "summon" (engine.js: L, middle click, pad RT, touch button).
// The event's own missile sprite lives here too (drawMissile) so the plaza fight and the reward draw the same steel.
import { W, H, audio, toScreen, worldVecToScreen, norm, wasPressed, input } from "./engine.js";
import { damageEnemy, WEAPONS } from "./actors.js";

const TAU = Math.PI * 2;
const FONT = "'Noto Serif KR', 'Nanum Myeongjo', Batang, serif";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const rnd = (a, b) => a + Math.random() * (b - a);

// ---- numbers (DESIGN_ADD 5.2) ----
const CAST = 0.30, POP = 0.10, FIRE0 = 0.40, FIRE_GAP = 0.06;
// D-177 (user): the summon grows with every plaza win (flags.gwWins, counted apart from the retry taunts): missiles min(4 + wins, 7),
// power min(1 + 0.5 x wins, 2.5); the blow x power is split evenly over the missiles. off(i, n) = bar / launch offset (n = 4: i - 1.5)
export function growth(game) { const f = (game.state && game.state.flags) || {}; const w = f.gwWins ?? (f.gwVictory ? 1 : 0); return { n: Math.min(4 + w, 7), k: Math.min(1 + 0.5 * w, 2.5), wins: w }; }
const off = (i, n = 4) => (i - (n - 1) / 2) * (n > 4 ? 3 / (n - 1) : 1);
const RANGE = 7;            // tiles (V1)
const SPEED = 9;            // tiles/s top speed
const TURN = (540 * Math.PI) / 180; // rad/s turn cap
const COOL = 12, PIP = 3;   // 12 s, one pip every 3 s
const FIZZLE_AT = 0.20;
const CIRCLE_AHEAD = 0.8;   // tiles in front of the feet
const WITHER = 5;           // s of dry grass where the circle stood
const STORE = "ashen-cheol-cast"; // a settings key, not a save key (TE-08)

window.__cheolSummon = true; // D-122: the first-win card may now name the input

// ---- sounds: own loader, routed into the game's sfx bus with screen panning ----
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
const log = (k, extra = {}) => LOG.push({ k, t: +(S.clock || 0).toFixed(3), ac: audio.ctx ? +audio.ctx.currentTime.toFixed(4) : null, perf: +performance.now().toFixed(1), ...extra });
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
// pan from the world spot's place on screen
function panAt(x, y) {
  const cam = window.__cam || { x: 0, y: 0, z: 1 }, q = toScreen(x, y);
  return clamp(((q.x - cam.x) * cam.z - W / 2) / (W / 2), -1, 1) * 0.8;
}

// ---- state (never saved) ----
const S = { cool: 0, ready: true, cast: null, missiles: [], booms: [], withers: [], clock: 0, firstLine: null, smoke: [] };
window.__CM = S; // console testing only (read / set cool)
function seen() { try { return parseInt(localStorage.getItem(STORE) || "0", 10) || 0; } catch { return 99; } }
function markSeen(n) { try { localStorage.setItem(STORE, String(n)); } catch { /* private mode */ } }

export function unlocked(game) { return !!(game.state && game.state.flags && game.state.flags.gwVictory); }

// hostile, alive, hittable: kneeling cultists, villagers/NPCs (not in the enemy list), fleeing or downed beasts are never targets
function hostile(e) {
  return e && !e.dead && !e.intangible && !e.frozen && !e.hidden && e.hp > 0 && !["kneel", "down", "dying", "flee", "rise", "appear"].includes(e.state);
}
function onScreen(e) {
  const cam = window.__cam || { x: 0, y: 0, z: 1 }, q = toScreen(e.x, e.y);
  const sx = (q.x - cam.x) * cam.z, sy = (q.y - 10 - cam.y) * cam.z;
  return sx >= 0 && sx <= W && sy >= 18 && sy <= H;
}
function pickTargets(game) {
  const p = game.player;
  return game.enemies.filter((e) => hostile(e) && onScreen(e) && Math.hypot(e.x - p.x, e.y - p.y) <= RANGE)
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

// ---- per-target damage pool: one damageEnemy per target per summon, on its last missile (5.2) ----
function poolOf(c, e) { let r = c.pools.get(e); if (!r) { r = { e, left: 0, dmg: 0 }; c.pools.set(e, r); } return r; }
function settle(game, c, r) {
  if (r.left > 0 || r.done) return;
  r.done = true;
  if (r.dmg <= 0 || !hostile(r.e)) return;
  const p = game.player, d = norm(r.e.x - p.x, r.e.y - p.y);
  const w = WEAPONS[game.state.weapon] || WEAPONS.gs;
  const hp0 = r.e.hp;
  damageEnemy(game, r.e, r.dmg, d, w); // hit sound, flash, stagger, shield, kneel rules exactly as one ordinary blow
  log("damage", { type: r.e.type, dmg: +r.dmg.toFixed(3), hp0: +hp0.toFixed(2), hp1: +r.e.hp.toFixed(2) });
}

// ---- tick (game time, inside the world update: pauses, dialogue, menus and cutscenes stop it) ----
export function tick(game, dt, eventOn) {
  const p = game.player;
  if (!p || !game.state) return;
  dt = Math.max(0, dt); // main.js's throttle fallback can hand a frame a timestamp older than the last one
  const has = unlocked(game);
  if (has) loadSounds();
  if (S.btnShown !== has) { const b = document.getElementById("tsummon"); if (b) b.classList.toggle("hidden", !has); S.btnShown = has; } // touch: only once earned
  S.clock += dt;
  if (S.room !== game.room) { if (S.cast) cancel(game, "room"); reset(); S.withers = []; S.room = game.room; }
  // cooldown pips
  if (!S.ready) {
    const before = Math.floor(S.cool / PIP);
    S.cool = Math.min(COOL, S.cool + dt);
    if (Math.floor(S.cool / PIP) > before && S.cool >= COOL) { S.ready = true; play("gw_armor_lock2", 0.2, { rate: 1.3 }); log("ready"); }
  }
  // start
  const blocked = eventOn || game.room.id === "gw" || game.scripting > 0 || game.dialog || game.menu || game.paused;
  if (S.cast) castTick(game, dt, blocked);
  else if (wasPressed("summon") && unlocked(game) && !blocked && S.ready && p.state === "idle" && !p.carrying) begin(game); // t = 0 on the press frame
  // missiles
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
    brush: n < 3, first: n === 0, popped: false, fired: 0, pools: new Map(), sndBars: 0, room: game.room,
  };
  S.cast = c;
  p.castSlow = 0.5; // walking allowed at half speed (actors.js)
  const pan = panAt(c.x, c.y);
  c.chant = play("summon_chant", 0.9, { pan });
  c.circle = play("summon_circle", 0.8, { pan });
  log("cast", { targets: targets.length, types: targets.map((e) => e.type).join(","), brush: c.brush });
}

// every frame, outside the world update (D-129 (마)): a dialogue, menu, script or pause that starts inside the 0.30 s cancels the cast
// at no cost, so the choir never runs on into a cutscene
export function guard(game) {
  const c = S.cast;
  if (!c || c.popped || (c.fizzle && c.t >= FIZZLE_AT)) return;
  if (game.mode !== "play" || game.scripting > 0 || game.dialog || game.menu || game.paused || game.room !== c.room) cancel(game, "blocked");
}
function cancel(game, why) {
  const c = S.cast; if (!c) return;
  cut(c.chant, 0.05); cut(c.circle, 0.05);
  game.player.castSlow = null;
  S.cast = null;
  log("cancel", { why });
}

function castTick(game, dt, blocked) {
  const c = S.cast, p = game.player, t0 = c.t;
  c.t += dt;
  const at = (x) => t0 < x && c.t >= x;
  // the hero keeps the palm down until the missiles are up; a roll, a swing or a hit before that cancels it at no cost
  if (!c.popped) {
    if (p.state !== "idle" || blocked || game.room !== c.room) { cancel(game, p.state); return; }
    c.x = p.x + c.face.x * CIRCLE_AHEAD; c.y = p.y + c.face.y * CIRCLE_AHEAD; // the circle stays in front of the walking feet
  }
  if (at(0.05) && !c.fizzle) play("hero_eff_cast", 0.55, { pan: panAt(p.x, p.y) });
  if (c.fizzle) {
    if (at(FIZZLE_AT)) { cut(c.chant, 0.02); cut(c.circle, 0.02); play("summon_fizzle", 0.8, { pan: panAt(c.x, c.y) }); p.castSlow = null; log("fizzle"); }
    if (c.t >= FIZZLE_AT + 0.25) S.cast = null;
    return;
  }
  if (at(CAST)) {
    // the targets are taken again: anyone who died in the 0.3 s is replaced; nobody left = a fizzle, no cooldown
    const alive = c.targets.filter((e) => hostile(e));
    const ts = alive.length ? alive : pickTargets(game);
    if (!ts.length) { c.fizzle = true; c.t = FIZZLE_AT - 0.001; return; }
    c.popped = true;
    p.castSlow = null;
    cut(c.chant, 0.02); cut(c.circle, 0.02); // the joke: the choir is cut dead and the toaster dings
    play("summon_pop", 1.0, { pan: panAt(c.x, c.y) });
    S.ready = false; S.cool = 0;
    const G = growth(game); c.n = G.n; c.k = G.k; // D-177
    const per = (((WEAPONS[game.state.weapon] || WEAPONS.gs).dmg + (game.state.smith || 0)) * G.k) / G.n;
    spread(ts, G.n).forEach((e, i) => {
      const r = poolOf(c, e); r.left++;
      S.missiles.push({ i, c, tgt: e, pool: r, per, state: "pop", t: 0, x: c.x, y: c.y, z: 0, vx: 0, vy: 0, vz: 0, sp: 0, trail: [], gone: false });
    });
    if (c.brush) markSeen(seen() + 1);
    if (c.first) S.firstLine = { t: 0 };
    log("pop", { n: S.missiles.length });
  }
  if (c.t >= FIRE0 + FIRE_GAP * ((c.n || 4) - 1) + 0.4 + 0.4) S.cast = null; // the circle crumbles 0.4 s after the last launch
  else if (c.t >= FIRE0 + FIRE_GAP * ((c.n || 4) - 1) + 0.4 && !c.crumbled) { c.crumbled = true; S.withers.push({ x: c.x, y: c.y, t: 0, room: c.room }); }
}

// grating bar i's spot inside the circle (world tiles)
function barSpot(c, i) { const o = off(i, c.n); return { x: c.x + o * 0.12 * 1.4, y: c.y - o * 0.12 * 1.4 }; }

function flyTick(game, m, dt) {
  m.t += dt;
  const c = m.c;
  if (m.state === "pop") {
    const b = barSpot(c, m.i); m.x = b.x; m.y = b.y;
    const k = clamp((c.t - CAST) / POP, 0, 1);
    m.stretch = k < 0.5 ? lerp(0, 1.2, k / 0.5) : k < 0.8 ? lerp(1.2, 0.9, (k - 0.5) / 0.3) : lerp(0.9, 1.0, (k - 0.8) / 0.2);
    m.z = 4 + 3 * m.stretch;
    if (c.t >= FIRE0 + FIRE_GAP * m.i) {
      m.state = "fly"; m.t = 0; m.d0 = Math.max(1, Math.hypot(m.tgt.x - m.x, m.tgt.y - m.y));
      const a0 = Math.atan2(c.face.y, c.face.x) + off(m.i, c.n) * 0.7 + rnd(-0.15, 0.15);
      m.sp = 1.6; m.vx = Math.cos(a0) * m.sp; m.vy = Math.sin(a0) * m.sp; m.vz = 150;
      play("gw_missile", 0.35 * Math.sqrt(4 / (c.n || 4)), { /* D-177: 5-7 launches sum to the 4-launch level */  pan: panAt(m.x, m.y), rate: rnd(0.97, 1.03) });
      log("launch", { i: m.i });
    }
    return;
  }
  // in flight: a lost target (dead, kneeling, fled) hands over to the nearest other hostile, else the missile bursts in the air
  if (!hostile(m.tgt)) {
    const old = m.pool; m.pool = null; old.left--; settle(game, c, old);
    // D-129 (라): a target already paid this summon is not taken again (one damageEnemy per target per summon)
    const nx = game.enemies.filter((e) => hostile(e) && !(c.pools.get(e) && c.pools.get(e).done) && Math.hypot(e.x - game.player.x, e.y - game.player.y) <= RANGE + 2)
      .sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y))[0];
    if (nx) { m.tgt = nx; m.pool = poolOf(c, nx); m.pool.left++; log("retarget", { i: m.i, type: nx.type }); }
    else { burst(game, m, false); return; }
  }
  const want = Math.atan2(m.tgt.y - m.y, m.tgt.x - m.x), cur = Math.atan2(m.vy, m.vx);
  let d = want - cur; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
  const na = cur + clamp(d, -TURN * dt, TURN * dt);
  m.sp = Math.min(SPEED, m.sp + 11 * dt); // flights of ~0.5 s (close) to ~0.8 s (7 tiles)
  m.vx = Math.cos(na) * m.sp; m.vy = Math.sin(na) * m.sp;
  m.x += m.vx * dt; m.y += m.vy * dt;
  // height: up first, then down onto the target's chest (12 px)
  const left = Math.hypot(m.tgt.x - m.x, m.tgt.y - m.y);
  m.vz -= 520 * dt;
  if (left < 1.2) m.vz = Math.min(m.vz, ((12 - m.z) / Math.max(0.05, left / m.sp)));
  m.z = Math.max(6, m.z + m.vz * dt);
  m.trail.push({ x: m.x, y: m.y, z: m.z, t: S.clock });
  while (m.trail.length && S.clock - m.trail[0].t > 0.8) m.trail.shift();
  if (m.t > 0.04 && m.trail.length % 2 === 0) S.smoke.push({ x: m.x, y: m.y, z: m.z, t: 0 });
  const hr = Math.max(0.3, (m.tgt.hitR || m.tgt.r || 0.3) * 0.8);
  if (left < hr) burst(game, m, true);
  else if (m.t > 2.0) burst(game, m, false);
}

function burst(game, m, hit) {
  m.gone = true;
  S.booms.push({ x: m.x, y: m.y, z: m.z, t: 0, s: Math.random(), bits: Array.from({ length: 8 }, () => ({ a: rnd(0, TAU), v: rnd(10, 26) })) });
  const name = ["cheol_impact", "cheol_impact_2", "cheol_impact_3"][Math.floor(Math.random() * 3)];
  play(name, 0.7, { pan: panAt(m.x, m.y), rate: rnd(0.97, 1.03), impact: true });
  log(hit ? "impact" : "airburst", { i: m.i, type: m.tgt && m.tgt.type });
  // D-129 (다): a timed-out missile still closes its share, so the target's other hits are paid
  if (m.pool) { if (hit) m.pool.dmg += m.per; m.pool.left--; settle(game, m.c, m.pool); m.pool = null; }
}

// ---- drawing ----
// the event's steel missile (gwevent.js uses it for the plaza fight too): grey body, white stripe, ember tail
export function drawMissile(g, x, y, ang, len = 6, stretch = 1) {
  g.save(); g.translate(x, y); g.rotate(ang); g.scale(stretch, 1);
  const k = len / 6;
  g.fillStyle = "#ff8a2a"; g.fillRect((-7 - Math.random() * 3) * k, -1 * k, 4 * k, 2 * k);
  g.fillStyle = "#8a8a92"; g.fillRect(-4 * k, -1.2 * k, 6 * k, 2.4 * k);
  g.fillStyle = "#c8c8d0"; g.fillRect(1 * k, -0.8 * k, 2 * k, 1.6 * k);
  g.fillStyle = "#e8e8ec"; g.fillRect(-1.6 * k, -1.2 * k, 0.6 * k, 2.4 * k);
  g.restore();
}

// on the floor, before the actors: the circle and the dry grass
export function drawFloor(g, game) {
  for (const w of S.withers) {
    if (w.room !== game.room) continue;
    const q = toScreen(w.x, w.y), a = 0.32 * Math.min(1, (WITHER - w.t) / 1.2);
    g.fillStyle = `rgba(96,84,52,${a})`;
    g.beginPath(); g.ellipse(q.x, q.y, 12, 6, 0, 0, TAU); g.fill();
  }
  const c = S.cast;
  if (!c || c.room !== game.room) return;
  const q = toScreen(c.x, c.y);
  const grow = 1 - (1 - clamp(c.t / 0.2, 0, 1)) ** 3; // ease-out 0.2 s
  let alpha = 1, crumble = 0;
  if (c.fizzle) alpha = clamp(1 - (c.t - FIZZLE_AT) / 0.2, 0, 1);
  const tEnd = FIRE0 + FIRE_GAP * ((c.n || 4) - 1) + 0.4;
  if (c.t > tEnd) crumble = clamp((c.t - tEnd) / 0.4, 0, 1);
  const R = 10 * grow;
  g.save(); g.globalAlpha = alpha;
  // the ring: blood red, crumbling from the outside like ash
  g.strokeStyle = "#7a1c18"; g.lineWidth = 1.5;
  if (crumble <= 0) { g.beginPath(); g.ellipse(q.x, q.y, R, R / 2, 0, 0, TAU); g.stroke(); }
  else {
    for (let i = 0; i < 24; i++) {
      if (((i * 7919) % 24) / 24 < crumble) continue;
      const a0 = (i / 24) * TAU, a1 = ((i + 1) / 24) * TAU;
      g.beginPath(); g.ellipse(q.x, q.y + crumble * 2, R, R / 2, 0, a0, a1); g.stroke();
    }
  }
  // eight rivets
  g.fillStyle = "#3c3634";
  for (let i = 0; i < 8 && crumble < 0.6; i++) { const a = (i / 8) * TAU; g.fillRect(q.x + Math.cos(a) * R - 0.6, q.y + Math.sin(a) * R * 0.5 - 0.6, 1.2, 1.2); }
  // the furnace grating: four bars light one by one, 0.05 s apart
  g.globalCompositeOperation = "lighter";
  const nb = c.n || growth(game).n; // D-177: one bar per missile
  for (let i = 0; i < nb; i++) {
    const on = clamp((c.t - 0.1 - 0.05 * i) / 0.05, 0, 1) * (1 - crumble);
    if (on <= 0) continue;
    g.fillStyle = `rgba(255,138,42,${0.9 * on})`;
    const o = off(i, nb), bx = q.x + o * 3.6, h = Math.sqrt(Math.max(0, 1 - (o / 2.2) ** 2)) * R * 0.42;
    g.fillRect(bx - 0.5, q.y - h, 1, h * 2);
  }
  g.restore();
  // the palm glow while casting (the standing frame stays; the sword is not drawn outside attacks)
  if (!c.popped && !(c.fizzle && c.t > FIZZLE_AT)) {
    const p = game.player, pq = toScreen(p.x, p.y), fv = worldVecToScreen(c.face.x, c.face.y), fl = Math.hypot(fv.x, fv.y) || 1;
    const hx = pq.x + (fv.x / fl) * 6, hy = pq.y - 11 + (fv.y / fl) * 3, r = 2 + 2 * clamp(c.t / CAST, 0, 1);
    g.save(); g.globalCompositeOperation = "lighter";
    const gr = g.createRadialGradient(hx, hy, 0, hx, hy, r * 1.8);
    gr.addColorStop(0, "rgba(220,60,44,0.9)"); gr.addColorStop(1, "rgba(160,24,20,0)");
    g.fillStyle = gr; g.beginPath(); g.arc(hx, hy, r * 1.8, 0, TAU); g.fill();
    g.restore();
  }
}

// over the world: the brush title, missiles, smoke, bursts
export function drawTop(g, game) {
  const c = S.cast;
  if (c && c.brush && c.room === game.room && !c.fizzle && c.t < 0.35) {
    // D-129 (가)(나): up and gone within 0.35 s, above the hero's head box (not over the face)
    const pq = toScreen(game.player.x, game.player.y), q = toScreen(c.x, c.y), a = c.t < 0.1 ? c.t / 0.1 : clamp(1 - (c.t - 0.1) / 0.25, 0, 1);
    const ty = Math.min(q.y - 34, pq.y - 52) - 3 * Math.min(1, c.t / 0.1);
    g.save(); g.globalAlpha = a; g.font = `bold 9px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle";
    g.lineWidth = 2.5; g.strokeStyle = "rgba(255,244,224,0.55)"; g.strokeText("鐵火召喚", q.x, ty);
    g.fillStyle = "#1a0c0a"; g.fillText("鐵火召喚", q.x, ty);
    g.restore();
  }
  for (const s of S.smoke) {
    const q = toScreen(s.x, s.y), k = s.t / 0.8;
    g.fillStyle = `rgba(200,196,188,${0.35 * (1 - k)})`; g.fillRect(q.x - 1, q.y - s.z - 1 - k * 3, 2, 2);
  }
  for (const m of S.missiles) {
    const q = toScreen(m.x, m.y);
    if (m.state === "pop") { if (m.c.t >= CAST) drawMissile(g, q.x, q.y - m.z, -Math.PI / 2, 6, m.stretch || 1); continue; }
    const v = worldVecToScreen(m.vx, m.vy), ang = Math.atan2(v.y - m.vz, v.x);
    drawMissile(g, q.x, q.y - m.z, ang, 6);
  }
  for (const b of S.booms) {
    const q = toScreen(b.x, b.y), y = q.y - b.z;
    if (b.t < 0.15) {
      const k = b.t / 0.15;
      g.save(); g.globalCompositeOperation = "lighter";
      g.fillStyle = `rgba(255,138,42,${0.9 * (1 - k)})`; g.beginPath(); g.arc(q.x, y, 6 * (0.5 + 0.5 * k), 0, TAU); g.fill();
      g.restore();
    }
    for (let i = 0; i < 8; i++) { // grey smoke
      const it = b.bits[i], k = clamp(b.t / 0.9, 0, 1);
      g.fillStyle = `rgba(120,116,112,${0.5 * (1 - k)})`;
      g.fillRect(q.x + Math.cos(it.a) * it.v * k * 0.6 - 1.5, y + Math.sin(it.a) * it.v * k * 0.3 - k * 6 - 1.5, 3, 3);
    }
    for (let i = 0; i < 3 && b.t < 0.4; i++) { // iron chips
      const it = b.bits[i], k = b.t / 0.4;
      g.fillStyle = "#b8bcc4"; g.fillRect(q.x + Math.cos(it.a) * it.v * k, y + Math.sin(it.a) * it.v * k * 0.5 + 30 * k * k, 1, 1);
    }
  }
}

// HUD: four small missile pips next to the level number; one fills every 3 s
export function drawHud(g, game) {
  if (!unlocked(game)) return;
  const x0 = 186, y0 = 4;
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

// screen: the hero's one quiet line, the first time only (5.5)
export function drawScreen(g, game) {
  if (!S.firstLine) return;
  const t = S.firstLine.t, a = Math.min(1, t / 0.3, (3.2 - t) / 0.4);
  g.save(); g.globalAlpha = clamp(a, 0, 1);
  g.font = `7px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = "rgba(8,6,6,0.6)"; g.fillRect(W / 2 - 70, H - 26, 140, 13);
  g.fillStyle = "#e8dcc8"; g.fillText("…불렀더니, 정말 왔다.", W / 2, H - 19.5);
  g.restore();
}

// the control hint's tail, matched to the device in use (5.5)
export function hintTail(game) {
  if (!game || !unlocked(game)) return "";
  if (input.last === "touch") return " · 鐵 철화 소환"; // UI-CH D-160 (the touch button is 鐵)
  if (input.last === "pad") return " · RT 철화 소환";
  return " · L/가운데 클릭 철화 소환";
}
// leaving a room or the title: drop what flies
export function reset() { S.cast = null; S.missiles = []; S.booms = []; S.smoke = []; }
