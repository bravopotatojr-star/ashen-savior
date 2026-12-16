// Player, enemies, projectiles and visual effects.
import { IMG, FLASH, N, toScreen, worldVecToScreen, screenToWorld, input, wasPressed, sfx, norm, buzz } from "./engine.js";
import { frameOf, hasFrames, heroHand, stride } from "./anim3.js"; // WP-13 lane 2
import { canStand, isBlocked } from "./world.js";

export const WEAPONS = {
  // heavy but decisive: slower wind-up, and every hit breaks a common enemy's swing
  gs: { name: "대검", arc: 2.1, range: 1.45, dmg: 2, wind: 0.18, active: 0.1, rec: 0.3, knock: 0.8, shield: 2, stagger: 0.25 },
  mace: { name: "둔기", arc: 1.25, range: 1.1, dmg: 3, wind: 0.17, active: 0.08, rec: 0.32, knock: 1.0, shield: 3, stagger: 0.35 },
};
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
  return ok;
}

// ---------- drawing helpers ----------
export function drawShadow(g, x, y, r) {
  const p = toScreen(x, y);
  g.fillStyle = "rgba(8,5,4,0.38)";
  g.beginPath();
  g.ellipse(Math.round(p.x), Math.round(p.y) + 1, Math.max(4, r * 22), Math.max(2, r * 11), 0, 0, TAU);
  g.fill();
}
export function drawSprite(g, im, x, y, o = {}) {
  if (!im) return;
  const p = toScreen(x, y);
  const px = Math.round(p.x - im.width / 2 + (o.dx || 0)), py = Math.round(p.y - im.height + 2 + (o.dy || 0));
  g.save();
  if (o.alpha != null) g.globalAlpha = Math.max(0, Math.min(1, o.alpha));
  if (o.flip) { g.translate(px + im.width, py); g.scale(-1, 1); g.drawImage(im, 0, 0); }
  else g.drawImage(im, px, py);
  g.restore();
}

// ---------- player ----------
export function makePlayer(x, y) {
  return { x, y, r: 0.22, face: { x: 0, y: 1 }, state: "idle", t: 0, iframes: 0, flash: 0, walkT: 0, knock: null, carrying: null, hitDone: false };
}

function startRoll(p, wdir) {
  const sw = input.touch.rollDir; input.touch.rollDir = null; // D-237: a swipe on the right side rolls that way (fresh only)
  p.rollDir = (sw && performance.now() - sw.t < 200 ? norm(sw.x, sw.y) : null) || wdir || p.face;
  p.face = p.rollDir;
  p.buffer = false; p.combo = 0;
  setState(p, "roll");
  p.iframes = Math.max(p.iframes, 0.32);
  sfx("swing", 0.25, 0.6); sfx("hero_eff_roll", 0.45); // AU-3 (lane 2, V1 D-208 pattern): the roll breath
}
// ---- AU-3 / AU-1 sound wiring (code lane 2, same tables as V1 actors.js D-208): species cries, falls, floor footsteps ----
const CRY = { bear: { roar: "bear_bellow", huff: "bear_huff", pain: "bear_moan" }, wolf: { roar: "wolf_snarl", huff: "wolf_growl", pain: "wolf_yelp", howl: "wolf_howl" },
  dog: { roar: "dog_snarl", huff: "dog_bark", pain: "dog_whine" }, axechief: { roar: "chief_war_cry", huff: "chief_grunt", pain: "chief_grunt" }, witch: { roar: "witch_shriek", huff: "witch_chant", pain: "witch_shriek" } };
const BEASTS = new Set(["dog", "bear", "wolf"]);
export function cry(e, kind = "roar", vol = 1, rate = 1) { const c = CRY[e.type] && CRY[e.type][kind]; if (c) sfx(c, vol); else if (kind === "roar") sfx("roar", vol, rate); }
export function fallSfx(e, vol = 0.8) { if (BEASTS.has(e.type)) { sfx("beast_fall", vol); cry(e, "pain", vol * 0.7); } else { sfx("human_fall", vol); if (CRY[e.type]) cry(e, "pain", vol * 0.6); } }
const STEP_FLOOR = { dirt: "dirt", cobble: "stone", slab: "stone", tomb: "stone", crypt: "stone", stone: "stone", grass: "grass", forest: "grass", water: "water", wood: "wood" };
let stepK = 0;
export function stepSfx(floor, run) { const f = STEP_FLOOR[floor] || "dirt"; stepK = (stepK + 1 + Math.floor(Math.random() * 2)) % 3; sfx(`step_${f}_${stepK + 1}`, run ? 0.34 : 0.24); } // engine sfx() adds the +-3 % pitch

export function updatePlayer(game, dt) {
  const p = game.player, st = game.state, w = swingOf(st, p), room = game.room; // D-214: the heavy blow has its own timings
  p.t += dt;
  p.iframes = Math.max(0, p.iframes - dt);
  p.flash = Math.max(0, p.flash - dt);
  p.moving = false;
  if (p.state === "dead") return;
  if (p.knock) {
    tryMove(room, p, p.knock.x * dt, p.knock.y * dt);
    const k = Math.pow(0.0005, dt);
    p.knock.x *= k; p.knock.y *= k;
    if (Math.hypot(p.knock.x, p.knock.y) < 0.2) p.knock = null;
  }
  const mv = input.move;
  // top-down: stick and keys map straight onto the floor
  const wdir = (mv.x || mv.y) ? norm(mv.x, mv.y) : null;

  if (p.state === "roll") {
    const k = 1 - (p.t / 0.36) * 0.55;
    tryMove(room, p, p.rollDir.x * 7.2 * k * dt, p.rollDir.y * 7.2 * k * dt);
    if (p.t >= 0.36) setState(p, "idle");
    return;
  }
  if (p.state === "attack") {
    if (p.t >= w.wind && !p.hitDone) {
      p.hitDone = true;
      if (w.heavy) { // D-214: the heavy whoosh at the release (a slow, low swing; the mace its own)
        if (st.weapon === "mace") sfx("swing_mace", 0.9, 0.75); else sfx("swing", 0.9, 0.62);
      }
      playerStrike(game, w);
    }
    if (w.heavy) { if (p.t >= w.wind && p.t < w.wind + w.active) tryMove(room, p, p.face.x * 2.4 * dt, p.face.y * 2.4 * dt); } // planted wind-up, then a step into the blow
    else if (p.t < w.wind + w.active) tryMove(room, p, p.face.x * 1.3 * dt, p.face.y * 1.3 * dt);
    const after = p.t >= w.wind + w.active;
    if (after && wasPressed("roll") && (!w.heavy || p.t >= w.wind + w.active + 0.25)) { p.heavy = false; startRoll(p, wdir); return; } // D-215: the heavy keeps a real opening
    if (wasPressed("attack") || wasPressed("attackMouse")) p.buffer = "light";
    if (wasPressed("heavy")) p.buffer = "heavy";
    // a press during the swing chains into the next one; the third light is the finisher; a heavy can follow any swing
    if (after && p.t >= w.wind + w.active + (w.heavy ? w.rec : 0.1) && p.buffer) { // D-215: a heavy only chains after its full recovery
      const kind = p.buffer; p.buffer = false;
      if (wdir) p.face = wdir; else touchAim(game, p); // D-237 ⑥
      if (kind === "heavy") { startHeavy(p, st); return; }
      p.combo = p.heavy ? 0 : ((p.combo || 0) + 1) % 3; p.heavy = false;
      setState(p, "attack"); p.hitDone = false;
      if (st.weapon === "mace") sfx("swing_mace", 0.7, p.combo === 2 ? 0.85 : 1); else sfx("swing", 0.7, p.combo === 2 ? 0.8 : 1); // AU-1 swing_mace (lane 2)
      if (p.combo === 2) sfx("hero_eff_atk", 0.5); // AU-3: the finisher effort
      return;
    }
    if (p.t >= w.wind + w.active + w.rec) { setState(p, "idle"); p.combo = 0; p.buffer = false; p.heavy = false; }
    return;
  }
  if (p.state === "hurt") {
    p.heavy = false;
    if (p.t > 0.22) setState(p, "idle");
    return;
  }
  const speed = (p.carrying ? 0.55 : 1) * (p.castSlow || 1) * 3.3; // castSlow: the summon (cheolmissile.js) walks at half speed
  if (wdir) {
    p.face = wdir;
    tryMove(room, p, wdir.x * speed * dt, wdir.y * speed * dt);
    p.moving = true;
    p.walkT += dt;
  }
  if (p.carrying) return;
  if (!st.weapon) { if (wasPressed("roll")) startRoll(p, wdir); return; }
  if (wasPressed("attack") || wasPressed("attackMouse")) {
    if (wasPressed("attackMouse")) {
      const m = screenToWorld(input.mouse.x, input.mouse.y + 12);
      const d = norm(m.x - p.x, m.y - p.y);
      if (d.x || d.y) p.face = d;
    } else if (!wdir) touchAim(game, p); // D-237 ⑥
    setState(p, "attack");
    p.hitDone = false; p.combo = 0; p.buffer = false; p.heavy = false;
    if (st.weapon === "mace") sfx("swing_mace", 0.7); else sfx("swing", 0.7); // AU-1 swing_mace (lane 2)
  } else if (wasPressed("heavy")) { if (!wdir) touchAim(game, p); startHeavy(p, st); } // D-237 ⑥
  else if (wasPressed("roll")) startRoll(p, wdir);
}

// ---- D-214 light / heavy ----
// light = the old three-hit chain (WEAPONS numbers, so the summon missiles stay tied to one light blow, D-177);
// heavy = a planted 0.36 s wind-up (the wind frame held), one big blow: x2.25 damage, x2.5 knockback, breaks any common
// attack and stalls a boss wind-up, a long 0.55 s recovery
const HEAVY = { wind: 0.36, active: 0.12, rec: 0.55, dmgMul: 2.25, knockMul: 2.5, stagger: 0.6, reach: 0.15 };
export function swingOf(st, p) {
  const w = WEAPONS[st.weapon];
  if (!w || !p.heavy) return w;
  return { ...w, wind: HEAVY.wind, active: HEAVY.active, rec: HEAVY.rec, range: w.range + HEAVY.reach, knock: w.knock * HEAVY.knockMul, stagger: HEAVY.stagger, heavy: true };
}
// D-237 ⑥: touch only - an attack with the stick idle turns to the nearest foe within 1.5x the weapon's reach (PC and pad never)
function touchAim(game, p) {
  if (input.last !== "touch") return;
  const w = WEAPONS[game.state.weapon];
  if (!w) return;
  const reach = w.range * 1.5;
  let best = null, bd = 1e9;
  for (const e of game.enemies) {
    if (e.dead || e.intangible || e.hidden || e.state === "dying" || e.state === "down") continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y) - (e.r || 0);
    if (d < reach && d < bd) { bd = d; best = e; }
  }
  if (!best) return;
  const d = norm(best.x - p.x, best.y - p.y);
  if (d.x || d.y) p.face = d;
  if (window.__aimLog) window.__aimLog.push({ t: Math.round(performance.now()), type: best.type, dist: +bd.toFixed(2), face: [+d.x.toFixed(2), +d.y.toFixed(2)] });
}
function startHeavy(p, st) {
  setState(p, "attack");
  p.heavy = true; p.hitDone = false; p.combo = 0; p.buffer = false;
  sfx("hero_eff_atk", 0.55, 0.92); // the drawn breath of the wind-up
}

function playerStrike(game, w) {
  const p = game.player;
  const fa = Math.atan2(p.face.y, p.face.x);
  const fin = p.combo === 2;
  const dmg = Math.round((w.dmg + game.state.smith) * (w.heavy ? HEAVY.dmgMul : fin ? 1.5 : 1)); // D-214: heavy x2.25
  if (fin) w = { ...w, knock: w.knock * 2, finisher: true };
  game.fx.push({ kind: "slash", x: p.x, y: p.y, a0: fa, arc: w.arc, range: w.range, t: 0, dur: w.heavy ? 0.26 : 0.17, heavy: w.heavy || fin || game.state.weapon === "mace" });
  let hits = 0;
  for (const e of game.enemies) {
    if (e.dead || e.intangible || e.state === "dying") continue;
    const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
    if (d > w.range + e.r) continue;
    if (d > 0.35 && angDiff(Math.atan2(dy, dx), fa) > w.arc / 2) continue;
    damageEnemy(game, e, dmg, { x: dx / (d || 1), y: dy / (d || 1) }, w);
    hits++;
  }
  if (hits) buzz(w.heavy ? 40 : 25); // D-237 ⑦: a blow landed
}

export function damageEnemy(game, e, dmg, dir, w) {
  if (e.state === "kneel") {
    // the verdict is asked outright (content.js decideFate); a spared one stays spared
    if (e.cultist && e.t > 0.7 && game.state.cult[e.cultist] === "kneel" && !game.scripting) game.finishCultist(e);
    return;
  }
  if (e.state === "down" || e.invuln > 0) return;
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
  if (e.type === "witch" && e.hp > 0) {
    popClones(game);
    // two blows in quick succession and she slips away into smoke: she has to be hunted, not cornered
    e.hitStreak = game.time - (e.lastHit || -9) < 1.6 ? (e.hitStreak || 0) + 1 : 1;
    e.lastHit = game.time;
    if (e.hitStreak >= 2 && ["float", "bolt", "hex", "blast"].includes(e.state)) { e.hitStreak = 0; e.state = "vanish"; e.t = 0; e.fast = true; }
  }
  e.flash = 0.12;
  e.invuln = 0.18;
  sfx("hit", 0.9);
  game.spark(e.x, e.y, 3, "#7a2018");
  const kb = (w.knock * 6) / (e.mass || 1);
  e.kb = { x: dir.x * kb, y: dir.y * kb };
  if (w.stagger) e.stun = Math.max(e.stun || 0, e.boss ? w.stagger * 0.4 : w.stagger);
  // a hit breaks a common enemy's wind-up instead of trading blows
  if (!e.boss && (e.state === "wind" || e.state === "aim")) { setState(e, e.ai === "xbow" ? "move" : "rec"); e.cool = Math.max(e.cool, 0.6); }
  // D-214: a heavy blow breaks any common attack outright and stalls a boss wind-up
  else if (w.heavy && !e.boss && !["idle", "chase", "wander", "walk", "move", "prowl", "flee", "rec", "stun", "cower"].includes(e.state)) { setState(e, e.ai === "xbow" ? "move" : "rec"); e.cool = Math.max(e.cool, 0.8); }
  else if (w.heavy && e.boss && isWindup(e)) e.stun = Math.max(e.stun || 0, 0.6);
  game.hitstop(w.heavy ? 0.12 : w.finisher ? 0.09 : 0.06);
  game.shake(w.heavy ? 3 : w.finisher ? 2 : 1, w.heavy ? 0.16 : 0.08);
  if (w.heavy) game.whiteFlash(0.05, 0.12); // D-214: the heavy lands with a white blink
  if (e.hp <= 0) game.enemyDown(e);
}

// which of the three directional sprites a facing vector uses (side is drawn flipped for left)
export function facing(f) {
  if (Math.abs(f.x) > Math.abs(f.y) * 1.1) return { dir: "side", flip: f.x < 0 };
  return { dir: f.y < 0 ? "up" : "down", flip: false };
}

export function drawPlayer(g, game) {
  const p = game.player, st = game.state;
  const fc = facing(p.face);
  // WP-13 lane 2: the WP-12 frame set — breathing idle, 4-beat walk, wind/strike, hit, roll, the summon pose (D-35)
  const pw = swingOf(st, p); // D-214: the heavy holds the wind frame longer
  const ps = stride(p); // (D-201 ①: real distance, so a hero pushing into a wall stands still)
  const pAnim = p.state === "roll" ? "roll" : p.state === "attack" && pw ? (p.t < pw.wind ? "wind" : "strike") : p.state === "hurt" ? "hit" : ps.walking ? "walk" : "idle";
  { // AU-3 (lane 2): a footfall on each planted walk frame (frames 0 and 2 = every 24 px), the tile's own floor
    const foot = Math.floor(ps.dist / 24);
    if (p._foot != null && foot !== p._foot && pAnim === "walk" && game.room) {
      const def = game.room.def, i = Math.floor(p.x), j = Math.floor(p.y), row = def.map && def.map[j];
      stepSfx(row && row[i] === "," && def.floor2 ? def.floor2 : def.floor, false);
    }
    p._foot = foot;
  }
  let name = `hero_${fc.dir}`;
  if (pAnim === "roll") { const k = p.t < 0.08 ? 0 : p.t < 0.28 ? 1 : 2; if (IMG.spr["hero_roll" + k]) name = "hero_roll" + k; }
  else if (p.castSlow && fc.dir === "down" && IMG.spr.hero_down_summon) name = "hero_down_summon";
  else name = frameOf("hero", fc.dir, pAnim, pAnim === "walk" ? ps.dist : pAnim === "idle" ? game.time : p.t, "hero") || name;
  const animated = name !== `hero_${fc.dir}`;
  const pflip = pAnim === "roll" ? (p.rollDir || p.face).x < 0 : fc.flip; // the roll is the side frame, mirrored to its way
  const im = IMG.spr[name];
  let dx = 0, dy = 0;
  if (p.moving && !animated) dy = -Math.round(Math.abs(Math.sin(p.walkT * 11)) * 1.5);
  let swing = null;
  if (p.state === "attack") {
    const w = swingOf(st, p); // D-214
    const k = p.t < w.wind ? -p.t / w.wind : p.t < w.wind + w.active ? 1 : Math.max(0, 1 - (p.t - w.wind - w.active) / w.rec);
    dx = Math.round(p.face.x * 2 * k);
    dy += Math.round(p.face.y * 2 * k);
    // blade angle: drawn back during the wind-up, sweeps across the arc, rests at the end
    const fa = Math.atan2(p.face.y, p.face.x), half = w.arc / 2, dirS = p.combo === 1 ? -1 : 1;
    const u = p.t < w.wind ? 0 : Math.min(1, (p.t - w.wind) / (w.active + 0.05));
    swing = fa + dirS * (-half - (w.heavy ? 0.95 : 0.35) * (p.t < w.wind ? p.t / w.wind : 0) + w.arc * u); // D-214: the heavy draws the blade far back
  }
  if (p.state === "roll") dy = -Math.round(Math.sin((p.t / 0.36) * Math.PI) * 4);
  let alpha = 1;
  if (p.state === "dead") alpha = Math.max(0.15, 1 - p.t);
  const blink = p.iframes > 0 && p.state !== "roll" && p.state !== "dead" && Math.floor(p.iframes * 20) % 2 === 0;
  const sword = st.weapon && IMG.prop.sword;
  // the blade behind the body when facing up (or resting on the back), in front otherwise
  const behind = swing != null ? Math.sin(swing) < -0.2 : fc.dir !== "up";
  const drawBlade = () => {
    if (!sword || p.carrying || blink || p.state === "dead") return;
    const c = toScreen(p.x, p.y);
    g.save();
    if (swing != null) {
      // swung from the hands: grip at the body, blade pointing along the swing
      // (WP-13 lane 2: the grip sits on the drawn fist of the wind/strike frame, WP-12 hand points)
      const hh = heroHand(name, fc.flip);
      g.translate(Math.round(c.x + dx + (hh ? hh.x : 0)), Math.round(c.y + dy + (hh ? hh.y + 1 : -12)));
      g.rotate(swing + Math.PI / 4);
      g.drawImage(sword, -4, -sword.height + 4);
    } else {
      // carried on the back: hilt over the shoulder, point down behind the body.
      // side views mirror the whole thing so the blade never crosses the chest.
      const side = fc.dir === "side";
      g.translate(Math.round(c.x + (side ? (fc.flip ? 6 : -6) : 3) + dx), Math.round(c.y - 13 + dy));
      if (side && fc.flip) g.scale(-1, 1);
      if (side) g.scale(0.78, 0.78);
      g.rotate(side ? 2.44 : 2.8);
      g.globalAlpha = alpha;
      g.drawImage(sword, -sword.width / 2, -sword.height / 2);
    }
    g.restore();
  };
  if (behind) drawBlade();
  if (!blink) drawSprite(g, im, p.x, p.y, { flip: pflip, dx, dy, alpha });
  if (p.flash > 0) drawSprite(g, FLASH[name], p.x, p.y, { flip: pflip, dx, dy, alpha: 0.85 });
  if (!behind) drawBlade();
  if (p.carrying) {
    const sh = IMG.prop.shield;
    if (fc.dir === "up") return; // the body hides it from behind
    const f = toScreen(p.x + p.face.x * 0.3, p.y + p.face.y * 0.3);
    g.drawImage(sh, Math.round(f.x - sh.width / 2), Math.round(f.y - sh.height - 2 + dy));
  }
}

// ---------- enemies ----------
const DEF = {
  bandit: { sprite: "bandit", hp: 4, r: 0.24, speed: 1.9, ai: "melee", dmg: 1, wind: 0.45, reach: 1.1, cd: 1.0, exp: 3, mass: 1 },
  cultist: { sprite: "cultist", hp: 6, r: 0.24, speed: 2.2, ai: "melee", dmg: 1, wind: 0.36, reach: 1.1, cd: 0.8, exp: 6, mass: 1 },
  dog: { sprite: "dog", hp: 3, r: 0.22, speed: 3.0, ai: "dog", dmg: 1, exp: 2, mass: 0.7, side: true },
  xbow: { sprite: "xbow", hp: 3, r: 0.24, speed: 1.6, ai: "xbow", dmg: 1, exp: 4, mass: 1 },
  gateknight: { sprite: "gateknight", hp: 16, r: 0.34, speed: 1.1, ai: "knight", dmg: 2, exp: 10, mass: 4, boss: true },
  bear: { sprite: "bear", hp: 26, r: 0.45, speed: 2.2, ai: "bear", dmg: 2, exp: 8, mass: 5, boss: true, side: true },
  // the legendary white wolf behind the charcoal burners' hut: the bear's moves, twice the bear
  wolf: { sprite: "wolf", hp: 52, r: 0.48, speed: 3.4, ai: "bear", dmg: 2, exp: 20, mass: 5, boss: true, side: true, dmgMul: 1.7, chargeSpd: 9.5, cdMul: 0.65 },
  // the forest mid-boss: a bandit chief with a double-bladed axe (overhead chop, whirling spin)
  axechief: { sprite: "axechief", hp: 18, r: 0.32, speed: 1.75, ai: "axe", dmg: 2, exp: 12, mass: 3, boss: true },
  // cult spearmen: long reach, a lunging thrust
  spearman: { sprite: "spearman", hp: 6, r: 0.24, speed: 1.8, ai: "spear", dmg: 1, wind: 0.55, reach: 2.1, cd: 1.3, exp: 5, mass: 1 },
  leader: { sprite: "messenger", hp: 18, r: 0.25, speed: 1.4, ai: "leader", dmg: 1, exp: 12, mass: 2, boss: true },
  // the crypt witch (dungeon 3): illusory copies of herself, skeletons raised from the floor, curse bolts and bone spikes
  witch: { sprite: "witch", hp: 46, r: 0.28, speed: 1.7, ai: "witch", dmg: 1, exp: 25, mass: 2, boss: true, glow: 36 },
  witchclone: { sprite: "witch", hp: 1, r: 0.28, speed: 1.7, ai: "witchclone", dmg: 1, exp: 0, mass: 2, noShadow: true, glow: 36 },
  skeleton: { sprite: "skeleton", hp: 5, r: 0.24, speed: 1.75, ai: "melee", dmg: 1, wind: 0.45, reach: 1.1, cd: 1.0, exp: 1, mass: 1 },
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

const WINDUP = { melee: ["wind"], dog: ["wind"], xbow: ["aim"], knight: ["slam"], bear: ["swipe", "rear"], axe: ["chop", "spinwind"], spear: ["wind"], leader: ["cast", "staff", "zap", "beam"], witch: ["bolt", "summon", "clone", "blast", "shriek"], witchclone: ["bolt"] };
// at most two common enemies wind up at once; the rest circle and wait their turn
function attackers(game) { return game.enemies.filter((e) => !e.boss && (e.state === "wind" || e.state === "lunge")).length; }
// seconds left before a telegraphed attack lands
function windLeft(e) {
  const T = { chop: 0.65, spinwind: 0.7, wind: e.ai === "dog" ? 0.4 : e.wind, aim: 0.65, slam: 0.75, swipe: 0.55, bash: 0.55, charge: 0.7, rear: 0.6, zap: 0.8, beam: 1.0, bolt: 0.6, summon: 1.0, clone: 0.7, blast: 0.4, shriek: 0.9 };
  return T[e.state] != null ? T[e.state] - e.t : 1;
}
function isWindup(e) {
  // the new big attacks keep their state after they land; only the build-up blinks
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
  if (e.state === "rise") {
    // a skeleton clawing its way up out of the floor: untouchable until it stands
    e.intangible = e.t < 0.7;
    if (e.t >= 0.85) { e.intangible = false; setState(e, "chase"); }
    return;
  }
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
    if (e.state === "idle") { if (d < 7) setState(e, "chase"); else return; }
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
    if (e.state === "idle") { if (d < 7) setState(e, "chase"); else return; }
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
    if (e.state === "idle") { if (d < 8) setState(e, "move"); else return; }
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
        else if (d > 1.9 && d < 4.2 && e.last !== "rear" && Math.random() < 0.55) { e.last = "rear"; e.hitDone = false; e.slammed = false; setState(e, "rear"); cry(e, "huff", 0.5, 0.8); } // AU-3 species voice (lane 2)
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
    if (e.state === "idle") { if (d < 7) setState(e, "chase"); else return; }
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
    if (e.state === "idle") { if (d < 7) setState(e, "chase"); else return; }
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
          e.spots.push({ x: Math.min(9.2, Math.max(0.8, p.x + Math.cos(aa) * r)), y: Math.min(9.2, Math.max(0.8, p.y + Math.sin(aa) * r)) });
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
          const x = 1.5 + Math.random() * 7, y = 1.5 + Math.random() * 7;
          if (canStand(game.room, x, y, e.r) && Math.hypot(x - p.x, y - p.y) > 3) { e.x = x; e.y = y; break; }
        }
        setState(e, "appear");
      }
    } else if (e.state === "appear") {
      e.alpha = Math.min(1, e.t / 0.4);
      if (e.t >= 0.4) { e.alpha = 1; e.intangible = false; setState(e, "float"); }
    }
  },

  // The crypt witch. Phase 1: summon, bolts, clones. Phase 2 (half HP): more clones and skeletons, bone-spike curses.
  witch(game, e, dt) {
    const { d, dir, a } = toPlayer(game, e);
    e.face = dir;
    e.moving = false;
    if (e.state === "idle") { e.pat = -1; e.cool = 0.4; setState(e, "float"); }
    if (!e.phase2 && e.hp <= e.maxHp / 2 && ["float", "bolt", "hex"].includes(e.state)) {
      // phase two: the illusion shatters, she shrieks and the dead answer
      e.phase2 = true; e.alpha = 1; e.intangible = false;
      popClones(game);
      setState(e, "shriek");
      cry(e, "roar", 0.6, 1.7); game.shake(3, 0.5); game.whiteFlash(0.25, 0.6);
      return;
    }
    const p2 = !!e.phase2;
    if (e.state === "float") {
      witchDrift(game, e, d, dir, dt);
      if (e.cool <= 0) {
        const bones = game.enemies.filter((o) => o.type === "skeleton" && o.state !== "dying").length;
        const clones = game.enemies.some((o) => o.type === "witchclone" && o.state !== "dying");
        const CYCLE = p2 ? ["clone", "hex", "summon", "bolt", "hex", "bolt"] : ["summon", "bolt", "clone", "bolt"];
        let next = d < 1.5 ? "blast" : CYCLE[(e.pat = (e.pat + 1) % CYCLE.length)];
        if (next === "summon" && bones >= (p2 ? 4 : 3)) next = "bolt";
        if (next === "clone" && clones) next = p2 ? "hex" : "bolt";
        e.spots = null; e.fired = false;
        setState(e, next);
        if (next === "summon") sfx("door", 0.5, 0.5);
        if (next === "clone") sfx("levelup", 0.35, 2.2);
      }
    } else if (e.state === "bolt") {
      if (e.t >= 0.6) { hexFan(game, e, a, p2 ? 5 : 3, p2 ? 2 : 1); e.cool = p2 ? 1.0 : 1.4; setState(e, "float"); }
    } else if (e.state === "hex") {
      // bone spikes: purple sigils under and around the hero, then spikes burst from every sigil at once
      if (!e.spots) {
        const p = game.player, n = 3;
        e.spots = [{ x: p.x, y: p.y }];
        for (let k = 1; k < n; k++) {
          const aa = Math.random() * TAU, r = 1.3 + Math.random() * 0.9;
          e.spots.push({ x: Math.min(9.2, Math.max(0.8, p.x + Math.cos(aa) * r)), y: Math.min(9.2, Math.max(0.8, p.y + Math.sin(aa) * r)) });
        }
        for (const s of e.spots) game.fx.push({ kind: "hexmark", x: s.x, y: s.y, t: 0, dur: 0.9 });
        sfx("bolt", 0.3, 0.6);
      }
      if (e.t >= 0.9 && !e.fired) {
        e.fired = true;
        const p = game.player;
        for (const s of e.spots) {
          game.fx.push({ kind: "spikes", x: s.x, y: s.y, t: 0, dur: 0.5 });
          if (Math.hypot(p.x - s.x, p.y - s.y) < 0.85) game.hurtPlayer(2, s);
        }
        sfx("clang", 0.5, 1.5); sfx("hit", 0.4, 0.7);
        game.shake(2, 0.2);
      }
      if (e.t >= 1.25) { e.cool = 0.9; setState(e, "float"); }
    } else if (e.state === "summon" || e.state === "shriek") {
      // green sigils on the floor; skeletons claw their way up from each one
      if (!e.spots) {
        const n = e.state === "shriek" ? 3 : p2 ? 3 : 2;
        e.spots = graveSpots(game, n);
        for (const s of e.spots) game.fx.push({ kind: "gravemark", x: s.x, y: s.y, t: 0, dur: 1.0 });
      }
      const end = e.state === "shriek" ? 0.9 : 1.0;
      if (e.t >= end) {
        for (const s of e.spots) game.enemies.push(makeEnemy("skeleton", s.x, s.y, { state: "rise", t: 0, intangible: true, cool: 0.6 }));
        sfx("die", 0.5, 0.6); sfx("door", 0.4, 0.8);
        game.shake(2, 0.3);
        e.cool = 1.3;
        setState(e, "float");
      }
    } else if (e.state === "clone") {
      // she spins into smoke and comes back as two or three of herself around the hero; only one is real
      if (e.t >= 0.7) {
        popClones(game);
        puff(game, e.x, e.y);
        const n = p2 ? 3 : 2, p = game.player, spots = [];
        const a0 = Math.random() * TAU;
        for (let k = 0; k <= n; k++) {
          const aa = a0 + (k / (n + 1)) * TAU;
          let s = null;
          for (let r = 3.2; r > 1.6 && !s; r -= 0.4) {
            const x = Math.min(8.8, Math.max(1.2, p.x + Math.cos(aa) * r)), y = Math.min(8.8, Math.max(1.2, p.y + Math.sin(aa) * r));
            if (canStand(game.room, x, y, e.r) && Math.hypot(x - p.x, y - p.y) > 1.8) s = { x, y };
          }
          spots.push(s || randomSpot(game, e.r));
        }
        const real = Math.floor(Math.random() * spots.length);
        spots.forEach((s, k) => {
          if (k === real) { e.x = s.x; e.y = s.y; return; }
          game.enemies.push(makeEnemy("witchclone", s.x, s.y, { state: "appear", t: 0, alpha: 0, life: p2 ? 11 : 9, p2, cool: 1.2 + k * 0.7, strafe: k % 2 ? 1 : -1 }));
        });
        for (const s of spots) puff(game, s.x, s.y);
        sfx("bolt", 0.5, 0.45);
        e.alpha = 0; e.cool = 1.4;
        setState(e, "appear");
      }
    } else if (e.state === "blast") {
      // too close: a push of grave-cold air, then she slips away
      if (e.t >= 0.4) {
        game.fx.push({ kind: "ring", x: e.x, y: e.y, t: 0, dur: 0.35, rmax: 1.8, col: "violet" });
        if (d < 1.8) { game.hurtPlayer(2, e); game.player.knock = { x: dir.x * 7, y: dir.y * 7 }; }
        sfx("bolt", 0.6, 0.5);
        setState(e, "vanish");
      }
    } else if (e.state === "vanish") {
      e.alpha = Math.max(0, 1 - e.t / 0.35);
      e.intangible = e.t > 0.15;
      if (e.t >= 0.35) {
        const s = randomSpot(game, e.r, 3.5);
        e.x = s.x; e.y = s.y;
        e.cool = e.fast ? 0.25 : 0.9; e.fast = false;
        setState(e, "appear");
      }
    } else if (e.state === "appear") {
      e.alpha = Math.min(1, e.t / 0.35);
      e.intangible = e.t < 0.15;
      if (e.t >= 0.35) { e.alpha = 1; e.intangible = false; setState(e, "float"); }
    }
  },

  // an illusory copy: moves and casts like her, but a single blow scatters it
  witchclone(game, e, dt) {
    const { d, dir, a } = toPlayer(game, e);
    e.face = dir;
    e.moving = false;
    e.life -= dt;
    if (e.life <= 0 && e.state !== "dying") { puff(game, e.x, e.y); setState(e, "dying"); e.intangible = true; return; }
    // the tell: now and then an illusion wavers for a blink
    e.waver = Math.max(0, (e.waver || 0) - dt);
    if (Math.random() < dt * 0.8) e.waver = 0.07;
    if (e.state === "appear") {
      e.alpha = Math.min(1, e.t / 0.35);
      if (e.t >= 0.35) { e.alpha = 1; setState(e, "float"); }
    } else if (e.state === "float") {
      witchDrift(game, e, d, dir, dt);
      if (e.cool <= 0) setState(e, "bolt");
    } else if (e.state === "bolt") {
      if (e.t >= 0.6) { hexFan(game, e, a, e.p2 ? 3 : 1, 1); e.cool = 2.2 + Math.random() * 0.8; setState(e, "float"); }
    }
  },
};

// keep three to four and a half tiles off the hero, sidling around
function witchDrift(game, e, d, dir, dt) {
  const want = d < 3 ? -1 : d > 4.5 ? 1 : 0;
  const mx = dir.x * want * e.speed - dir.y * 0.9 * e.strafe, my = dir.y * want * e.speed + dir.x * 0.9 * e.strafe;
  if (!tryMove(game.room, e, mx * dt, my * dt)) e.strafe *= -1;
  e.moving = true;
}
function hexFan(game, e, a, n, dmg) {
  for (let k = 0; k < n; k++) {
    const aa = a + (k - (n - 1) / 2) * 0.28;
    game.shots.push({ kind: "hex", x: e.x, y: e.y - 0.05, vx: Math.cos(aa) * 4.2, vy: Math.sin(aa) * 4.2, dmg, life: 3, big: dmg > 1 });
  }
  sfx("curse_bolt", e.type === "witchclone" ? 0.3 : 0.55); // AU-1: the witch curse (lane 2)
}
function randomSpot(game, r, minD = 2) {
  const p = game.player;
  for (let k = 0; k < 40; k++) {
    const x = 1.3 + Math.random() * 7.4, y = 1.5 + Math.random() * 7.2;
    if (canStand(game.room, x, y, r) && Math.hypot(x - p.x, y - p.y) > minD) return { x, y };
  }
  return { x: 5, y: 3 };
}
function graveSpots(game, n) {
  const p = game.player, out = [];
  for (let k = 0; k < 60 && out.length < n; k++) {
    const x = 1.3 + Math.random() * 7.4, y = 1.5 + Math.random() * 7.2, dd = Math.hypot(x - p.x, y - p.y);
    if (dd > 1.8 && dd < 5 && canStand(game.room, x, y, 0.3) && out.every((s) => Math.hypot(s.x - x, s.y - y) > 1.2)) out.push({ x, y });
  }
  return out;
}
export function puff(game, x, y) {
  game.fx.push({ kind: "puff", x, y, t: 0, dur: 0.5 });
}
// every illusion scatters at once (the real witch was struck, changed phase, or knelt)
export function popClones(game) {
  for (const o of game.enemies) {
    if (o.type === "witchclone" && o.state !== "dying") { puff(game, o.x, o.y); o.state = "dying"; o.t = 0; o.intangible = true; }
  }
}

// (WP-13 lane 2: every side sprite now faces right; SIDE_LEFT removed)
export function drawEnemy(g, e, game) {
  const p = game.player;
  // face where it is going, or at the player while it fights
  const fighting = isWindup(e) || e.state === "lunge" || e.state === "aim" || e.state === "swipe" || e.state === "thrust" || !e.moving;
  const fv = (!fighting && e.moveDir) ? e.moveDir : { x: p.x - e.x, y: p.y - e.y };
  const fc = facing(fv);
  // WP-13 lane 2: the WP-12 frame set (all side views face right, so the old SIDE_LEFT exception is gone)
  let name = e.sprite, animated = false;
  if (hasFrames(e.sprite) && e.state !== "rise") {
    const now = game.time, sd = stride(e);
    // (D-201 ②: wind-up > attack move (even while it travels: lunge, charge) > the follow-through held 0.2 s into
    // recovery > hit > walk (real distance) > breathing idle)
    const STILL = ["idle", "chase", "wander", "walk", "move", "prowl", "flee", "float", "appear", "vanish", "dormant", "rise", "rec", "stun", "dying", "kneel", "down", "hurt"];
    const anim = isWindup(e) ? "wind" : !STILL.includes(e.state) ? "strike" : e.state === "rec" && e.t < 0.2 ? "strike"
      : e.flash > 0 || e.state === "hurt" || e.state === "stun" ? "hit" : sd.walking ? "walk" : "idle";
    const dir = fc.dir;
    const fr = frameOf(e.sprite, dir, anim, anim === "walk" ? sd.dist : anim === "idle" ? now : e.t, sd.key);
    if (fr) { name = fr; animated = true; if (dir !== "side") fc.flip = false; }
  }
  if (!animated) {
    if (fc.dir === "side" && IMG.spr[name + "_side"]) name += "_side";
    else fc.flip = p.x > e.x; // front sprites just mirror toward the player
  }
  const im = IMG.spr[name];
  if (!im) return;
  let flip = fc.flip;
  let dx = 0, dy = 0, alpha = e.alpha ?? 1;
  const tele = isWindup(e);
  if (tele) dx = Math.floor(e.t * 30) % 2;
  if (e.cowering) dx = Math.floor(game.time * 16 + e.x * 3) % 2;
  if (e.moving && !animated) dy = -Math.round(Math.abs(Math.sin(e.t * 12)));
  if (game.flinchT > 0) dy -= 1;
  if (e.state === "dying") alpha *= 1 - e.t / 0.45;
  // the bear rears onto its hind legs before the slam
  if (e.state === "rear" && e.t < 0.6) dy -= Math.round((e.t / 0.6) * 7);
  // the leader gathers light before the beam: a growing glow behind it
  if (e.state === "beam" && e.t < 1.0) drawGather(g, e, e.t / 1.0);
  if (e.type === "gateknight" && e.shieldHp > 0 && e.state !== "dying" && e.state !== "kneel" && e.state !== "rec") drawShieldArc(g, e);
  if (e.state === "rise") { drawRising(g, im, e, flip); return; }
  const witchy = e.ai === "witch" || e.ai === "witchclone";
  if (witchy) {
    // a faint violet haze so the black robe reads in the dark (real and copies alike)
    if (e.waver > 0) alpha *= 0.55;
    if (e.state !== "kneel") drawHaze(g, e, alpha, e.phase2);
  }
  drawSprite(g, im, e.x, e.y, { flip, dx, dy, alpha });
  if (witchy && ["bolt", "summon", "clone", "shriek"].includes(e.state)) drawStaffGlow(g, e, im, flip, dx, dy, e.state === "summon" || e.state === "shriek" ? "120,230,140" : "190,120,240");
  if (e.flash > 0 || e.state === "dying") drawSprite(g, FLASH[name], e.x, e.y, { flip, dx, dy, alpha: e.state === "dying" ? alpha * 0.7 : 0.85 });
  // blinking while it winds up, then a hard white flash in the last instant: dodge now
  else if (tele) drawSprite(g, FLASH[name], e.x, e.y, { flip, dx, dy, alpha: windLeft(e) < 0.12 ? 0.95 : 0.22 + 0.18 * Math.sin(e.t * 40) });
  if (e.ai === "xbow" && e.state === "aim") drawAimLine(g, e, p);
  if (e.ai === "spear" && (e.state === "wind" || e.state === "thrust")) drawSpear(g, e);
  if (e.ai === "axe" && e.state === "spin") drawWhirl(g, e, game.time);
}

// the spear levelled at the hero: drawn back during the wind-up, then shot forward
function drawSpear(g, e) {
  const k = e.state === "wind" ? -0.35 * Math.min(1, e.t / e.wind) : 0.5, L = 2.1;
  const a = toScreen(e.x + e.face.x * k, e.y + e.face.y * k), b = toScreen(e.x + e.face.x * (k + L), e.y + e.face.y * (k + L));
  g.save(); g.lineCap = "round";
  g.strokeStyle = "#3a2a1e"; g.lineWidth = 2; g.beginPath(); g.moveTo(Math.round(a.x), Math.round(a.y - 13)); g.lineTo(Math.round(b.x), Math.round(b.y - 13)); g.stroke();
  g.fillStyle = "#c8ccd8"; g.fillRect(Math.round(b.x) - 2, Math.round(b.y - 13) - 2, 4, 4);
  g.restore();
}
// a skeleton coming up through the floor: the sprite rises out of a dirt line, crumbs flying
function drawRising(g, im, e, flip) {
  const k = Math.min(1, e.t / 0.85), q = toScreen(e.x, e.y), gy = Math.round(q.y) + 2;
  g.save();
  g.beginPath(); g.rect(Math.round(q.x) - 30, gy - 70, 60, 70); g.clip();
  drawSprite(g, im, e.x, e.y, { flip, dy: Math.round((1 - k) * im.height), alpha: 0.4 + 0.6 * k });
  g.restore();
  g.fillStyle = "#2a1c12"; g.fillRect(Math.round(q.x) - 9, gy - 1, 18, 3);
  g.fillStyle = "#5a4430";
  for (let i = 0; i < 5; i++) g.fillRect(Math.round(q.x) - 8 + i * 4, gy - 2 - Math.round(Math.abs(Math.sin(e.t * 9 + i)) * 6 * (1 - k)), 2, 2);
}
function drawHaze(g, e, alpha, strong) {
  const q = toScreen(e.x, e.y), r = strong ? 20 : 16;
  const gr = g.createRadialGradient(q.x, q.y - 14, 0, q.x, q.y - 14, r);
  gr.addColorStop(0, `rgba(120,70,170,${(strong ? 0.38 : 0.26) * alpha})`);
  gr.addColorStop(1, "rgba(120,70,170,0)");
  g.fillStyle = gr; g.fillRect(q.x - r, q.y - 14 - r, r * 2, r * 2);
}
// the skull on the staff lights up while she casts (violet for curses, green for the dead)
function drawStaffGlow(g, e, im, flip, dx, dy, rgb) {
  const q = toScreen(e.x, e.y);
  const x = Math.round(q.x + dx + (flip ? 1 : -1) * (im.width / 2 - 6)), y = Math.round(q.y + dy - im.height + 6);
  const k = 0.6 + 0.4 * Math.sin(e.t * 30);
  const gr = g.createRadialGradient(x, y, 0, x, y, 9);
  gr.addColorStop(0, `rgba(${rgb},${0.8 * k})`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(x - 9, y - 9, 18, 18);
  g.fillStyle = "#fff"; g.fillRect(x, y, 1, 1);
}
// the whirling axe: pale arcs around the chief
function drawWhirl(g, e, t) {
  const c = toScreen(e.x, e.y);
  g.save(); g.strokeStyle = "rgba(230,226,214,0.75)"; g.lineWidth = 2;
  for (let i = 0; i < 2; i++) { const a0 = t * 18 + i * Math.PI; g.beginPath(); g.ellipse(c.x, c.y - 12, 30, 22, 0, a0, a0 + 1.6); g.stroke(); }
  g.restore();
}
function drawAimLine(g, e, p) {
  g.fillStyle = "rgba(200,60,40,0.7)";
  const n = 14;
  for (let i = 1; i < n; i += 2) {
    const q = toScreen(e.x + (p.x - e.x) * i / n, e.y + (p.y - e.y) * i / n);
    g.fillRect(Math.round(q.x), Math.round(q.y - 13), 1, 1);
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
    if (s.x < 0 || s.y < 0 || s.x > N || s.y > N || s.life <= 0) { s.dead = true; continue; }
    if (s.kind !== "orb" && s.kind !== "hex" && !s.fly && isBlocked(game.room, s.x, s.y)) { s.dead = true; continue; }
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
  if (s.kind === "hex") {
    // a curse bolt: a violet ember with a dark core
    g.fillStyle = "rgba(150,70,200,0.3)"; g.fillRect(x - 3, y - 3, 7, 7);
    g.fillStyle = "#b070e0"; g.fillRect(x - 2, y - 1, 5, 3); g.fillRect(x - 1, y - 2, 3, 5);
    g.fillStyle = "#2a0a3a"; g.fillRect(x, y, 1, 1);
    if (s.big) { g.fillStyle = "rgba(220,170,255,0.6)"; g.fillRect(x - 3, y, 7, 1); g.fillRect(x, y - 3, 1, 7); }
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
  for (const f of game.fx) {
    if (f.t < 0) continue;
    const k = f.t / f.dur;
    if (BOSS_FX[f.kind]) { BOSS_FX[f.kind](g, f, k); continue; }
    if (f.kind === "slash") {
      const end = -f.arc / 2 + f.arc * Math.min(1, k * 1.8);
      const steps = 22;
      for (let i = 0; i <= steps; i++) {
        const a = -f.arc / 2 + (f.arc * i) / steps;
        if (a > end) break;
        const fade = 1 - k;
        for (const [rr, col] of [[0.95, `rgba(240,232,210,${fade * 0.9})`], [0.72, `rgba(200,180,150,${fade * 0.5})`]]) {
          const q = toScreen(f.x + Math.cos(f.a0 + a) * f.range * rr, f.y + Math.sin(f.a0 + a) * f.range * rr);
          g.fillStyle = col;
          g.fillRect(Math.round(q.x), Math.round(q.y) - 9, f.heavy ? 2 : 2, f.heavy ? 2 : 1);
        }
      }
      if (f.heavy && k > 0.4) {
        const q = toScreen(f.x + Math.cos(f.a0) * f.range, f.y + Math.sin(f.a0) * f.range);
        g.fillStyle = `rgba(230,210,170,${1 - k})`;
        const r = Math.round(3 + k * 6);
        g.fillRect(Math.round(q.x) - r, Math.round(q.y), r * 2, 1);
      }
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
  // the witch's curse sigil: a flashing violet ring with a cross, spikes come next
  hexmark(g, f, k) {
    const on = Math.floor(f.t * (10 + k * 22)) % 2 === 0;
    worldRing(g, f.x, f.y, 0.85, 44, `rgba(190,110,240,${on ? 0.9 : 0.4})`, 2);
    worldRing(g, f.x, f.y, 0.85 * k, 28, "rgba(230,190,255,0.5)");
    const q = toScreen(f.x, f.y);
    g.fillStyle = `rgba(190,110,240,${on ? 0.7 : 0.3})`;
    g.fillRect(Math.round(q.x) - 6, Math.round(q.y), 13, 1); g.fillRect(Math.round(q.x), Math.round(q.y) - 6, 1, 13);
  },
  // pale bone spikes bursting out of the floor
  spikes(g, f, k) {
    const q = toScreen(f.x, f.y), up = k < 0.25 ? k / 0.25 : 1 - (k - 0.25) / 0.75;
    for (let i = 0; i < 7; i++) {
      const ox = Math.round(Math.cos(i * 2.4) * 12), oy = Math.round(Math.sin(i * 2.4) * 7), h = Math.round((8 + (i % 3) * 4) * up);
      const x = Math.round(q.x) + ox, y = Math.round(q.y) + oy;
      g.fillStyle = "#2a2028"; g.fillRect(x - 2, y, 5, 1);
      g.fillStyle = "#d8d0c0"; g.fillRect(x - 1, y - h, 3, h);
      g.fillStyle = "#f4efe4"; g.fillRect(x, y - h - 2, 1, h);
    }
  },
  // where a skeleton is about to come up: a green sigil and trembling dirt
  gravemark(g, f, k) {
    worldRing(g, f.x, f.y, 0.55, 30, `rgba(120,230,140,${0.35 + 0.4 * Math.abs(Math.sin(f.t * 12))})`, 2);
    const q = toScreen(f.x, f.y);
    g.fillStyle = "#3a2a1c";
    for (let i = 0; i < 4; i++) g.fillRect(Math.round(q.x) - 6 + i * 4 + (Math.floor(f.t * 30 + i) % 2), Math.round(q.y) - 1, 2, 2);
  },
  // a burst of violet-grey smoke where an illusion was
  puff(g, f, k) {
    const q = toScreen(f.x, f.y);
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7, r = 4 + k * 14;
      g.fillStyle = `rgba(${i % 2 ? "150,120,170" : "90,70,110"},${0.7 * (1 - k)})`;
      const s = 3 + (i % 3);
      g.fillRect(Math.round(q.x + Math.cos(a) * r) - 1, Math.round(q.y - 14 + Math.sin(a) * r * 0.8 - k * 6), s, s);
    }
  },
  ring(g, f, k) {
    const r = f.rmax * Math.min(1, k);
    if (f.col === "violet") { worldRing(g, f.x, f.y, r, 60, `rgba(190,120,240,${0.9 * (1 - k)})`, 2); return; }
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
