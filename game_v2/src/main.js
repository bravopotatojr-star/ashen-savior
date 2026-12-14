// Game state machine, third-person camera, main loop, HUD, dialogue, save/load.
import {
  THREE, R, initRenderer, render, initInput, updateInput, endFrameInput, wasPressed, input,
  initAudio, playBgm, sfx, clamp, lerp, angDiff, basic, LAYERS, audio, setBgmOn, onLastChange, setReverb,
} from "./core.js";
import { storyVoice, preloadStoryVoice } from "./storyvoice.js"; // AU-5 story voices (D-127 4)
import { W, COL, buildWorld, updateEnv, updatePrints, witherAt, ground, camRay, areaAt, resetWorld, grassU, ceilAt, tombSurface, addFireFx } from "./world.js";
import { buildPlaza } from "./plaza.js";
import * as A from "./actors.js";
import * as C from "./content.js";
import * as GW from "./gwevent.js"; // hidden Gwanghwamun event
import * as CM from "./cheolmissile.js"; // the reward magic after the plaza win (DESIGN_ADD 5, EV-W2, D-153)

const SAVE_KEY = "ashen-savior-3d-save-v1", META_KEY = "ashen-savior-3d-meta-v1";
const $ = (id) => document.getElementById(id);
const canvas = $("screen");
const isActive = (e) => !e.dead && !["kneel", "down", "dying"].includes(e.state);

export const game = {
  mode: "loading", state: null, player: null, enemies: [], npcs: [], objs: [], shots: [], fx: [],
  time: 0, scripting: 0, dialog: null, menu: null, cg: null, fadeV: 1, fadeTarget: 1, fadeSpeed: 1, fadeRes: null,
  shakeT: 0, shakeA: 0, flinchT: 0, hitstopT: 0, paused: false, feathers: null, lock: null, encounter: null, locked: false,
  fogBoost: 0, area: null,
  cam: { yaw: 0, pitch: 0.3, dist: 6.5, pos: new THREE.Vector3(), focus: null, focusT: 0 },
};
window.__game = game;

// ---------- layout ----------
function layout() {
  const s = clamp(Math.min(innerHeight / 290, innerWidth / 420), 1.4, 3.2);
  $("wrap").style.setProperty("--s", s);
}
addEventListener("resize", layout);
layout();

// ---------- helpers ----------
game.wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
game.fade = (to, dur = 0.4) => new Promise((res) => {
  if (game.fadeRes) { const r = game.fadeRes; game.fadeRes = null; r(); }
  game.fadeTarget = to;
  game.fadeSpeed = 1 / Math.max(0.01, dur);
  if (game.fadeV === to) res(); else game.fadeRes = res;
});
game.script = async (fn) => {
  game.scripting++;
  try { await fn(); } catch (e) { console.error(e); }
  finally { game.scripting = Math.max(0, game.scripting - 1); }
};
game.shake = (a, t) => { game.shakeA = Math.max(game.shakeT > 0 ? game.shakeA : 0, a); game.shakeT = Math.max(game.shakeT, t); };
game.hitstop = (t) => { game.hitstopT = Math.max(game.hitstopT, t); };
game.flashWhite = (a, d) => { game.whiteA = a; game.whiteD = d; game.whiteT = d; };
let toastTimer = 0, toastFn = null;
// text may be a function (UI-CH D-160 1.2): a control prompt is rebuilt in place when the device changes, time left unchanged
game.toast = (text, secs = 2.2) => {
  const el = $("toast");
  toastFn = typeof text === "function" ? text : null;
  el.textContent = toastFn ? toastFn() : text;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.classList.remove("show"); toastFn = null; }, secs * 1000);
};
onLastChange(() => {
  if (toastFn && $("toast").classList.contains("show")) $("toast").textContent = toastFn();
  const ph = document.getElementById("p-ctrl"); // the pause menu's help line
  if (ph) ph.textContent = C.controlsHint();
});
window.addEventListener("gamepadconnected", () => game.toast("게임패드 연결됨", 2.5));
window.addEventListener("gamepaddisconnected", () => game.toast("게임패드 연결 끊김", 2.5));
let areaTimer = 0;
const areaSeen = {};
const GRAND = { ruins: 1, mon: 1, forest: 1, tomb: 1, plaza: 1 };
function showArea(name, area) {
  // crossing back and forth over a border should not keep flashing the card
  const now = performance.now();
  if (areaSeen[name] && now - areaSeen[name] < 30000) return;
  areaSeen[name] = now;
  const el = $("area");
  el.innerHTML = `<span>${name}</span>`;
  el.classList.remove("show");
  el.classList.toggle("grand", !!GRAND[area]);
  void el.offsetWidth;
  el.classList.add("show");
  clearTimeout(areaTimer);
  areaTimer = setTimeout(() => el.classList.remove("show"), GRAND[area] ? 3400 : 2600);
}

// ---------- staging: letterbox, slow motion, a cinematic camera, boss name cards ----------
game.slowT = 0; game.slowD = 1; game.cine = null; game.cineOut = 0; game.dyingT = null;
game.letterbox = (on) => $("wrap").classList.toggle("cine", !!on);
game.slowmo = (d) => { game.slowT = game.slowD = d; };
// the camera leaves the hero and frames a target (a boss) from the hero's side, low, slowly drifting
game.startCine = (target, o = {}) => {
  const p = game.player;
  if (!p || !target) return;
  const c = R.camera;
  // in front of the target, leaning toward the hero side
  const tp = Math.hypot(p.x - target.x, p.z - target.z) || 1;
  // WP-22 lane 2 (MS-02): o.axis frames the target dead-on along its own facing (no lean to the hero, no side step)
  const ax = !!o.axis, lean = ax ? 0 : 0.5;
  // (if the target faces away from the hero, the axis is the line from it to the hero instead)
  const away = ax && Math.sin(target.yaw || 0) * (p.x - target.x) + Math.cos(target.yaw || 0) * (p.z - target.z) < 0;
  const dx = away ? (p.x - target.x) / tp : Math.sin(target.yaw || 0) + lean * (p.x - target.x) / tp, dz = away ? (p.z - target.z) / tp : Math.cos(target.yaw || 0) + lean * (p.z - target.z) / tp, d = Math.hypot(dx, dz) || 1;
  game.cine = {
    target, t: 0, dur: o.dur ?? 1.6, dist: o.dist ?? 4.2, side: ax ? 0 : o.side ?? (Math.random() < 0.5 ? -1 : 1), lift: o.lift ?? 1.05,
    dir: { x: dx / d, z: dz / d }, from: c.position.clone(), fromLook: c.getWorldDirection(new THREE.Vector3()).multiplyScalar(6).add(c.position),
    auto: !!o.auto, minT: o.minT ?? 0,
  };
};
game.endCine = () => { if (game.cine) { game.cineOut = 1; game.cine = null; } game.letterbox(false); };
let cardTimer = 0;
function bossCard(name, sub) {
  const el = $("bosscard");
  el.innerHTML = `<div class="bc-sub">${sub}</div><div class="bc-name">${name}</div>`;
  el.classList.remove("show"); void el.offsetWidth; el.classList.add("show");
  clearTimeout(cardTimer);
  cardTimer = setTimeout(() => el.classList.remove("show"), 2900);
}
// the opening of a boss fight: bars close in, the camera finds the boss, a low sting, the name card
game.bossIntro = async (boss, sub) => {
  if (!boss) return;
  game.letterbox(true);
  game.startCine(boss, { dur: 1.7, dist: (4.2 + (boss.r || 0.5) * 2.2) * (boss.h || 1), lift: 1.2, axis: true }); // WP-22 lane 2: story axis frame
  sfx("clang", 0.55, 0.45);
  await game.wait(0.85);
  sfx("bolt", 0.45, 0.42);
  game.shake(0.12, 0.35);
  playBgm("boss", 0.4);
  bossCard(boss.name, sub || "");
  await game.wait(2.0);
};
// a boss falls: time slows, a white flash, the camera holds on the body until the scene that follows is over
function bossFall(e) {
  game.slowmo(1.5);
  game.flashWhite(0.55, 0.5);
  game.shake(0.45, 0.45);
  sfx("clang", 0.8, 0.55);
  game.letterbox(true);
  game.startCine(e, { dur: 1.0, dist: (4.0 + (e.r || 0.5) * 2.0) * (e.h || 1), lift: 1.3, auto: true, minT: 1.8 });
}
const _fwd = new THREE.Vector3(), _cp = new THREE.Vector3(), _cl = new THREE.Vector3();
game.witherAround = (x, z, r) => {
  witherAt(x, z, r);
  game.state.withered.push([Math.round(x * 10) / 10, Math.round(z * 10) / 10, r]);
};
game.heal = (n) => {
  const st = game.state;
  st.hp = Math.min(st.maxHp, st.hp + n);
  A.healArrows(game, 5);
  sfx("heal", 0.7);
};
const needExp = (lv) => 5 + 3 * lv;
game.gainExp = (n) => {
  const st = game.state;
  st.exp += n;
  while (st.exp >= needExp(st.lv)) {
    st.exp -= needExp(st.lv);
    st.lv++;
    st.maxHp = Math.max(st.maxHp, Math.min(20 + (st.flags.wolfFang ? 2 : 0), st.maxHp + 1)); // the white fang adds 2 over the cap
    st.hp = Math.min(st.maxHp, st.hp + 1);
    game.flinchT = 0.12;
    game.witherAround(game.player.x, game.player.z, 3.2);
    setTimeout(() => sfx("levelup", 0.8), 250);
  }
};
game.hurtPlayer = (dmg, src) => {
  const p = game.player, st = game.state;
  // trap arrows (pierce) still hit a rolling hero: only the hurt grace protects from them
  const graceLeft = (p.hurtUntil || 0) > game.time;
  const shielded = p.iframes > 0 && !(src && src.pierce && p.state === "roll" && !graceLeft);
  if (shielded || p.state === "dead" || game.scripting > 0) return false;
  st.hp = Math.max(0, st.hp - dmg);
  p.iframes = 0.9;
  p.hurtUntil = game.time + 0.9;
  p.flash = 0.12;
  sfx(dmg >= 2 ? "hero_eff_hurt_big" : "hero_eff_hurt", 0.9); // AU-3 (lane 2, V1 D-208 pattern): the hero's own pain
  const dx = p.x - src.x, dz = p.z - src.z, d = Math.hypot(dx, dz) || 1;
  p.knock = { x: (dx / d) * 8, z: (dz / d) * 8 };
  if (p.state !== "roll") { p.state = "hurt"; p.t = 0; }
  game.shake(0.18, 0.15);
  game.hitstop(0.05);
  if (st.hp <= 0) { p.state = "dead"; p.t = 0; game.script(death); }
  return true;
};
game.enemyDown = (e) => {
  if (e.boss) bossFall(e);
  if (C.onEnemyDown(game, e)) return;
  e.state = "dying"; e.t = 0;
  A.fallSfx(e, 0.8); // AU-3 (lane 2): beasts / people / skeletons fall with their own sound
  game.hitstop(0.12);
  game.shake(0.25, 0.2);
  if (e.kb) { e.kb.x *= 2; e.kb.z *= 2; }
  A.killArrows(game, e.x, e.z, 4);
  game.gainExp(e.exp);
};
game.finishCultist = (e) => {
  e.state = "dying"; e.t = 0; e.flash = 0.3;
  sfx("hit");
  A.fallSfx(e, 0.9); // AU-3 (lane 2)
  game.state.cult[e.cultist] = "dead";
  A.killArrows(game, e.x, e.z, 7);
  game.shake(0.2, 0.2);
  game.hitstop(0.12);
  game.gainExp(8);
  game.updateBgm();
};
// AU-2 (DESIGN_ADD 7.3) room/area reverb [send, tail s], same values as V1 VERB_AREA / V3 (plaza = V3 seoul)
const VERB_AREA = { village: [0.06, 0.8], ruins: [0.06, 0.8], field: [0.06, 0.8], mon: [0.25, 2.2], forest: [0.1, 1.0], tomb: [0.35, 2.6], plaza: [0.08, 1.2] };
game.updateBgm = () => {
  if (!game.player || game.mode !== "play") return;
  const boss = game.enemies.some((e) => e.boss && isActive(e) && !e.frozen) || (game.encounter && game.encounter.enemies.some((e) => e.boss && isActive(e)));
  const area = areaAt(game.player.x, game.player.z);
  playBgm(boss ? "boss" : C.AREA_BGM[area]);
  { const v = VERB_AREA[area] || [0.06, 0.8]; setReverb(v[0], v[1]); } // AU-2 V2: area reverb, the V1/V3 table by area (GD3 to review distances)
};
game.clearShots = () => A.clearShots(game);
game.focus = (t) => { if (t) { game.cam.focus = t; game.cam.focusT = 1.6; } };
game.teleport = (x, z, yaw) => {
  const p = game.player;
  p.x = x; p.z = z; p.yaw = yaw; p.knock = null;
  game.cam.yaw = yaw + Math.PI;
  game.cam.snap = true;
  if (game.cine) { game.cine = null; game.cineOut = 0; game.letterbox(false); }
  A.placeRig(p);
};
let arenaMesh = null;
game.showArena = (a) => {
  if (arenaMesh) { R.scene.remove(arenaMesh); arenaMesh = null; }
  if (!a) return;
  // the ash wall: thick at the ground, thinning upward, streaks of ash drifting up; dim and greenish in the crypt
  const dark = areaAt(a.x, a.z) === "tomb";
  const m = new THREE.Mesh(new THREE.CylinderGeometry(a.r + 0.3, a.r + 0.3, 5, 64, 1, true),
    new THREE.ShaderMaterial({
      uniforms: { col: { value: new THREE.Color(dark ? 0x7a9a60 : 0xd8d0c0) }, op: { value: dark ? 0.2 : 0.26 }, time: arenaTime },
      vertexShader: "varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform vec3 col; uniform float op; uniform float time; varying vec2 vU;
        void main(){ float s = 0.55 + 0.45 * sin(vU.x * 150.0 + sin(vU.x * 37.0) * 3.0) * sin(vU.y * 9.0 - time * 1.6 + vU.x * 60.0);
          float a = op * pow(1.0 - vU.y, 1.6) * s; gl_FragColor = vec4(col, a); }`,
      transparent: true, side: THREE.DoubleSide, depthWrite: false,
    }));
  m.position.set(a.x, ground(a.x, a.z) + 2.0, a.z);
  m.layers.set(LAYERS.FX);
  R.scene.add(m);
  arenaMesh = m;
};
const arenaTime = { value: 0 };

// ---------- dialogue ----------
const dlg = $("dlg"), dlgName = $("dlg-name"), dlgText = $("dlg-text"), dlgOpts = $("dlg-opts"), dlgNext = $("dlg-next");
function parseLine(s) {
  const m = s.match(/^([^:：(]{1,10})[:：]\s*(.*)$/);
  return m ? { name: m[1], text: m[2] } : { name: "", text: s };
}
game.say = (lines) => new Promise((res) => {
  lines = [].concat(lines);
  // let a slow-motion beat land before the words come
  const go = () => {
    if (game.slowT > 0.2) { setTimeout(go, 50); return; }
    game.dialog = { lines, i: 0, shown: 0, res, born: true, hold: 0 };
    showDialogLine();
    dlg.classList.remove("hidden");
  };
  go();
});
function showDialogLine() {
  const d = game.dialog;
  const l = parseLine(d.lines[d.i]);
  d.cur = l; d.shown = 0;
  storyVoice(d.lines[d.i]); // AU-5: the line's English voice (the previous one stops)
  dlgName.textContent = l.name;
  dlgName.style.display = l.name ? "" : "none";
  dlgText.textContent = "";
  dlgOpts.innerHTML = "";
  dlgNext.style.visibility = "hidden";
}
function stepDialog(dt) {
  const d = game.dialog;
  if (d.born) { d.born = false; return; }
  const full = d.cur.text.length;
  if (d.shown < full) {
    // a breath after "…" and at the end of a sentence, a shorter one after a comma
    if (d.hold > 0) d.hold -= dt;
    else {
      const from = Math.floor(d.shown);
      d.shown = Math.min(full, d.shown + dt * 40);
      for (let i = from; i < Math.floor(d.shown) && i < full - 1; i++) {
        const ch = d.cur.text[i], nx = d.cur.text[i + 1];
        const h = ch === "…" && nx !== "…" ? 0.26 : ".!?".includes(ch) && nx === " " ? 0.2 : ch === "," ? 0.09 : 0;
        if (h) { d.hold = h; d.shown = i + 1; break; }
      }
    }
    if (wasPressed("confirm")) { d.shown = full; d.hold = 0; }
    dlgText.textContent = d.cur.text.slice(0, Math.floor(d.shown));
    if (d.shown >= full) dlgNext.style.visibility = "visible";
    return;
  }
  if (wasPressed("confirm")) {
    d.i++;
    if (d.i >= d.lines.length) { game.dialog = null; storyVoice(null); dlg.classList.add("hidden"); d.res(); } // AU-5: the voice stops with the box
    else showDialogLine();
  }
}
function runMenu(el, options, start = 0) {
  if (document.pointerLockElement) document.exitPointerLock();
  return new Promise((res) => {
    el.innerHTML = "";
    let idx = start, born = true;
    const bornAt = performance.now();
    const btns = options.map((o, i) => {
      const b = document.createElement("button");
      b.className = "opt";
      b.innerHTML = o;
      b.addEventListener("pointerdown", (ev) => { ev.stopPropagation(); ev.preventDefault(); finish(i); });
      b.addEventListener("mouseenter", () => set(i));
      el.appendChild(b);
      return b;
    });
    const set = (i) => { idx = i; btns.forEach((b, k) => b.classList.toggle("sel", k === idx)); };
    set(start);
    function finish(i) {
      if (game.menu !== m) return;
      game.menu = null;
      el.innerHTML = "";
      sfx("ui", 0.6);
      res(i);
    }
    const m = {
      step() {
        if (born) { born = false; return; }
        if (wasPressed("up") || wasPressed("left")) { set((idx + options.length - 1) % options.length); sfx("ui", 0.3); }
        if (wasPressed("down") || wasPressed("right")) { set((idx + 1) % options.length); sfx("ui", 0.3); }
        // a confirm still held from skipping dialogue must not pick an option
        if (wasPressed("confirm") && performance.now() - bornAt > 350) finish(idx);
      },
    };
    game.menu = m;
  });
}
game.choose = async (prompt, options) => {
  const l = parseLine(prompt || "");
  dlg.classList.remove("hidden");
  dlgName.textContent = l.name;
  dlgName.style.display = l.name ? "" : "none";
  dlgText.textContent = l.text;
  dlgNext.style.visibility = "hidden";
  storyVoice(prompt || null); // AU-5: the choose prompt is voiced too (D-127 4)
  const i = await runMenu(dlgOpts, options);
  storyVoice(null);
  dlg.classList.add("hidden");
  return i;
};
function setCg(name) {
  game.cg = name;
  const el = $("cg");
  if (name) { el.style.backgroundImage = `url(assets/cg/${name}.jpg)`; el.classList.remove("hidden"); }
  else el.classList.add("hidden");
}
game.cut = async (name, lines, keep) => {
  await game.fade(1, 0.5);
  setCg(name);
  await game.fade(0, 0.7);
  if (lines && lines.length) await game.say(lines);
  if (keep) return;
  await game.fade(1, 0.5);
  setCg(null);
  if (game.mode === "play") game.fade(0, 0.6);
};
function showCenter(html) { $("center-text").innerHTML = html; $("center").classList.remove("hidden"); }
function hideCenter() { $("center").classList.add("hidden"); $("center-opts").innerHTML = ""; }
game.endCard = async (label, name, loop = false) => {
  await game.fade(1, 1.5);
  setCg(null);
  game.mode = "end";
  const meta = loadMeta();
  meta.endings = meta.endings || {};
  meta.endings[label] = true;
  if (loop) meta.loops = (meta.loops || 0) + 1;
  saveMeta(meta);
  localStorage.removeItem(SAVE_KEY);
  showCenter(`<div class="end-l">${label}</div><div class="end-n">${name}</div>`);
  await runMenu($("center-opts"), [loop ? "다시 깨어난다" : "처음으로"]);
  hideCenter();
  setTimeout(titleScreen, 0);
};

// ---------- save ----------
function loadMeta() { try { return JSON.parse(localStorage.getItem(META_KEY)) || {}; } catch { return {}; } }
function saveMeta(m) { localStorage.setItem(META_KEY, JSON.stringify(m)); }
game.saveGame = () => {
  const p = game.player;
  // the plaza is a side trip: a save made there puts the hero back at the wolf den
  const pos = p.x > 1500 ? { ...C.DEN_BACK } : { x: p.x, z: p.z, yaw: p.yaw };
  localStorage.setItem(SAVE_KEY, JSON.stringify({ state: game.state, pos }));
};
function readSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (s && s.pos && s.pos.x > 1500) s.pos = { ...C.DEN_BACK };
    return s;
  } catch { return null; }
}
function freshState(weapon, loop) {
  return {
    weapon, lv: 1, exp: 0, hp: 6, maxHp: 6, smith: 0, smithGiven: [false, false], progress: 0,
    cult: { raider: null, gate: null, owner: null, guard: null }, cleared: {}, withered: [], herbs: {},
    flags: {}, notes: {}, mural: [2, 0, 3, 1], loop, river: null,
  };
}

// ---------- world (re)start ----------
function clearActors() {
  for (const e of game.enemies) A.removeRig(e);
  game.enemies = [];
  A.clearShots(game);
  A.clearFx(game);
  if (game.player) A.removeRig(game.player);
  game.player = null;
  game.lock = null;
  game.feathers = null;
  COL.arena = null;
  game.showArena(null);
  game.encounter = null;
}
function startWorld(state, pos) {
  clearActors();
  setCg(null);
  game.state = state;
  resetWorld();
  for (const [x, z, r] of state.withered) witherAt(x, z, r);
  game.player = A.makePlayer(pos.x, pos.z, state.weapon, pos.yaw ?? Math.PI);
  game.cam.yaw = (pos.yaw ?? Math.PI) + Math.PI;
  game.cam.pitch = 0.3;
  C.setup(game);
  game.area = null;
  game.mode = "play";
  game.dyingT = null; game.slowT = 0; game.cine = null; game.cineOut = 0; game.cam.snap = true; game.letterbox(false);
}
// beside the altar slab (ALTAR in world.js), facing north toward the sword
const START = { x: -0.9, z: 122.6, yaw: Math.PI };

async function death() {
  // time slows, the colour drains, the camera cranes up and away
  game.dyingT = 0;
  game.slowmo(1.3);
  if (game.player) game.player.flash = 0;
  game.endCine();
  sfx("hero_down", 0.9); // AU-3 (lane 2): the hero falls
  await game.wait(1.4);
  await game.fade(1, 1.1);
  await game.say(["…쓰러졌다.", "…아직, 끝나지 않았다."]);
  const save = readSave();
  if (save) startWorld(save.state, save.pos);
  else { const st = game.state; st.hp = st.maxHp; startWorld(st, START); }
  game.updateBgm();
  await game.fade(0, 0.6);
}

// ---------- world update ----------
function nearestInteract() {
  const p = game.player;
  let best = null, bd = 1e9;
  const consider = (t, x, z, r) => { const d = Math.hypot(p.x - x, p.z - z); if (d < r && d < bd) { bd = d; best = t; } };
  for (const n of game.npcs) if (!n.hidden && n.talk && !n.noTalk) consider(n, n.x, n.z, 2.3);
  for (const o of game.objs) if (!o.hidden && o.act && !(o.herb && o.herb.taken)) consider(o, o.x, o.z, o.r);
  return best;
}
function separate() {
  const p = game.player;
  const solid = [...game.enemies.filter((e) => !e.dead && !e.intangible && e.state !== "dying"), ...game.npcs.filter((n) => !n.hidden && !n.lie)];
  for (const e of solid) {
    const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz), m = (e.r || 0.4) + p.r;
    if (d < m && d > 1e-4 && (p.state !== "roll" || e.kind === "npc")) A.move(p, (dx / d) * (m - d), (dz / d) * (m - d));
  }
  const es = game.enemies.filter((e) => !e.dead && !e.intangible && isActive(e));
  for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
    const a = es[i], b = es[j];
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), m = a.r + b.r;
    if (d < m && d > 1e-4) { const k = (m - d) / 2; A.move(a, (-dx / d) * k, (-dz / d) * k); A.move(b, (dx / d) * k, (dz / d) * k); }
  }
}
function pickLock() {
  const p = game.player, cy = game.cam.yaw;
  const fx = -Math.sin(cy), fz = -Math.cos(cy);
  let best = null, bs = 1e9;
  for (const e of game.enemies) {
    if (!isActive(e) || e.intangible) continue;
    const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
    if (d > 24) continue;
    const dot = (dx * fx + dz * fz) / (d || 1);
    const s = d * (1.6 - dot);
    if (s < bs) { bs = s; best = e; }
  }
  return best;
}
function updateWorld(dt) {
  const st = game.state, p = game.player;
  if (p.state === "dead") return;
  if (wasPressed("lock")) {
    if (game.lock) game.lock = null;
    else {
      game.lock = pickLock();
      if (!game.lock) { game.cam.focus = null; game.cam.snapYaw = p.yaw + Math.PI; }
      else sfx("ui", 0.4, 1.4);
    }
  }
  if (game.lock && (!isActive(game.lock) || Math.hypot(game.lock.x - p.x, game.lock.z - p.z) > 30)) {
    // the target fell: hop to the next one close by instead of dropping the lock mid-fight
    const fell = !isActive(game.lock);
    game.lock = null;
    if (fell) { const n = pickLock(); if (n && Math.hypot(n.x - p.x, n.z - p.z) < 8) game.lock = n; }
  }
  // the warp button (after the white wolf): its own click, Enter, or E / pad X when nothing else is in reach
  const warp = C.warpOption(game);
  if (warp && game.scripting === 0 && !game.dialog && !game.menu && (game.warpReq || (wasPressed("interact") && !p.carrying && !nearestInteract()))) {
    game.warpReq = false;
    game.script(() => warp.go(game));
    return;
  }
  game.warpReq = false;
  if (wasPressed("interact")) {
    if (p.carrying) C.dropShield(game);
    else {
      const t = nearestInteract();
      if (t) { game.script(() => t.act ? t.act(game, t) : t.talk(game, t)); return; }
    }
  }
  A.updatePlayer(game, dt);
  CM.tick(game, dt, false); // the summon (blocked at the plaza and in scripts by itself)
  for (const e of game.enemies) if (!e.dead) A.updateEnemy(game, e, dt);
  separate();
  A.updateShots(game, dt);
  C.update(game, dt);
  for (const e of game.enemies) if (e.dead) A.removeRig(e);
  game.enemies = game.enemies.filter((e) => !e.dead);
  const area = areaAt(p.x, p.z);
  if (area !== game.area) {
    const first = game.area === null;
    game.area = area;
    showArea(C.AREA_NAME[area], area);
    game.updateBgm();
    if (first && !st.flags.hint) { st.flags.hint = true; game.toast(C.controlsHint, 8); } // UI-CH D-160: rebuilt if the device changes
  }
}

// ---------- camera ----------
const _t = new THREE.Vector3(), _d = new THREE.Vector3(), _l = new THREE.Vector3();
function updateCamera(dt) {
  const cam = game.cam, p = game.player, c = R.camera;
  if (!p) return;
  cam.yaw -= input.look.x * 0.0026;
  cam.pitch = clamp(cam.pitch + input.look.y * 0.002, -0.35, 1.2);
  cam.dist = clamp(cam.dist + input.wheel * 0.7, 3.2, 12);
  if (Math.abs(input.look.x) + Math.abs(input.look.y) > 0) cam.focus = null;
  let lookTarget = null;
  if (game.lock) lookTarget = game.lock;
  else if (cam.focus && cam.focusT > 0) { lookTarget = cam.focus; cam.focusT -= dt; }
  if (lookTarget) {
    const want = Math.atan2(-(lookTarget.x - p.x), -(lookTarget.z - p.z));
    cam.yaw += angDiff(want, cam.yaw) * (1 - Math.exp(-dt * 6));
    cam.pitch = lerp(cam.pitch, 0.28, 1 - Math.exp(-dt * 3));
  } else if (cam.snapYaw != null) {
    cam.yaw += angDiff(cam.snapYaw, cam.yaw) * (1 - Math.exp(-dt * 10));
    if (Math.abs(angDiff(cam.snapYaw, cam.yaw)) < 0.02) cam.snapYaw = null;
  }
  if (game.dyingT != null) cam.pitch = lerp(cam.pitch, 0.85, 1 - Math.exp(-dt * 1.1));
  // a smoothed follow point: soft on steps and knockbacks, snapped after a teleport
  if (!cam.f) cam.f = new THREE.Vector3(p.x, p.y + 1.55, p.z);
  if (cam.snap || Math.hypot(cam.f.x - p.x, cam.f.z - p.z) > 4) cam.f.set(p.x, p.y + 1.55, p.z);
  else { const kx = 1 - Math.exp(-dt * 14), ky = 1 - Math.exp(-dt * 8); cam.f.x += (p.x - cam.f.x) * kx; cam.f.z += (p.z - cam.f.z) * kx; cam.f.y += (p.y + 1.55 - cam.f.y) * ky; }
  _t.copy(cam.f);
  _d.set(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch));
  let dist = cam.dist + (game.lock ? (game.locked ? 2.0 : 1.2) : 0); // pull back in boss arenas so charges stay on screen
  if (game.dyingT != null) dist += Math.min(game.dyingT, 2.5) * 1.3;
  const hit = camRay(_t, _l.copy(_t).addScaledVector(_d, dist + 0.4));
  const want = Math.min(dist, Math.max(1.0, hit - 0.4));
  // pull in at once when something gets between, ease back out
  if (cam.snap || cam.cd == null || want < cam.cd) cam.cd = want; else cam.cd += (want - cam.cd) * (1 - Math.exp(-dt * 3.5));
  cam.snap = false;
  cam.pos.copy(_t).addScaledVector(_d, cam.cd);
  const gy = ground(cam.pos.x, cam.pos.z) + 0.5;
  if (cam.pos.y < gy) cam.pos.y = gy;
  // underground (the buried tomb) the rock ceiling keeps the camera below it
  if (p.y < tombSurface() - 2) { const ceil = ceilAt(cam.pos.x, cam.pos.z); if (cam.pos.y > ceil) cam.pos.y = Math.max(ceil, p.y + 0.9); }
  if (game.lock) _l.set(lerp(p.x, game.lock.x, 0.4), p.y + 1.3, lerp(p.z, game.lock.z, 0.4));
  else _l.copy(_t);
  c.position.copy(cam.pos);
  // the cinematic camera (boss intros and falls), and its blend back to the follow camera
  if (game.cine) {
    const q = game.cine, e = q.target, h = e.h || 1, ey0 = e.y != null ? e.y : ground(e.x, e.z);
    const k0 = Math.min(1, q.t / q.dur), k = k0 * k0 * (3 - 2 * k0);
    const dd = q.dist * (1 - 0.08 * Math.min(q.t, 6) / 6);
    const sx = -q.dir.z * q.side, sz = q.dir.x * q.side;
    _cl.set(e.x, ey0 + 1.2 * h, e.z);
    _cp.set(e.x + q.dir.x * dd + sx * dd * 0.5, ey0 + q.lift * h + 0.1, e.z + q.dir.z * dd + sz * dd * 0.5);
    const ceil = ceilAt(_cp.x, _cp.z); if (_cp.y > ceil - 0.25) _cp.y = ceil - 0.25;
    const L = _cp.distanceTo(_cl), hh = camRay(_cl, _cp);
    if (hh < L) _cp.lerpVectors(_cl, _cp, Math.max(0.3, (hh - 0.3) / L));
    if (!game.cinePos) { game.cinePos = new THREE.Vector3(); game.cineLook = new THREE.Vector3(); }
    game.cinePos.lerpVectors(q.from, _cp, k);
    game.cineLook.lerpVectors(q.fromLook, _cl, k);
    c.position.copy(game.cinePos);
    _l.copy(game.cineLook);
  } else if (game.cineOut > 0 && game.cinePos) {
    const s = game.cineOut * game.cineOut * (3 - 2 * game.cineOut);
    c.position.lerp(game.cinePos, s);
    _l.lerp(game.cineLook, s);
  }
  if (game.shakeT > 0) {
    const a = game.shakeA;
    c.position.x += (Math.random() * 2 - 1) * a; c.position.y += (Math.random() * 2 - 1) * a; c.position.z += (Math.random() * 2 - 1) * a;
  }
  c.lookAt(_l);
}

// ---------- HUD ----------
const HEART_PATH = "M7 12.5 L1.6 7 C-0.4 4.8 0.8 1 3.8 1 C5.3 1 6.3 2 7 3.1 C7.7 2 8.7 1 10.2 1 C13.2 1 14.4 4.8 12.4 7 Z";
let heartKey = "";
function drawHearts(st) {
  const key = st.hp + "/" + st.maxHp;
  if (key === heartKey) return;
  heartKey = key;
  const n = Math.ceil(st.maxHp / 2);
  let html = "";
  for (let i = 0; i < n; i++) {
    const f = Math.max(0, Math.min(2, st.hp - i * 2));
    html += `<svg viewBox="0 0 14 14"><defs><clipPath id="hc${i}"><rect x="0" y="0" width="${f === 1 ? 7 : 14}" height="14"/></clipPath></defs>` +
      `<path d="${HEART_PATH}" class="hb"/>` + (f > 0 ? `<path d="${HEART_PATH}" class="hf" clip-path="url(#hc${i})"/>` : "") + `</svg>`;
  }
  $("hearts").innerHTML = html;
}
const _v = new THREE.Vector3();
function project(x, y, z) {
  _v.set(x, y, z).project(R.camera);
  if (_v.z > 1) return null;
  return { x: (_v.x * 0.5 + 0.5) * innerWidth, y: (-_v.y * 0.5 + 0.5) * innerHeight };
}
function updateHud() {
  const st = game.state, p = game.player;
  const playing = game.mode === "play" && st && !game.cg;
  $("hud").classList.toggle("hidden", !playing);
  if (!playing) { $("boss").classList.add("hidden"); $("prompt").classList.add("hidden"); $("reticle").classList.add("hidden"); return; }
  drawHearts(st);
  $("lv").textContent = "LV " + st.lv;
  $("expfill").style.width = (100 * st.exp / needExp(st.lv)) + "%";
  $("goal").textContent = C.objective(st); // one line of where to go next
  const boss = game.enemies.find((e) => e.boss && isActive(e) && !e.frozen);
  $("boss").classList.toggle("hidden", !boss);
  if (boss) {
    $("boss-name").textContent = boss.name;
    $("bossfill").style.width = (100 * Math.max(0, boss.hp) / boss.maxHp) + "%";
    $("boss-shield").style.display = boss.shieldHp > 0 ? "" : "none";
    if (boss.shieldHp > 0) $("shieldfill").style.width = (100 * boss.shieldHp / 10) + "%";
  }
  const warp = !game.dialog && !game.menu && game.scripting === 0 && p.state !== "dead" ? C.warpOption(game) : null;
  const wb = $("warp");
  wb.classList.toggle("hidden", !warp);
  if (warp && wb.textContent !== warp.label) wb.textContent = warp.label; // the label only (the wolf's gift reads just "???"); E / Enter / pad X also press it
  const it = !game.dialog && !game.menu && game.scripting === 0 && p.state !== "dead" ? (p.carrying ? { drop: true, x: p.x, z: p.z } : nearestInteract()) : null;
  const pr = $("prompt");
  if (it) {
    const h = it.kind === "npc" ? 2.3 * (it.rig.root.scale.x) : 1.6;
    const s = project(it.x, ground(it.x, it.z) + h, it.z);
    if (s) {
      const key = input.last === "pad" ? "X" : input.last === "touch" ? "조사" : "E"; // UI-CH D-160
      pr.innerHTML = `<b>${key}</b> ${it.drop ? "내려놓는다" : it.kind === "npc" ? "말을 건다" : it.label}`;
      pr.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -100%)`;
      pr.classList.remove("hidden");
    } else pr.classList.add("hidden");
  } else pr.classList.add("hidden");
  const rt = $("reticle");
  if (game.lock) {
    const s = project(game.lock.x, game.lock.y + 1.2 * (game.lock.h || 1), game.lock.z);
    if (s) { rt.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -50%)`; rt.classList.remove("hidden"); }
    else rt.classList.add("hidden");
  } else rt.classList.add("hidden");
}

// ---------- post (fade / wither / low hp) ----------
function updatePost(dt) {
  const u = R.post.uniforms, st = game.state;
  const w = st && game.mode === "play" ? Math.min(1, (st.lv - 1) / 9) : 0;
  const mood = game.mode === "play" ? W.mood : null;
  u.sat.value = (mood ? mood.sat : 1) * (1 - 0.55 * w);
  u.sepia.value = 0.3 * w;
  u.bright.value = 1 - 0.08 * w;
  u.vign.value = mood ? mood.vign : 0.35;
  if (!mood) { u.expo.value = 0.85; u.contrast.value = 1.05; u.lift.value.set(1, 1, 1); u.gain.value.set(1, 1, 1); }
  grassU.wither.value = 0.65 * w;
  const low = st && game.mode === "play" && st.hp > 0 && st.hp <= Math.max(2, Math.floor(st.maxHp * 0.25));
  u.redEdge.value = low ? 0.35 + 0.15 * Math.sin(game.time * 5) : 0;
  // dying: the colour drains to grey, the edges go dark red
  if (game.dyingT != null) { const k = Math.min(1, game.dyingT / 1.3); u.sat.value *= 1 - 0.9 * k; u.redEdge.value = Math.max(u.redEdge.value, 0.55 * k); u.vign.value += 0.45 * k; }
  // a white flash that fades (lightning, the light beam)
  game.whiteT = Math.max(0, (game.whiteT || 0) - dt);
  u.white.value = game.whiteT > 0 ? game.whiteA * (game.whiteT / game.whiteD) : 0;
  u.fade.value = 0;
  $("fader").style.opacity = game.fadeV;
}

// ---------- screens ----------
async function pauseMenu() {
  game.paused = true;
  showCenter(`<div class="p-title">잠시 멈춤</div><div class="p-help" id="p-ctrl">${C.controlsHint()}</div>`); // UI-CH D-160: one line for the device in use
  let i;
  // the music toggle keeps the menu open so the change can be heard at once
  while ((i = await runMenu($("center-opts"), ["계속하기", musicLabel(), "타이틀로"], i ?? 0)) === 1) toggleMusic();
  hideCenter();
  game.paused = false;
  if (i === 2) titleScreen();
}
async function newGame() {
  const meta = loadMeta();
  const st = freshState(null, meta.loops || 0);
  game.mode = "intro";
  game.state = st;
  game.scripting++;
  try { await C.intro(game); } finally { game.scripting = Math.max(0, game.scripting - 1); }
  startWorld(st, START);
  game.updateBgm();
  await game.fade(0, 0.8);
}
async function continueGame() {
  const s = readSave();
  await game.fade(1, 0.3);
  startWorld(s.state, s.pos);
  game.updateBgm();
  await game.fade(0, 0.6);
}
async function titleScreen() {
  game.mode = "title";
  game.dialog = null; game.menu = null; game.scripting = 0; game.paused = false;
  dlg.classList.add("hidden");
  hideCenter();
  setCg("title");
  game.fadeV = 1;
  game.fade(0, 1.0);
  playBgm("title");
  const meta = loadMeta();
  const seen = Object.keys(meta.endings || {}).sort();
  $("title-seen").textContent = seen.length ? "본 결말: " + seen.join(" · ") : "";
  $("title").classList.remove("hidden");
  const hasSave = !!readSave();
  const opts = hasSave ? ["이어하기", "새로 시작"] : ["새로 시작"];
  const i = await runMenu($("title-opts"), opts);
  $("title").classList.add("hidden");
  if (hasSave && i === 0) await continueGame();
  else await newGame();
}

// ---------- main loop ----------
let last = performance.now(), lastTick = 0;
function tick(now) {
  lastTick = performance.now();
  try { step(now); } catch (e) { console.error("frame error:", (e && e.stack) || e); window.__lastError = String((e && e.stack) || e); }
}
function frame(now) { tick(now); requestAnimationFrame(frame); }
setInterval(() => { if (performance.now() - lastTick > 100) tick(performance.now()); }, 16);
function step(now) {
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (dt <= 0) return;
  game.time += dt;
  W.time = game.time;
  arenaTime.value = game.time;
  updateInput(dt);
  if (wasPressed("music")) toggleMusic();
  if (game.fadeV !== game.fadeTarget) {
    const s = game.fadeSpeed * dt;
    game.fadeV = game.fadeV < game.fadeTarget ? Math.min(game.fadeTarget, game.fadeV + s) : Math.max(game.fadeTarget, game.fadeV - s);
  }
  if (game.fadeV === game.fadeTarget && game.fadeRes) { const r = game.fadeRes; game.fadeRes = null; r(); }
  game.shakeT = Math.max(0, game.shakeT - dt);
  game.flinchT = Math.max(0, game.flinchT - dt);
  let wdt = dt;
  if (game.hitstopT > 0) { game.hitstopT -= dt; wdt = dt * 0.08; }
  // slow motion eases back to full speed
  if (game.slowT > 0) { game.slowT = Math.max(0, game.slowT - dt); const k = 1 - game.slowT / game.slowD; wdt *= 0.16 + 0.84 * k * k; }
  if (game.dyingT != null) game.dyingT += dt;
  if (game.cine) {
    game.cine.t += dt;
    if (game.cine.auto && game.cine.t > game.cine.minT && game.scripting === 0 && !game.dialog && !game.menu) game.endCine();
  }
  game.cineOut = Math.max(0, game.cineOut - dt / 0.7);
  const canPlay = game.mode === "play" && game.player && !game.paused;
  input.wantPointerLock = canPlay && !game.menu;
  if (game.menu) game.menu.step();
  else if (game.dialog) stepDialog(dt);
  else if (canPlay && game.scripting === 0) {
    if (wasPressed("menu")) pauseMenu();
    else updateWorld(wdt);
  }
  if (canPlay) {
    const p = game.player;
    if (game.scripting || game.dialog || game.menu) p.moving = 0;
    A.animatePlayer(game, wdt);
    CM.armPose(game, wdt); // the summon left-arm pose over the animated rig (D-153)
    for (const e of game.enemies) A.animateEnemy(game, e, wdt);
    for (const n of game.npcs) A.updateNpc(game, n, game.scripting ? wdt * (game.dialog ? 1 : 1) : wdt);
    C.animate(game, wdt);
    GW.update(game, wdt);
    A.updateFx(game, wdt);
    updateCamera(dt);
    GW.camera(game, dt);
    CM.draw(game, dt);
    updateEnv(dt, p, R.camera.position);
    if (game.fogBoost > 0) { R.scene.fog.near *= 1 - 0.8 * game.fogBoost; R.scene.fog.far *= 1 - 0.65 * game.fogBoost; }
    // footprints stay put now (they no longer shy away from the hero), so they are placed once when built
  }
  CM.guard(game); // a dialogue, menu or script inside the 0.30 s cast cancels it (D-129)
  updatePost(dt);
  updateHud();
  if (!game.cg && game.player) render();
  else { R.renderer.setRenderTarget(null); R.renderer.setClearColor(0x000000, 1); R.renderer.clear(); }
  endFrameInput();
}

// ---------- touch ----------
function initTouch() {
  const touch = $("touch"), stick = $("stick"), knob = $("knob");
  // UI-CH D-160: core.js setLast() shows/hides the strip by the last-used device (a touch brings it back)
  let sid = null, sc = null;
  const moveStick = (e) => {
    let dx = (e.clientX - sc.x) / sc.R, dy = (e.clientY - sc.y) / sc.R;
    const l = Math.hypot(dx, dy);
    if (l > 1) { dx /= l; dy /= l; }
    input.touch.stick = l < 0.2 ? { x: 0, y: 0 } : { x: dx, y: dy };
    knob.style.transform = `translate(${dx * sc.R * 0.55}px,${dy * sc.R * 0.55}px)`;
  };
  stick.addEventListener("pointerdown", (e) => {
    sid = e.pointerId;
    const r = stick.getBoundingClientRect();
    sc = { x: r.left + r.width / 2, y: r.top + r.height / 2, R: r.width / 2 };
    stick.setPointerCapture(sid);
    moveStick(e);
  });
  stick.addEventListener("pointermove", (e) => { if (e.pointerId === sid) moveStick(e); });
  const end = (e) => { if (e.pointerId === sid) { sid = null; input.touch.stick = { x: 0, y: 0 }; knob.style.transform = ""; } };
  stick.addEventListener("pointerup", end);
  stick.addEventListener("pointercancel", end);
  for (const b of touch.querySelectorAll("button[data-a]")) {
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault(); e.stopPropagation();
      const a = b.dataset.a;
      input.touch.buttons.add(a);
      if (a === "attack" || a === "interact") input.touch.buttons.add("confirm");
    });
  }
  // drag on the canvas turns the camera
  let lid = null, lp = null;
  canvas.addEventListener("pointerdown", (e) => { if (e.pointerType !== "touch") return; lid = e.pointerId; lp = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerId !== lid) return;
    input.touch.look.x += (e.clientX - lp.x) * 1.6; input.touch.look.y += (e.clientY - lp.y) * 1.6;
    lp = { x: e.clientX, y: e.clientY };
  });
  const lend = (e) => { if (e.pointerId === lid) lid = null; };
  canvas.addEventListener("pointerup", lend);
  canvas.addEventListener("pointercancel", lend);
  $("dlg").addEventListener("pointerdown", () => input.pressed.add("confirm"));
  // the warp button: click / tap it, or press Enter while it shows
  $("warp").addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); game.warpReq = true; });
  addEventListener("keydown", (e) => { if (e.code === "Enter" && !$("warp").classList.contains("hidden") && !game.dialog && !game.menu) game.warpReq = true; });
}

// ---------- boot ----------
async function boot() {
  initRenderer(canvas);
  initInput(canvas);
  initTouch();
  const unlock = () => { initAudio().then(() => preloadStoryVoice()); removeEventListener("keydown", unlock); removeEventListener("pointerdown", unlock); };
  addEventListener("keydown", unlock);
  addEventListener("pointerdown", unlock);
  try {
    $("loading").textContent = "세상을 빚는 중…";
    await new Promise((r) => setTimeout(r, 30));
    const tex = await new THREE.TextureLoader().loadAsync("assets/cg/mural.jpg");
    tex.colorSpace = THREE.SRGBColorSpace;
    buildWorld(R.scene, tex);
    buildPlaza(R.scene);
    addFireFx(); // the plaza torches too
    // warm up shaders
    R.camera.position.set(0, 20, 150); R.camera.lookAt(0, 0, 100);
    R.renderer.compile(R.scene, R.camera);
  } catch (e) {
    console.error(e);
    $("loading").textContent = "세상을 불러오지 못했다: " + e.message;
    return;
  }
  $("loading").classList.add("hidden");
  requestAnimationFrame(frame);
  titleScreen();
}
boot();

// ---------- background music on/off (M key, or the pause menu) ----------
function musicLabel() { return `배경음악: ${audio.bgmOn ? "켜짐" : "꺼짐"}`; }
function toggleMusic() {
  setBgmOn(!audio.bgmOn);
  game.toast(musicLabel() + "  (M)", 1.6);
}
