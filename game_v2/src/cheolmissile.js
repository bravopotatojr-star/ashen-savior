// The reward magic "Cheolhwa summon" (鐵火召喚, DESIGN_ADD 5, D-34/D-35, V2 numbers D-153 ④) for the 3D version.
// After the first win at the plaza (flags.gwVictory) the hero lowers the left palm: a blood-red ground decal with the armour's
// four furnace bars, and from its bars four far-too-industrial steel missiles pop up like toast and curve onto the nearest
// hostiles (the locked target takes all four). One damageEnemy per target per summon with the pooled damage (= one ordinary
// blow when all four hit one target). Cooldown 12 s (four pips beside LV). Keyboard L, pad RT (button 7), touch 鐵 button;
// V2 has no mouse button for it (the middle button is the lock). Nothing here is saved: the title count lives in the
// settings key "ashen-cheol-cast" (TE-08).
import { THREE, R, audio, input, wasPressed, clamp, lerp } from "./core.js";
import { WEAPONS, damageEnemy } from "./actors.js";
import { ground } from "./world.js";

const V3 = THREE.Vector3;
const CAST = 0.30, POP = 0.10, FIRE0 = 0.40, FIRE_GAP = 0.06;
// D-177 (user): the summon grows with every plaza win (flags.gwWins, counted apart from the retry taunts): missiles min(4 + wins, 7),
// power min(1 + 0.5 x wins, 2.5); the blow x power is split evenly over the missiles. off(i, n) = bar / launch offset (n = 4: i - 1.5)
export function growth(game) { const f = (game.state && game.state.flags) || {}; const w = f.gwWins ?? (f.gwVictory ? 1 : 0); return { n: Math.min(4 + w, 7), k: Math.min(1 + 0.5 * w, 2.5), wins: w }; }
const off = (i, n = 4) => (i - (n - 1) / 2) * (n > 4 ? 3 / (n - 1) : 1);
const RANGE = 14;          // m (V2)
const SPEED = 18;          // m/s top speed (V2)
const TURN = (540 * Math.PI) / 180;
const COOL = 12, PIP = 3;
const FIZZLE_AT = 0.20;
const CIRCLE_AHEAD = 1.4;  // m in front of the feet
const R_CIRCLE = 1.2;      // m
const STORE = "ashen-cheol-cast";
const rnd = (a, b) => a + Math.random() * (b - a);
window.__cheolSummon = true; // D-122: the first-win card may now name the input

// ---- sounds: own loader, into the game's sfx bus ----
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
const log = (k, extra = {}) => LOG.push({ v: 2, k, t: +(S.clock || 0).toFixed(3), ac: audio.ctx ? +audio.ctx.currentTime.toFixed(4) : null, ...extra });
let impactsLive = 0;
const _p = new V3();
function panAt(x, z) { // screen-side pan from the camera (D-27)
  _p.set(x, 1, z).project(R.camera);
  return clamp(_p.x, -1, 1) * 0.8;
}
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

// ---- state (never saved) ----
const S = { cool: 0, ready: true, cast: null, missiles: [], booms: [], clock: 0, firstLine: null, built: false };
window.__CM = S; // console testing only
function seen() { try { return parseInt(localStorage.getItem(STORE) || "0", 10) || 0; } catch { return 99; } }
function markSeen(n) { try { localStorage.setItem(STORE, String(n)); } catch { /* private mode */ } }
export function unlocked(game) { return !!(game.state && game.state.flags && game.state.flags.gwVictory); }
export function hintTail(game) {
  if (!game || !unlocked(game)) return "";
  return input.last === "pad" ? " · RT 철화 소환" : input.last === "touch" ? " · 鐵 철화 소환" : " · L 철화 소환"; // UI-CH D-160
}

// hostile, alive, hittable: kneeling cultists, villagers/NPCs (not in the enemy list), fleeing or downed beasts are never targets
function hostile(e) {
  return e && !e.dead && !e.intangible && !e.frozen && !e.hidden && e.hp > 0 && !["kneel", "down", "dying", "flee", "rise", "appear"].includes(e.state);
}
function onScreen(e) { _p.set(e.x, (e.y || 0) + 1, e.z).project(R.camera); return _p.z < 1 && Math.abs(_p.x) <= 1 && Math.abs(_p.y) <= 1; }
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function pickTargets(game) {
  const p = game.player;
  const ok = (e) => hostile(e) && onScreen(e) && dist(e, p) <= RANGE;
  if (game.lock && ok(game.lock)) return [game.lock]; // 5.2 V2: the locked target takes all four
  return game.enemies.filter(ok).sort((a, b) => dist(a, p) - dist(b, p)).slice(0, 4);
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
  const p = game.player, dx = r.e.x - p.x, dz = r.e.z - p.z, l = Math.hypot(dx, dz) || 1;
  const hp0 = r.e.hp;
  damageEnemy(game, r.e, r.dmg, { x: dx / l, z: dz / l }, weapon(game)); // flash, stagger, shield, kneel rules exactly as one ordinary blow
  log("damage", { type: r.e.type, dmg: +r.dmg.toFixed(3), hp0: +hp0.toFixed(2), hp1: +r.e.hp.toFixed(2) });
}

// ---- meshes (built once): the ground decal, eight steel missiles, small bursts ----
const M = { decal: null, ms: [], booms: [], smoke: [] };
function build() {
  if (S.built) return;
  S.built = true;
  const cv = document.createElement("canvas"); cv.width = cv.height = 128; const x = cv.getContext("2d");
  x.strokeStyle = "#c0281e"; x.lineWidth = 6; x.beginPath(); x.arc(64, 64, 56, 0, Math.PI * 2); x.stroke();
  x.fillStyle = "#d8d0c8"; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; x.fillRect(64 + Math.cos(a) * 56 - 3, 64 + Math.sin(a) * 56 - 3, 6, 6); }
  const ring = new THREE.CanvasTexture(cv);
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(R_CIRCLE * 2, R_CIRCLE * 2), new THREE.MeshBasicMaterial({ map: ring, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  disc.rotation.x = -Math.PI / 2; g.add(disc);
  const bars = [];
  for (let i = 0; i < 7; i++) { // D-177: up to 7 bars (one per missile), placed and shown per cast in draw()
    const b = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 1.1), new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    b.rotation.x = -Math.PI / 2; b.position.set((i - 1.5) * 0.34, 0.01, 0); g.add(b); bars.push(b);
  }
  g.visible = false; R.scene.add(g); M.decal = { g, disc, bars };
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.5, 6), new THREE.MeshToonMaterial({ color: 0x6a6a70 })); body.rotation.x = Math.PI / 2; m.add(body);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.05, 6), new THREE.MeshBasicMaterial({ color: 0xf0ece4 })); band.rotation.x = Math.PI / 2; band.position.z = 0.08; m.add(band);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 6), new THREE.MeshToonMaterial({ color: 0x3a3a40 })); nose.rotation.x = Math.PI / 2; nose.position.z = 0.33; m.add(nose);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.28, 6), new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending })); tail.rotation.x = -Math.PI / 2; tail.position.z = -0.38; m.add(tail);
    m.visible = false; R.scene.add(m); M.ms.push(m);
  }
  for (let i = 0; i < 8; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    b.visible = false; R.scene.add(b); M.booms.push(b);
  }
  for (let i = 0; i < 48; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.07, 5, 4), new THREE.MeshBasicMaterial({ color: 0xd8d2c8, transparent: true, opacity: 0, depthWrite: false }));
    s.visible = false; R.scene.add(s); M.smoke.push({ m: s, t: 9 });
  }
}

// ---- tick (game time, inside the world update: pauses, dialogue, menus and cutscenes stop it) ----
export function tick(game, dt, eventOn) {
  const p = game.player;
  if (!p || !game.state) return;
  dt = Math.max(0, dt);
  const has = unlocked(game);
  if (has) { loadSounds(); build(); }
  if (S.btnShown !== has) { const b = document.getElementById("tsummon"); if (b) b.classList.toggle("hidden", !has); S.btnShown = has; } // touch: only once earned
  S.clock += dt;
  if (!S.ready) {
    const before = Math.floor(S.cool / PIP);
    S.cool = Math.min(COOL, S.cool + dt);
    if (Math.floor(S.cool / PIP) > before && S.cool >= COOL) { S.ready = true; play("gw_armor_lock2", 0.2, { rate: 1.3 }); log("ready"); }
  }
  const blocked = eventOn || p.x > 1500 || game.scripting > 0 || !!game.dialog || !!game.menu || game.paused; // the plaza (x > 1500) never, D-129 ③
  if (S.cast) castTick(game, dt, blocked);
  else if (wasPressed("summon") && has && !blocked && S.ready && p.state === "idle" && !p.carrying) begin(game);

  for (const m of S.missiles) flyTick(game, m, dt);
  S.missiles = S.missiles.filter((m) => !m.gone);
  for (const b of S.booms) b.t += dt;
  S.booms = S.booms.filter((b) => b.t < 0.6);
  if (S.firstLine) { S.firstLine.t += dt; if (S.firstLine.t > 3.2) S.firstLine = null; }
}

function begin(game) {
  const p = game.player, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
  const targets = pickTargets(game);
  const n = seen();
  const c = {
    t: 0, x: p.x + fx * CIRCLE_AHEAD, z: p.z + fz * CIRCLE_AHEAD, fx, fz, targets, fizzle: !targets.length,
    brush: n < 3, first: n === 0, popped: false, pools: new Map(),
  };
  S.cast = c;
  p.castSlow = 0.5; // walking allowed at half speed (actors.js)
  const pan = panAt(c.x, c.z);
  c.chant = play("summon_chant", 0.9, { pan });
  c.circle = play("summon_circle", 0.8, { pan });
  log("cast", { targets: targets.length, types: targets.map((e) => e.type).join(","), brush: c.brush, lock: !!game.lock });
}

// every frame, outside the world update (D-129 (마)): a dialogue, menu, script or pause inside the 0.30 s cancels at no cost
export function guard(game) {
  const c = S.cast;
  if (!c || c.popped || (c.fizzle && c.t >= FIZZLE_AT)) return;
  if (game.mode !== "play" || game.scripting > 0 || game.dialog || game.menu || game.paused) cancel(game, "blocked");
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
    if (p.state !== "idle" || blocked) { cancel(game, p.state); return; }
    c.x = p.x + c.fx * CIRCLE_AHEAD; c.z = p.z + c.fz * CIRCLE_AHEAD;
  }
  if (at(0.05) && !c.fizzle) play("hero_eff_cast", 0.55, { pan: panAt(p.x, p.z) });
  if (c.fizzle) {
    if (at(FIZZLE_AT)) { cut(c.chant, 0.02); cut(c.circle, 0.02); play("summon_fizzle", 0.8, { pan: panAt(c.x, c.z) }); p.castSlow = null; log("fizzle"); }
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
    play("summon_pop", 1.0, { pan: panAt(c.x, c.z) });
    S.ready = false; S.cool = 0;
    const G = growth(game); c.n = G.n; c.k = G.k; // D-177
    const per = ((weapon(game).dmg + (game.state.smith || 0)) * G.k) / G.n;
    spread(ts, G.n).forEach((e, i) => {
      const r = poolOf(c, e); r.left++;
      S.missiles.push({ i, c, tgt: e, pool: r, per, state: "pop", t: 0, pos: new V3(), vel: new V3(), sp: 0, gone: false, mesh: M.ms.find((m) => !m.visible && !S.missiles.some((k) => k.mesh === m)) });
    });
    if (c.brush) markSeen(seen() + 1);
    if (c.first) S.firstLine = { t: 0 };
    log("pop", { n: S.missiles.length });
  }
  if (c.t >= FIRE0 + FIRE_GAP * ((c.n || 4) - 1) + 0.4 + 0.4) S.cast = null; // the circle crumbles 0.4 s after the last launch
}

// D-153 (4): the left arm is mandatory - the palm lowers toward the circle in front (shoulder forward-down, elbow nearly straight),
// held through the pop, then back over 0.25 s; a small glow sits in the palm. Applied after updatePlayer posed the rig.
let palm = null, armW = 0;
export function armPose(game, dt) {
  if (!game.player || !game.player.rig) return;
  const rig = game.player.rig, c = S.cast;
  const want = c && !(c.fizzle && c.t >= FIZZLE_AT) && !(c.popped && c.t > FIRE0 + FIRE_GAP * ((c.n || 4) - 1)) ? 1 : 0;
  armW = want ? Math.min(1, armW + dt / 0.12) : Math.max(0, armW - dt / 0.25);
  if (rig && rig.armL && armW > 0) {
    const a = rig.armL, k = armW * armW * (3 - 2 * armW);
    a.rotation.x = lerp(a.rotation.x, -1.05, k); a.rotation.z = lerp(a.rotation.z, 0.18, k); a.rotation.y = lerp(a.rotation.y, 0, k);
    if (a.userData.elbow) a.userData.elbow.rotation.x = lerp(a.userData.elbow.rotation.x, -0.15, k);
  }
  if (!palm && S.built) {
    palm = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff6a2a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    R.scene.add(palm);
  }
  if (palm) {
    palm.visible = armW > 0.01 && !!(rig && rig.armL);
    if (palm.visible) { rig.root.updateMatrixWorld(true); rig.armL.userData.hand.getWorldPosition(palm.position); palm.material.opacity = 0.8 * armW * (0.8 + 0.2 * Math.sin(S.clock * 30)); palm.scale.setScalar(1 + armW * 0.6); }
  }
}
function barSpot(c, i, v) { const rx = c.fz, rz = -c.fx, o = off(i, c.n); return v.set(c.x + rx * o * 0.34, ground(c.x, c.z), c.z + rz * o * 0.34); }
const _a = new V3(), _b = new V3();
function flyTick(game, m, dt) {
  m.t += dt;
  const c = m.c;
  if (m.state === "pop") {
    barSpot(c, m.i, m.pos);
    const k = clamp((c.t - CAST) / POP, 0, 1);
    const st = k < 0.5 ? lerp(0, 1.2, k / 0.5) : k < 0.8 ? lerp(1.2, 0.9, (k - 0.5) / 0.3) : lerp(0.9, 1.0, (k - 0.8) / 0.2);
    m.pos.y += 0.3 * st; m.stretch = st;
    if (c.t >= FIRE0 + FIRE_GAP * m.i) {
      m.state = "fly"; m.t = 0;
      const a0 = Math.atan2(c.fx, c.fz) + off(m.i, c.n) * 0.7 + rnd(-0.15, 0.15);
      m.sp = 3; m.vel.set(Math.sin(a0) * 3, 9, Math.cos(a0) * 3);
      play("gw_missile", 0.35 * Math.sqrt(4 / (c.n || 4)), { /* D-177: 5-7 launches sum to the 4-launch level */  pan: panAt(m.pos.x, m.pos.z), rate: rnd(0.97, 1.03) });
      log("launch", { i: m.i });
    }
    return;
  }
  // in flight: a lost target hands over to the nearest other hostile not yet paid (D-129 (라)), else bursts in the air
  if (!hostile(m.tgt)) {
    const old = m.pool; m.pool = null; old.left--; settle(game, c, old);
    const nx = game.enemies.filter((e) => hostile(e) && !(c.pools.get(e) && c.pools.get(e).done) && dist(e, game.player) <= RANGE + 4)
      .sort((a, b) => dist(a, m.pos) - dist(b, m.pos))[0];
    if (nx) { m.tgt = nx; m.pool = poolOf(c, nx); m.pool.left++; log("retarget", { i: m.i, type: nx.type }); }
    else { burst(game, m, false); return; }
  }
  // steer: yaw toward the target at <= 540 deg/s, up first then down onto the chest (1.0 m)
  const tx = m.tgt.x, tz = m.tgt.z, ty = (m.tgt.y || 0) + 1.0 * (m.tgt.h || 1);
  const want = Math.atan2(tx - m.pos.x, tz - m.pos.z), cur = Math.atan2(m.vel.x, m.vel.z);
  let d = want - cur; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
  const na = cur + clamp(d, -TURN * dt, TURN * dt);
  m.sp = Math.min(SPEED, m.sp + 28 * dt);
  const left = Math.hypot(tx - m.pos.x, tz - m.pos.z);
  m.vel.x = Math.sin(na) * m.sp; m.vel.z = Math.cos(na) * m.sp;
  m.vel.y -= 26 * dt;
  if (left < 3.0) m.vel.y = Math.min(m.vel.y, (ty - m.pos.y) / Math.max(0.05, left / m.sp));
  m.pos.addScaledVector(m.vel, dt);
  m.pos.y = Math.max(ground(m.pos.x, m.pos.z) + 0.3, m.pos.y);
  if (Math.floor(m.t / 0.03) !== m.lastPuff) { m.lastPuff = Math.floor(m.t / 0.03); const s = M.smoke.find((q) => q.t > 0.8); if (s) { s.t = 0; s.m.position.copy(m.pos); } }
  const hr = Math.max(0.5, (m.tgt.r || 0.4) + 0.3);
  if (Math.hypot(left, ty - m.pos.y) < hr) burst(game, m, true);
  else if (m.t > 2.0) burst(game, m, false);
}

function burst(game, m, hit) {
  m.gone = true;
  S.booms.push({ pos: m.pos.clone(), t: 0 });
  const name = ["cheol_impact", "cheol_impact_2", "cheol_impact_3"][Math.floor(Math.random() * 3)];
  play(name, 0.7, { pan: panAt(m.pos.x, m.pos.z), rate: rnd(0.97, 1.03), impact: true });
  log(hit ? "impact" : "airburst", { i: m.i, type: m.tgt && m.tgt.type });
  if (m.pool) { if (hit) m.pool.dmg += m.per; m.pool.left--; settle(game, m.c, m.pool); m.pool = null; } // D-129 (다)
}

// ---- per frame (after the world update): place the meshes, the HUD pips, the screen-space title and the first-use line ----
export function draw(game, dt) {
  if (!S.built) { hud(game); return; }
  const c = S.cast, D = M.decal;
  D.g.visible = !!c;
  if (c) {
    const fade = c.popped ? Math.max(0, 1 - (c.t - (FIRE0 + FIRE_GAP * ((c.n || 4) - 1) + 0.4)) / 0.4) : 1;
    const k = clamp(c.t / 0.2, 0, 1), sc = 1 - Math.pow(1 - k, 3);
    D.g.position.set(c.x, ground(c.x, c.z) + 0.05, c.z); D.g.rotation.y = Math.atan2(c.fx, c.fz);
    D.g.scale.setScalar(Math.max(0.01, sc * (c.fizzle && c.t >= FIZZLE_AT ? Math.max(0, 1 - (c.t - FIZZLE_AT) / 0.2) : 1)));
    D.disc.material.opacity = fade;
    const nb = c.n || growth(game).n; // D-177
    D.bars.forEach((b, i) => { b.visible = i < nb; b.position.x = off(i, nb) * 0.34; b.material.opacity = c.fizzle || i >= nb ? 0 : clamp((c.t - 0.05 * i) / 0.05, 0, 1) * fade; });
  }
  for (const mm of M.ms) mm.visible = false;
  for (const m of S.missiles) {
    if (!m.mesh) continue;
    m.mesh.visible = true; m.mesh.position.copy(m.pos);
    if (m.state === "pop") { m.mesh.rotation.set(-Math.PI / 2, 0, 0); m.mesh.scale.set(1, 1, Math.max(0.05, m.stretch || 0)); }
    else { m.mesh.scale.set(1, 1, 1); m.mesh.lookAt(_a.copy(m.pos).add(m.vel)); }
  }
  M.booms.forEach((b, i) => {
    const q = S.booms[i];
    b.visible = !!q;
    if (q) { const k = q.t / 0.6; b.position.copy(q.pos); b.scale.setScalar(0.2 + 0.6 * Math.min(1, q.t / 0.15)); b.material.opacity = Math.max(0, 0.9 * (1 - k)); }
  });
  for (const s of M.smoke) { s.t += dt; s.m.visible = s.t < 0.8; if (s.m.visible) { s.m.material.opacity = 0.5 * (1 - s.t / 0.8); s.m.scale.setScalar(1 + s.t * 2); } }
  hud(game);
  title(c);
}
// four missile pips beside LV (one fills every 3 s) and the first-use line
function hud(game) {
  let el = document.getElementById("cm-pips");
  const has = unlocked(game);
  if (!el) {
    const lv = document.getElementById("lvbox"); if (!lv) return;
    el = document.createElement("span"); el.id = "cm-pips"; el.style.cssText = "margin-left:6px;letter-spacing:1px;font-size:0.9em;vertical-align:middle"; lv.appendChild(el);
  }
  el.style.display = has ? "" : "none";
  if (has) {
    const n = S.ready ? 4 : Math.floor(S.cool / PIP), html = Array.from({ length: 4 }, (_, i) => `<i style="display:inline-block;width:4px;height:9px;margin:0 1px;background:${i < n ? "#ff8a2a" : "rgba(60,50,44,.8)"};border:1px solid #2a1a10"></i>`).join("");
    if (el._h !== html) { el._h = html; el.innerHTML = html; }
  }
  let fl = document.getElementById("cm-first");
  if (!fl) { fl = document.createElement("div"); fl.id = "cm-first"; fl.style.cssText = "position:absolute;left:0;width:100%;bottom:16%;text-align:center;color:#f4ead8;font-size:calc(var(--s) * 7px);text-shadow:0 0 3px #000,0 1px 0 #000;pointer-events:none;z-index:7"; const w = document.getElementById("wrap"); if (w) w.appendChild(fl); }
  fl.style.display = S.firstLine ? "" : "none";
  if (S.firstLine) { fl.textContent = "…불렀더니, 정말 왔다."; fl.style.opacity = String(Math.min(1, (3.2 - S.firstLine.t) / 0.4)); }
}
// 「鐵火召喚」: the hand-set 16x16 1-bit glyphs of V3 (D-144 ⑤ / D-152 ①, no system font), ink with a light 1 px rim, screen-space above the circle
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

let titleCv = null;
function title(c) {
  const show = !!c && c.brush && !c.fizzle && c.t < 0.35; // D-131: the brush is done in 0.35 s, above the circle
  if (!titleCv) {
    const b = brush();
    titleCv = document.createElement("canvas"); titleCv.width = b.width; titleCv.height = b.height; titleCv.getContext("2d").drawImage(b, 0, 0);
    titleCv.style.cssText = `position:absolute;left:0;top:0;width:calc(var(--s) * ${b.width * 1.5}px);height:calc(var(--s) * ${b.height * 1.5}px);image-rendering:pixelated;pointer-events:none;z-index:7;transform:translate(-50%,-100%)`;
    const w = document.getElementById("wrap"); if (w) w.appendChild(titleCv);
  }
  titleCv.style.display = show ? "" : "none";
  if (!show) return;
  _b.set(c.x, ground(c.x, c.z) + 2.6, c.z).project(R.camera);
  titleCv.style.left = ((_b.x * 0.5 + 0.5) * 100) + "%"; titleCv.style.top = ((-_b.y * 0.5 + 0.5) * 100) + "%";
  titleCv.style.opacity = String(Math.min(1, c.t / 0.08, (0.35 - c.t) / 0.1));
}
