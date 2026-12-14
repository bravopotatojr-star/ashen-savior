// Game state machine, main loop, rendering, UI, dialogue, save/load.
import {
  W, H, IMG, toScreen, loadAssets, initInput, updateInput, endFrameInput, wasPressed, input,
  initAudio, playBgm, setReverb, sfx, pixelText, norm, setBgmOn, audio, onLastChange,
} from "./engine.js";
import { ROOMS, buildRoom, drawFloor, roomDrawables, exitAt, arrivalPoint, EDGE, clearDecorNear, roomSize, RS } from "./world.js";
import * as WL from "./world.js";
import * as A from "./actors.js";
import * as C from "./content.js";
import * as M from "./mood.js";
import * as D from "./dodge.js";
import * as GW from "./gwevent.js"; // hidden plaza event
import * as CM from "./cheolmissile.js"; // the reward magic after the plaza win (DESIGN_ADD 5)
import { storyVoice, preloadStoryVoice } from "./storyvoice.js"; // AU-5 story voices (D-127 4)

const SAVE_KEY = "ashen-savior-save-v1", META_KEY = "ashen-savior-meta-v1";
const $ = (id) => document.getElementById(id);
const canvas = $("screen");
const g = canvas.getContext("2d");
const buf = document.createElement("canvas"); buf.width = W * 2; buf.height = H * 2;
const bg = buf.getContext("2d");
const darkC = document.createElement("canvas"); darkC.width = W * 2; darkC.height = H * 2;
const dg = darkC.getContext("2d");
for (const c of [g, bg]) { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high"; }

const AREA_BGM = { village: "village", mon: "dungeon", forest: "forest", tomb: "tomb" };
// AU-2 room reverb (DESIGN_ADD 7.3): [send, tail seconds] by room, then by area
const VERB_ROOM = { v0: [0.12, 1.6], f5: [0.18, 1.4], t2: [0.3, 2.4], t3: [0.28, 3.0], gw: [0.08, 1.2] };
const VERB_AREA = { village: [0.06, 0.8], river: [0.06, 0.8], mon: [0.25, 2.2], forest: [0.1, 1.0], tomb: [0.35, 2.6], plaza: [0.08, 1.2] };
const isActive = (e) => !e.dead && !["kneel", "down", "dying"].includes(e.state);

export const game = {
  mode: "loading", state: null, room: null, player: null, enemies: [], npcs: [], objs: [], shots: [], fx: [],
  time: 0, scripting: 0, dialog: null, menu: null, cg: null, fadeV: 1, fadeTarget: 1, fadeSpeed: 1, fadeRes: null,
  shakeT: 0, shakeA: 0, flinchT: 0, paused: false, msgCool: 0, feathers: null,
};
window.__game = game;
window.__input = input; // console testing: __input.keys.add("dash") / .add("right") hold keys

// ---------- layout ----------
function layout() {
  const s = Math.min(innerWidth / W, innerHeight / H);
  const scale = s >= 2 ? Math.floor(s) : s;
  const wrap = $("wrap");
  wrap.style.width = W * scale + "px";
  wrap.style.height = H * scale + "px";
  wrap.style.setProperty("--s", scale);
}
addEventListener("resize", layout);
layout();
function toCanvas(cx, cy) {
  const r = canvas.getBoundingClientRect();
  return { x: ((cx - r.left) / r.width) * W, y: ((cy - r.top) / r.height) * H };
}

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
game.shake = (a, t) => { game.shakeA = Math.max(game.shakeA * (game.shakeT > 0 ? 1 : 0), a); game.shakeT = Math.max(game.shakeT, t); };
game.hitstop = (t) => { game.hitstopT = Math.max(game.hitstopT || 0, t); };
// a white flash over the whole screen (lightning, blinding light)
game.whiteFlash = (a, dur) => { game.wfA = a; game.wfDur = dur; game.wfT = game.time; };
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
// say so when a pad shows up or drops, so it is clear whether the game sees it
window.addEventListener("gamepadconnected", () => game.toast("게임패드 연결됨", 2.5));
window.addEventListener("gamepaddisconnected", () => game.toast("게임패드 연결 끊김", 2.5));
game.spark = (x, y, n = 4, col = "#e8dcc0") => {
  const s = toScreen(x, y);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = 20 + Math.random() * 40;
    game.fx.push({ kind: "spark", sx: s.x, sy: s.y - 12, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, t: 0, dur: 0.35, col });
  }
};
game.witherAround = (x, y, r) => {
  const w = game.room.withered, n = roomSize(game.room);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (Math.hypot(i + 0.5 - x, j + 0.5 - y) < r) w[`${i},${j}`] = true;
  }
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
    st.maxHp = Math.min(20, st.maxHp + 1);
    st.hp = Math.min(st.maxHp, st.hp + 1);
    game.flinchT = 0.12;
    game.witherAround(game.player.x, game.player.y, 1.8 * RS);
    setTimeout(() => sfx("levelup", 0.8), 250);
  }
};
game.hurtPlayer = (dmg, src) => {
  const p = game.player, st = game.state;
  // trap arrows (pierce) still hit a rolling hero: only the hurt grace protects from them
  const graceLeft = (p.hurtUntil || 0) > game.time;
  const shielded = p.iframes > 0 && !(src && src.pierce && p.state === "roll" && !graceLeft);
  if (shielded && p.state === "roll" && !graceLeft && src && !src.pierce && dmg > 0) D.perfectDodge(game);
  if (shielded || p.state === "dead" || game.scripting > 0) return false;
  st.hp = Math.max(0, st.hp - dmg);
  p.iframes = 0.9;
  p.hurtUntil = game.time + 0.9;
  p.flash = 0.12;
  sfx(dmg >= 2 ? "hero_eff_hurt_big" : "hero_eff_hurt", 0.9); // AU-3: the hero's own pain (rotates _2)
  const d = norm(p.x - src.x, p.y - src.y);
  p.knock = { x: d.x * 5, y: d.y * 5 };
  if (p.state !== "roll") { p.state = "hurt"; p.t = 0; }
  game.shake(2, 0.15);
  if (st.hp <= 0) {
    p.state = "dead"; p.t = 0;
    // the fall: colour drains, the music dies, a low thud
    game.deathT = game.time;
    game.shake(4, 0.35);
    sfx("hero_down", 0.9); // AU-3: the hero falls
    playBgm("_hush", 1.2);
    game.script(death);
  }
  return true;
};
game.enemyDown = (e) => {
  if (e.boss) {
    // a boss falls: flash, heavy stop, and a held beat before the next line
    game.whiteFlash(0.5, 0.7);
    game.shake(5, 0.5);
    game.hitstop(0.35);
    sfx("sting", 0.3, 1.25); // AU-2 r2: same ratio as the boss sting (0.9 -> 0.5)
    game.beatUntil = performance.now() + 750;
  }
  if (C.onEnemyDown(game, e)) return;
  e.state = "dying"; e.t = 0;
  A.fallSfx(e, 0.8); // AU-3: beasts / people / skeletons fall with their own sound
  game.hitstop(0.12);
  game.shake(3, 0.2);
  if (e.kb) { e.kb.x *= 2; e.kb.y *= 2; }
  A.killArrows(game, e.x, e.y, 4);
  game.gainExp(e.exp);
};
game.finishCultist = (e) => {
  e.state = "dying"; e.t = 0; e.flash = 0.3;
  sfx("hit");
  A.fallSfx(e, 0.9); // AU-3
  game.state.cult[e.cultist] = "dead";
  game.hitstop(0.12);
  A.killArrows(game, e.x, e.y, 7);
  game.shake(2, 0.2);
  game.gainExp(8);
  game.updateBgm();
};
game.updateBgm = () => {
  if (!game.room) return;
  const def = game.room.def;
  let b = def.bgm;
  if (b === "boss" && !game.enemies.some((e) => e.boss && isActive(e))) b = AREA_BGM[def.area];
  // a boss still waiting for its intro: hold the music until the name card hits
  else if (b === "boss" && game.enemies.some((e) => e.boss && e.frozen && isActive(e))) b = "_hush";
  playBgm(b);
};

// ---------- staging: title cards, boss intros ----------
const BOSS_NAME = {
  gateknight: ["문지기 기사", "교단의 문지기"], bear: ["숲의 곰", "짐승지기의 짐승"], axechief: ["산적 두목", "양날도끼"],
  wolf: ["흰 늑대", "선돌의 백랑"], witch: ["무덤의 마녀", "죽은 자를 깨우는 자"], leader: ["우두머리", "흰 머리의 나그네"],
};
const cardEl = $("card");
let cardTimer = 0;
function showCard(name, sub, kind, secs = 2.8) {
  cardEl.className = "hidden";
  cardEl.innerHTML = (sub ? `<div class="c-sub">${sub}</div>` : "") + `<div class="c-name">${name}</div><div class="c-line"></div>`;
  void cardEl.offsetWidth; // restart the animation
  cardEl.className = kind;
  cardEl.style.setProperty("--dur", secs + "s");
  clearTimeout(cardTimer);
  cardTimer = setTimeout(() => cardEl.classList.add("hidden"), secs * 1000);
}
// letterbox in, camera drifts to the boss while it speaks
game.bossFocus = async (e) => {
  if (!e) return;
  game.lb = 1;
  game.camFocus = e;
  await game.wait(0.9);
};
// name card + sting, music starts, camera eases back to the hero
game.bossCard = async (e) => {
  if (!e) return;
  const nm = BOSS_NAME[e.type] || [""];
  showCard(nm[0], nm[1], "boss", 2.8);
  sfx("sting", 0.5); // AU-2 r2: the file peaks hot (LRA 20, TP -0.4); 0.9 measured M -4.5 on its own
  game.shake(3, 0.45);
  if (game.room.def.bgm === "boss") playBgm("boss", 0.3);
  await game.wait(1.3);
  game.lb = 0;
  game.camFocus = null;
  game.camEase = game.time + 1.5;
};

// ---------- dialogue ----------
const dlg = $("dlg"), dlgName = $("dlg-name"), dlgText = $("dlg-text"), dlgOpts = $("dlg-opts"), dlgNext = $("dlg-next");
function parseLine(s) {
  const m = s.match(/^([^:：(]{1,8})[:：]\s*(.*)$/);
  return m ? { name: m[1], text: m[2] } : { name: "", text: s };
}
// after a boss falls the frame holds for a beat before anyone speaks
game.say = async (lines) => {
  const beat = (game.beatUntil || 0) - performance.now();
  if (beat > 0) await game.wait(beat / 1000);
  return sayNow(lines);
};
const sayNow = (lines) => new Promise((res) => {
  lines = [].concat(lines);
  game.dialog = { lines, i: 0, shown: 0, res, born: true };
  showDialogLine();
  dlg.classList.remove("hidden");
});
function showDialogLine() {
  const d = game.dialog;
  const l = parseLine(d.lines[d.i]);
  d.cur = l; d.shown = 0; d.hold = 0;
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
    if (wasPressed("confirm")) d.shown = full;
    else if (d.hold > 0) d.hold -= dt;
    else {
      // a little slower than before, with a breath after ellipses and sentence ends
      const before = Math.floor(d.shown);
      d.shown = Math.min(full, d.shown + dt * 34);
      const now = Math.floor(d.shown);
      if (now > before && now < full) {
        const ch = d.cur.text[now - 1];
        d.hold = ch === "…" ? 0.28 : ".!?—".includes(ch) ? 0.2 : ch === "," ? 0.08 : 0;
        if (d.hold) d.shown = now;
      }
    }
    dlgText.textContent = d.cur.text.slice(0, Math.floor(d.shown));
    if (d.shown >= full) dlgNext.style.visibility = "visible";
    return;
  }
  if (wasPressed("confirm")) {
    d.i++;
    if (d.i >= d.lines.length) {
      game.dialog = null; storyVoice(null); // AU-5: the box closes, the voice stops
      dlg.classList.add("hidden");
      d.res();
    } else showDialogLine();
  }
}
function runMenu(el, options, start = 0) {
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
game.cut = async (name, lines) => {
  await game.fade(1, 0.5);
  game.cg = name;
  await game.fade(0, 0.7);
  if (lines && lines.length) await game.say(lines);
};
function showCenter(html) { $("center-text").innerHTML = html; $("center").classList.remove("hidden"); }
function hideCenter() { $("center").classList.add("hidden"); $("center-opts").innerHTML = ""; }

game.endCard = async (label, name, loop = false) => {
  await game.fade(1, 1.5);
  game.cg = null; game.room = null; game.mode = "end";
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
// save version 2: rooms are 30x30 tiles (RS x the old 10x10); older saves are scaled up on load
const SAVE_VERSION = 2;
game.saveGame = () => {
  const p = game.player;
  localStorage.setItem(SAVE_KEY, JSON.stringify({ v: SAVE_VERSION, state: game.state, room: game.room.id, pos: { x: p.x, y: p.y } }));
};
function migrateSave(s) {
  if (!s || s.v >= SAVE_VERSION) return s;
  if (s.pos) s.pos = { x: s.pos.x * RS, y: s.pos.y * RS };
  // withered floor tiles: each old tile becomes an RS x RS block (herb keys stay on the design grid)
  const wd = (s.state && s.state.withered) || {};
  for (const id of Object.keys(wd)) {
    const old = wd[id] || {}, neu = {};
    for (const key of Object.keys(old)) {
      if (!old[key]) continue;
      const [i, j] = key.split(",").map(Number);
      for (let b = 0; b < RS; b++) for (let a = 0; a < RS; a++) neu[`${i * RS + a},${j * RS + b}`] = true;
    }
    wd[id] = neu;
  }
  s.v = SAVE_VERSION;
  return s;
}
function readSave() { try { return migrateSave(JSON.parse(localStorage.getItem(SAVE_KEY))); } catch { return null; } }
game.readSave = readSave;

function freshState(weapon, loop) {
  return {
    weapon, lv: 1, exp: 0, hp: 6, maxHp: 6, smith: 0, smithGiven: [false, false], progress: 0,
    cult: { raider: null, gate: null, owner: null, guard: null }, cleared: {}, withered: {}, herbs: {},
    flags: {}, notes: {}, mural: [2, 0, 3, 1], loop, river: null,
  };
}

// ---------- rooms ----------
function leaveRoom() {
  const st = game.state;
  for (const e of game.enemies) {
    if (e.state === "kneel" && e.cultist && st.cult[e.cultist] === "kneel") st.cult[e.cultist] = "spared";
  }
  if (st.cult.raider === "spared" && st.progress >= 1) st.cult.raider = "captured";
}
function enterRoom(id, edge, pos) {
  const st = game.state;
  const prevId = game.room && game.room.id;
  game.room = buildRoom(id, st);
  { const v = VERB_ROOM[id] || VERB_AREA[game.room.def.area] || [0.06, 0.8]; setReverb(v[0], v[1]); }
  game.enemies = []; game.npcs = []; game.objs = []; game.shots = []; game.fx = []; game.feathers = null;
  const p = game.player;
  const a = pos || arrivalPoint(edge, game.room);
  p.x = a.x; p.y = a.y;
  p.carrying = null; p.knock = null; p.dashing = false; p.moving = false; p.tiltT = 0;
  if (p.state !== "dead") { p.state = "idle"; p.t = 0; }
  if (edge) p.face = { ne: { x: 0, y: 1 }, sw: { x: 0, y: -1 }, nw: { x: 1, y: 0 }, se: { x: -1, y: 0 } }[edge];
  C.populate(game, id);
  // scattered decoration never boxes in anyone the story placed (or where they walk to)
  const spots = [{ x: p.x, y: p.y }];
  for (const n of game.npcs) {
    spots.push({ x: n.x, y: n.y });
    if (n.wander) spots.push({ x: n.x, y: n.y, r: n.wander + 1.5 });
    if (n.hideTo) for (let k = 1; k <= 8; k++) spots.push({ x: n.x + ((n.hideTo.x - n.x) * k) / 8, y: n.y + ((n.hideTo.y - n.y) * k) / 8 });
  }
  for (const o of game.objs) spots.push({ x: o.x, y: o.y, r: Math.max(1.8, (o.r || 1) + 0.6) });
  for (const e of game.enemies) spots.push({ x: e.x, y: e.y, r: e.boss ? 3 : 1.8 });
  clearDecorNear(game.room, spots);
  // a migrated old save may put the hero inside something: step out to the nearest free spot
  if (!WL.canStand(game.room, p.x, p.y, p.r)) {
    found: for (let r = 0.5; r < 8; r += 0.5) for (let k = 0; k < 16; k++) {
      const x = p.x + Math.cos((k / 16) * Math.PI * 2) * r, y = p.y + Math.sin((k / 16) * Math.PI * 2) * r;
      if (WL.canStand(game.room, x, y, p.r)) { p.x = x; p.y = y; break found; }
    }
  }
  game.room.hadEnemies = game.enemies.some((e) => !e.boss && !e.cultist);
  game.camFocus = null; game.lb = 0; game.deathT = null;
  game.updateBgm();
  // a new region gets a title card; a room in the same region (or a boss room about to stage its own intro) a small toast
  const mk = M.moodKey(game.room);
  if (prevId !== id) {
    const bossWaits = game.enemies.some((e) => e.boss && e.frozen);
    if ((mk !== lastMood || !prevId) && !bossWaits) showCard(ROOMS[id].name, "", "area", 3.2);
    else game.toast(ROOMS[id].name);
  }
  lastMood = mk;
}
let lastMood = null;
game.goRoom = async (id, edge, pos, info) => {
  game.scripting++;
  try {
    const tr = M.transitionKind(game, id, edge, pos, info, CAM); // WP-09 lane 2: wipe / match cut / hard cut / fade (shots 4)
    if (game.room || game.cg) await M.transitionOut(game, tr);
    if (game.room) leaveRoom();
    game.cg = null;
    enterRoom(id, edge, pos);
    if (tr.keepCam) { CAM.room = game.room; CAM.x = tr.keepCam.x; CAM.y = tr.keepCam.y; } // WP-09 lane 2: lost = same frame
    await M.transitionIn(game, tr); // WP-09 lane 2
    await C.onEnter(game, id, info);
  } catch (e) { console.error(e); }
  finally { game.scripting = Math.max(0, game.scripting - 1); }
};

async function death() {
  await game.wait(0.8);
  await game.fade(1, 0.9);
  await game.say(["…쓰러졌다.", "…아직, 끝나지 않았다."]);
  const save = readSave();
  if (save) {
    game.state = save.state;
    game.player = A.makePlayer(save.pos.x, save.pos.y);
    game.room = null;
    enterRoom(save.room, null, save.pos);
  } else {
    game.state.hp = game.state.maxHp;
    game.player = A.makePlayer(15, 18);
    game.room = null;
    enterRoom("v0", null, { x: 13.3, y: 19.2 }); // WP-09/D-190: wake beside slab A (the slab itself blocks)
  }
  await game.fade(0, 0.6);
}

// ---------- world update ----------
function nearestInteract() {
  const p = game.player;
  let best = null, bd = 1e9;
  const consider = (t, x, y, r) => {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < r && d < bd) { bd = d; best = t; }
  };
  for (const n of game.npcs) if (!n.hidden && n.act) consider(n, n.x, n.y, 1.25);
  for (const o of game.objs) if (!o.hidden && o.act) consider(o, o.x, o.y, o.r);
  for (const pr of game.room.props) {
    if (pr.kind === "herb" && !pr.taken) consider({ act: (gm) => pickHerb(gm, pr), x: pr.x + 0.5, y: pr.y + 0.5, herb: true }, pr.x + 0.5, pr.y + 0.5, 1.0);
  }
  return best;
}
async function pickHerb(gm, pr) {
  const st = gm.state;
  (st.herbs[gm.room.id] ||= {})[pr.herbKey] = true;
  pr.taken = true;
  sfx("pickup", 0.6);
  const dry = pr.wither >= 1;
  gm.heal(dry ? 1 : 2);
  await gm.say(dry ? "다 시든 약초를 뜯었다. …바스러진다." : "약초를 뜯어 씹었다. 쓴맛이 퍼진다.");
}
function dropShield() {
  const p = game.player, o = p.carrying;
  o.x = p.x + p.face.x * 0.4; o.y = p.y + p.face.y * 0.4;
  o.hidden = false;
  p.carrying = null;
  sfx("clang", 0.3, 0.7);
}
function separate() {
  const p = game.player;
  const solid = [...game.enemies.filter((e) => !e.dead && !e.intangible && e.state !== "dying"), ...game.npcs.filter((n) => !n.hidden)];
  for (const e of solid) {
    const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy), m = (e.r || 0.22) + p.r;
    if (d < m && d > 1e-4 && (p.state !== "roll" || e.kind === "npc")) A.tryMove(game.room, p, (dx / d) * (m - d), (dy / d) * (m - d));
  }
  const es = game.enemies.filter((e) => !e.dead && !e.intangible && isActive(e));
  for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
    const a = es[i], b = es[j];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), m = a.r + b.r;
    if (d < m && d > 1e-4) {
      const k = (m - d) / 2;
      A.tryMove(game.room, a, (-dx / d) * k, (-dy / d) * k);
      A.tryMove(game.room, b, (dx / d) * k, (dy / d) * k);
    }
  }
}
function updateNpcs(dt) {
  const p = game.player;
  for (const n of game.npcs) {
    if (n.hidden) continue;
    n.moving = false;
    if (n.hideTo) {
      if (!n.running && Math.hypot(p.x - n.x, p.y - n.y) < 4.5) n.running = true;
      if (n.running) {
        const d = norm(n.hideTo.x - n.x, n.hideTo.y - n.y);
        A.tryMove(game.room, n, d.x * 3.4 * dt, d.y * 3.4 * dt);
        n.moving = true;
        n.flip = toScreen(n.hideTo.x, n.hideTo.y).x > toScreen(n.x, n.y).x;
        if (Math.hypot(n.hideTo.x - n.x, n.hideTo.y - n.y) < 0.3) n.hidden = true;
      }
      continue;
    }
    if (n.wander && !n.cower && !game.room.locked) {
      n.wt -= dt;
      if (n.wt <= 0) {
        n.wt = 1.5 + Math.random() * 2.5;
        n.target = { x: n.home.x + (Math.random() * 2 - 1) * n.wander, y: n.home.y + (Math.random() * 2 - 1) * n.wander };
      }
      if (n.target) {
        const dx = n.target.x - n.x, dy = n.target.y - n.y, d = Math.hypot(dx, dy);
        if (d > 0.08) {
          A.tryMove(game.room, n, (dx / d) * 0.9 * dt, (dy / d) * 0.9 * dt);
          n.moving = true;
          n.flip = toScreen(n.target.x, n.target.y).x > toScreen(n.x, n.y).x;
        } else n.target = null;
      }
    }
    if (n.cower && !game.room.locked) n.cower = false;
  }
}
function updateHerbs(dt) {
  const p = game.player;
  for (const pr of game.room.props) {
    if (pr.kind !== "herb" || pr.taken) continue;
    const d = Math.hypot(p.x - (pr.x + 0.5), p.y - (pr.y + 0.5));
    if (d < 2.4) pr.wither = Math.min(1, pr.wither + dt * (2.4 - d) * 0.7);
  }
}

function updateWorld(dt) {
  const st = game.state, p = game.player, room = game.room;
  if (p.state === "dead") return;
  if (wasPressed("interact")) {
    if (p.carrying) dropShield();
    else {
      const t = nearestInteract();
      if (t) { game.script(() => t.act(game, t)); return; }
      if (useWarp()) return;
    }
  }
  A.updatePlayer(game, dt);
  for (const e of game.enemies) if (!e.dead) A.updateEnemy(game, e, dt);
  separate();
  A.updateShots(game, dt);
  C.update(game, dt);
  updateNpcs(dt);
  updateHerbs(dt);
  game.enemies = game.enemies.filter((e) => !e.dead);
  if (room.lockFight) room.locked = game.enemies.some((e) => isActive(e) && (room.lockAll || e.boss || e.cultist));
  if (room.hadEnemies && !st.cleared[room.id] && !game.enemies.some((e) => !e.boss && !e.cultist && isActive(e))) st.cleared[room.id] = true;

  const ex = exitAt(room, p.x, p.y);
  if (ex && game.scripting === 0) {
    const info = room.def.exits[ex];
    const block = room.locked ? room.lockMsg || "길이 막혀 있다." : C.exitBlock(game, room.id, ex);
    if (block) {
      const d = norm(room.n / 2 - p.x, room.n / 2 - p.y);
      A.tryMove(room, p, d.x * 0.35, d.y * 0.35);
      if (game.msgCool <= 0) { game.msgCool = 0.6; game.script(() => game.say(block)); }
    } else {
      game.goRoom(info.to, info.lost ? (info.lostEdge || "ne") : EDGE[ex].opp, null, info.lost ? { lost: true } : null);
    }
  }
}

// ---------- rendering ----------
function drawNpc(gg, n) {
  // frame, turn toward the hero, walk pacing, breathing and hooks live in actors.js (npcPose)
  const q = A.npcPose(n, game);
  A.drawSprite(gg, q.im, n.x, n.y, { flip: q.flip, dx: q.dx, dy: q.dy, breath: q.breath, sqx: q.sqx, sqy: q.sqy });
}
function drawObj(gg, o) {
  const im = o.spr ? IMG.spr[o.spr] : IMG.prop[o.sprite];
  if (o.sprite === "sword") {
    // a slow red pulse so the blade reads from across the ruins
    const s = toScreen(o.x, o.y), k = 0.5 + 0.5 * Math.sin(game.time * 2.2);
    const gr = gg.createRadialGradient(s.x, s.y - 8, 0, s.x, s.y - 8, 14);
    gr.addColorStop(0, `rgba(170,30,20,${0.22 + 0.18 * k})`);
    gr.addColorStop(1, "rgba(170,30,20,0)");
    gg.fillStyle = gr;
    gg.fillRect(s.x - 14, s.y - 22, 28, 28);
  }
  if (o.bob && im) {
    // struggling in the current: bobs and drifts a little
    const b = Math.sin(game.time * 6), d = Math.sin(game.time * 1.7) * 2;
    A.drawSprite(gg, im, o.x, o.y, { dy: 4 + Math.round(b * 1.5), dx: Math.round(d) });
    return;
  }
  if (im) A.drawSprite(gg, im, o.x, o.y, { dy: 1 });
}

function drawDark(t) {
  const room = game.room, a = room.def.dark;
  dg.globalCompositeOperation = "source-over";
  dg.setTransform(1, 0, 0, 1, 0, 0);
  dg.clearRect(0, 0, darkC.width, darkC.height);
  dg.fillStyle = `rgba(${M.darkRGB(room)},${a})`; // each area has its own shade of dark
  dg.fillRect(0, 0, darkC.width, darkC.height);
  setWorld(dg);
  dg.globalCompositeOperation = "destination-out";
  const hole = (x, y, r) => {
    const gr = dg.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, "rgba(0,0,0,1)");
    gr.addColorStop(0.55, "rgba(0,0,0,0.65)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    dg.fillStyle = gr;
    dg.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const pp = toScreen(game.player.x, game.player.y);
  hole(pp.x, pp.y - 10, 66);
  for (const [lx, ly, lr] of room.def.lights || []) {
    const q = toScreen(lx, ly);
    hole(q.x, q.y - 20, lr * (0.94 + 0.06 * Math.sin(t * 9 + lx)));
  }
  if (room.def.fire) {
    const q = toScreen(room.def.fire[0] + 0.5, room.def.fire[1] + 0.5);
    hole(q.x, q.y - 6, 64 * (0.93 + 0.07 * Math.sin(t * 11)));
  }
  if (room.def.ritual) { const q = toScreen(room.n / 2, room.n / 2); hole(q.x, q.y, 50); }
  // glowing enemies (the witch and her copies carry will-o'-the-wisps) light the dark around them
  for (const e of game.enemies) if (e.light && !e.dead && e.state !== "kneel") { const q = toScreen(e.x, e.y); hole(q.x, q.y - 14, Math.max(2, e.light * (e.alpha ?? 1))); }
  dg.globalCompositeOperation = "source-over";
  bg.save(); bg.setTransform(1, 0, 0, 1, 0, 0); bg.drawImage(darkC, 0, 0); bg.restore();
  if (room.def.fire) {
    const q = toScreen(room.def.fire[0] + 0.5, room.def.fire[1] + 0.5);
    bg.save();
    bg.globalCompositeOperation = "lighter";
    const gr = bg.createRadialGradient(q.x, q.y - 6, 0, q.x, q.y - 6, 60);
    gr.addColorStop(0, "rgba(90,40,10,0.35)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    bg.fillStyle = gr;
    bg.fillRect(q.x - 60, q.y - 66, 120, 120);
    bg.restore();
  }
}

function drawScene(t) {
  const room = game.room, p = game.player;
  if (room.def.sky) C.drawSky(bg, game, t, camView());
  drawFloor(bg, room, t, camView());
  C.drawFloorExtras(bg, game, t);
  CM.drawFloor(bg, game);
  for (const e of game.enemies) if (!e.dead && !e.noShadow && e.state !== "rise" && (e.alpha ?? 1) > 0.3) A.drawShadow(bg, e.x, e.y, e.state === "down" ? 0.5 : e.r);
  for (const n of game.npcs) if (!n.hidden) A.drawShadow(bg, n.x, n.y, 0.2);
  A.drawShadow(bg, p.x, p.y, 0.22);
  const list = roomDrawables(room, game, camView());
  list.push(...C.extraDrawables(game, t));
  for (const o of game.objs) if (!o.hidden && (o.sprite || o.spr)) list.push({ depth: o.x + o.y - 0.3, draw: (gg) => drawObj(gg, o) });
  for (const n of game.npcs) if (!n.hidden) list.push({ depth: n.x + n.y, draw: (gg) => drawNpc(gg, n) });
  for (const e of game.enemies) if (!e.dead) list.push({ depth: e.x + e.y + (e.state === "down" ? -0.3 : 0), draw: (gg) => A.drawEnemy(gg, e, game) });
  list.push({ depth: p.x + p.y, draw: (gg) => GW.drawHero(gg, game) || A.drawPlayer(gg, game) });
  for (const s of game.shots) list.push({ depth: s.x + s.y, draw: (gg) => A.drawShot(gg, s) });
  list.sort((a, b) => a.depth - b.depth);
  for (const d of list) d.draw(bg);
  A.drawFx(bg, game);
  if (room.def.dark) drawDark(t);
  M.drawGlow(bg, room, t);
  M.drawParticles(bg, t, room.def.dark || 0);
  CM.drawTop(bg, game);
  GW.drawWorldTop(bg, game, t);
  if (!game.dialog && !game.menu && game.scripting === 0) {
    const it = nearestInteract();
    if (it) {
      const q = toScreen(it.x, it.y);
      const h = it.kind === "npc" ? 32 : 18;
      const y = Math.round(q.y - h - 4 + Math.sin(t * 6) * 1.5), x = Math.round(q.x);
      bg.fillStyle = "#120e0c";
      bg.fillRect(x - 3, y - 1, 7, 1); bg.fillRect(x - 2, y, 5, 1); bg.fillRect(x - 1, y + 1, 3, 1); bg.fillRect(x, y + 2, 1, 1);
      bg.fillStyle = "#e9dcc0";
      bg.fillRect(x - 2, y - 1, 5, 1); bg.fillRect(x - 1, y, 3, 1); bg.fillRect(x, y + 1, 1, 1);
      if (input.last !== "touch") pixelText(bg, x + 5, y - 3, input.last === "pad" ? "X" : "E", "#e9dcc0"); // UI-CH D-160: which key: interactables read at a glance
    }
  }
}

const HEART = [".11.11.", "1111111", "1111111", ".11111.", "..111..", "...1..."];
function drawHeart(gg, x, y, fill) {
  for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) {
    if (HEART[r][c] !== "1") continue;
    gg.fillStyle = "#120e0c";
    gg.fillRect(x + c + 1, y + r + 1, 1, 1);
  }
  for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) {
    if (HEART[r][c] !== "1") continue;
    const on = fill >= 2 || (fill === 1 && c <= 3);
    gg.fillStyle = on ? (r === 1 && c <= 2 ? "#d6463a" : "#a81e1c") : "#3a2c28";
    gg.fillRect(x + c, y + r, 1, 1);
  }
}
function drawUI(gg) {
  const st = game.state;
  gg.fillStyle = "#1a1412"; gg.fillRect(0, 0, W, 16);
  gg.fillStyle = "#c4a052"; gg.fillRect(0, 16, W, 1);
  gg.fillStyle = "#0c0908"; gg.fillRect(0, 17, W, 1);
  const hearts = Math.ceil(st.maxHp / 2);
  for (let i = 0; i < hearts; i++) drawHeart(gg, 5 + i * 9, 5, Math.max(0, Math.min(2, st.hp - i * 2)));
  const s = "LV " + st.lv;
  pixelText(gg, Math.round(170 - (s.length * 4) / 2), 6, s, "#e2d6ba");
  CM.drawHud(gg, game);
  const need = needExp(st.lv);
  gg.fillStyle = "#3a2c28"; gg.fillRect(247, 6, 88, 5);
  gg.fillStyle = "#120e0c"; gg.fillRect(248, 7, 86, 3);
  gg.fillStyle = "#c4a052"; gg.fillRect(248, 7, Math.round((86 * st.exp) / need), 3);
  gg.fillStyle = "#e6c878"; gg.fillRect(248, 7, Math.round((86 * st.exp) / need), 1);
  const boss = game.enemies.find((e) => e.boss && isActive(e) && !e.frozen);
  if (boss) {
    const x = 100, w = 140, y = 244;
    gg.fillStyle = "#120e0c"; gg.fillRect(x - 1, y - 1, w + 2, 6);
    gg.fillStyle = "#3a2c28"; gg.fillRect(x, y, w, 4);
    gg.fillStyle = "#a81e1c"; gg.fillRect(x, y, Math.round((w * Math.max(0, boss.hp)) / boss.maxHp), 4);
    const nm = BOSS_NAME[boss.type];
    if (nm) {
      gg.save();
      gg.font = "bold 6.5px 'Noto Serif KR', 'Nanum Myeongjo', Batang, serif";
      gg.textAlign = "center"; gg.textBaseline = "alphabetic";
      const ny = y - (boss.shieldHp > 0 ? 7 : 3);
      gg.fillStyle = "#0c0908"; gg.fillText(nm[0], x + w / 2 + 0.5, ny + 0.5);
      gg.fillStyle = "#e2d6ba"; gg.fillText(nm[0], x + w / 2, ny);
      gg.restore();
    }
    if (boss.shieldHp > 0) {
      gg.fillStyle = "#120e0c"; gg.fillRect(x - 1, y - 5, w + 2, 4);
      gg.fillStyle = "#8a8f98"; gg.fillRect(x, y - 4, Math.round((w * boss.shieldHp) / 10), 2);
    }
  }
  if (st.hp <= Math.max(2, Math.floor(st.maxHp * 0.25)) && st.hp > 0) {
    const a = 0.3 + 0.14 * Math.sin(game.time * 5);
    for (let k = 0; k < 4; k++) {
      gg.fillStyle = `rgba(150,22,16,${a * (1 - k / 4)})`;
      const i = k * 3, top = 18 + i;
      gg.fillRect(i, top, W - i * 2, 3);
      gg.fillRect(i, H - i - 3, W - i * 2, 3);
      gg.fillRect(i, top, 3, H - top - i);
      gg.fillRect(W - i - 3, top, 3, H - top - i);
    }
  }
}

// ---------- camera ----------
// The canvas is 2x the logical size. The world is drawn straight into buf (canvas resolution) through a
// camera that follows the hero at CAM.z (1.5x logical, i.e. 3 device px per logical px), so hi-res art
// stays sharp; the HUD and cutscenes are drawn at 2x.
let cgShown = null, cgT = 0;
export const CAM = { x: 0, y: 0, z: 1.5, room: null };
window.__cam = CAM;
const DPR = 2;
function camBounds() {
  const b = WL.roomBounds ? WL.roomBounds(game.room) : { x0: 0, y0: 0, x1: W, y1: H };
  // camTop: rooms with a backdrop above the far corner let the camera look further up
  return { x0: b.x0 - 24, y0: b.y0 - 60 - (game.room.def.camTop || 0), x1: b.x1 + 24, y1: b.y1 + 24 };
}
function updateCam() {
  const ct = M.camTarget(game); // WP-09 lane 2: story-moment hold (hard cut) / entry lean (shots 1.1-1.2)
  CAM.z = ct.z || game.room.def.camZoom || 1.5; // a room may pull the camera back (the plaza shows the whole gate)
  const p = (ct.hold && ct.p) || game.camFocus || ct.p || game.player, q = toScreen(p.x, p.y); // a boss intro points the camera at the boss
  const vw = W / CAM.z, vh = H / CAM.z, b = camBounds();
  const clamp = (v, lo, hi) => (hi < lo ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
  const tx = clamp(q.x - vw / 2, b.x0, b.x1 - vw);
  const ty = clamp(q.y - 18 - (game.room.def.camLift || 0) - vh / 2, b.y0 - 16 / CAM.z, b.y1 - vh);
  if (CAM.room !== game.room || ct.snap) { CAM.room = game.room; CAM.x = tx; CAM.y = ty; }
  const k = Math.min(1, (game.dtReal || 0.016) * (game.camFocus || (game.camEase || 0) > game.time ? 2.6 : 8));
  CAM.x += (tx - CAM.x) * k; CAM.y += (ty - CAM.y) * k;
}
// the part of the world on screen, in toScreen units (for culling)
export function camView() { return { x0: CAM.x, y0: CAM.y, x1: CAM.x + W / CAM.z, y1: CAM.y + H / CAM.z }; }
// world transform for a context the size of the canvas
function setWorld(ctx, sx = 0, sy = 0) {
  const S = CAM.z * DPR;
  ctx.setTransform(S, 0, 0, S, Math.round((-CAM.x + sx) * S), Math.round((-CAM.y + sy) * S));
}

function render() {
  const t = game.time;
  let sx = 0, sy = 0;
  if (game.shakeT > 0) { sx = Math.round((Math.random() * 2 - 1) * game.shakeA); sy = Math.round((Math.random() * 2 - 1) * game.shakeA); }
  bg.setTransform(1, 0, 0, 1, 0, 0);
  bg.fillStyle = "#0b0908";
  bg.fillRect(0, 0, buf.width, buf.height);
  const dt = game.dtReal || 0.016;
  // death: colour drains out of the world over a second and a half
  const deathK = game.deathT != null && game.player && game.player.state === "dead" ? Math.min(1, (t - game.deathT) / 1.5) : 0;
  if (game.cg && IMG.cg[game.cg]) {
    // cutscene pictures push in slowly, with ash or light drifting over them
    if (cgShown !== game.cg) { cgShown = game.cg; cgT = t; }
    const z = M.cgZoom(t - cgT);
    bg.setTransform(DPR * z, 0, 0, DPR * z, (-W * DPR * (z - 1)) / 2, -H * DPR * (z - 1) * 0.4);
    bg.drawImage(IMG.cg[game.cg], 0, 0, W, H);
    bg.setTransform(DPR, 0, 0, DPR, 0, 0);
    M.drawCgFx(bg, game.cg, W, H, dt, t);
  } else if (game.room && game.player) {
    cgShown = null;
    updateCam();
    if (!game.paused) M.updateParticles(game.room, camView(), dt);
    setWorld(bg, sx, sy);
    drawScene(t);
    M.drawGrade(bg, game.room, buf.width, buf.height, deathK * 0.4);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  const lv = game.state ? game.state.lv : 1;
  const w = game.cg || !game.room ? 0 : Math.min(1, (lv - 1) / 9);
  const fs = [];
  if (w > 0) fs.push(`saturate(${1 - 0.6 * w}) sepia(${0.3 * w}) brightness(${1 - 0.1 * w})`);
  if (deathK > 0) fs.push(`grayscale(${0.85 * deathK})`);
  g.filter = fs.length ? fs.join(" ") : "none";
  g.drawImage(buf, 0, 0);
  g.filter = "none";
  if (deathK > 0) { g.fillStyle = `rgba(70,0,0,${0.25 * deathK})`; g.fillRect(0, 0, canvas.width, canvas.height); }
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (!game.cg && game.room && game.mode === "play") D.drawDodge(g, W, H, (x, y) => { const s = toScreen(x, y); return { x: (s.x - CAM.x) * CAM.z, y: (s.y - CAM.y) * CAM.z }; });
  if (!game.cg && game.room && game.mode === "play" && game.state) { drawUI(g); C.drawOverlay(g, game, t); }
  // cinematic bars for boss intros (over the HUD)
  game.lbV = (game.lbV || 0) + (((game.room && !game.cg ? game.lb : 0) || 0) - (game.lbV || 0)) * Math.min(1, dt * 5);
  if (game.lbV > 0.01) {
    const bh = Math.round(24 * game.lbV * 2) / 2;
    g.fillStyle = "#000";
    g.fillRect(0, 0, W, bh); g.fillRect(0, H - bh, W, bh);
  }
  if (game.wfDur && !game.cg) {
    const k = 1 - (game.time - game.wfT) / game.wfDur;
    if (k > 0) { g.fillStyle = `rgba(255,250,235,${game.wfA * k})`; g.fillRect(0, 0, W, H); }
  }
  M.drawWipe(g, W, H, game); // WP-09 lane 2: directional ash wipe (shots 4)
  if (game.fadeV > 0) { g.fillStyle = `rgba(0,0,0,${game.fadeV})`; g.fillRect(0, 0, W, H); }
  CM.drawScreen(g, game);
  GW.drawScreen(g, game, t);
}

// ---------- screens ----------
async function pauseMenu() {
  game.paused = true;
  showCenter(`<div class="p-title">잠시 멈춤</div><div class="p-help" style="color:#e9c88a">${C.objective(game.state)}</div><div class="p-help" id="p-ctrl">${C.controlsHint()}</div>`); // UI-CH D-160: one line for the device in use
  let i;
  // the music toggle keeps the menu open so the change can be heard at once
  while ((i = await runMenu($("center-opts"), ["계속하기", musicLabel(), "타이틀로"], i ?? 0)) === 1) toggleMusic();
  hideCenter();
  game.paused = false;
  if (i === 2) titleScreen();
}

async function newGame() {
  const meta = loadMeta();
  game.state = freshState(null, meta.loops || 0);
  game.player = A.makePlayer(13.3, 19.2); // WP-09/D-190: wake beside slab A (the slab itself blocks)
  game.room = null;
  game.mode = "play";
  game.scripting++;
  try { await C.intro(game); } finally { game.scripting = Math.max(0, game.scripting - 1); }
  await game.goRoom("v0", null, { x: 13.3, y: 19.2 }); // WP-09/D-190: wake beside slab A (the slab itself blocks)
}
async function continueGame() {
  const s = readSave();
  game.state = s.state;
  game.player = A.makePlayer(s.pos.x, s.pos.y);
  game.room = null;
  game.mode = "play";
  await game.goRoom(s.room, null, s.pos);
}

async function titleScreen() {
  game.mode = "title";
  game.room = null; game.state = null; game.dialog = null; game.menu = null; game.scripting = 0; game.paused = false;
  dlg.classList.add("hidden");
  hideCenter();
  game.cg = "title";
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
let last = performance.now();
let lastTick = 0;
function tick(now) {
  lastTick = performance.now();
  try { step(now); } catch (e) { console.error("frame error:", e && e.stack || e); window.__lastError = String(e && e.stack || e); }
}
function frame(now) { tick(now); requestAnimationFrame(frame); }
// fallback when the browser throttles animation frames (e.g. an embedded or background view)
setInterval(() => { if (performance.now() - lastTick > 100) tick(performance.now()); }, 16);
function step(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  game.dtReal = dt;
  last = now;
  game.time += dt;
  updateInput();
  if (wasPressed("music")) toggleMusic();
  if (game.fadeV !== game.fadeTarget) {
    const s = game.fadeSpeed * dt;
    game.fadeV = game.fadeV < game.fadeTarget ? Math.min(game.fadeTarget, game.fadeV + s) : Math.max(game.fadeTarget, game.fadeV - s);
  }
  if (game.fadeV === game.fadeTarget && game.fadeRes) { const r = game.fadeRes; game.fadeRes = null; r(); }
  game.shakeT = Math.max(0, game.shakeT - dt);
  game.flinchT = Math.max(0, game.flinchT - dt);
  game.msgCool -= dt;
  if (game.menu) game.menu.step();
  else if (game.dialog) stepDialog(dt);
  else if (game.mode === "play" && game.room && !game.paused && game.scripting === 0) {
    if (wasPressed("enterKey") && useWarp()) { /* the warp button took the Enter key */ }
    else if (wasPressed("menu")) pauseMenu();
    else {
      // hitstop: the world nearly freezes for a beat so a blow lands
      const k = game.hitstopT > 0 ? 0.08 : (game.slowT || 0) > 0 ? 0.45 : 1;
      game.slowT = Math.max(0, (game.slowT || 0) - dt);
      game.hitstopT = Math.max(0, (game.hitstopT || 0) - dt);
      updateWorld(dt * k);
      CM.tick(game, dt * k, GW.isActive());
    }
  }
  if (game.mode === "play" && game.room) A.updateFx(game, dt);
  GW.tick(game, dt);
  CM.guard(game);
  render();
  updateWarpButton();
  endFrameInput();
}

// ---------- touch ----------
function initTouch() {
  const touch = $("touch"), stick = $("stick"), knob = $("knob");
  // UI-CH D-160: engine.js setLast() shows/hides the strip by the last-used device (a touch brings it back)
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
  $("dlg").addEventListener("pointerdown", () => input.pressed.add("confirm"));
}

// ---------- boot ----------
async function boot() {
  initInput(canvas, toCanvas);
  initTouch();
  const unlock = () => { initAudio().then(() => preloadStoryVoice()); removeEventListener("keydown", unlock); removeEventListener("pointerdown", unlock); };
  addEventListener("keydown", unlock);
  addEventListener("pointerdown", unlock);
  requestAnimationFrame(frame);
  try {
    await loadAssets((k) => { $("loading").textContent = `불러오는 중… ${Math.round(k * 100)}%`; });
  } catch (e) {
    $("loading").textContent = "에셋을 불러오지 못했다: " + e.message;
    return;
  }
  $("loading").classList.add("hidden");
  titleScreen();
}
boot();

// ---------- background music on/off (M key, or the pause menu) ----------
function musicLabel() { return `배경음악: ${audio.bgmOn ? "켜짐" : "꺼짐"}`; }
function toggleMusic() {
  setBgmOn(!audio.bgmOn);
  game.toast(musicLabel() + "  (M)", 1.6);
}

// ---------- on-screen warp button (after the white wolf: to Gwanghwamun and back) ----------
// shown while content.js offers one for the room; mouse/touch press it, E / pad X / Enter use it
const warpEl = $("warp");
let warpCur = null;
function updateWarpButton() {
  const free = game.mode === "play" && game.room && game.player && !game.paused && !game.dialog && !game.menu && !game.cg && game.scripting === 0 && game.player.state !== "dead";
  const w = free ? C.warpButton(game) : null;
  warpCur = w;
  if (!w) { warpEl.classList.add("hidden"); return; }
  const key = input.last === "touch" ? "" : input.last === "pad" ? "X" : "E"; // UI-CH D-160
  if (warpEl.dataset.label !== w.label + key) {
    warpEl.dataset.label = w.label + key;
    warpEl.innerHTML = (key ? `<span class="key">${key}</span>` : "") + w.label;
  }
  warpEl.classList.remove("hidden");
}
function useWarp() {
  if (!warpCur) return false;
  const w = warpCur;
  warpCur = null;
  warpEl.classList.add("hidden");
  sfx("ui", 0.7);
  game.script(() => w.act(game));
  return true;
}
warpEl.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); useWarp(); });
