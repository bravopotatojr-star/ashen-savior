// Game state machine, main loop, rendering, UI, dialogue, save/load.
import {
  W, H, IMG, toScreen, loadAssets, initInput, updateInput, endFrameInput, wasPressed, input,
  initAudio, playBgm, setReverb, sfx, pixelText, norm, blip, setBgmOn, audio, onLastChange, buzz, vib, setVibrate, canVibrate,
} from "./engine.js";
import { ROOMS, buildRoom, drawFloor, roomDrawables, exitAt, arrivalPoint, EDGE } from "./world.js";
import * as A from "./actors.js";
import * as C from "./content.js";
import * as M from "./mood.js";
import * as GW from "./gwevent.js";
import * as CM from "./cheolmissile.js"; // the reward magic after the plaza win (DESIGN_ADD 5, EV-W3)
import { storyVoice, preloadStoryVoice, hasStoryVoice, storyVoiceDur } from "./storyvoice.js"; // AU-5 story voices (D-127 3: 11 core lines)
import * as TF from "./creditfont.js"; // D-226 credits lettering
const { loadHeadingFont, headingBitmap, lineBox } = TF;
import { frameOf, stride } from "./anim3.js"; // WP-13 lane 2: NPC idle/walk frames

const SAVE_KEY = "ashen-savior-save-v1", META_KEY = "ashen-savior-meta-v1";
const $ = (id) => document.getElementById(id);
const canvas = $("screen");
const g = canvas.getContext("2d");
const buf = document.createElement("canvas"); buf.width = W; buf.height = H;
const bg = buf.getContext("2d");
const darkC = document.createElement("canvas"); darkC.width = W; darkC.height = H;
const dg = darkC.getContext("2d");
g.imageSmoothingEnabled = false; bg.imageSmoothingEnabled = false;

const AREA_BGM = { village: "village", mon: "dungeon", forest: "forest", tomb: "tomb", seoul: "village" };
// AU-2 room reverb (DESIGN_ADD 7.3, same table as V1): [send, tail seconds] by room, then by area
const VERB_ROOM = { v0: [0.12, 1.6], f5: [0.18, 1.4], t2: [0.3, 2.4], t3: [0.28, 3.0], gw: [0.08, 1.2] };
const VERB_AREA = { village: [0.06, 0.8], river: [0.06, 0.8], mon: [0.25, 2.2], forest: [0.1, 1.0], tomb: [0.35, 2.6], seoul: [0.08, 1.2] };
const isActive = (e) => !e.dead && !["kneel", "down", "dying"].includes(e.state);

export const game = {
  mode: "loading", state: null, room: null, player: null, enemies: [], npcs: [], objs: [], shots: [], fx: [],
  time: 0, scripting: 0, dialog: null, menu: null, cg: null, fadeV: 1, fadeTarget: 1, fadeSpeed: 1, fadeRes: null,
  shakeT: 0, shakeA: 0, flinchT: 0, paused: false, msgCool: 0, feathers: null,
};
window.__game = game;

// ---------- layout ----------
// One game px = k whole device px; the rest of the window stays black.
let layoutKey = "";
const isCoarse = () => matchMedia("(pointer: coarse)").matches || (navigator.maxTouchPoints || 0) > 0;
// D-233 ⑥: a one-time hint on a phone held upright (still playable that way)
function rotateHint() {
  if (!isCoarse() || innerHeight <= innerWidth) return;
  try { if (localStorage.getItem("ashen-rotate-hint")) return; localStorage.setItem("ashen-rotate-hint", "1"); } catch { return; }
  const el = document.createElement("div");
  el.id = "rotate-hint"; el.textContent = "📱↻ 가로로 돌리면 더 크게 보여요";
  document.body.appendChild(el);
  setTimeout(() => el.classList.add("gone"), 4500);
  setTimeout(() => el.remove(), 5200);
}
function layout() {
  const dpr = window.devicePixelRatio || 1;
  const dw = Math.floor(innerWidth * dpr + 1e-3), dh = Math.floor(innerHeight * dpr + 1e-3); // guard dpr float error
  const exact = Math.min(dw / W, dh / H);
  let k = Math.floor(exact);
  if (k < 1) k = exact; // window smaller than the game: fractional fallback
  // D-233 ⑥: phones (touch screens) count in device pixels too, and fill the screen when the integer step leaves a gap:
  // at 2+ device px per game px (every phone with a sharp screen) or a gap under 15 % the uneven pixel widths stay one device px
  else if (matchMedia("(pointer: coarse)").matches && exact > k && ((k >= 2 && dpr >= 2) || exact / k <= 1.15)) k = exact; // D-234: not touch laptops at dpr 1
  const pw = Math.round(W * k), ph = Math.round(H * k); // size in device px
  const wrap = $("wrap");
  // top-left corner snapped to a device pixel
  wrap.style.left = Math.floor((dw - pw) / 2) / dpr + "px";
  wrap.style.top = Math.floor((dh - ph) / 2) / dpr + "px";
  wrap.style.width = pw / dpr + "px";
  wrap.style.height = ph / dpr + "px";
  wrap.style.setProperty("--s", pw / dpr / W);
  game.pixelScale = { k, dpr, devW: pw, devH: ph };
  layoutKey = innerWidth + "x" + innerHeight + "@" + dpr;
  if (game.touchReady) placeTouch(); // D-235: the stick and buttons follow the game's place
}
addEventListener("resize", layout);
layout();
// per-frame guard: zoom, screen moves and hidden tabs can change size/ratio without a resize event
(function watchLayout() {
  if (innerWidth + "x" + innerHeight + "@" + (window.devicePixelRatio || 1) !== layoutKey) layout();
  requestAnimationFrame(watchLayout);
})();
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
const SLOW = 1.1; // seconds of slow motion after a boss falls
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
  toastTimer = setTimeout(() => { el.classList.remove("show"); toastFn = null; }, secs * 1000); // D-161 (나): the old fixed 3.4 s timer cut every longer toast short
};
onLastChange(() => {
  if (toastFn && $("toast").classList.contains("show")) $("toast").textContent = toastFn();
  const ph = document.getElementById("p-ctrl"); // the pause menu's help line
  if (ph) ph.textContent = C.controlsHint();
});
// say so when a pad shows up or drops, so it is clear whether the game sees it
window.addEventListener("gamepadconnected", (e) => game.toast("게임패드 연결됨", 2.5));
window.addEventListener("gamepaddisconnected", () => game.toast("게임패드 연결 끊김", 2.5));
game.spark = (x, y, n = 4, col = "#e8dcc0") => {
  const s = toScreen(x, y);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = 20 + Math.random() * 40;
    game.fx.push({ kind: "spark", sx: s.x, sy: s.y - 12, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, t: 0, dur: 0.35, col });
  }
};
game.witherAround = (x, y, r) => {
  const w = game.room.withered;
  for (let j = 0; j < 10; j++) for (let i = 0; i < 10; i++) {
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
    game.witherAround(game.player.x, game.player.y, 1.8);
    setTimeout(() => sfx("levelup", 0.8), 250);
  }
};
// D-253: a "+N EXP" popup that rises and fades (boss kills at the foe, the plaza win at a screen point); drawn over every HUD
game.pops = [];
game.popExp = (n, at) => { if (n > 0) game.pops.push({ s: "+" + n + " EXP", at, t0: game.time }); };
function drawPops(g) {
  if (!game.pops.length) return;
  game.pops = game.pops.filter((p) => game.time - p.t0 < 1.8);
  for (const p of game.pops) {
    const k = (game.time - p.t0) / 1.8;
    const s = p.at.sx != null ? { x: p.at.sx, y: p.at.sy } : toScreen(p.at.x, p.at.y - 0.9);
    const w = p.s.length * 8, x = Math.round(s.x - w / 2), y = Math.round(s.y - 14 * Math.min(1, k * 2));
    g.save(); g.globalAlpha = k < 0.7 ? 1 : (1 - k) / 0.3; g.translate(x, y); g.scale(2, 2);
    pixelText(g, 0, 0, p.s, "#ffd27a"); g.restore();
  }
}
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
  sfx(dmg >= 2 ? "hero_eff_hurt_big" : "hero_eff_hurt", 0.9); // AU-3 (lane 2): the hero's own pain (rotates _2)
  buzz(dmg >= 2 ? 120 : 70); // D-237 ⑦: hurt - a longer buzz than a landed blow
  const d = norm(p.x - src.x, p.y - src.y);
  p.knock = { x: d.x * 5, y: d.y * 5 };
  if (p.state !== "roll") { p.state = "hurt"; p.t = 0; }
  game.shake(2, 0.15);
  if (st.hp <= 0) { p.state = "dead"; p.t = 0; game.deathT = game.time; game.updateBgm(); sfx("hero_down", 0.9); /* AU-3 (lane 2): the hero falls */ game.script(death); }
  return true;
};
game.enemyDown = (e) => {
  // a boss or a cultist going down: white flash, a hard shake, a long hit-stop, slow motion, a burst of ash
  if (e.boss || e.cultist) {
    game.whiteFlash(0.55, 0.45); game.shake(4, 0.45);
    // foes that kneel get a scripted frozen beat instead (content.js); ones that die fall in slow motion
    if (!e.cultist && !["bear", "leader"].includes(e.type)) { game.hitstop(0.3); game.slowT = SLOW; }
    sfx("die", 0.7, 0.55); sfx("clang", 0.35, 0.4);
    M.burst(e.x, e.y, 22, true);
  } else M.burst(e.x, e.y, 10);
  // D-253: a boss pays its EXP the moment it falls, kneeling ones too (they used to give none); the bear pays its own 8 in content.js
  if (e.boss) {
    const handled = C.onEnemyDown(game, e);
    if (!e.expGiven && e.exp && e.type !== "bear") { e.expGiven = true; game.gainExp(e.exp); }
    if (e.exp) game.popExp(e.exp, e);
    if (handled) return;
  } else if (C.onEnemyDown(game, e)) return;
  e.state = "dying"; e.t = 0;
  A.fallSfx(e, 0.8); // AU-3 (lane 2): beasts / people / skeletons fall with their own sound
  game.hitstop(0.12);
  game.shake(3, 0.2);
  if (e.kb) { e.kb.x *= 2; e.kb.y *= 2; }
  A.killArrows(game, e.x, e.y, 4);
  if (!e.expGiven) game.gainExp(e.exp);
};
game.finishCultist = (e) => {
  M.burst(e.x, e.y, 16, true);
  e.state = "dying"; e.t = 0; e.flash = 0.3;
  sfx("hit");
  A.fallSfx(e, 0.9); // AU-3 (lane 2)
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
  // before a boss is introduced the music drops out: silence, then the sting and the fight
  else if (b === "boss" && game.enemies.some((e) => e.boss && e.frozen && !e.introduced && isActive(e))) b = "none";
  if (game.deathT != null) b = "none";
  playBgm(b);
};

// ---------- dialogue ----------
const dlg = $("dlg"), dlgName = $("dlg-name"), dlgText = $("dlg-text"), dlgOpts = $("dlg-opts"), dlgNext = $("dlg-next");
function parseLine(s) {
  const m = s.match(/^([^:：(]{1,8})[:：]\s*(.*)$/);
  return m ? { name: m[1], text: m[2] } : { name: "", text: s };
}
game.say = async (lines) => {
  // two scripts talking at once must not overwrite each other (the first would never resolve and the game would freeze)
  while (game.dialog) await game.wait(0.05);
  return new Promise((res) => {
  lines = [].concat(lines);
  game.dialog = { lines, i: 0, shown: 0, res, born: true };
  showDialogLine();
  dlg.classList.remove("hidden");
  });
};
// who is speaking: a name prefix ("촌장: …") or the NPC being talked to
const NAME_SPR = {
  "촌장": "elder", "어부": "fisher", "대장장이": "smith", "여관 주인": "innkeeper", "마을 여자": "villager_f", "마을 남자": "villager_m", "마을 사람": "villager_m",
  "사내아이": "kid_boy", "계집아이": "kid_girl", "교단원": "cultist", "문지기 기사": "gateknight", "짐승지기": "owner", "마녀": "witch", "우두머리": "messenger", "나그네": "messenger",
};
// each voice has its own pitch; the hero's thoughts and narration stay silent-ish and low
const VOICE = { fisher: 1.15, elder: 0.8, smith: 0.62, innkeeper: 0.95, villager_m: 0.9, villager_f: 1.25, kid_boy: 1.55, kid_girl: 1.7, owner: 0.7, messenger: 1.1, gateknight: 0.58, cultist: 1.0, bandit: 0.85, witch: 1.32 };
const dlgFace = document.createElement("canvas");
dlgFace.id = "dlg-face"; dlgFace.width = 22; dlgFace.height = 22;
dlg.insertBefore(dlgFace, dlg.firstChild);
function drawFace(spr) {
  const fg = dlgFace.getContext("2d");
  fg.clearRect(0, 0, 22, 22);
  const im = spr && IMG.spr[spr];
  if (!im) { dlg.classList.remove("has-face"); return; }
  dlg.classList.add("has-face");
  // the head: the top of the front sprite
  const w = Math.min(im.width, 22);
  fg.drawImage(im, Math.round((im.width - w) / 2), 0, w, 22, Math.round((22 - w) / 2), 1, w, 22);
}
// D-241: voiced lines (story_* narration and dialogue, the gw event's radio line via game.extVoice) move on by themselves:
// the English voice ends, then max(0.8 s, Korean chars x 0.06 s - voice length); a voiced line whose voice could not play
// (still decoding, failed, sound off) waits the subtitle reading time max(0.8 s, chars x 0.06 s) instead. Unvoiced lines and
// choices still wait for a press; a press mid-voice still skips at once. Setting 「자동 넘김」 (title and pause menus).
const AUTO_KEY = "ashen-autoadv";
let autoAdv = (() => { try { return localStorage.getItem(AUTO_KEY) !== "off"; } catch { return true; } })();
function autoLabel() { return `자동 넘김: ${autoAdv ? "켬" : "끔"}`; }
function toggleAuto() { autoAdv = !autoAdv; try { localStorage.setItem(AUTO_KEY, autoAdv ? "on" : "off"); } catch { /* storage blocked */ } }
const AUTO_MIN = 0.8, READ_PER_CH = 0.06, AUTO_GUARD = 0.3;
const PIE = ["○", "◔", "◑", "◕", "●"];
function showDialogLine() {
  const d = game.dialog;
  const line = d.lines[d.i];
  const l = parseLine(line);
  d.cur = l; d.shown = 0; d.wait = 0; d.lastCh = -1; d.autoT = 0;
  const ext = game.extVoice; game.extVoice = null; // a voice the caller already started for this line (gw event radio)
  d.voiced = storyVoice(line) || !!(ext && ext.end); // AU-5: the line's English voice (the previous one stops); a voiced line has no letter blips
  d.autoOk = !!ext || hasStoryVoice(line);
  const ac = audio.ctx, soundOn = !!ac && ac.state === "running" && audio.voxVol > 0;
  if (ext && ext.end && soundOn) { d.vEnd = ext.end; d.vDur = ext.dur; }
  else if (d.voiced && !ext && soundOn) { d.vDur = storyVoiceDur(); d.vEnd = ac.currentTime + d.vDur; }
  else { d.vEnd = 0; d.vDur = 0; } // the subtitle reading time stands in
  if (window.__autoLog) window.__autoLog.push({ ev: "line", i: d.i, t: +(performance.now() / 1000).toFixed(3), auto: d.autoOk, vDur: +d.vDur.toFixed(2), chars: l.text.length, text: l.text.slice(0, 14) });
  const spr = (NAME_SPR[l.name] || (l.name ? null : game.speaker) || "").replace("_kneel", "") || null;
  // narration in parentheses or plain description lines get no face
  const narr = !l.name && (/^[(（…]/.test(l.text) || !game.speaker);
  d.spr = narr ? null : spr;
  d.pitch = d.spr ? (VOICE[d.spr] || 1) : 0.5;
  drawFace(d.spr);
  dlgName.textContent = l.name;
  dlgName.style.display = l.name ? "" : "none";
  dlgText.textContent = "";
  dlgOpts.innerHTML = "";
  dlgNext.style.visibility = "hidden";
  dlgNext.textContent = "▼"; dlgNext.classList.remove("auto");
}
function nextLine(d, how) {
  if (window.__autoLog) window.__autoLog.push({ ev: how, i: d.i, t: +(performance.now() / 1000).toFixed(3) });
  d.i++;
  d.guard = how === "auto" ? AUTO_GUARD : 0; // a press landing with the auto step must not also skip the next line
  if (d.i >= d.lines.length) {
    game.dialog = null; storyVoice(null); // AU-5: the box closes, the voice stops
    dlg.classList.add("hidden");
    d.res();
  } else showDialogLine();
}
function stepDialog(dt) {
  const d = game.dialog;
  if (d.born) { d.born = false; return; }
  const press = wasPressed("confirm") && !(d.guard > 0);
  let used = false; // one press does one thing: finish the reveal, or move on
  if (d.guard > 0) d.guard -= dt;
  const full = d.cur.text.length;
  if (d.shown < full) {
    if (press) { d.shown = full; used = true; }
    else if (d.wait > 0) d.wait -= dt;
    else {
      d.shown = Math.min(full, d.shown + dt * 30);
      const i = Math.floor(d.shown) - 1;
      if (i > d.lastCh) {
        d.lastCh = i;
        const ch = d.cur.text[i];
        // a beat after punctuation, so lines breathe
        if (/[.?!…]/.test(ch)) d.wait = 0.22; else if (/[,，]/.test(ch)) d.wait = 0.1;
        if (ch !== " " && i % 2 === 0 && !d.voiced) blip(d.pitch, d.spr ? 1 : 0.5);
      }
    }
    dlgText.textContent = d.cur.text.slice(0, Math.floor(d.shown));
    if (d.shown >= full) dlgNext.style.visibility = "visible";
    if (!(autoAdv && d.autoOk)) return;
  }
  if (press && !used && d.shown >= full) { nextLine(d, "press"); return; }
  if (!(autoAdv && d.autoOk)) return;
  // auto: the voice runs out first (or the text finishes revealing when there is no voice to wait for), then the pause
  const left = d.vEnd && audio.ctx ? Math.max(0, d.vEnd - audio.ctx.currentTime) : 0;
  const need = d.vEnd ? Math.max(AUTO_MIN, full * READ_PER_CH - d.vDur) : Math.max(AUTO_MIN, full * READ_PER_CH);
  if (left <= 0 && d.shown >= full) d.autoT += dt;
  // the ▼ becomes a small clock filling up while the line waits to move on
  const total = d.vDur + need, done = d.vDur - left + d.autoT;
  dlgNext.style.visibility = "visible"; dlgNext.classList.add("auto");
  dlgNext.textContent = PIE[Math.max(0, Math.min(4, Math.floor((done / total) * 4.999)))];
  if (d.autoT >= need) nextLine(d, "auto");
}
// D-233 ⑤: every menu works with keys, mouse/touch taps, the on-screen joypad and a real pad.
// up/down (keys, d-pad, either stick; left/right too) move - held = a slow repeat; confirm (attack / A / Enter / J / tap) picks;
// roll / B goes back where a menu has a back (o.back = the option it means); ≡ / Start picks o.menuKey (closes the pause menu).
// A blinking ▶ marks the choice and a hint line under the options follows the device in use.
const MENU_REP0 = 0.42, MENU_REP = 0.2; // first repeat after 0.42 s held, then every 0.2 s
function menuHint(o) {
  const d = input.last, back = o.back != null;
  if (d === "pad") return "스틱/십자키 고르기 · A 선택" + (back ? " · B 뒤로" : "") + (o.menuKey != null ? " · Start 닫기" : "");
  if (d === "touch") return "스틱 고르기 · 공격 선택" + (back ? " · 구르기 뒤로" : "") + " · 항목을 눌러도 돼요";
  return "↑↓ 고르기 · Enter/J 선택" + (back ? " · K/Esc 뒤로" : "");
}
function runMenu(el, options, start = 0, o = {}) {
  return new Promise((res) => {
    el.innerHTML = "";
    let idx = start, born = true, dir = 0, rep = 0, lastT = performance.now(), hintDev = null;
    const bornAt = performance.now();
    const btns = options.map((txt, i) => {
      const b = document.createElement("button");
      b.className = "opt";
      b.innerHTML = txt;
      b.addEventListener("pointerdown", (ev) => { ev.stopPropagation(); ev.preventDefault(); finish(i); });
      b.addEventListener("mouseenter", () => set(i));
      el.appendChild(b);
      return b;
    });
    const hint = document.createElement("div");
    hint.className = "opt-hint";
    el.appendChild(hint);
    const set = (i) => { idx = i; btns.forEach((b, k) => b.classList.toggle("sel", k === idx)); };
    set(start);
    function finish(i) {
      if (game.menu !== m) return;
      game.menu = null;
      el.innerHTML = "";
      sfx("ui", 0.6);
      res(i);
    }
    const move = (d) => { set((idx + d + options.length) % options.length); sfx("ui", 0.3); };
    const m = {
      step() {
        const now = performance.now(), dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
        if (hintDev !== input.last) { hintDev = input.last; hint.textContent = menuHint(o); }
        // one direction from keys / d-pad / sticks (input.move already merges them); the bigger axis wins
        const mx = input.move.x, my = input.move.y;
        const d = Math.abs(my) >= Math.abs(mx) ? (my > 0.5 ? 1 : my < -0.5 ? -1 : 0) : (mx > 0.5 ? 1 : mx < -0.5 ? -1 : 0);
        if (born) { born = false; dir = d; rep = MENU_REP0; return; } // a direction already held when the menu opens waits for its repeat
        if (d !== dir) { dir = d; rep = MENU_REP0; if (d) move(d); }
        else if (d && (rep -= dt) <= 0) { rep = MENU_REP; move(d); }
        const armed = now - bornAt > 350; // a confirm still held from skipping dialogue must not pick an option
        if (wasPressed("confirm") && armed) return finish(idx);
        if (o.back != null && armed && (wasPressed("roll") || (o.menuKey == null && wasPressed("menu")))) return finish(o.back);
        if (o.menuKey != null && armed && wasPressed("menu")) return finish(o.menuKey);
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
// ---------- staging: room title cards and boss introductions ----------
// a new region gets a full title card (region line + room name); rooms inside it get the small toast
const REGION = { village: "land", river: "land", mon: "mon", forest: "forest", tomb: "tomb", seoul: "seoul" };
const REGION_LABEL = { land: "재의 땅", mon: "첫 번째 은신처", forest: "두 번째 은신처", tomb: "세 번째 은신처", seoul: "빛의 문 너머" };
function roomCard(id, prevId) {
  const reg = REGION[ROOMS[id].area], prev = prevId && REGION[ROOMS[prevId].area];
  if (reg === prev) { game.toast(ROOMS[id].name); return; }
  $("toast").classList.remove("show");
  showCard("roomcard", REGION_LABEL[reg] || "", ROOMS[id].name);
}
function showCard(elId, sub, name) {
  const el = $(elId);
  if (elId === "bosscard") $("roomcard").classList.remove("show");
  el.querySelector(".c-sub").textContent = sub;
  el.querySelector(".c-name").textContent = name;
  el.classList.remove("show");
  void el.offsetWidth; // restart the animation
  el.classList.add("show");
}
const BOSS_CARD = {
  gateknight: ["교단의 문을 지키는 자", "문지기 기사"], bear: ["짐승지기가 기른 짐승", "숯쟁이의 곰"], axechief: ["숲길의 양날도끼", "산적 두목"],
  wolf: ["선돌 사이의 전설", "흰 늑대"], witch: ["옛 왕의 묘실을 지키는 자", "무덤의 마녀"], leader: ["재의 제단에서 함께 깨어난 자", "교단의 우두머리"],
};
// the beat before a boss fight: bars, a low boom and a flash, the name card, then the music comes in
game.bossIntro = async (e) => {
  if (!e || e.introduced) return;
  const card = BOSS_CARD[e.type];
  game.bossCardUntil = game.time + 1.9;
  sfx("door", 0.9, 0.4); sfx("clang", 0.45, 0.45);
  game.whiteFlash(0.35, 0.3);
  game.shake(3, 0.35);
  if (card) showCard("bosscard", card[0], card[1]);
  await game.wait(0.55);
  e.introduced = true;
  game.updateBgm();
  await game.wait(1.15);
};
function showCenter(html) { $("center-text").innerHTML = html; $("center").classList.remove("hidden"); }
function hideCenter() { $("center").classList.add("hidden"); $("center-opts").innerHTML = ""; }

game.endCard = async (label, name, loop = false) => {
  await game.fade(1, 1.5);
  game.cg = null; game.room = null; game.mode = "end";
  game.endLabel = label;
  const meta = loadMeta();
  meta.endings = meta.endings || {};
  meta.endings[label] = true;
  if (loop) meta.loops = (meta.loops || 0) + 1;
  saveMeta(meta);
  localStorage.removeItem(SAVE_KEY);
  showCenter(`<div class="end-l">${label}</div><div class="end-n">${name}</div>`);
  await runMenu($("center-opts"), [loop ? "다시 깨어난다" : "처음으로"]);
  hideCenter();
  await rollCredits(); // D-220/D-221: every ending (A too, each time) -> credits -> title; A's loop count is already saved
  setTimeout(titleScreen, 0);
};

// ---------- end credits (D-220, D-221) ----------
// black screen, rolls bottom -> top in whole game pixels, Korean | English side by side, role names only.
// hold confirm/attack (keys, pad A, a held tap) = x6; once the credits were seen to the end, one press skips.
// D-222: the production logo, the pixel PNG at a whole game-pixel scale (image px = game px, halved by whole steps if wider than 80% of the screen); text stand-in if the file is missing
const LOGO_SRC = "assets/img/ui/logo_genius_sut.png";
const LOGO = { img: null, w: 0, h: 0 };
const logoReady = new Promise((r) => {
  const im = new Image();
  im.onload = () => { const d = Math.ceil(im.naturalWidth / (W * 0.8)) || 1; LOGO.img = im; LOGO.w = Math.round(im.naturalWidth / d); LOGO.h = Math.round(im.naturalHeight / d); r(); };
  im.onerror = () => r();
  im.src = LOGO_SRC;
});
function logoHtml() {
  return LOGO.img ? `<img class="logo-img" src="${LOGO_SRC}" alt="Genius 숯" style="width:calc(var(--s) * ${LOGO.w}px);height:calc(var(--s) * ${LOGO.h}px)">`
    : `<div class="logo-txt">Genius 숯<b>.</b></div>`;
}
// D-227/D-228: the start. 「Tap to Start / 눌러서 시작」 (blinking) -> the Gamjas studio intro (intro/gamjas-intro.js, D-228;
// the D-227 baked logo only if that script is missing) -> Genius 숯 logo + its sound -> title. No music until the title.
// The first press (key, click, tap; a pad button too) also unlocks the audio (boot's listeners run first), so both sounds
// play; any later press jumps to the title. The assets keep loading behind it.
const GAMJAS_SRC = "assets/img/ui/logo_gamjas_transparent.png";
// bake the big logo once into game pixels: cropped to its ink, scaled to `w` px wide, alpha cut to 1 bit (shown pixelated)
function bakeLogo(im, w) {
  const sw = im.naturalWidth, sh = im.naturalHeight, c0 = document.createElement("canvas");
  c0.width = sw; c0.height = sh;
  const g0 = c0.getContext("2d"); g0.drawImage(im, 0, 0);
  const d0 = g0.getImageData(0, 0, sw, sh).data;
  let x0 = sw, y0 = sh, x1 = -1, y1 = -1;
  for (let y = 0; y < sh; y += 2) for (let x = 0; x < sw; x += 2) if (d0[(y * sw + x) * 4 + 3] > 64) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, h = Math.round((ch * w) / cw);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  g.drawImage(im, x0, y0, cw, ch, 0, 0, w, h);
  const id = g.getImageData(0, 0, w, h), d = id.data;
  for (let i = 3; i < d.length; i += 4) d[i] = d[i] >= 110 ? 255 : 0;
  g.putImageData(id, 0, 0);
  return c;
}
const gamjasReady = window.GamjasIntro ? Promise.resolve(null) : new Promise((r) => { const im = new Image(); im.onload = () => r(bakeLogo(im, 200)); im.onerror = () => r(null); im.src = GAMJAS_SRC; });
function pixelLine(s, scale, col) { // a line of the credits pixel font as a canvas at game px
  const b = TF.lineBox(s), c = document.createElement("canvas");
  c.width = TF.textWidth(s) * scale; c.height = (b.bot - b.top) * scale;
  TF.drawText(c.getContext("2d"), s, 0, -b.top * scale, col, false, scale);
  return c;
}
const asGame = (c) => { c.className = "px-img"; c.style.width = `calc(var(--s) * ${c.width}px)`; c.style.height = `calc(var(--s) * ${c.height}px)`; return c; };
function startScreen() {
  return new Promise((res) => {
    const el = document.createElement("div");
    el.id = "splash";
    $("wrap").appendChild(el);
    const tap = document.createElement("div");
    tap.className = "tap";
    tap.append(asGame(pixelLine("Tap to Start", 2, "#c4a052")), asGame(pixelLine("눌러서 시작", 1, "#a89a80")));
    el.append(tap);
    let stage = 0, done = false, lastPress = -1e9, timer = 0;
    const log = (ev) => { const L = window.__startLog; if (L) L.push({ ev, t: +(performance.now() / 1000).toFixed(3), ctx: audio.ctx ? audio.ctx.state : null }); };
    const wait = (s) => new Promise((r) => { timer = setTimeout(r, s * 1000); });
    const show = (node, secs) => {
      const d = document.createElement("div");
      d.className = "in"; d.style.animationDuration = secs + "s";
      d.append(node); el.replaceChildren(d);
    };
    const end = () => {
      if (done) return; done = true;
      clearTimeout(timer);
      removeEventListener("keydown", press); removeEventListener("pointerdown", press);
      el.remove(); game.splash = null;
      log("start_end");
      res();
    };
    const press = (e) => {
      if (e && e.repeat) return;
      const now = performance.now();
      if (now - lastPress < 300) return; // a key arrives through both the listener and step(): count it once
      lastPress = now;
      if (window.GamjasIntro && window.GamjasIntro.active) return; // D-228: the intro handles its own skip
      if (stage === 0) { stage = 1; fsWanted = true; log("start_press"); el.replaceChildren(); logos(); } else end(); // D-238 ①: the lift of this tap goes fullscreen (Android)
    };
    async function logos() {
      const GI = window.GamjasIntro;
      if (GI) {
        // D-228: the shared Gamjas studio intro takes the Gamjas step. play() starts its sound inside this same press (no
        // await before it); it picks full / short (seen in the last 7 days) / reduced (prefers-reduced-motion) by itself,
        // blocks keys, pointer and touch while it runs (our pad reading pauses on GamjasIntro.active), and a press skips it
        const gp = GI.play({ base: "intro/", pixel: { w: W, h: H }, muted: false }); // D-233 ②: the intro sound does not follow the music setting
        log("gamjas_intro");
        const mode = await gp;
        log("gamjas_intro_end " + mode);
        if (done) return;
      } else {
        // fallback when the intro script is missing: the D-227 baked logo
        const gj = await gamjasReady;
        show(gj ? asGame(gj) : pixelLine("Gamjas", 3, "#ece0c4"), 2.2);
        log("logo_gamjas");
        await wait(2.2);
        if (done) return;
      }
      // the Genius 숯 logo sound was decoded on the first press (audio.early)
      if (audio.early) await Promise.race([audio.early, new Promise((r) => setTimeout(r, 600))]);
      if (done) return;
      const sd = Math.max(1.8, ((audio.buffers.sfx_logo_genius_sut || {}).duration || 0) + 0.4);
      const sut = document.createElement("div"); sut.innerHTML = logoHtml();
      show(sut.firstElementChild, sd);
      sfx("logo_genius_sut"); log("logo_genius_sut");
      await wait(sd);
      end();
    }
    addEventListener("keydown", press); addEventListener("pointerdown", press);
    game.splash = press; // a pad button: seen in step() through input.pressed
    log("start_screen");
  });
}
// D-226: the credits text and order are docs/council/credits_draft.md (English; the last lines Korean · English).
// Drawn once into one 320-px-wide canvas (creditfont.js): Kaushan Script headings, the game's own pixel font for names,
// monospace rows for the dotted tables. kinds: logo | gap n | h heading | t text (dim) | mono [lines] | end | copy
const AGENTS = [ // the draft's relative indentation kept
  "Tater Prime ...... Orchestrator",
  "",
  "Directors' Council",
  "  Russet ............ Chair",
  "  Yukon ............. Art Director",
  "  Fingerling ........ Character Design",
  "  Hash .............. Animation Director",
  "  Gratin ............ Mise-en-scène",
  "  Mash .............. Game Feel & UX",
  "  Rösti ............. Game Design",
  "  Gnocchi ........... Technical Director",
  "  Peeler ............ Quality Assurance",
  "  Sprout ............ Lore",
  "  Sizzle ............ Sound Director",
  "  Starch ............ Docs & Rating",
  "",
  "Animation Directors",
  "  Tempo Tot ......... Timing",
  "  Jacket ............ Acting & Faces",
  "  Smash ............. Action & Impact",
  "  Wedge ............. Layout & Camera",
  "  Ember Skin ........ Color & Lighting",
  "",
  "Chip · Crisp ...... Code Lanes (programming)",
  "Brush Bud · Ink Eye · Sketch Tot", // too wide for 320 px on one row: names, then the role under the leaders
  "             ...... Image Lanes (art & animation)",
  "Croon ............. Audio Lane (sound, music & voice)",
];
const MODELS = [
  "Images & Animation .......... FLUX.2 klein 4B",
  "Music ....................... ACE-Step",
  "Voice ....................... Qwen3-TTS",
  "Sound Effects ............... MOSS-SoundEffect v2",
  "Sound Search ................ CLAP",
  "Speech Check ................ Whisper large-v3-turbo",
];
const CREDITS = [
  ["logo"], ["gap", 14],
  ["h", "Production"], ["t", "Genius 숯"],
  ["h", "Director"], ["t", "Small Potato"],
  ["h", "Support"], ["t", "Big Potato"],
  ["h", "Development"], ["t", "Claude (Anthropic) · Claude Opus 5.5"],
  ["h", "Agents"], ["t", "(all Claude Opus 5.5)", 1], ["gap", 6], ["mono", AGENTS],
  ["h", "Skills"], ["t", "game-assets"],
  ["h", "AI Models"], ["mono", MODELS], ["gap", 2], ["t", "All models run locally on an RTX 3070 (potato-gpu)", 1],
  ["h", "Fonts"], ["t", "East Sea Dokdo · Kaushan Script · Nanum Brush Script"], ["t", "(SIL Open Font License 1.1)", 1],
  ["t", "Pixel lettering drawn for this game", 1],
  ["gap", 100], // nothing but the closing block on screen when the roll stops
  ["end", "재의 구원자 · ASHEN SAVIOR"], ["gap", 14],
  ["t", "감사합니다 · Thank you for playing"], ["gap", 14],
  ["copy", "© Genius 숯"],
];
const CR_COL = { head: "#c4a052", name: "#ece0c4", dim: "#a89a80", lead: "#5e5444", role: "#b8aa8c", sub: "#c4a052", copy: "#8c806a" };
// build the roll canvas; returns { canvas, endTop, endBot } in game px
async function buildCredits() {
  await Promise.all([loadHeadingFont(), logoReady]);
  const ops = []; let y = 0;
  const textLine = (s, col, scale = 1) => {
    const b = lineBox(s), w = TF.textWidth(s) * scale, x = Math.round((W - w) / 2), cy = y - b.top * scale;
    ops.push((g) => TF.drawText(g, s, x, cy, col, false, scale));
    y += (b.bot - b.top) * scale + 4;
  };
  let first = true, endTop = 0;
  for (const [k, a, b] of CREDITS) {
    if (k === "logo") {
      if (LOGO.img) { const x = Math.round((W - LOGO.w) / 2), yy = y; ops.push((g) => g.drawImage(LOGO.img, x, yy, LOGO.w, LOGO.h)); y += LOGO.h; }
      else textLine("Genius 숯", CR_COL.name, 2);
    } else if (k === "gap") y += a;
    else if (k === "h") {
      if (!first) y += 16; // breathing room above each heading
      const bm = headingBitmap(a, 20, CR_COL.head);
      if (bm) { const x = Math.round((W - bm.width) / 2), yy = y; ops.push((g) => g.drawImage(bm, x, yy)); y += bm.height + 5; }
      else textLine(a, CR_COL.head, 2);
    } else if (k === "t") textLine(a, b ? CR_COL.dim : CR_COL.name);
    else if (k === "mono") {
      const wmax = Math.max(...a.map((s) => TF.textWidth(s, true))), x = Math.round((W - wmax) / 2);
      for (const s of a) {
        if (!s) { y += 5; continue; }
        const m = s.match(/^(\s*)(.*?)( ?)(\.{3,})( )(.*)$/);
        let col;
        if (m) {
          const n0 = m[1].length + m[2].length, l0 = n0 + m[3].length, l1 = l0 + m[4].length;
          col = (i) => (i < n0 ? CR_COL.name : i < l1 ? CR_COL.lead : CR_COL.role);
        } else col = /^(Directors' Council|Animation Directors)$/.test(s) ? CR_COL.sub : CR_COL.name;
        const yy = y; ops.push((g) => TF.drawText(g, s, x, yy, col, true));
        y += 11;
      }
    } else if (k === "end") {
      endTop = y;
      const ko = a.indexOf("·");
      textLine(a, (i) => (i < ko ? CR_COL.name : CR_COL.head), 2);
    } else if (k === "copy") textLine(a, CR_COL.copy);
    first = false;
  }
  const endBot = y - 4;
  const c = document.createElement("canvas");
  c.width = W; c.height = Math.ceil(y);
  const g = c.getContext("2d");
  for (const f of ops) f(g);
  return { canvas: c, endTop, endBot };
}
// D-226 timing: the credits track (69.8 s, loop off) starts with a 2 s crossfade from the ending track; the roll stops with the
// closing block mid-screen and 「© Genius 숯」 on the final chord (~65 s), then holds until the track has died away (~69.8 s)
const CREDITS_SECS = 64.5, CREDITS_HOLD = 5, CREDITS_FF = 6;
let creditsTouch = false;
loadHeadingFont();
function rollCredits() {
  return new Promise(async (res) => {
    const box = $("credits"), roll = $("credits-roll"), skip = $("credits-skip");
    playBgm("credits", 2, { once: true });
    const ac = audio.ctx && audio.ctx.state === "running" ? audio.ctx : null, t0 = ac ? ac.currentTime : 0; // the roll follows the track clock
    const { canvas, endTop, endBot } = await buildCredits();
    canvas.className = "cr-canvas";
    canvas.style.width = `calc(var(--s) * ${canvas.width}px)`;
    canvas.style.height = `calc(var(--s) * ${canvas.height}px)`;
    roll.replaceChildren(canvas);
    const canSkip = !!loadMeta().creditsSeen;
    skip.textContent = canSkip ? "한 번 누르면 건너뜀 / Press to skip" : "";
    box.classList.remove("hidden");
    // in game px: start just below the screen, stop when the closing block sits mid-screen
    const from = -H, to = Math.round((endTop + endBot) / 2 - H / 2), speed = (to - from) / CREDITS_SECS;
    let y = from, hold = 0, done = false;
    const put = () => { roll.style.transform = `translateY(calc(var(--s) * ${-Math.round(y)}px))`; };
    put();
    const log = (o) => { const L = window.__creditsLog; if (L) L.push({ ...o, t: +game.time.toFixed(2) }); };
    const finish = (skipped) => {
      if (done) return; done = true;
      game.credits = null;
      if (!skipped) { const m = loadMeta(); m.creditsSeen = true; saveMeta(m); }
      box.classList.add("hidden");
      log({ ev: "credits_end", skipped });
      res();
    };
    game.credits = {
      get y() { return y; }, from, to, canSkip,
      step(dt) {
        if (canSkip && wasPressed("confirm")) return finish(true);
        const held = input.keys.has("attack") || input.keys.has("confirm") || !!input.pad.prev[0] || creditsTouch;
        const k = held ? CREDITS_FF : 1;
        const ae = ac ? ac.currentTime - t0 : null; // seconds into the credits track (frame hitches do not drift the roll off the music)
        if (y < to) { y = Math.min(to, y + speed * dt * k); if (ae != null) y = Math.max(y, Math.min(to, from + speed * ae)); put(); }
        else if ((hold += dt * k) >= CREDITS_HOLD || (ae != null && ae >= CREDITS_SECS + CREDITS_HOLD)) finish(false);
      },
    };
    log({ ev: "credits_start", canSkip });
  });
}
for (const ev of ["pointerdown", "pointerup", "pointercancel", "pointerleave"]) $("credits").addEventListener(ev, (e) => {
  creditsTouch = ev === "pointerdown";
  if (ev === "pointerdown") { e.preventDefault(); input.pressed.add("confirm"); }
});

// ---------- save ----------
function loadMeta() { try { return JSON.parse(localStorage.getItem(META_KEY)) || {}; } catch { return {}; } }
function saveMeta(m) { localStorage.setItem(META_KEY, JSON.stringify(m)); }
game.saveGame = () => {
  const p = game.player;
  localStorage.setItem(SAVE_KEY, JSON.stringify({ state: game.state, room: game.room.id, pos: { x: p.x, y: p.y } }));
};
function readSave() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { return null; } }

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
  game.deathT = null;
  const st = game.state;
  const prevId = game.room && game.room.id;
  game.room = buildRoom(id, st);
  { const v = VERB_ROOM[id] || VERB_AREA[game.room.def.area] || [0.06, 0.8]; setReverb(v[0], v[1]); }
  game.enemies = []; game.npcs = []; game.objs = []; game.shots = []; game.fx = []; game.feathers = null;
  const p = game.player;
  const a = pos || arrivalPoint(edge);
  p.x = a.x; p.y = a.y;
  p.carrying = null; p.knock = null;
  if (p.state !== "dead") { p.state = "idle"; p.t = 0; }
  if (edge) p.face = { ne: { x: 0, y: 1 }, sw: { x: 0, y: -1 }, nw: { x: 1, y: 0 }, se: { x: -1, y: 0 } }[edge];
  C.populate(game, id);
  game.room.hadEnemies = game.enemies.some((e) => !e.boss && !e.cultist);
  game.updateBgm();
  M.resetRoom();
  if (prevId !== id) roomCard(id, prevId);
}
game.goRoom = async (id, edge, pos, info) => {
  game.scripting++;
  try {
    if (game.room || game.cg) await game.fade(1, 0.2);
    if (game.room) leaveRoom();
    game.cg = null;
    enterRoom(id, edge, pos);
    await game.fade(0, 0.25);
    await C.onEnter(game, id, info);
  } catch (e) { console.error(e); }
  finally { game.scripting = Math.max(0, game.scripting - 1); }
};

async function death() {
  await game.wait(1.4);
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
    game.player = A.makePlayer(5, 6);
    game.room = null;
    enterRoom("v0", null, { x: 5.0, y: 6.7 });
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
      if (!n.running && Math.hypot(p.x - n.x, p.y - n.y) < 3.3) n.running = true;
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
  // the gate-of-light button: Enter, or the interact key / pad X-Y when nothing else is in reach
  if (warpLabel && performance.now() - warpShownAt > 600 && ((wasPressed("confirm") && !wasPressed("attack") && !wasPressed("attackMouse") && !wasPressed("interact")) || (wasPressed("interact") && !p.carrying && !nearestInteract()))) {
    game.script(() => C.warp(game));
    return;
  }
  if (wasPressed("interact")) {
    if (p.carrying) dropShield();
    else {
      const t = nearestInteract();
      if (t) { game.script(async () => { game.speaker = t.kind === "npc" ? t.sprite : null; try { await t.act(game, t); } finally { game.speaker = null; } }); return; }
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
      const d = norm(5 - p.x, 5 - p.y);
      A.tryMove(room, p, d.x * 0.35, d.y * 0.35);
      if (game.msgCool <= 0) { game.msgCool = 0.6; game.script(() => game.say(block)); }
    } else {
      game.goRoom(info.to, info.lost ? (info.lostEdge || "ne") : EDGE[ex].opp, info.pos || null, info.lost ? { lost: true } : null);
    }
  }
}

// ---------- rendering ----------
function drawNpc(gg, n) {
  const p = game.player;
  const ps = toScreen(p.x, p.y), ns = toScreen(n.x, n.y);
  let flip = n.flip;
  const near = Math.hypot(p.x - n.x, p.y - n.y) < 3.2;
  const turn = (near && !n.cower && !n.noTurn && !n.running) || game.flinchT > 0;
  if (turn) flip = ps.x > ns.x;
  // WP-13 lane 2: breathing idle and walk frames; a villager who turns to the hero uses the view toward him (AN-13)
  let dir = "down";
  if (turn) dir = Math.abs(p.x - n.x) > Math.abs(p.y - n.y) * 1.1 ? "side" : p.y < n.y ? "up" : "down";
  const ns_ = stride(n); // (D-201 ①④: real distance; walking faces where the feet go)
  if (!turn && ns_.walking) dir = A.facing({ x: ns_.vx, y: ns_.vy }).dir;
  else if (!turn && n.watch) dir = "side"; // (villagers watching the gallows, WP-14 D-09)
  const fr = frameOf(n.sprite, dir, ns_.walking ? "walk" : "idle", ns_.walking ? ns_.dist : game.time, n.sprite + ns_.key);
  const im = IMG.spr[fr || n.sprite];
  // (new side frames face right: mirror toward a hero on the left / a walk to the left; down/up frames are lit from
  // the upper left, so they are never mirrored)
  if (fr) flip = dir === "side" ? (turn ? ps.x < ns.x : ns_.walking ? ns_.vx < 0 : !n.flip) : false;
  let dx = 0, dy = 0;
  if (n.cower) dx = Math.floor(game.time * 14 + n.x * 7) % 2;
  if (game.flinchT > 0) dy = -1;
  if (n.moving && !fr) dy -= Math.round(Math.abs(Math.sin(game.time * 12)));
  A.drawSprite(gg, im, n.x, n.y, { flip, dx, dy });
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
  if (o.sprite === "sword" && im) {
    // stuck point-down in the ash
    const s = toScreen(o.x, o.y);
    gg.save(); gg.translate(Math.round(s.x), Math.round(s.y) + 1); gg.rotate(Math.PI * 0.75);
    gg.drawImage(im, -im.width + 3, -3); gg.restore();
    gg.fillStyle = "#3a322c"; gg.fillRect(Math.round(s.x) - 4, Math.round(s.y), 9, 2);
    gg.fillStyle = "#5c5048"; gg.fillRect(Math.round(s.x) - 3, Math.round(s.y), 7, 1);
    return;
  }
  if (o.bob && im) {
    // struggling in the current: bobs and drifts a little
    const b = Math.sin(game.time * 6), d = Math.sin(game.time * 1.7) * 2;
    A.drawSprite(gg, im, o.x, o.y, { dy: 4 + Math.round(b * 1.5), dx: Math.round(d) });
    return;
  }
  if (im) A.drawSprite(gg, im, o.x, o.y, { dy: 1 });
}

function drawDark(t) { M.drawDarkness(bg, game, t); }

function drawScene(t) {
  const room = game.room, p = game.player;
  drawFloor(bg, room, t);
  C.drawFloorExtras(bg, game, t);
  CM.drawFloor(bg, game); // the summoning circle, under the actors
  for (const e of game.enemies) if (!e.dead && !e.noShadow && (e.alpha ?? 1) > 0.3) A.drawShadow(bg, e.x, e.y, e.state === "down" ? 0.5 : e.r);
  for (const n of game.npcs) if (!n.hidden) A.drawShadow(bg, n.x, n.y, 0.2);
  A.drawShadow(bg, p.x, p.y, 0.22);
  const list = roomDrawables(room, game);
  list.push(...C.extraDrawables(game, t));
  for (const o of game.objs) if (!o.hidden && (o.sprite || o.spr)) list.push({ depth: o.y - 0.3, draw: (gg) => drawObj(gg, o) });
  for (const n of game.npcs) if (!n.hidden) list.push({ depth: n.y, draw: (gg) => drawNpc(gg, n) });
  for (const e of game.enemies) if (!e.dead) list.push({ depth: e.y + (e.state === "down" ? -0.3 : 0), draw: (gg) => A.drawEnemy(gg, e, game) });
  list.push({ depth: p.y, draw: (gg) => A.drawPlayer(gg, game) });
  for (const s of game.shots) list.push({ depth: s.y, draw: (gg) => A.drawShot(gg, s) });
  list.sort((a, b) => a.depth - b.depth);
  for (const d of list) d.draw(bg);
  CM.drawTop(bg, game); // summon title, missiles, bursts
  A.drawFx(bg, game);
  // atmosphere: grade the room, drift ash/rain/leaves, darkness and light pools, then glowing motes and a vignette
  M.grade(bg, game);
  M.drawBelow(bg, game);
  if (room.def.dark) drawDark(t);
  M.drawAbove(bg, game);
  M.vignette(bg, game);
  drawPanels(bg);
  C.drawOverlay(bg, game, t);
  if (!game.dialog && !game.menu && game.scripting === 0) {
    const it = nearestInteract();
    if (it) {
      const q = toScreen(it.x, it.y);
      const h = it.kind === "npc" ? 36 : 20;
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
// the two side panels around the 240x240 room: carved dark stone with a thin gold line
function drawPanels(gg) {
  for (const x0 of [0, 280]) {
    gg.fillStyle = "#0d0a09"; gg.fillRect(x0, 0, 40, H);
    gg.fillStyle = "#1a1412";
    for (let y = 0; y < H; y += 12) gg.fillRect(x0 + 2, y + 2, 36, 9);
    gg.fillStyle = "#0d0a09";
    for (let y = 0; y < H; y += 24) gg.fillRect(x0 + 20, y + 2, 1, 9), gg.fillRect(x0 + 10, y + 14, 1, 9), gg.fillRect(x0 + 30, y + 14, 1, 9);
  }
  gg.fillStyle = "#5a4636"; gg.fillRect(39, 0, 1, H); gg.fillRect(280, 0, 1, H);
  gg.fillStyle = "#000"; gg.fillRect(38, 0, 1, H); gg.fillRect(281, 0, 1, H);
}
function drawUI(gg) {
  const st = game.state;
  // left: life
  pixelText(gg, 6, 6, "HP", "#c4a052");
  const hearts = Math.ceil(st.maxHp / 2);
  for (let i = 0; i < hearts; i++) drawHeart(gg, 5 + (i % 3) * 10, 16 + Math.floor(i / 3) * 9, Math.max(0, Math.min(2, st.hp - i * 2)));
  // right: level and a vertical exp gauge
  pixelText(gg, 286, 6, "LV", "#c4a052");
  pixelText(gg, 286, 15, String(st.lv), "#e2d6ba");
  const need = needExp(st.lv), gh = 70, gx = 309, gy = 26;
  gg.fillStyle = "#3a2c28"; gg.fillRect(gx - 1, gy - 1, 6, gh + 2);
  gg.fillStyle = "#120e0c"; gg.fillRect(gx, gy, 4, gh);
  const fh = Math.round((gh * st.exp) / need);
  gg.fillStyle = "#c4a052"; gg.fillRect(gx, gy + gh - fh, 4, fh);
  gg.fillStyle = "#e6c878"; gg.fillRect(gx, gy + gh - fh, 1, fh);
  pixelText(gg, 286, 30, "EXP", "#8c806a");
  CM.drawHud(gg, game); // four missile pips under EXP
  const boss = game.enemies.find((e) => e.boss && isActive(e) && !e.frozen);
  if (boss) {
    const x = 80, w = 160, y = 232;
    gg.fillStyle = "#120e0c"; gg.fillRect(x - 1, y - 1, w + 2, 6);
    gg.fillStyle = "#3a2c28"; gg.fillRect(x, y, w, 4);
    gg.fillStyle = "#a81e1c"; gg.fillRect(x, y, Math.round((w * Math.max(0, boss.hp)) / boss.maxHp), 4);
    if (boss.shieldHp > 0) {
      gg.fillStyle = "#120e0c"; gg.fillRect(x - 1, y - 5, w + 2, 4);
      gg.fillStyle = "#8a8f98"; gg.fillRect(x, y - 4, Math.round((w * boss.shieldHp) / 10), 2);
    }
  }
  if (st.hp <= Math.max(2, Math.floor(st.maxHp * 0.25)) && st.hp > 0) {
    const a = 0.3 + 0.14 * Math.sin(game.time * 5);
    for (let k = 0; k < 4; k++) {
      gg.fillStyle = `rgba(150,22,16,${a * (1 - k / 4)})`;
      const i = 40 + k * 3, top = k * 3;
      gg.fillRect(i, top, 240 - k * 6, 3);
      gg.fillRect(i, H - top - 3, 240 - k * 6, 3);
      gg.fillRect(i, top, 3, H - top * 2);
      gg.fillRect(280 - k * 3 - 3, top, 3, H - top * 2);
    }
  }
}

// cinema bars: slide in while a boss waits to be introduced, while a beaten cultist awaits the verdict, and in the truth scene
let lbox = 0;
function cineWanted() {
  if (game.mode !== "play" || !game.room || game.cg) return false;
  if (game.bossCardUntil > game.time || game.feathers) return true;
  if (game.enemies.some((e) => e.boss && e.frozen && !e.dead && !e.introduced)) return true;
  return game.scripting > 0 && game.enemies.some((e) => e.state === "kneel" && e.cultist && game.state.cult[e.cultist] === "kneel");
}
function drawLetterbox(gg) {
  const want = cineWanted() ? 1 : 0;
  lbox += Math.sign(want - lbox) * Math.min(Math.abs(want - lbox), 0.06);
  const h = Math.round(12 * lbox * lbox * (3 - 2 * lbox));
  if (h <= 0) return;
  gg.fillStyle = "#000";
  gg.fillRect(0, 0, W, h); gg.fillRect(0, H - h, W, h);
  gg.fillStyle = "#3a2a22"; gg.fillRect(40, h, 240, 1); gg.fillRect(40, H - h - 1, 240, 1);
}

function render() {
  const t = game.time;
  bg.fillStyle = "#0b0908";
  bg.fillRect(0, 0, W, H);
  if (game.cg && IMG.cg[game.cg]) { bg.drawImage(IMG.cg[game.cg], 0, 0, W, H); M.drawOnCg(bg, game); }
  else if (game.room && game.player) GW.withCam(bg, game, () => drawScene(t)); // gw event opens the view upward
  else if (game.mode === "end") M.drawOnCg(bg, game, game.endLabel === "결말 C" ? "end_c" : "end_a");
  g.fillStyle = "#000";
  g.fillRect(0, 0, W, H);
  const lv = game.state ? game.state.lv : 1;
  // the world withers as the hero grows; the plaza beyond the gate of light is untouched
  const w = game.cg || !game.room || game.room.id === "gw" ? 0 : Math.min(1, (lv - 1) / 9);
  let filt = w > 0 ? `saturate(${1 - 0.6 * w}) sepia(${0.3 * w}) brightness(${1 - 0.1 * w})` : "";
  // the hero falls: colour drains out of the frozen world
  const dk = game.deathT != null && game.room ? Math.min(1, (game.time - game.deathT) / 1.4) : 0;
  if (dk > 0) filt += ` grayscale(${dk}) brightness(${1 - 0.25 * dk})`;
  g.filter = filt || "none";
  let sx = 0, sy = 0;
  if (game.shakeT > 0) { sx = Math.round((Math.random() * 2 - 1) * game.shakeA); sy = Math.round((Math.random() * 2 - 1) * game.shakeA); }
  g.drawImage(buf, sx, sy);
  g.filter = "none";
  if (!game.cg && game.room && game.mode === "play" && game.state && !GW.ownsHud()) drawUI(g); // D-144 3: no LV/EXP over the victory
  if (dk > 0) { g.fillStyle = `rgba(140,16,12,${0.4 * Math.max(0, 1 - dk * 2.5)})`; g.fillRect(0, 0, W, H); }
  drawLetterbox(g);
  GW.drawTop(g, game); // gw event: transformation, fight HUD, subtitles
  drawPops(g); // D-253
  CM.drawScreen(g, game); // the first-summon line
  if (game.wfDur && !game.cg) {
    const k = 1 - (game.time - game.wfT) / game.wfDur;
    if (k > 0) { g.fillStyle = `rgba(255,250,235,${game.wfA * k})`; g.fillRect(0, 0, W, H); }
  }
  if (game.fadeV > 0) { g.fillStyle = `rgba(0,0,0,${game.fadeV})`; g.fillRect(0, 0, W, H); }
}

// ---------- screens ----------
// D-233 ④: inside the site player (an iframe) say when the game pauses and resumes
const tellParent = (what) => { try { if (window.parent && window.parent !== window) window.parent.postMessage({ gamjas: what }, "*"); } catch { /* cross-origin parent: postMessage itself never throws */ } };
async function pauseMenu() {
  game.paused = true;
  tellParent("pause");
  const head = () => `<div class="p-title">잠시 멈춤</div><div class="p-help" style="color:#e9c88a">${C.objective(game.state)}</div><div class="p-help" id="p-ctrl">${C.controlsHint()}</div>`; // UI-CH D-160: one line for the device in use
  showCenter(head());
  let i = 0, pick;
  // the music and text-size toggles keep the menu open so the change shows at once; B / roll / ≡ / Esc = continue (D-233 ⑤)
  // D-237 ⑦: 진동 켬/끔 only on touch devices whose browser can vibrate (PC and pad menus unchanged)
  const vibOpt = canVibrate() && (isCoarse() || input.last === "touch");
  for (;;) {
    // D-241: 자동 넘김; D-244 ②: 새로 고침 (asks once)
    const opts = [["go", "계속하기"], ["music", musicLabel()], ["text", textSizeLabel()], ["auto", autoLabel()], ...(vibOpt ? [["vib", vibLabel()]] : []), ["share", SHARE_LABEL], ["reload", RELOAD_LABEL], ["title", "타이틀로"]]; // D-247: 공유하기
    i = await runMenu($("center-opts"), opts.map((o) => o[1]), i, { back: 0, menuKey: 0 });
    pick = opts[i][0];
    if (pick === "music") toggleMusic(); else if (pick === "text") toggleTextSize(); else if (pick === "auto") toggleAuto();
    else if (pick === "vib") { setVibrate(!vib.on); if (vib.on) buzz(40); }
    else if (pick === "share") await shareGame(); // D-247
    else if (pick === "reload") {
      $("center-text").innerHTML = `<div class="p-title">${RELOAD_LABEL}</div><div class="p-help">${RELOAD_ASK}</div>`;
      const yes = await runMenu($("center-opts"), ["아니요", "예, 다시 불러오기"], 0, { back: 0, menuKey: 0 });
      if (yes === 1) { reloadPage("pause"); return; } // the page goes; the game stays paused until it does
      $("center-text").innerHTML = head();
    } else break;
  }
  hideCenter();
  game.paused = false;
  tellParent("resume");
  if (pick === "title") titleScreen();
}

async function newGame() {
  const meta = loadMeta();
  game.state = freshState(null, meta.loops || 0);
  GW.resetRetry(); // D-252: the Gwanghwamun help tier starts over only with a new game
  game.player = A.makePlayer(5.0, 6.7);
  game.room = null;
  game.mode = "play";
  game.scripting++;
  try { await C.intro(game); } finally { game.scripting = Math.max(0, game.scripting - 1); }
  await game.goRoom("v0", null, { x: 5.0, y: 6.7 });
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
  let i;
  // D-238 ③: arriving from the site's 「📲 앱으로 설치」 (?install=1) on iOS shows the home-screen guide once by itself
  if (WANT_INSTALL && isIOS() && !inIframe() && !isStandalone() && !iosGuideShown) { iosGuideShown = true; await installGuide(IOS_GUIDE); }
  // D-233 ⑥: the text size can be set before playing (the toggle keeps the menu open); D-238 ③: so can the app install
  for (;;) {
    const inst = canOfferInstall();
    const list = [...opts, textSizeLabel(), autoLabel(), SHARE_LABEL, ...(inst ? [INSTALL_LABEL] : [])]; // D-241: 자동 넘김 before the first line plays; D-247: 공유하기
    const pr = runMenu($("title-opts"), list, i ?? 0);
    if (inst && WANT_INSTALL) { const bs = $("title-opts").querySelectorAll("button"); if (bs[list.length - 1]) bs[list.length - 1].classList.add("hot"); }
    i = await pr;
    if (i === opts.length) toggleTextSize();
    else if (i === opts.length + 1) toggleAuto();
    else if (i === opts.length + 2) await shareGame(); // D-247
    else if (inst && i === opts.length + 3) await installApp();
    else break;
  }
  $("title").classList.add("hidden");
  if (hasSave && i === 0) await continueGame();
  else await newGame();
}

// ---------- D-238: no browser bars, install as an app ----------
const inIframe = () => { try { return window.parent !== window; } catch { return true; } };
const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true ||
  (matchMedia("(display-mode: fullscreen)").matches && !document.fullscreenElement && !document.webkitFullscreenElement);
const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isAndroid = () => /Android/i.test(navigator.userAgent);
const WANT_INSTALL = /[?&]install=1(&|$)/.test(location.search); // the site's install button opens the game with this
const INSTALL_LABEL = "📲 앱으로 설치";
const IOS_GUIDE = "아래 공유 버튼 ⬆️ → 홈 화면에 추가";
let fsWanted = false, iosGuideShown = false;
// ① Android: the lift of the first Tap to Start tap asks for fullscreen, then a landscape lock (both fail silently).
// index.html's early capture listener calls this on every gesture until it says true (done, or nothing to do here)
window.__ashenFs = (e) => {
  if (!isAndroid() || inIframe() || isStandalone()) return true;
  if (!fsWanted || !/^(pointerup|touchend|click|keydown)$/.test(e.type)) return false;
  const d = document.documentElement, rq = d.requestFullscreen || d.webkitRequestFullscreen;
  const lock = () => { try { const o = screen.orientation; if (o && o.lock) o.lock("landscape").catch(() => {}); } catch { /* not allowed here */ } };
  try { const p = rq && rq.call(d, { navigationUI: "hide" }); if (p && p.then) p.then(lock, () => {}); else lock(); } catch { /* not allowed here */ }
  if (window.__fsLog) window.__fsLog.push(e.type);
  return true;
};
// ③ the title item: the browser's own install prompt where there is one, the home-screen guide on iOS, hidden once installed
const canOfferInstall = () => !inIframe() && !isStandalone() && !window.__installed && (!!window.__bip || isIOS());
async function installApp() {
  const ev = window.__bip;
  if (ev) {
    try {
      await ev.prompt();
      const c = await ev.userChoice;
      if (c && c.outcome === "accepted") window.__bip = null;
    } catch { await installGuide("화면의 「📲 앱으로 설치」를 손가락이나 마우스로 눌러 주세요"); } // a pad press is no user gesture
    return;
  }
  if (isIOS()) await installGuide(IOS_GUIDE);
}
// D-247: 「📤 공유하기」 (title and pause menus) - a home-screen app has no browser share button. The phone's own share sheet
// where there is one, else the link goes to the clipboard with 「🔗 링크 복사됨」. Both need a user gesture: a pad press has
// none, so it asks for a tap (as the install item does). A cancel in the share sheet does nothing.
const SHARE_LABEL = "📤 공유하기";
const SHARE = {
  title: "재의 구원자 · Ashen Savior",
  text: "기억을 잃고 재의 제단에서 깨어난 「나」. 결말 A·B·C로 갈리는 픽셀 액션 RPG — 영어 음성·한국어 자막, 게임패드·키보드·터치로 브라우저에서 바로", // D-249
  url: "https://bravopotatojr-star.github.io/ashen-savior/game_v3/?s=2", // D-242: the share address (the query dodges old preview caches)
};
const gestureNow = () => !navigator.userActivation || navigator.userActivation.isActive;
async function copyText(s) {
  try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(s); return true; } } catch { /* blocked: try the old way */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = s; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch { return false; }
}
async function shareGame() {
  const log = (r) => { if (window.__shareLog) window.__shareLog.push(r); };
  if (!gestureNow()) { log("need-tap"); await installGuide(`화면을 눌러 주세요 — 「${SHARE_LABEL}」를 손가락이나 마우스로 골라 주세요`); return; }
  if (navigator.share) {
    try { await navigator.share(SHARE); log("shared"); return; }
    catch (e) { if (e && e.name === "AbortError") { log("cancel"); return; } } // anything else: copy the link instead
  }
  if (await copyText(`${SHARE.text} ${SHARE.url}`)) { log("copied"); game.toast("🔗 링크 복사됨", 2.2); }
  else { log("show-url"); await installGuide(`이 주소를 공유해 주세요: ${SHARE.url}`); }
}
async function installGuide(text) {
  const box = document.createElement("div");
  box.id = "install-guide";
  const t = document.createElement("div"); t.className = "ig-text"; t.textContent = text;
  const o = document.createElement("div"); o.className = "opts";
  box.append(t, o);
  $("wrap").appendChild(box);
  try { await runMenu(o, ["확인"], 0, { back: 0 }); } finally { box.remove(); }
}

// ---------- D-244: reload (pull down on the title, or the pause menu); saved progress lives in localStorage and stays ----------
const RELOAD_LABEL = "새로 고침", RELOAD_ASK = "다시 불러올까요? 저장된 진행은 남아요";
function reloadPage(why) { // why: "title-pull" / "pause" (kept for reading the calls)
  location.reload();
}
// ① title only, touch only: a pull that starts in the top quarter, goes down more than 15 % of the screen and stays mostly
// vertical reloads on release. The stick does not spawn from the top quarter of the title (see initTouch), menu buttons
// never start a pull, and nothing of this runs outside the title screen.
const PULL_TOP = 0.25, PULL_NEED = 0.15;
const titleOpen = () => game.mode === "title" && !$("title").classList.contains("hidden") && !$("install-guide") && !(window.GamjasIntro && window.GamjasIntro.active);
function initPull() {
  const ind = document.createElement("div");
  ind.id = "pull"; ind.className = "hidden";
  document.body.appendChild(ind);
  let p = null;
  const hide = () => { ind.classList.add("hidden"); ind.style.transform = ""; };
  addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch" || p || !titleOpen()) return;
    if (e.clientY >= innerHeight * PULL_TOP) return;
    if (e.target && e.target.closest && e.target.closest("button, .opts")) return;
    p = { id: e.pointerId, x: e.clientX, y: e.clientY, ok: false };
  });
  addEventListener("pointermove", (e) => {
    if (!p || e.pointerId !== p.id) return;
    if (!titleOpen()) { p = null; hide(); return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y, need = innerHeight * PULL_NEED;
    if (dy <= 8) { hide(); p.ok = false; return; }
    p.ok = dy >= need && Math.abs(dx) <= dy * 0.5; // mostly down
    const k = Math.min(1, dy / need);
    ind.classList.remove("hidden");
    ind.classList.toggle("ready", p.ok);
    ind.textContent = p.ok ? "↻ 놓으면 새로 고침" : "↓ 당겨서 새로 고침";
    ind.style.opacity = (0.35 + 0.65 * k).toFixed(2);
    ind.style.transform = `translate(-50%, ${Math.round(Math.min(dy, need) * 0.5)}px)`;
  });
  const end = (e) => {
    if (!p || e.pointerId !== p.id) return;
    const go = p.ok && e.type === "pointerup" && titleOpen();
    p = null; hide();
    if (window.__pullLog) window.__pullLog.push({ t: Math.round(performance.now()), go });
    if (go) reloadPage("title-pull");
  };
  addEventListener("pointerup", end);
  addEventListener("pointercancel", end);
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
if (/[?&]bgtick/.test(location.search)) setInterval(() => { if (performance.now() - lastTick > 100) tick(performance.now()); }, 16); // D-213: dev-test only (?bgtick); off by default, the final review runs without it
function step(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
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
  if (game.splash && input.pressed.size) game.splash(); // D-222/D-227: a pad button starts / skips
  if (game.credits) game.credits.step(dt);
  else if (game.menu) game.menu.step();
  else if (game.dialog) stepDialog(dt);
  else if (game.mode === "play" && game.room && !game.paused && game.scripting === 0) {
    if (wasPressed("menu")) pauseMenu();
    else {
      // hitstop: the world nearly freezes for a beat so a blow lands
      // after a boss falls the world eases back from slow motion
      const slow = game.slowT > 0 ? 0.3 + 0.7 * (1 - game.slowT / SLOW) : 1;
      const k = game.hitstopT > 0 ? 0.08 : slow;
      if (!(game.hitstopT > 0)) game.slowT = Math.max(0, (game.slowT || 0) - dt);
      game.hitstopT = Math.max(0, (game.hitstopT || 0) - dt);
      updateWorld(dt * k);
      CM.tick(game, dt * k, GW.busy());
    }
  }
  if (game.mode === "play" && game.room) A.updateFx(game, dt);
  GW.tick(game, dt); // gw hidden event (runs while its scene holds the script lock)
  CM.guard(game); // a dialogue, menu or script inside the 0.30 s cast cancels it
  render();
  updateWarpButton();
  updateContextButton(); // D-237 ③
  endFrameInput();
}

// ---------- touch ----------
// D-235: a floating stick. A touch on the left side (not on the buttons, menus, dialogue or the top strip) brings the
// stick under the thumb; dragging moves the hero; letting go sends it back, translucent, to its resting spot. The same touch id
// is followed over the whole screen, so the thumb can slide past the ring without losing input. The resting spot and the attack
// button share one height: landscape about 25 % of the screen above the bottom, at the sides of the game; portrait in the
// middle of the empty band under the game.
// D-237: the stick spawns on the left 40 % only, with a 12 % radial dead zone (the rest remapped 0..1, no jump);
// one big attack button (tap < 0.3 s = light, hold >= 0.3 s = heavy, a charge ring while held), roll beside it,
// a quick swipe anywhere else on the right side (>= 40 px in < 250 ms) rolls that way; 조사 shows (pulsing) only when
// something is in reach; ≡ sits alone in the top-right corner. PC and pad are untouched.
const vmin = () => Math.min(innerWidth, innerHeight) / 100;
let stickRest = { x: 0, y: 0 };
const STICK_ZONE = 0.4, DEAD = 0.12, HOLD = 0.3, SWIPE_PX = 40, SWIPE_MS = 250;
function placeTouch() {
  const stick = $("stick"), tb = $("tbtns"), wrap = $("wrap");
  if (!stick || !tb) return;
  const v = vmin(), R = 18 * v, wr = wrap.getBoundingClientRect();
  const land = innerWidth >= innerHeight;
  let Y = land ? innerHeight * 0.75 : (wr.bottom + innerHeight) / 2;
  Y = Math.max(R + 4, Math.min(innerHeight - R - 4, Y));
  const side = wr.left; // the empty band beside the game (landscape)
  const x = land && side >= 2 * R + 8 ? side / 2 : R + 4 * v;
  stickRest = { x, y: Y };
  // the attack button (20 vmin, bottom-right of the cluster) sits on the same line as the stick's centre;
  // the cluster reaches 35 vmin up (조사 above the attack button)
  const HALF = 10 * v, TOP = 35 * v;
  let bottom = innerHeight - (Y + HALF);
  // portrait: the whole cluster stays in the band under the game (then the stick follows the attack button down)
  if (!land && innerHeight - bottom - TOP < wr.bottom + 4) bottom = innerHeight - (wr.bottom + 4) - TOP;
  bottom = Math.max(4, Math.min(innerHeight - TOP - 4, bottom));
  tb.style.bottom = bottom + "px";
  stickRest.y = Y = Math.max(R + 4, Math.min(innerHeight - R - 4, innerHeight - bottom - HALF));
  if (!stick.classList.contains("live")) putStick(stickRest.x, stickRest.y);
}
function putStick(x, y) {
  const st = $("stick"), R = st.offsetWidth / 2;
  st.style.left = Math.round(x - R) + "px"; st.style.top = Math.round(y - R) + "px";
}
// the plain game (no menu, dialogue, script or the gw fight): only there does the attack button wait to tell tap from hold
const inPlay = () => game.mode === "play" && game.room && game.state && !game.paused && !game.menu && !game.dialog && !game.credits && game.scripting === 0 && !GW.busy();
// D-237 ③: 조사 only when it would do something - something in reach, the shield in hand, or the gw fight's missiles
function updateContextButton() {
  const b = $("tinteract");
  if (!b || input.last !== "touch") return;
  const want = GW.busy() || (inPlay() && (!!game.player.carrying || !!nearestInteract()));
  if (b.classList.contains("hidden") === want) b.classList.toggle("hidden", !want);
}
function initTouch() {
  const touch = $("touch"), stick = $("stick"), knob = $("knob");
  // UI-CH D-160: engine.js setLast() shows/hides the strip by the last-used device (a touch brings it back)
  let sid = null, sc = null;
  const moveStick = (e) => {
    let dx = (e.clientX - sc.x) / sc.R, dy = (e.clientY - sc.y) / sc.R;
    const l = Math.hypot(dx, dy);
    if (l > 1) { dx /= l; dy /= l; }
    // D-237 ①: a scaled radial dead zone - under 12 % nothing, past it the length runs 0..1 smoothly
    const L = Math.min(1, l), m = L <= DEAD ? 0 : (L - DEAD) / (1 - DEAD);
    input.touch.stick = m === 0 ? { x: 0, y: 0 } : { x: (dx / L) * m, y: (dy / L) * m };
    knob.style.transform = `translate(${dx * sc.R * 0.55}px,${dy * sc.R * 0.55}px)`;
  };
  const NOT_STICK = "button, .opts, #dlg, #warp, #tbtns, #rotate-hint";
  // right-side swipes (D-237 ②): one finger at a time, not starting on a button
  const sw = new Map();
  addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch") return;
    if (e.target && e.target.closest && e.target.closest(NOT_STICK)) return;
    if ($("touch").classList.contains("hidden")) return;
    // D-237 bug fix: the start screen / studio intro are no place for the stick - the Tap to Start press turns the intro on
    // inside this same pointerdown, its blocker then swallowed the lift, and the stick stayed "held" (dead) for good
    if (game.splash || (window.GamjasIntro && window.GamjasIntro.active)) return;
    if (e.clientY < innerHeight * 0.12) return; // the top strip stays free (the site's grab handle)
    if (e.clientY < innerHeight * PULL_TOP && titleOpen()) return; // D-244: on the title the top quarter is the pull-to-reload
    if (e.clientX >= innerWidth * STICK_ZONE) { sw.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), done: false }); return; }
    // a new finger on the left side always takes the stick (a lift that never arrived - a gesture, a blocker, a lost
    // event - can no longer leave it dead)
    sid = e.pointerId;
    const R = stick.offsetWidth / 2;
    // the ring stays on the screen; the centre is where the thumb landed (clamped by the ring)
    const cx = Math.max(R + 2, Math.min(innerWidth * STICK_ZONE - R, e.clientX)), cy = Math.max(R + 2, Math.min(innerHeight - R - 2, e.clientY));
    stick.classList.add("live");
    putStick(cx, cy);
    sc = { x: cx, y: cy, R };
    moveStick(e);
  });
  const trySwipe = (e) => {
    const s = sw.get(e.pointerId);
    if (!s || s.done) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y, el = performance.now() - s.t;
    if (el > SWIPE_MS) { s.done = true; return; }
    if (Math.hypot(dx, dy) < SWIPE_PX) return;
    s.done = true;
    if (!inPlay()) return;
    input.touch.rollDir = { x: dx, y: dy, t: performance.now() };
    input.touch.buttons.add("roll");
    if (window.__swipeLog) window.__swipeLog.push({ t: Math.round(performance.now()), dx: Math.round(dx), dy: Math.round(dy), ms: Math.round(el) });
  };
  addEventListener("pointermove", (e) => { if (e.pointerId === sid) moveStick(e); else trySwipe(e); });
  const end = (e) => {
    if (sw.has(e.pointerId)) { if (e.type === "pointerup") trySwipe(e); sw.delete(e.pointerId); }
    if (e.pointerId !== sid) return;
    sid = null; input.touch.stick = { x: 0, y: 0 }; knob.style.transform = "";
    stick.classList.remove("live");
    putStick(stickRest.x, stickRest.y);
  };
  addEventListener("pointerup", end);
  addEventListener("pointercancel", end);
  // leaving the page (app switch, notification shade) mid-hold: let the stick go so the hero does not keep walking
  const letGo = () => { if (sid != null) end({ pointerId: sid, type: "pointercancel" }); sw.clear(); };
  addEventListener("blur", letGo);
  document.addEventListener("visibilitychange", () => { if (document.hidden) letGo(); });
  // D-237 ②: the attack button. In the plain game a tap (< 0.3 s) is the light blow, a hold (>= 0.3 s) the heavy one
  // (on release, with a ring filling while held). In menus, dialogue and the gw fight it acts at once, as before.
  const atk = $("tattack"), ring = $("tcharge");
  let hold = null;
  const ringStep = () => {
    if (!hold) return;
    const k = Math.min(1, (performance.now() - hold.t) / (HOLD * 1000));
    ring.style.setProperty("--c", k.toFixed(3));
    ring.classList.toggle("charging", k > 0.4); // a plain tap (under ~0.12 s) never flashes the ring
    ring.classList.toggle("full", k >= 1);
    requestAnimationFrame(ringStep);
  };
  const atkEnd = (e) => {
    if (!hold || e.pointerId !== hold.id) return;
    const held = (performance.now() - hold.t) / 1000;
    hold = null;
    ring.classList.remove("charging", "full"); ring.style.removeProperty("--c");
    if (e.type !== "pointerup" && e.type !== "pointerleave") return; // a cancel is no blow
    if (held >= HOLD) input.touch.buttons.add("heavy");
    else { input.touch.buttons.add("attack"); input.touch.buttons.add("confirm"); }
    if (window.__atkLog) window.__atkLog.push({ t: Math.round(performance.now()), held: +held.toFixed(3), kind: held >= HOLD ? "heavy" : "light" });
  };
  for (const ev of ["pointerup", "pointercancel"]) addEventListener(ev, atkEnd);
  for (const b of touch.querySelectorAll("button[data-a]")) {
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault(); e.stopPropagation();
      const a = b.dataset.a;
      if (a === "attack" && inPlay()) {
        hold = { id: e.pointerId, t: performance.now() };
        requestAnimationFrame(ringStep);
        return;
      }
      input.touch.buttons.add(a);
      if (a === "attack" || a === "interact") input.touch.buttons.add("confirm");
    });
  }
  $("dlg").addEventListener("pointerdown", () => input.pressed.add("confirm"));
  game.touchReady = true; placeTouch();
  onLastChange(() => requestAnimationFrame(placeTouch)); // the strip just appeared: sizes are known now
}

// ---------- boot ----------
async function boot() {
  initInput(canvas, toCanvas);
  initTouch();
  initPull(); // D-244 ①
  // D-237+ (Amigos mobile bug): the context is made on the first gesture and resumed on every gesture until it runs
  // (index.html's early capture listener calls this, ahead of the intro's input blocker); true = running, stop asking
  window.__ashenUnlock = () => {
    if (!audio.ctx) initAudio().then(() => preloadStoryVoice());
    const ctx = audio.ctx;
    if (!ctx) return false;
    if (ctx.state !== "running") { try { ctx.resume().catch(() => {}); } catch { /* old browsers */ } }
    if (window.__unlockLog) window.__unlockLog.push(ctx.state);
    return ctx.state === "running";
  };
  requestAnimationFrame(frame);
  rotateHint(); // D-233 ⑥
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(() => {}); // D-238 ②: installable (no cache)
  if (window.GamjasIntro) window.GamjasIntro.preload({ base: "intro/" }); // D-228: the intro atlas loads from the start
  const sp = logoReady.then(startScreen); // D-227 (was the D-222 splash): tap to start -> logos, while the assets load
  try {
    await loadAssets((k) => { $("loading").textContent = `불러오는 중… ${Math.round(k * 100)}%`; });
  } catch (e) {
    $("loading").textContent = "에셋을 불러오지 못했다: " + e.message;
    return;
  }
  $("loading").classList.add("hidden");
  await sp;
  titleScreen();
}
boot();

// ---------- background music on/off (M key, or the pause menu) ----------
function musicLabel() { return `배경음악: ${audio.bgmOn ? "켜짐" : "꺼짐"}`; }
// D-233 ⑥: text size 보통 / 크게 (remembered); phones keep dialogue and menu text at 16 px or more (CSS --fsmin / --fz)
const TEXT_KEY = "ashen-textsize";
let textBig = localStorage.getItem(TEXT_KEY) === "big";
function vibLabel() { return `진동: ${vib.on ? "켬" : "끔"}`; } // D-237 ⑦
function textSizeLabel() { return `글자 크기: ${textBig ? "크게" : "보통"}`; }
function applyTextSize() {
  const coarse = matchMedia("(pointer: coarse)").matches || (navigator.maxTouchPoints || 0) > 0;
  const fz = textBig ? 1.25 : 1, wrap = $("wrap");
  wrap.style.setProperty("--fz", fz);
  wrap.style.setProperty("--fsmin", coarse ? Math.round(16 * fz) + "px" : "0px");
}
function toggleTextSize() {
  textBig = !textBig;
  try { localStorage.setItem(TEXT_KEY, textBig ? "big" : "normal"); } catch { /* storage blocked */ }
  applyTextSize();
}
applyTextSize();
function toggleMusic() {
  setBgmOn(!audio.bgmOn);
  game.toast(musicLabel() + "  (M)", 1.6);
}

// ---------- the gate-of-light button (after the white wolf: to the plaza in front of Gwanghwamun and back) ----------
const warpBtn = $("warp");
let warpLabel = null, warpKey = "", warpShownAt = 0;
function updateWarpButton() {
  const free = game.mode === "play" && game.room && game.state && !game.paused && !game.dialog && !game.menu && game.scripting === 0 && !game.cg && !(game.slowT > 0);
  const before = warpLabel;
  warpLabel = free ? C.warpLabel(game) : null;
  // keys only count once the button has been up a moment, so mashing through dialogue never warps by accident
  if (warpLabel && !before) warpShownAt = performance.now();
  const hint = input.last === "touch" ? "" : input.last === "pad" ? "X" : "Enter"; // UI-CH D-160 (Ⓧ -> X)
  const key = warpLabel ? warpLabel + hint : "";
  if (key === warpKey) return;
  warpKey = key;
  warpBtn.classList.toggle("hidden", !warpLabel);
  // the label stands alone (the wolf-den button reads exactly "???"); the key goes in the tooltip
  if (warpLabel) { warpBtn.textContent = warpLabel; warpBtn.title = hint; }
}
warpBtn.addEventListener("pointerdown", (e) => {
  e.preventDefault(); e.stopPropagation();
  if (warpLabel) { warpLabel = null; game.script(() => C.warp(game)); }
});
