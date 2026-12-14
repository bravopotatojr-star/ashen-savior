// Player, enemies, projectiles and visual effects.
import { IMG, FLASH, toScreen, worldVecToScreen, screenToWorld, input, wasPressed, sfx, norm, roomSize, drawLifted, EASE } from "./engine.js";
import { canStand, isBlocked } from "./world.js";
import * as D from "./dodge.js";

// hero movement (world units per second): walking, and running (Shift / stick pushed to the rim)
export const WALK_SPEED = 4.1, DASH_MULT = 1.8;

export const WEAPONS = {
  // heavy but decisive: slower wind-up, and every hit breaks a common enemy's swing
  gs: { name: "대검", arc: 2.1, range: 1.45, dmg: 2, wind: 0.18, active: 0.1, rec: 0.3, knock: 0.8, shield: 2, stagger: 0.25 },
  mace: { name: "둔기", arc: 1.25, range: 1.1, dmg: 3, wind: 0.17, active: 0.08, rec: 0.32, knock: 1.0, shield: 3, stagger: 0.35 },
};
// per combo hit: wind-up (its last `hold` s a held pause at the top), blow, recovery;
// `hit` = fraction of the blow when the edge crosses the facing (the finisher: when it bites the floor)
const SWING_TIME = {
  gs: [
    { wind: 0.22, hold: 0.05, active: 0.09, rec: 0.3, hit: 0.63 },
    { wind: 0.2, hold: 0.04, active: 0.09, rec: 0.3, hit: 0.63 },
    { wind: 0.3, hold: 0.07, active: 0.09, rec: 0.4, hit: 0.87 },
  ],
};
export function swingTime(kind, combo = 0) {
  const tab = SWING_TIME[kind];
  if (tab) return tab[combo || 0];
  const w = WEAPONS[kind];
  return { wind: w.wind, hold: 0, active: w.active, rec: w.rec, hit: combo === 2 ? 0.87 : 0.65 };
}
const TAU = Math.PI * 2;
export function angDiff(a, b) {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return Math.abs(d);
}
function setState(e, s) { e.state = s; e.t = 0; }

export function tryMove(room, e, dx, dy) {
  const r = e.r || 0.22;
  let ok = true;
  if (dx) { if (canStand(room, e.x + dx, e.y, r)) e.x += dx; else ok = false; }
  if (dy) { if (canStand(room, e.x, e.y + dy, r)) e.y += dy; else ok = false; }
  // WP-08 lane 2 (agreed with code lane 1): enemies have no pathing, so one pushing straight into a wide prop
  // (the f1 fallen log) used to wedge forever. An enemy blocked head-on slips sideways toward the nearer free side.
  // Enemies only (e.type), not while knocked back; speeds and combat numbers unchanged (D-06).
  if (!ok && e.type && !e.kb) {
    const s = Math.hypot(dx, dy), alongY = Math.abs(dy) >= Math.abs(dx); // the blocked, mostly head-on axis
    if (!e.slipN || e.slipAxis !== alongY) { e.slipAxis = alongY; e.slipK = Math.sign(alongY ? dx : dy) || (((alongY ? e.x : e.y) % 1) < 0.5 ? -1 : 1); } // toward the target's side
    e.slipN = 40; // keep the chosen side for a while so it does not dither on the centre line
    const mv = (k) => (alongY ? canStand(room, e.x + k * s, e.y, r) && ((e.x += k * s), true) : canStand(room, e.x, e.y + k * s, r) && ((e.y += k * s), true));
    if (!mv(e.slipK)) { e.slipK = -e.slipK; mv(e.slipK); }
  } else if (e.slipN) e.slipN--;
  return ok;
}

// ---------- drawing helpers ----------
export function drawShadow(g, x, y, r) {
  const p = toScreen(x, y);
  g.fillStyle = "rgba(8,5,4,0.38)";
  g.beginPath();
  g.ellipse(p.x, p.y + 1, Math.max(4, r * 22), Math.max(2, r * 11), 0, 0, TAU);
  g.fill();
}
// anchors the image bottom-centre at the feet (2px below the floor point); o.scale draws it scaled
export function drawSprite(g, im, x, y, o = {}) {
  if (!im) return;
  const p = toScreen(x, y);
  const sc = o.scale || 1, w = im.width * sc, h = im.height * sc;
  // hi-res art snaps to device pixels (3 per logical px on screen), pixel art to whole logical pixels
  const snap = im.__k ? (v) => Math.round(v * 3) / 3 : Math.round;
  const px = snap(p.x - w / 2 + (o.dx || 0)), py = snap(p.y - h + 2 + (o.dy || 0));
  // o.breath: upper-body lift in logical px (idle breathing); o.sqx/o.sqy: squash about the feet
  const lift = o.breath ? snap(o.breath * sc) : 0;
  const blit = (x, y) => (lift ? drawLifted(g, im, x, y, w, h, lift) : g.drawImage(im, x, y, w, h));
  g.save();
  if (o.alpha != null) g.globalAlpha = Math.max(0, Math.min(1, o.alpha));
  if ((o.sqx && o.sqx !== 1) || (o.sqy && o.sqy !== 1)) { g.translate(px + w / 2, py + h); g.scale(o.sqx || 1, o.sqy || 1); g.translate(-(px + w / 2), -(py + h)); }
  if (o.sway) {
    // walking: lean the body a little from the feet instead of hopping
    g.translate(px + w / 2, py + h);
    g.transform(1, 0, o.sway, 1, 0, 0);
    if (o.flip) g.scale(-1, 1);
    blit(-w / 2, -h);
  } else if (o.flip) { g.translate(px + w, py); g.scale(-1, 1); blit(0, 0); }
  else blit(px, py);
  g.restore();
}

// ---------- animation runtime (WP-02) ----------
// Art is picked from a frame table; anything not drawn yet falls back to the art that exists today.
// Names: <base>_<view>_<action><i> (i only when the action has several frames), view f = front 3/4, b = back 3/4.
//   e.g. bandit_f_walk0..3, bandit_b_idle, elder_f_blink, elder_f_talk, elder_f_look, kid_boy_f_cower, bandit_f_hurt,
//   bandit_f_wind (any AI state name works as an action: wind, rec, slam, swipe, chop, ...).
// Fallback order: <base>_<view>_<action><i> > <base>_<view>_<action> > <base>_<view>_idle > <base>_f_idle > <base>.
// Front and back art both face screen-left like the current sprites; facing right is a mirror.
// Hero: hero_<dir>_<action><i> with dir s/se/e/ne/n (walk0..5, run0..5, roll0..3, hurt, fall0..1), legacy walkL/walkR kept.
export const FRAMES = {
  // n: drawn frames; cycle: world units per loop (distance-driven, AN-06); dur: seconds per frame (time-driven)
  hero: {
    walk: { n: 6, cycle: 1.59, phase: [0, 0.153, 0.254, 0.525, 0.627, 0.729] }, // D-104 (WP-03): phase table + no-slide loop 1.59 u
    run: { n: 6, cycle: 2.81 },    // D-115 (WP-03): no-slide loop 2.81 u (was 2.95)
    roll: { n: 4, phase: [0, 0.15, 0.45, 0.8] }, // WP-03 phase.tsv: share of ROLL_T where each frame starts
    // WP-03 D-126 / D-136 6 / D-137: directions that borrow another direction's art for one action
    artMap: { run: { se: "e", ne: "e" }, fall: { s: "se", n: "ne" }, strike: { n: "ne" }, finish: { s: "se" } },
    fall: { n: 2, dur: 0.25 },
    legacyWalk: { n: 2, cycle: 1.49 }, legacyRun: { n: 2, cycle: 1.788 }, // today's walkL/walkR pacing
  },
  actor: {
    walk: { n: 4, cycle: 1.2 },
    run: { n: 4, cycle: 1.8 },
    blink: { dur: 0.12, every: [2.6, 5.5] },
    talk: { dur: 0.12 },           // mouth open/shut while the line is typing
    hurt: { dur: 0.2 },
  },
  // per-sprite loop length overrides (world units per walk loop)
  cycle: { dog: 0.9, bear: 1.9, wolf: 2.3, gateknight: 1.4, axechief: 1.4,
    // WP-05 H4 (stride.json, 2 x stride / 20.7 lpx per u) and WP-04 D-175 (3)
    bandit: 1.16, xbow: 1.31, spearman: 1.29, cultist: 1.34, skeleton: 1.16, kid_boy: 0.70, kid_girl: 0.77, messenger: 1.26 },
  // WP-05 H3 + WP-04 D-175 (3): these bases are drawn facing screen-RIGHT (f = se, b = ne, walk = e side view); facing left is the mirror
  faceRight: new Set(["bandit", "xbow", "spearman", "cultist", "skeleton", "owner", "cultist_kneel", "cultist_bound", "owner_kneel", "kid_boy", "kid_girl", "messenger", "fisher",
    "elder", "innkeeper", "smith", "villager_f", "villager_m", "messenger_kneel", "messenger_dead", "fisher_drown",
    "bear", "bear_down", "wolf", "dog"]), // D-207 (1): all WP-04 art faces right; WP-06 A H2 (D-204): the beasts
  // WP-05 H4: side-view walk art <base>_e_walk0..2 plays as 0,1,2,1 (c1, p, c2, p)
  sideWalk: [0, 1, 2, 1],
  // WP-05 H5: spear hand points (logical px from the foot centre, facing right, y up negative); b_wind = chest centre (hand hidden)
  spearHand: { f_wind: [8.6, -27.4], f_thrust: [-9.6, -26.6], b_wind: [1.6, -18.4], b_thrust: [5.4, -28.3] },
  hitShow: 0.15, // WP-05 H7 (1)(5): the first 0.15 s of rec shows the strike / shoot frame
  // speakers in dialogue (the name before the colon) -> sprite base, for the talk hook
  speaker: {
    elder: "촌장", messenger: "우두머리", villager_m: "마을 남자", villager_f: "마을 여자", fisher: "어부", smith: "대장장이",
    innkeeper: "여관 주인", owner: "짐승지기", owner_kneel: "짐승지기", kid_boy: "사내아이", kid_girl: "계집아이",
    cultist: "교단원", cultist_kneel: "교단원", witch: "마녀", witch_kneel: "마녀", gateknight: "문지기 기사",
    gateknight_kneel: "문지기 기사", axechief: "산적 두목", messenger_kneel: "우두머리", wolf: "흰 늑대", cultist_bound: "교단원", // WP-05 H8
  },
  // breathing: period range (s), lift (logical px); sprites that never breathe
  breath: { period: [2.8, 4.2], lift: 1, still: /(_dead|_down|_drown)$/ },
  // action names the hooks own; an AI state with one of these names needs an alias to get its own art
  reserved: new Set(["idle", "walk", "run", "blink", "talk", "look", "cower", "hurt", "die", "rise", "roll", "fall"]),
  stateAlias: { witch: { blink: "warp" } }, // e.g. the witch's teleport state "blink" draws witch_f_warp
  turnHold: 0.04,       // hero: in-between direction shown on a 135-180 degree turn
  blockedIdle: 0.07,    // walking into a wall: back to the idle pose after this long (AN-06 <= 0.15 s incl. 2 ticks at 30 Hz)
  landSquash: 0.06,     // hero roll landing squash (only once roll art exists)
  settle: { depth: 0.03, dur: 0.1 }, // walk/run -> stand: feet-anchored squash (sqy 0.97), eased back (AN-03)
};

// animation clock: game time that follows hitstop (x0.08), slow motion (x0.45) and pause/menu (stopped)
export const ANIM = { clock: 0, dt: 0, _last: -1, _n: -1, _cache: new Map() };
export function tickAnim(game) {
  if (game.time === ANIM._last) return;
  const raw = ANIM._last < 0 ? 0 : Math.min(0.05, Math.max(0, game.time - ANIM._last));
  ANIM._last = game.time;
  let k = 1;
  if (game.paused || game.menu) k = 0;
  else if (!game.dialog && !(game.scripting > 0)) k = game.hitstopT > 0 ? 0.08 : (game.slowT || 0) > 0 ? 0.45 : 1;
  ANIM.dt = raw * k;
  ANIM.clock += ANIM.dt;
}
// first existing art name for base/view/action/frame
export function frameName(base, view, action, i) {
  const nk = Object.keys(IMG.spr).length;
  if (nk !== ANIM._n) { ANIM._n = nk; ANIM._cache.clear(); } // new art loaded: forget old answers
  const key = `${base}|${view}|${action}|${i}`;
  let r = ANIM._cache.get(key);
  if (r !== undefined) return r;
  const c = [];
  if (action && action !== "idle") { if (i != null) c.push(`${base}_${view}_${action}${i}`); c.push(`${base}_${view}_${action}`); }
  c.push(`${base}_${view}_idle`, `${base}_f_idle`, base);
  r = c.find((n) => IMG.spr[n]) || base;
  ANIM._cache.set(key, r);
  return r;
}
const hasArt = (base, view, action) => frameName(base, view, action, 0) !== frameName(base, view, "idle");
// flip = "faces screen-right" for art drawn facing left (today's rule); art drawn facing right (FRAMES.faceRight) mirrors the other way
export const artFlip = (base, flip) => (FRAMES.faceRight.has(base) ? !flip : flip);
// front/back view from a screen-space facing vector, with a dead band so near-horizontal facings don't flicker
export function pickView(ent, sx, sy) {
  const l = Math.hypot(sx, sy);
  if (l > 1e-6) {
    if (sy < -0.2 * l) ent._view = "b";
    else if (sy > 0.05 * l) ent._view = "f";
  }
  return ent._view || "f";
}
// per-character breathing: 0..1 px lift, own period and phase so a crowd never breathes together
export function breathLift(ent, base) {
  if (FRAMES.breath.still.test(base)) return 0;
  if (ent._bp == null) {
    const [a, b] = FRAMES.breath.period;
    ent._bp = a + Math.random() * (b - a);
    ent._bph = Math.random();
  }
  const u = ANIM.clock / ent._bp + ent._bph;
  return FRAMES.breath.lift * (0.5 - 0.5 * Math.cos(u * Math.PI * 2));
}
// walk bookkeeping from the drawn position: distance walked (for frames) and wall-blocked time
export function trackGait(ent, moving) {
  const ddx = ent._lx == null ? 0 : ent.x - ent._lx, ddy = ent._lx == null ? 0 : ent.y - ent._ly, d = Math.hypot(ddx, ddy);
  ent._lx = ent.x; ent._ly = ent.y;
  if (!moving) { ent._blockT = 0; ent._gaitStart = false; settleCheck(ent, false); return { moving: false, d: 0, ddx: 0, ddy: 0 }; }
  if (d < 1e-4 && ANIM.dt > 0) ent._blockT = (ent._blockT || 0) + ANIM.dt;
  else if (d >= 1e-4) ent._blockT = 0;
  const walking = (ent._blockT || 0) < FRAMES.blockedIdle;
  // walk start from standing (AN-08): the step phase snaps to the next frame boundary in walkFrame/actorBob
  if (walking && !ent._walking) ent._gaitStart = true;
  else if (!walking) ent._gaitStart = false;
  settleCheck(ent, walking);
  if (walking) ent._wdist = (ent._wdist || 0) + d;
  return { moving: walking, d, ddx, ddy };
}
// next frame boundary of a phase counted in loops (n frames per loop); tiny bias keeps floor() on the new frame
export function alignPhase(v, n) { return (Math.ceil(v * n - 1e-6) + 1e-6) / n; }
// frame index inside a loop from a phase table (share of the loop where each frame starts); no table = even
export function phaseIdx(u, n, ph) { u -= Math.floor(u); if (!ph) return Math.floor(u * n) % n; let i = 0; while (i + 1 < ph.length && u >= ph[i + 1]) i++; return i; }
// walk -> stand: remember when, for the settle squash
function settleCheck(ent, walking) {
  if (ent._walking && !walking) ent._settleAt = ANIM.clock;
  ent._walking = walking;
}
// settle squash after walking (AN-03): feet-anchored dip, eased back in FRAMES.settle.dur
export function settleSquash(ent) {
  const S = FRAMES.settle, u = (ANIM.clock - (ent._settleAt ?? -9)) / S.dur;
  if (u < 0 || u >= 1) return { sqx: 1, sqy: 1 };
  const q = S.depth * (1 - EASE.inOut(u));
  return { sqx: 1 + q * 0.5, sqy: 1 - q };
}
// today's single-image walk dip for actors without walk art, aligned on a start so it never pops
const BOB_END = Math.PI - Math.asin(0.6); // sin(th) > 0.6 ends here: the dip is over
function actorBob(ent, ref, rate = 10) {
  const k = 2 * rate / Math.max(0.3, ref); // phase angle per world unit
  if (ent._gaitStart) {
    const th = (ent._wdist || 0) * k, P = Math.PI * 2;
    ent._wdist = (BOB_END + P * Math.ceil((th - BOB_END) / P - 1e-6) + 1e-6) / k;
    ent._gaitStart = false;
  }
  return gaitBob(ent._wdist || 0, ref, rate);
}
// the dip of today's single-image walk, now paced by distance (ref = the speed the old timing was tuned for)
export function gaitBob(dist, ref, rate = 10) {
  const ph = (dist / Math.max(0.3, ref)) * rate;
  return Math.sin(ph * 2) > 0.6 ? 1 : 0;
}
// hooks shared by NPCs and enemies: blink, talk, look (level-up), cower, hurt. Returns an action name or null.
export function actorHook(ent, base, view, game, o = {}) {
  const A = FRAMES.actor, now = ANIM.clock;
  if (o.hurt && hasArt(base, view, "hurt")) return "hurt";
  if (game.flinchT > 0 && hasArt(base, view, "look")) return "look";
  if (o.cower && hasArt(base, view, "cower")) return "cower";
  const d = game.dialog, sp = FRAMES.speaker[base];
  if (d && d.cur && sp && d.cur.name === sp && d.shown < d.cur.text.length && Math.floor(now / A.talk.dur) % 2 && hasArt(base, view, "talk")) return "talk";
  if (ent._blinkAt == null) ent._blinkAt = now + A.blink.every[0] + Math.random() * (A.blink.every[1] - A.blink.every[0]);
  if (now >= ent._blinkAt + A.blink.dur) ent._blinkAt = now + A.blink.every[0] + Math.random() * (A.blink.every[1] - A.blink.every[0]);
  if (now >= ent._blinkAt && hasArt(base, view, "blink")) return "blink";
  return null;
}
// walk frame index from the distance walked
function walkFrame(ent, base, view, run) {
  const A = FRAMES.actor;
  if (IMG.spr[`${base}_e_walk0`]) { // WP-05 H4: side-view walk, 4 steps per loop over 3 drawings (also used for running)
    const cyc = FRAMES.cycle[base] || A.walk.cycle, SW = FRAMES.sideWalk;
    if (ent._gaitStart) { ent._wdist = alignPhase((ent._wdist || 0) / cyc, SW.length) * cyc; ent._gaitStart = false; }
    return { action: "walk", view: "e", i: SW[Math.floor(((ent._wdist || 0) / cyc) * SW.length) % SW.length] };
  }
  const act = run && hasArt(base, view, "run") ? "run" : "walk";
  if (!hasArt(base, view, act)) return null;
  const cyc = (FRAMES.cycle[base] || A[act].cycle) * (act === "run" ? A.run.cycle / A.walk.cycle : 1);
  if (ent._gaitStart) { ent._wdist = alignPhase((ent._wdist || 0) / cyc, A[act].n) * cyc; ent._gaitStart = false; }
  return { action: act, i: Math.floor(((ent._wdist || 0) / cyc) * A[act].n) % A[act].n };
}

// NPC look: art name, mirror, offsets and breathing, from today's rules plus the hooks
export function npcPose(n, game) {
  tickAnim(game);
  const p = game.player, base = n.sprite;
  const ps = toScreen(p.x, p.y), ns = toScreen(n.x, n.y);
  const g = trackGait(n, !!n.moving);
  let flip = n.flip;
  const near = Math.hypot(p.x - n.x, p.y - n.y) < 3.2;
  const turn = (near && !n.cower && !n.noTurn && !n.running) || game.flinchT > 0;
  let vx = 0, vy = 1;
  if (turn) { flip = ps.x > ns.x; vx = ps.x - ns.x; vy = ps.y - ns.y; }
  else if (g.moving && g.d > 0) { const s = worldVecToScreen(g.ddx, g.ddy); vx = s.x; vy = s.y; }
  const view = turn || g.moving ? pickView(n, vx, vy) : (n._view = "f");
  let dx = 0, dy = 0, breath = 0, action = "idle", i, sq = null;
  if (n.cower) dx = Math.floor(ANIM.clock * 14 + n.x * 7) % 2;
  if (game.flinchT > 0) dy = -1;
  const wf = g.moving ? walkFrame(n, base, view, !!n.running) : null;
  let fv = view;
  if (wf) { ({ action, i } = wf); if (wf.view) { fv = wf.view; if (!turn && Math.abs(vx) > 1e-3) flip = vx > 0; } }
  else if (g.moving) dy += actorBob(n, n.running ? 3.4 : 0.9);
  else { action = actorHook(n, base, view, game, { cower: n.cower }) || "idle"; breath = breathLift(n, base); sq = settleSquash(n); }
  const name = frameName(base, fv, action, i);
  n._frame = name;
  return { im: IMG.spr[name], name, flip: artFlip(base, flip), dx, dy, breath, sqx: sq ? sq.sqx : 1, sqy: sq ? sq.sqy : 1 };
}

// hero: in-between direction on a sharp turn (AN-10), only while standing or walking
function heroShownDir(p, dir) {
  const prev = p._dirShown;
  if (p._turnT > 0) {
    p._turnT -= ANIM.dt;
    if (p._turnT > 0 && p._turnTo === dir && p.state === "idle") return p._turnMid;
    p._turnT = 0;
  }
  p._dirShown = dir;
  if (!prev || prev === dir || p.state !== "idle") return dir;
  const i = DIR8.indexOf(dir), j = DIR8.indexOf(prev);
  let d = (((i - j) % 8) + 8) % 8;
  if (d > 4) d -= 8;
  if (Math.abs(d) < 3) return dir;
  let mid;
  if (Math.abs(d) === 4) {
    // half way round, through the side that faces the camera (index 2 = s)
    const a = (j + 2) % 8, b = (j + 6) % 8, near2 = (k) => Math.min(Math.abs(k - 2), 8 - Math.abs(k - 2));
    mid = DIR8[near2(a) <= near2(b) ? a : b];
  } else mid = DIR8[(j + Math.sign(d) * 2 + 8) % 8];
  p._turnT = FRAMES.turnHold; p._turnMid = mid; p._turnTo = dir;
  return mid;
}

// ---------- player ----------
export function makePlayer(x, y) {
  return { x, y, r: 0.22, face: { x: 0, y: 1 }, state: "idle", t: 0, iframes: 0, flash: 0, walkT: 0, knock: null, carrying: null, hitDone: false };
}

// a quick snap of a roll: twice the original speed (was 0.36 s at 7.2), the same distance in half the time
const ROLL_T = 0.18;
// ---- AU-3 / AU-1 sound wiring (code lane 1): species cries, falls, floor footsteps, hero efforts ----
const CRY = { bear: { roar: "bear_bellow", huff: "bear_huff", pain: "bear_moan" }, wolf: { roar: "wolf_snarl", huff: "wolf_growl", pain: "wolf_yelp", howl: "wolf_howl" },
  dog: { roar: "dog_snarl", huff: "dog_bark", pain: "dog_whine" }, axechief: { roar: "chief_war_cry", huff: "chief_grunt", pain: "chief_grunt" }, witch: { roar: "witch_shriek", huff: "witch_chant", pain: "witch_shriek" } };
const BEASTS = new Set(["dog", "bear", "wolf"]);
// the creature's own voice for a kind of cry; types without one keep the shared roar
export function cry(e, kind = "roar", vol = 1, rate = 1) { const c = CRY[e.type] && CRY[e.type][kind]; if (c) sfx(c, vol); else if (kind === "roar") sfx("roar", vol, rate); }
// a body hits the floor: beasts thud and whimper, people crumple, the hero has his own fall
export function fallSfx(e, vol = 0.8) { if (BEASTS.has(e.type)) { sfx("beast_fall", vol); cry(e, "pain", vol * 0.7); } else { sfx("human_fall", vol); if (CRY[e.type]) cry(e, "pain", vol * 0.6); } }
const STEP_FLOOR = { dirt: "dirt", cobble: "stone", slab: "stone", tomb: "stone", crypt: "stone", /* D-207 (2) */ grass: "grass", forest: "grass", water: "water", wood: "wood" };
let stepK = 0;
function stepSfx(room, run) { const f = STEP_FLOOR[room.floor || (room.def && room.def.floor)] || "dirt"; stepK = (stepK + 1 + Math.floor(Math.random() * 2)) % 3; sfx(`step_${f}_${stepK + 1}`, run ? 0.34 : 0.24); } // D-207 (3): the +-3 % pitch is applied by engine.js sfx() (PITCH regex includes step_, line ~503)
function startRoll(p, wdir, game) {
  p.rollDir = wdir || p.face;
  p.face = p.rollDir;
  p.buffer = false; p.combo = 0;
  setState(p, "roll");
  p.iframes = Math.max(p.iframes, 0.24);
  sfx("swing", 0.25, 0.6); sfx("hero_eff_roll", 0.45); // AU-3: the roll breath
  D.onRoll(game);
}

export function updatePlayer(game, dt) {
  const p = game.player, st = game.state, w = WEAPONS[st.weapon], room = game.room;
  p.t += dt;
  p.iframes = Math.max(0, p.iframes - dt);
  p.flash = Math.max(0, p.flash - dt);
  p.moving = false;
  p.dashing = false;
  if (p.state === "dead") return;
  if (p.knock) {
    tryMove(room, p, p.knock.x * dt, p.knock.y * dt);
    const k = Math.pow(0.0005, dt);
    p.knock.x *= k; p.knock.y *= k;
    if (Math.hypot(p.knock.x, p.knock.y) < 0.2) p.knock = null;
  }
  const mv = input.move;
  const wdir = (mv.x || mv.y) ? norm(mv.x / 32 + mv.y / 16, mv.y / 16 - mv.x / 32) : null;

  if (p.state === "roll") {
    const k = 1 - (p.t / ROLL_T) * 0.55;
    tryMove(room, p, p.rollDir.x * 14.4 * k * dt, p.rollDir.y * 14.4 * k * dt);
    if (p.t >= ROLL_T) setState(p, "idle");
    return;
  }
  if (p.state === "attack") {
    const T = swingTime(st.weapon, p.combo), W0 = T.wind, A0 = T.active;
    p.tiltT = 0; // swinging stops a run; the stick has to be held at the rim again
    // the whoosh starts with the blade, not with the button
    if (p.t >= W0 && !p.whoosh) { p.whoosh = true; if (st.weapon === "mace") sfx("swing_mace", 0.8, p.combo === 2 ? 0.85 : 1); else sfx("swing", 0.8, p.combo === 2 ? 0.7 : 1); if (p.combo === 2) sfx("hero_eff_atk", 0.5); } // AU-1 swing_mace, AU-3 finisher effort
    // the blow lands when the edge reaches the facing; the finisher's chop bites the floor in the same beat
    if (p.t >= W0 + A0 * T.hit && !p.hitDone) { p.hitDone = true; playerStrike(game, w); if (p.combo === 2) groundImpact(game, w); }
    // a slight creep through the wind-up, then the body's weight steps into the blow
    if (p.t < W0 + A0) { const v = p.t < W0 ? 0.4 : 3.2; tryMove(room, p, p.face.x * v * dt, p.face.y * v * dt); }
    const after = p.t >= W0 + A0;
    if (after && wasPressed("roll")) { startRoll(p, wdir, game); return; }
    if (wasPressed("attack") || wasPressed("attackMouse")) p.buffer = true;
    // a press during the swing chains into the next one; the third is the finisher
    if (after && p.t >= W0 + A0 + 0.1 && p.buffer) {
      p.buffer = false;
      if (wdir) p.face = wdir;
      p.combo = ((p.combo || 0) + 1) % 3;
      setState(p, "attack"); p.hitDone = false; p.whoosh = false;
      sfx("swing", 0.25, 0.55); // cloth and grip, the real whoosh comes with the blade
      return;
    }
    if (p.t >= W0 + A0 + T.rec) { setState(p, "idle"); p.combo = 0; p.buffer = false; }
    return;
  }
  if (p.state === "hurt") {
    if (p.t > 0.22) setState(p, "idle");
    return;
  }
  // stick: a partial tilt walks slower (down to 35%); pushed to the rim for 0.15 s it runs. Keys: Shift runs.
  const mag = input.moveMag || (wdir ? 1 : 0);
  if (wdir && input.analog && mag > 0.85) p.tiltT = (p.tiltT || 0) + dt; else p.tiltT = 0;
  const dash = !!wdir && !p.carrying && !p.castSlow && (input.dashKey || p.tiltT >= 0.15);
  const tilt = input.analog ? Math.max(0.35, Math.min(1, (mag - 0.25) / 0.6)) : 1;
  const speed = (p.carrying ? 0.55 : 1) * (p.castSlow || 1) * WALK_SPEED * (dash ? DASH_MULT : tilt);
  if (wdir) {
    p.face = wdir;
    tryMove(room, p, wdir.x * speed * dt, wdir.y * speed * dt);
    p.moving = true;
    p.dashing = dash;
    p.walkT += dt * (dash ? 1.5 : Math.max(0.6, tilt));
    if (dash) {
      // small dust puffs kicked up behind the feet
      p.dustT = (p.dustT || 0) - dt;
      if (p.dustT <= 0) {
        p.dustT = 0.12;
        game.fx.push({ kind: "dashdust", x: p.x - wdir.x * 0.18, y: p.y - wdir.y * 0.18, t: 0, dur: 0.42, s: Math.random() });
      }
    } else p.dustT = 0;
  }
  if (p.carrying) return;
  if (!st.weapon) { if (wasPressed("roll")) startRoll(p, wdir, game); return; }
  if (wasPressed("attack") || wasPressed("attackMouse")) {
    if (wasPressed("attackMouse")) {
      // the mouse is in screen space; undo the camera to find the world spot
      const cm = window.__cam || { x: 0, y: 0, z: 1 };
      const m = screenToWorld(cm.x + input.mouse.x / cm.z, cm.y + input.mouse.y / cm.z + 10);
      const d = norm(m.x - p.x, m.y - p.y);
      if (d.x || d.y) p.face = d;
    }
    setState(p, "attack");
    p.hitDone = false; p.whoosh = false; p.combo = 0; p.buffer = false; p.tiltT = 0;
    sfx("swing", 0.25, 0.55);
  } else if (wasPressed("roll")) startRoll(p, wdir, game);
}

// the finisher's blade hits the floor: a short flash and crack in front of the hero
function groundImpact(game, w) {
  const p = game.player;
  const r = w.range * 0.85;
  game.fx.push({ kind: "impact", x: p.x + p.face.x * r, y: p.y + p.face.y * r, t: 0, dur: 0.32, heavy: game.state.weapon === "mace", s: Math.random() });
  game.shake(2, 0.12);
  sfx("clang", 0.3, 0.5);
}

// the blow lands at the start of the active window, while the drawn blade sweeps the arc (see drawPlayer)
function playerStrike(game, w) {
  const p = game.player;
  const fa = Math.atan2(p.face.y, p.face.x);
  const fin = p.combo === 2;
  const dmg = Math.round((w.dmg + game.state.smith) * (fin ? 1.5 : 1));
  if (fin) w = { ...w, knock: w.knock * 2, finisher: true };
  for (const e of game.enemies) {
    if (e.dead || e.intangible || e.state === "dying") continue;
    const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
    // big beasts are struck anywhere on their long body (hitR), not just at the feet; the arc widens by the body's angular size
    const hr = e.hitR || e.r;
    if (d > w.range + hr) continue;
    if (d > Math.max(0.35, hr) && angDiff(Math.atan2(dy, dx), fa) > w.arc / 2 + Math.asin(Math.min(1, hr / d))) continue;
    damageEnemy(game, e, dmg, { x: dx / (d || 1), y: dy / (d || 1) }, w);
  }
}

export function damageEnemy(game, e, dmg, dir, w) {
  if (e.state === "kneel") {
    // the verdict is asked outright (content.js decideFate); a spared one stays spared
    if (e.cultist && e.t > 0.7 && game.state.cult[e.cultist] === "kneel" && !game.scripting) game.finishCultist(e);
    return;
  }
  if (e.state === "down" || e.invuln > 0) return;
  // an illusion bursts at the first touch; striking the real witch breaks every illusion at once
  if (e.clone) { popClone(game, e); game.hitstop(0.05); game.shake(1, 0.08); return; }
  if (e.type === "witch") popClones(game);
  e.provoked = true;
  // the knight lowers the shield while recovering from a slam or a bash
  if (e.type === "gateknight" && e.shieldHp > 0 && e.state !== "rec") {
    const toP = Math.atan2(-dir.y, -dir.x);
    if (angDiff(toP, e.shieldAng) < 1.3) {
      e.shieldHp -= w.shield;
      e.invuln = 0.15;
      game.hitstop(0.05);
      sfx("clang", 0.9, e.shieldHp <= 0 ? 0.7 : 1);
      game.spark(e.x - dir.x * 0.4, e.y - dir.y * 0.4, 6);
      game.shake(2, 0.12);
      const p = game.player;
      p.knock = { x: -dir.x * 3.5, y: -dir.y * 3.5 };
      if (e.shieldHp <= 0) {
        e.shieldHp = 0;
        e.speed = 1.6;
        game.spark(e.x, e.y, 16);
        game.shake(4, 0.3);
        game.fx.push({ kind: "shard", x: e.x, y: e.y, t: 0, dur: 0.8 });
      }
      return;
    }
  }
  e.hp -= dmg;
  e.flash = 0.12;
  e.invuln = 0.18;
  sfx("hit", 0.9);
  if (w.finisher) sfx("clang", 0.35, 0.6);
  game.spark(e.x, e.y, 3, "#7a2018");
  game.spark(e.x - dir.x * 0.15, e.y - dir.y * 0.15, w.finisher ? 9 : 5); // bright chips where the edge bit
  const kb = (w.knock * 6) / (e.mass || 1);
  e.kb = { x: dir.x * kb, y: dir.y * kb };
  if (w.stagger) e.stun = Math.max(e.stun || 0, e.boss ? w.stagger * 0.4 : w.stagger);
  // a hit breaks a common enemy's wind-up instead of trading blows
  if (!e.boss && (e.state === "wind" || e.state === "aim")) { setState(e, e.ai === "xbow" ? "move" : "rec"); e.cool = Math.max(e.cool, 0.6); }
  // the hero freezes on the contact pose (the blow lands mid-arc), so the stop reads as weight
  game.hitstop(w.finisher ? 0.14 : 0.08);
  game.shake(w.finisher ? 4 : 2, w.finisher ? 0.18 : 0.1);
  if (e.hp <= 0) game.enemyDown(e);
}

// ---------- hero drawing: 8 screen directions, separate weapon ----------
// hero art: IMG.spr["hero_<dir>_<frame>"], dir in s/se/e/ne/n (sw/w/nw mirror se/e/ne), frame idle/walkL/walkR/run.
// HERO_DRAW.scale scales the body and everything measured from it (hand points, procedural blades, trails).
export const HERO_DRAW = { scale: 1 };
// hero art exists for this direction and frame, directly or through FRAMES.hero.artMap (WP-03)
function heroHas(src, f) { if (IMG.spr[`hero_${src}_${f}`]) return true; const a = FRAMES.hero.artMap[f.replace(/\d+$/, "")]; return !!(a && a[src] && IMG.spr[`hero_${a[src]}_${f}`]); }
const DIR8 = ["e", "se", "s", "sw", "w", "nw", "n", "ne"];
const MIRROR = { sw: "se", w: "e", nw: "ne" };
const BACK_DIRS = { n: true, ne: true, nw: true };
// screen direction (one of 8) of a world facing vector
export function heroDir(face) {
  const s = worldVecToScreen(face.x, face.y);
  if (!s.x && !s.y) return "s";
  const i = ((Math.round(Math.atan2(s.y, s.x) / (Math.PI / 4)) % 8) + 8) % 8;
  return DIR8[i];
}

// pick the body image: new 8-direction art first, else the old hero_<weapon>{_back} sprites
function heroLook(p, st, dir, moving, dashing) {
  const src = MIRROR[dir] || dir, flip = !!MIRROR[dir];
  let frame = "idle";
  const HF = FRAMES.hero, has = (f) => heroHas(src, f);
  // today's two-frame step, paced by distance walked (p.gait counts loops)
  const legacy = () => (Math.floor((p.gait || 0) * 2) % 2 ? "walkR" : "walkL");
  if (moving && p.state === "idle") {
    const act = dashing && has("run0") ? "run" : has("walk0") ? "walk" : null;
    if (act) frame = act + phaseIdx(p.gait || 0, HF[act].n, HF[act].phase); // D-104 phase table (walk), even (run)
    else if (dashing && has("run")) frame = ["walkL", "run", "walkR", "run"][Math.floor((p.gait || 0) * 4) % 4];
    else frame = legacy();
  } else if (p.state === "roll") frame = has("roll0") ? "roll" + phaseIdx(Math.min(0.999, p.t / ROLL_T), HF.roll.n, HF.roll.phase) : "run";
  else if (p.state === "attack" && WEAPONS[st.weapon]) frame = attackFrame(p, st.weapon, p.t);
  else if (p.state === "hurt" && has("hurt")) frame = "hurt";
  else if (p.state === "dead" && has("fall0")) frame = p.t >= HF.fall.dur && has("fall1") ? "fall1" : "fall0";
  // WP-03 artMap: some directions borrow another direction's art for one action (run se/ne = e, fall s/n, strike n, finish s)
  const amap = (f) => { const a = HF.artMap[f.replace(/\d+$/, "")]; return (a && a[src] && IMG.spr[`hero_${a[src]}_${f}`]) ? a[src] : src; };
  const tryName = (f) => { const s2 = amap(f); return IMG.spr[`hero_${s2}_${f}`] ? `hero_${s2}_${f}` : null; };
  let name = tryName(frame) || (frame === "run" ? tryName(legacy()) : null) || tryName("idle");
  if (name) return { im: IMG.spr[name], name, flip, baked: false };
  // fallback: the old two-way sprites (the empty-handed one, so the separate weapon shows)
  const s = worldVecToScreen(p.face.x, p.face.y);
  const back = !!BACK_DIRS[dir];
  const walkF = moving && p.state === "idle" ? "_" + legacy() : "";
  const bases = IMG.spr.hero_none ? ["hero_none", `hero_${st.weapon || "none"}`] : [`hero_${st.weapon || "none"}`];
  for (const base of bases) {
    let nm = `${base}${back ? "_back" : ""}${walkF}`;
    if (!IMG.spr[nm]) nm = `${base}${back ? "_back" : ""}`;
    if (IMG.spr[nm]) return { im: IMG.spr[nm], name: nm, flip: back ? s.x < 0 : s.x > 0, baked: base !== "hero_none" && !!st.weapon };
  }
  return { im: null, name: "", flip: false, baked: false };
}

export function drawPlayer(g, game) {
  const p = game.player, st = game.state;
  // frozen by a cutscene, dialogue or menu: stand still instead of running in place
  const frozen = game.scripting > 0 || !!game.dialog || !!game.menu || game.paused;
  tickAnim(game);
  // walking into a wall drops to the idle pose; the step frames follow the distance actually covered
  // the tick an attack/roll/hurt ends returns before the move code: keep stepping if the stick is held (no 1-frame idle pop)
  const outOf = p.state === "idle" && p._prevState && p._prevState !== "idle" && p._prevState !== "dead" && !!(input.move.x || input.move.y);
  const gt = trackGait(p, (p.moving || outOf) && !frozen && p.state === "idle");
  const moving = gt.moving, dashing = p.dashing && moving;
  const dir = heroShownDir(p, heroDir(p.face));
  if (moving) {
    const src = MIRROR[dir] || dir, HF = FRAMES.hero, has = (f) => heroHas(src, f);
    // walk start from standing (AN-08): snap to the next frame boundary so the first step frame shows in full
    if (p._gaitStart) {
      const n = dashing ? (has("run0") ? HF.run.n : has("walk0") ? HF.walk.n : has("run") ? 4 : 2) : has("walk0") ? HF.walk.n : 2;
      p.gait = alignPhase(p.gait || 0, n);
      p._gaitStart = false;
    }
    const cyc = dashing ? (has("run0") ? HF.run.cycle : has("walk0") ? HF.walk.cycle * 1.2 : HF.legacyRun.cycle) : has("walk0") ? HF.walk.cycle : HF.legacyWalk.cycle;
    if (gt.d > 0) p.gait = (p.gait || 0) + gt.d / cyc;
    const foot = Math.floor((p.gait || 0) * 2); // AU-3: a footfall every half loop (two steps a loop), the room floor's sound
    if (p._foot != null && foot !== p._foot && game.room && p.state !== "roll") stepSfx(game.room, dashing);
    p._foot = foot;
  }
  const s = worldVecToScreen(p.face.x, p.face.y);
  const back = !!BACK_DIRS[dir];
  const look = heroLook(p, st, dir, moving, dashing);
  const sc = HERO_DRAW.scale;
  let dx = 0, dy = 0;
  // the walk frames carry the step themselves; no extra bob
  if (p.state === "attack" && WEAPONS[st.weapon]) {
    const T = swingTime(st.weapon, p.combo), W0 = T.wind, A0 = T.active;
    // lean back through the wind-up, snap forward into the blow, ease back through the recovery
    const k = p.t < W0 ? -ease(clamp01(p.t / (W0 - T.hold))) : p.t < W0 + A0 ? lerp(-1, 1, easeOut(clamp01((p.t - W0) / (A0 * 0.6)))) : 1 - EASE.inOut(clamp01((p.t - W0 - A0) / T.rec)); // eased settle back to stance (AN-03)
    const l = Math.hypot(s.x, s.y) || 1;
    dx = Math.round((s.x / l) * 3 * k * sc);
    dy += Math.round((s.y / l) * 2 * k * sc);
    // the weight settles: a short dip right after the blow (deeper for the finisher)
    if (p.t >= W0 + A0) dy += Math.round(Math.sin(Math.PI * clamp01((p.t - W0 - A0) / (T.rec * 0.5))) * (p.combo === 2 ? 2 : 1.2) * sc);
  }
  if (p.state === "roll") dy = -Math.round(Math.sin((p.t / ROLL_T) * Math.PI) * 4 * sc);
  let alpha = 1;
  if (p.state === "dead") alpha = Math.max(0.15, 1 - p.t);
  const blink = p.iframes > 0 && p.state !== "roll" && p.state !== "dead" && Math.floor(p.iframes * 20) % 2 === 0;
  const f = toScreen(p.x, p.y);
  // body height for the blade length and hand reach: the standing frame, so taller attack poses don't lengthen the sword
  const idleIm = IMG.spr[`hero_${MIRROR[dir] || dir}_idle`] || look.im;
  const H = (idleIm ? idleIm.height : 32) * sc;
  const feet = { x: f.x + dx, y: f.y + dy + 2 };
  p._draw = { feet, H }; // read by the slash trail in drawFx
  // the weapon: carried, or swinging; drawn behind or in front of the body depending on where it points
  drawGhosts(g, p, look, dy, sc, frozen);
  let wp = null;
  if (st.weapon && !(look.baked && p.state !== "attack")) wp = weaponPose(p, st.weapon, dir, H);
  if (!blink && wp && !wp.front) drawWeapon(g, st.weapon, feet, wp, H, alpha);
  // standing still: breathe; just out of a roll (with roll art): a short landing squash
  const breath = p.state === "idle" && !moving ? breathLift(p, "hero") : 0;
  if (p._prevState === "roll" && p.state !== "roll") p._landAt = ANIM.clock;
  p._prevState = p.state;
  let sqx = 1, sqy = 1;
  const lu = (ANIM.clock - (p._landAt ?? -9)) / 0.12;
  if (lu < 1 && IMG.spr[`hero_${MIRROR[dir] || dir}_roll0`]) { const q = FRAMES.landSquash * (1 - EASE.inOut(lu)); sqy = 1 - q; sqx = 1 + q * 0.6; }
  // walk/run -> stand settle (works with today's art)
  else if (p.state === "idle" && !moving && !game.paused && !game.menu) ({ sqx, sqy } = settleSquash(p));
  const so = { flip: look.flip, dx, dy, alpha, scale: sc, breath, sqx, sqy };
  p._frame = look.name;
  if (!blink) drawSprite(g, look.im, p.x, p.y, so);
  if (p.flash > 0 && FLASH[look.name]) drawSprite(g, FLASH[look.name], p.x, p.y, { ...so, alpha: 0.85 });
  if (!blink && wp && wp.front) drawWeapon(g, st.weapon, feet, wp, H, alpha);
  else if (!blink && wp && !wp.carried && !wp.hidden) drawWeapon(g, st.weapon, feet, wp, H, alpha, true);
  if (p.carrying) {
    const sh = IMG.prop.shield;
    const fs = toScreen(p.x + p.face.x * 0.3, p.y + p.face.y * 0.3);
    if (back || !sh) return; // the body hides it from behind
    g.drawImage(sh, Math.round(fs.x - sh.width / 2), Math.round(fs.y - sh.height - 4 + dy));
  }
}

// ---------- weapons: carried pose, swings, slash trails ----------
// weapon art IMG.spr.wpn_gs / wpn_mace points straight up, grip at the bottom centre, hand point 8% above the bottom
const WPN_SPR = { gs: "wpn_gs", mace: "wpn_mace" };
const HAND_AT = 0.08;
// grip-to-tip length on screen at full extension
function weaponLen(kind, H) {
  const im = IMG.spr[WPN_SPR[kind]];
  if (im) return im.height * (1 - HAND_AT) * HERO_DRAW.scale;
  return H * (kind === "mace" ? 0.55 : 0.8);
}
// carried pose per unique screen direction (mirrored for sw/w/nw):
// hand position as a fraction of body height (x right, y up from the feet), blade angle in degrees (0 up, + clockwise)
const CARRY = {
  gs: { // rests on the shoulder, angled back
    s: { hx: 0.2, hy: 0.55, a: 30 }, se: { hx: -0.12, hy: 0.56, a: -36 }, e: { hx: -0.06, hy: 0.55, a: -44 },
    ne: { hx: 0.12, hy: 0.56, a: 34 }, n: { hx: 0.2, hy: 0.56, a: 26 },
  },
  mace: { // hangs at the side
    s: { hx: 0.27, hy: 0.36, a: 168 }, se: { hx: 0.22, hy: 0.36, a: 160 }, e: { hx: 0.04, hy: 0.36, a: 166 },
    ne: { hx: -0.22, hy: 0.38, a: 194 }, n: { hx: -0.27, hy: 0.38, a: 192 },
  },
};
function carryPose(kind, dir, H) {
  const src = MIRROR[dir] || dir, m = MIRROR[dir] ? -1 : 1;
  const c = (CARRY[kind] || CARRY.gs)[src];
  const a = (c.a * m * Math.PI) / 180, L = weaponLen(kind, H) * 0.97;
  return { hx: c.hx * m * H, hy: -c.hy * H, dx: Math.sin(a) * L, dy: -Math.cos(a) * L, front: !BACK_DIRS[dir], mirror: m < 0 };
}
const ease = (u) => u * u * (3 - 2 * u);
const easeOut = (u) => 1 - (1 - u) * (1 - u);
const lerp = (a, b, u) => a + (b - a) * u;
const clamp01 = (u) => Math.max(0, Math.min(1, u));
// the swinging blade at attack time tau: hand (relative to the feet) and blade vector, both in screen px.
// Normal swings sweep ~150 degrees (mace ~110) around the facing on the floor plane: combo 0 a forehand from
// the sword-hand side, combo 1 the backhand; the finisher is an overhead chop, canted a little off the facing
// so it still reads when the hero faces the camera. Wind-up eases to the top and holds; the blow accelerates
// through contact; the recovery carries the blade on past the target and lets the tip sag.
function swingPose(p, kind, tau, H) {
  const T = swingTime(kind, p.combo), L = weaponLen(kind, H), rb = L / 22.6; // rb: blade length in world units at the side
  const heavy = kind === "mace", fin = p.combo === 2, sgn = p.combo === 1 ? 1 : -1;
  const fa = Math.atan2(p.face.y, p.face.x);
  const W0 = T.wind, A0 = T.active, R0 = T.rec, WU = W0 - T.hold;
  const hold = T.hold ? clamp01((tau - WU) / T.hold) : 0; // creeps a hair further back during the held pause
  let a = fa, E;
  if (!fin) {
    const ARC = heavy ? 1.92 : 2.62, BACK = heavy ? 0.3 : 0.24, FOLLOW = heavy ? 0.3 : 0.55;
    const EUP = heavy ? 0.8 : 0.5; // wind-up: the blade cocked back over the shoulder, close to level
    const B = -ARC / 2 - BACK - 0.06;
    let sig;
    if (tau < W0) { const u = ease(clamp01(tau / WU)); sig = lerp(-ARC * 0.15, -ARC / 2 - BACK, u) - 0.06 * hold; E = lerp(0.3, EUP, u); }
    else if (tau < W0 + A0) { const v = clamp01((tau - W0) / A0), u = v * v * (2 - v); sig = lerp(B, ARC / 2, u); E = lerp(EUP, -0.15, u); }
    else { const u = clamp01((tau - W0 - A0) / R0); sig = ARC / 2 + FOLLOW * easeOut(clamp01(u * 2.2)); E = -0.15 - 0.25 * easeOut(clamp01(u * 2)); }
    a = fa + sgn * sig;
  } else {
    const CANT = 0.4;
    if (tau < W0) { E = lerp(0.9, 2.2, ease(clamp01(tau / WU))) + 0.05 * hold; a = fa + CANT; }
    else if (tau < W0 + A0) { const v = clamp01((tau - W0) / A0), u = v * v * (2 - v); E = lerp(2.25, -0.4, u); a = fa + CANT * (1 - 0.6 * u); }
    else { E = -0.4 + 0.1 * clamp01((tau - W0 - A0) / R0); a = fa + CANT * 0.4; }
  }
  const ce = Math.cos(E), se = Math.sin(E);
  const hv = worldVecToScreen(Math.cos(a), Math.sin(a));
  const dx = hv.x * rb * ce, dy = hv.y * rb * ce - L * se;
  const l = Math.hypot(dx, dy) || 1;
  // the hand follows the blade around the shoulder
  const hx = (dx / l) * 0.14 * H, hy = -0.5 * H + (dy / l) * 0.08 * H - (fin ? 0.05 * H * Math.max(0, se) : 0);
  // in front of the body when the blade points toward the camera (down the screen in depth)
  const depth = (Math.cos(a) + Math.sin(a)) * ce;
  return { hx, hy, dx, dy, front: depth > -0.2, mirror: false };
}
function mixPose(A, B, m) {
  if (m <= 0) return A;
  if (m >= 1) return B;
  const la = Math.hypot(A.dx, A.dy), lb = Math.hypot(B.dx, B.dy);
  const pa = Math.atan2(A.dx, -A.dy);
  let d = Math.atan2(B.dx, -B.dy) - pa;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  const ph = pa + d * m, l = lerp(la, lb, m);
  return { hx: lerp(A.hx, B.hx, m), hy: lerp(A.hy, B.hy, m), dx: Math.sin(ph) * l, dy: -Math.cos(ph) * l, front: m < 0.5 ? A.front : B.front, mirror: m < 0.5 ? A.mirror : B.mirror };
}
// sword drawn and ready: held low in front of the body, the blade raised toward the facing
function readyPose(p, kind, H) {
  const L = weaponLen(kind, H), rb = L / 22.6;
  const a = Math.atan2(p.face.y, p.face.x) + 0.55, E = kind === "mace" ? 0.55 : 0.8;
  const ce = Math.cos(E), se = Math.sin(E);
  const hv = worldVecToScreen(Math.cos(a), Math.sin(a));
  const dx = hv.x * rb * ce, dy = hv.y * rb * ce - L * se;
  const l = Math.hypot(dx, dy) || 1;
  return { hx: (dx / l) * 0.16 * H, hy: -0.44 * H, dx, dy, front: (Math.cos(a) + Math.sin(a)) * ce > -0.2, mirror: false };
}
// where the hero's right (sword) hand is in each idle sprite, in the sprite's logical pixels from its top-left
// (measured on hero_<dir>_idle; sw/w/nw mirror se/e/ne). The weapon's grip is always pinned here.
// WP-03 handoff hand_px.json (logical px from the sprite's top-left; recut = today's values carried onto the re-cut art,
// new = the new poses). strike n / finish s borrow ne / se through FRAMES.hero.artMap.
const HAND_PX = {
  idle: { s: [11.3, 28.5], se: [11.7, 25.9], e: [17.6, 27.1], ne: [26.4, 25.7], n: [26.0, 28.1] },
  raise: { s: [17.5, 7.3], se: [16.8, 6.6], e: [18.4, 5.3], ne: [17.6, 6.0], n: [17.5, 6.6] },
  strike: { s: [20.3, 21.8], se: [30.4, 14.9], e: [29.8, 14.9], ne: [30.3, 14.5], n: [17.2, 23.6] },
  finish: { se: [22.9, 31.6], e: [26.4, 32.3], ne: [28.2, 31.0], n: [33.1, 30.3] },
  windA: { s: [11.0, 13.6], se: [8.1, 13.3], e: [12.7, 6.6], ne: [23.0, 15.1], n: [24.4, 13.3] },
  windB: { s: [23.6, 13.6], se: [21.3, 13.4], e: [16.2, 13.4], ne: [9.5, 12.6], n: [10.4, 13.3] },
};
// WP-03 / D-137: the blade direction the new strike / finish art was drawn for (degrees, 0 up, + clockwise; s strike 120 by D-137)
const GRIP_DEG = { strike: { s: 120, se: 23, e: 12, ne: 43 }, finish: { se: 112, e: 110, ne: 113, n: 113 } };
const HAND_HIDDEN = {}; // WP-03: n strike now borrows ne art, whose fist shows (HAND_HIDDEN_add strike:ne false)
// the body pose during an attack. The finisher lifts both fists overhead (raise) and chops (strike).
// The sweeps wind up to one shoulder (windA forehand, windB backhand) and, late in the recovery, end
// wound to the other one; without that art they fall back to raise / strike.
export function attackFrame(p, kind, t) {
  const T = swingTime(kind, p.combo);
  if (p.combo === 2) { if (t < T.wind) return "raise"; const d2 = heroDir(p.face); return heroHas(MIRROR[d2] || d2, "finish") ? "finish" : "strike"; } // WP-03: the finisher chop has its own art
  const dir = heroDir(p.face), src = MIRROR[dir] || dir;
  let side = p.combo === 1 ? 1 : 0;
  if (MIRROR[dir]) side = 1 - side; // a mirrored body holds the sword in the other hand
  const has = (f) => heroHas(src, f);
  if (t < T.wind) { const f = side ? "windB" : "windA"; return has(f) ? f : "raise"; }
  if (t >= T.wind + T.active + T.rec * 0.35) { const f = side ? "windA" : "windB"; if (has(f)) return f; }
  return "strike";
}
function handPoint(dir, frame = "idle") {
  const src0 = MIRROR[dir] || dir, m = MIRROR[dir] ? -1 : 1, am = FRAMES.hero.artMap[frame];
  const src = am && am[src0] && IMG.spr[`hero_${am[src0]}_${frame}`] ? am[src0] : src0; // WP-03 artMap
  let im = IMG.spr[`hero_${src}_${frame}`], hp = HAND_PX[frame] && HAND_PX[frame][src];
  if (!im || !hp) { frame = "idle"; im = IMG.spr[`hero_${src}_idle`]; hp = HAND_PX.idle[src]; }
  if (!im || !hp) return null;
  const s = HERO_DRAW.scale;
  return { x: (hp[0] - im.width / 2) * m * s, y: (hp[1] - im.height) * s, hidden: !!HAND_HIDDEN[`${frame}:${src}`], grip: GRIP_DEG[frame] && GRIP_DEG[frame][src], m };
}
function weaponPose(p, kind, dir, H) {
  const wp = weaponPoseRaw(p, kind, dir, H);
  const frame = p.state === "attack" && WEAPONS[kind] ? attackFrame(p, kind, p.t) : "idle";
  const h = wp && handPoint(dir, frame);
  if (h) { wp.hx = h.x; wp.hy = h.y; wp.hidden = h.hidden; }
  // WP-03 / D-137: on the new strike / finish art the blade points the way the art was drawn for (length kept)
  if (h && h.grip != null) { const L = Math.hypot(wp.dx, wp.dy), a = (h.grip * Math.PI) / 180; wp.dx = Math.sin(a) * L * h.m; wp.dy = -Math.cos(a) * L; }
  return wp;
}
function weaponPoseRaw(p, kind, dir, H) {
  const sword = kind === "gs";
  let carry = carryPose(kind, dir, H);
  // the sword is only in the hero's hands while swinging; between attacks it is not shown at all
  if (sword) {
    if (p.state !== "attack") return null;
    carry = readyPose(p, kind, H);
  }
  if (p.state !== "attack" || !WEAPONS[kind]) return carry;
  const w = swingTime(kind, p.combo), t = p.t;
  const sw = swingPose(p, kind, t, H);
  let m = 1;
  // ease out of the carried pose at the start of a fresh swing, back into it at the end of the recovery
  if (!p.combo && t < w.wind * 0.45) m = ease(t / (w.wind * 0.45));
  const r0 = w.wind + w.active + w.rec * 0.55, r1 = w.wind + w.active + w.rec;
  if (t > r0) m = Math.min(m, 1 - ease(clamp01((t - r0) / (r1 - r0))));
  return mixPose(carry, sw, m);
}
// draw the weapon at feet + hand, rotated along the blade vector, foreshortened along its length
function drawWeapon(g, kind, feet, wp, H, alpha = 1, gripOnly = false) {
  const L = weaponLen(kind, H);
  const len = Math.hypot(wp.dx, wp.dy);
  const k = Math.max(0.3, Math.min(1.15, len / L));
  const phi = Math.atan2(wp.dx, -wp.dy);
  const im = IMG.spr[WPN_SPR[kind]];
  g.save();
  // grip only: just the hilt around the fist, so the hand still holds it when the blade swings behind the body
  if (gripOnly) { g.beginPath(); g.arc(feet.x + wp.hx, feet.y + wp.hy, L * 0.13, 0, Math.PI * 2); g.clip(); }
  if (alpha < 1) g.globalAlpha = alpha;
  g.translate(feet.x + wp.hx, feet.y + wp.hy);
  g.rotate(phi);
  g.scale(wp.mirror ? -1 : 1, k);
  if (im) {
    const s = HERO_DRAW.scale, iw = im.width * s, ih = im.height * s;
    g.drawImage(im, -iw / 2, -ih * (1 - HAND_AT), iw, ih);
  } else drawBlade(g, kind, L, H / 32);
  g.restore();
}
// a stand-in blade while the weapon art is missing: dark steel with a light edge (grip at 0, pointing up)
function drawBlade(g, kind, L, u) {
  const px = Math.max(1, u);
  if (kind === "mace") {
    g.fillStyle = "#4a3020"; g.fillRect(-px, -L * 0.72, px * 2, L * 0.8);
    g.fillStyle = "#2a2226"; g.fillRect(-L * 0.13, -L, L * 0.26, L * 0.3);
    g.fillStyle = "#6a6870"; g.fillRect(-L * 0.13, -L, px, L * 0.3); g.fillRect(-L * 0.02, -L * 1.04, px * 1.5, L * 0.36);
    g.fillStyle = "#16120f"; g.fillRect(-L * 0.17, -L * 0.88, L * 0.34, px);
    return;
  }
  const bw = Math.max(1.5 * px, L * 0.06);
  g.fillStyle = "#2a1c16"; g.fillRect(-px, -L * 0.13, px * 2, L * 0.21);           // grip
  g.fillStyle = "#4a4048"; g.fillRect(-px * 1.5, L * 0.06, px * 3, px * 2);        // pommel
  g.fillRect(-L * 0.17, -L * 0.15, L * 0.34, px * 2);                              // guard
  g.fillStyle = "#3a3842";
  g.beginPath();
  g.moveTo(-bw, -L * 0.15); g.lineTo(bw, -L * 0.15); g.lineTo(bw * 0.8, -L * 0.88); g.lineTo(0, -L); g.lineTo(-bw * 0.8, -L * 0.88);
  g.closePath(); g.fill();
  g.strokeStyle = "#b8bcc8"; g.lineWidth = px;
  g.beginPath(); g.moveTo(bw * 0.7, -L * 0.16); g.lineTo(bw * 0.6, -L * 0.88); g.lineTo(0, -L); g.stroke();
  g.strokeStyle = "rgba(156,42,30,0.8)"; g.lineWidth = px * 0.8;
  g.beginPath(); g.moveTo(0, -L * 0.22); g.lineTo(0, -L * 0.8); g.stroke();
}
// the curved slash trail: a pale-blue ribbon swept by the blade, a white core along the edge, fading behind the tip
function drawSwingTrail(g, game) {
  const p = game.player, st = game.state;
  if (!p || p.state !== "attack" || !st || !WEAPONS[st.weapon] || !p._draw) return;
  const kind = st.weapon, w = swingTime(kind, p.combo), { feet, H } = p._draw;
  const fin = p.combo === 2, heavy = kind === "mace";
  // the ribbon runs on a little into the follow-through, then fades
  const t0 = w.wind, tEnd = w.wind + w.active + (fin ? 0.03 : 0.05);
  if (p.t < t0) return;
  const t1 = Math.min(p.t, tEnd);
  const linger = fin ? 0.25 : 0.16;
  const fade = p.t <= tEnd ? 1 : 1 - (p.t - tEnd) / linger;
  if (fade <= 0 || t1 <= t0) return;
  const n = 16, pts = [];
  for (let i = 0; i <= n; i++) {
    const tau = t0 + ((t1 - t0) * i) / n;
    const s = swingPose(p, kind, tau, H), hp = handPoint(heroDir(p.face), attackFrame(p, kind, tau));
    if (hp) { s.hx = hp.x; s.hy = hp.y; } // the trail sweeps from the same hand that holds the blade
    pts.push(s);
  }
  const inner = fin ? 0.45 : heavy ? 0.5 : 0.42, outer = 1.03;
  const at = (s, r) => ({ x: feet.x + s.hx + s.dx * r, y: feet.y + s.hy + s.dy * r });
  const u = (H / 32) * (fin ? 1.5 : 1);
  g.save();
  g.lineCap = "round";
  for (let i = 0; i < n; i++) {
    const a = fade * Math.pow((i + 1) / n, 1.3); // older part of the arc is fainter
    const A = pts[i], B = pts[i + 1];
    const o0 = at(A, outer), o1 = at(B, outer), i0 = at(A, inner), i1 = at(B, inner);
    g.fillStyle = `rgba(160,200,255,${0.32 * a})`;
    g.beginPath(); g.moveTo(o0.x, o0.y); g.lineTo(o1.x, o1.y); g.lineTo(i1.x, i1.y); g.lineTo(i0.x, i0.y); g.closePath(); g.fill();
    const m0 = at(A, 0.82), m1 = at(B, 0.82);
    g.strokeStyle = `rgba(205,228,255,${0.55 * a})`; g.lineWidth = 2.4 * u;
    g.beginPath(); g.moveTo(m0.x, m0.y); g.lineTo(m1.x, m1.y); g.stroke();
    g.strokeStyle = `rgba(255,255,255,${0.95 * a})`; g.lineWidth = 1.2 * u;
    g.beginPath(); g.moveTo(o0.x, o0.y); g.lineTo(o1.x, o1.y); g.stroke();
  }
  g.restore();
}

// ---------- enemies ----------
// how close the hero must come before a common enemy notices (rooms are 30 tiles across now)
const AGGRO = 9;
const DEF = {
  bandit: { sprite: "bandit", hp: 4, r: 0.24, speed: 1.9, ai: "melee", dmg: 1, wind: 0.45, reach: 1.1, cd: 1.0, exp: 3, mass: 1 },
  cultist: { sprite: "cultist", hp: 6, r: 0.24, speed: 2.2, ai: "melee", dmg: 1, wind: 0.36, reach: 1.1, cd: 0.8, exp: 6, mass: 1 },
  dog: { sprite: "dog", hp: 3, r: 0.22, speed: 3.0, ai: "dog", dmg: 1, exp: 2, mass: 0.7, side: true },
  xbow: { sprite: "xbow", hp: 3, r: 0.24, speed: 1.6, ai: "xbow", dmg: 1, exp: 4, mass: 1 },
  gateknight: { sprite: "gateknight", hp: 16, r: 0.34, speed: 1.1, ai: "knight", dmg: 2, exp: 0, mass: 4, boss: true },
  bear: { sprite: "bear", hp: 26, r: 0.45, hitR: 0.8, speed: 2.2, ai: "bear", dmg: 2, exp: 8, mass: 5, boss: true, side: true },
  // the legendary white wolf behind the charcoal burners' hut: the bear's moves, twice the bear
  wolf: { sprite: "wolf", hp: 52, r: 0.5, hitR: 1.0, speed: 3.4, ai: "bear", dmg: 2, exp: 20, mass: 5, boss: true, side: true, dmgMul: 1.7, chargeSpd: 9.5, cdMul: 0.65 },
  // the forest mid-boss: a bandit chief with a double-bladed axe (overhead chop, whirling spin)
  axechief: { sprite: "axechief", hp: 18, r: 0.32, speed: 1.75, ai: "axe", dmg: 2, exp: 12, mass: 3, boss: true },
  // cult spearmen: long reach, a lunging thrust
  spearman: { sprite: "spearman", hp: 6, r: 0.24, speed: 1.8, ai: "spear", dmg: 1, wind: 0.55, reach: 2.1, cd: 1.3, exp: 5, mass: 1 },
  leader: { sprite: "messenger", hp: 18, r: 0.25, speed: 1.4, ai: "leader", dmg: 1, exp: 0, mass: 2, boss: true },
  // the crypt witch (dungeon 3, the cult's "guard"): curses, illusory clones, risen skeletons
  witch: { sprite: "witch", hp: 40, r: 0.28, speed: 1.6, ai: "witch", dmg: 1, exp: 0, mass: 2.5, boss: true, light: 40 },
  // skeleton warriors the witch raises from the floor: plain melee
  skeleton: { sprite: "skeleton", hp: 4, r: 0.24, speed: 1.75, ai: "skel", dmg: 1, wind: 0.5, reach: 1.1, cd: 1.2, exp: 1, mass: 1 },
};

export function makeEnemy(type, x, y, extra = {}) {
  const d = DEF[type];
  const hp = extra.hp ?? d.hp;
  return {
    type, ...d, maxHp: hp, x, y, state: "idle", t: 0, cool: 0.6 + Math.random() * 0.8,
    flash: 0, invuln: 0, kb: null, stun: 0, face: { x: 0, y: 1 }, side: d.side, strafe: Math.random() < 0.5 ? 1 : -1,
    ...extra, hp,
  };
}

const WINDUP = { melee: ["wind"], dog: ["wind"], xbow: ["aim"], knight: ["slam"], bear: ["swipe", "rear"], axe: ["chop", "spinwind"], spear: ["wind"], leader: ["cast", "staff", "zap", "beam"], skel: ["wind"] };
// at most two common enemies wind up at once; the rest circle and wait their turn
function attackers(game) { return game.enemies.filter((e) => !e.boss && (e.state === "wind" || e.state === "lunge")).length; }
// seconds left before a telegraphed attack lands
function windLeft(e) {
  const T = { chop: 0.65, spinwind: 0.7, wind: e.ai === "dog" ? 0.4 : e.wind, aim: 0.65, slam: 0.75, swipe: 0.55, bash: 0.55, charge: 0.7, rear: 0.6, zap: 0.8, beam: 1.0, volley: 0.8, summon: 1.0, burst: 0.5, circle: 0.5 };
  return T[e.state] != null ? T[e.state] - e.t : 1;
}
function isWindup(e) {
  // the new big attacks keep their state after they land; only the build-up blinks
  if (e.ai === "witch") return ["volley", "summon", "burst"].includes(e.state) && windLeft(e) > 0;
  if (e.state === "rear" || e.state === "zap" || e.state === "beam") return windLeft(e) > 0;
  if ((WINDUP[e.ai] || []).includes(e.state)) return true;
  if ((e.state === "bash" && e.t < 0.55) || (e.state === "charge" && e.t < 0.7)) return true;
  return false;
}

export function updateEnemy(game, e, dt) {
  e.t += dt;
  e.flash = Math.max(0, e.flash - dt);
  e.invuln = Math.max(0, e.invuln - dt);
  e.cool -= dt;
  if (e.kb) {
    tryMove(game.room, e, e.kb.x * dt, e.kb.y * dt);
    const k = Math.pow(0.002, dt);
    e.kb.x *= k; e.kb.y *= k;
    if (Math.hypot(e.kb.x, e.kb.y) < 0.15) e.kb = null;
  }
  if (e.state === "dying") { if (e.t > 0.45) e.dead = true; return; }
  if (e.state === "kneel" || e.state === "down") return;
  if (e.frozen) return;
  if (e.stun > 0) { e.stun -= dt; e.moving = false; return; }
  AI[e.ai](game, e, dt);
}

function toPlayer(game, e) {
  const p = game.player;
  const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy);
  return { d, dir: d > 1e-5 ? { x: dx / d, y: dy / d } : { x: 0, y: 1 }, a: Math.atan2(dy, dx) };
}

const AI = {
  melee(game, e, dt) {
    const { d, dir } = toPlayer(game, e);
    e.moving = false;
    if (e.state === "idle") { if (d < AGGRO) setState(e, "chase"); else return; }
    if (e.state === "chase") {
      e.face = dir;
      if (d > 0.8) { tryMove(game.room, e, dir.x * e.speed * dt, dir.y * e.speed * dt); e.moving = true; }
      if (d < 1.05 && e.cool <= 0 && attackers(game) < 2) setState(e, "wind");
      else if (d < 1.6) { tryMove(game.room, e, -dir.y * e.strafe * 1.2 * dt, dir.x * e.strafe * 1.2 * dt); e.moving = true; }
    } else if (e.state === "wind") {
      if (e.t < e.wind - 0.15) e.face = dir; // commits to a direction just before the blow
      if (e.t >= e.wind) {
        if (d < e.reach + 0.1 && angDiff(Math.atan2(dir.y, dir.x), Math.atan2(e.face.y, e.face.x)) < 1.2) game.hurtPlayer(e.dmg, e);
        e.kb = { x: dir.x * 2.5, y: dir.y * 2.5 };
        setState(e, "rec");
        e.cool = e.cd;
      }
    } else if (e.state === "rec") {
      if (e.t > 0.35) setState(e, "chase");
    }
  },

  dog(game, e, dt) {
    const { d, dir } = toPlayer(game, e);
    e.moving = false;
    if (e.cower) {
      e.cowering = true;
      if (d < 1.7 || e.provoked) { e.cower = false; e.cowering = false; setState(e, "chase"); }
      return;
    }
    if (e.state === "idle") { if (d < AGGRO) setState(e, "chase"); else return; }
    if (e.state === "chase") {
      e.moveDir = dir;
      if (d > 1.0) { tryMove(game.room, e, dir.x * e.speed * dt, dir.y * e.speed * dt); e.moving = true; }
      if (d < 1.8 && e.cool <= 0 && attackers(game) < 2) { setState(e, "wind"); e.ldir = dir; }
    } else if (e.state === "wind") {
      e.ldir = dir; e.moveDir = dir;
      if (e.t >= 0.4) { setState(e, "lunge"); e.hitDone = false; }
    } else if (e.state === "lunge") {
      tryMove(game.room, e, e.ldir.x * 7 * dt, e.ldir.y * 7 * dt);
      e.moving = true;
      if (!e.hitDone && d < e.r + 0.35) e.hitDone = game.hurtPlayer(1, e);
      if (e.t > 0.24) { setState(e, "rec"); e.cool = 1.1; }
    } else if (e.state === "rec") {
      if (e.t > 0.5) setState(e, "chase");
    }
  },

  xbow(game, e, dt) {
    const { d, dir } = toPlayer(game, e);
    e.moving = false;
    if (e.state === "idle") { if (d < AGGRO + 1) setState(e, "move"); else return; }
    if (e.state === "move") {
      let mx = 0, my = 0;
      if (d < 2.6) { mx = -dir.x; my = -dir.y; }
      else if (d > 5) { mx = dir.x; my = dir.y; }
      else { mx = -dir.y * e.strafe * 0.6; my = dir.x * e.strafe * 0.6; }
      if (mx || my) {
        if (!tryMove(game.room, e, mx * e.speed * dt, my * e.speed * dt)) e.strafe *= -1;
        e.moving = true;
      }
      if (e.cool <= 0 && d < 7.5) setState(e, "aim");
    } else if (e.state === "aim") {
      if (e.t >= 0.65) {
        game.shots.push({ kind: "bolt", x: e.x + dir.x * 0.3, y: e.y + dir.y * 0.3, vx: dir.x * 6, vy: dir.y * 6, dmg: 1, life: 2 });
        sfx("bolt", 0.7);
        e.cool = 2.2;
        if (Math.random() < 0.4) e.strafe *= -1;
        setState(e, "move");
      }
    }
  },

  knight(game, e, dt) {
    const { d, dir, a } = toPlayer(game, e);
    e.moving = false;
    if (e.shieldAng == null) e.shieldAng = a;
    if (e.shieldHp > 0 && e.state !== "slam" && !(e.state === "bash" && e.t >= 0.55)) {
      let diff = a - e.shieldAng;
      while (diff > Math.PI) diff -= TAU;
      while (diff < -Math.PI) diff += TAU;
      const maxTurn = 2.0 * dt;
      e.shieldAng += Math.max(-maxTurn, Math.min(maxTurn, diff));
    }
    if (e.state === "idle") setState(e, "walk");
    if (e.state === "walk") {
      e.face = dir;
      if (d > 1.25) { tryMove(game.room, e, dir.x * e.speed * dt, dir.y * e.speed * dt); e.moving = true; }
      if (e.cool <= 0) {
        if (d < 1.8) setState(e, "slam");
        else if (d > 2.6) { e.bdir = dir; e.hitDone = false; setState(e, "bash"); }
      }
    } else if (e.state === "slam") {
      if (e.t >= 0.75) {
        if (d < 1.75 && angDiff(a, Math.atan2(e.face.y, e.face.x)) < 1.2) game.hurtPlayer(2, e);
        game.shake(3, 0.2);
        sfx("clang", 0.5, 0.55);
        game.fx.push({ kind: "dust", x: e.x + e.face.x * 0.9, y: e.y + e.face.y * 0.9, t: 0, dur: 0.4 });
        e.cool = e.shieldHp > 0 ? 1.5 : 0.9;
        setState(e, "rec");
      }
    } else if (e.state === "bash") {
      if (e.t < 0.55) { e.bdir = dir; e.face = dir; }
      else {
        const ok = tryMove(game.room, e, e.bdir.x * 5.5 * dt, e.bdir.y * 5.5 * dt);
        e.moving = true;
        if (!e.hitDone && d < e.r + 0.4) e.hitDone = game.hurtPlayer(2, e);
        if (!ok || e.t > 1.15) {
          if (!ok) { game.shake(3, 0.2); e.stun = 1.0; } // hit the wall: an opening
          e.cool = e.shieldHp > 0 ? 1.7 : 1.0;
          setState(e, "rec");
        }
      }
    } else if (e.state === "rec") {
      if (e.t > (e.shieldHp > 0 ? 0.9 : 0.55)) setState(e, "walk");
    }
  },

  bear(game, e, dt) {
    const { d, dir } = toPlayer(game, e);
    e.moving = false;
    if (e.state === "idle") setState(e, e.type === "wolf" ? "prowl" : "flee");
    if (e.state === "flee") {
      e.t2 = (e.t2 || 0) - dt;
      if (!e.fdir || e.t2 <= 0) {
        const away = Math.atan2(-dir.y, -dir.x) + (Math.random() - 0.5) * 1.6;
        e.fdir = { x: Math.cos(away), y: Math.sin(away) };
        e.t2 = 0.7 + Math.random() * 0.7;
      }
      if (!tryMove(game.room, e, e.fdir.x * 3 * dt, e.fdir.y * 3 * dt)) e.t2 = 0;
      e.moveDir = e.fdir;
      e.moving = true;
    } else if (e.state === "prowl") {
      e.moveDir = dir;
      if (d > 1.3) { tryMove(game.room, e, dir.x * e.speed * dt, dir.y * e.speed * dt); e.moving = true; }
      if (e.cool <= 0) {
        if (d < 1.7) setState(e, "swipe");
        else if (d > 1.9 && d < 4.2 && e.last !== "rear" && Math.random() < 0.55) { e.last = "rear"; e.hitDone = false; e.slammed = false; setState(e, "rear"); cry(e, "huff", 0.5, 0.8); } // AU-3 species voice
        else if (d > 2.4) { e.last = "charge"; e.bdir = dir; e.hitDone = false; setState(e, "charge"); cry(e, "roar", 0.55, 1.15); }
      }
    } else if (e.state === "swipe") {
      if (e.t < 0.4) e.moveDir = dir;
      if (e.t >= 0.55) {
        if (d < 1.8 && angDiff(Math.atan2(dir.y, dir.x), Math.atan2(e.moveDir.y, e.moveDir.x)) < 1.4) game.hurtPlayer(bearDmg(e), e);
        game.shake(2, 0.15);
        e.cool = 1.1 * (e.cdMul || 1);
        setState(e, "rec");
      }
    } else if (e.state === "charge") {
      if (e.t < 0.7) { e.bdir = dir; e.moveDir = dir; }
      else {
        const cs = e.chargeSpd || 6.5, ok = tryMove(game.room, e, e.bdir.x * cs * dt, e.bdir.y * cs * dt);
        e.moving = true;
        if (!e.hitDone && d < e.r + 0.4) e.hitDone = game.hurtPlayer(bearDmg(e), e);
        if (!ok || e.t > 1.5) {
          if (!ok) { game.shake(3, 0.25); e.stun = 0.5; }
          e.cool = 1.4 * (e.cdMul || 1);
          setState(e, "rec");
        }
      }
    } else if (e.state === "rear") {
      // rears up on its hind legs, slams down: a shock ring rolls outward across the floor
      if (e.t < 0.45) e.moveDir = dir;
      if (e.t >= 0.6 && !e.slammed) {
        e.slammed = true;
        game.shake(4, 0.35);
        cry(e, "roar", 0.8, 0.7); sfx("clang", 0.5, 0.45);
        game.fx.push({ kind: "ring", x: e.x, y: e.y, t: 0, dur: 0.55, rmax: 5 });
      }
      if (e.slammed && !e.hitDone && e.t < 1.15) {
        const rr = ((e.t - 0.6) / 0.55) * 5;
        if (Math.abs(d - rr) < 0.45) e.hitDone = game.hurtPlayer(bearDmg(e), e);
      }
      if (e.t >= 1.35) { e.cool = 1.6 * (e.cdMul || 1); setState(e, "rec"); }
    } else if (e.state === "rec") {
      if (e.t > 0.7 * (e.cdMul || 1)) setState(e, "prowl");
    }
  },

  // the axe chief: walks in, then either an overhead chop straight ahead or a whirling spin that follows the hero
  axe(game, e, dt) {
    const { d, dir } = toPlayer(game, e);
    e.moving = false;
    if (e.state === "idle") { if (d < AGGRO) setState(e, "chase"); else return; }
    if (e.state === "chase") {
      e.face = dir;
      if (d > 1.2) { tryMove(game.room, e, dir.x * e.speed * dt, dir.y * e.speed * dt); e.moving = true; }
      if (e.cool <= 0) {
        if (d < 1.7 && e.last !== "chop") { e.last = "chop"; setState(e, "chop"); sfx("swing", 0.35, 0.6); }
        else if (d < 3.6) { e.last = "spin"; e.hitDone = false; setState(e, "spinwind"); cry(e, "roar", 0.45, 1.4); }
      }
    } else if (e.state === "chop") {
      if (e.t < 0.45) e.face = dir;
      if (e.t >= 0.65) {
        // the axe bites the ground in front: a short line of impact
        const hx = e.x + e.face.x * 1.1, hy = e.y + e.face.y * 1.1;
        if (Math.hypot(game.player.x - hx, game.player.y - hy) < 1.05) game.hurtPlayer(e.dmg + 1, e);
        game.shake(3, 0.25); sfx("clang", 0.6, 0.6);
        game.fx.push({ kind: "ring", x: hx, y: hy, t: 0, dur: 0.35, rmax: 1.2 });
        e.cool = 1.0; setState(e, "rec");
      }
    } else if (e.state === "spinwind") {
      e.face = dir;
      if (e.t >= 0.7) { setState(e, "spin"); e.hitDone = false; }
    } else if (e.state === "spin") {
      // whirls toward the hero for a second; touching the blades hurts once
      tryMove(game.room, e, dir.x * 2.6 * dt, dir.y * 2.6 * dt);
      e.moving = true;
      e.face = { x: Math.cos(e.t * 18), y: Math.sin(e.t * 18) };
      if (Math.floor(e.t * 7) !== Math.floor((e.t - dt) * 7)) sfx("swing", 0.3, 0.8 + Math.random() * 0.3);
      if (!e.hitDone && d < 1.45) e.hitDone = game.hurtPlayer(e.dmg, e);
      if (e.t >= 1.1) { e.cool = 1.3; e.stun = 0.35; setState(e, "rec"); }
    } else if (e.state === "rec") {
      if (e.t > 0.6) setState(e, "chase");
    }
  },

  // spearmen keep the hero at the spear's length and thrust forward
  spear(game, e, dt) {
    const { d, dir } = toPlayer(game, e);
    e.moving = false;
    if (e.state === "idle") { if (d < AGGRO) setState(e, "chase"); else return; }
    if (e.state === "chase") {
      e.face = dir;
      if (d > 1.7) { tryMove(game.room, e, dir.x * e.speed * dt, dir.y * e.speed * dt); e.moving = true; }
      else if (d < 1.2) { tryMove(game.room, e, -dir.x * e.speed * 0.7 * dt, -dir.y * e.speed * 0.7 * dt); e.moving = true; }
      else { tryMove(game.room, e, -dir.y * e.strafe * 1.1 * dt, dir.x * e.strafe * 1.1 * dt); e.moving = true; }
      if (d < 2.0 && e.cool <= 0 && attackers(game) < 2) setState(e, "wind");
    } else if (e.state === "wind") {
      if (e.t < e.wind - 0.15) e.face = dir;
      if (e.t >= e.wind) { setState(e, "thrust"); e.hitDone = false; sfx("swing", 0.4, 1.3); }
    } else if (e.state === "thrust") {
      tryMove(game.room, e, e.face.x * 5 * dt, e.face.y * 5 * dt);
      const p = game.player, along = (p.x - e.x) * e.face.x + (p.y - e.y) * e.face.y, side = Math.abs((p.x - e.x) * e.face.y - (p.y - e.y) * e.face.x);
      if (!e.hitDone && along > 0 && along < e.reach && side < 0.45) e.hitDone = game.hurtPlayer(e.dmg, e);
      if (e.t > 0.18) { setState(e, "rec"); e.cool = e.cd; }
    } else if (e.state === "rec") {
      if (e.t > 0.45) setState(e, "chase");
    }
  },

  // the crypt witch: keeps her distance and curses from afar, splits into illusions, raises the dead.
  // Below half health she shrieks once and everything comes faster and in greater number.
  witch(game, e, dt) {
    const { d, dir, a } = toPlayer(game, e);
    const p2 = !e.clone && e.hp <= e.maxHp / 2;
    e.face = dir;
    e.moving = false;
    if (e.clone) { e.life = (e.life ?? 11) - dt; if (e.life <= 0) { popClone(game, e); return; } }
    if (e.state === "idle") setState(e, "float");
    if (p2 && !e.phase2 && e.state === "float") {
      e.phase2 = true; e.invuln = 1.3;
      popClones(game);
      setState(e, "shriek");
      cry(e, "roar", 0.6, 1.7); sfx("bolt", 0.5, 0.3);
      game.shake(4, 0.6);
      game.fx.push({ kind: "hexring", x: e.x, y: e.y, t: 0, dur: 0.6, rmax: 3.2 });
    }
    const rn = roomSize(game.room), cl = (v) => Math.max(2, Math.min(rn - 2, v));
    switch (e.state) {
      case "float": {
        const want = d < 3.2 ? -1 : d > 6 ? 1 : 0, sp = e.speed;
        const mx = dir.x * want * sp - dir.y * 0.8 * e.strafe, my = dir.y * want * sp + dir.x * 0.8 * e.strafe;
        if (!tryMove(game.room, e, mx * dt, my * dt) || Math.random() < dt * 0.3) e.strafe *= -1;
        e.moving = true;
        if (e.cool <= 0) witchNext(game, e, d, p2);
        break;
      }
      case "shriek":
        if (e.t >= 1.3) { e.forceNext = "clones"; e.cool = 0; setState(e, "float"); }
        break;
      case "volley": {
        // a violet glow gathers in the staff, then waves of cursed bolts, each wave aimed anew
        const waves = e.clone ? 1 : p2 ? 4 : 3, n = e.clone ? 3 : p2 ? 7 : 5;
        const k = Math.floor((e.t - 0.8) / 0.35);
        if (e.t >= 0.8 && k < waves && k >= (e.waves || 0)) {
          e.waves = k + 1;
          for (let i = 0; i < n; i++) {
            const aa = a + (i - (n - 1) / 2) * 0.22;
            game.shots.push({ kind: "curse", x: e.x + dir.x * 0.3, y: e.y + dir.y * 0.3, vx: Math.cos(aa) * 4.2, vy: Math.sin(aa) * 4.2, dmg: 1, life: 5 });
          }
          sfx("curse_bolt", e.clone ? 0.3 : 0.55); // AU-1: the witch's curse
        }
        if (e.t >= 0.8 + waves * 0.35 + 0.2) { e.cool = e.clone ? 2.4 + Math.random() * 1.2 : p2 ? 1.0 : 1.4; setState(e, "float"); }
        break;
      }
      case "circle": {
        // hex circles open under the hero (three of them later); they erupt after a breath
        const p = game.player;
        if (!e.spots) {
          e.spots = [{ x: p.x, y: p.y }];
          for (let k = 1; k < (p2 ? 3 : 1); k++) {
            const aa = Math.random() * TAU, r = 2.4 + Math.random() * 1.4;
            e.spots.push({ x: cl(p.x + Math.cos(aa) * r), y: cl(p.y + Math.sin(aa) * r) });
          }
          for (const s of e.spots) game.fx.push({ kind: "hexmark", x: s.x, y: s.y, r: HEX_R, t: 0, dur: 1.15 });
          sfx("bolt", 0.3, 0.4);
        }
        if (e.t >= 1.15 && !e.fired) {
          e.fired = true;
          for (const s of e.spots) {
            game.fx.push({ kind: "hexburst", x: s.x, y: s.y, r: HEX_R, t: 0, dur: 0.5 });
            if (Math.hypot(p.x - s.x, p.y - s.y) < HEX_R) game.hurtPlayer(2, s);
          }
          sfx("bolt", 0.7, 0.45); sfx("clang", 0.3, 0.5);
          game.shake(3, 0.25);
        }
        if (e.t >= 1.5) { e.cool = p2 ? 0.9 : 1.3; setState(e, "float"); }
        break;
      }
      case "clones": {
        // fades into smoke, then she and her copies step out of the smoke all around the hero
        e.alpha = Math.max(0, 1 - e.t / 0.45);
        e.intangible = e.t > 0.2;
        if (e.t >= 0.45) {
          const p = game.player, n = p2 ? 3 : 2, a0 = Math.random() * TAU, slots = [];
          for (let k = 0; k <= n; k++) {
            const aa = a0 + (k * TAU) / (n + 1);
            let s = null;
            for (let r = 4.4; r > 2 && !s; r -= 0.4) {
              const x = cl(p.x + Math.cos(aa) * r), y = cl(p.y + Math.sin(aa) * r);
              if (canStand(game.room, x, y, e.r) && Math.hypot(x - p.x, y - p.y) > 1.8) s = { x, y };
            }
            slots.push(s || { x: cl(p.x + Math.cos(aa) * 3), y: cl(p.y + Math.sin(aa) * 3) });
          }
          const real = Math.floor(Math.random() * slots.length);
          slots.forEach((s, k) => {
            game.fx.push({ kind: "smoke", x: s.x, y: s.y, t: 0, dur: 0.7 });
            if (k === real) { e.x = s.x; e.y = s.y; return; }
            game.enemies.push(makeEnemy("witch", s.x, s.y, {
              clone: true, boss: false, hp: 1, alpha: 0, intangible: true, noShadow: true, exp: 0, state: "appear",
              life: p2 ? 13 : 11, strafe: k % 2 ? 1 : -1, cool: 1.3 + Math.random() * 1.4,
            }));
          });
          sfx("bolt", 0.5, 0.35);
          e.cool = 1.6;
          setState(e, "appear");
        }
        break;
      }
      case "appear":
        e.alpha = Math.min(1, e.t / 0.4);
        e.intangible = e.alpha < 0.5;
        if (e.t >= 0.4) { e.alpha = 1; e.intangible = false; setState(e, "float"); }
        break;
      case "summon": {
        // bone-white cracks spread on the floor; skeleton warriors claw their way up out of them
        if (!e.spots) {
          const p = game.player, n = p2 ? 3 : 2;
          e.spots = [];
          for (let k = 0; k < 40 && e.spots.length < n; k++) {
            const aa = Math.random() * TAU, r = 2 + Math.random() * 2.4;
            const x = cl(p.x + Math.cos(aa) * r), y = cl(p.y + Math.sin(aa) * r);
            if (canStand(game.room, x, y, 0.3) && e.spots.every((s) => Math.hypot(s.x - x, s.y - y) > 1.3)) e.spots.push({ x, y });
          }
          for (const s of e.spots) game.fx.push({ kind: "gravemark", x: s.x, y: s.y, t: 0, dur: 1.0 });
          sfx("door", 0.5, 0.5);
        }
        if (e.t >= 1.0 && !e.fired) {
          e.fired = true;
          for (const s of e.spots) game.enemies.push(makeEnemy("skeleton", s.x, s.y, { state: "rise", intangible: true, cool: 0.7 }));
          game.shake(2, 0.3);
          sfx("clang", 0.4, 0.5); sfx("die", 0.3, 0.6);
        }
        if (e.t >= 1.3) { e.cool = 1.2; setState(e, "float"); }
        break;
      }
      case "burst":
        // too close: a ring of curse bursts out around her, then she blinks away
        if (e.t >= 0.5 && !e.fired) {
          e.fired = true;
          game.fx.push({ kind: "hexring", x: e.x, y: e.y, t: 0, dur: 0.4, rmax: 2.3 });
          if (d < 2.3) game.hurtPlayer(1, e);
          sfx("bolt", 0.6, 0.7);
          game.shake(2, 0.2);
        }
        if (e.t >= 0.75) setState(e, "blink");
        break;
      case "blink":
        e.alpha = Math.max(0, 1 - e.t / 0.35);
        e.intangible = e.t > 0.15;
        if (e.t >= 0.35) {
          const p = game.player;
          for (let k = 0; k < 30; k++) {
            const aa = Math.random() * TAU, r = 4 + Math.random() * 2.5, x = cl(p.x + Math.cos(aa) * r), y = cl(p.y + Math.sin(aa) * r);
            if (canStand(game.room, x, y, e.r) && Math.hypot(x - p.x, y - p.y) > 3) { e.x = x; e.y = y; break; }
          }
          game.fx.push({ kind: "smoke", x: e.x, y: e.y, t: 0, dur: 0.6 });
          e.cool = 0.8;
          setState(e, "appear");
        }
        break;
    }
  },

  // skeletons claw up out of the floor first (untouchable while rising), then fight like any swordsman
  skel(game, e, dt) {
    if (e.state === "rise") {
      e.intangible = true;
      if (e.t >= 0.9) { e.intangible = false; setState(e, "chase"); }
      return;
    }
    AI.melee(game, e, dt);
  },

  leader(game, e, dt) {
    const { d, dir, a } = toPlayer(game, e);
    e.face = dir;
    e.moving = false;
    if (e.state === "idle") { e.casts = 0; setState(e, "float"); }
    if (e.state === "float") {
      const want = d < 2.6 ? -1 : d > 4 ? 1 : 0;
      const mx = dir.x * want * 1.4 - dir.y * 0.6 * e.strafe, my = dir.y * want * 1.4 + dir.x * 0.6 * e.strafe;
      if (!tryMove(game.room, e, mx * dt, my * dt)) e.strafe *= -1;
      e.moving = true;
      if (e.cool <= 0) {
        // orbs, lightning, orbs, blinding light: all four patterns show up in every fight
        const CYCLE = ["cast", "zap", "cast", "beam"];
        const next = d < 1.3 ? "staff" : CYCLE[(e.pat = (e.pat || 0) + 1) % CYCLE.length];
        e.spots = null; e.fired = false; e.hitDone = false;
        setState(e, next);
      }
    } else if (e.state === "cast") {
      if (e.t >= 0.7) {
        const n = e.hp < e.maxHp / 2 ? 7 : 5;
        for (let k = 0; k < n; k++) {
          const aa = a + (k - (n - 1) / 2) * 0.3;
          game.shots.push({ kind: "orb", x: e.x, y: e.y, vx: Math.cos(aa) * 2.8, vy: Math.sin(aa) * 2.8, dmg: 1, life: 4 });
        }
        sfx("bolt", 0.5, 0.55);
        e.casts++;
        e.cool = 1.3;
        setState(e, e.casts % 2 === 0 ? "vanish" : "float");
      }
    } else if (e.state === "zap") {
      // lightning: marks spots around the player, then bolts strike every mark at once
      if (!e.spots) {
        const p = game.player, n = e.hp < e.maxHp / 2 ? 5 : 3;
        e.spots = [{ x: p.x, y: p.y }];
        for (let k = 1; k < n; k++) {
          const aa = Math.random() * Math.PI * 2, r = 1.1 + Math.random() * 1.3;
          const rn = roomSize(game.room);
          e.spots.push({ x: Math.min(rn - 0.8, Math.max(0.8, p.x + Math.cos(aa) * r)), y: Math.min(rn - 0.8, Math.max(0.8, p.y + Math.sin(aa) * r)) });
        }
        for (const s of e.spots) game.fx.push({ kind: "mark", x: s.x, y: s.y, t: 0, dur: 0.8 });
        sfx("bolt", 0.3, 2.0);
      }
      if (e.t >= 0.8 && !e.fired) {
        e.fired = true;
        const p = game.player;
        for (const s of e.spots) {
          game.fx.push({ kind: "bolt", x: s.x, y: s.y, t: 0, dur: 0.35, seed: Math.random() * 100 });
          if (Math.hypot(p.x - s.x, p.y - s.y) < 1.0) game.hurtPlayer(1, s);
        }
        sfx("bolt", 0.8, 1.6); sfx("clang", 0.4, 1.8);
        game.shake(2, 0.18);
        game.whiteFlash(0.12, 0.35);
      }
      if (e.t >= 1.15) { e.cool = 1.2; setState(e, "float"); }
    } else if (e.state === "beam") {
      // blinding light: gathers light, locks its aim 0.3 s before firing, then a wide beam
      if (e.t < 0.7) e.beamA = Math.atan2(dir.y, dir.x);
      if (e.t >= 1.0 && !e.fired) {
        e.fired = true;
        game.fx.push({ kind: "beam", x: e.x, y: e.y, a: e.beamA, t: 0, dur: 0.5 });
        sfx("levelup", 0.6, 1.7); sfx("bolt", 0.5, 0.7);
        game.shake(3, 0.3);
        game.whiteFlash(0.45, 0.7);
      }
      if (e.fired && !e.hitDone && e.t < 1.5) {
        const p = game.player, ux = Math.cos(e.beamA), uy = Math.sin(e.beamA);
        const rx = p.x - e.x, ry = p.y - e.y, along = rx * ux + ry * uy, perp = Math.abs(rx * uy - ry * ux);
        if (along > 0 && along < 11 && perp < 0.75) e.hitDone = game.hurtPlayer(2, e);
      }
      if (e.t >= 1.7) { e.cool = 1.4; setState(e, "float"); }
    } else if (e.state === "staff") {
      if (e.t >= 0.5) {
        if (d < 1.45) game.hurtPlayer(1, e);
        e.cool = 1.0;
        setState(e, "float");
      }
    } else if (e.state === "vanish") {
      e.alpha = Math.max(0, 1 - e.t / 0.4);
      e.intangible = e.t > 0.2;
      if (e.t >= 0.4) {
        const p = game.player;
        for (let k = 0; k < 30; k++) {
          // reappear a few steps away from the hero, inside the arena (the old 1.5..8.5 scaled to the room)
          const rn = roomSize(game.room), a = Math.random() * Math.PI * 2, r = 3.5 + Math.random() * 4;
          const x = Math.min(rn - 4.5, Math.max(4.5, k < 20 ? p.x + Math.cos(a) * r : 4.5 + Math.random() * (rn - 9)));
          const y = Math.min(rn - 4.5, Math.max(4.5, k < 20 ? p.y + Math.sin(a) * r : 4.5 + Math.random() * (rn - 9)));
          if (canStand(game.room, x, y, e.r) && Math.hypot(x - p.x, y - p.y) > 3) { e.x = x; e.y = y; break; }
        }
        setState(e, "appear");
      }
    } else if (e.state === "appear") {
      e.alpha = Math.min(1, e.t / 0.4);
      if (e.t >= 0.4) { e.alpha = 1; e.intangible = false; setState(e, "float"); }
    }
  },
};

// ---------- the witch's helpers ----------
const HEX_R = 1.7;
function witchNext(game, e, d, p2) {
  e.waves = 0; e.spots = null; e.fired = false; e.hitDone = false;
  if (e.clone) { setState(e, "volley"); return; }
  if (d < 1.7) { setState(e, "burst"); return; }
  const clones = game.enemies.some((o) => o.clone && !o.dead);
  const skels = game.enemies.filter((o) => o.type === "skeleton" && !o.dead && o.state !== "dying").length;
  const CYCLE = p2 ? ["volley", "clones", "circle", "summon", "volley", "circle"] : ["volley", "circle", "clones", "volley", "summon", "circle"];
  let next = e.forceNext;
  e.forceNext = null;
  for (let k = 0; !next && k < CYCLE.length; k++) {
    const c = CYCLE[(e.pat = (e.pat || 0) + 1) % CYCLE.length];
    if (c === "clones" && clones) continue;
    if (c === "summon" && skels >= (p2 ? 4 : 2)) continue;
    next = c;
  }
  setState(e, next || "volley");
}
function popClone(game, e) {
  if (e.dead) return;
  e.dead = true;
  game.fx.push({ kind: "smoke", x: e.x, y: e.y, t: 0, dur: 0.6 });
  sfx("bolt", 0.4, 1.7);
}
export function popClones(game) { for (const o of game.enemies) if (o.clone) popClone(game, o); }

export function drawEnemy(g, e, game) {
  const p = game.player;
  const base = e.sprite;
  if (!IMG.spr[base]) return;
  tickAnim(game);
  const es = toScreen(e.x, e.y), ps = toScreen(p.x, p.y);
  let flip, vx = ps.x - es.x, vy = ps.y - es.y;
  if (e.side) {
    const mv = e.moveDir ? worldVecToScreen(e.moveDir.x, e.moveDir.y) : null;
    if (mv) { vx = mv.x; vy = mv.y; }
    flip = vx > 0;
  } else flip = ps.x > es.x;
  if (game.flinchT > 0) { flip = ps.x > es.x; vx = ps.x - es.x; vy = ps.y - es.y; }
  const view = pickView(e, vx, vy);
  if (e.state === "rise") {
    // WP-05 H7 (4): rise art = three frames on the ground (no push up); otherwise today's push up through the floor
    if (IMG.spr[`${base}_f_rise0`]) { drawRise(g, IMG.spr[`${base}_f_rise${Math.min(2, Math.floor((e.t / 0.9) * 3))}`], e, artFlip(base, flip), true); return; }
    drawRise(g, IMG.spr[frameName(base, view, "rise")], e, artFlip(base, flip)); return;
  }
  // WP-05 H7 (1)(5): the crossbowman's shot = the frame after "aim" ends
  if (e.state === "aim") e._aimed = true; else if (e._aimed) { e._aimed = false; e._shotAt = ANIM.clock; }
  let dx = 0, dy = 0, alpha = e.alpha ?? 1;
  const tele = isWindup(e);
  if (tele) dx = Math.floor(e.t * 30) % 2;
  if (e.cowering) dx = Math.floor(ANIM.clock * 16 + e.x * 3) % 2;
  let sway = 0;
  // pick the frame: dying > hurt > per-state art (wind, slam, rec...) > walk > hooks (look, cower, talk, blink) > idle
  if (e.flash > (e._pflash || 0)) e._hurtAt = ANIM.clock;
  e._pflash = e.flash;
  const gt = trackGait(e, !!e.moving && !tele);
  // per-state art; hook names are reserved, clashing states go through FRAMES.stateAlias
  const al = FRAMES.stateAlias[e.ai] || {}, stateAct = al[e.state] || (FRAMES.reserved.has(e.state) ? null : e.state);
  const hurt = ANIM.clock - (e._hurtAt ?? -9) < FRAMES.actor.hurt.dur && !["dying", "kneel", "down"].includes(e.state);
  let action = "idle", fi, breath = 0, sqx = 1, sqy = 1, fv = view;
  const shot = e._shotAt != null && ANIM.clock - e._shotAt < FRAMES.hitShow;
  if (e.state === "dying") {
    action = "die";
    if (hasArt(base, "f", "die")) { fv = "f"; fi = e.t < 0.225 ? 0 : 1; } // WP-05 H7 (2)(3): die0 -> die1, no back-view death art
  }
  else if (hurt && hasArt(base, view, "hurt")) action = "hurt";
  else if (e.state === "rec" && e.t < FRAMES.hitShow && hasArt(base, view, "strike")) action = "strike"; // H7 (1)(5)
  else if (shot && hasArt(base, view, view === "b" ? "aim" : "shoot")) action = view === "b" ? "aim" : "shoot";
  else if (stateAct && hasArt(base, view, stateAct)) action = stateAct;
  else if (gt.moving) {
    const wf = walkFrame(e, base, view, e.state === "lunge" || e.state === "charge");
    if (wf) {
      action = wf.action; fi = wf.i;
      if (wf.view) { fv = wf.view; if (!e.side && Math.hypot(gt.ddx, gt.ddy) > 1e-5) { const s = worldVecToScreen(gt.ddx, gt.ddy); if (Math.abs(s.x) > 1e-4) flip = s.x > 0; } }
    }
    else dy = actorBob(e, e.speed || 2, e.ai === "dog" || e.ai === "bear" ? 13 : 10);
  } else if (!tele) {
    action = actorHook(e, base, view, game, { cower: e.cowering }) || "idle";
    breath = breathLift(e, base);
    if (!e.cowering) ({ sqx, sqy } = settleSquash(e));
  }
  // WP-06 A (D-204 H4): side beasts with e art - moving, attacking, hurt and falling use the side view; standing keeps f/b idle
  if (IMG.spr[`${base}_e_idle`]) { const B = beastPose(e, base, gt, hurt, game); if (B) { action = B.action; fi = B.i; fv = "e"; } }
  const name = frameName(base, fv, action, fi), im = IMG.spr[name];
  e._frame = name;
  flip = artFlip(base, flip); // from here on flip = the mirror actually drawn
  const spear = e.ai === "spear" && (e.state === "wind" || e.state === "thrust");
  if (spear && fv === "b") drawSpear(g, e, fv, flip); // WP-05 H7 (6): seen from behind, the spear is behind the body
  if (game.flinchT > 0) dy -= 1;
  if (e.state === "dying") alpha *= 1 - e.t / 0.45;
  // the bear rears onto its hind legs before the slam
  if (e.state === "rear" && e.t < 0.6 && !IMG.spr[`${base}_e_rear0`]) dy -= Math.round((e.t / 0.6) * 7); // WP-06 A (5): the rear art stands up by itself
  // the leader gathers light before the beam: a growing glow behind it
  if (e.state === "beam" && e.t < 1.0) drawGather(g, e, e.t / 1.0);
  // the witch gathers a violet glow in her staff before a volley or a summoning
  if (e.ai === "witch" && ((e.state === "volley" && e.t < 0.8) || (e.state === "summon" && e.t < 1.0) || e.state === "shriek")) drawHexGlow(g, e, Math.min(1, e.t / (e.state === "volley" ? 0.8 : 1.0)), alpha);
  if (e.type === "gateknight" && e.shieldHp > 0 && e.state !== "dying" && e.state !== "kneel" && e.state !== "rec") drawShieldArc(g, e);
  // WP-09 lane 2 (MS-10): e.introScale (set by content.js at the boss intro) scales the drawn body only; hitboxes unchanged (D-06)
  drawSprite(g, im, e.x, e.y, { flip, dx, dy, alpha, sway, breath, sqx, sqy, scale: e.introScale });
  if (e.flash > 0 || e.state === "dying") drawSprite(g, FLASH[name], e.x, e.y, { flip, dx, dy, alpha: e.state === "dying" ? alpha * 0.7 : 0.85, sway, breath, sqx, sqy, scale: e.introScale });
  // blinking while it winds up, then a hard white flash in the last instant: dodge now
  else if (tele) drawSprite(g, FLASH[name], e.x, e.y, { flip, dx, dy, alpha: windLeft(e) < 0.12 ? 0.95 : 0.22 + 0.18 * Math.sin(e.t * 40), scale: e.introScale });
  if (e.ai === "xbow" && e.state === "aim") drawAimLine(g, e, p);
  if (spear && fv !== "b") drawSpear(g, e, fv, flip);
  if (e.ai === "axe" && e.state === "spin") drawWhirl(g, e, ANIM.clock);
  if (e.type === "witch" && !e.clone && e.state !== "kneel" && e.state !== "dying") drawWitchTell(g, e, ANIM.clock, alpha);
}

// WP-06 A (D-204 H4 1-11): the beasts' side-view frame from the AI state and time; null = standing (f/b idle and hooks)
function beastPose(e, base, gt, hurt, game) {
  const st = e.state, t = e.t, has = (a) => !!IMG.spr[`${base}_e_${a}`];
  if (e._bSt !== st) { e._bPrev = e._bSt; e._bSt = st; }
  if (base === "bear_down") return { action: Math.floor(ANIM.clock / 2) % 2 ? "breath" : "idle" }; // (9) 2.0 s breathing
  if (st === "dying") return has("die0") ? { action: "die", i: t < 0.2 ? 0 : 1 } : { action: has("hurt") ? "hurt" : "idle" }; // (10)
  if (hurt && has("hurt")) return { action: "hurt" };
  if (e.introPose && game.time < (e.introPoseUntil ?? 1e9) && has(e.introPose)) return { action: e.introPose }; // (6) intro show
  const d = game.dialog;
  if (d && d.cur && d.cur.name === FRAMES.speaker[base] && has("howl")) return { action: "howl" }; // (7) the wolf "talks" by howling
  if (e.frozen && has("rest")) return { action: "rest" }; // (6) the wolf rests until the intro
  if (st === "rear") return { action: t < 0.3 ? "rear0" : t < 0.6 ? "rear1" : t < 0.9 ? "slam" : "rec" }; // (2)
  if (st === "charge") {
    if (t < 0.7 || !has("run0")) return { action: "charge" };
    const cyc = (FRAMES.cycle[base] || FRAMES.actor.walk.cycle) * (FRAMES.actor.run.cycle / FRAMES.actor.walk.cycle);
    return { action: "run", i: Math.floor(((e._wdist || 0) / cyc) * 4) % 4 };
  }
  if (has(st) && ["swipe", "lunge", "wind"].includes(st)) return { action: st };
  if (st === "rec") return { action: t < FRAMES.hitShow && e._bPrev === "swipe" && has("strike") ? "strike" : has("rec") ? "rec" : "idle" }; // (1)
  if (e.cowering && has("cower")) return { action: "cower" }; // (11)
  if (gt.moving && IMG.spr[`${base}_e_walk0`]) { const wf = walkFrame(e, base, "e", false); return wf ? { action: "walk", i: wf.i } : null; }
  return null;
}
// the spear levelled at the hero: drawn back during the wind-up, then shot forward
function drawSpear(g, e, view = "f", flip = false) {
  // WP-05 H5/H6: with spear-hand art the shaft starts in the drawn hand (tail k 0) and the tip stays where it was (2.6 ahead)
  const hp = IMG.spr[`${e.sprite}_f_thrust`] && FRAMES.spearHand[`${view === "b" ? "b" : "f"}_${e.state === "thrust" ? "thrust" : "wind"}`];
  let a, b;
  if (hp) {
    const q = toScreen(e.x, e.y), s = flip ? -1 : 1;
    a = { x: q.x + s * hp[0], y: q.y + hp[1] + 14 };
    b = toScreen(e.x + e.face.x * 2.6, e.y + e.face.y * 2.6);
  } else {
    const k = e.state === "wind" ? -0.35 * Math.min(1, e.t / e.wind) : 0.5, L = 2.1;
    a = toScreen(e.x + e.face.x * k, e.y + e.face.y * k); b = toScreen(e.x + e.face.x * (k + L), e.y + e.face.y * (k + L));
  }
  g.save(); g.lineCap = "round";
  g.strokeStyle = "#3a2a1e"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(a.x, a.y - 14); g.lineTo(b.x, b.y - 14); g.stroke();
  g.fillStyle = "#b8bcc8"; g.beginPath(); g.arc(b.x, b.y - 14, 1.8, 0, Math.PI * 2); g.fill();
  g.restore();
}
// the whirling axe: pale arcs around the chief
function drawWhirl(g, e, t) {
  const c = toScreen(e.x, e.y);
  g.save(); g.strokeStyle = "rgba(230,226,214,0.7)"; g.lineWidth = 2;
  for (let i = 0; i < 2; i++) { const a0 = t * 18 + i * Math.PI; g.beginPath(); g.ellipse(c.x, c.y - 12, 26, 13, 0, a0, a0 + 1.6); g.stroke(); }
  g.restore();
}
function drawAimLine(g, e, p) {
  g.fillStyle = "rgba(200,60,40,0.7)";
  const n = 14;
  for (let i = 1; i < n; i += 2) {
    const q = toScreen(e.x + (p.x - e.x) * i / n, e.y + (p.y - e.y) * i / n);
    g.fillRect(Math.round(q.x), Math.round(q.y - 8), 1, 1);
  }
}
function drawShieldArc(g, e) {
  g.fillStyle = "rgba(150,156,168,0.55)";
  for (let k = -6; k <= 6; k++) {
    const a = e.shieldAng + k * 0.11;
    const q = toScreen(e.x + Math.cos(a) * 0.62, e.y + Math.sin(a) * 0.62);
    g.fillRect(Math.round(q.x), Math.round(q.y), 1, 1);
  }
}

// ---------- projectiles ----------
export function updateShots(game, dt) {
  const p = game.player;
  for (const s of game.shots) {
    s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
    s.t = (s.t || 0) + dt;
    const rn = roomSize(game.room);
    if (s.x < 0 || s.y < 0 || s.x > rn || s.y > rn || s.life <= 0) { s.dead = true; continue; }
    if (s.kind !== "orb" && !s.fly && isBlocked(game.room, s.x, s.y)) { s.dead = true; continue; }
    if (Math.hypot(s.x - p.x, s.y - p.y) < 0.34) {
      if (p.carrying && s.kind === "arrow") {
        s.dead = true;
        sfx("clang", 0.35, 1.6);
        game.spark(s.x, s.y, 4);
      } else if (game.hurtPlayer(s.dmg, s)) s.dead = true;
    }
  }
  game.shots = game.shots.filter((s) => !s.dead);
}

export function drawShot(g, s) {
  const p = toScreen(s.x, s.y);
  const x = Math.round(p.x), y = Math.round(p.y) - 10;
  if (s.kind === "curse") {
    // a cursed bolt: dark core in a violet haze, a short smoky tail
    const v = worldVecToScreen(s.vx, s.vy), l = Math.hypot(v.x, v.y) || 1;
    for (let k = 3; k >= 1; k--) { g.fillStyle = `rgba(120,50,170,${0.22 / k})`; g.beginPath(); g.arc(x - (v.x / l) * k * 3, y - (v.y / l) * k * 3, 3 - k * 0.5, 0, TAU); g.fill(); }
    g.fillStyle = "rgba(190,110,255,0.35)"; g.beginPath(); g.arc(x, y, 4, 0, TAU); g.fill();
    g.fillStyle = "#b070f0"; g.beginPath(); g.arc(x, y, 2.2, 0, TAU); g.fill();
    g.fillStyle = "#2a0838"; g.beginPath(); g.arc(x, y, 1.1, 0, TAU); g.fill();
    return;
  }
  if (s.kind === "orb") {
    g.fillStyle = "rgba(240,220,150,0.25)";
    g.fillRect(x - 3, y - 3, 7, 7);
    g.fillStyle = "#f2e2a8";
    g.fillRect(x - 1, y - 1, 3, 3);
    g.fillStyle = "#fffbe8";
    g.fillRect(x, y, 1, 1);
    return;
  }
  const v = worldVecToScreen(s.vx, s.vy);
  const l = Math.hypot(v.x, v.y) || 1;
  const ux = v.x / l, uy = v.y / l;
  for (let k = 0; k < 6; k++) {
    g.fillStyle = k === 0 ? "#d8d0c0" : k < 4 ? "#5a3e28" : "#a89878";
    g.fillRect(Math.round(x - ux * k), Math.round(y - uy * k), 1, 1);
  }
}

// ---------- effects ----------
const ARROW = ["..1..", "1.1.1", ".111.", "..1.."];
function drawArrow(g, x, y, a) {
  x = Math.round(x); y = Math.round(y);
  g.globalAlpha = a * 0.22;
  g.fillStyle = "#783020";
  g.fillRect(x - 3, y - 3, 7, 6);
  g.globalAlpha = a;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) {
    if (ARROW[r][c] !== "1") continue;
    g.fillStyle = r === 0 ? "#c4543c" : r === 3 ? "#782820" : "#b03e2c";
    g.fillRect(x - 2 + c, y - 2 + r, 1, 1);
  }
  g.globalAlpha = 1;
}

export function killArrows(game, x, y, n = 4) {
  const s = toScreen(x, y);
  for (let i = 0; i < n; i++) {
    game.fx.push({ kind: "arrow", sx: s.x + (Math.random() * 2 - 1) * 8, sy: s.y - 8 - Math.random() * 12, t: -i * 0.08, dur: 0.6 + Math.random() * 0.2 });
  }
}
export function healArrows(game, n = 5) {
  const p = toScreen(game.player.x, game.player.y);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, r = 24 + Math.random() * 18;
    game.fx.push({ kind: "arrow", sx: p.x + Math.cos(a) * r, sy: p.y - 14 + Math.sin(a) * r * 0.5, t: -i * 0.12, dur: 0.75 + Math.random() * 0.25 });
  }
}

export function updateFx(game, dt) {
  for (const f of game.fx) f.t += dt;
  game.fx = game.fx.filter((f) => f.t < f.dur);
  if (game.feathers) {
    game.feathers.t += dt;
    if (Math.random() < dt * 6) {
      const c = toScreen(game.feathers.x, game.feathers.y);
      game.fx.push({ kind: "feather", x: c.x + (Math.random() * 2 - 1) * 14, y: c.y - Math.random() * 20, t: 0, dur: 2.5 });
    }
  }
}

export function drawFx(g, game) {
  const p = toScreen(game.player.x, game.player.y);
  drawSwingTrail(g, game);
  const u = HERO_DRAW.scale;
  for (const f of game.fx) {
    if (f.t < 0) continue;
    const k = f.t / f.dur;
    if (BOSS_FX[f.kind]) { BOSS_FX[f.kind](g, f, k); continue; }
    if (f.kind === "dashdust") {
      // a small puff that swells, drifts up and thins out
      const q = toScreen(f.x, f.y);
      const r = (2 + k * 4.5) * u;
      g.fillStyle = `rgba(176,158,134,${0.42 * (1 - k)})`;
      g.beginPath(); g.ellipse(q.x + (f.s - 0.5) * 4 * u, q.y - k * 4 * u, r, r * 0.6, 0, 0, TAU); g.fill();
      g.fillStyle = `rgba(150,132,110,${0.3 * (1 - k)})`;
      g.beginPath(); g.ellipse(q.x - (f.s - 0.5) * 5 * u + 2 * u, q.y + 1 * u - k * 2 * u, r * 0.65, r * 0.4, 0, 0, TAU); g.fill();
    } else if (f.kind === "impact") {
      // the finisher strikes the floor: a white flash, a flat shock ring and a few cracks
      const q = toScreen(f.x, f.y);
      const fade = 1 - k;
      const r = (5 + k * (f.heavy ? 20 : 16)) * u;
      g.save();
      const gr = g.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
      gr.addColorStop(0, `rgba(255,255,255,${0.85 * fade})`);
      gr.addColorStop(0.4, `rgba(200,225,255,${0.45 * fade})`);
      gr.addColorStop(1, "rgba(200,225,255,0)");
      g.fillStyle = gr;
      g.beginPath(); g.ellipse(q.x, q.y, r, r * 0.5, 0, 0, TAU); g.fill();
      g.strokeStyle = `rgba(235,240,255,${0.8 * fade})`; g.lineWidth = 1.2 * u;
      g.beginPath(); g.ellipse(q.x, q.y, r * 1.1, r * 0.55, 0, 0, TAU); g.stroke();
      g.strokeStyle = `rgba(40,30,26,${0.7 * fade})`; g.lineWidth = 1 * u;
      for (let i = 0; i < 5; i++) {
        const a = f.s * 6 + i * 1.26, l = (6 + ((i * 7 + 3) % 5) * 2) * u;
        g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(q.x + Math.cos(a) * l, q.y + Math.sin(a) * l * 0.5); g.stroke();
      }
      g.restore();
    } else if (f.kind === "arrow") {
      const e = k * k;
      const x = f.sx + (p.x - f.sx) * e, y = f.sy + (p.y - 2 - f.sy) * e;
      drawArrow(g, x, y, k < 0.15 ? k / 0.15 : k > 0.85 ? (1 - k) / 0.15 : 1);
    } else if (f.kind === "spark") {
      const x = f.sx + f.vx * f.t, y = f.sy + f.vy * f.t + 40 * f.t * f.t;
      g.fillStyle = f.col;
      g.globalAlpha = 1 - k;
      g.fillRect(Math.round(x), Math.round(y), 1, 1);
      g.globalAlpha = 1;
    } else if (f.kind === "dust" || f.kind === "shard") {
      const q = toScreen(f.x, f.y);
      g.strokeStyle = f.kind === "dust" ? `rgba(160,140,120,${1 - k})` : `rgba(180,186,196,${1 - k})`;
      g.beginPath();
      g.ellipse(Math.round(q.x), Math.round(q.y), 6 + k * 18, 3 + k * 9, 0, 0, TAU);
      g.stroke();
    } else if (f.kind === "feather") {
      g.fillStyle = `rgba(250,244,220,${0.7 * (1 - k)})`;
      g.fillRect(Math.round(f.x + Math.sin(f.t * 3 + f.x) * 3), Math.round(f.y - f.t * 14), 1, 2);
    }
  }
}

// ---------- boss attack effects (ring shock, lightning marks and bolts, light beam) ----------
// all drawn through toScreen, so they lie flat on the floor in either projection
function worldRing(g, x, y, r, n, col, w = 1) {
  g.fillStyle = col;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, q = toScreen(x + Math.cos(a) * r, y + Math.sin(a) * r);
    g.fillRect(Math.round(q.x), Math.round(q.y), w, 1);
  }
}
const BOSS_FX = {
  // the witch: hex circle filling before it erupts, the eruption, a burst ring, smoke, grave cracks
  hexmark(g, f, k) {
    const on = Math.floor(f.t * (8 + k * 22)) % 2 === 0;
    worldRing(g, f.x, f.y, f.r, 72, `rgba(190,110,255,${on ? 0.9 : 0.45})`, 2);
    worldRing(g, f.x, f.y, f.r * 0.62, 48, `rgba(160,80,230,${0.5})`);
    worldRing(g, f.x, f.y, f.r * k, 60, "rgba(220,170,255,0.55)", 2);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + f.t * 0.8, b = ((i + 2) / 5) * TAU + f.t * 0.8;
      const p = toScreen(f.x + Math.cos(a) * f.r * 0.62, f.y + Math.sin(a) * f.r * 0.62), q = toScreen(f.x + Math.cos(b) * f.r * 0.62, f.y + Math.sin(b) * f.r * 0.62);
      g.strokeStyle = "rgba(190,110,255,0.5)"; g.lineWidth = 1; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke();
    }
  },
  hexburst(g, f, k) {
    const q = toScreen(f.x, f.y), fade = 1 - k;
    g.save();
    const gr = g.createRadialGradient(q.x, q.y, 0, q.x, q.y, f.r * 22);
    gr.addColorStop(0, `rgba(230,180,255,${0.8 * fade})`); gr.addColorStop(1, "rgba(120,40,200,0)");
    g.fillStyle = gr; g.beginPath(); g.ellipse(q.x, q.y, f.r * 22, f.r * 11, 0, 0, TAU); g.fill();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + f.x, rr = f.r * (0.2 + ((i * 7) % 5) / 6), p = toScreen(f.x + Math.cos(a) * rr, f.y + Math.sin(a) * rr);
      g.fillStyle = `rgba(150,70,220,${0.8 * fade})`; g.fillRect(Math.round(p.x) - 1, Math.round(p.y - 4 - k * 26), 2, 4 + k * 10);
    }
    g.restore();
  },
  hexring(g, f, k) {
    const r = f.rmax * Math.min(1, k * 1.4);
    worldRing(g, f.x, f.y, r, 90, `rgba(200,130,255,${0.9 * (1 - k)})`, 2);
    worldRing(g, f.x, f.y, Math.max(0, r - 0.3), 70, `rgba(90,30,140,${0.6 * (1 - k)})`, 2);
  },
  smoke(g, f, k) {
    const q = toScreen(f.x, f.y);
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + f.x * 3, r = (4 + k * 10) * (0.6 + (i % 3) * 0.25);
      g.fillStyle = `rgba(${70 + i * 6},${50 + i * 4},${90 + i * 8},${0.5 * (1 - k)})`;
      g.beginPath(); g.ellipse(q.x + Math.cos(a) * r, q.y - 14 - k * 10 + Math.sin(a) * r * 0.6, 6 + k * 6, 5 + k * 5, 0, 0, TAU); g.fill();
    }
  },
  gravemark(g, f, k) {
    const q = toScreen(f.x, f.y);
    g.save(); g.strokeStyle = `rgba(214,204,178,${0.4 + 0.5 * k})`; g.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + f.y, l = (4 + k * 12) * (0.7 + (i % 2) * 0.4);
      g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(q.x + Math.cos(a) * l, q.y + Math.sin(a) * l * 0.5); g.lineTo(q.x + Math.cos(a + 0.4) * l * 1.3, q.y + Math.sin(a + 0.4) * l * 0.65); g.stroke();
    }
    g.fillStyle = `rgba(30,20,16,${0.5 * k})`; g.beginPath(); g.ellipse(q.x, q.y, 3 + k * 6, 1.5 + k * 3, 0, 0, TAU); g.fill();
    g.restore();
  },
  ring(g, f, k) {
    const r = f.rmax * Math.min(1, k);
    worldRing(g, f.x, f.y, r, 90, `rgba(235,215,170,${0.9 * (1 - k)})`, 2);
    worldRing(g, f.x, f.y, Math.max(0, r - 0.25), 80, `rgba(150,110,70,${0.6 * (1 - k)})`, 2);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + f.x, q = toScreen(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r);
      g.fillStyle = `rgba(120,100,80,${0.7 * (1 - k)})`;
      g.fillRect(Math.round(q.x), Math.round(q.y) - 2 - Math.round(k * 4), 2, 2);
    }
  },
  mark(g, f, k) {
    const on = Math.floor(f.t * (10 + k * 20)) % 2 === 0;
    worldRing(g, f.x, f.y, 1.0, 48, `rgba(240,230,140,${on ? 0.85 : 0.35})`, 2);
    worldRing(g, f.x, f.y, 1.0 * k, 32, `rgba(255,250,200,${0.5})`);
  },
  bolt(g, f, k) {
    const q = toScreen(f.x, f.y), top = q.y - 90;
    g.save();
    g.globalAlpha = 1 - k;
    // zigzag from the sky to the mark, white core with a pale-yellow halo
    let x = q.x + Math.sin(f.seed) * 6, y = top;
    const pts = [[x, y]];
    for (let i = 1; i <= 7; i++) { y = top + ((q.y - top) * i) / 7; x = q.x + (i < 7 ? Math.sin(f.seed + i * 2.3) * 5 : 0); pts.push([x, y]); }
    for (const [w, col] of [[4, "rgba(250,240,150,0.55)"], [2, "#ffffff"]]) {
      g.strokeStyle = col; g.lineWidth = w; g.beginPath();
      pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
      g.stroke();
    }
    worldRing(g, f.x, f.y, 0.6 + k * 0.6, 36, "rgba(255,250,210,0.9)", 2);
    g.restore();
  },
  beam(g, f, k) {
    const ux = Math.cos(f.a), uy = Math.sin(f.a), px = -uy, py = ux, L = 11;
    const fade = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
    g.save();
    for (const [w, a] of [[0.95, 0.35], [0.6, 0.6], [0.25, 0.95]]) {
      const c = [
        toScreen(f.x + px * w * 0.4, f.y + py * w * 0.4), toScreen(f.x + ux * L + px * w, f.y + uy * L + py * w),
        toScreen(f.x + ux * L - px * w, f.y + uy * L - py * w), toScreen(f.x - px * w * 0.4, f.y - py * w * 0.4),
      ];
      g.fillStyle = `rgba(255,248,220,${a * fade})`;
      g.beginPath(); g.moveTo(c[0].x, c[0].y - 10);
      for (let i = 1; i < 4; i++) g.lineTo(c[i].x, c[i].y - 10);
      g.closePath(); g.fill();
    }
    g.restore();
  },
};
function bearDmg(e) {
  // +20% on average: every few hits one lands a half-heart harder (the white wolf hits harder still)
  e.carry = (e.carry || 0) + 0.4;
  const m = e.dmgMul || 1;
  if (e.carry >= 1) { e.carry -= 1; return Math.round(3 * m); }
  return Math.round(2 * m);
}
function drawGather(g, e, k) {
  const q = toScreen(e.x, e.y), r = 6 + k * 22;
  const gr = g.createRadialGradient(q.x, q.y - 16, 0, q.x, q.y - 16, r);
  gr.addColorStop(0, `rgba(255,250,225,${0.35 + 0.5 * k})`);
  gr.addColorStop(1, "rgba(255,240,200,0)");
  g.fillStyle = gr;
  g.fillRect(q.x - r, q.y - 16 - r, r * 2, r * 2);
  // a thin line shows where the beam will go once the aim locks
  if (k > 0.7 && e.beamA != null) {
    g.fillStyle = "rgba(255,240,180,0.7)";
    for (let i = 2; i < 30; i += 2) { const p = toScreen(e.x + Math.cos(e.beamA) * i * 0.35, e.y + Math.sin(e.beamA) * i * 0.35); g.fillRect(Math.round(p.x), Math.round(p.y) - 10, 1, 1); }
  }
}

// a smooth walk: the weight shifts from foot to foot (a gentle lean) and the body dips 1px on each step
export function walkPose(t, speed = 9) {
  const ph = t * speed;
  return { sway: 0, dy: Math.sin(ph * 2) > 0.6 ? 1 : 0 };
}

// ---------- the witch and her dead: drawing ----------
// a skeleton clawing up out of the floor: the sprite rises through the floor line, dirt flies
function drawRise(g, im, e, flip, art = false) {
  const k = Math.min(1, e.t / 0.9), q = toScreen(e.x, e.y);
  if (art) drawSprite(g, im, e.x, e.y, { flip }); // WP-05 H7 (4): rise frames are drawn on the ground line, dy 0
  else {
    g.save();
    g.beginPath(); g.rect(q.x - 40, q.y - 80, 80, 82); g.clip();
    drawSprite(g, im, e.x, e.y, { flip, dy: Math.round((1 - k) * im.height), dx: Math.floor(e.t * 24) % 2 });
    g.restore();
  }
  g.fillStyle = `rgba(70,52,38,${0.8 * (1 - k * 0.6)})`;
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + e.x, r = 6 + ((i * 5) % 7) + k * 4;
    g.fillRect(Math.round(q.x + Math.cos(a) * r), Math.round(q.y + Math.sin(a) * r * 0.5 - k * 8 * ((i % 3) + 1) / 3), 2, 2);
  }
}
function drawHexGlow(g, e, k, alpha = 1) {
  const q = toScreen(e.x, e.y), r = 6 + k * 18;
  const gr = g.createRadialGradient(q.x - 6, q.y - 34, 0, q.x - 6, q.y - 34, r);
  gr.addColorStop(0, `rgba(200,120,255,${(0.3 + 0.5 * k) * alpha})`);
  gr.addColorStop(1, "rgba(120,40,200,0)");
  g.fillStyle = gr;
  g.fillRect(q.x - 6 - r, q.y - 34 - r, r * 2, r * 2);
}
// the tell: every couple of seconds a brief red glint where the real witch's eyes are
function drawWitchTell(g, e, t, alpha) {
  const ph = (t + e.maxHp * 0.1) % 2.3;
  if (ph > 0.22 || alpha < 0.6) return;
  const q = toScreen(e.x, e.y), k = Math.sin((ph / 0.22) * Math.PI);
  g.fillStyle = `rgba(255,70,50,${0.9 * k})`;
  g.fillRect(Math.round(q.x - 1), Math.round(q.y - 29), 1, 1);
  g.fillRect(Math.round(q.x + 1), Math.round(q.y - 29), 1, 1);
  g.fillStyle = `rgba(255,90,60,${0.25 * k})`;
  g.fillRect(Math.round(q.x - 3), Math.round(q.y - 31), 7, 4);
}

// webtoon dodge afterimages: while rolling, the body leaves pale ink copies that thin out behind it
function drawGhosts(g, p, look, dy, sc, frozen) {
  const t = ANIM.clock; // game time: follows hitstop, slow motion and pause (TE-09)
  const gs = p.ghosts || (p.ghosts = []);
  if (p.state === "roll" && !frozen && (!gs.length || t - gs[gs.length - 1].t > 0.03)) gs.push({ t, x: p.x, y: p.y, im: look.im, name: look.name, flip: look.flip, dy });
  while (gs.length && t - gs[0].t > 0.24) gs.shift();
  for (const q of gs) {
    const k = (t - q.t) / 0.24;
    if (Math.hypot(q.x - p.x, q.y - p.y) < 0.12) continue;
    drawSprite(g, q.im, q.x, q.y, { flip: q.flip, dy: q.dy, alpha: 0.28 * (1 - k), scale: sc });
    if (FLASH[q.name]) drawSprite(g, FLASH[q.name], q.x, q.y, { flip: q.flip, dy: q.dy, alpha: 0.4 * (1 - k), scale: sc });
  }
}

// debug/inspection hook for the animation runtime (frame table, clock, name lookup)
if (typeof window !== "undefined") window.__anim = { ANIM, FRAMES, frameName };
