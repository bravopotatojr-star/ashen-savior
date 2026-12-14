// Player, enemies, NPCs, projectiles and 3D effects.
import { THREE, R, toon, basic, LAYERS, clamp, lerp, angDiff, turnTo, input, wasPressed, sfx } from "./core.js";
import { humanoid, poseHumanoid, quadruped, poseQuad, setFlash, PROPS, witchRig, skeletonRig } from "./models.js";
import { ground, resolve, solidAt, COL, areaAt } from "./world.js"; // areaAt: AU-3 footstep floor (lane 2)

const TAU = Math.PI * 2;
const adiff = (a, b) => Math.abs(angDiff(a, b));
const yawTo = (dx, dz) => Math.atan2(dx, dz);

export const WEAPONS = {
  // heavy but decisive: slower wind-up, and every hit breaks a common enemy's swing
  gs: { arc: 2.1, range: 2.35, dmg: 2, wind: 0.2, active: 0.1, rec: 0.32, knock: 0.8, shield: 2, stagger: 0.25 },
  mace: { arc: 1.3, range: 1.9, dmg: 3, wind: 0.19, active: 0.08, rec: 0.34, knock: 1.0, shield: 3, stagger: 0.35 },
};

// ---------- looks ----------
export const LOOK = {
  hero_gs: { skin: 0xd8b49a, body: 0x5a3e2a, legs: 0x3e3028, boots: 0x2a1e16, cloak: 0x6a2a22, helmet: 0x6e6a66, armor: 0x7a5236, sleeve: 0x4a4440, weapon: "greatsword" },
  hero_mace: { skin: 0xd8b49a, body: 0x5a3e2a, legs: 0x3e3028, boots: 0x2a1e16, cloak: 0x6a2a22, helmet: 0x6e6a66, armor: 0x7a5236, sleeve: 0x4a4440, weapon: "mace" },
  bandit: { skin: 0xc89a78, body: 0x6a5238, legs: 0x4a3a2a, hair: 0x3a2a1e, sleeve: 0x5a4630, beard: 0x3a2a1e, weapon: "sword" },
  cultist: { skin: 0xb89a88, hood: 0x5a1e1e, body: 0x4a1a1a, robe: 0x3e1616, weapon: "dagger" },
  xbow: { skin: 0xc89a78, helmet: 0x6a6660, body: 0x5a5040, legs: 0x3e3a30, weapon: "crossbow" },
  gateknight: { skin: 0xc0a090, armor: 0x7a7e86, body: 0x4a4e56, legs: 0x3e4048, helmet: 0x8a8e96, visor: true, weapon: "knightmace", offhand: "towershield", bulky: true, scale: 1.3, cloak: 0x3a2e40 },
  leader: { skin: 0xe0c8b0, hair: 0xeeece4, longHair: true, robe: 0xd6d0c2, body: 0xc8c0b0, weapon: "staff" },
  owner: { skin: 0xc8a080, hood: 0x4a5a3a, body: 0x4e5a40, legs: 0x3e4432, beard: 0x5a4a3a, weapon: "stick" },
  elder: { skin: 0xd8b8a0, hair: 0xd8d4cc, beard: 0xe0dcd4, robe: 0x6a5a48, body: 0x5e5040, scale: 0.95 },
  villager_f: { skin: 0xe0b898, hair: 0x5a3a24, longHair: true, body: 0x8a6a5a, robe: 0x7a5a4a, apron: 0xc8bca0 },
  villager_m: { skin: 0xc89a78, hair: 0x4a3a2a, beard: 0x4a3a2a, body: 0x6a7a5a, legs: 0x4a4a3a },
  kid_boy: { skin: 0xe0b898, hair: 0x6a4a2a, body: 0x5a6a8a, legs: 0x4a4a5a, scale: 0.62, weapon: "stick" },
  kid_girl: { skin: 0xe8c0a0, hair: 0x8a5a2a, longHair: true, robe: 0xa86a5a, body: 0xa86a5a, scale: 0.6 },
  innkeeper: { skin: 0xd8a888, hair: 0x3a2a1e, body: 0x6a4a3a, apron: 0xd8d0c0, bulky: true },
  smith: { skin: 0xc08868, body: 0x7a6a5a, apron: 0x4a3a2a, beard: 0x2a1e16, bulky: true, sleeve: 0xc08868 },
  fisher: { skin: 0xc8946e, hair: 0x3a2e24, beard: 0x3a2e24, helmet: 0xb09858, body: 0x4e6274, sleeve: 0x5a6e7e, legs: 0x5a5040 },
  axechief: { skin: 0xc08a68, body: 0x5a4430, legs: 0x3e3022, beard: 0x1e1612, armor: 0x4e3a28, sleeve: 0x6a4e34, cloak: 0x3a3026, bulky: true, scale: 1.25, weapon: "battleaxe" },
  spearman: { skin: 0xb89a88, hood: 0x3a3a40, body: 0x34343a, robe: 0x2c2c32, sleeve: 0x48484e, weapon: "spear" },
};
const QUAD = {
  dog: { fur: 0x6a625a, dark: 0x2a2420, size: 0.62, pointyEars: true, tail: 0.35 },
  bear: { fur: 0x5a4030, dark: 0x1e1410, size: 1.9, hump: true, tail: 0.1 },
  wolf: { fur: 0xe6eaee, dark: 0x4a5462, size: 2.15, pointyEars: true, tail: 0.6, mane: true, eyeGlow: 0x8fd4ff },
};

export function makeRig(look) {
  if (QUAD[look]) return quadruped(QUAD[look]);
  if (look === "witch" || look === "witchclone") return witchRig(look === "witchclone");
  if (look === "skeleton" || look === "skeleton_helm") return skeletonRig({ helmet: look === "skeleton_helm" });
  return humanoid(LOOK[look]);
}
function addRig(e, look) {
  e.rig = makeRig(look);
  R.scene.add(e.rig.root);
  if (!e.rig.noShadow) e.rig.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  placeRig(e);
}
export function placeRig(e) {
  e.y = ground(e.x, e.z);
  e.rig.root.position.set(e.x, e.y + (e.lift || 0), e.z);
  e.rig.root.rotation.y = e.yaw;
}
export function removeRig(e) { if (e.rig) R.scene.remove(e.rig.root); if (e.aimLine) R.scene.remove(e.aimLine); if (e.marks || e.beam || e.glow) { clearMarks(e); clearBeam(e); } }

function setState(e, s) { e.state = s; e.t = 0; }
export function move(e, dx, dz) {
  const ox = e.x, oz = e.z;
  e.x += dx; e.z += dz;
  e.bumped = false; e.hitArena = false;
  resolve(e);
  const want = Math.hypot(dx, dz), got = Math.hypot(e.x - ox, e.z - oz);
  return !(want > 1e-4 && got < want * 0.35);
}

// ---------- player ----------
export function makePlayer(x, z, weapon, yaw = Math.PI) {
  const p = { kind: "player", x, z, y: 0, yaw, r: 0.4, state: "idle", t: 0, iframes: 0, flash: 0, knock: null, carrying: null, hitDone: false, useArena: true, speedK: 0, weapon };
  addRig(p, "hero_" + (weapon || "gs")); // unarmed: the gs rig with its blade hidden
  const sh = PROPS.bigshield().obj;
  sh.scale.setScalar(0.85);
  sh.rotation.set(-1.5, 0, 0);
  sh.position.set(0.05, -0.1, 0.15);
  sh.visible = false;
  p.rig.armL.userData.hand.add(sh);
  p.shieldMesh = sh;
  return p;
}
function startRoll(p, wdir) {
  if (wdir) p.yaw = yawTo(wdir.x, wdir.z);
  p.rollYaw = p.yaw;
  p.buffer = false; p.combo = -1; // a press buffered before the roll must not fire after it
  setState(p, "roll");
  p.iframes = Math.max(p.iframes, 0.34);
  sfx("swing", 0.25, 0.6); sfx("hero_eff_roll", 0.45); // AU-3 (lane 2, V1 D-208 pattern): the roll breath
}
// ---- AU-3 / AU-1 sound wiring (code lane 2, same tables as V1 actors.js D-208): species cries, falls, floor footsteps ----
const CRY = { bear: { roar: "bear_bellow", huff: "bear_huff", pain: "bear_moan" }, wolf: { roar: "wolf_snarl", huff: "wolf_growl", pain: "wolf_yelp", howl: "wolf_howl" },
  dog: { roar: "dog_snarl", huff: "dog_bark", pain: "dog_whine" }, axechief: { roar: "chief_war_cry", huff: "chief_grunt", pain: "chief_grunt" }, witch: { roar: "witch_shriek", huff: "witch_chant", pain: "witch_shriek" } };
const BEASTS = new Set(["dog", "bear", "wolf"]);
export function cry(e, kind = "roar", vol = 1, rate = 1) { const c = CRY[e.type] && CRY[e.type][kind]; if (c) sfx(c, vol); else if (kind === "roar") sfx("roar", vol, rate); }
export function fallSfx(e, vol = 0.8) { if (BEASTS.has(e.type)) { sfx("beast_fall", vol); cry(e, "pain", vol * 0.7); } else { sfx("human_fall", vol); if (CRY[e.type]) cry(e, "pain", vol * 0.6); } }
// V2 has no room floors: the area decides (the open field and the forest are grass, the village road dirt, ruins / monastery / tomb / plaza stone)
const STEP_AREA = { field: "grass", forest: "grass", village: "dirt", ruins: "stone", mon: "stone", tomb: "stone", plaza: "stone" };
let stepK = 0;
function stepSfx(p) { const f = STEP_AREA[areaAt(p.x, p.z)] || "dirt"; stepK = (stepK + 1 + Math.floor(Math.random() * 2)) % 3; sfx(`step_${f}_${stepK + 1}`, 0.24); } // core sfx() adds the +-3 % pitch
function autoAim(game, p, w, wdir) {
  if (game.lock && !game.lock.dead) { p.yaw = yawTo(game.lock.x - p.x, game.lock.z - p.z); return; }
  const base = wdir ? yawTo(wdir.x, wdir.z) : p.yaw;
  let best = null, bd = 1e9;
  for (const e of game.enemies) {
    if (e.dead || e.intangible || e.state === "dying" || e.state === "down") continue;
    const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
    if (d > w.range + e.r + 1.6) continue;
    if (adiff(yawTo(dx, dz), base) > 1.1) continue;
    if (d < bd) { bd = d; best = e; }
  }
  p.yaw = best ? yawTo(best.x - p.x, best.z - p.z) : base;
}
export function updatePlayer(game, dt) {
  const p = game.player, st = game.state, w = WEAPONS[st.weapon];
  p.t += dt;
  p.iframes = Math.max(0, p.iframes - dt);
  p.flash = Math.max(0, p.flash - dt);
  p.moving = 0;
  if (p.state === "dead") return;
  if (p.knock) {
    move(p, p.knock.x * dt, p.knock.z * dt);
    const k = Math.pow(0.0005, dt);
    p.knock.x *= k; p.knock.z *= k;
    if (Math.hypot(p.knock.x, p.knock.z) < 0.3) p.knock = null;
  }
  const mv = input.move;
  let wdir = null;
  if (mv.x || mv.y) {
    const cy = game.cam.yaw;
    const wx = -Math.sin(cy) * mv.y + Math.cos(cy) * mv.x, wz = -Math.cos(cy) * mv.y - Math.sin(cy) * mv.x;
    const m = Math.hypot(wx, wz);
    if (m > 0.05) wdir = { x: wx / m, z: wz / m, m: Math.min(1, m) };
  }
  if (p.state === "roll") {
    const k = 1 - (p.t / 0.4) * 0.55;
    move(p, Math.sin(p.rollYaw) * 11 * k * dt, Math.cos(p.rollYaw) * 11 * k * dt);
    if (p.t >= 0.4) setState(p, "idle");
    return;
  }
  if (p.state === "attack") {
    if (p.t >= w.wind && !p.hitDone) { p.hitDone = true; playerStrike(game, w); }
    if (p.t < w.wind + w.active) move(p, Math.sin(p.yaw) * 2.4 * dt, Math.cos(p.yaw) * 2.4 * dt);
    const after = p.t >= w.wind + w.active;
    if (after && wasPressed("roll")) { startRoll(p, wdir); return; }
    if (after && p.t >= w.wind + w.active + 0.1 && (wasPressed("attack") || p.buffer)) { p.buffer = false; beginAttack(game, p, w, wdir); return; }
    if (wasPressed("attack")) p.buffer = true;
    if (p.t >= w.wind + w.active + w.rec) { setState(p, "idle"); p.combo = -1; p.buffer = false; }
    return;
  }
  if (p.state === "hurt") { if (p.t > 0.25) setState(p, "idle"); return; }
  const speed = (p.carrying ? 0.55 : 1) * (p.castSlow || 1) * 5.4; // castSlow: the summon (cheolmissile.js) walks at half speed
  const locked = game.lock && !game.lock.dead;
  if (wdir) {
    const want = locked ? yawTo(game.lock.x - p.x, game.lock.z - p.z) : yawTo(wdir.x, wdir.z);
    p.yaw = turnTo(p.yaw, want, 13 * dt);
    move(p, wdir.x * speed * wdir.m * dt, wdir.z * speed * wdir.m * dt);
    p.moving = wdir.m * (p.carrying ? 0.6 : 1);
  } else if (locked) p.yaw = turnTo(p.yaw, yawTo(game.lock.x - p.x, game.lock.z - p.z), 10 * dt);
  if (p.carrying) return;
  if (!st.weapon) { if (wasPressed("roll")) startRoll(p, wdir); return; }
  if (wasPressed("attack")) { p.combo = -1; beginAttack(game, p, w, wdir); }
  else if (wasPressed("roll")) startRoll(p, wdir);
}
function beginAttack(game, p, w, wdir) {
  autoAim(game, p, w, wdir);
  setState(p, "attack");
  p.hitDone = false;
  p.combo = ((p.combo ?? -1) + 1) % 3; // 0, 1, then 2 = the finisher
  if (game.state.weapon === "mace") sfx("swing_mace", 0.7, p.combo === 2 ? 0.85 : 1); else sfx("swing", 0.7, p.combo === 2 ? 0.8 : 1); // AU-1 swing_mace (lane 2)
  if (p.combo === 2) sfx("hero_eff_atk", 0.5); // AU-3: the finisher effort
}
function playerStrike(game, w) {
  const p = game.player;
  const fin = p.combo === 2;
  const dmg = Math.round((w.dmg + game.state.smith) * (fin ? 1.5 : 1));
  if (fin) w = { ...w, knock: w.knock * 2, finisher: true };
  slashFx(game, p, w);
  for (const e of game.enemies) {
    if (e.dead || e.intangible || e.state === "dying") continue;
    const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
    if (d > w.range + e.r) continue;
    if (d > 0.5 && adiff(yawTo(dx, dz), p.yaw) > w.arc / 2) continue;
    damageEnemy(game, e, dmg, { x: dx / (d || 1), z: dz / (d || 1) }, w);
  }
}
export function damageEnemy(game, e, dmg, dir, w) {
  // the verdict is asked outright (content.js decideFate); a spared one stays spared
  if (e.state === "kneel") { if (e.cultist && e.t > 0.7 && game.state.cult[e.cultist] === "kneel" && !game.scripting) game.finishCultist(e); return; }
  if (e.state === "down" || e.invuln > 0) return;
  e.provoked = true;
  // the knight lowers the shield while recovering from a slam or a bash
  if (e.type === "gateknight" && e.shieldHp > 0 && e.state !== "rec") {
    const toP = yawTo(-dir.x, -dir.z);
    if (adiff(toP, e.shieldAng) < 1.3) {
      e.shieldHp -= w.shield;
      e.invuln = 0.15;
      sfx("clang", 0.9, e.shieldHp <= 0 ? 0.7 : 1);
      spark(game, e.x - dir.x * 0.7, e.y + 1.3, e.z - dir.z * 0.7, 7, 0xf0e0b0);
      game.shake(0.12, 0.12);
      game.player.knock = { x: -dir.x * 5.5, z: -dir.z * 5.5 };
      game.hitstop(0.06);
      if (e.shieldHp <= 0) {
        e.shieldHp = 0;
        e.speed = 2.6;
        if (e.rig.offhand) e.rig.offhand.visible = false;
        spark(game, e.x, e.y + 1.3, e.z, 18, 0xc8ccd4);
        game.shake(0.3, 0.3);
        ringFx(game, e.x, e.z, 0xb4bac4, 3.5);
        shardFx(game, e);
      }
      return;
    }
  }
  e.hp -= dmg;
  if (e.ai === "witch") e.wasHit = true; // striking the real witch breaks her illusions
  e.flash = 0.12;
  e.invuln = 0.18;
  sfx("hit", 0.9);
  spark(game, e.x, e.y + 1.0 * (e.h || 1), e.z, 5, 0x8a2418);
  game.hitstop(w.finisher ? 0.09 : 0.06);
  game.shake(w.finisher ? 0.15 : 0.07, 0.08);
  const kb = (w.knock * 9) / (e.mass || 1);
  e.kb = { x: dir.x * kb, z: dir.z * kb };
  if (w.stagger) e.stun = Math.max(e.stun || 0, e.boss ? w.stagger * 0.4 : w.stagger);
  // a hit breaks a common enemy's wind-up instead of trading blows
  if (!e.boss && (e.state === "wind" || e.state === "aim")) { setState(e, e.ai === "xbow" ? "move" : "rec"); e.cool = Math.max(e.cool, 0.6); }
  if (e.hp <= 0) game.enemyDown(e);
}

const _q = new THREE.Vector3();
export function animatePlayer(game, dt) {
  const p = game.player, st = game.state, w = WEAPONS[st.weapon], rig = p.rig;
  const pose = { t: game.time, move: p.moving, held: st.weapon === "gs" && !p.carrying, twoHand: st.weapon === "gs", attack: -1, wind: 0, roll: -1, overhead: -1 };
  if (p.state === "attack" && w) {
    // a real swing: wind the blade back, whip it around through the hit, then follow through
    const type = Math.max(0, p.combo || 0) % 3;
    if (p.t < w.wind) pose.slash = { type, wind: p.t / w.wind, k: -1 };
    else pose.slash = { type, wind: 1, k: Math.min(1, (p.t - w.wind) / (w.active + w.rec * 0.45)) };
    pose.held = false;
  }
  if (p.state === "roll") pose.roll = p.t / 0.4;
  if (p.carrying) pose.guard = true;
  if (p.state === "hurt") pose.flinch = Math.sin(p.t * 30) * 0.3;
  if (p.state === "dead") pose.lie = true;
  poseHumanoid(rig, pose, dt);
  { // AU-3 (lane 2): a footfall each time the stride swing crosses the middle (sin(phase) = 0, twice a loop)
    const foot = Math.floor(rig.phase / Math.PI);
    if (p._foot != null && foot !== p._foot && p.state !== "roll" && p.moving > 0.05) stepSfx(p);
    p._foot = foot;
  }
  p.shieldMesh.visible = !!p.carrying;
  if (rig.weapon) rig.weapon.visible = !!st.weapon;
  placeRig(p);
  const blink = p.iframes > 0 && p.state !== "roll" && p.state !== "dead" && Math.floor(p.iframes * 20) % 2 === 0;
  rig.root.visible = !blink;
  setFlash(rig, 1, 0.9, 0.8, p.flash > 0 ? 0.9 : 0);
}

// ---------- enemies ----------
const U = 1.6;
const DEF = {
  bandit: { look: "bandit", hp: 4, r: 0.42, speed: 1.9 * U, ai: "melee", dmg: 1, wind: 0.45, reach: 1.15 * U, cd: 1.0, exp: 3, mass: 1 },
  cultist: { look: "cultist", hp: 6, r: 0.42, speed: 2.2 * U, ai: "melee", dmg: 1, wind: 0.36, reach: 1.15 * U, cd: 0.8, exp: 6, mass: 1 },
  dog: { look: "dog", hp: 3, r: 0.4, speed: 3.0 * U, ai: "dog", dmg: 1, exp: 2, mass: 0.7, h: 0.6 },
  xbow: { look: "xbow", hp: 3, r: 0.42, speed: 1.6 * U, ai: "xbow", dmg: 1, exp: 4, mass: 1 },
  gateknight: { look: "gateknight", hp: 16, r: 0.62, speed: 1.1 * U, ai: "knight", dmg: 2, exp: 0, mass: 4, boss: true, name: "문지기 기사", h: 1.3 },
  bear: { look: "bear", hp: 26, r: 0.95, speed: 2.2 * U, ai: "bear", dmg: 2, exp: 8, mass: 5, boss: true, name: "숯숲의 곰", h: 1.4 },
  // the legendary white wolf behind the hut: the bear's moves, about twice the bear
  wolf: { look: "wolf", hp: 52, r: 1.0, speed: 3.4 * U, ai: "bear", dmg: 2, exp: 20, mass: 5, boss: true, name: "전설의 흰 늑대", h: 1.5, dmgMul: 1.7, chargeSpd: 14, cdMul: 0.65 },
  // the forest mid-boss: a bandit chief with a double-bladed axe
  axechief: { look: "axechief", hp: 18, r: 0.6, speed: 1.75 * U, ai: "axe", dmg: 2, exp: 12, mass: 3, boss: true, name: "산적 두목", h: 1.25 },
  // cult spearmen: long reach, a lunging thrust
  spearman: { look: "spearman", hp: 6, r: 0.42, speed: 1.8 * U, ai: "spear", dmg: 1, wind: 0.55, reach: 2.1 * 1.15 * U, cd: 1.3, exp: 5, mass: 1 },
  leader: { look: "leader", hp: 18, r: 0.42, speed: 1.4 * U, ai: "leader", dmg: 1, exp: 0, mass: 2, boss: true, name: "흰 머리의 우두머리" },
  // the tomb witch (a cultist: she kneels at the end): copies of herself, raised skeletons, cursed volleys, a ground circle
  witch: { look: "witch", hp: 34, r: 0.5, speed: 1.4 * U, ai: "witch", dmg: 1, exp: 0, mass: 2.5, boss: true, name: "무덤의 마녀", h: 1.15 },
  // her illusions: they drift and shoot like her, and burst into ash at the first hit
  witchclone: { look: "witchclone", hp: 1, r: 0.5, speed: 1.4 * U, ai: "clone", dmg: 1, exp: 0, mass: 2.5, h: 1.15 },
  // raised dead: slow, brittle swordsmen
  skeleton: { look: "skeleton", hp: 3, r: 0.4, speed: 1.55 * U, ai: "skel", dmg: 1, wind: 0.55, reach: 1.15 * U, cd: 1.1, exp: 2, mass: 0.8 },
};
export function makeEnemy(type, x, z, extra = {}) {
  const d = DEF[type];
  const hp = extra.hp ?? d.hp;
  const e = {
    kind: "enemy", type, ...d, maxHp: hp, x, z, y: 0, yaw: Math.random() * TAU, state: "idle", t: 0, cool: 0.6 + Math.random() * 0.8,
    flash: 0, invuln: 0, kb: null, stun: 0, strafe: Math.random() < 0.5 ? 1 : -1, home: { x, z },
    ...extra, hp,
  };
  addRig(e, extra.look || d.look);
  if (e.state === "kneel" && e.rig.kind === "human") poseHumanoid(e.rig, { t: 0, kneel: true }, 0);
  return e;
}

const WINDUP = { melee: ["wind"], dog: ["wind"], xbow: ["aim"], knight: ["slam"], bear: ["swipe"], axe: ["chop", "spinwind"], spear: ["wind"], leader: ["cast", "staff", "storm", "beam"], witch: ["volley", "circle", "summon", "clone", "staff", "bolt"], clone: ["bolt"], skel: ["wind"] };
// at most two common enemies wind up at once; the rest circle and wait their turn
function attackers(game) { return game.enemies.filter((e) => !e.boss && !e.dead && (e.state === "wind" || e.state === "lunge")).length; }
// seconds left before a telegraphed attack lands
function windLeft(e) {
  const T = { chop: 0.65, spinwind: 0.7, wind: e.ai === "dog" ? 0.4 : e.wind, aim: 0.65, slam: 0.75, swipe: 0.55, bash: 0.55, charge: 0.7, roar: 0.6, storm: 0.8, beam: 1.0, staff: 0.5, volley: 0.8, circle: 1.1, summon: 1.2, clone: 0.45, bolt: 0.6 };
  return T[e.state] != null ? T[e.state] - e.t : 1;
}
function isWindup(e) {
  if ((WINDUP[e.ai] || []).includes(e.state)) return true;
  if ((e.state === "bash" && e.t < 0.55) || (e.state === "charge" && e.t < 0.7) || (e.state === "roar" && e.t < 0.6)) return true;
  return false;
}
export function updateEnemy(game, e, dt) {
  e.t += dt;
  e.flash = Math.max(0, e.flash - dt);
  e.invuln = Math.max(0, e.invuln - dt);
  e.cool -= dt;
  if (e.kb) {
    move(e, e.kb.x * dt, e.kb.z * dt);
    const k = Math.pow(0.002, dt);
    e.kb.x *= k; e.kb.z *= k;
    if (Math.hypot(e.kb.x, e.kb.z) < 0.25) e.kb = null;
  }
  e.moving = 0;
  if (e.state === "dying") { if (e.t > 0.7) e.dead = true; return; }
  if (e.state === "kneel" || e.state === "down") return;
  if (e.frozen) return;
  if (e.stun > 0) { e.stun -= dt; return; }
  // leash for roaming enemies
  if (!e.useArena && e.state !== "idle" && !e.returning && Math.hypot(e.x - e.home.x, e.z - e.home.z) > 30) e.returning = true;
  if (e.returning) {
    const dx = e.home.x - e.x, dz = e.home.z - e.z, d = Math.hypot(dx, dz);
    e.yaw = turnTo(e.yaw, yawTo(dx, dz), 8 * dt);
    move(e, (dx / d) * e.speed * dt, (dz / d) * e.speed * dt);
    e.moving = 1;
    if (d < 2) { e.returning = false; setState(e, "idle"); e.hp = Math.min(e.maxHp, e.hp + 2); }
    return;
  }
  AI[e.ai](game, e, dt);
}
function toPlayer(game, e) {
  const p = game.player;
  const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz);
  return { d, dir: d > 1e-5 ? { x: dx / d, z: dz / d } : { x: 0, z: 1 }, a: yawTo(dx, dz) };
}
const SEE = 11;
const AI = {
  melee(game, e, dt) {
    const { d, dir, a } = toPlayer(game, e);
    if (e.state === "idle") { if (d < SEE || e.provoked) setState(e, "chase"); else return; }
    if (e.state === "chase") {
      e.yaw = turnTo(e.yaw, a, 9 * dt);
      if (d > 1.3) { move(e, dir.x * e.speed * dt, dir.z * e.speed * dt); e.moving = 1; }
      if (d < 1.7 && e.cool <= 0 && attackers(game) < 2) setState(e, "wind");
      else if (d < 2.6) { move(e, -dir.z * e.strafe * 2 * dt, dir.x * e.strafe * 2 * dt); e.moving = 0.5; }
    } else if (e.state === "wind") {
      e.yaw = turnTo(e.yaw, a, 6 * dt);
      if (e.t >= e.wind) {
        if (d < e.reach + 0.2 && adiff(a, e.yaw) < 1.2) game.hurtPlayer(e.dmg, e);
        e.kb = { x: Math.sin(e.yaw) * 4, z: Math.cos(e.yaw) * 4 };
        setState(e, "rec");
        e.cool = e.cd;
      }
    } else if (e.state === "rec") { if (e.t > 0.4) setState(e, "chase"); }
  },
  dog(game, e, dt) {
    const { d, dir, a } = toPlayer(game, e);
    if (e.cower) {
      e.cowering = true;
      e.yaw = turnTo(e.yaw, a, 4 * dt);
      if (d < 2.7 || e.provoked) { e.cower = false; e.cowering = false; setState(e, "chase"); }
      return;
    }
    if (e.state === "idle") { if (d < SEE || e.provoked) setState(e, "chase"); else return; }
    if (e.state === "chase") {
      e.yaw = turnTo(e.yaw, a, 10 * dt);
      if (d > 1.6) { move(e, dir.x * e.speed * dt, dir.z * e.speed * dt); e.moving = 1; }
      if (d < 2.9 && e.cool <= 0 && attackers(game) < 2) { setState(e, "wind"); }
    } else if (e.state === "wind") {
      e.yaw = turnTo(e.yaw, a, 10 * dt);
      e.ldir = dir;
      if (e.t >= 0.4) { setState(e, "lunge"); e.hitDone = false; }
    } else if (e.state === "lunge") {
      move(e, e.ldir.x * 11 * dt, e.ldir.z * 11 * dt);
      e.moving = 1;
      if (!e.hitDone && d < e.r + 0.6) e.hitDone = game.hurtPlayer(1, e);
      if (e.t > 0.24) { setState(e, "rec"); e.cool = 1.1; }
    } else if (e.state === "rec") { if (e.t > 0.5) setState(e, "chase"); }
  },
  xbow(game, e, dt) {
    const { d, dir, a } = toPlayer(game, e);
    if (e.state === "idle") { if (d < 13 || e.provoked) setState(e, "move"); else return; }
    e.yaw = turnTo(e.yaw, a, 8 * dt);
    if (e.state === "move") {
      let mx = 0, mz = 0;
      if (d < 4.2) { mx = -dir.x; mz = -dir.z; } else if (d > 8) { mx = dir.x; mz = dir.z; } else { mx = -dir.z * e.strafe * 0.6; mz = dir.x * e.strafe * 0.6; }
      if (mx || mz) { if (!move(e, mx * e.speed * dt, mz * e.speed * dt)) e.strafe *= -1; e.moving = 0.7; }
      if (e.cool <= 0 && d < 12) setState(e, "aim");
    } else if (e.state === "aim") {
      if (e.t >= 0.65) {
        shoot(game, "bolt", e.x + dir.x * 0.5, e.y + 1.25, e.z + dir.z * 0.5, dir.x * 10, dir.z * 10, 1, 2);
        sfx("bolt", 0.7);
        e.cool = 2.2;
        if (Math.random() < 0.4) e.strafe *= -1;
        setState(e, "move");
      }
    }
  },
  knight(game, e, dt) {
    const { d, dir, a } = toPlayer(game, e);
    if (e.shieldAng == null) e.shieldAng = a;
    if (e.shieldHp > 0 && e.state !== "slam" && !(e.state === "bash" && e.t >= 0.55)) e.shieldAng = turnTo(e.shieldAng, a, 2.0 * dt);
    if (e.state === "idle") setState(e, "walk");
    if (e.state === "walk") {
      e.yaw = e.shieldHp > 0 ? e.shieldAng : turnTo(e.yaw, a, 4 * dt);
      if (d > 2.0) { move(e, dir.x * e.speed * dt, dir.z * e.speed * dt); e.moving = 0.6; }
      if (e.cool <= 0) {
        if (d < 2.9) setState(e, "slam");
        else if (d > 4.2) { e.bdir = dir; e.hitDone = false; setState(e, "bash"); }
      }
    } else if (e.state === "slam") {
      if (e.t >= 0.75 && !e.slammed) {
        e.slammed = true;
        if (d < 2.8 && adiff(a, e.yaw) < 1.2) game.hurtPlayer(2, e);
        game.shake(0.3, 0.2);
        sfx("clang", 0.5, 0.55);
        ringFx(game, e.x + Math.sin(e.yaw) * 1.5, e.z + Math.cos(e.yaw) * 1.5, 0xa08c78, 2.6);
      }
      if (e.t >= 0.95) { e.slammed = false; e.cool = e.shieldHp > 0 ? 1.5 : 0.9; setState(e, "rec"); }
    } else if (e.state === "bash") {
      if (e.t < 0.55) { e.bdir = dir; e.yaw = turnTo(e.yaw, a, 6 * dt); e.shieldAng = e.yaw; }
      else {
        const ok = move(e, e.bdir.x * 8.8 * dt, e.bdir.z * 8.8 * dt);
        e.moving = 1;
        if (!e.hitDone && d < e.r + 0.7) e.hitDone = game.hurtPlayer(2, e);
        if (!ok || e.hitArena || e.t > 1.15) {
          if (!ok || e.hitArena) { game.shake(0.3, 0.2); e.stun = 1.0; } // hit the wall: an opening
          e.cool = e.shieldHp > 0 ? 1.7 : 1.0;
          setState(e, "rec");
        }
      }
    } else if (e.state === "rec") { if (e.t > (e.shieldHp > 0 ? 0.9 : 0.55)) setState(e, "walk"); }
  },
  bear(game, e, dt) {
    const { d, dir, a } = toPlayer(game, e);
    e.roarCool = (e.roarCool ?? 3) - dt;
    // the shockwave ring: hurts once, where its edge passes the player (a roll's i-frames dodge it)
    if (e.wave) {
      const w = e.wave, p = game.player;
      w.t += dt;
      const r = 0.3 + 5 * Math.min(1, w.t / 0.5);
      if (!w.hit && e.state !== "wait" && e.state !== "flee" && p.state !== "roll" && Math.abs(Math.hypot(p.x - w.x, p.z - w.z) - r) < 0.7) w.hit = game.hurtPlayer(Math.round(2 * (e.dmgMul || 1)), w);
      if (w.t >= 0.5) e.wave = null;
    }
    if (e.state === "idle") setState(e, e.type === "wolf" ? "prowl" : "flee");
    const M = e.dmgMul || 1, CD = e.cdMul || 1;
    if (e.state === "flee") {
      e.t2 = (e.t2 || 0) - dt;
      if (!e.fyaw || e.t2 <= 0) { e.fyaw = yawTo(-dir.x, -dir.z) + (Math.random() - 0.5) * 1.6; e.t2 = 0.7 + Math.random() * 0.7; }
      e.yaw = turnTo(e.yaw, e.fyaw, 6 * dt);
      if (!move(e, Math.sin(e.yaw) * 4.8 * dt, Math.cos(e.yaw) * 4.8 * dt) || e.hitArena) e.t2 = 0;
      e.moving = 1;
    } else if (e.state === "prowl") {
      e.yaw = turnTo(e.yaw, a, 5 * dt);
      if (d > 2.4) { move(e, dir.x * e.speed * dt, dir.z * e.speed * dt); e.moving = 0.8; }
      if (e.cool <= 0) {
        // mid range, not twice in a row: rear up and slam out a shockwave
        if (d >= 2.8 && d < 6.5 && e.roarCool <= 0 && e.last !== "roar") { e.last = "roar"; e.roarCool = 6; setState(e, "roar"); cry(e, "huff", 0.5, 0.8); } // AU-3: the rear-up huff
        else if (d < 3.0) { e.last = "swipe"; setState(e, "swipe"); }
        else if (d > 4.0) { e.last = "charge"; e.bdir = dir; e.hitDone = false; setState(e, "charge"); cry(e, "roar", 0.55, 1.15); } // AU-3 species voice (lane 2)
      }
    } else if (e.state === "roar") {
      if (e.t < 0.45) e.yaw = turnTo(e.yaw, a, 4 * dt);
      if (e.t >= 0.6 && !e.wave) {
        // slam: a ring of force runs out along the ground to ~5 m
        e.wave = { x: e.x + Math.sin(e.yaw) * 1.2, z: e.z + Math.cos(e.yaw) * 1.2, t: 0, hit: false };
        cry(e, "roar", 0.9, 0.85);
        game.shake(0.45, 0.35);
        ringFx(game, e.wave.x, e.wave.z, 0xe0d0b0, 5, 0.5);
        ringFx(game, e.wave.x, e.wave.z, 0x8a7a68, 3.2, 0.5);
      }
      if (e.t >= 1.3) { e.cool = 1.3 * CD; setState(e, "rec"); }
    } else if (e.state === "swipe") {
      e.yaw = turnTo(e.yaw, a, 3 * dt);
      if (e.t >= 0.55 && !e.swiped) {
        e.swiped = true;
        if (d < 3.0 && adiff(a, e.yaw) < 1.4) game.hurtPlayer(Math.round(3 * M), e); // +1 over the old 2: the bear hits ~20% harder
        game.shake(0.2, 0.15);
        ringFx(game, e.x + Math.sin(e.yaw) * 1.8, e.z + Math.cos(e.yaw) * 1.8, 0x8a7a68, 2.0);
      }
      if (e.t >= 0.75) { e.swiped = false; e.cool = 1.1 * CD; setState(e, "rec"); }
    } else if (e.state === "charge") {
      if (e.t < 0.7) { e.bdir = dir; e.yaw = turnTo(e.yaw, a, 6 * dt); }
      else {
        const cs = e.chargeSpd || 10.4, ok = move(e, e.bdir.x * cs * dt, e.bdir.z * cs * dt);
        e.moving = 1.3;
        if (!e.hitDone && d < e.r + 0.7) e.hitDone = game.hurtPlayer(Math.round(2 * M), e);
        if (!ok || e.hitArena || e.t > 1.5) {
          if (!ok || e.hitArena) { game.shake(0.35, 0.25); e.stun = 0.5; }
          e.cool = 1.4 * CD;
          setState(e, "rec");
        }
      }
    } else if (e.state === "rec") { if (e.t > 0.7 * CD) setState(e, "prowl"); }
  },
  // the axe chief: an overhead chop straight ahead, or a whirling spin that follows the hero
  axe(game, e, dt) {
    const { d, dir, a } = toPlayer(game, e);
    if (e.state === "idle") { if (d < SEE || e.provoked) setState(e, "chase"); else return; }
    if (e.state === "chase") {
      e.yaw = turnTo(e.yaw, a, 6 * dt);
      if (d > 2.0) { move(e, dir.x * e.speed * dt, dir.z * e.speed * dt); e.moving = 0.8; }
      if (e.cool <= 0) {
        if (d < 2.8 && e.last !== "chop") { e.last = "chop"; e.chopped = false; setState(e, "chop"); sfx("swing", 0.35, 0.6); }
        else if (d < 6) { e.last = "spin"; e.hitDone = false; setState(e, "spinwind"); cry(e, "roar", 0.45, 1.4); }
      }
    } else if (e.state === "chop") {
      if (e.t < 0.45) e.yaw = turnTo(e.yaw, a, 5 * dt);
      if (e.t >= 0.65 && !e.chopped) {
        e.chopped = true;
        const hx = e.x + Math.sin(e.yaw) * 1.9, hz = e.z + Math.cos(e.yaw) * 1.9;
        if (Math.hypot(game.player.x - hx, game.player.z - hz) < 1.7) game.hurtPlayer(e.dmg + 1, e);
        game.shake(0.3, 0.25); sfx("clang", 0.6, 0.6);
        ringFx(game, hx, hz, 0xb0a490, 2.2);
      }
      if (e.t >= 0.95) { e.cool = 1.0; setState(e, "rec"); }
    } else if (e.state === "spinwind") {
      e.yaw = turnTo(e.yaw, a, 6 * dt);
      if (e.t >= 0.7) { setState(e, "spin"); e.hitDone = false; }
    } else if (e.state === "spin") {
      // whirls toward the hero for a second; touching the blades hurts once
      move(e, dir.x * 4.2 * dt, dir.z * 4.2 * dt);
      e.moving = 0.4;
      e.yaw += dt * 18;
      if (Math.floor(e.t * 7) !== Math.floor((e.t - dt) * 7)) sfx("swing", 0.3, 0.8 + Math.random() * 0.3);
      if (!e.hitDone && d < 2.4) e.hitDone = game.hurtPlayer(e.dmg, e);
      if (e.t >= 1.1) { e.cool = 1.3; e.stun = 0.35; setState(e, "rec"); }
    } else if (e.state === "rec") { if (e.t > 0.6) setState(e, "chase"); }
  },
  // spearmen keep the hero at the spear's length and thrust forward along their facing
  spear(game, e, dt) {
    const { d, dir, a } = toPlayer(game, e);
    if (e.state === "idle") { if (d < SEE || e.provoked) setState(e, "chase"); else return; }
    if (e.state === "chase") {
      e.yaw = turnTo(e.yaw, a, 8 * dt);
      if (d > 3.0) { move(e, dir.x * e.speed * dt, dir.z * e.speed * dt); e.moving = 1; }
      else if (d < 2.0) { move(e, -dir.x * e.speed * 0.7 * dt, -dir.z * e.speed * 0.7 * dt); e.moving = 0.6; }
      else { move(e, -dir.z * e.strafe * 1.8 * dt, dir.x * e.strafe * 1.8 * dt); e.moving = 0.5; }
      if (d < 3.4 && e.cool <= 0 && attackers(game) < 2) setState(e, "wind");
    } else if (e.state === "wind") {
      if (e.t < e.wind - 0.15) e.yaw = turnTo(e.yaw, a, 8 * dt);
      if (e.t >= e.wind) { setState(e, "thrust"); e.hitDone = false; sfx("swing", 0.4, 1.3); }
    } else if (e.state === "thrust") {
      const fx = Math.sin(e.yaw), fz = Math.cos(e.yaw);
      move(e, fx * 8 * dt, fz * 8 * dt);
      e.moving = 1;
      const p = game.player, along = (p.x - e.x) * fx + (p.z - e.z) * fz, side = Math.abs((p.x - e.x) * fz - (p.z - e.z) * fx);
      if (!e.hitDone && along > 0 && along < e.reach && side < 0.75) e.hitDone = game.hurtPlayer(e.dmg, e);
      if (e.t > 0.18) { setState(e, "rec"); e.cool = e.cd; }
    } else if (e.state === "rec") { if (e.t > 0.45) setState(e, "chase"); }
  },
  leader(game, e, dt) {
    const { d, dir, a } = toPlayer(game, e);
    if (!(e.state === "beam" && e.t >= 0.7)) e.yaw = turnTo(e.yaw, a, e.state === "beam" ? 3 * dt : 8 * dt);
    if (e.state === "idle") { e.casts = 0; setState(e, "float"); }
    if (e.state === "float") {
      const want = d < 4.2 ? -1 : d > 6.4 ? 1 : 0;
      const mx = dir.x * want * 2.2 - dir.z * 1.0 * e.strafe, mz = dir.z * want * 2.2 + dir.x * 1.0 * e.strafe;
      if (!move(e, mx * dt, mz * dt) || e.hitArena) e.strafe *= -1;
      e.moving = 0.3;
      // close: the staff; otherwise the ranged rotation, so orbs, lightning and the beam all come round
      if (e.cool <= 0) {
        if (e.force) { setState(e, e.force); e.force = null; }
        else if (d < 2.1) setState(e, "staff");
        else setState(e, LEADER_SEQ[(e.seq = ((e.seq ?? -1) + 1)) % LEADER_SEQ.length]);
      }
    } else if (e.state === "cast") {
      if (e.t >= 0.7) {
        const n = e.hp < e.maxHp / 2 ? 7 : 5;
        for (let k = 0; k < n; k++) {
          const aa = a + (k - (n - 1) / 2) * 0.3;
          shoot(game, "orb", e.x, e.y + 1.3, e.z, Math.sin(aa) * 4.5, Math.cos(aa) * 4.5, 1, 4);
        }
        sfx("bolt", 0.5, 0.55);
        e.casts++;
        e.cool = 1.3;
        setState(e, e.casts % 2 === 0 ? "vanish" : "float");
      }
    } else if (e.state === "storm") {
      // three marked spots flicker, then lightning strikes them all at once
      if (!e.marks) {
        const p = game.player, a0 = Math.random() * TAU;
        e.marks = [{ x: p.x, z: p.z }];
        for (let k = 0; k < 2; k++) { const aa = a0 + k * Math.PI * (0.8 + Math.random() * 0.4), rr = 2.2 + Math.random() * 1.2; e.marks.push({ x: p.x + Math.cos(aa) * rr, z: p.z + Math.sin(aa) * rr }); }
        for (const m of e.marks) m.mesh = markFx(m.x, m.z);
        sfx("bolt", 0.3, 1.6);
      }
      for (const m of e.marks) m.mesh.material.opacity = 0.35 + 0.35 * (Math.floor(e.t * 18) % 2) + 0.2 * (e.t / 0.8);
      if (e.t >= 0.8) {
        const p = game.player;
        for (const m of e.marks) {
          boltFx(game, m.x, m.z);
          if (p.state !== "roll" && Math.hypot(p.x - m.x, p.z - m.z) < 1.2) game.hurtPlayer(1, m);
        }
        clearMarks(e);
        sfx("bolt", 0.9, 1.9); sfx("clang", 0.5, 1.7);
        game.shake(0.22, 0.25);
        game.flashWhite(0.45, 0.25);
        e.cool = 1.2;
        setState(e, "float");
      }
    } else if (e.state === "beam") {
      // raise the hands and gather light; the aim locks 0.3 s before the beam fires
      if (!e.glow) e.glow = glowFx();
      const k = Math.min(1, e.t / 1.0);
      e.glow.position.set(e.x, e.y + 1.4 + (e.lift || 0), e.z);
      e.glow.scale.setScalar(0.4 + 1.6 * k);
      e.glow.material.opacity = e.t < 1.0 ? 0.15 + 0.4 * k : Math.max(0, 0.55 * (1 - (e.t - 1.0) / 0.5));
      if (e.t >= 1.0 && !e.beam) {
        e.beam = beamFx(e.x, e.y + 1.2, e.z, e.yaw);
        e.beamHit = false;
        sfx("bolt", 0.9, 0.45); sfx("clang", 0.4, 0.5);
        game.flashWhite(0.85, 0.6);
        game.shake(0.3, 0.35);
      }
      if (e.beam) {
        const p = game.player, dx = p.x - e.x, dz = p.z - e.z;
        const along = dx * Math.sin(e.yaw) + dz * Math.cos(e.yaw), side = dx * Math.cos(e.yaw) - dz * Math.sin(e.yaw);
        if (!e.beamHit && p.state !== "roll" && along > -0.3 && along < BEAM_LEN && Math.abs(side) < 0.3 + 1.3 * Math.max(0, along) / BEAM_LEN + p.r) e.beamHit = game.hurtPlayer(2, e);
        e.beam.children[0].material.opacity = 0.75 * (1 - (e.t - 1.0) / 0.5);
      }
      if (e.t >= 1.5) { clearBeam(e); e.cool = 1.4; setState(e, "float"); }
    } else if (e.state === "staff") {
      if (e.t >= 0.5) { if (d < 2.3) game.hurtPlayer(1, e); e.cool = 1.0; setState(e, "float"); }
    } else if (e.state === "vanish") {
      e.alpha = Math.max(0, 1 - e.t / 0.4);
      e.intangible = e.t > 0.2;
      if (e.t >= 0.4) {
        const p = game.player, ar = COL.arena;
        for (let k = 0; k < 30; k++) {
          const ang = Math.random() * TAU, rr = Math.random() * ((ar ? ar.r : 10) - 2.5);
          const x = (ar ? ar.x : e.x) + Math.cos(ang) * rr, z = (ar ? ar.z : e.z) + Math.sin(ang) * rr;
          if (!solidAt(x, z) && Math.hypot(x - p.x, z - p.z) > 5) { e.x = x; e.z = z; break; }
        }
        sparkle(game, e.x, e.z);
        setState(e, "appear");
      }
    } else if (e.state === "appear") {
      e.alpha = Math.min(1, e.t / 0.4);
      if (e.t >= 0.4) { e.alpha = 1; e.intangible = false; setState(e, "float"); }
    }
  },
  // the tomb witch. Rotation (phase 1): cursed volley, raise the dead, ground circle, copies.
  // Under 55% she shrieks, makes three copies at once and the circle comes down in three places.
  // While her copies are up she acts exactly like them (single bolts); a hit on the real one bursts them all.
  witch(game, e, dt) {
    const { d, dir, a } = toPlayer(game, e), p = game.player;
    if (e.hp <= e.maxHp * 0.55 && !e.p2) {
      e.p2 = true; e.force = "clone"; e.cool = Math.min(e.cool, 0.5);
      cry(e, "roar", 0.6, 1.9); game.shake(0.3, 0.4); game.flashWhite(0.25, 0.3);
      ringFx(game, e.x, e.z, CURSE, 6, 0.6);
    }
    if (e.wasHit) {
      e.wasHit = false;
      if (popCopies(game, e)) { sfx("bolt", 0.5, 0.5); game.toast("환영이 흩어졌다!", 1.4); }
      if (e.mimic) { e.mimic = false; e.cool = Math.max(e.cool, 0.8); }
    }
    if (e.state !== "clone" && e.state !== "blink") e.yaw = turnTo(e.yaw, a, 7 * dt);
    if (e.state === "idle") setState(e, "float");
    if (e.state === "float") {
      drift(e, dir, d, dt);
      if (e.mimic) {
        e.mimicT += dt;
        if (e.mimicT > 11 || !game.enemies.some((c) => c.owner === e && !c.dead && c.state !== "dying")) { e.mimic = false; e.cool = Math.max(e.cool, 0.8); }
        else if (e.cool <= 0 && d < 13) setState(e, "bolt");
        return;
      }
      if (e.cool <= 0) {
        if (e.force) { setState(e, e.force); e.force = null; }
        else if (d < 2.2) setState(e, "staff");
        else { const seq = WITCH_SEQ[e.p2 ? 1 : 0]; e.seq = (e.seq ?? -1) + 1; setState(e, seq[e.seq % seq.length]); }
      }
    } else if (e.state === "bolt") {
      if (e.t >= 0.6) { curse(game, e, a, 1, 0, 6); e.cool = 2 + Math.random() * 1.2; setState(e, "float"); }
    } else if (e.state === "volley") {
      if (e.t >= 0.8 && !e.fired) { e.fired = true; curse(game, e, a, e.p2 ? 7 : 5, 0.28, 5.2); sfx("curse_bolt", 0.55); } // AU-1 (lane 2)
      if (e.t >= 1.05) { e.fired = false; e.cool = 1.3; setState(e, "float"); }
    } else if (e.state === "circle") {
      // the ground under the hero (and, enraged, two more places) curdles; bone spikes burst out of it
      if (!e.marks) {
        const pts = [{ x: p.x, z: p.z }];
        if (e.p2) pts.push(...placeAround(game, p.x, p.z, 2, 3.6, Math.random() * TAU));
        e.marks = pts.map((s) => ({ ...s, mesh: markFx(s.x, s.z, 0xb070ff, CIRCLE_R) }));
        sfx("bolt", 0.3, 0.7);
      }
      for (const m of e.marks) { m.mesh.material.opacity = 0.35 + 0.3 * (Math.floor(e.t * 14) % 2); m.mesh.children[0].scale.setScalar(Math.min(1, e.t / 1.1)); }
      if (e.t >= 1.1) {
        for (const m of e.marks) {
          spikeFx(game, m.x, m.z, CIRCLE_R);
          if (p.state !== "roll" && Math.hypot(p.x - m.x, p.z - m.z) < CIRCLE_R) game.hurtPlayer(2, m);
        }
        clearMarks(e);
        sfx("clang", 0.6, 0.45); game.shake(0.3, 0.3);
        e.cool = 1.3; setState(e, "float");
      }
    } else if (e.state === "summon") {
      // green rings on the floor near the hero; skeletons climb out of them
      if (!e.marks) {
        const alive = game.enemies.filter((s) => s.type === "skeleton" && !s.dead && s.state !== "dying" && s.state !== "dormant").length;
        const n = Math.min(e.p2 ? 3 : 2, (e.p2 ? 4 : 3) - alive);
        if (n <= 0) { setState(e, "volley"); return; }
        e.marks = placeAround(game, p.x, p.z, n, 3.4, Math.random() * TAU).map((s) => ({ ...s, mesh: markFx(s.x, s.z, CURSE, 0.95) }));
        sfx("door", 0.5, 0.5);
      }
      for (const m of e.marks) m.mesh.material.opacity = 0.4 + 0.35 * (Math.floor(e.t * 10) % 2);
      if (e.t >= 1.2) {
        for (const m of e.marks) { spawnEnemy(game, "skeleton", m.x, m.z, { state: "rise", yaw: yawTo(p.x - m.x, p.z - m.z), provoked: true, look: Math.random() < 0.4 ? "skeleton_helm" : "skeleton" }); ringFx(game, m.x, m.z, CURSE, 1.8, 0.6); }
        clearMarks(e);
        sfx("clang", 0.4, 0.5);
        e.cool = 1.6; setState(e, "float");
      }
    } else if (e.state === "clone") {
      // she fades, then she and her copies stand around the hero; which one is real?
      if (e.t < 0.45) { e.alpha = 1 - e.t / 0.45; e.intangible = e.t > 0.2; }
      else if (!e.cloned) {
        e.cloned = true;
        popCopies(game, e);
        ashPuff(game, e.x, e.z);
        const n = e.p2 ? 3 : 2, spots = placeAround(game, p.x, p.z, n + 1, 5.6, Math.random() * TAU), real = Math.floor(Math.random() * spots.length);
        spots.forEach((s, i) => {
          if (i === real) { e.x = s.x; e.z = s.z; return; }
          spawnEnemy(game, "witchclone", s.x, s.z, { owner: e, life: 12, alpha: 0, yaw: yawTo(p.x - s.x, p.z - s.z), state: "appear", cool: 1 + Math.random() * 1.5, strafe: i % 2 ? 1 : -1 });
        });
        e.yaw = yawTo(p.x - e.x, p.z - e.z);
        sfx("bolt", 0.5, 0.6);
      } else {
        e.alpha = Math.min(1, (e.t - 0.45) / 0.4);
        if (e.t >= 0.85) { e.alpha = 1; e.intangible = false; e.cloned = false; e.mimic = true; e.mimicT = 0; e.cool = 1 + Math.random() * 1.5; setState(e, "float"); }
      }
    } else if (e.state === "staff") {
      if (e.t >= 0.5 && !e.swung) { e.swung = true; if (d < 2.4) game.hurtPlayer(1, e); ringFx(game, e.x + Math.sin(e.yaw) * 1.2, e.z + Math.cos(e.yaw) * 1.2, CURSE, 1.8); }
      if (e.t >= 0.7) { e.swung = false; setState(e, "blink"); }
    } else if (e.state === "blink") {
      // a short hop away in a puff of ash
      if (e.t < 0.3) { e.alpha = 1 - e.t / 0.3; e.intangible = e.t > 0.15; }
      else if (!e.blinked) { e.blinked = true; ashPuff(game, e.x, e.z); const s = placeAround(game, p.x, p.z, 1, 6.5, Math.atan2(e.z - p.z, e.x - p.x))[0]; e.x = s.x; e.z = s.z; }
      else { e.alpha = Math.min(1, (e.t - 0.3) / 0.3); if (e.t >= 0.6) { e.alpha = 1; e.intangible = false; e.blinked = false; e.cool = 0.9; setState(e, "float"); } }
    }
  },
  // an illusion of the witch: drifts and shoots single bolts until it is struck or its time runs out
  clone(game, e, dt) {
    const { d, dir, a } = toPlayer(game, e);
    e.yaw = turnTo(e.yaw, a, 7 * dt);
    e.life -= dt;
    const o = e.owner;
    if (e.life <= 0 || !o || o.dead || o.state === "kneel") { popClone(game, e); return; }
    if (e.state === "idle") setState(e, "appear");
    if (e.state === "appear") { e.alpha = Math.min(1, e.t / 0.4); e.intangible = e.t < 0.25; if (e.t >= 0.4) { e.alpha = 1; setState(e, "float"); } return; }
    if (e.state === "float") { drift(e, dir, d, dt); if (e.cool <= 0 && d < 13) setState(e, "bolt"); }
    else if (e.state === "bolt") { if (e.t >= 0.6) { curse(game, e, a, 1, 0, 6); e.cool = 2 + Math.random() * 1.2; setState(e, "float"); } }
  },
  // raised dead: lie in the floor until the hero comes near (or are summoned), climb out, then fight like a swordsman
  skel(game, e, dt) {
    if (e.state === "dormant") {
      e.intangible = true;
      if (toPlayer(game, e).d < 7 || e.provoked) { setState(e, "rise"); sfx("clang", 0.35, 0.45); ringFx(game, e.x, e.z, CURSE, 1.6, 0.6); }
      return;
    }
    if (e.state === "rise") { e.intangible = true; if (e.t >= 0.9) { e.intangible = false; e.provoked = true; setState(e, "chase"); } return; }
    AI.melee(game, e, dt);
  },
};

// ---------- the witch's magic ----------
const CURSE = 0x9ef06a, CIRCLE_R = 2.3;
const WITCH_SEQ = [["volley", "summon", "circle", "clone"], ["clone", "volley", "circle", "summon", "volley", "circle"]];
function drift(e, dir, d, dt) {
  const want = d < 4.5 ? -1 : d > 7 ? 1 : 0;
  const mx = dir.x * want * 2.0 - dir.z * 1.1 * e.strafe, mz = dir.z * want * 2.0 + dir.x * 1.1 * e.strafe;
  if (!move(e, mx * dt, mz * dt) || e.hitArena) e.strafe *= -1;
  e.moving = 0.3;
}
function curse(game, e, a, n, spread, sp) {
  for (let k = 0; k < n; k++) {
    const aa = a + (k - (n - 1) / 2) * spread;
    shoot(game, "curse", e.x + Math.sin(aa) * 0.6, e.y + 1.4, e.z + Math.cos(aa) * 0.6, Math.sin(aa) * sp, Math.cos(aa) * sp, 1, 4.5);
  }
  if (n === 1) sfx("curse_bolt", 0.3); // AU-1 (lane 2): the witch / copy single curse
}
function spawnEnemy(game, type, x, z, extra) {
  const s = makeEnemy(type, x, z, { useArena: true, ...extra });
  game.enemies.push(s);
  if (game.encounter) game.encounter.enemies.push(s);
  return s;
}
// n spots spread around (x, z) at about rr, kept inside the arena, off walls and not on top of the hero
function placeAround(game, x, z, n, rr, a0) {
  const ar = COL.arena, p = game.player, out = [];
  for (let k = 0; k < n; k++) {
    let best = null;
    for (let tries = 0; tries < 16 && !best; tries++) {
      const ang = a0 + (k / n) * TAU + (tries ? (Math.random() - 0.5) * 1.6 : 0), r = rr * (tries ? 0.55 + Math.random() * 0.6 : 1);
      let px = x + Math.cos(ang) * r, pz = z + Math.sin(ang) * r;
      if (ar) { const dx = px - ar.x, dz = pz - ar.z, dd = Math.hypot(dx, dz), lim = ar.r - 1.4; if (dd > lim) { px = ar.x + (dx / dd) * lim; pz = ar.z + (dz / dd) * lim; } }
      if (!solidAt(px, pz) && Math.hypot(px - p.x, pz - p.z) > 2.2 && !out.some((o) => Math.hypot(o.x - px, o.z - pz) < 1.6)) best = { x: px, z: pz };
    }
    out.push(best || { x: x + Math.cos(a0 + k) * 2.5, z: z + Math.sin(a0 + k) * 2.5 });
  }
  return out;
}
export function popClone(game, c) {
  if (c.state === "dying" || c.dead) return;
  setState(c, "dying"); c.t = 0.45; c.intangible = true;
  ashPuff(game, c.x, c.z);
}
function popCopies(game, owner) {
  let n = 0;
  for (const c of game.enemies) if (c.type === "witchclone" && c.owner === owner && !c.dead && c.state !== "dying") { popClone(game, c); n++; }
  return n;
}
function ashPuff(game, x, z) {
  spark(game, x, ground(x, z) + 1.2, z, 10, 0x9a90a8);
  ringFx(game, x, z, 0x8a8098, 1.6, 0.4);
}
// bone spikes thrusting out of a cursed circle
function spikeFx(game, x, z, r) {
  const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: 0xd8d0b8, transparent: true });
  for (let i = 0; i < 11; i++) {
    const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * r * 0.85, hh = 0.7 + Math.random() * 0.9;
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.13, hh, 5), m);
    c.position.set(Math.cos(a) * d, hh / 2, Math.sin(a) * d);
    c.rotation.set((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5);
    g.add(c);
  }
  const y = ground(x, z);
  g.position.set(x, y - 1.6, z);
  addFx(game, g, { kind: "spike", dur: 0.7, y0: y });
  ringFx(game, x, z, 0xb070ff, r * 1.1, 0.4);
  spark(game, x, y + 0.4, z, 8, CURSE);
}

// ---------- the messenger's light: lightning marks, bolts, the gathering glow and the beam ----------
const LEADER_SEQ = ["cast", "storm", "cast", "beam"];
const BEAM_LEN = 14;
function fxMesh(geo, color, opacity) {
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
  m.layers.set(LAYERS.FX);
  return m;
}
function markFx(x, z, color = 0xfff0a0, r = 1.2) {
  const m = fxMesh(new THREE.RingGeometry(r * 0.8, r, 32), color, 0.5);
  const fill = fxMesh(new THREE.CircleGeometry(r * 0.8, 32), color === 0xfff0a0 ? 0xfff6c8 : color, 0.18);
  m.add(fill);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, ground(x, z) + 0.07, z);
  R.scene.add(m);
  return m;
}
function boltFx(game, x, z) {
  const y = ground(x, z);
  const g = new THREE.Group();
  const core = fxMesh(new THREE.BoxGeometry(0.16, 14, 0.16), 0xffffff, 1);
  const halo = fxMesh(new THREE.BoxGeometry(0.5, 14, 0.5), 0xfff4b0, 0.45);
  core.position.y = halo.position.y = 7;
  g.add(core, halo);
  g.position.set(x, y, z);
  g.rotation.y = Math.random() * TAU;
  addFx(game, g, { kind: "bolt", dur: 0.28 });
  ringFx(game, x, z, 0xfff0a0, 1.6, 0.3);
  spark(game, x, y + 0.3, z, 6, 0xfff4d0);
}
function glowFx() {
  const m = fxMesh(new THREE.SphereGeometry(1, 14, 10), 0xfff4d0, 0.2);
  R.scene.add(m);
  return m;
}
function beamFx(x, y, z, yaw) {
  const g = new THREE.Group();
  const cone = fxMesh(new THREE.CylinderGeometry(1.6, 0.3, BEAM_LEN, 16, 1, true), 0xfffbe8, 0.75);
  cone.rotation.x = Math.PI / 2;
  cone.position.z = BEAM_LEN / 2;
  g.add(cone);
  g.position.set(x, y, z);
  g.rotation.y = yaw;
  R.scene.add(g);
  return g;
}
function clearMarks(e) { if (e.marks) for (const m of e.marks) R.scene.remove(m.mesh); e.marks = null; }
function clearBeam(e) {
  if (e.beam) R.scene.remove(e.beam);
  if (e.glow) R.scene.remove(e.glow);
  e.beam = null; e.glow = null;
}

export function animateEnemy(game, e, dt) {
  const rig = e.rig;
  if (!rig) return;
  const t = game.time;
  const tele = isWindup(e);
  if (game.flinchT > 0 && e.state !== "dying") e.yaw = turnTo(e.yaw, yawTo(game.player.x - e.x, game.player.z - e.z), 30 * dt);
  e.lift = 0;
  if (rig.kind === "quad") {
    const pose = { t, move: e.moving };
    if (e.state === "wind" || (e.state === "charge" && e.t < 0.7)) pose.wind = Math.min(1, e.t / 0.3);
    if (e.state === "swipe") pose.rear = Math.min(1, e.t / 0.45) * (e.t < 0.6 ? 1 : 0.3);
    if (e.state === "roar") pose.rear = e.t < 0.6 ? Math.min(1, e.t / 0.5) * 1.15 : Math.max(0, 1 - (e.t - 0.6) / 0.1);
    if (e.cowering) pose.cower = true;
    if (e.state === "down") pose.down = true;
    if (e.state === "dying") pose.down = true;
    poseQuad(rig, pose, dt);
  } else {
    const pose = { t, move: e.moving, attack: -1, wind: 0, overhead: -1, roll: -1 };
    if (e.ai === "melee" || e.ai === "skel") {
      if (e.state === "wind") pose.wind = Math.min(1, e.t / e.wind);
      if (e.state === "rec" && e.t < 0.2) pose.attack = e.t / 0.2;
    }
    if (e.ai === "xbow") pose.aim = true;
    if (e.ai === "axe") {
      pose.twoHand = true; pose.held = e.state === "chase" || e.state === "idle" || e.state === "rec";
      if (e.state === "chop") pose.overhead = e.t < 0.65 ? 0 : Math.min(1, (e.t - 0.65) / 0.08);
      if (e.state === "spinwind") pose.wind = Math.min(1, e.t / 0.5);
      if (e.state === "spin") { pose.attack = 0.5; }
    }
    if (e.ai === "spear") {
      pose.aim = e.state === "wind" || e.state === "thrust";
      if (e.state === "wind") pose.lean = -Math.min(1, e.t / e.wind);
    }
    if (e.ai === "knight") {
      if (e.shieldHp > 0 && e.state !== "slam" && e.state !== "rec") pose.guard = true;
      if (e.state === "slam") pose.overhead = e.t < 0.75 ? 0 : Math.min(1, (e.t - 0.75) / 0.08);
      if (e.state === "rec" && e.slamDone !== false) pose.overhead = -1;
    }
    if (e.ai === "leader") {
      if (e.state === "cast") pose.cast = Math.min(1, e.t / 0.4);
      if (e.state === "staff") pose.attack = Math.min(1, e.t / 0.5);
      if (e.state === "storm") pose.cast = Math.min(1, e.t / 0.3);
      if (e.state === "beam") pose.cast = Math.min(1, e.t / 0.5);
      // a pattern cut short (knelt, vanished) takes its light with it
      if (e.state !== "storm" && e.marks) clearMarks(e);
      if (e.state !== "beam" && (e.beam || e.glow)) clearBeam(e);
      if (e.state !== "kneel" && e.state !== "dying") e.lift = 0.25 + Math.sin(t * 2.2) * 0.12;
    }
    if (e.state === "kneel") pose.kneel = true;
    if (e.state === "dying") pose.lie = !rig.witch; // a popped illusion just sinks away
    if (e.state === "lie") pose.lie = true;
    if (e.state === "bash" && e.t > 0.55) pose.guard = true;
    if (game.flinchT > 0) pose.flinch = 0;
    poseHumanoid(rig, pose, dt);
    if (e.state === "bash" && e.t > 0.55) rig.torso.rotation.x = 0.35;
    if (rig.witch) poseWitch(e, rig, t);
    if (e.ai === "skel") {
      if (e.state === "dormant") e.lift = -2.2;
      else if (e.state === "rise") { const k = Math.min(1, e.t / 0.9); e.lift = -1.9 * (1 - k) * (1 - k); rig.bodyG.rotation.z = Math.sin(e.t * 30) * 0.06 * (1 - k); }
    }
  }
  if (game.flinchT > 0 && e.state !== "dying") e.lift += 0.12;
  placeRig(e);
  if (e.state === "dying") {
    const k = Math.min(1, e.t / 0.7);
    rig.root.position.y -= k * k * 1.2;
    setFlash(rig, 1, 0.95, 0.85, 0.6 * (1 - k));
  } else if (e.flash > 0) setFlash(rig, 1, 0.95, 0.9, 0.9);
  // red pulse while it winds up, then a hard white flash in the last instant: dodge now
  else if (tele) { if (windLeft(e) < 0.12) setFlash(rig, 1, 1, 1, 0.95); else setFlash(rig, 1, 0.25, 0.15, 0.25 + 0.2 * Math.sin(e.t * 40)); }
  else setFlash(rig, 0, 0, 0, 0);
  if (e.ai === "xbow") aimLine(game, e);
  if (e.alpha != null) rig.root.visible = e.alpha > 0.5 || Math.floor(t * 30) % 2 === 0 && e.alpha > 0.1;
  if (e.state === "dormant") rig.root.visible = false;
  if (e.cowering) rig.root.position.x += Math.sin(t * 40) * 0.02;
}

// the witch's casting poses, laid over the shared humanoid pose (also used by her copies)
function poseWitch(e, rig, t) {
  if (e.ai === "witch" && e.state !== "circle" && e.state !== "summon" && e.marks) clearMarks(e); // a spell cut short takes its marks with it
  if (rig.lantern) { const f = 1 + Math.sin(t * 13 + e.x) * 0.18; rig.lantern.scale.set(f, f * 1.2, f); }
  if (e.state === "kneel" || e.state === "dying") return;
  const k = (v) => Math.min(1, e.t / v);
  const R = (o, x, y, z) => o.rotation.set(x, y, z);
  const eL = rig.armL.userData.elbow, eR = rig.armR.userData.elbow;
  rig.torso.rotation.x += 0.12; // hunched
  // at rest the staff stands upright at her side
  R(rig.armR, -0.3 + Math.sin(t * 1.3) * 0.05, 0, -0.16); eR.rotation.x = -0.55;
  rig.weapon.rotation.set(0.55, 0, 0.05);
  R(rig.armL, -0.2, 0, 0.25); eL.rotation.x = -0.9;
  const s = e.state;
  if (s === "volley" || s === "bolt") {
    // staff thrust at the hero, the free hand raised behind it
    const q = k(s === "bolt" ? 0.35 : 0.5);
    R(rig.armR, -0.3 - 1.15 * q, 0, -0.1); eR.rotation.x = -0.55 + 0.4 * q; rig.weapon.rotation.set(0.55 + 0.95 * q, 0, 0);
    R(rig.armL, -0.2 - 2.4 * q, 0, 0.25 + 0.3 * q); eL.rotation.x = -0.9 + 0.5 * q;
  } else if (s === "summon") {
    // stoops and reaches for the floor with both hands
    const q = k(0.5);
    rig.torso.rotation.x += 0.5 * q; rig.head.rotation.x = 0.25 * q;
    R(rig.armL, -1.1 * q, 0, 0.55 * q); eL.rotation.x = -0.3; R(rig.armR, -0.9 * q, 0, -0.5 * q); eR.rotation.x = -0.3;
    rig.weapon.rotation.set(0.55 + 0.6 * q, 0, 0);
  } else if (s === "clone" || s === "appear") {
    // both arms flung wide above the hat
    const q = s === "appear" ? 1 - k(0.4) : k(0.3);
    R(rig.armL, -2.7 * q, 0, 0.2 + 0.8 * q); eL.rotation.x = -0.2; R(rig.armR, -2.5 * q - 0.3 * (1 - q), 0, -0.16 - 0.8 * q); eR.rotation.x = -0.2;
    rig.head.rotation.x = -0.35 * q;
  } else if (s === "circle") {
    // one hand to the sky, then the staff driven into the floor
    const q = k(0.4), hit = e.t > 1.0 ? Math.min(1, (e.t - 1.0) / 0.1) : 0;
    R(rig.armL, -3.0 * q, 0, 0.25); eL.rotation.x = -0.1;
    R(rig.armR, -1.6 * q + 1.2 * hit, 0, -0.16); rig.weapon.rotation.set(0.55 + 0.9 * q - 0.9 * hit, 0, 0);
    rig.head.rotation.x = -0.3 * q;
  } else if (s === "staff") {
    const q = k(0.5);
    R(rig.armR, -2.5 * (1 - q) - 0.4 * q, 0.3, -0.2); rig.weapon.rotation.set(1.4, 0, 0);
  }
  // she floats a hand's breadth off the floor, bobbing
  e.lift += 0.12 + Math.sin(t * 2.4 + e.x) * 0.07;
}

// a thin red sight line while a crossbowman aims: where the bolt will fly
function aimLine(game, e) {
  if (!e.aimLine) {
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    e.aimLine = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xd04030, transparent: true, opacity: 0.55, depthWrite: false }));
    e.aimLine.layers.set(LAYERS.FX);
    e.aimLine.frustumCulled = false;
    R.scene.add(e.aimLine);
  }
  const on = e.state === "aim" && !e.dead;
  e.aimLine.visible = on;
  if (!on) return;
  const p = game.player, pos = e.aimLine.geometry.attributes.position;
  pos.setXYZ(0, e.x, e.y + 1.25, e.z);
  pos.setXYZ(1, p.x, p.y + 1.0, p.z);
  pos.needsUpdate = true;
}

// ---------- NPCs ----------
export function makeNpc(look, x, z, o = {}) {
  const n = { kind: "npc", look, x, z, y: 0, yaw: o.yaw ?? Math.random() * TAU, r: 0.4, home: { x, z }, wt: Math.random() * 2, ...o };
  addRig(n, look);
  return n;
}
export function updateNpc(game, n, dt) {
  const p = game.player;
  if (n.hidden) { n.rig.root.visible = false; return; }
  n.rig.root.visible = true;
  n.moving = 0;
  const d = Math.hypot(p.x - n.x, p.z - n.z);
  if (n.hideTo) {
    if (!n.running && d < 5.3) n.running = true;
    if (n.running) {
      const dx = n.hideTo.x - n.x, dz = n.hideTo.z - n.z, l = Math.hypot(dx, dz);
      n.yaw = turnTo(n.yaw, yawTo(dx, dz), 10 * dt);
      n.x += (dx / l) * 5.4 * dt; n.z += (dz / l) * 5.4 * dt;
      n.moving = 1;
      if (l < 0.5) n.hidden = true;
    }
  } else if (n.wander && !n.cower && !game.locked) {
    n.wt -= dt;
    if (n.wt <= 0) { n.wt = 1.5 + Math.random() * 2.5; n.target = { x: n.home.x + (Math.random() * 2 - 1) * n.wander, z: n.home.z + (Math.random() * 2 - 1) * n.wander }; }
    if (n.target && !(d < 2.5)) {
      const dx = n.target.x - n.x, dz = n.target.z - n.z, l = Math.hypot(dx, dz);
      if (l > 0.15) { n.yaw = turnTo(n.yaw, yawTo(dx, dz), 6 * dt); move(n, (dx / l) * 1.5 * dt, (dz / l) * 1.5 * dt); n.moving = 0.5; }
      else n.target = null;
    }
  }
  if (n.cower && !game.locked) n.cower = false;
  if ((d < 5 && !n.cower && !n.noTurn && !n.running && !n.lie) || game.flinchT > 0) n.yaw = turnTo(n.yaw, yawTo(p.x - n.x, p.z - n.z), (game.flinchT > 0 ? 40 : 4) * dt);
  const pose = { t: game.time, move: n.moving, cower: n.cower, kneel: n.kneel, lie: n.lie, attack: -1, overhead: -1, roll: -1 };
  if (n.rig.kind === "quad") poseQuad(n.rig, pose, dt); else poseHumanoid(n.rig, pose, dt);
  n.lift = game.flinchT > 0 ? 0.12 : 0;
  placeRig(n);
}

// ---------- projectiles ----------
const shotGeo = { bolt: new THREE.BoxGeometry(0.05, 0.05, 0.7), orb: new THREE.SphereGeometry(0.2, 8, 6), curse: new THREE.SphereGeometry(0.18, 8, 6) };
const shotMat = { bolt: toon(0x5a3e28), orb: basic(0xfff0b8), curse: basic(0xc8ff98) };
export function shoot(game, kind, x, y, z, vx, vz, dmg, life, extra) {
  const g = kind === "arrow" ? "bolt" : kind;
  const m = new THREE.Mesh(shotGeo[g], shotMat[g]);
  m.position.set(x, y, z);
  m.rotation.y = Math.atan2(vx, vz);
  if (kind === "orb" || kind === "curse") {
    m.layers.set(LAYERS.FX);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), basic(kind === "curse" ? 0x7a3aa0 : 0xf0d890, { opacity: kind === "curse" ? 0.45 : 0.3, depthWrite: false }));
    glow.layers.set(LAYERS.FX);
    m.add(glow);
  }
  R.scene.add(m);
  game.shots.push({ kind, x, y, z, vx, vz, dmg, life, mesh: m, t: 0, ...(extra || {}) });
}
export function updateShots(game, dt) {
  const p = game.player;
  for (const s of game.shots) {
    s.x += s.vx * dt; s.z += s.vz * dt; s.life -= dt; s.t += dt;
    if (s.life <= 0) { s.dead = true; continue; }
    if (s.kind !== "orb" && solidAt(s.x, s.z, s.fly) && s.t > 0.05) { s.dead = true; continue; }
    s.mesh.position.set(s.x, s.y + (s.kind === "orb" || s.kind === "curse" ? Math.sin(s.t * 8) * 0.08 : 0), s.z);
    if (Math.hypot(s.x - p.x, s.z - p.z) < 0.6 && Math.abs(s.y - (p.y + 1)) < 1.3) {
      if (p.carrying && s.kind === "arrow") {
        s.dead = true;
        sfx("clang", 0.35, 1.6);
        spark(game, s.x, s.y, s.z, 4, 0xe8dcc0);
      } else if (game.hurtPlayer(s.dmg, s)) s.dead = true;
    }
  }
  for (const s of game.shots) if (s.dead) R.scene.remove(s.mesh);
  game.shots = game.shots.filter((s) => !s.dead);
}
export function clearShots(game) { for (const s of game.shots) R.scene.remove(s.mesh); game.shots = []; }

// ---------- effects ----------
const fxGroup = () => R.fx || (R.fx = (() => { const g = new THREE.Group(); R.scene.add(g); return g; })());
function addFx(game, obj, f) {
  obj.traverse((o) => o.layers.set(LAYERS.FX));
  fxGroup().add(obj);
  game.fx.push({ obj, t: 0, ...f });
}
function slashFx(game, p, w) {
  const heavy = game.state.weapon === "mace";
  const n = 18, r0 = w.range * 0.35, r1 = w.range * 1.02;
  const pos = [];
  // follows the arm: the first cut sweeps right to left, the backhand left to right, the finisher top to bottom
  const dirSign = p.combo === 1 ? 1 : -1;
  if (p.combo === 2) {
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
    for (let i = 0; i <= n; i++) {
      const el = 1.9 - (2.5 * i) / n; // from above the head down past the front into the ground
      const f0 = Math.cos(el) * r0, f1 = Math.cos(el) * r1;
      pos.push(s * f0 + 0.05 * c, 1.3 + Math.sin(el) * r0, c * f0 - 0.05 * s, s * f1 + 0.05 * c, 1.3 + Math.sin(el) * r1, c * f1 - 0.05 * s);
    }
  } else for (let i = 0; i <= n; i++) {
    const a = p.yaw + dirSign * (w.arc / 2 - (w.arc * i) / n);
    const s = Math.sin(a), c = Math.cos(a);
    const yy = 1.05 + (i / n - 0.5) * 0.4 * dirSign;
    pos.push(s * r0, yy, c * r0, s * r1, yy + 0.08, c * r1);
  }
  const idx = [];
  for (let i = 0; i < n; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: heavy ? 0xf0d8b0 : 0xf6efe0, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
  m.position.set(p.x, p.y, p.z);
  addFx(game, m, { kind: "slash", dur: 0.2, n });
  if (heavy) ringFx(game, p.x + Math.sin(p.yaw) * w.range * 0.8, p.z + Math.cos(p.yaw) * w.range * 0.8, 0xe6d2aa, 1.5);
}
const sparkGeo = new THREE.BoxGeometry(0.07, 0.07, 0.07);
export function spark(game, x, y, z, n = 4, col = 0xe8dcc0) {
  const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true });
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(sparkGeo, mat);
    m.position.set(x, y, z);
    const a = Math.random() * TAU, v = 2 + Math.random() * 4;
    addFx(game, m, { kind: "spark", dur: 0.4, v: new THREE.Vector3(Math.cos(a) * v, 2 + Math.random() * 3, Math.sin(a) * v) });
  }
}
export function ringFx(game, x, z, col, size, dur = 0.45) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 28), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, ground(x, z) + 0.08, z);
  addFx(game, m, { kind: "ring", dur, size });
}
function shardFx(game, e) {
  const mat = toon(0x6a7078);
  for (let i = 0; i < 7; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.25 + Math.random() * 0.2, 0.35 + Math.random() * 0.3, 0.06), mat);
    m.position.set(e.x + Math.sin(e.shieldAng) * 0.6, e.y + 1.2, e.z + Math.cos(e.shieldAng) * 0.6);
    const a = Math.random() * TAU;
    addFx(game, m, { kind: "spark", dur: 1.0, v: new THREE.Vector3(Math.cos(a) * 3, 3 + Math.random() * 3, Math.sin(a) * 3), spin: true });
  }
}
function sparkle(game, x, z) {
  for (let i = 0; i < 10; i++) spark(game, x + (Math.random() - 0.5), ground(x, z) + 0.5 + Math.random() * 1.5, z + (Math.random() - 0.5), 1, 0xfff4d0);
}
// red ▼ markers (kill / heal)
let arrowTex = null;
function arrowMaterial() {
  if (!arrowTex) {
    const c = document.createElement("canvas"); c.width = c.height = 32;
    const g = c.getContext("2d");
    g.fillStyle = "rgba(120,40,30,0.25)"; g.fillRect(4, 4, 24, 22);
    const A = ["..1..", "1.1.1", ".111.", "..1.."];
    for (let r = 0; r < 4; r++) for (let k = 0; k < 5; k++) if (A[r][k] === "1") { g.fillStyle = r === 0 ? "#c4543c" : r === 3 ? "#782820" : "#b03e2c"; g.fillRect(6 + k * 4, 8 + r * 4, 4, 4); }
    arrowTex = new THREE.CanvasTexture(c);
    arrowTex.magFilter = THREE.NearestFilter; arrowTex.colorSpace = THREE.SRGBColorSpace;
  }
  return new THREE.SpriteMaterial({ map: arrowTex, transparent: true, depthTest: false, fog: false });
}
export function killArrows(game, x, z, n = 4) {
  const y = ground(x, z);
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(arrowMaterial()); s.scale.setScalar(0.45); s.renderOrder = 5;
    const from = new THREE.Vector3(x + (Math.random() - 0.5) * 1.2, y + 1 + Math.random() * 1.2, z + (Math.random() - 0.5) * 1.2);
    s.position.copy(from);
    addFx(game, s, { kind: "arrow", dur: 0.65 + Math.random() * 0.2, delay: i * 0.08, from });
  }
}
export function healArrows(game, n = 5) {
  const p = game.player;
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(arrowMaterial()); s.scale.setScalar(0.4); s.renderOrder = 5;
    const a = Math.random() * TAU, r = 1.6 + Math.random() * 1.2;
    const from = new THREE.Vector3(p.x + Math.cos(a) * r, p.y + 1 + Math.random() * 1.2, p.z + Math.sin(a) * r);
    s.position.copy(from);
    addFx(game, s, { kind: "arrow", dur: 0.75 + Math.random() * 0.25, delay: i * 0.12, from });
  }
}
const featherGeo = new THREE.PlaneGeometry(0.05, 0.16);
const featherMat = new THREE.MeshBasicMaterial({ color: 0xfaf4dc, transparent: true, side: THREE.DoubleSide, depthWrite: false });
export function updateFx(game, dt) {
  const p = game.player;
  for (const f of game.fx) {
    f.t += dt;
    const lt = f.t - (f.delay || 0);
    const k = Math.max(0, lt) / f.dur;
    const o = f.obj;
    if (f.kind === "slash") {
      o.geometry.setDrawRange(0, Math.ceil(Math.min(1, k * 2.2) * f.n) * 6);
      o.material.opacity = 0.85 * (1 - k);
    } else if (f.kind === "spark") {
      f.v.y -= 14 * dt;
      o.position.addScaledVector(f.v, dt);
      if (f.spin) { o.rotation.x += dt * 8; o.rotation.z += dt * 5; }
      else o.material.opacity = 1 - k;
    } else if (f.kind === "ring") {
      o.scale.setScalar(0.3 + k * f.size);
      o.material.opacity = 0.8 * (1 - k);
    } else if (f.kind === "arrow") {
      o.visible = lt >= 0;
      if (p) {
        const e = k * k;
        o.position.set(lerp(f.from.x, p.x, e), lerp(f.from.y, p.y + 0.9, e), lerp(f.from.z, p.z, e));
      }
      o.material.opacity = k < 0.15 ? k / 0.15 : k > 0.85 ? (1 - k) / 0.15 : 1;
    } else if (f.kind === "bolt") {
      o.children[0].material.opacity = 1 - k;
      o.children[1].material.opacity = 0.45 * (1 - k);
      o.scale.x = o.scale.z = 1 + Math.sin(f.t * 90) * 0.35;
    } else if (f.kind === "spike") {
      o.position.y = f.y0 - 1.6 * (k < 0.2 ? 1 - k / 0.2 : k > 0.7 ? (k - 0.7) / 0.3 : 0);
    } else if (f.kind === "feather") {
      o.position.y -= dt * 0.9;
      o.position.x += Math.sin(f.t * 3 + f.ph) * dt * 0.5;
      o.rotation.z += dt * 2;
      o.material.opacity = 0.8 * (1 - k);
    }
  }
  for (const f of game.fx) if (f.t - (f.delay || 0) >= f.dur) { fxGroup().remove(f.obj); if (f.kind !== "spark" && f.kind !== "feather" && f.obj.geometry && f.kind !== "arrow") f.obj.geometry.dispose(); }
  game.fx = game.fx.filter((f) => f.t - (f.delay || 0) < f.dur);
  if (game.feathers && Math.random() < dt * 10) {
    const fe = game.feathers;
    const m = new THREE.Mesh(featherGeo, featherMat.clone());
    m.position.set(fe.x + (Math.random() - 0.5) * 3, ground(fe.x, fe.z) + 3 + Math.random() * 2, fe.z + (Math.random() - 0.5) * 3);
    addFx(game, m, { kind: "feather", dur: 3, ph: Math.random() * 6 });
  }
}
export function clearFx(game) { for (const f of game.fx) fxGroup().remove(f.obj); game.fx = []; }
