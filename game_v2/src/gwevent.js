// Hidden event "Cheolhwa" (iron fire) at the Gwanghwamun plaza: a samulnori troupe plays, a giant hand grabs the
// palace wall, the three-headed ash beast rises to heavy metal, a full-screen transformation, an air battle in the
// ember-iron armor with hwacha volleys from below and the rude AI "Soot", then an energy-out portal home.
// Timeline, cue sheet and numbers follow gw_event/DESIGN.md. Hooked from main.js (update + camera).
import { THREE, R, input, wasPressed, audio, playBgm, clamp, lerp, LAYERS, fakeMouse, setLast, duck as duckBus, stopBgm } from "./core.js";
import { PLAZA, ground, WOLF_DEN } from "./world.js";
import { plazaRefs } from "./plaza.js";
import { AREA_BGM, DEN_BACK } from "./content.js";
import { armorRig, ashWyrm, WYRM, hwacha, arrowMesh, musician, portal, Parts, glowMat, flame, eventShading, applyWyrmSkin, setWyrmSkin } from "./gwmodels.js";
import { POV, povInit, povCamera, povTell, povStep, povTracer as tracer } from "./gwpov.js"; // EV-P2 (D-101 / D-153: third person only)
import * as CM from "./gwcameo3d.js"; // EV-CM: test_02 cameos as plaza billboards (D-153 5)
import * as SOOT from "./gwsoot.js"; // EV-S2: every Soot line, per-attempt sets, drunk playback, banter (shared by V1/V2/V3)

const V3 = THREE.Vector3;
const O = { x: PLAZA.x, z: PLAZA.z };
const L = (x, y, z, v = new V3()) => v.set(O.x + x, y, O.z + z);
const MZ = -82, MS = 1.35, HS = 1.7; // the beast stands behind the gate: local z, body scale, hand scale
const ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const easeOut = (k) => { k = clamp(k, 0, 1); return 1 - (1 - k) * (1 - k) * (1 - k); };
const rnd = (a, b) => a + Math.random() * (b - a);
const $ = (id) => document.getElementById(id);

// the troupe's music replaces the plaza's area music
AREA_BGM.plaza = "gw_samulnori";

// ---------------------------------------------------------------- state
const E = {
  st: "idle", clock: 0, built: false, keys: new Set(), mouseHeld: false,
  T: 0, C: 0, F: 0, X: 0, ci: 0, s0T: 0, cam: null, fly: { yaw: 0, pitch: 0.1, dist: 8.5 }, ai: null, bubbles: [],
};
const H = { pos: new V3(), vel: new V3(), yaw: Math.PI, energy: 100, inv: 0, blink: 0, boostT: 0, boostCD: 0, boostDir: new V3(), knock: new V3(), knockT: 0,
  fireCD: 0, holdT: 0, wasHeld: false, misCD: 0, misQ: [], beamPose: 0, lock: 1, alt: 0, scale: 1 };
addEventListener("keydown", (e) => { if (e.code === "KeyR" || e.code === "KeyC") { E.keys.add(e.code); setLast("kb"); } }); // UI-CH D-160: R/C count as the keyboard
addEventListener("keyup", (e) => E.keys.delete(e.code));
addEventListener("blur", () => { E.keys.clear(); E.mouseHeld = false; });
addEventListener("mousedown", (e) => { if (e.button === 0 && !fakeMouse()) E.mouseHeld = true; }); // UI-CH D-160 R5: not the copy of a touch
addEventListener("mouseup", (e) => { if (e.button === 0) E.mouseHeld = false; });
function padState() {
  const out = { b: [], lt: 0, rt: 0 };
  const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter((p) => p && p.connected !== false) : [];
  for (const p of pads) {
    p.buttons.forEach((x, i) => { if (x.pressed || x.value > 0.5) out.b[i] = true; });
    out.lt = Math.max(out.lt, (p.buttons[6] && p.buttons[6].value) || 0);
    out.rt = Math.max(out.rt, (p.buttons[7] && p.buttons[7].value) || 0);
  }
  return out;
}

// ---------------------------------------------------------------- audio
const SFX = ["handgrab", "rumble", "roar_a", "roar_b", "roar_c", "jing", "flash", "partfly", "armor_lock", "armor_lock2", "jet", "beam", "missile", "explosion", "hit", "singijeon", "singijeon_burst", "firebreath", "lowenergy", "portal"];
const VOICE = ["hero_shout", "hero_shout_alt"];
// EV-S2 / EV-W2 / EV-CM: final sounds and voices under their own file names (A.buf["gw_ai_12"] ...)
const SFX_F = ["gw_partfly_2", "gw_partfly_3", "gw_stun", "gw_head_crack", "gw_roar_death", "gw_ash_rise", "gw_crowd_cheer", "gw_reward_sting", "cheol_swallow", "summon_circle", "summon_pop", "gw_cm_impact", "gw_partfly", "gw_armor_lock2", "gw_portal", "gw_jing"];
const VOICE_F = [...SOOT.FILES, "gw_sm_eolssigu", "gw_sm_scream_a", "gw_sm_scream_b", "gw_cm_toro", "gw_cm_rel", "gw_cm_ronin", "gw_cm_doc", "gw_cm_sifu_kiai", "gw_cm_sifu_hah"];
const A = { loading: false, ready: false, buf: {}, duck: null, last: {}, metal: null, tf: null, rumble: null, jet: null, boom: [] };
function loadAudio() {
  if (A.loading || !audio.ctx) return;
  A.loading = true;
  const ctx = audio.ctx;
  A.duck = ctx.createGain(); A.duck.connect(audio.bgmGain);
  const load = async (key, path) => { try { const r = await fetch(path); if (r.ok) A.buf[key] = await ctx.decodeAudioData(await r.arrayBuffer()); } catch { /* missing file: stay silent */ } };
  Promise.all([
    ...["samulnori", "metal", "transform", "battle_metal", "battle_metal_in", "battle_metal_cut"].map((n) => load("bgm_" + n, `assets/bgm/gw_${n}.mp3`)),
    load("body_fall", "assets/sfx/gw_body_fall.mp3"), // EV-P2 3A.3
    ...SFX.map((n) => load(n, `assets/sfx/gw_${n}.mp3`)),
    ...VOICE.map((n) => load(n, `assets/voice/gw_${n}.mp3`)),
    load("gw_victory", "assets/bgm/gw_victory.mp3"), // EV-W2 M4
    ...SFX_F.map((n) => load(n, `assets/sfx/${n}.mp3`)),
    ...VOICE_F.map((n) => load(n, `assets/voice/${n}.mp3`)),
  ]).then(() => { if (A.buf.bgm_samulnori) audio.buffers.bgm_gw_samulnori = A.buf.bgm_samulnori; A.ready = true; });
}
// play a buffer: o.music routes through the ducked music bus (follows the music on/off toggle); every other sound goes through the
// D-130 sfx duck bus except o.voice and o.noDuck (a tell sound, D-119 5 / D-121); o.out overrides, o.delay = seconds from now
function play(key, vol = 1, rate = 1, o = {}) {
  const ctx = audio.ctx, b = A.buf[key];
  if (!ctx || !b) return null;
  const src = ctx.createBufferSource();
  src.buffer = b; src.playbackRate.value = rate;
  if (o.loop) { src.loop = true; if (o.loopStart != null) { src.loopStart = o.loopStart; src.loopEnd = o.loopEnd || b.duration; } }
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(g);
  // AU-2/AU-4b V2 port (D-171, D-179 2, D-181 1): voices on the voice bus; every event sound and voice (not the music, not the epilogue
  // radio) passes one trim per destination; the big events dip the music -3 dB; each play is written to __sndLog
  let out = o.out || (o.music ? A.duck : o.voice ? (audio.voxGain || audio.sfxGain) : o.noDuck ? audio.sfxGain : sfxDuckBus());
  const radio = !!o.out && o.out === radioOut, k = o.music || radio ? 1 : o.voice ? EV_TRIM_VOX : o.noDuck ? EV_TRIM_TELL : EV_TRIM;
  if (k !== 1) out = evTrim(out, k);
  g.connect(out);
  if (EV_BIG.has(key)) duckBus(audio.musDuck, -3, 0.05, 0.3, 0.3, "big");
  { const L = window.__sndLog; if (L) { L.push({ t: +(o.when || ctx.currentTime + (o.delay || 0)).toFixed(3), real: +(performance.now() / 1000).toFixed(3), name: key, bus: o.music ? "ev-bgm" : o.voice ? "ev-vox" : "ev-sfx", vol: +(vol * k).toFixed(3), rate: +rate.toFixed(3), pan: 0 }); if (L.length > 2000) L.splice(0, L.length - 2000); } }
  try { src.start(o.when || (o.delay ? ctx.currentTime + o.delay : 0), o.offset || 0); } catch { return null; } // o.when: audio-clock start (EV-P2: the metal loop joins its intro sample-accurately)
  return {
    src, g, dur: (b.duration - (o.offset || 0)) / rate,
    stop(f = 0) { const t = ctx.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); if (f > 0) { g.gain.linearRampToValueAtTime(0, t + f); try { src.stop(t + f + 0.05); } catch { /* */ } } else { try { src.stop(); } catch { /* */ } } },
    ramp(to, d) { const t = ctx.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(to, t + d); },
  };
}
// a tell sound: never ducked under a line (D-121)
function tellSfx(key, vol = 1, rate = 1) { return play(key, vol, rate, { noDuck: true }); }
// a sound effect with an optional minimum gap (game time) and a cap on how many explosions ring at once
function sfx(key, vol = 1, rate = 1, gap = 0) {
  if (gap && A.last[key] != null && E.clock - A.last[key] < gap) return null;
  A.last[key] = E.clock;
  if (key === "explosion") { A.boom = A.boom.filter((t) => t > E.clock); if (A.boom.length >= 3) return null; A.boom.push(E.clock + 1.2); }
  return play(key, vol, rate); // D-134: the duck bus does the stepping back now (no second per-sound cut)
}
function duck(d) {
  if (!A.duck) return;
  const t = audio.ctx.currentTime, g = A.duck.gain;
  g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0.55, t + 0.15); g.setValueAtTime(0.55, t + d); g.linearRampToValueAtTime(1, t + d + 0.4);
}
function stopAreaMusic() {
  stopBgm(0); // AU-2 V2: the lap playing, the lap booked next and its timer
  audio.currentName = "gw_quiet";
}
function stopAll(f = 0.3) {
  for (const k of ["metal", "tf", "rumble", "jet"]) if (A[k]) { A[k].stop(f); A[k] = null; }
  if (E.victory) { E.victory.stop(f); E.victory = null; }
  if (D && D.card) D.card.style.display = "none";
  if (S3.summonDecal) S3.summonDecal.visible = false;
  CM.hide();
  sootStop(0.1);
}
// ---------------------------------------------------------------- Soot, the armour's AI (EV-S2: the shared gwsoot.js lines, levels,
// per-attempt sets, drunk playback, banter; the same rules as V1/V3 - D-105 ... D-151, D-148 quiet opening, D-130 pre-duck)
// levels: 0 story (cuts anything), 1 warning (cuts reactions/banter with a 0.1 s fade, waits behind a story line or warning),
// 2 reaction (cuts banter, waits otherwise), 3 banter (only into silence)
const VB = (n) => A.buf[n];
const PHASE = () => (E.st === "s5" ? "fight" : E.st === "s8" ? "win" : E.st === "s6" ? "out" : E.st === "s3" ? "tf" : E.st === "s4" ? "lift" : E.st === "idle" || E.st === "out" ? "done" : "intro");
const vq = [];
const vo = { h: null, hic: null, lvl: 9, until: 0, sub: null, subUntil: 0, said: {}, files: {}, n: 0, t0: 0, st: { said: {}, at: {}, cls: {} }, headAgain: {} };
const VLOG = [];
window.__sootLog = VLOG;
const FIGHT_LOG = () => VLOG.filter((x) => x.phase === "fight" && x.kind !== "pre"); // D-125 1
window.__sootStats = (f0, f1) => { const a = f0 ?? (E.f0Clock ?? 0), b = f1 ?? (E.fEndClock ?? E.clock), L = FIGHT_LOG(); return { ...SOOT.talkStats(L, a, b), heard: L.filter((x) => x.t0 >= a && x.t0 < b && x.dur >= 0.6).length }; };
const DROPS = (window.__sootDrop = window.__sootDrop || []);
const dropAt = {};
const fNow = () => (E.st === "s5" ? E.F : E.st === "s8" ? E.W : E.st === "s6" ? E.X : E.st === "s3" ? E.C : E.T) || 0;
const romanLog = (k, extra = {}) => (window.__romanLog = window.__romanLog || []).push({ v: 2, k, F: +fNow().toFixed(2), clock: +E.clock.toFixed(3), ...extra });
// D-130 (user: "숯이 말하기 전에 다른 효과음을 줄이면 되지"): every event sound but the voices and the tell sounds runs through this
// gain; a line ducks it (and the music bus) from VPRE s before the voice starts, warnings deeper, back over 0.3 s (D-134 V1 values)
let sfxDuck = null;
function sfxDuckBus() {
  if (!audio.ctx || !audio.sfxGain) return audio.sfxGain;
  if (!sfxDuck) { sfxDuck = audio.ctx.createGain(); sfxDuck.connect(audio.sfxGain); }
  return sfxDuck;
}
const VPRE = 0.15, DUCK_WARN = 0.28, DUCK_LINE = 0.42, DUCK_REL = 0.3; // the effects duck (D-130 / D-134 values)
const MUS_DUCK_WARN = 0.71, MUS_DUCK_METAL = 0.71, MUS_DUCK_LINE = 0.79; // D-181 2 (user D-180): music under Soot -3 / -3 / -2 dB (was -11.1 / -9 / -7.5)
// AU-2/AU-4b (D-171, V1/V3 values): one trim per destination; D-181 1 voices 0.25; D-179 2 tells (noDuck) 0.25 in every version; the
// ducked effects start at 0.25 (V1 was raised to 0.32 by D-181 4, V3 0.32 by D-179 2) and are set by the V2 event loudness measure
const EV_TRIM = 0.39, EV_TRIM_VOX = 0.25, EV_TRIM_TELL = 0.25; // D-186 5: V1/V3 0.32 at sfxVol 0.55; V2 sfxVol 0.45 -> 0.39 keeps the same event-effects level (0.32 x 0.55 / 0.45)
const EV_BIG = new Set(["explosion", "body_fall", "gw_explosion", "gw_body_fall", "gw_core_burst"]);
const trims = new Map();
function evTrim(out, k = EV_TRIM) { if (!out || !audio.ctx) return out; let t = trims.get(out); if (!t) { t = audio.ctx.createGain(); t.gain.value = k; t.connect(out); trims.set(out, t); } return t; }
let lastSfxDuck = 0.42;
const VOICE_GAIN = 1.3; // the voices were mastered ~6 dB under the beams
let lastDuck = 0.55;
function preDuck(node, k, t, d, pre = VPRE) {
  const gg = node.gain;
  gg.cancelScheduledValues(t); gg.setValueAtTime(gg.value, t);
  gg.linearRampToValueAtTime(k, t + Math.max(0.02, pre));
  gg.setValueAtTime(k, t + Math.max(0.02, pre) + d); gg.linearRampToValueAtTime(1, t + Math.max(0.02, pre) + d + DUCK_REL);
}
let radioOut = null;
function radioBus() {
  // DESIGN_ADD 6.4: 72·73 at the den sound "faintly, from somewhere" - a radio band 400-3000 Hz, -6 dB
  if (radioOut || !audio.ctx) return radioOut;
  const c = audio.ctx, hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), g = c.createGain();
  hp.type = "highpass"; hp.frequency.value = 400; lp.type = "lowpass"; lp.frequency.value = 3000; g.gain.value = 0.5;
  hp.connect(lp); lp.connect(g); g.connect(audio.voxGain || audio.sfxGain); // AU-4b: the radio sits on the voice bus, untrimmed (D-171 1)
  return (radioOut = hp);
}
function voice(name, vol = 1, o = {}) {
  const pre = o.now ? 0 : VPRE; // D-130 pre-roll (a shout synced to a picture cut plays at once)
  if (vo.h) vo.h.stop(o.cutFade ?? 0.05);
  if (vo.hic) { vo.hic.stop(0.02); vo.hic = null; }
  vo.h = play(name, vol * VOICE_GAIN, 1, { voice: true, out: o.radio ? radioBus() : undefined, delay: pre });
  let d = VB(name) ? VB(name).duration : 3;
  if (vo.h && o.drunk) d = SOOT.applyDrunk(audio.ctx, vo.h.src, VB(name).duration); // attempt 5: slowed, wobbling pitch
  if (vo.h && o.hic && VB(o.hic)) { vo.hic = play(o.hic, VOICE_GAIN, 1, { voice: true, delay: pre + d + 0.12 }); d += 0.12 + VB(o.hic).duration; }
  if (audio.ctx) {
    const t = audio.ctx.currentTime, metal = !!A.metal;
    const dk = (lastDuck = o.warn ? MUS_DUCK_WARN : metal ? MUS_DUCK_METAL : MUS_DUCK_LINE); // D-181 2 (user D-180): the music stays almost put under Soot
    lastSfxDuck = o.warn ? DUCK_WARN : DUCK_LINE; // D-181: logged next to the music duck
    if (A.duck) preDuck(A.duck, dk, t, d, pre);
    const s = sfxDuckBus(); if (s && s !== audio.sfxGain) preDuck(s, o.warn ? DUCK_WARN : DUCK_LINE, t, d, pre);
  }
  return pre + d;
}
function queueAi(n, lvl, o, front = false) {
  if (vq.some((q) => q.n === n)) return;
  if (lvl === 3) return; // banter never waits
  vq.push({ n, lvl, at: E.clock, o, front, down: SOOT.HEADLINE.has(n) ? E.headDownClock : null }); // D-151: a head line (and its replay) counts from the fall
}
// D-119 2 / D-120 4: game seconds until the next attack tell starts (V2: E.atk {t, tell, dur}; the cool after one is E.atkCD)
function nextTellIn() {
  if (E.st !== "s5" || E.pre) return 99;
  const k = E.atk;
  if (k) return k.t < k.tell ? 0 : Math.max(0, k.tell + (k.dur || 0) - k.t) + (E.F > 60 ? 2.0 : 2.6);
  if (E.F >= 3 && (E.shockQ > 0 || E.shockT >= 30) && E.atkCD <= 0.8) return 0;
  return Math.max(0, E.atkCD, 3 - E.F, E.stunT || 0);
}
// D-120 2 / D-125 1: talk brake - at 58 % talk so far (the candidate counted in), no non-must reaction and no banter, until 4.2 s of quiet
const braked = (dur = 0) => {
  if (E.st !== "s5" || E.f0Clock == null || E.clock - E.f0Clock < 4 || E.clock - vo.until >= 4.2) return false;
  const span = E.clock - E.f0Clock, s = SOOT.talkStats(FIGHT_LOG(), E.f0Clock, E.clock).share;
  return (s * span + dur) / (span + dur) >= 0.58;
};
const isWarn = (n) => SOOT.LINES[n] && SOOT.LINES[n][5] === "warn";
// D-72: a subtitle stays for the longest of audio + 0.9 s, the Korean at 7 characters a second, the English at 15, and 2.5 s; last 0.4 s fades
const SUB_HOLD = 0.9, SUB_KO_CPS = 7, SUB_EN_CPS = 15, SUB_MIN = 2.5;
function subHold(ko, en, dur) { return Math.max(dur + SUB_HOLD, ko.length / SUB_KO_CPS, en.length / SUB_EN_CPS, SUB_MIN); }
function sootAttempt() { return E.pre || !E.attempt ? gwAttempt() : E.attempt; }
const isMustLike = (n) => SOOT.MUST.has(n) || SOOT.HEADLINE.has(n) || n === 12 || n === 78;
// SD-16 / quality_bar 247: every line asked for and not played is logged with its fate (queued / dropped)
function ai(n, o = {}) {
  const r = aiCore(n, o);
  const fate = vq.some((q) => q.n === n) ? "queued" : "dropped", key = n + ":" + fate;
  if (r === false && !(E.clock - (dropAt[key] ?? -9) < 1) && (dropAt[key] = E.clock) != null) DROPS.push({ v: 2, n, kind: o.kind || "line", F: +fNow().toFixed(2), clock: +E.clock.toFixed(3), phase: PHASE(), fate, busy: E.clock < vo.until ? vo.n : E.clock < vo.subUntil ? "sub:" + vo.n : null, force: !!o.force });
  return r;
}
// D-148 (user): in the fight Soot stays quiet until the beast's first attack tell starts (or F8 if that is late); lines asked
// for meanwhile wait in the queue (stale ones expire as usual) and play in order after. E.sootOpen = the clock she may talk from.
const HOLD_MAX = 8;
function sootHold() {
  if (E.st !== "s5" || E.pre) return false;
  if (E.sootOpen != null) return false;
  if (E.atk || E.F >= HOLD_MAX) { E.sootOpen = E.clock; romanLog("sootOpen", { by: E.atk ? E.atk.type : "F8" }); return false; }
  return true;
}
function aiCore(n, o = {}) {
  const ph = PHASE();
  const kind = o.kind || (n === 1 && E.pre ? "pre" : "line");
  const L = kind === "banter" ? 3 : kind === "pre" || kind === "win" ? 0 : SOOT.level(n);
  if (kind === "line" && L > 0 && (ph === "win" || ph === "out" || ph === "done")) return false; // after the fight only story lines
  if (sootHold() && (kind === "banter" || (kind === "line" && L > 0))) { queueAi(n, L, o); return false; } // D-148: the opening stays quiet
  if (kind === "line" && !o.force && !SOOT.allowed(n, vo.st, E.clock)) return false;
  const playing = E.clock < vo.until;
  if (ph === "fight" && kind === "line" && L === 2) {
    if (!isMustLike(n) && braked(VB("gw_ai_" + n) ? VB("gw_ai_" + n).duration : 2.5)) return false; // D-120 2
    if (nextTellIn() < 0.8) { queueAi(n, L, o); return false; } // D-120 4: a reaction waits out a tell that is about to start
  }
  // D-120 4: a P1 that is not a tell warning (energy 7, 22 ...) never cuts the line playing: front of the queue (3 s)
  if (playing && ph === "fight" && kind === "line" && L === 1 && !isWarn(n)) { queueAi(n, L, o, true); return false; }
  // D-143 (b): ...and it goes behind a head-down line that is already waiting
  if (!o.force && ph === "fight" && kind === "line" && L === 1 && !isWarn(n) && vq.some((q) => SOOT.HEADLINE.has(q.n))) { queueAi(n, L, o, true); return false; }
  if (playing) {
    if (L === 3) return false;
    // D-109: a reaction never cuts banter; D-143 (b) r2: a head-down line cuts an ordinary reaction that is playing
    const cutsReaction = L === 2 && SOOT.HEADLINE.has(n) && kind === "line" && vo.lvl === 2 && vo.banterN == null && !SOOT.MUST.has(vo.n) && !SOOT.HEADLINE.has(vo.n);
    if (L === 2 && vo.lvl <= 3 && !cutsReaction) { if (SOOT.MUST.has(n) || n === 12 || n === 78 || vo.until - E.clock > 1.2) queueAi(n, L, o); return false; }
    if (L === 1 && vo.lvl <= 1) { queueAi(n, L, o); return false; }
  } else if (E.clock < vo.subUntil && L >= 2 && !(SOOT.HEADLINE.has(n) && vo.lvl === 2 && !SOOT.MUST.has(vo.n) && !SOOT.HEADLINE.has(vo.n))) { if (L === 2) queueAi(n, L, o); return false; } // D-72: reactions wait for the text
  // D-105: a reaction that is not a must-hear needs the banter gap after the last line
  else if (L === 2 && !SOOT.MUST.has(n) && !o.force && E.clock - vo.until < banterGap()) { if (n === 12 || n === 78) queueAi(n, L, o); return false; }
  // D-50: a must-hear line cut in its first 0.6 s plays again afterwards; D-118: a head-down line cut before 80 % plays once more
  if (playing && vo.n && SOOT.MUST.has(vo.n) && E.clock - vo.t0 < 0.6) { queueAi(vo.n, vo.lvl, vo.o); vo.said[vo.n]--; }
  else if (playing && SOOT.HEADLINE.has(vo.n) && !vo.headAgain[vo.n] && E.clock - vo.t0 < 0.8 * (vo.until - vo.t0)) { vo.headAgain[vo.n] = true; queueAi(vo.n, vo.lvl, vo.o); vo.said[vo.n]--; }
  const attempt = sootAttempt();
  const pick = kind === "banter" ? o.pick : SOOT.lineFor(n, attempt, vo.files, kind);
  if (!pick) return false;
  if (ph === "tf" || ph === "done") pick.drunk = false; // the drinking is only revealed by the pre-battle line
  const hic = pick.drunk ? SOOT.hiccupNext() : null;
  const txt = pick.drunk ? SOOT.drunkText(pick.en, pick.ko, hic) : { en: pick.en, ko: pick.ko };
  const file = VB(pick.file) || kind !== "pre" ? pick.file : "gw_ai_1";
  if (playing && VLOG.length) { const lv = VLOG[VLOG.length - 1]; if (lv.t0 + lv.dur > E.clock) { lv.dur = +Math.max(0, E.clock - lv.t0).toFixed(3); lv.cut = true; lv.cutBy = n; } }
  if (playing) endBanter(E.clock);
  const d = voice(file, 1, { drunk: pick.drunk, hic, cutFade: L <= 1 ? 0.1 : 0.05, radio: o.radio, warn: isWarn(n) && kind === "line" });
  vo.n = n; vo.t0 = E.clock + VPRE; vo.lvl = L; vo.o = o; vo.file = file;
  vo.until = E.clock + d;
  vo.sub = txt; vo.subUntil = E.clock + subHold(txt.ko, txt.en, d); // D-72
  vo.said[n] = (vo.said[n] || 0) + 1;
  vo.files[pick.file] = (vo.files[pick.file] || 0) + 1;
  if (kind === "line") SOOT.markSaid(n, vo.st, E.clock);
  vo.banterN = kind === "banter" && typeof n === "number" ? n : null; // D-109 2
  const headLag = SOOT.HEADLINE.has(n) && kind === "line" && E.headDownClock != null ? +(E.clock + VPRE - E.headDownClock).toFixed(2) : null; // D-143 (b)
  VLOG.push({ v: 2, n, file, kind, lvl: L, t0: +(E.clock + VPRE).toFixed(3), dur: +(d - VPRE).toFixed(3), pre: VPRE, F: +fNow().toFixed(2), phase: ph, attempt, drunk: !!pick.drunk, hic: hic || null, ko: txt.ko, trig: o.quietcap ? "quietcap" : o.trig || null, tell: E.atk ? E.atk.type + "@" + E.atk.t.toFixed(2) : null, duck: lastDuck, sfxDuck: lastSfxDuck, headLag });
  (window.__subT = window.__subT || []).push({ v: 2, n, t0: +E.clock.toFixed(3), audio: +d.toFixed(3), shownFor: +(vo.subUntil - E.clock).toFixed(3) });
  return true;
}
// DESIGN_ADD 6.3 / D-105: banter only into silence - 3.0 s, 4.6 s once the fight so far is at 50 % talk
const banterGap = () => (E.f0Clock != null && E.clock - E.f0Clock > 4 && SOOT.talkStats(FIGHT_LOG(), E.f0Clock, E.clock).share >= 0.5 ? 4.6 : 3.0);
// D-109 2-3: a banter line counts as heard only if 80 % of it played; 64/65 cut earlier come back once in the same run
function endBanter(at) {
  const n = vo.banterN; if (n == null) return;
  vo.banterN = null;
  const frac = (at - vo.t0) / Math.max(0.01, vo.until - vo.t0);
  if (frac >= 0.8) SOOT.heardMark(n);
  else { vo.said[n] = Math.max(0, (vo.said[n] || 1) - 1); if ((n === 64 || n === 65) && !vo.again) vo.again = n; }
}
function banterTick() {
  if (E.st !== "s5" || E.pre || vq.length || E.F < 1 || sootHold()) return;
  if (vo.banterN != null && E.clock >= vo.until) endBanter(vo.until);
  if (E.clock < vo.subUntil || E.clock - vo.until < banterGap() + 0.3) return; // D-109 1
  const k = E.atk;
  if (k && k.t < Math.min(k.tell, 0.6)) return;
  if (!k && E.atkCD < 1.2) return;
  if (E.vTell) return; // the volley call
  if (braked(2.5)) return; // D-120 2
  // D-119 2: a banter starts only if it ends 0.3 s before the next tell; the first line of the usual order that fits is taken
  const room = nextTellIn() - 0.3, attempt = sootAttempt(), st = E.game ? E.game.state.flags : {};
  const fits = (p) => p && (VB(p.file) ? VB(p.file).duration : 3) / (p.drunk ? 0.93 : 1) <= room;
  const files = { ...vo.files }, said = { ...vo.said };
  for (let i = 0; i < 6; i++) {
    const p = SOOT.attemptBanter(attempt, files);
    if (!p) break;
    if (fits(p)) return void ai(p.file, { kind: "banter", pick: p });
    files[p.file] = 1;
  }
  if (typeof vo.again === "number") { const p = SOOT.lineFor(vo.again, attempt, vo.files); if (fits(p)) { const n = vo.again; vo.again = true; return void ai(n, { kind: "banter", pick: p }); } } // D-109 3
  for (let i = 0; i < 8; i++) {
    const n = SOOT.pickBanter({ runs: st.gwRuns || 0, victory: !!st.gwVictory, said });
    if (n == null) return;
    const p = SOOT.lineFor(n, attempt, vo.files);
    if (fits(p)) return void ai(n, { kind: "banter", pick: p });
    said[n] = 1;
  }
}
// D-143 (a): quiet cap - 4.5 s of silence with nothing waiting: one general line not yet said this run (P3 51-63), the shortest
// that ends 0.8 s before the next tell; it ignores the talk brake and is logged "quietcap". D-148: the quiet opening is not counted
const QUIET_CAP = 4.5, QUIET_POOL = [51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63];
function quietCap() {
  if (E.st !== "s5" || E.pre || vq.length || E.F < 1 || E.vTell) return;
  if (sootHold() || E.clock < vo.subUntil || E.clock - Math.max(vo.until, E.sootOpen ?? 0) < QUIET_CAP) return;
  const room = nextTellIn() - 0.8, attempt = sootAttempt();
  let best = null, bestD = 1e9;
  for (const n of QUIET_POOL) {
    if (vo.said[n] || !SOOT.allowed(n, vo.st, E.clock)) continue;
    const p = SOOT.lineFor(n, attempt, vo.files);
    if (!p) continue;
    const d = (VB(p.file) ? VB(p.file).duration : 3) / (p.drunk ? 0.93 : 1) + VPRE;
    if (d <= room && d < bestD) { best = n; bestD = d; }
  }
  if (best != null) ai(best, { force: true, quietcap: true });
}
// queued lines play in the next gap, most urgent first (D-50/D-72; DESIGN_ADD 6.2 waits: warning 1.0 s, reaction 2.5 s, must-hear 6 s)
function pumpAi() {
  if (sootHold()) return; // D-148: nothing plays or ages before the opening
  for (let i = vq.length - 1; i >= 0; i--) {
    const q = vq[i], age = E.clock - (E.sootOpen != null ? Math.max(q.at, E.sootOpen) : q.at);
    if (SOOT.HEADLINE.has(q.n) && q.down != null && E.clock - q.down > 8) { vq.splice(i, 1); DROPS.push({ v: 2, n: q.n, F: +fNow().toFixed(2), clock: +E.clock.toFixed(3), phase: PHASE(), fate: "expired", waited: +(E.clock - q.down).toFixed(2), busy: vo.n, fromFall: true }); continue; } // D-151
    const keep = SOOT.HEADLINE.has(q.n) ? 8 : q.n === 7 || q.front ? (vq.some((h) => SOOT.HEADLINE.has(h.n)) ? 8 : 3) : q.n === 10 ? 5 : SOOT.MUST.has(q.n) || q.n === 12 || q.n === 78 ? 6 : q.lvl <= 1 ? 1.0 : 2.5;
    if (age > keep) { vq.splice(i, 1); DROPS.push({ v: 2, n: q.n, F: +fNow().toFixed(2), clock: +E.clock.toFixed(3), phase: PHASE(), fate: "expired", waited: +age.toFixed(2), busy: vo.n }); }
  }
  if (!vq.length) return;
  // D-118 / D-143 (b): story lines and tell warnings first, then a head-down line, then the other P1 lines (energy), then reactions
  const rank = (q) => (q.lvl === 0 ? 0 : q.lvl === 1 && isWarn(q.n) ? 1 : SOOT.HEADLINE.has(q.n) ? 2 : q.lvl === 1 ? 3 : 4);
  vq.sort((a, b) => rank(a) - rank(b) || a.at - b.at);
  const q = vq[0];
  if (E.clock < (q.lvl <= 1 ? vo.until : Math.max(vo.until + (SOOT.MUST.has(q.n) || q.n === 12 || q.n === 78 ? 0.35 : banterGap()), vo.subUntil))) return;
  vq.shift();
  ai(q.n, { ...(q.o || {}), force: true });
}
function sootReset() {
  vo.until = 0; vo.sub = null; vo.subUntil = 0; vo.said = {}; vo.files = {}; vo.lvl = 9; vo.n = 0; vo.banterN = null; vo.again = null; vo.headAgain = {}; vo.st = { said: vo.said, at: {}, cls: {} };
  SOOT.resetDrunk();
  vq.length = 0;
  for (const k in dropAt) delete dropAt[k];
}
function sootStop(fade = 0.05) { if (vo.h) vo.h.stop(fade); if (vo.hic) vo.hic.stop(0.02); vo.h = null; vo.hic = null; vo.until = 0; vo.sub = null; vo.subUntil = 0; vq.length = 0; }
// ---------------------------------------------------------------- DOM: HUD, subtitles, overlay
const CSS = `
#wrap.gw-on #hud, #wrap.gw-on #warp, #wrap.gw-on #prompt, #wrap.gw-on #boss, #wrap.gw-on #reticle, #wrap.gw-on #area, #wrap.gw-on #toast { display: none !important; }
#gw-hud { position: absolute; inset: 0; pointer-events: none; z-index: 6; }
#gw-hud.off, #gw-tf.off { display: none; }
#gw-en { position: absolute; right: calc(var(--s) * 8px); top: calc(var(--s) * 7px); width: calc(var(--s) * 96px); text-align: right; }
#gw-en span { font-size: calc(var(--s) * 5.5px); color: #ffcf8a; letter-spacing: 0.18em; text-shadow: 0 0 3px #000, 0 1px 0 #000; }
#gw-en .bar { margin-top: calc(var(--s) * 1.5px); height: calc(var(--s) * 4.5px); background: rgba(20, 14, 10, 0.85); border: 1px solid #6a4224; box-shadow: 0 0 0 1px #120c08; }
#gw-en .bar i { display: block; height: 100%; width: 100%; background: linear-gradient(#ffc060, #e0601a); box-shadow: 0 0 8px #ff8a2a; }
#gw-en.low .bar i { animation: gwBlink 0.5s steps(2) infinite; }
#gw-en .mis { margin-top: calc(var(--s) * 2px); font-size: calc(var(--s) * 4.6px); color: #e8dcc4; text-shadow: 0 0 3px #000; letter-spacing: 0.08em; }
#gw-heads { position: absolute; left: 50%; top: calc(var(--s) * 7px); transform: translateX(-50%); display: flex; gap: calc(var(--s) * 7px); }
#gw-heads .h { width: calc(var(--s) * 40px); text-align: center; font-size: calc(var(--s) * 5px); color: #e8e0d0; text-shadow: 0 0 3px #000, 0 1px 0 #000; letter-spacing: 0.1em; }
#gw-heads .h .b { height: calc(var(--s) * 2.6px); background: rgba(20, 16, 14, 0.85); border: 1px solid #3a302a; margin-top: calc(var(--s) * 1px); }
#gw-heads .h .b i { display: block; height: 100%; width: 100%; background: linear-gradient(#e8ecee, #8a9096); }
#gw-heads .h.down { opacity: 0.4; }
#gw-heads .h.lock { color: #ffb04a; }
#gw-heads .h.stun span::after { content: " · 기절"; color: #ffd27a; }
#gw-ai { position: absolute; left: calc(var(--s) * 8px); bottom: calc(var(--s) * 8px); display: flex; align-items: flex-end; gap: calc(var(--s) * 4px); }
#gw-ai .por { position: relative; width: calc(var(--s) * 30px); height: calc(var(--s) * 30px); border-radius: 50%; background: #120c0a url(assets/cg/gw_ai_portrait.png) center / cover; box-shadow: 0 0 0 1px #6a4a2a, 0 0 8px rgba(255, 120, 40, 0.45); flex: none; }
#gw-ai .por.talk { box-shadow: 0 0 0 1px #ffb04a, 0 0 16px rgba(255, 140, 50, 0.95); }
#gw-ai .sub { max-width: min(62vw, calc(var(--s) * 180px)); background: rgba(12, 9, 8, 0.8); border: 1px solid #8a5a2a; padding: calc(var(--s) * 2px) calc(var(--s) * 4.5px); font-size: calc(var(--s) * 6.2px); line-height: 1.45; color: #fff; opacity: 0; transition: opacity 0.4s; }
#gw-ai .sub.show { opacity: 1; }
#gw-ai .sub em { display: block; font-style: normal; color: #ffb04a; font-size: 0.82em; font-weight: bold; letter-spacing: 0.15em; }
#gw-ret { position: absolute; left: 0; top: 0; width: calc(var(--s) * 22px); height: calc(var(--s) * 22px); margin: calc(var(--s) * -11px) 0 0 calc(var(--s) * -11px); border: calc(var(--s) * 1px) solid rgba(255, 170, 80, 0.95); border-radius: 50%; box-shadow: 0 0 8px rgba(255, 120, 40, 0.7); border-top-color: transparent; border-bottom-color: transparent; }
#gw-ret.off { display: none; }
#gw-help { position: absolute; left: 50%; bottom: calc(var(--s) * 4px); transform: translateX(-50%); font-size: calc(var(--s) * 4.8px); color: #e8dcc4; background: rgba(10, 8, 7, 0.62); padding: calc(var(--s) * 1px) calc(var(--s) * 5px); white-space: nowrap; transition: opacity 1.2s; text-shadow: 0 1px 0 #000; }
#gw-red { position: absolute; inset: 0; box-shadow: inset 0 0 calc(var(--s) * 50px) rgba(200, 20, 10, 0.7); opacity: 0; transition: opacity 0.4s; }
#gw-tf { position: absolute; inset: 0; z-index: 20; background: #000; }
#gw-tf canvas { width: 100%; height: 100%; display: block; }
#gw-white { position: absolute; inset: 0; background: #fff; opacity: 0; pointer-events: none; z-index: 30; }
#gw-cap { position: absolute; left: 50%; top: 42%; transform: translate(-50%, -50%); font-size: calc(var(--s) * 18px); color: #fff; text-shadow: 0 0 8px #000, 0 2px 0 #000; opacity: 0; transition: opacity 0.25s; z-index: 7; pointer-events: none; }
#gw-card { position: absolute; left: 0; width: 100%; top: 62%; text-align: center; color: #fff4e0; text-shadow: 0 0 3px #000, 0 0 6px #000; z-index: 8; pointer-events: none; }
#gw-card .band { background: rgba(8, 6, 6, 0.55); padding: calc(var(--s) * 4px) 0; }
#gw-card .t { font-size: calc(var(--s) * 14px); font-weight: bold; }
#gw-card .s { font-size: calc(var(--s) * 7px); color: #e8dcc8; margin-top: calc(var(--s) * 2px); }
#gw-card .k { font-size: calc(var(--s) * 6.5px); color: #ffcf9a; margin-top: calc(var(--s) * 2px); }
#gw-card .one { font-size: calc(var(--s) * 8px); }
.gw-bub { position: absolute; left: 0; top: 0; transform: translate(-50%, -100%); background: #fffdf4; color: #1a1410; font-size: calc(var(--s) * 6px); font-weight: bold; padding: calc(var(--s) * 1px) calc(var(--s) * 4px); border-radius: calc(var(--s) * 5px); border: 2px solid #1a1410; white-space: nowrap; pointer-events: none; z-index: 7; }
@keyframes gwBlink { 50% { opacity: 0.25; } }
`;
let D = null;
function buildDom() {
  if (D) return;
  const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
  const wrap = $("wrap");
  const div = (id, html = "", parent = wrap) => { const d = document.createElement("div"); d.id = id; d.innerHTML = html; parent.appendChild(d); return d; };
  const hud = div("gw-hud", `
    <div id="gw-red"></div>
    <div id="gw-en"><span>철화 에너지</span><div class="bar"><i></i></div><div class="mis"></div></div>
    <div id="gw-heads">${WYRM.heads.map((h) => `<div class="h"><span>${h.name}</span><div class="b"><i></i></div></div>`).join("")}</div>
    <div id="gw-ai"><div class="por"></div><div class="sub"><em>숯</em><p style="margin:0"></p></div></div>
    <div id="gw-ret" class="off"></div>
    <div id="gw-help"></div>`);
  hud.classList.add("off");
  const tf = div("gw-tf", "<canvas></canvas>"); tf.classList.add("off");
  const white = div("gw-white"), cap = div("gw-cap");
  D = { hud, tf, cv: tf.querySelector("canvas"), white, cap, bar: hud.querySelector("#gw-en .bar i"), en: $("gw-en"), mis: hud.querySelector("#gw-en .mis"),
    heads: [...hud.querySelectorAll("#gw-heads .h")], por: hud.querySelector("#gw-ai .por"), sub: hud.querySelector("#gw-ai .sub"), subP: hud.querySelector("#gw-ai .sub p"),
    ret: $("gw-ret"), help: $("gw-help"), red: $("gw-red") };
  D.ctx = D.cv.getContext("2d");
}
function caption(text, secs) { D.cap.textContent = text; D.cap.style.opacity = 1; E.capT = secs; }
function bubble(text, getPos, secs) {
  const el = document.createElement("div"); el.className = "gw-bub"; el.textContent = text; $("wrap").appendChild(el);
  E.bubbles.push({ el, getPos, until: E.clock + secs });
}
const _pv = new V3();
function proj(v) {
  _pv.copy(v).project(R.camera);
  if (_pv.z > 1 || Math.abs(_pv.x) > 1.2 || Math.abs(_pv.y) > 1.2) return null;
  return { x: (_pv.x * 0.5 + 0.5) * innerWidth, y: (-_pv.y * 0.5 + 0.5) * innerHeight };
}

// transformation stills (the board's pick: hand-painted 2D cut-ins read as the genre better than a 3D sequence)
const TF_NAMES = ["tf1_call", "tf2_parts", "tf2b_parts", "tf3_gauntlet", "tf4_eyes", "tf5_pose"];
const IMG = {};
function preloadImages() { for (const n of TF_NAMES) if (!IMG[n]) { const im = new Image(); im.src = `assets/cg/gw_${n}.png`; IMG[n] = im; } }

// ---------------------------------------------------------------- 3D scene objects (built once)
const S3 = {};
function build() {
  if (E.built) return;
  E.built = true;
  const sc = R.scene;
  // the armor and its ground shadow
  S3.armor = armorRig(); S3.armor.root.scale.setScalar(0.95); S3.armor.root.visible = false; sc.add(S3.armor.root);
  S3.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.9, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
  S3.shadow.rotation.x = -Math.PI / 2; S3.shadow.layers.set(LAYERS.FX); S3.shadow.visible = false; sc.add(S3.shadow);
  // the beast, its arms (posed in world space) and hands
  S3.w = ashWyrm(); S3.w.root.scale.setScalar(MS); S3.w.root.visible = false; sc.add(S3.w.root);
  eventShading(S3.armor.root); eventShading(S3.w.root); applyWyrmSkin(S3.w); // D-69
  // D-65: event lights - a warm key from over the camera's shoulder, an orange fire rim from behind the subject, a dusk fill.
  // They follow the camera every frame (evLights) and are on only while the event scene is up.
  S3.key = new THREE.DirectionalLight(0xe0f0e0, 0); S3.rim = new THREE.DirectionalLight(0xff7a30, 0); S3.fill = new THREE.HemisphereLight(0x8a90c8, 0x7a3a1c, 0);
  sc.add(S3.key, S3.key.target, S3.rim, S3.rim.target, S3.fill);
  for (const a of S3.w.arms) { a.hand.g.scale.setScalar(HS); for (const m of [a.up, a.fore, a.elbow, a.hand.g]) { m.visible = false; sc.add(m); } }
  // two hwacha in front of the terrace steps, facing the gate
  S3.carts = [-9, 9].map((x) => { const c = hwacha(); L(x, 0, -8, c.root.position); sc.add(c.root); return c; });
  // the troupe in a half circle before the terrace steps, facing the avenue
  const SPOTS = [["kkwaenggwari", -3.6, -8.4], ["janggu", -1.3, -10.3], ["buk", 1.3, -10.3], ["jing", 3.6, -8.4]];
  S3.mus = SPOTS.map(([k, x, z], i) => { const m = musician(k); m.home = [x, z]; m.ph = i * 0.7; sc.add(m.h.root); return m; });
  S3.portal = portal(); S3.portal.g.visible = false; sc.add(S3.portal.g);
  // particle pools: glowing (embers, fire, sparks) and solid (smoke, dust, debris)
  S3.glow = new Parts(2400, true); S3.smoke = new Parts(1800, false);
  sc.add(S3.glow.pts, S3.smoke.pts);
  // beams, missiles, ash blobs, singijeon, flashes
  const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true); beamGeo.translate(0, 0.5, 0);
  S3.beams = Array.from({ length: 10 }, () => {
    const g = new THREE.Group();
    const o = new THREE.Mesh(beamGeo, glowMat(0xff8a2a, 0.55, true, THREE.DoubleSide)), c = new THREE.Mesh(beamGeo, glowMat(0xfff1c0, 1, true, THREE.DoubleSide));
    o.scale.set(0.2, 1, 0.2); c.scale.set(0.06, 1, 0.06); g.add(o, c); g.visible = false; g.traverse((k) => k.layers.set(LAYERS.FX)); sc.add(g);
    return { g, o, c, t: 0, life: 0, alive: false, w: 1, from: new V3(), to: new V3() };
  });
  S3.missiles = Array.from({ length: 8 }, () => {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.55, 6), new THREE.MeshToonMaterial({ color: 0x6a6a70 })); b.rotation.x = Math.PI / 2; g.add(b);
    const n = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.18, 6), new THREE.MeshToonMaterial({ color: 0x8a6a3a })); n.rotation.x = Math.PI / 2; n.position.z = 0.36; g.add(n);
    const f = flame(0.07); f.rotation.x = -Math.PI / 2; f.position.z = -0.28; f.scale.y = 0.8; g.add(f);
    g.visible = false; sc.add(g);
    return { g, alive: false, pos: new V3(), vel: new V3(), t: 0, head: null, delay: 0 };
  });
  // D-57: the beast's homing missiles (fired from the horn and spike heads) and the armor's automatic flares
  S3.mm = Array.from({ length: 8 }, () => {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.3, 6), new THREE.MeshToonMaterial({ color: 0x2a2624 })); b.rotation.x = Math.PI / 2; g.add(b);
    const n = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.45, 6), new THREE.MeshBasicMaterial({ color: 0xff6a20 })); n.rotation.x = Math.PI / 2; n.position.z = 0.85; g.add(n);
    const f = flame(0.16); f.rotation.x = -Math.PI / 2; f.position.z = -0.7; f.scale.y = 1.2; g.add(f);
    g.visible = false; sc.add(g);
    return { g, alive: false, pos: new V3(), vel: new V3(), t: 0, mode: "chase", spin: new V3(), flare: null, wob: Math.random() * 6 };
  });
  S3.shells = Array.from({ length: 4 }, () => {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.1, 8), new THREE.MeshBasicMaterial({ color: 0xffd080 })); b.rotation.x = Math.PI / 2; g.add(b);
    const n = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.5, 8), new THREE.MeshBasicMaterial({ color: 0xfff2d0 })); n.rotation.x = Math.PI / 2; n.position.z = 0.8; g.add(n);
    g.visible = false; sc.add(g);
    return { g, alive: false, pos: new V3(), vel: new V3(), t: 0, head: null };
  });
  S3.flares = Array.from({ length: 16 }, () => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 4), new THREE.MeshBasicMaterial({ color: 0xfff2c0 }));
    m.visible = false; m.layers.set(LAYERS.FX); sc.add(m);
    return { m, alive: false, pos: new V3(), vel: new V3(), t: 0 };
  });
  S3.blobs = Array.from({ length: 10 }, () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 1), new THREE.MeshToonMaterial({ color: 0x2a2624 })));
    const gl = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35, 1), glowMat(0xff6a1a, 0.35)); gl.layers.set(LAYERS.FX); g.add(gl);
    g.visible = false; sc.add(g);
    return { g, alive: false, pos: new V3(), vel: new V3(), t: 0 };
  });
  S3.arrows = Array.from({ length: 48 }, () => { const g = arrowMesh(); g.visible = false; sc.add(g); return { g, alive: false, p0: new V3(), v0: new V3(), t: 0, T: 1.5, cart: 0 }; });
  S3.flashes = Array.from({ length: 12 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), glowMat(0xffc070, 1)); m.layers.set(LAYERS.FX); m.visible = false; sc.add(m); return { m, t: 0, life: 0, size: 1 }; });
  // the fire breath: a cone from the mouth, and its warning fan
  const fg = new THREE.ConeGeometry(4.5, 80, 16, 1, true); fg.translate(0, -40, 0); fg.rotateX(-Math.PI / 2);
  S3.fire = new THREE.Mesh(fg, glowMat(0xff7a1a, 0.55, true, THREE.DoubleSide)); S3.fire.layers.set(LAYERS.FX); S3.fire.visible = false;
  const fg2 = new THREE.ConeGeometry(2.0, 78, 12, 1, true); fg2.translate(0, -39, 0); fg2.rotateX(-Math.PI / 2);
  const fcore = new THREE.Mesh(fg2, glowMat(0xffe0a0, 0.7, true, THREE.DoubleSide)); fcore.layers.set(LAYERS.FX); S3.fire.add(fcore);
  S3.fireG = new THREE.Group(); S3.fireG.add(S3.fire); sc.add(S3.fireG);
  const half = 0.36;
  const fan = new THREE.CircleGeometry(80, 20, -Math.PI / 2 - half, half * 2); fan.rotateX(-Math.PI / 2);
  S3.fan = new THREE.Mesh(fan, glowMat(0xff8a2a, 0.0, true, THREE.DoubleSide)); S3.fan.layers.set(LAYERS.FX); S3.fireG.add(S3.fan);
  // the wall swipe danger band, and the shockwave shell
  S3.band = new THREE.Mesh(new THREE.BoxGeometry(100, 20, 15), glowMat(0xff2a1a, 0.0, true, THREE.DoubleSide)); S3.band.layers.set(LAYERS.FX); L(0, 10, -30.5, S3.band.position); S3.band.visible = false; sc.add(S3.band);
  S3.shell = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), glowMat(0xd8d0c0, 0.0, true, THREE.DoubleSide)); S3.shell.layers.set(LAYERS.FX); S3.shell.visible = false; sc.add(S3.shell);
  S3.shellRing = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 6, 96), glowMat(0xffb070, 0.0)); S3.shellRing.rotation.x = Math.PI / 2; S3.shellRing.layers.set(LAYERS.FX); S3.shellRing.visible = false; sc.add(S3.shellRing);
}

// ---------------------------------------------------------------- scene reset (each visit starts at S0)
function resetScene() {
  clearMM();
  const w = S3.w;
  w.root.visible = false;
  for (const a of w.arms) { for (const m of [a.up, a.fore, a.elbow, a.hand.g]) m.visible = false; a.state = "hidden"; }
  for (const h of w.heads) { h.hp = HEAD_HP; h.stun = 0; h.stunImm = 0; h.down = false; h.lit = 0; h.raise = 0; h.flash = 0; h.droop = 0; h.eyeM.opacity = 0; h.mouth.scale.setScalar(0.001); h.jaw.rotation.x = 0.05; h.yaw = 0; h.pitch = 0.2; h.extraPitch = 0; h.lunge = 0; h.tilt = 0; }
  for (const m of S3.mus) {
    m.h.root.visible = true; m.state = "play"; m.v = 0;
    L(m.home[0], ground(O.x + m.home[0], O.z + m.home[1]), m.home[1], m.h.root.position);
    m.h.root.rotation.set(0, Math.atan2(-m.home[0] * 0.5, 12), 0);
    if (m.kind === "jing" && m.inst.parent !== m.h.armL.userData.hand) { m.inst.removeFromParent(); m.h.armL.userData.hand.add(m.inst); m.inst.position.set(0, -0.1, 0.32); m.inst.rotation.set(0, 0, 0); }
    m.drop = null;
  }
  for (const c of S3.carts) for (const k of c.loaded) k.count = 70;
  S3.armor.root.visible = false; S3.shadow.visible = false; S3.portal.g.visible = false;
  for (const k of [...S3.beams, ...S3.missiles, ...S3.blobs, ...S3.arrows]) { k.alive = false; k.g.visible = false; }
  for (const f of S3.flashes) { f.life = 0; f.m.visible = false; }
  S3.fire.visible = false; S3.fan.material.opacity = 0; S3.band.visible = false; S3.shell.visible = false; S3.shellRing.visible = false;
  S3.glow.clear(); S3.smoke.clear();
  // the gate guards back on the terrace, the ring of light back on
  if (plazaRefs.guards) plazaRefs.guards.forEach((g, i) => { if (g.userData.home) { g.position.copy(g.userData.home); g.rotation.y = 0; } else g.userData.home = g.position.clone(); void i; });
  if (plazaRefs.ring) plazaRefs.ring.visible = plazaRefs.col.visible = true;
}

// ---------------------------------------------------------------- effects helpers
const _a = new V3(), _b = new V3(), _c = new V3(), _d = new V3(), _bv = new V3(), UP = new V3(0, 1, 0);
const _s1 = new V3(), _s2 = new V3(), _s3 = new V3(), _s4 = new V3(), _s5 = new V3();
function burst(p, n, o = {}) {
  n = Math.round(n * fxK()); // D-63: effects build up through the fight
  const sp = o.speed ?? 8, col = o.col ?? [1, 0.6, 0.2];
  for (let i = 0; i < n; i++) {
    _bv.set(rnd(-1, 1), rnd(-0.4, 1), rnd(-1, 1)).normalize().multiplyScalar(sp * rnd(0.3, 1));
    (o.smoke ? S3.smoke : S3.glow).spawn(p.x + rnd(-1, 1) * (o.spread || 0), p.y + rnd(-1, 1) * (o.spread || 0), p.z + rnd(-1, 1) * (o.spread || 0), _bv.x, _bv.y + (o.up || 0), _bv.z,
      rnd(0.5, 1) * (o.life ?? 0.8), o.s0 ?? 0.5, o.s1 ?? 0.1, col[0], col[1], col[2], o.alpha ?? 1, o.grav ?? 6, o.drag ?? 1.5);
  }
}
function flashAt(p, size, life = 0.25) {
  const f = S3.flashes.find((k) => k.life <= 0) || S3.flashes[0];
  f.m.position.copy(p); f.size = size; f.t = 0; f.life = life; f.m.visible = true;
}
function explode(p, big = 1) {
  flashAt(p, 3 * big, 0.3);
  burst(p, 30 * big, { speed: 14 * big, life: 0.9, s0: 1.4 * big, s1: 0.2, col: [1, 0.55, 0.15], grav: 4 });
  burst(p, 14 * big, { smoke: true, speed: 5 * big, life: 2.2, s0: 2 * big, s1: 5 * big, col: [0.32, 0.3, 0.3], alpha: 0.7, grav: -1.5, drag: 1.2 });
}
function beamFx(from, to, w = 1, life = 0.18) {
  const b = S3.beams.find((k) => !k.alive) || S3.beams[0];
  b.alive = true; b.t = 0; b.life = life; b.w = w; b.from.copy(from); b.to.copy(to); b.g.visible = true;
}
function updateFx(dt) {
  for (const b of S3.beams) {
    if (!b.alive) continue;
    b.t += dt;
    if (b.t >= b.life) { b.alive = false; b.g.visible = false; continue; }
    const grow = Math.min(1, b.t / 0.08), fade = b.t > b.life - 0.1 ? (b.life - b.t) / 0.1 : 1;
    _a.subVectors(b.to, b.from); const len = _a.length() * grow;
    b.g.position.copy(b.from); b.g.quaternion.setFromUnitVectors(UP, _a.normalize());
    b.o.scale.set(0.22 * b.w * fade, len, 0.22 * b.w * fade); b.c.scale.set(0.07 * b.w, len, 0.07 * b.w);
  }
  for (const f of S3.flashes) {
    if (f.life <= 0) continue;
    f.t += dt;
    const k = f.t / f.life;
    if (k >= 1) { f.life = 0; f.m.visible = false; continue; }
    f.m.scale.setScalar(f.size * (0.4 + 0.8 * k)); f.m.material.opacity = 1 - k;
  }
  const u = R.renderer.getPixelRatio() * innerHeight / (2 * Math.tan((R.camera.fov * Math.PI) / 360));
  S3.glow.u.uScale.value = S3.smoke.u.uScale.value = u;
  S3.glow.update(dt); S3.smoke.update(dt);
}

// ---------------------------------------------------------------- the beast: pose, heads, arms, hands
const _hp = new V3(), _tl = new V3();
function headWorld(h, v = new V3()) { return h.g.getWorldPosition(v); }
function mouthWorld(h, v = new V3()) { return h.mouth.getWorldPosition(v); }
function setRise(k) { S3.w.root.position.set(O.x, lerp(-46, 0, easeOut(k)), O.z + MZ); }
// heads look at a world point; raise 0..1 brings each neck up from the shoulders
function poseWyrm(dt, look) {
  const w = S3.w, t = E.clock;
  w.root.visible = true;
  const br = 1 + Math.sin(t * Math.PI * 2 / 3) * 0.02;
  w.body.scale.set(br, 1, br);
  w.crackM.opacity = (0.65 + 0.35 * (0.5 + 0.5 * Math.sin(t * Math.PI * 2 / 1.2))) * (E.chestGlow || 1);
  if (look) _tl.copy(look); else L(0, 6, 30, _tl);
  w.root.worldToLocal(_tl);
  w.heads.forEach((h, i) => {
    const k = ease(h.raise);
    _hp.copy(h.base).add(_a.set(0, 1.5, 2.5)).lerp(h.rest, k);
    _hp.x += Math.sin(t * 0.9 + i * 2.1) * 0.8 * k; _hp.y += Math.sin(t * 0.7 + i * 1.3) * 0.5 * k + (h.lift || 0) - h.droop * 4 + Math.sin(t * 30) * (E.stunT > 0 ? 0.25 : 0);
    _hp.z += h.lunge * 4;
    h.g.position.copy(_hp);
    const dx = _tl.x - _hp.x, dy = _tl.y - _hp.y, dz = _tl.z - _hp.z;
    const wantYaw = clamp(Math.atan2(dx, dz), -0.9, 0.9), wantPitch = clamp(Math.atan2(-dy, Math.hypot(dx, dz)), -0.5, 0.9);
    const kk = 1 - Math.exp(-dt * 3);
    h.yaw += (wantYaw - h.yaw) * kk; h.pitch += (wantPitch - h.pitch) * kk;
    h.g.rotation.set(h.pitch * k + 0.35 * (1 - k) + h.extraPitch + h.droop * 0.9, h.yaw * k, h.tilt + Math.sin(t * 0.8 + i) * 0.05);
    h.g.scale.setScalar(1 + h.flash * 0.6); // a hit makes the head flinch
    // the neck: spheres along a curve from the shoulders to the back of the skull
    _a.copy(h.base); _b.set(0, 0, -2.6 * h.k).applyEuler(h.g.rotation).add(_hp);
    _c.copy(_a).lerp(_b, 0.5); _c.y += 3 * k; _c.z -= 2;
    h.neck.forEach((n, j) => {
      const u = j / (h.neck.length - 1), iu = 1 - u;
      n.position.set(iu * iu * _a.x + 2 * iu * u * _c.x + u * u * _b.x, iu * iu * _a.y + 2 * iu * u * _c.y + u * u * _b.y, iu * iu * _a.z + 2 * iu * u * _c.z + u * u * _b.z);
      n.rotation.set(-0.5 * k, h.yaw * u, 0);
    });
    const lit = h.down ? 0 : h.stun > 0 && Math.floor(E.clock * 7) % 3 === 0 ? h.lit * 0.15 : h.lit; // stunned: the eyes gutter
    h.eyeM.opacity = lit;
    h.flash = Math.max(0, h.flash - dt);
  });
  // smoke and ash drifting up off the shoulders and heads
  if (Math.random() < dt * 14) {
    const h = w.heads[Math.floor(Math.random() * 3)];
    headWorld(h, _a);
    S3.smoke.spawn(_a.x + rnd(-3, 3), _a.y - 2, _a.z + rnd(-2, 2), rnd(-0.5, 0.5), rnd(1, 2.5), rnd(-0.5, 0.5), 4, 3, 8, 0.3, 0.29, 0.29, h.down ? 0.8 : 0.4, -0.2, 0.3);
    if (h.down) S3.smoke.spawn(_a.x, _a.y, _a.z, rnd(-0.5, 0.5), rnd(2, 4), 0, 4, 2, 7, 0.18, 0.17, 0.17, 0.8, -0.2, 0.3);
  }
}
// hand grip spots: on top of the palace wall either side of the gate, fingers hooked over the front
const GRIP = [[-23, -38], [23, -38]];
function gripPos(i, v = new V3()) { return L(GRIP[i][0], 7.7, GRIP[i][1] - 1.7, v); }
function setFingers(hand, curl) {
  hand.fingers.forEach((f, fi) => f.forEach((j, ji) => { j.rotation.x = curl[ji] + (fi === 0 || fi === 3 ? 0.05 : 0); }));
  hand.thumb[0].rotation.x = curl[0] * 0.6; hand.thumb[1].rotation.x = curl[1] * 0.8;
}
const GRIP_CURL = [0.8, 0.95, 0.45], OPEN_CURL = [0.25, 0.35, 0.3];
function poseArms(dt) {
  const w = S3.w;
  w.arms.forEach((a, i) => {
    if (a.state === "hidden") return;
    for (const m of [a.up, a.fore, a.elbow, a.hand.g]) m.visible = true;
    a.t = (a.t || 0) + dt;
    const hg = a.hand.g;
    if (a.state === "drop") {
      const k = Math.min(1, a.t / 0.12);
      gripPos(i, hg.position); hg.position.y += (1 - k * k) * 14; hg.rotation.set(0.15 * (1 - k), 0, 0);
      setFingers(a.hand, OPEN_CURL.map((c, j) => lerp(c, GRIP_CURL[j], k)));
      if (k >= 1) { a.state = "grip"; a.t = 0; }
    } else if (a.state === "grip") {
      gripPos(i, hg.position); hg.rotation.set(0, 0, 0);
      const sq = a.squeeze > 0 ? Math.sin(Math.min(1, a.squeeze) * Math.PI) : 0;
      a.squeeze = Math.max(0, (a.squeeze || 0) - dt * 2.5);
      hg.position.y -= sq * 0.25;
      setFingers(a.hand, GRIP_CURL.map((c) => c + sq * 0.12));
    } else if (a.state === "raise") { // tell: lifted over the wall, fingers spread
      const k = ease(a.t / 0.5);
      gripPos(i, _a); _b.set(_a.x - a.dir * 6, (a.sy || 9) + 7, a.sz ?? O.z - 32); // D-66: lifted to the hero's height
      hg.position.lerpVectors(_a, _b, k); hg.rotation.set(-0.25 * k, 0, a.dir * 0.3 * k);
      setFingers(a.hand, GRIP_CURL.map((c, j) => lerp(c, OPEN_CURL[j], k)));
    } else if (a.state === "sweep") {
      const k = easeOut(a.t / 0.4);
      hg.position.set(O.x + lerp(-a.dir * 52, a.dir * 52, k), (a.sy || 9) - Math.sin(k * Math.PI) * 2, a.sz ?? O.z - 31); // D-66: swats through the air at the hero's height
      hg.rotation.set(0.1, 0, a.dir * 0.35);
      if ((a.sy || 9) < 14 && Math.random() < 0.8) S3.smoke.spawn(hg.position.x, 2, hg.position.z, rnd(-2, 2), rnd(1, 3), rnd(-1, 1), 1.6, 2, 6, 0.55, 0.5, 0.45, 0.6, -0.5, 1);
    } else if (a.state === "let") { // EV-P2 3A.2 D3: the hands let go of the wall, fingers from the little one, then slide down with the body
      const k = clamp(a.t / 1.4, 0, 1);
      gripPos(i, hg.position); hg.position.y += -k * k * 8 + w.root.position.y * 0.9; hg.position.z -= k * 5; hg.rotation.set(-0.6 * k, 0, 0);
      setFingers(a.hand, GRIP_CURL.map((c, j) => lerp(c, 0.05, clamp((a.t - (2 - j) * 0.12) / 0.2, 0, 1))));
    } else if (a.state === "back") {
      const k = ease(a.t / 0.7);
      gripPos(i, _a); _b.set(O.x + a.dir * 52, 12, O.z - 31);
      hg.position.lerpVectors(_b, _a, k); hg.rotation.set(0, 0, 0);
      setFingers(a.hand, OPEN_CURL.map((c, j) => lerp(c, GRIP_CURL[j], k)));
      if (k >= 1) { a.state = "grip"; a.t = 0; }
    }
    // two-bone arm from the shoulder to the wrist, the elbow bent out and down
    w.root.updateMatrixWorld(); hg.updateMatrixWorld();
    const sh = w.root.localToWorld(_s1.copy(WYRM.shoulders[i]));
    const wr = hg.localToWorld(_s2.set(0, 0, -4.8));
    _s3.subVectors(wr, sh); const d = _s3.length(); _s3.normalize();
    const seg = Math.max(d / 2 + 0.5, 29);
    const hgt = Math.sqrt(Math.max(0, seg * seg - (d / 2) * (d / 2)));
    _s4.set(i ? 1 : -1, -0.7, -0.4); _s4.addScaledVector(_s3, -_s4.dot(_s3)).normalize();
    const el = _s4.multiplyScalar(hgt).addScaledVector(_s3, d / 2).add(sh);
    a.elbow.position.copy(el); a.elbow.scale.setScalar(MS);
    for (const [m, p, q] of [[a.up, sh, el], [a.fore, el, wr]]) {
      _s5.subVectors(q, p); const len = _s5.length();
      m.position.copy(p).addScaledVector(_s5, 0.5);
      m.quaternion.setFromUnitVectors(UP, _s5.normalize());
      m.scale.set(MS, len, MS);
    }
  });
}

// ---------------------------------------------------------------- the troupe
function animTroupe(dt) {
  const t = E.clock;
  for (const m of S3.mus) {
    const h = m.h;
    if (m.state === "gone") { h.root.visible = false; continue; }
    if (m.state === "freeze") continue;
    if (m.state === "flee") {
      m.v = Math.min(6.5, m.v + dt * 14);
      h.root.position.x += m.fx * m.v * dt; h.root.position.z += m.fz * m.v * dt;
      h.root.rotation.y = Math.atan2(m.fx, m.fz);
      h.phase += dt * 11;
      const sw = Math.sin(h.phase);
      h.legL.rotation.set(-sw * 0.9, 0, 0); h.legR.rotation.set(sw * 0.9, 0, 0);
      h.legL.userData.knee.rotation.x = Math.max(0, Math.sin(h.phase + 1.4)) * 1.1; h.legR.userData.knee.rotation.x = Math.max(0, -Math.sin(h.phase + 1.4)) * 1.1;
      h.armL.rotation.set(-2.7 + sw * 0.3, 0, 0.5); h.armR.rotation.set(-2.7 - sw * 0.3, 0, -0.5);
      h.torso.rotation.x = 0.25; h.bodyG.position.y = Math.abs(Math.sin(h.phase)) * 0.06;
      if (m.ribbon) m.ribbon.rotation.y += dt * 4;
      continue;
    }
    // playing: two-frame bounce on the beat (0.25 s), each instrument its own strike
    const beat = t * Math.PI / 0.25 + m.ph;
    h.bodyG.position.y = Math.abs(Math.sin(beat)) * 0.035;
    h.head.rotation.set(Math.sin(beat) * 0.08, Math.sin(t * 1.3 + m.ph) * 0.15, 0);
    h.torso.rotation.set(0.05, Math.sin(t * 2 + m.ph) * 0.08, Math.sin(t * 1.7 + m.ph) * 0.03);
    h.legL.rotation.set(0, 0, 0); h.legR.rotation.set(0, 0, 0);
    h.legL.userData.knee.rotation.x = Math.abs(Math.sin(beat)) * 0.12; h.legR.userData.knee.rotation.x = Math.abs(Math.sin(beat)) * 0.12;
    const s = Math.max(0, Math.sin(t * Math.PI * 2 / 0.25 + m.ph));
    if (m.kind === "kkwaenggwari") {
      h.armL.rotation.set(-1.25, 0, 0.35); h.armL.userData.elbow.rotation.x = -1.3;
      h.armR.rotation.set(-0.9 - s * 0.5, 0, -0.25); h.armR.userData.elbow.rotation.x = -1.2 + s * 0.4;
      m.inst.rotation.y = Math.floor(t / 0.5) % 2 ? 0.4 : -0.4; // the gong flips every half second
      m.ribbon.rotation.y += dt * 9; m.ribbon.rotation.z = 0.2 + Math.sin(t * 3) * 0.1;
    } else if (m.kind === "janggu") {
      const s2 = Math.max(0, Math.sin(t * Math.PI * 2 / 0.25 + Math.PI + m.ph));
      h.armR.rotation.set(-0.7 - s * 0.6, 0, -0.5); h.armR.userData.elbow.rotation.x = -1.0;
      h.armL.rotation.set(-0.7 - s2 * 0.4, 0, 0.5); h.armL.userData.elbow.rotation.x = -0.9;
    } else if (m.kind === "buk") {
      h.armL.rotation.set(-0.9, 0, 0.45); h.armL.userData.elbow.rotation.x = -1.4;
      const s4 = Math.max(0, Math.sin(t * Math.PI * 2 / 0.5 + m.ph));
      h.armR.rotation.set(-0.6 - s4 * 1.4, 0, -0.35); h.armR.userData.elbow.rotation.x = -0.8;
    } else {
      // the jing: struck once every four beats, and it swells a little each time
      const ph = (t + 0.2) % 1.0, hit = ph < 0.18 ? Math.sin(ph / 0.18 * Math.PI) : 0;
      h.armL.rotation.set(-1.35, 0, 0.25); h.armL.userData.elbow.rotation.x = -1.0;
      h.armR.rotation.set(-0.8 - hit * 0.9, 0, -0.3); h.armR.userData.elbow.rotation.x = -1.1;
      m.inst.scale.setScalar(1 + (ph < 0.3 ? (0.3 - ph) * 0.15 : 0));
    }
  }
  // the dropped jing falls and wobbles on the ground
  for (const m of S3.mus) if (m.drop) {
    const d = m.drop, o = m.inst;
    d.vy -= 20 * dt; o.position.y += d.vy * dt;
    if (o.position.y < d.gy + 0.04) { o.position.y = d.gy + 0.04; d.vy = Math.abs(d.vy) > 1.5 ? -d.vy * 0.3 : 0; d.lie = Math.min(1, d.lie + dt * 3); }
    d.wob += dt;
    o.rotation.set(-Math.PI / 2 * d.lie + Math.sin(d.wob * 18) * 0.15 * Math.max(0, 1 - d.wob / 2.5), 0, 0);
  }
}

// ---------------------------------------------------------------- camera
const CAM = { pos: new V3(), look: new V3(), from: null, fromLook: null, to: null, t: 0, dur: 1 };
function shot(pos, look, dur) {
  CAM.from = CAM.pos.clone(); CAM.fromLook = CAM.look.clone();
  CAM.to = typeof pos === "function" ? pos : () => [pos, look];
  CAM.t = 0; CAM.dur = dur; E.camMode = "shot";
}
function updateShot(dt) {
  CAM.t += dt;
  const [p, l] = CAM.to();
  const k = CAM.dur > 0 ? ease(CAM.t / CAM.dur) : 1;
  CAM.pos.lerpVectors(CAM.from, p, k); CAM.look.lerpVectors(CAM.fromLook, l, k);
}
function flyCam(dt, free) {
  const f = E.fly;
  if (free) {
    f.yaw -= input.look.x * 0.0026; f.pitch = clamp(f.pitch + input.look.y * 0.002, -0.75, 1.0);
    if (Math.abs(input.look.x) + Math.abs(input.look.y) > 0.5) E.lookIdle = 0; else E.lookIdle = (E.lookIdle || 0) + dt;
  }
  // tilt toward the locked head when the player is not steering the view
  const hd = lockHead();
  if (hd && (E.lookIdle || 0) > 0.6 && !E.portalMode) {
    headWorld(hd, _a);
    const want = Math.atan2(-(_a.x - H.pos.x), -(_a.z - H.pos.z));
    let dyaw = want - f.yaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
    f.yaw += dyaw * (1 - Math.exp(-dt * 2.2));
    const wantP = clamp(-Math.atan2(_a.y - H.pos.y, Math.hypot(_a.x - H.pos.x, _a.z - H.pos.z)) * 0.55 + 0.12, -0.6, 0.6);
    f.pitch += (wantP - f.pitch) * (1 - Math.exp(-dt * 1.5));
  }
  const dist = f.dist + (E.portalMode ? 5 : 0);
  _a.set(Math.sin(f.yaw) * Math.cos(f.pitch), Math.sin(f.pitch), Math.cos(f.yaw) * Math.cos(f.pitch));
  const want = _b.copy(H.pos).add(_c.set(0, 1.6, 0)).addScaledVector(_a, dist);
  const gy = ground(want.x, want.z) + 0.8; if (want.y < gy) want.y = gy;
  CAM.pos.lerp(want, E.camSnap ? 1 : 1 - Math.exp(-dt * 10));
  _d.copy(H.pos).add(_c.set(0, 1.3, 0));
  if (hd) { headWorld(hd, _a); _d.lerp(_a, 0.06); }
  CAM.look.lerp(_d, E.camSnap ? 1 : 1 - Math.exp(-dt * 12));
  E.camSnap = false;
}
export function camera(game, dt) {
  if (!E.st.startsWith("s") || E.st === "s0") { for (const b of E.bubbles) placeBubble(b); return; }
  if (E.camMode === "fly") flyCam(dt, E.st === "s4" || E.st === "s5");
  else updateShot(dt);
  const c = R.camera;
  c.position.copy(CAM.pos);
  if (game.shakeT > 0) { const a = game.shakeA; c.position.x += rnd(-a, a); c.position.y += rnd(-a, a); c.position.z += rnd(-a, a); }
  c.lookAt(CAM.look);
  povCamera(game, dt); // EV-P2
  // HUD pieces that follow the 3D world
  for (const b of E.bubbles) placeBubble(b);
  const hd = E.st === "s5" ? lockHead() : null;
  const s = hd ? proj(headWorld(hd, _a)) : null;
  D.ret.classList.toggle("off", !s);
  if (s) D.ret.style.transform = `translate(${s.x}px, ${s.y}px)`;
}
function placeBubble(b) {
  const s = proj(b.getPos());
  b.el.style.display = s ? "" : "none";
  if (s) b.el.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -100%)`;
}

// ---------------------------------------------------------------- the event: start, timeline
function startEvent(game) {
  if (E.st !== "s0") return;
  E.st = "s1"; E.T = 0; E.ci = 0;
  E.hold = true; game.scripting++;
  E.seen = !!game.state.flags.gwEventSeen;
  $("wrap").classList.add("gw-on");
  game.letterbox(true);
  game.lock = null;
  if (plazaRefs.ring) plazaRefs.ring.visible = plazaRefs.col.visible = false;
  const i = game.objs.indexOf(E.obj); if (i >= 0) game.objs.splice(i, 1);
  CAM.pos.copy(R.camera.position); CAM.look.copy(R.camera.position).add(R.camera.getWorldDirection(_a).multiplyScalar(10));
  setRise(0); // the beast waits below, out of sight, so its first hand reaches from behind the wall
  // S1: the camera drifts up toward the palace wall left of the gate tower
  shot(() => [L(-7.5, 5.0 + Math.min(E.T, 3) * 0.6, -12.5), L(-21, 6.8 + Math.min(E.T, 3) * 0.3, -38)], 1.6);
  E.chestGlow = 1; E.stunT = 0;
}
const CUE_T = [
  [0.8, (g) => { // the hand strikes; the music dies at once
    const a = S3.w.arms[0]; a.state = "drop"; a.t = 0;
    stopAreaMusic();
    sfx("handgrab", 1.0);
    g.shake(0.1, 0.6); g.flashWhite(0.5, 0.08);
    setTimeout(() => { gripPos(0, _a); _a.y -= 1; _a.z += 3;
      burst(_a, 12, { smoke: true, speed: 9, life: 1.6, s0: 0.45, s1: 0.35, col: [0.2, 0.21, 0.23], alpha: 1, grav: 14, drag: 0.4, spread: 3 });
      burst(_a, 30, { smoke: true, speed: 4, life: 2.6, s0: 2, s1: 6, col: [0.62, 0.55, 0.46], alpha: 0.6, grav: -0.3, drag: 1, spread: 4 }); }, 130);
  }],
  [0.9, () => { // the troupe freezes; the jing player drops the gong
    for (const m of S3.mus) m.state = "freeze";
    const j = S3.mus.find((m) => m.kind === "jing");
    j.inst.getWorldPosition(_a); j.inst.removeFromParent(); R.scene.add(j.inst); j.inst.position.copy(_a); j.inst.rotation.set(0, j.h.root.rotation.y, 0);
    j.drop = { vy: 0, gy: ground(_a.x, _a.z), lie: 0, wob: 0 };
    sfx("jing", 0.5);
  }],
  [1.6, (g) => { S3.w.arms[0].squeeze = 1; A.rumble = play("rumble", 1.0, 1, { loop: true }); if (A.rumble) A.rumble.ramp(2.5, 4); /* AU-4b: file 15.6 dB lower (AU-4a), 0.4 -> 1.0 */ g.shake(0.03, 13.5); }],
  [2.2, () => caption("…!", 1.3)],
  [3.0, (g) => { // here comes the beast, to a lone distorted riff
    A.metal = play("bgm_metal", 1.0, 1, { music: true });
    setRise(0); S3.w.root.visible = true;
    shot(() => [L(0, 5.2, 26 + Math.min(11, E.T - 3) * 0.7), L(0, lerp(18, 40, ease((E.T - 3) / 10.5)), MZ + 12)], 1.4);
    g.shake(0.05, 12);
  }],
  [5.0, () => { S3.w.heads[1].lit = 1; sfx("roar_a", 0.7); }],
  [6.0, () => { // the troupe runs for the government compounds; the guards stay with their spears
    for (const m of S3.mus) { m.state = "flee"; m.v = 0; const sx = m.home[0] < 0 ? -1 : 1; m.fx = sx * 0.94; m.fz = 0.34; m.h.root.visible = true; }
    S3.mus.forEach((m, i) => setTimeout(() => bubble(i % 2 ? "으아아!" : "으아아아!", () => m.h.root.getWorldPosition(_hp).add(_c.set(0, 2.3, 0)), 1.8), i * 120));
  }],
  [7.5, () => { S3.w.heads[0].lit = 1; sfx("roar_b", 0.6); }],
  [8.4, () => { for (const m of S3.mus) m.state = "gone"; }],
  [9.0, (g) => {
    S3.w.heads[2].lit = 1; sfx("roar_c", 0.6);
    const a = S3.w.arms[1]; a.state = "drop"; a.t = 0; sfx("handgrab", 0.6); g.shake(0.12, 0.5);
    setTimeout(() => { gripPos(1, _a); _a.y -= 1; _a.z += 3; burst(_a, 24, { smoke: true, speed: 4, life: 2.4, s0: 2, s1: 6, col: [0.62, 0.55, 0.46], alpha: 0.6, grav: -0.3, drag: 1, spread: 4 }); }, 130);
  }],
  [13.5, () => { for (const h of S3.w.heads) h.lift = 0.8; }],
  [14.0, (g) => { // all three roar at once, the band comes in
    sfx("roar_a", 0.8); sfx("roar_b", 0.7); sfx("roar_c", 0.7);
    g.flashWhite(0.55, 0.15); g.shake(0.35, 0.8);
    if (A.rumble) { A.rumble.stop(1.0); A.rumble = null; }
    if (A.metal) A.metal.ramp(0.75, 0.6);
    E.roarT = 1.6;
  }],
  [15.0, (g) => { // back to the hero: a fist to the sky, ash and embers rising
    E.raise = true;
    const p = g.player;
    shot(() => { const hy = ground(p.x, p.z); return [_hp.set(p.x + 1.3, hy + 0.7, p.z + 3.4), _tl.set(p.x - 0.2, hy + 2.9, p.z - 6)]; }, 0.35);
  }],
  [16.0, () => { if (A.metal) { A.metal.stop(0.5); A.metal = null; } }],
  [16.5, (g) => startTransform(g)],
];
function stepIntro(game, dt) {
  E.T += dt;
  // stop as soon as a cue moves the event on (startTransform resets E.ci: without this check the intro cues loop forever)
  while (E.st === "s1" && E.ci < CUE_T.length && CUE_T[E.ci][0] <= E.T) CUE_T[E.ci++][1](game);
  if (E.T >= 3) setRise(Math.min(1, (E.T - 3) / 10.5));
  const w = S3.w;
  if (E.T >= 3) {
    const r = (a, b) => clamp((E.T - a) / (b - a), 0, 1);
    w.heads[1].raise = r(3.4, 5.2); w.heads[0].raise = r(5.8, 7.6); w.heads[2].raise = r(7.3, 9.1);
    if (E.roarT > 0) { E.roarT -= dt; const k = Math.sin(clamp(1 - E.roarT / 1.6, 0, 1) * Math.PI); for (const h of w.heads) { h.jaw.rotation.x = 0.05 + 0.6 * k; h.extraPitch = -0.45 * k; } }
    else for (const h of w.heads) h.jaw.rotation.x = 0.05 + 0.08 * Math.max(0, Math.sin(E.clock * 2 + h.k));
    poseWyrm(dt, CAM.pos);
  }
  poseArms(dt);
  animTroupe(dt);
  // the hero raises a fist and looks up
  if (E.raise) {
    const rig = game.player.rig;
    rig.armR.rotation.set(-2.95, 0, -0.15); rig.armR.userData.elbow.rotation.x = -0.15;
    rig.head.rotation.x = -0.35;
    if (Math.random() < dt * 40) { const p = game.player; S3.glow.spawn(p.x + rnd(-1.5, 1.5), ground(p.x, p.z) + 0.1, p.z + rnd(-1.5, 1.5), rnd(-0.3, 0.3), rnd(1.5, 3.5), rnd(-0.3, 0.3), 1.6, 0.25, 0.05, 1, 0.55, 0.2, 1, -0.5, 0.5);
      S3.smoke.spawn(p.x + rnd(-2, 2), ground(p.x, p.z) + 0.2, p.z + rnd(-2, 2), 0, rnd(0.8, 1.6), 0, 2.2, 0.6, 1.6, 0.4, 0.38, 0.36, 0.5, -0.2, 0.5); }
  }
}

// ---------------------------------------------------------------- S3: the full-screen transformation
const TF_CUTS = [
  { a: 0.0, b: 0.3, white: true },
  { a: 0.3, b: 4.5, img: "tf1_call" },
  { a: 4.5, b: 6.3, img: "tf2_parts" },
  { a: 6.3, b: 8.1, img: "tf2b_parts" },
  { a: 8.1, b: 10.1, img: "tf3_gauntlet" },
  { a: 10.1, b: 13.1, img: "tf4_eyes" },
  { a: 13.1, b: 19.6, img: "tf5_pose" },
];
function startTransform(game) {
  E.st = "s3"; E.C = 0; E.ci = 0; E.tf = { white: 1, shake: 0, sparks: [], embers: [], sub: null, cut: -1, holdSkip: 0 };
  game.letterbox(false);
  D.tf.classList.remove("off");
  A.tf = play("bgm_transform", 1.0, 1, { music: true }); // AU-4b 0.85 -> 1.0
  sfx("flash", 0.8);
  E.alt = E.seen && Math.random() < 0.5;
  // behind the overlay: the hero to the take-off spot, the guards to the hwacha
  game.teleport(O.x, O.z + 22, Math.PI);
  game.player.rig.root.visible = false;
  if (plazaRefs.guards) plazaRefs.guards.forEach((g, i) => { if (!g.userData.home) g.userData.home = g.position.clone(); const c = S3.carts[i]; g.position.set(c.root.position.x + (i ? 1.4 : -1.4), 0, c.root.position.z + 1.2); g.rotation.y = Math.PI; });
  for (const m of S3.mus) m.state = "gone";
  E.raise = false;
}
const CUE_C = [
  [0.6, () => { const h = play(E.alt ? "hero_shout_alt" : "hero_shout", 1.0 * VOICE_GAIN, 1, { voice: true }); duck(h ? h.dur : 4); /* AU-4b: on the voice bus at 1.0 (V3 voice(..., 1.0)) */ E.tf.sub = E.alt ? [[0.6, 2.7, "재여, 나의 강철이 되어라!"], [2.9, 4.5, "갑주—점화(點火)!"]] : [[0.6, 2.6, "재가 되어 타올라라! 강철로 일어서라!"], [2.9, 4.4, "갑주—점화(點火)!"]]; }],
  [4.6, () => sfx("partfly", 0.7, 1.0)], [5.0, () => sfx("gw_partfly_2", 0.7, 1.0)], [5.4, () => sfx("gw_partfly_3", 0.7, 1.0)], // AU-4b rotation
  [6.5, () => sfx("gw_partfly_2", 0.7, rnd(0.97, 1.03))],
  [7.6, () => { sfx("armor_lock", 0.9); E.tf.white = 0.9; }],
  [8.4, () => { sfx("armor_lock", 0.9); tfSparks(0.56, 0.52); E.tf.shake = 3; }],
  [9.0, () => { sfx("armor_lock2", 0.9); tfSparks(0.46, 0.6); E.tf.shake = 3; }],
  [11.2, () => sfx("flash", 0.8)],
  [11.6, () => { ai(!E.seen ? 2 : (E.game.state.flags.gwRuns || 0) >= 2 && Math.random() < 0.5 ? 74 : 14); }], // 6.7: 74 from the third run, half the time
  [13.1, () => { E.tf.white = 1; sfx("explosion", 0.5); }],
  [13.3, () => { E.tf.shake = 4; }],
  [13.6, () => { if (E.tf.skipped && !vo.said[14]) ai(14); }], // a skipped replay still gets Soot's greeting
  [15.0, () => sfx("flash", 0.8)],
  [19.6, (g) => endTransform(g)],
];
function tfSparks(x, y) { for (let i = 0; i < 46; i++) { const a = Math.random() * Math.PI * 2, s = rnd(0.2, 1.1); E.tf.sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 0.3, t: 0, life: rnd(0.3, 0.7) }); } }
function skipTo(game, c) {
  E.C = c;
  while (E.ci < CUE_C.length && CUE_C[E.ci][0] < c) E.ci++;
  if (A.tf) A.tf.stop(0); A.tf = play("bgm_transform", 1.0, 1, { music: true, offset: c }); // AU-4b
  sootStop(0);
  E.tf.sub = null; E.tf.white = 1;
  E.tf.skipped = true;
}
function stepTransform(game, dt) {
  E.C += dt;
  // from the second viewing a held attack / confirm (0.6 s) skips to the final pose
  const pad = padState();
  if (E.seen && E.C < 13.1 && (input.keys.has("attack") || input.keys.has("confirm") || pad.b[0] || E.mouseHeld)) { E.tf.holdSkip += dt; if (E.tf.holdSkip >= 0.6) skipTo(game, 13.1); } else E.tf.holdSkip = 0;
  while (E.st === "s3" && E.ci < CUE_C.length && CUE_C[E.ci][0] <= E.C) CUE_C[E.ci++][1](game);
  if (E.st === "s3") drawTransform(dt);
}
function drawTransform(dt) {
  const C = E.C, tf = E.tf, cv = D.cv, ctx = D.ctx;
  const pr = Math.min(devicePixelRatio || 1, 1.5), W = Math.floor(innerWidth * pr), Hh = Math.floor(innerHeight * pr);
  if (cv.width !== W || cv.height !== Hh) { cv.width = W; cv.height = Hh; }
  const iw = Math.min(W, Hh * 16 / 9), ih = iw * 9 / 16, ix = (W - iw) / 2, iy = (Hh - ih) / 2, u = iw / 340;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, Hh);
  const ci = TF_CUTS.findIndex((c) => C >= c.a && C < c.b);
  const cut = TF_CUTS[ci < 0 ? TF_CUTS.length - 1 : ci];
  if (ci !== tf.cut) { if (tf.cut >= 1 && ci > tf.cut) tf.white = Math.max(tf.white, 0.85); tf.cut = ci; } // a two-frame white flash at each cut
  tf.shake = Math.max(0, tf.shake - dt * 10);
  let sx = tf.shake ? rnd(-tf.shake, tf.shake) * u : 0, sy = tf.shake ? rnd(-tf.shake, tf.shake) * u : 0;
  if (C >= 0.6 && C < 4.5) { sx += rnd(-1, 1) * u * 0.5; sy += rnd(-1, 1) * u * 0.5; }
  if (cut.img === "tf2b_parts") sx += (Math.floor(C * 30) % 2 ? 2 : -2) * u;
  ctx.save();
  ctx.beginPath(); ctx.rect(ix, iy, iw, ih); ctx.clip();
  if (cut.white) { ctx.fillStyle = "#fff"; ctx.fillRect(ix, iy, iw, ih); }
  else {
    const k = (C - cut.a);
    let z = 1, ox = 0;
    if (cut.img === "tf1_call") z = lerp(1.0, 1.08, ease(k / (cut.b - cut.a)));
    if (cut.img === "tf2_parts") z = k < 0.3 ? lerp(1.15, 1.0, easeOut(k / 0.3)) : 1;
    if (cut.img === "tf3_gauntlet") ox = (1 - easeOut(k / 0.15)) * iw;
    if (cut.img === "tf5_pose") z = lerp(1.1, 1.0, easeOut(k / 1.5));
    const im = IMG[cut.img];
    const dw = iw * z, dh = ih * z, dx = ix + (iw - dw) / 2 + ox + sx, dy = iy + (ih - dh) / 2 + sy;
    if (im && im.complete && im.naturalWidth) ctx.drawImage(im, dx, dy, dw, dh);
    if (cut.img === "tf1_call") { ctx.globalCompositeOperation = Math.floor(C * 10) % 2 ? "lighter" : "source-over"; ctx.fillStyle = Math.floor(C * 10) % 2 ? "rgba(255,170,80,0.08)" : "rgba(0,0,0,0.08)"; ctx.fillRect(ix, iy, iw, ih); ctx.globalCompositeOperation = "source-over"; }
    if (cut.img === "tf4_eyes") {
      const on = C >= 11.2, dim = on ? Math.max(0, 0.75 * (1 - (C - 11.2) / 0.1)) : 0.75;
      if (dim > 0) { ctx.fillStyle = `rgba(0,0,0,${dim})`; ctx.fillRect(ix, iy, iw, ih); }
      if (on) {
        const fk = Math.max(0, 1 - (C - 11.2) / 0.6);
        ctx.globalCompositeOperation = "lighter";
        for (const [ex, ey] of [[0.40, 0.43], [0.61, 0.43]]) {
          const px = dx + ex * dw, py = dy + ey * dh, r = iw * (0.05 + 0.09 * fk);
          const g = ctx.createRadialGradient(px, py, 0, px, py, r);
          g.addColorStop(0, `rgba(255,240,200,${0.55 + 0.45 * fk})`); g.addColorStop(0.35, `rgba(255,150,50,${0.35 + 0.4 * fk})`); g.addColorStop(1, "rgba(255,90,20,0)");
          ctx.fillStyle = g; ctx.fillRect(px - r, py - r, r * 2, r * 2);
        }
        const fy = dy + 0.43 * dh, fh = ih * (0.006 + 0.025 * fk), lg = ctx.createLinearGradient(ix, 0, ix + iw, 0);
        lg.addColorStop(0, "rgba(255,140,50,0)"); lg.addColorStop(0.5, `rgba(255,230,190,${0.35 + 0.6 * fk})`); lg.addColorStop(1, "rgba(255,140,50,0)");
        ctx.fillStyle = lg; ctx.fillRect(ix, fy - fh / 2, iw, fh);
        ctx.globalCompositeOperation = "source-over";
      }
    }
  }
  // speed lines from the centre (gathering inward on the flying-parts cut)
  const cx = ix + iw / 2 + sx, cy = iy + ih / 2 + sy, diag = Math.hypot(iw, ih) / 2;
  const conv = cut.img === "tf2_parts" ? 1 - clamp((C - 4.5) / 1.8, 0, 1) : 0;
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  const n = 40 + Math.floor(Math.random() * 20);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, r0 = diag * (conv ? lerp(0.12, 0.5, conv) * rnd(0.8, 1.2) : rnd(0.32, 0.62)), w = rnd(1.5, 6) * u * 0.25;
    const ca = Math.cos(a), sa = Math.sin(a), px = -sa, py = ca;
    ctx.beginPath(); ctx.moveTo(cx + ca * r0, cy + sa * r0); ctx.lineTo(cx + ca * diag * 1.2 + px * w, cy + sa * diag * 1.2 + py * w); ctx.lineTo(cx + ca * diag * 1.2 - px * w, cy + sa * diag * 1.2 - py * w); ctx.closePath(); ctx.fill();
  }
  // embers drifting in from the edges, sparks on the gauntlet locks
  ctx.globalCompositeOperation = "lighter";
  if (Math.random() < dt * 40) tf.embers.push({ x: Math.random(), y: 1.02, vx: rnd(-0.05, 0.05), vy: -rnd(0.1, 0.3), t: 0, life: rnd(1.2, 2.4), r: rnd(1, 2.5) });
  tf.embers = tf.embers.filter((e) => (e.t += dt) < e.life);
  for (const e of tf.embers) { e.x += e.vx * dt; e.y += e.vy * dt; if (e.x > 0.15 && e.x < 0.85 && e.y > 0.2) continue; ctx.fillStyle = `rgba(255,150,60,${1 - e.t / e.life})`; ctx.beginPath(); ctx.arc(ix + e.x * iw, iy + e.y * ih, e.r * u * 0.5, 0, Math.PI * 2); ctx.fill(); }
  tf.sparks = tf.sparks.filter((s) => (s.t += dt) < s.life);
  for (const s of tf.sparks) { s.vy += 2.2 * dt; s.x += s.vx * dt; s.y += s.vy * dt; ctx.fillStyle = `rgba(255,220,140,${1 - s.t / s.life})`; ctx.fillRect(ix + s.x * iw - u, iy + s.y * ih - u, 2.2 * u, 2.2 * u); }
  ctx.globalCompositeOperation = "source-over";
  // the title: 鐵火 철화, brushed in by the game
  if (C >= 15.0) {
    const k = clamp((C - 15) / 0.3, 0, 1), sc = lerp(1.5, 1, easeOut(k)), glow = Math.max(0, 1 - (C - 15) / 0.8);
    ctx.save();
    ctx.translate(ix + iw / 2, iy + ih * 0.8); ctx.scale(sc, sc);
    ctx.globalAlpha = k; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = `900 ${Math.round(ih * 0.17)}px "Noto Serif KR","Nanum Myeongjo","Batang","바탕",serif`;
    ctx.lineJoin = "round"; ctx.lineWidth = ih * 0.022; ctx.strokeStyle = "#1a0a04"; ctx.strokeText("鐵火", -ih * 0.12, 0);
    ctx.shadowColor = `rgba(255,${200 + 55 * glow},${150 + 100 * glow},1)`; ctx.shadowBlur = ih * (0.04 + 0.08 * glow);
    ctx.fillStyle = glow > 0.05 ? `rgb(255,${235 + 20 * glow},${200 + 55 * glow})` : "#ffe2b0"; ctx.fillText("鐵火", -ih * 0.12, 0);
    ctx.font = `700 ${Math.round(ih * 0.075)}px "Noto Serif KR","Nanum Myeongjo","Batang",serif`;
    ctx.shadowBlur = ih * 0.03; ctx.strokeText("철화", ih * 0.2, ih * 0.03); ctx.fillText("철화", ih * 0.2, ih * 0.03);
    ctx.restore();
  }
  // subtitles: the hero's shout, then Soot (name tag) at the bottom of the frame
  let line = null, name = "";
  if (tf.sub) for (const [a, b, s] of tf.sub) if (C >= a && C < b) line = s;
  if (!line && vo.sub && E.clock < vo.subUntil) { line = vo.sub.ko; name = "숯"; }
  if (line) {
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    const fs = Math.round(ih * 0.05);
    ctx.font = `700 ${fs}px "Noto Serif KR","Nanum Myeongjo","Batang",serif`;
    ctx.lineWidth = fs * 0.22; ctx.strokeStyle = "rgba(0,0,0,0.9)"; ctx.fillStyle = "#fff";
    const y = iy + ih - fs * (C >= 15 ? 0.5 : 0.9);
    const text = name ? `${name}: ${line}` : line;
    ctx.strokeText(text, ix + iw / 2, y); ctx.fillText(text, ix + iw / 2, y);
  }
  // white flash
  if (tf.white > 0) { ctx.fillStyle = `rgba(255,255,255,${tf.white})`; ctx.fillRect(ix, iy, iw, ih); tf.white = Math.max(0, tf.white - dt / 0.12); }
  ctx.restore();
}
function endTransform(game) {
  D.tf.classList.add("off");
  game.flashWhite(1, 0.35);
  // S4: armored, embers burst at the feet, the jets light, lift-off
  E.st = "s4"; E.F = -1.5; E.ci = 0;
  const p = game.player;
  H.pos.set(p.x, ground(p.x, p.z), p.z); H.vel.set(0, 0, 0); H.yaw = Math.PI; H.alt = 0; H.scale = 1;
  H.energy = 100; H.inv = 0; H.blink = 0; H.boostCD = 0; H.misCD = 0; H.fireCD = 0; H.holdT = 0; H.wasHeld = false; H.misQ = []; H.lock = 1; H.knockT = 0;
  Object.assign(E, { said: {}, cd: {}, hits: [], noAtk: 0, atk: null, atkCD: 3, shockT: 0, shockQ: 0, volley: 0, volleyLine: 0, reviveT: 0, firstHit: false, warn: { 50: 0, 30: 0, 10: 0 }, stunT: 0, chestGlow: 1, portalMode: false, outT: 0, headsAll: false, won: false, stunLog: [] });
  E.atkMul = 1; E.pre = null; E.preLog = null; // D-56: the try is counted at F0, after Soot's opening line
  sootReset(); E.sootOpen = null; E.f0Clock = null; E.fEndClock = null; E.headDownClock = null; E.beamHits = 0; E.halfSaid = false; E.hurtRot = 0;
  S3.armor.root.visible = true; S3.shadow.visible = true;
  setArmorGlow(1); S3.armor.eyeM.opacity = 1;
  burst(_a.copy(H.pos).add(_b.set(0, 0.2, 0)), 50, { speed: 6, life: 1.0, s0: 0.35, s1: 0.05, col: [1, 0.55, 0.15], grav: -2, drag: 1.5 });
  A.jet = play("jet", 1.0);
  E.fly.yaw = 0; E.fly.pitch = 0.05; E.fly.dist = 8.5; E.lookIdle = 1;
  CAM.pos.set(H.pos.x + 1.5, H.pos.y + 1.6, H.pos.z + 6); CAM.look.copy(H.pos).add(_a.set(0, 1.5, 0));
  E.camMode = "fly"; E.camSnap = false;
  for (const h of S3.w.heads) { h.raise = 1; h.lift = 0; h.extraPitch = 0; }
}

// ---------------------------------------------------------------- the armor's pose and look
function setArmorGlow(k) {
  const a = S3.armor;
  a.fire.color.setRGB(1 * k + 0.08, 0.54 * k + 0.05, 0.16 * k + 0.04);
  a.seam.opacity = 0.9 * k;
  a.palmM.opacity = 0.95 * k;
}
function poseArmor(dt, o) {
  const a = S3.armor, t = E.clock;
  a.root.position.copy(H.pos); a.root.position.y += (o.fly ? Math.sin(t * Math.PI * 2 / 1.6) * 0.08 : 0);
  a.root.rotation.set(0, H.yaw, 0);
  a.root.scale.setScalar(0.95 * H.scale);
  a.root.visible = H.scale > 0.02 && !(H.blink > 0 && Math.floor(H.blink * 20) % 2 === 0);
  const lean = o.fly ? (H.boostT > 0 ? 0.6 : 0.26) : 0;
  a.body.rotation.x += (lean - a.body.rotation.x) * (1 - Math.exp(-dt * 8));
  const legBack = o.fly ? 0.35 : 0;
  a.legL.rotation.set(legBack + Math.sin(t * 1.9) * 0.05, 0, 0.04); a.legR.rotation.set(legBack + 0.1 + Math.sin(t * 1.9 + 1) * 0.05, 0, -0.04);
  a.legL.userData.knee.rotation.x = o.fly ? 0.35 : 0.05; a.legR.userData.knee.rotation.x = o.fly ? 0.5 : 0.05;
  // the beam pose: right arm thrust out at the target, the left hand bracing the wrist (0.1 s blend)
  H.beamPose += ((o.beam ? 1 : 0) - H.beamPose) * (1 - Math.exp(-dt * 20));
  const bp = H.beamPose, aim = o.aimPitch || 0;
  a.armR.rotation.set(lerp(-0.15, -Math.PI / 2 - lean - aim, bp), 0, lerp(-0.22, -0.05, bp)); a.armR.userData.elbow.rotation.x = lerp(-0.35, 0, bp);
  a.armL.rotation.set(lerp(-0.15, -1.25 - lean - aim, bp), lerp(0, -0.5, bp), lerp(0.22, -0.1, bp)); a.armL.userData.elbow.rotation.x = lerp(-0.35, -0.9, bp);
  if (o.raise) { a.armR.rotation.set(-2.9, 0, -0.15); a.armR.userData.elbow.rotation.x = -0.1; }
  a.head.rotation.x = -aim * 0.5;
  for (const c of a.clothes) c.rotation.x = 0.25 + lean * 1.4 + Math.sin(t * 9 + c.id) * 0.12;
  // jets: soles and back, longer while boosting, coughing when the energy is out
  const f = o.flame ?? 1;
  const len = (base) => base * f * (0.75 + Math.random() * 0.5) * (H.boostT > 0 ? 2 : 1);
  for (const fl of a.flames.soles) { fl.scale.set(1, Math.max(0.001, len(0.65)), 1); fl.visible = f > 0.02; }
  for (const fl of a.flames.back) { fl.scale.set(1, Math.max(0.001, len(0.5)), 1); fl.visible = f > 0.02; }
  for (const fl of a.flames.calves) { fl.scale.set(1, Math.max(0.001, len(0.25)), 1); fl.visible = f > 0.02; }
  // the chest furnace flickers
  a.cells.forEach((c, i) => { c.scale.setScalar(1 + Math.sin(t * 13 + i * 2) * 0.08); });
  const ch = a.armR.userData.charge;
  const ck = o.charge || 0;
  ch.scale.setScalar(ck > 0 ? 0.02 + 0.08 * ck + Math.sin(t * 40) * 0.006 : 0.001);
  S3.shadow.position.set(H.pos.x, ground(H.pos.x, H.pos.z) + 0.04, H.pos.z);
  const alt = H.pos.y - ground(H.pos.x, H.pos.z);
  S3.shadow.scale.setScalar(clamp(1 - alt / 70, 0.35, 1) * H.scale);
  S3.shadow.material.opacity = clamp(0.4 - alt / 120, 0.08, 0.4);
  // embers trailing off the jets
  if (f > 0.1 && Math.random() < dt * 30) {
    for (const fl of a.flames.soles) { fl.getWorldPosition(_a); S3.glow.spawn(_a.x, _a.y - 0.2, _a.z, rnd(-0.4, 0.4), -rnd(1.5, 3), rnd(-0.4, 0.4), 0.5, 0.22, 0.04, 1, 0.5, 0.15, 1, -1, 1); }
  }
}

// ---------------------------------------------------------------- flight and combat
const BOUND = { x0: -55, x1: 55, z0: -68, z1: 62, y0: 3, y1: 62 }; // D-80: z0 -60 -> -68 so the 9 m fist ring (M1) can be reached
function alive() { return S3.w.heads.filter((h) => !h.down); }
function lockHead() {
  const hs = S3.w.heads;
  if (!hs[H.lock] || hs[H.lock].down) {
    const a = alive(); if (!a.length) return null;
    H.lock = hs.indexOf(a.reduce((b, h) => (headWorld(h, _hp).distanceTo(H.pos) < headWorld(b, _tl).distanceTo(H.pos) ? h : b)));
  }
  return hs[H.lock];
}
function spend(n) {
  if (E.pre) return; // D-56
  H.energy -= n * ENERGY_K; // D-45: every energy loss runs at 0.7x
  if (E.F < FLOOR_T) H.energy = Math.max(12, H.energy); // D-48: floor to F90 (was F50)
}
function hurtHead(h, dmg, at) {
  if (E.pre) return; // D-56
  if (h.down || E.st !== "s5") return;
  h.hp -= dmg * (h.id === "big" ? 0.8 : 1);
  h.flash = 0.1;
  if (at) burst(at, 4, { speed: 6, life: 0.4, s0: 0.5, s1: 0.1 });
  if (!E.halfSaid && h.hp > 0 && h.hp < HEAD_HP / 2) { E.halfSaid = true; ai(28); }
  if (h.hp <= 0) headDown(h);
}
function headDown(h) {
  h.hp = 0; h.down = true; h.droop = 0; E.lastHead = h;
  if (alive().length === 1 && A.metal) A.metal.ramp(0.75 * 1.41, 0.5); // D-74: the last-head stretch, metal +3 dB over 0.5 s
  explode(headWorld(h, _a), 1.6);
  sfx("explosion", 0.6);
  if (E.atk && (E.atk.head === h || E.atk.type === "ash" && h.id === "big")) cancelAttack();
  // D-143 (b): a new head down drops the earlier head line that has not started yet
  for (let k = vq.length - 1; k >= 0; k--) if (SOOT.HEADLINE.has(vq[k].n)) { DROPS.push({ v: 2, n: vq[k].n, F: +fNow().toFixed(2), clock: +E.clock.toFixed(3), phase: PHASE(), fate: "superseded", waited: +(E.clock - vq[k].at).toFixed(2), busy: vo.n }); vq.splice(k, 1); }
  E.headDownClock = E.clock;
  const nDown = S3.w.heads.length - alive().length;
  romanLog("headFall", { head: h.name, n: nDown });
  // the first head of the first ever run is line 6, later the head own line (horn 24, big 26, spike 25); the second head is 27 (6.6/6.7)
  if (alive().length) {
    if (nDown === 2) ai(27);
    else if (!(E.game.state.flags.gwRuns > 0) && !vo.said[6]) ai(6);
    else ai(h.id === "big" ? 26 : S3.w.heads.indexOf(h) === 0 ? 24 : 25);
  }
  E.shockQ++;
  if (!alive().length) { E.headsAll = true; startWin(E.game); } // D-45: the last head down kills the beast (no core, no revive)
}
function hitHero(dmg, from, big, kind) {
  if (E.pre) return; // D-56
  if (E.st !== "s5") return;
  if (H.inv > 0) {
    // 6.7 dodge lines: boosted straight through the breath (40) or the ring (41)
    if (H.boostT > 0 || E.clock - (E.boostAt ?? -9) < 0.4) { if (kind === "breath") ai(40); else if (kind === "shock") ai(41); }
    return;
  }
  E.hurtBy = kind;
  spend(dmg);
  H.inv = 0.7; H.blink = 0.4; H.knockT = 0.4;
  H.knock.subVectors(H.pos, from).setY(0).normalize().multiplyScalar(E.fistOn ? 28 : 14); H.knock.y = 3; // EV-P2 M1: hit up close = thrown twice as far
  E.game.shake(big ? 0.3 : 0.18, 0.3);
  sfx("hit", 0.7, 0.8);
  burst(_a.copy(H.pos).add(_b.set(0, 1.2, 0)), 16, { speed: 7, life: 0.5, s0: 0.4, s1: 0.05, col: [1, 0.8, 0.5] });
  const F = E.F, cd = E.cd;
  E.hits = E.hits.filter((t) => F - t < 4); E.hits.push(F);
  // the first hit by each attack has its own line (37 breath, 38 hand, 39 ash lumps), then the general ones (6.6/6.7, same as V1/V3)
  const own = { breath: 37, swipe: 38, ash: 39 }[E.hurtBy];
  if (own && !vo.said[own] && ai(own)) return;
  if (big && F >= (cd[13] || 0)) { cd[13] = F + 15; ai(13); return; }
  if (E.hits.length >= 2 && F >= (cd[4] || 0)) { cd[4] = F + 20; ai(4); return; }
  if (!vo.said[3]) { ai(3); return; }
  if (!big) { E.hurtRot = ((E.hurtRot || 0) + 1) % 3; ai([35, 36, 3][E.hurtRot]); }
}
function palmWorld(v) { return S3.armor.armR.userData.palm.getWorldPosition(v); }
function fireBeam(charged) {
  const hd = lockHead();
  palmWorld(_a);
  if (hd) headWorld(hd, _b).add(_c.set(rnd(-0.8, 0.8), rnd(-0.6, 0.6), rnd(-0.8, 0.8)));
  else _b.set(-Math.sin(E.fly.yaw), -Math.sin(E.fly.pitch) * 0.3, -Math.cos(E.fly.yaw)).multiplyScalar(70).add(_a);
  // ash blobs in the way burst first
  for (const bl of S3.blobs) if (bl.alive) {
    _c.subVectors(_b, _a); const L2 = _c.lengthSq(), tt = clamp(_d.subVectors(bl.pos, _a).dot(_c) / L2, 0, 1);
    if (_d.copy(_a).addScaledVector(_c, tt).distanceTo(bl.pos) < 1.8 * (charged ? 2 : 1)) { bl.alive = false; bl.g.visible = false; explode(bl.pos, 0.5); sfx("hit", 0.35, 1.2, 0.08); if (!charged) { _b.copy(bl.pos); break; } }
  }
  // D-60 (user: "v2 전투는 레이저보다는 기관포와 자동 미사일"): the palm beam is gone; the arm autocannon fires tracer rounds
  // (CANNON_RATE / s, same damage per second and energy per second as the old beam), held 1.2 s it fires one armour-piercing round
  if (charged) {
    beamFx(_a, _b, 1.3, 0.12); flashAt(_a, 2.2, 0.12);
    sfx("explosion", 0.55, 1.5); sfx("hit", 0.6, 0.6);
    E.game.shake(0.08, 0.3);
    if (hd) { hurtHead(hd, 25 * E.atkMul, _b); explode(_b, 1); sfx("explosion", 0.6); }
    spend(6);
  } else {
    tracer(_a, _b); flashAt(_a, 0.9, 0.05); // EV-P2 r2 (D-60): flying tracer streaks, no muzzle-to-target line
    sfx("hit", 0.3, rnd(1.7, 1.9), 0.05); // placeholder for gw_cannon_loop
    if (hd) { hurtHead(hd, CANNON_DMG * E.atkMul, _b); burst(_b, 3, { speed: 9, life: 0.3, s0: 0.35, s1: 0.05 }); if (++E.beamHits >= 24) { E.beamHits = 0; if (!vo.said[29]) ai(29); } } // 6.7: actually hitting things (cannon)
    // a spent casing tumbles out of the arm
    S3.glow.spawn(_a.x, _a.y, _a.z, rnd(-2, 2), rnd(2, 4), rnd(-2, 2), 0.6, 0.12, 0.1, 0.95, 0.75, 0.35, 1, 9, 0);
    spend(CANNON_COST);
  }
  for (let i = 0; i < 3; i++) S3.glow.spawn(_a.x, _a.y, _a.z, rnd(-1, 1), rnd(-1, 1), rnd(-1, 1), 0.2, 0.3, 0.05, 1, 0.75, 0.4, 1, 0, 2);
  E.noAtk = 0;
}
function launchMissiles() {
  const list = alive(); if (!list.length) return;
  const lk = lockHead();
  for (let i = 0; i < 4; i++) H.misQ.push({ at: E.F + i * 0.1, head: i < 2 && lk ? lk : list[i % list.length], side: i % 2 ? 1 : -1, first: i === 0 });
  H.misCD = lerpR(14, 6); spend(4); E.noAtk = 0; // D-63: sparse early, every 6 s at the climax
  E.misCue = E.clock;
  if (!vo.said[9]) ai(9);
}
function stepMissiles(dt) {
  while (H.misQ.length && H.misQ[0].at <= E.F) {
    const q = H.misQ.shift(), m = S3.missiles.find((k) => !k.alive); if (!m) continue;
    const t = S3.armor.torso; t.getWorldPosition(m.pos); m.pos.y += 1.0 * H.scale;
    const rx = Math.cos(H.yaw), rz = -Math.sin(H.yaw);
    m.pos.x += rx * 0.35 * q.side; m.pos.z += rz * 0.35 * q.side;
    m.vel.set(rx * q.side * 7 - Math.sin(H.yaw) * -3, 13, rz * q.side * 7 - Math.cos(H.yaw) * -3);
    m.vel.x += Math.sin(H.yaw) * 6; m.vel.z += Math.cos(H.yaw) * 6;
    m.alive = true; m.t = 0; m.head = q.head; m.g.visible = true;
    if (q.first) E.salvo = { hit: 0, gone: 0 }; m.salvo = E.salvo;
    sfx("missile", 0.5, rnd(0.95, 1.05));
  }
  for (const m of S3.missiles) {
    if (!m.alive) continue;
    m.t += dt;
    const tgt = m.head && !m.head.down ? headWorld(m.head, _a) : null;
    const spd = Math.min(62, 22 + m.t * 50);
    if (tgt && m.t > 0.18) {
      _b.subVectors(tgt, m.pos).normalize();
      _c.copy(m.vel).normalize();
      const ang = _c.angleTo(_b), turn = Math.min(1, (3.5 + m.t * 7) * dt / Math.max(ang, 1e-3));
      _c.lerp(_b, turn).normalize();
      m.vel.copy(_c).multiplyScalar(spd);
    } else m.vel.setLength(Math.max(m.vel.length(), spd * 0.8));
    m.pos.addScaledVector(m.vel, dt);
    m.g.position.copy(m.pos); m.g.lookAt(_d.copy(m.pos).add(m.vel));
    S3.smoke.spawn(m.pos.x, m.pos.y, m.pos.z, rnd(-0.3, 0.3), rnd(-0.3, 0.3), rnd(-0.3, 0.3), 1.0, 0.3, 1.2, 0.75, 0.73, 0.7, 0.6, -0.3, 1.5);
    const hit = tgt && m.pos.distanceTo(tgt) < (m.head.id === "big" ? 4.5 : 3.5) * MS;
    if (hit || m.t > 4.5 || m.pos.y < 0.5) {
      m.alive = false; m.g.visible = false;
      explode(m.pos, 0.9); sfx("explosion", 0.6, rnd(0.9, 1.1));
      if (hit) hurtHead(m.head, 6 * E.atkMul, m.pos);
      const sv = m.salvo; if (sv) { m.salvo = null; if (hit) sv.hit++; if (++sv.gone === 4 && E.st === "s5") { if (sv.hit === 4) ai(32); else if (sv.hit === 0) ai(33); } } // 6.7: four for four / all four missed
    }
  }
}
// ---- D-57/D-58 (user: "v2는 괴물도 유도 미사일 써야 하고", "회피 기동 하면 마구 선회하고", "플레어 자동으로 나가고")
// The horn and spike heads spit salvos of three ember missiles. They turn slowly (MM_TURN), so a dash outruns them.
// On a dash each missile either loses its lock and corkscrews off (MM_LOSE) or turns wildly (over-banking, spiralling
// smoke) to follow; the armor throws flares on its own (dash with missiles near, or a missile closing within FLARE_NEAR)
// and FLARE_DECOY of the missiles in flight swerve after a flare and burst on it. Missiles touching each other or the
// ground burst too. A hit costs 4 energy (x0.7 like every loss).
const CANNON_RATE = 10, CANNON_DMG = 1.5, CANNON_COST = 0.15, AUTO_MIS = true; // D-60: 15 dmg/s and 1.5 energy/s, like the old beam
// D-61 (user: "그리고 대포도"): the heavy cannon on the back mount. E / pad X. One huge, slow shell; the recoil shoves
// the armor back through the air (and sideways with the stick) - a way to dodge or reposition. A hit staggers that head
// (its attack is broken, 0.6 s; it is not the singijeon stun). Charge shot is retired (hold = autocannon only).
const AUTO_HEAVY = true, HEAVY_IDLE = 8; // D-62
// D-63 (user: "초기에는 자동으로 막 뭘 쏴주는 걸 자제해", "효과도 적게 넣고"): one ramp 0..1 drives auto-fire and effect intensity.
// It grows with the attempt (0.1 per attempt) and with the fight (0.75 x share of head HP removed); 1 once the last head is down.
function ramp() {
  if (E.st !== "s5" || E.headsAll) return 1;
  const hs = S3.w.heads, done = hs.reduce((s, h) => s + (HEAD_HP - Math.max(0, h.hp)), 0) / (HEAD_HP * hs.length);
  return clamp(0.1 * ((E.attempt || 1) - 1) + 0.75 * done + 0.05, 0, 1);
}
const lerpR = (a, b) => a + (b - a) * ramp();
const fxK = () => (E.st === "s5" ? 0.4 + 0.6 * ramp() : 1);
const HEAVY_CD = 4, HEAVY_DMG = 30, HEAVY_COST = 5, HEAVY_SPEED = 90, HEAVY_KICK = 20;
function fireHeavy(want, why) {
  const hd = want && !want.down ? want : lockHead();
  E.autoCue = { t: E.clock, txt: "대포" };
  palmWorld(_a);
  if (hd) headWorld(hd, _b); else _b.set(-Math.sin(E.fly.yaw), 0, -Math.cos(E.fly.yaw)).multiplyScalar(80).add(_a);
  const s = S3.shells.find((k) => !k.alive); if (!s) return;
  s.alive = true; s.t = 0; s.head = hd; s.pos.copy(_a); s.vel.subVectors(_b, _a).normalize().multiplyScalar(HEAVY_SPEED); s.g.visible = true;
  H.heavyCD = HEAVY_CD; spend(HEAVY_COST); E.noAtk = 0;
  // muzzle blast + shockwave ring + recoil
  flashAt(_a, 5, 0.18); burst(_a, 18, { speed: 14, life: 0.5, s0: 1.2, s1: 0.2 });
  burst(_a, 10, { smoke: true, speed: 6, life: 1.6, s0: 1.5, s1: 4, col: [0.4, 0.38, 0.36], alpha: 0.7, grav: 0 });
  sfx("explosion", 1.0, 0.55); sfx("hit", 0.7, 0.4);
  E.game.shake(0.3, 0.45);
  const mv = input.move || { x: 0, y: 0 };
  _c.copy(s.vel).setY(0).normalize().multiplyScalar(-HEAVY_KICK); // back along the shot
  _c.x += Math.cos(E.fly.yaw) * (mv.x || 0) * 12; _c.z += -Math.sin(E.fly.yaw) * (mv.x || 0) * 12; // stick sideways adds a side shove
  H.knock.copy(_c); H.knock.y = 4; H.knockT = 0.4;
  (E.heavyLog = E.heavyLog || []).push({ F: +E.F.toFixed(2), head: hd ? hd.name : "-", why });
}
function stepShells(dt) {
  for (const s of S3.shells) {
    if (!s.alive) continue;
    s.t += dt;
    s.pos.addScaledVector(s.vel, dt); s.vel.y -= 4 * dt;
    s.g.position.copy(s.pos); s.g.lookAt(_d.copy(s.pos).add(s.vel));
    if (Math.random() < 0.7) S3.smoke.spawn(s.pos.x, s.pos.y, s.pos.z, 0, 0.2, 0, 0.8, 0.4, 1.2, 0.8, 0.78, 0.75, 0.5, 0, 1);
    const tgt = s.head && !s.head.down ? headWorld(s.head, _a) : null;
    const hit = tgt && s.pos.distanceTo(tgt) < 4 * MS;
    if (hit || s.t > 2) {
      s.alive = false; s.g.visible = false;
      explode(s.pos, 2.2); flashAt(s.pos, 6, 0.2); sfx("explosion", 0.9, 0.7);
      if (hit) {
        hurtHead(s.head, HEAVY_DMG * E.atkMul, s.pos);
        if (E.atk && (E.atk.head === s.head || (E.atk.type === "ash" && s.head.id === "big")) && E.atk.t < E.atk.tell) cancelAttack(); // stagger breaks its wind-up
        s.head.lunge = -0.6; s.head.flash = 0.2;
      }
    }
  }
}
const MM_SPEED = 21, MM_SPEED_MAX = 27, MM_TURN = 1.5, MM_LIFE = 7, MM_LOSE = 0.35, MM_DMG = 4;
const FLARE_CD = 3.5, FLARE_NEAR = 9, FLARE_DECOY = 0.5, FLARE_N = 8;
function fireSalvo(h) {
  mouthWorld(h, _a);
  for (let i = 0; i < 3; i++) {
    const m = S3.mm.find((k) => !k.alive); if (!m) break;
    m.pos.copy(_a); m.vel.set(rnd(-6, 6), rnd(6, 10), rnd(4, 9)); m.t = -i * 0.12; m.mode = "chase"; m.flare = null; m.alive = true; m.g.visible = true; m.wob = rnd(0, 6); m.src = h;
  }
  sfx("missile", 0.7, 0.62); sfx("roar_c", 0.4, 1.3);
  (E.mmLog = E.mmLog || []).push({ ev: "salvo", F: +E.F.toFixed(2), head: h.name });
}
function popFlares() {
  E.flareCD = lerpR(7, FLARE_CD);
  const back = _d.set(-Math.sin(E.fly ? E.fly.yaw : H.yaw), 0, -Math.cos(E.fly ? E.fly.yaw : H.yaw));
  for (let i = 0; i < FLARE_N; i++) {
    const f = S3.flares.find((k) => !k.alive); if (!f) break;
    const side = i % 2 ? 1 : -1, k = Math.floor(i / 2);
    f.pos.copy(H.pos).add(_b.set(0, 1.2, 0));
    f.vel.copy(back).multiplyScalar(8 + k * 2).add(_c.set(back.z * side * (6 + k * 3), 7 - k * 1.5, -back.x * side * (6 + k * 3))); // angel wings
    f.t = 0; f.alive = true; f.m.visible = true;
  }
  sfx("flash", 0.5, 1.6); sfx("jet", 0.35, 2.2);
  E.flareCue = E.clock;
  // decoys: some missiles in flight swerve after a flare
  const fl = S3.flares.filter((k) => k.alive);
  for (const m of S3.mm) if (m.alive && m.mode === "chase" && fl.length && Math.random() < FLARE_DECOY) { m.mode = "decoy"; m.flare = fl[Math.floor(Math.random() * fl.length)]; }
  (E.mmLog = E.mmLog || []).push({ ev: "flares", F: +E.F.toFixed(2) });
}
function burstMM(m, why) {
  m.alive = false; m.g.visible = false;
  explode(m.pos, 0.8); sfx("explosion", 0.45, rnd(1.0, 1.25), 0.06);
  (E.mmLog = E.mmLog || []).push({ ev: "burst", F: +E.F.toFixed(2), why });
}
function stepMM(dt) {
  E.flareCD = Math.max(0, (E.flareCD || 0) - dt);
  const live = S3.mm.filter((m) => m.alive);
  // evasive dash: the swarm goes wild
  const dashStart = H.boostT > 0 && !E.mmDash; E.mmDash = H.boostT > 0;
  if (dashStart && live.length) {
    for (const m of live) if (m.mode === "chase" && Math.random() < MM_LOSE) { m.mode = "lost"; m.spin.set(rnd(-1, 1), rnd(-0.4, 0.6), rnd(-1, 1)).normalize(); m.lostT = 0; }
    E.wildT = 1.4;
    if (E.flareCD <= 0) popFlares();
  }
  E.wildT = Math.max(0, (E.wildT || 0) - dt);
  if (E.flareCD <= 0 && live.some((m) => m.mode === "chase" && m.pos.distanceTo(H.pos) < FLARE_NEAR)) popFlares();
  for (const m of live) {
    m.t += dt; if (m.t < 0) { mouthWorld(m.src, m.pos); continue; }
    const spd = Math.min(MM_SPEED_MAX, MM_SPEED + m.t * 3);
    if (m.mode === "chase" || m.mode === "decoy") {
      const tgt = m.mode === "decoy" && m.flare && m.flare.alive ? m.flare.pos : _a.copy(H.pos).add(_b.set(0, 1, 0));
      _b.subVectors(tgt, m.pos).normalize(); _c.copy(m.vel).normalize();
      // wild: over-bank (turn harder than needed, then snap back) and corkscrew while the hero dashes
      const wild = E.wildT > 0 ? 2.4 : 1;
      const ang = _c.angleTo(_b), turn = Math.min(1, MM_TURN * wild * dt / Math.max(ang, 1e-3));
      _c.lerp(_b, turn).normalize();
      if (wild > 1) { _d.crossVectors(_c, UP).normalize(); _c.addScaledVector(_d, Math.sin(m.t * 14 + m.wob) * 0.35 * dt * 10).addScaledVector(UP, Math.cos(m.t * 14 + m.wob) * 0.25 * dt * 10).normalize(); }
      m.vel.copy(_c).multiplyScalar(spd);
      if (m.mode === "decoy" && m.flare && (!m.flare.alive || m.pos.distanceTo(m.flare.pos) < 1.5)) { burstMM(m, "flare"); continue; }
      if (m.mode === "chase" && m.pos.distanceTo(tgt) < 1.6) { burstMM(m, "hit"); hitHero(MM_DMG, m.pos, false); continue; }
    } else { // lost: corkscrew away, tumbling
      m.lostT += dt;
      _c.copy(m.vel).normalize().applyAxisAngle(m.spin, 5.5 * dt); m.vel.copy(_c).multiplyScalar(spd);
      if (m.lostT > 1.6) { burstMM(m, "lost"); continue; }
    }
    m.pos.addScaledVector(m.vel, dt);
    m.g.position.copy(m.pos); m.g.lookAt(_d.copy(m.pos).add(m.vel));
    // long curling trail
    S3.smoke.spawn(m.pos.x, m.pos.y, m.pos.z, rnd(-0.2, 0.2), rnd(-0.1, 0.3), rnd(-0.2, 0.2), 2.4, 0.5, 2.2, 0.7, 0.68, 0.66, 0.55, -0.15, 1.2);
    if (m.t > MM_LIFE || m.pos.y < ground(m.pos.x, m.pos.z) + 0.4) { burstMM(m, m.t > MM_LIFE ? "fuel" : "ground"); continue; }
    for (const o of live) if (o !== m && o.alive && o.t > 0.3 && m.t > 0.3 && o.pos.distanceTo(m.pos) < 1.1) { burstMM(m, "collide"); burstMM(o, "collide"); break; }
  }
  for (const f of S3.flares) {
    if (!f.alive) continue;
    f.t += dt; f.vel.y -= 6 * dt; f.vel.multiplyScalar(1 - 0.9 * dt); f.pos.addScaledVector(f.vel, dt); f.m.position.copy(f.pos);
    S3.glow.spawn(f.pos.x, f.pos.y, f.pos.z, rnd(-0.5, 0.5), rnd(-0.5, 0.5), rnd(-0.5, 0.5), 0.5, 0.5, 0.05, 1, 0.9, 0.6, 1, 0, 1);
    if (Math.random() < 0.5) S3.smoke.spawn(f.pos.x, f.pos.y, f.pos.z, 0, 0.4, 0, 1.6, 0.3, 1.4, 0.85, 0.85, 0.85, 0.45, -0.2, 1);
    if (f.t > 2.2) { f.alive = false; f.m.visible = false; }
  }
}
function clearMM() {
  if (!S3.mm) return;
  for (const s of S3.shells || []) { s.alive = false; s.g.visible = false; }
  for (const m of S3.mm) { m.alive = false; m.g.visible = false; }
  for (const f of S3.flares) { f.alive = false; f.m.visible = false; }
}
// ---- the beast's attacks: tell, then strike
function cancelAttack() {
  const k = E.atk; if (!k) return;
  S3.fire.visible = false; S3.fan.material.opacity = 0; S3.band.visible = false;
  for (const h of S3.w.heads) { h.extraPitch = 0; h.mouth.scale.setScalar(0.001); }
  E.chestGlow = 1;
  if (k.type === "swipe") { const a = S3.w.arms[k.arm]; a.state = "back"; a.t = 0; }
  if (k.type === "shock") { S3.shell.visible = false; S3.shellRing.visible = false; }
  E.atk = null; E.atkCD = 1.2;
}
function startAttack(type) {
  const live = alive().filter((h) => !(h.stun > 0)); // stunned heads neither aim nor attack (D-45-2)
  if (!type) {
    const opts = [];
    if (live.length) opts.push("breath", "breath");
    opts.push("swipe");
    if (live.some((h) => h.id === "big")) opts.push("ash");
    if (live.some((h) => h.id !== "big")) opts.push("homing"); // D-57
    type = opts[Math.floor(Math.random() * opts.length)];
  }
  const k = { type, t: 0 };
  if (E.sootOpen == null && E.st === "s5" && !E.pre) { E.sootOpen = E.clock; romanLog("sootOpen", { by: type }); } // D-148: the first tell opens Soot (its warning plays this frame)
  if (type === "breath") {
    E.headTurn = ((E.headTurn || 0) + 1) % 3;
    let h = S3.w.heads[E.headTurn]; if (h.down || h.stun > 0) h = live[0]; k.head = h;
    k.tell = 0.9; k.dur = 1.4;
    mouthWorld(h, _a); k.aim = H.pos.clone(); k.from = _a.clone();
    tellSfx(["roar_b", "roar_a", "roar_c"][S3.w.heads.indexOf(h)], 0.4, 1.1);
    E.fireLine = !vo.said[11] ? 11 : E.fireLine === 11 ? 46 : 11; ai(E.fireLine); // 6.6: 11 first, then 11 and 46 by turns
  } else if (type === "swipe") {
    k.arm = H.pos.x < O.x ? 0 : 1; k.tell = 1.0; k.dur = 0.4;
    const a = S3.w.arms[k.arm]; a.state = "raise"; a.t = 0; a.dir = k.arm ? -1 : 1; // sweep toward the other side
    // D-66 (user: "날고 있는데 괴물이 손으로 바닥을 쓸면 안 되지 않을까?"): the swat is aimed at the hero's altitude and depth when the tell starts
    a.sy = clamp(H.pos.y + 1, 9, 70); a.sz = clamp(H.pos.z, O.z - 60, O.z - 18);
    S3.band.position.set(O.x, a.sy, a.sz); S3.band.scale.set(1, 0.65, 1);
    S3.band.visible = true; tellSfx("roar_c", 0.6); ai(43);
  } else if (type === "homing") { // D-57: a side head glows at the mouth, then spits three missiles
    const side = live.filter((h) => h.id !== "big"); k.head = side[Math.floor(Math.random() * side.length)]; k.tell = 0.9; k.dur = 0.3;
    tellSfx(["roar_b", "roar_a", "roar_c"][S3.w.heads.indexOf(k.head)], 0.45, 1.25);
  } else if (type === "ash") {
    k.head = S3.w.heads[1]; k.tell = 0.6; k.dur = 0.3; ai(45);
  } else if (type === "shock") {
    k.tell = 1.2; k.dur = 1.5; E.game.shake(0.04, 1.2);
    tellSfx("roar_a", 0.5, 0.8); ai(44);
  }
  povTell(k); // EV-P2: threat marks (third person, D-153)
  E.atk = k;
}
function stepAttack(dt) {
  const k = E.atk; if (!k) return;
  k.t += dt;
  const tell = k.t < k.tell, s = (k.t - k.tell) / k.dur;
  if (k.type === "breath") {
    const h = k.head, tk = clamp(k.t / k.tell, 0, 1);
    mouthWorld(h, _a);
    S3.fireG.position.copy(_a);
    S3.fireG.lookAt(k.aim);
    if (tell) {
      h.extraPitch = -0.35 * ease(tk); h.jaw.rotation.x = 0.1 + 0.4 * tk;
      h.mouth.scale.setScalar(0.3 + 1.3 * tk);
      S3.fan.material.opacity = 0.1 * tk + Math.sin(E.clock * 20) * 0.03;
      for (let i = 0; i < 3; i++) { _b.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(rnd(4, 7)); S3.glow.spawn(_a.x + _b.x, _a.y + _b.y, _a.z + _b.z, -_b.x * 1.6, -_b.y * 1.6, -_b.z * 1.6, 0.6, 0.5, 0.1, 1, 0.6, 0.2, 1, 0, 0); }
    } else if (s < 1) {
      if (!k.fired) { k.fired = true; sfx("firebreath", 0.8); }
      h.extraPitch = 0.1; h.jaw.rotation.x = 0.6; h.mouth.scale.setScalar(1.6);
      S3.fan.material.opacity = 0;
      const sw = lerp(-0.36, 0.36, s) * (k.flip ? -1 : 1);
      S3.fire.rotation.set(0, sw, 0); S3.fire.visible = true;
      S3.fire.scale.set(1, 1, clamp(s * 6, 0.1, 1));
      // D-67 (user: "괴물도 레이저 쏘지 마. 불을 토하던가"): the smooth cone is only a faint core now; the stream is billowing
      // flame puffs that grow and drift up, with dark smoke at the far end - it must never read as a beam
      S3.fire.material.opacity = 0.12 + Math.random() * 0.1; S3.fire.scale.x = S3.fire.scale.y = 0.8 + Math.random() * 0.5;
      S3.fire.getWorldDirection(_b);
      for (let i = 0; i < Math.round(10 * fxK()); i++) { const d = rnd(1, 70) * clamp(s * 6, 0, 1), sz = 1.2 + d * 0.09; S3.glow.spawn(_a.x + _b.x * d + rnd(-1, 1) * sz, _a.y + _b.y * d + rnd(-1, 1) * sz, _a.z + _b.z * d + rnd(-1, 1) * sz, _b.x * 14 + rnd(-2, 2), _b.y * 14 + rnd(1, 4), _b.z * 14 + rnd(-2, 2), rnd(0.35, 0.7), sz, sz * 2.2, 1, rnd(0.3, 0.75), rnd(0.05, 0.2), 1, -3, 1.2); }
      if (Math.random() < 0.6) { const d = rnd(40, 75); S3.smoke.spawn(_a.x + _b.x * d, _a.y + _b.y * d, _a.z + _b.z * d, rnd(-1, 1), rnd(2, 4), rnd(-1, 1), 2.2, 4, 9, 0.25, 0.22, 0.2, 0.7, -0.6, 0.8); }
      for (let i = 0; i < 2; i++) { const d = rnd(2, 70) * clamp(s * 6, 0, 1); S3.glow.spawn(_a.x + _b.x * d + rnd(-1.5, 1.5), _a.y + _b.y * d + rnd(-1.5, 1.5), _a.z + _b.z * d + rnd(-1.5, 1.5), _b.x * 10, _b.y * 10 + 2, _b.z * 10, 0.5, 2.6, 0.6, 1, rnd(0.35, 0.7), 0.1, 1, -2, 1); }
      // hit: inside the cone
      _c.subVectors(H.pos, _a).add(_d.set(0, 1, 0)); const along = _c.dot(_b);
      if (along > 0 && along < 80) { const rad = _c.addScaledVector(_b, -along).length(); if (rad < 1.2 + along / 80 * 4.0) hitHero(6, _a, true, "breath"); }
    } else { S3.fire.visible = false; h.extraPitch = 0; h.mouth.scale.setScalar(0.001); h.jaw.rotation.x = 0.1; endAttack(); }
  } else if (k.type === "swipe") {
    const a = S3.w.arms[k.arm];
    if (tell) S3.band.material.opacity = 0.05 + 0.035 * Math.sin(E.clock * 18); // D-66: the band now sits at flight height, keep it a faint warning
    else if (s < 1) {
      if (a.state !== "sweep") { a.state = "sweep"; a.t = 0; sfx("handgrab", 0.9, 1.2); E.game.shake(0.08, 0.4); }
      S3.band.material.opacity = 0.07;
      const lx = H.pos.x - O.x, lz = H.pos.z - O.z, hx = a.hand.g.position.x - O.x;
      if (Math.abs(H.pos.y + 1 - a.sy) < 6.5 && Math.abs(H.pos.z - a.sz) < 7.5 && Math.abs(lx - hx) < 9) hitHero(3, a.hand.g.position, false, "swipe");
    } else { a.state = "back"; a.t = 0; S3.band.visible = false; endAttack(); }
  } else if (k.type === "homing") {
    const h = k.head;
    if (tell) { h.jaw.rotation.x = 0.1 + 0.4 * (k.t / k.tell); if (Math.random() < 0.5) { mouthWorld(h, _a); S3.glow.spawn(_a.x, _a.y, _a.z, rnd(-1, 1), rnd(-1, 1), rnd(-1, 1), 0.3, 0.8, 0.1, 1, 0.5, 0.15, 1, 0, 1); } }
    else if (!k.fired) { k.fired = true; fireSalvo(h); h.jaw.rotation.x = 0.7; }
    if (s >= 1) { h.jaw.rotation.x = 0.1; endAttack(); }
  } else if (k.type === "ash") {
    E.chestGlow = tell ? 1 + 1.5 * (k.t / k.tell) : 1;
    if (!tell && !k.fired) {
      k.fired = true; const h = k.head; mouthWorld(h, _a);
      _b.subVectors(H.pos, _a).normalize();
      for (let i = 0; i < 5; i++) {
        const bl = S3.blobs.find((x) => !x.alive); if (!bl) break;
        const ang = (i - 2) * 0.16; _c.copy(_b).applyAxisAngle(UP, ang);
        bl.pos.copy(_a); bl.vel.copy(_c).multiplyScalar(14); bl.t = 0; bl.alive = true; bl.g.visible = true;
      }
      h.jaw.rotation.x = 0.7; sfx("roar_a", 0.5, 1.3);
    }
    if (s >= 1) { k.head.jaw.rotation.x = 0.1; endAttack(); }
  } else if (k.type === "shock") {
    for (const h of S3.w.heads) if (!h.down) h.extraPitch = tell ? -0.6 * ease(k.t / k.tell) : -0.6 * (1 - clamp(s * 2, 0, 1));
    if (!tell) {
      if (!k.fired) { k.fired = true; sfx("roar_a", 0.8); sfx("roar_b", 0.6); sfx("roar_c", 0.6); E.game.shake(0.2, 0.6); S3.shell.visible = S3.shellRing.visible = true; k.prev = 0; }
      const r = 4 + easeOut(s) * 160;
      _a.set(O.x, 40, O.z + MZ);
      S3.shell.position.copy(_a); S3.shell.scale.setScalar(r); S3.shell.material.opacity = 0.18 * (1 - s);
      S3.shellRing.position.set(_a.x, H.pos.y, _a.z); S3.shellRing.scale.setScalar(Math.sqrt(Math.max(1, r * r - (H.pos.y - 40) ** 2))); S3.shellRing.material.opacity = 0.9 * (1 - s);
      const d = H.pos.distanceTo(_a);
      if (k.prev < d && r >= d) hitHero(6, _a, true, "shock");
      k.prev = r;
      if (s >= 1) { S3.shell.visible = S3.shellRing.visible = false; endAttack(); }
    }
  }
}
function endAttack() { E.atk = null; E.atkCD = E.F > 60 ? 2.0 : 2.6; E.chestGlow = 1; }
function stepBlobs(dt) {
  for (const bl of S3.blobs) {
    if (!bl.alive) continue;
    bl.t += dt; bl.pos.addScaledVector(bl.vel, dt); bl.g.position.copy(bl.pos); bl.g.rotation.x += dt * 2; bl.g.rotation.y += dt * 1.3;
    if (Math.random() < dt * 20) S3.smoke.spawn(bl.pos.x, bl.pos.y, bl.pos.z, 0, 0.5, 0, 1.2, 1.2, 2.5, 0.25, 0.23, 0.22, 0.6, -0.3, 1);
    if (bl.pos.distanceTo(_a.copy(H.pos).add(_b.set(0, 1, 0))) < 2.2) { hitHero(3, bl.pos, false, "ash"); bl.alive = false; bl.g.visible = false; explode(bl.pos, 0.5); }
    else if (bl.t > 3) { bl.alive = false; bl.g.visible = false; burst(bl.pos, 10, { smoke: true, speed: 2, life: 1, s0: 1.5, s1: 3, col: [0.3, 0.28, 0.27], alpha: 0.6, grav: 0 }); }
  }
}
// D-45 (user, amended): heads 400 each (old 100 x4; the big head still takes 0.8x), every energy loss x0.7
const HEAD_HP = 380, ENERGY_K = 0.7; // D-146 (user): head HP 5 % lower (was 400)
const FLOOR_T = 48, END_T = 140; // D-79: V2 floor F46 -> F48 (EV-P2: no attempt-3 win in first person at F46)
  // D-48: energy floor and forced-end times for the 400 HP fight (were F50 / F110)
// D-45 2-3 (user): from the second try on, Cheolhwa hits 10% harder per try (stacked), cycling every five tries
// (1.00, 1.10, 1.21, 1.33, 1.46, then 1.00 again). Counter in its own key (not the save, D-06): +1 when a fight
// starts, reset to 0 on victory, so a loss, an energy-out or leaving mid-fight all count as a failed try.
const RETRY_KEY = "ashen-gw-retry";
// (pre-final cleanup: the __gwRetry.set test override removed; __gwRetry is read-only)
function retryCount() { try { return Math.max(0, parseInt(localStorage.getItem(RETRY_KEY) || "0", 10) || 0); } catch { return 0; } }
function setRetryCount(n) { try { localStorage.setItem(RETRY_KEY, String(n)); } catch { /* private mode */ } }
function gwAttempt() { return (retryCount() % 5) + 1; }
function atkMulFor(a) { return Math.pow(1.1, a - 1); }
function retryOnFightStart() { const a = gwAttempt(); setRetryCount(retryCount() + 1); return a; }
function retryOnWin() { setRetryCount(0); }
window.__gwRetry = { get: gwAttempt, count: retryCount }; // read-only (final review evidence)
// D-45-2 (user): a head hit by a singijeon volley is stunned. Council numbers (D-49): 2.5 s, the big head 2.0 s;
// no stacking while stunned, then STUN_IMMUNE s of immunity so volleys every 15 s can never chain into a lock.
// EV-CM: what the cameos may know of the fight
const _ch = new V3();
const cameoApi = {
  get clock() { return E.clock; }, get F() { return E.F; }, get fight() { return E.st === "s5"; }, get pre() { return !!E.pre; }, get atk() { return E.atk; },
  get show() { return E.st !== "idle" && E.st !== "out" && E.st !== "s3"; },
  play: (n, v, r) => play(n, v, r), voiceGain: VOICE_GAIN, bubble: (t, getPos, d) => bubble(t, getPos, d),
  L: (x, y, z, v) => L(x, y, z, v), groundL: (x, z) => ground(O.x + x, O.z + z),
  headPos: (i, v) => headWorld(S3.w.heads[i], v), aliveHead: () => { const i = [1, 0, 2].find((j) => !S3.w.heads[j].down); return i == null ? null : i; },
  quiet: () => E.clock > vo.until + 0.3 && E.clock > vo.subUntil - 0.5,
};
const STUN = 2.5, STUN_BIG = 2.0, STUN_IMMUNE = 4.0;
function stunHead(h) {
  if (h.down || h.stun > 0 || (h.stunImm && E.clock < h.stunImm)) return false;
  h.stun = h.id === "big" ? STUN_BIG : STUN;
  if (E.atk && (E.atk.head === h || (E.atk.type === "ash" && h.id === "big"))) cancelAttack();
  // stun read: a dull knock and a low daze groan (placeholder until the audio lane makes gw_stun)
  sfx("hit", 0.55, 0.55); sfx(["roar_b", "roar_a", "roar_c"][S3.w.heads.indexOf(h)], 0.25, 0.7);
  burst(headWorld(h, _a).add(_b.set(0, 2.5, 0)), 10, { speed: 5, life: 0.6, s0: 0.5, s1: 0.1 });
  (E.stunLog = E.stunLog || []).push({ head: h.name, start: +E.F.toFixed(2) });
  return true;
}
// D-45: the last head down kills the beast. Placeholder victory beat until EV-W: blast, roar, the beast sinks, white, home.
// EV-P2 (d): the death sequence D0-D8 of DESIGN_ADD 3A.2 with the V2 cameras of 3A.3, on temporary sounds until the
// asset lane delivers gw_head_crack / gw_roar_death / gw_ash_rise (gw_body_fall and gw_battle_metal_cut are wired).
// After D8.0 the old white-out takes over until EV-W builds the victory scene (section 4).
function startWin(game) {
  if (E.st !== "s5") return;
  clearMM();
  retryOnWin(); // D-45 2-3
  E.st = "s8"; E.W = 0; E.won = true; E.fightLen = E.F; E.fEndClock = E.clock; E.winCue = {};
  E.winAttempt = E.attempt || gwAttempt(); E.firstWin = !game.state.flags.gwVictory; E.skipHold = 0; E.wSkipped = false; E.wSkip16 = false; // EV-W2: the full reward card only the first time
  Object.assign(E, { wDrift: null, wFrom: null, wLanded: false, reward: null, circle: null, card: null, wPortal: null, suckAt: null, wSuck: null, wSuckFrom: null, victory: null, wFade: 0 });
  for (const m of S3.missiles) { m.alive = false; m.g.visible = false; }
  romanLog("lastHead", { attempt: E.winAttempt, first: E.firstWin });
  sootStop(0.05); // the kill cuts Soot too
  // D1: every sound stops at once - the metal falls to 0 inside 20 ms under its own cut (D-73)
  if (A.metal) { A.metal.stop(0.02); A.metal = null; } if (A.metalIn) { A.metalIn.stop(0.02); A.metalIn = null; }
  play("bgm_battle_metal_cut", 0.75, 1, { music: true });
  D.hud.classList.add("off");
  cancelAttack();
  for (const b of S3.blobs) { b.alive = false; b.g.visible = false; }
  H.misQ = []; H.holdT = 0; H.vel.set(0, 0, 0);
  const lh = E.lastHead || S3.w.heads[1]; headWorld(lh, _a);
  // r2: smaller - D0.1 frame was +21 % over the fight average; close-out: scaled down further near the head (melee win at ~8 m was 1.33x)
  explode(_a, 0.7 * clamp((_a.distanceTo(H.pos) - 6) / 24, 0.25, 1));
  // D1 flash: two frames, grey at 50 % (photosensitivity cap, 3A.2); no big white glow at the head
  D.white.style.transition = "none"; D.white.style.background = "#808080"; D.white.style.opacity = 0.5; setTimeout(() => { D.white.style.opacity = 0; }, 34);
  if (A.buf.gw_head_crack) play("gw_head_crack", 1.0); else sfx("explosion", 1.0, 0.6); // AU-DS gw_head_crack (old placeholder if missing)
  game.hitstop(0.25); game.letterbox(true); D.ret.classList.add("off");
}
const WIN_LOG = []; window.__winLog = WIN_LOG;
function winCue(id, W, fn) { if (E.W >= W && !E.winCue[id]) { E.winCue[id] = 1; WIN_LOG.push({ id, W: +E.W.toFixed(2) }); fn(); } }
const SKIP_TO8 = ["cam1", "roar", "cam2", "grab2", "rumble", "fall", "cam3"], SKIP_TO16 = ["w86", "w10"];
// D-157 (3): a won fight seen again may be skipped like V1/V3 - hold attack 0.6 s: through the death to W8.0, through the landing and cheer to W16.0
function winSkip(to) {
  sootStop(0.05);
  if (E.rumbleWin) { E.rumbleWin.stop(0.1); E.rumbleWin = null; }
  for (const id of to >= 16 ? SKIP_TO16 : SKIP_TO8) if (!E.winCue[id]) { E.winCue[id] = 1; WIN_LOG.push({ id, W: +E.W.toFixed(2), skipped: true }); }
  E.slowT = 0; E.winLift = null;
  if (to < 16) { S3.w.root.position.y = -35; E.wDrift = null; }
  romanLog("winSkip", { from: +E.W.toFixed(2), to });
  E.W = to >= 16 ? 15.8 - 1e-4 : to - 1e-4; E.wSkipped = true; E.wSkip16 = to >= 16; // to W16 lands on the low reward shot (W15.8) so the camera settles first
}
function stepWin(game, dt) {
  if (!E.firstWin && E.W > 0.4 && E.W < 16) {
    if (input.keys.has("attack") || E.mouseHeld) E.skipHold = (E.skipHold || 0) + dt; else E.skipHold = 0;
    if (E.skipHold > 0.6) { E.skipHold = 0; winSkip(E.W < 8 ? 8.0 : 16.0); }
  }
  E.W += dt;
  const W = E.W, w = S3.w, lh = E.lastHead || w.heads[1];
  if (E.winLift) { E.winLift.t += dt; H.pos.lerpVectors(E.winLift.from, E.winLift.to, ease(Math.min(1, E.winLift.t / 0.8))); }
  poseArmor(dt, { fly: !E.wLanded }); // input is locked: the armour hangs where it was (until it lands, EV-W2 W11.7)
  // D0.35: first person blinks out to the watching spot (3A.3); third person cuts there too
  winCue("cam1", 0.35, () => {
    D.white.style.background = "#000"; D.white.style.transition = "opacity 0.12s"; D.white.style.opacity = 1;
    setTimeout(() => { D.white.style.opacity = 0; }, 130);
    E.slowT = 1.05; E.slowK = 0.5; // 0.5x D0.35-1.4
    E.fovWant = 50;
    L(-6, 4, 22, _a); L(0, 44, MZ + 4, _b); CAM.pos.copy(_a); CAM.look.copy(_b); shot(_a.clone(), _b.clone(), 0);
  });
  // D0.35-2.2: the fallen heads twitch once each (big -> spike), the last head throws its head back in a silent roar
  for (const h of w.heads) {
    let want = 1;
    if (h === lh) { want = W < 2.2 ? 0.15 : 1; h.extraPitch = W > 0.35 && W < 2.2 ? -0.9 * ease(clamp((W - 0.35) / 0.4, 0, 1)) : h.extraPitch * 0.95; h.jaw.rotation.x = W > 0.5 && W < 2.2 ? 0.75 : 0.1; }
    else if ((h.id === "big" && W > 0.6 && W < 0.9) || (h.id !== "big" && W > 0.9 && W < 1.2)) want = 0.55;
    h.droop += (want - h.droop) * (1 - Math.exp(-dt * (W > 3.6 ? 2 : 6)));
  }
  winCue("roar", 1.4, () => { if (A.buf.gw_roar_death) play("gw_roar_death", 0.9); else { sfx("roar_a", 0.9, 0.7); sfx("roar_b", 0.6, 0.62); sfx("roar_c", 0.5, 0.75); } }); // AU-DS gw_roar_death
  // D2.2: over the hero's shoulder (3A.3 air-to-air), the hands let go of the wall
  winCue("cam2", 2.2, () => {
    E.fovWant = 0;
    // D-89 close-out: the hero stays in frame (body inside, near the left third). Out to 12 m from the body first if closer (0.8 s);
    // the camera looks at a point 0.7 of the way toward the beast from the hero
    // "the body" counts the heads too: in the melee win the hero ended 20 m from the trunk but inside the horns
    L(0, 30, MZ, _d); _b.subVectors(H.pos, _d).setY(0).normalize();
    const near = (p) => Math.min(Math.hypot(p.x - _d.x, p.z - _d.z), ...w.heads.map((h) => headWorld(h, _hp).distanceTo(p) - 6)); // heads: 12 m from the snout (front ~6 m, D-86)
    const to = H.pos.clone(); for (let i = 0; i < 40 && near(to) < 12; i++) to.addScaledVector(_b, 1);
    E.winLift = to.distanceTo(H.pos) > 0.01 ? { from: H.pos.clone(), to: to.clone(), t: 0 } : null;
    const look = _d.clone().lerp(to, 0.3); look.y = to.y - 0.5; // level with the hero so his whole body stays in frame whatever height he ended at
    _a.copy(to).addScaledVector(_b, 7).add(_c.set(_b.z * 2.0, 2.2, -_b.x * 2.0));
    shot(_a.clone(), look, 0.8);
    for (const a of w.arms) { a.state = "let"; a.t = 0; }
    sfx("handgrab", 0.7, 0.7); E.rumbleWin = play("rumble", 1.0, 1); /* AU-4b x2.5 */
  });
  winCue("grab2", 2.5, () => sfx("handgrab", 0.6, 0.65));
  winCue("rumble", 3.0, () => { if (E.rumbleWin) E.rumbleWin.ramp(2.0, 1.0); /* AU-4b */ });
  if (W > 2.2 && W < 3.6) game.shake(0.03, 0.1);
  // D3.6-6.6: the body sinks behind the gate roof, ease-in 3 s (weight); D6.0 it lands
  if (W >= 3.6) S3.w.root.position.y = lerp(0, -35, Math.pow(clamp((W - 3.6) / 3.0, 0, 1), 2));
  winCue("fall", 6.0, () => { sfx("body_fall", 1.0); game.shake(0.12, 0.5); if (E.rumbleWin) { E.rumbleWin.stop(1.5); E.rumbleWin = null; }
    for (let i = 0; i < 60; i++) { L(rnd(-30, 30), rnd(2, 10), MZ + rnd(-10, 14), _a); S3.smoke.spawn(_a.x, _a.y, _a.z, rnd(-3, 3), rnd(1, 4), rnd(-3, 3), 2, 5, 12, 0.55, 0.52, 0.5, 0.8, -0.3, 0.6); } });
  // D6.4-7.6: tilt up to the ash column rising into an empty sky
  winCue("cam3", 6.4, () => { L(0, 50, MZ, _d); shot(CAM.pos.clone(), _d.clone(), 1.2); if (A.buf.gw_ash_rise) play("gw_ash_rise", 0.6); else sfx("jet", 0.35, 0.45); }); // AU-DS gw_ash_rise
  if (W > 6.0 && W < 7.8) for (let i = 0; i < 4; i++) { L(rnd(-10, 10), rnd(0, 24), MZ + rnd(-6, 6), _a); S3.smoke.spawn(_a.x, _a.y, _a.z, rnd(-2, 2), rnd(8, 14), rnd(-2, 2), 3, 6, 20, 0.42, 0.4, 0.38, 0.8, 1.5, 0.3); } // EV-W2 r2 (D-157): the ash column fills a third of the frame
  if (W < 8.0) { poseWyrm(dt, _a.copy(H.pos)); poseArms(dt); } else S3.w.root.visible = false; // gone to ash on the W8 cut
  // ---- EV-W2: the victory scene W6.4-24 (DESIGN_ADD 4.2 in third person, D-101 / D-153; same cue sheet as V1/V3 4.1)
  // W6.4-8.0 the hero drifts to the watching spot on the gate axis (x 0, 35 m in front of the chest, 18 m up), facing the gate
  if (W >= 6.4 && W < 8.0) { if (!E.wDrift) { E.wDrift = H.pos.clone(); E.winLift = null; } L(0, 18, MZ + 35, _a); H.pos.lerpVectors(E.wDrift, _a, ease((W - 6.4) / 1.6)); H.yaw = Math.PI; }
  // W8.0 cut: over the hero's shoulder 4 m, tilted up to the empty sky and the falling ash (pulled in if it would sit in the gate)
  winCue("w8", 8.0, () => {
    E.fovWant = 0; L(0, 18, MZ + 35, H.pos); H.yaw = Math.PI;
    S3.w.root.visible = false; for (const a of S3.w.arms) for (const m of [a.up, a.fore, a.elbow, a.hand.g]) m.visible = false; // gone to ash (hidden on the cut)
    _a.copy(H.pos).add(_b.set(1.0, 0.9, 3.4)); _d.copy(H.pos).add(_c.set(-0.6, 5.5, -10));
    shot(_a.clone(), _d.clone(), 0);
  });
  if (W > 6.4 && W < 12.5 && Math.random() < (W < 8 ? 0.5 : 1)) { L(rnd(-30, 30), rnd(20, 45), MZ + rnd(10, 45), _a); S3.smoke.spawn(_a.x, _a.y, _a.z, rnd(-0.5, 0.5), rnd(-2.5, -1.2), rnd(-0.5, 0.5), 3, 0.6, 0.3, 0.6, 0.58, 0.55, 0.7, -0.4, 0); } // ash rain
  // W8.6 Soot's about-face for the attempt that won (EV-S)
  winCue("w86", 8.6, () => { ai(0, { kind: "win" }); romanLog("W8.6 win line", { attempt: E.winAttempt, file: "gw_ai_win_" + E.winAttempt }); });
  winCue("w10", 10.0, () => sfx("jing", 0.6)); // the dropped jing picked up and struck, off screen
  // W10.5 the troupe comes back to its semicircle (2.0 s), the hero comes down in its gap (1.2 s); a low frontal shot on the gate axis
  winCue("w105", 10.5, () => {
    sfx("jet", 0.4, 0.8);
    E.wFrom = H.pos.clone();
    for (const m of S3.mus) {
      m.state = "back"; m.h.root.visible = true; m.v = 0; m.drop = null;
      if (m.kind === "jing" && m.inst.parent !== m.h.armL.userData.hand) { m.inst.removeFromParent(); m.h.armL.userData.hand.add(m.inst); m.inst.position.set(0, -0.1, 0.32); m.inst.rotation.set(0, 0, 0); }
      const s = m.home[0] < 0 ? -1 : 1; m.from = new V3(O.x + m.home[0] + s * 14, 0, O.z + m.home[1] + 6); m.to = L(m.home[0], 0, m.home[1], new V3());
    }
    CM.comeBack(cameoApi);
    L(0, 1.5, 0.5, _a); L(0, 2.0, -8, _d); shot(_a.clone(), _d.clone(), 0);
    romanLog("W10.5 troupe back");
  });
  if (W >= 10.5 && W < 11.7) { L(0, 0, -6.5, _a); _a.y = ground(_a.x, _a.z); const k = ease((W - 10.5) / 1.2); H.pos.lerpVectors(E.wFrom, _a, k); H.yaw = Math.PI + Math.PI * k; }
  for (const m of S3.mus) if (m.state === "back") {
    const k = clamp((W - 10.5) / 2.0, 0, 1), e = ease(k);
    m.h.root.position.lerpVectors(m.from, m.to, e); m.h.root.position.y = ground(m.h.root.position.x, m.h.root.position.z);
    m.h.root.rotation.y = Math.atan2(m.to.x - m.from.x, m.to.z - m.from.z);
    m.h.phase = (m.h.phase || 0) + dt * 11; const sw = Math.sin(m.h.phase);
    m.h.legL.rotation.set(-sw * 0.7, 0, 0); m.h.legR.rotation.set(sw * 0.7, 0, 0);
    if (k >= 1) { m.state = "play"; m.h.root.rotation.set(0, Math.atan2(-m.home[0] * 0.5, 12), 0); }
  }
  winCue("w117", 11.7, () => { L(0, 0, -6.5, H.pos); H.pos.y = ground(H.pos.x, H.pos.z); H.yaw = 0; E.wLanded = true; sfx("armor_lock", 0.4, 0.6); game.shake(0.05, 0.2); });
  // W13 the cheer: the troupe strikes up, the victory piece (M4)
  winCue("w13", 13.0, () => {
    play("gw_sm_eolssigu", VOICE_GAIN, 1, { voice: true }); play("gw_crowd_cheer", 0.6);
    E.victory = play("gw_victory", 0.75, 1, { music: true }); (window.__musLog = window.__musLog || []).push({ v: 2, play: "gw_victory", W: +E.W.toFixed(2), missing: !A.buf.gw_victory });
    CM.cheer(cameoApi); romanLog("W13 cheer");
  });
  // W16 the reward: the shoulder pods' four missiles come out, hover, lose their way, and dive into the left palm (D-34)
  const RISE = 3.0; // m above the shoulders (r2: inside the low camera's frame with the hero, D-157 (5))
  const full = E.firstWin, pop = full ? 16.4 : 16.2, dive = full ? 16.9 : 16.45, circ = full ? 17.1 : 16.65;
  // D-157 (5): W15.8-17.1 a low camera (1.0 m up, 5.2 m out) looking up past the hero to the sky, so the four missiles stay in frame;
  // back to the gate shot in 0.5 s before the card at W17.6
  winCue("wlow", 15.8, () => { L(0.4, 1.0, -6.5 + 5.2, _a); L(0, 2.4, -6.5, _d); shot(_a.clone(), _d.clone(), E.wSkip16 ? 0 : 0.5); }); // a skip lands here with no blend (D-158)
  winCue("wback", 17.1, () => { L(0, 1.5, 0.5, _a); L(0, 2.0, -8, _d); shot(_a.clone(), _d.clone(), 0.5); });
  winCue("w16", 16.0, () => {
    E.reward = { full, ms: [] };
    for (let i = 0; i < 4; i++) {
      const m = S3.missiles.find((k) => !k.alive && !E.reward.ms.includes(k)); if (!m) break;
      S3.armor.torso.getWorldPosition(m.pos); m.pos.x += (i - 1.5) * 0.35; m.pos.y += 0.9; m.home = m.pos.clone(); m.g.visible = true; m.reward = true; E.reward.ms.push(m);
      play("gw_armor_lock2", 0.4, 1 + 0.05 * i, { delay: 0.1 * i });
    }
  });
  winCue("wpop", pop, () => { for (let i = 0; i < 4; i++) play("missile", 0.4, rnd(0.97, 1.03), { delay: 0.06 * i }); });
  if (full) winCue("wpop2", 16.6, () => { const h = play("summon_pop", 0.3, 0.8); if (h) h.stop(0.15); });
  winCue("wdive", dive, () => play("cheol_swallow", 0.8));
  winCue("wcirc", circ, () => { play("summon_circle", 0.6); E.circle = W; });
  if (E.reward) {
    const palm = S3.armor.armL.userData.palm.getWorldPosition(_c);
    E.reward.ms.forEach((m, i) => {
      if (W < pop) { m.pos.copy(m.home).y += RISE * ease((W - 16) / (pop - 16)); m.g.lookAt(_d.copy(m.pos).add(UP)); }
      else if (W < dive) { m.pos.copy(m.home); m.pos.y += RISE + Math.sin((W + i) * 9) * 0.15; m.pos.x += Math.sin((W + i * 1.7) * 5) * 0.25; m.g.rotation.z += dt * 6; }
      else if (W < circ) { const k = clamp((W - dive) / (circ - dive), 0, 1); _d.copy(m.home); _d.y += RISE; m.pos.lerpVectors(_d, palm, k * k); m.g.lookAt(palm); }
      else if (m.g.visible) { m.g.visible = false; m.reward = false; burst(palm, 6, { speed: 3, life: 0.3, s0: 0.3, s1: 0.05, col: [1, 0.55, 0.15] }); }
      m.g.position.copy(m.pos);
    });
  }
  // the left arm lifts the palm to chest height, the head bows (W16-17.6), and a summon circle decal under it for 0.5 s
  if (E.wLanded) { const lift = W >= 16 && W < 17.8 ? ease(Math.min((W - 16) / 0.3, (17.8 - W) / 0.3)) : 0; S3.armor.armL.rotation.x = -1.2 * lift; S3.armor.armL.userData.elbow.rotation.x = -0.3 * lift; S3.armor.head.rotation.x = 0.4 * lift; }
  if (E.circle != null) {
    const a = W - E.circle, dec = S3.summonDecal || (S3.summonDecal = makeDecal());
    dec.visible = a < 0.5; if (dec.visible) { S3.armor.armL.userData.palm.getWorldPosition(_a); dec.position.set(_a.x, ground(_a.x, _a.z) + 0.04, _a.z); dec.material.opacity = 0.9 * (1 - a / 0.5); dec.scale.setScalar(0.6 + 0.4 * ease(a / 0.2)); }
  }
  winCue("w173", 17.3, () => ai(16));
  // W17.6 the reward card (first win) or one line; the music dips 3 dB under it (DOM card, same as V1/V3)
  winCue("w176", 17.6, () => { play("gw_reward_sting", 0.8); sfx("flash", 0.5); if (E.victory) E.victory.ramp(0.75 * 0.71, 0.05); E.card = { t0: W, full }; });
  winCue("w179", 17.9, () => { if (E.victory) E.victory.ramp(0.75, 0.3); });
  drawCard();
  // W21.5 the portal: Soot's bill first, then the pull (18 must finish before it)
  winCue("w215", 21.5, () => {
    ai(18); sfx("portal", 0.9);
    const pt = S3.portal; pt.g.position.copy(H.pos).add(_a.set(2.2, 1.6, 1.0)); pt.g.lookAt(CAM.pos); pt.g.visible = true; pt.g.scale.setScalar(0.01);
    E.wPortal = W; E.suckAt = Math.max(22.8, W + Math.max(0, vo.until - E.clock) + 0.2);
  });
  if (E.wPortal != null) {
    const pt = S3.portal, r = 2.2 * easeOut((W - E.wPortal) / 0.6) * (E.wSuck != null ? Math.max(0, 1 - (W - E.wSuck - 1.0) / 0.4) : 1);
    pt.u.time.value += dt; pt.g.scale.setScalar(Math.max(0.01, r)); pt.rings[0].rotation.z += dt * 1.5; pt.rings[1].rotation.z -= dt * 2.2; pt.bands.forEach((b, i) => { b.rotation.z += dt * (3 + i); });
  }
  if (E.suckAt && W >= E.suckAt && E.wSuck == null) { E.wSuck = W; E.wSuckFrom = H.pos.clone(); if (E.victory) { E.victory.stop(1.2); E.victory = null; } romanLog("W suck", { at: +W.toFixed(2) }); }
  if (E.wSuck != null) {
    const a = W - E.wSuck, s = ease(a / 1.0);
    H.pos.lerpVectors(E.wSuckFrom, S3.portal.g.position, s); H.scale = Math.max(0, lerp(1, 0.2, s)); if (a > 1.0) H.scale = 0;
    if (a > 0.6 && !E.wFade) { E.wFade = 1; D.white.style.background = "#fff"; D.white.style.transition = "opacity 0.6s"; D.white.style.opacity = 1; }
    if (a > 1.25 && E.st === "s8") { endEvent(game); return; }
  }
  updateHud();
}
function makeDecal() {
  // the summon circle: a blood-red ring, four glowing grate bars, additive (DESIGN_ADD 5.3 V2)
  const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d");
  x.strokeStyle = "#c0281e"; x.lineWidth = 7; x.beginPath(); x.arc(64, 64, 56, 0, Math.PI * 2); x.stroke();
  x.fillStyle = "#ff8a2a"; for (let i = 0; i < 4; i++) x.fillRect(34 + i * 17, 36, 8, 56);
  x.fillStyle = "#d8d0c8"; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; x.fillRect(64 + Math.cos(a) * 56 - 3, 64 + Math.sin(a) * 56 - 3, 6, 6); }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  m.rotation.x = -Math.PI / 2; m.visible = false; R.scene.add(m); return m;
}
// W10b: the reward card (DOM over the 3D view): first win = the full card, later wins one line on the same dark band (D-152 4)
function drawCard() {
  const c = E.card, a = c ? E.W - c.t0 : -1, on = !!c && a >= 0 && a <= 3.9 && E.st === "s8";
  if (!D.card) { D.card = document.createElement("div"); D.card.id = "gw-card"; $("wrap").appendChild(D.card); }
  D.card.style.display = on ? "" : "none";
  if (!on) return;
  const k = ease(a / 0.3), fade = Math.min(1, (3.9 - a) / 0.4);
  const devl = input.last === "pad" ? "RT" : input.last === "touch" ? "鐵 버튼" : "L"; // UI-CH D-160
  const html = c.full
    ? `<div class="band"><div class="t" style="transform:scale(${(0.8 + 0.2 * k).toFixed(3)})">철화 소환(鐵火召喚)</div><div class="s">갑주의 미사일 넷이 손바닥에 새겨졌다. 부르면 온다.</div><div class="k">${devl} — 소환진에서 철화 미사일 넷을 부른다</div></div>`
    : `<div class="band one">손바닥의 소환진이 다시 한 번 달아올랐다.</div>`;
  if (D.card._h !== html) { D.card._h = html; D.card.innerHTML = html; }
  D.card.style.opacity = String(fade);
}
// ---- the hwacha: singijeon volleys at F12, 27, 42 ... (15 s apart), the second cart 0.4 s after the first
const VOLLEYS = [12, 27, 42, 57, 72, 87, 102, 117, 132, 147]; // D-48: the longer fight keeps its volleys to the end
function stepHwacha(dt) {
  const F = E.F;
  const v = VOLLEYS[E.volley];
  if (v != null) {
    if (F >= v - 1.5 && !E.toldVolley) {
      E.toldVolley = true;
      plazaRefs.guards.forEach((g, i) => bubble("쏴라!", () => g.getWorldPosition(_hp).add(_c.set(0, 3.1, 0)), 1.6 + i * 0.1));
    }
    if (E.toldVolley && F < v) for (const c of S3.carts) { c.rack.localToWorld(_a.set(rnd(-0.6, 0.6), rnd(0.1, 1.0), 0.3)); S3.glow.spawn(_a.x, _a.y, _a.z, rnd(-0.5, 0.5), rnd(1, 2.5), rnd(-0.5, 0.5), 0.4, 0.15, 0.03, 1, 0.8, 0.3, 1, 3, 0); }
    if (F >= v) {
      E.volley++; E.toldVolley = false;
      S3.carts.forEach((c, ci) => { c.fire = { at: F + ci * 0.4, n: 0, hits: 0 }; });
      if (E.volley >= 2) ai(47);
    }
  }
  S3.carts.forEach((c, ci) => {
    const f = c.fire; if (!f) return;
    if (f.n === 0 && F >= f.at) sfx("singijeon", 0.9, rnd(0.97, 1.03));
    while (f.n < 24 && F >= f.at + f.n * 0.05) {
      const ar = S3.arrows.find((k) => !k.alive); if (!ar) break;
      const idx = Math.floor(Math.random() * c.muzzles.length);
      c.rack.localToWorld(ar.p0.copy(c.muzzles[idx]));
      const live = alive();
      if (live.length && Math.random() < 0.6) headWorld(live[Math.floor(Math.random() * live.length)], _a).add(_b.set(rnd(-3, 3), rnd(-3, 2), rnd(-2, 2)));
      else L(rnd(-14, 14), rnd(26, 46), MZ + 8, _a);
      ar.T = rnd(1.2, 1.8); const g = 18;
      ar.v0.subVectors(_a, ar.p0).multiplyScalar(1 / ar.T); ar.v0.y += 0.5 * g * ar.T;
      ar.t = 0; ar.alive = true; ar.g.visible = true; ar.cart = ci; ar.grav = g;
      f.n++;
      for (const k of c.loaded) k.count = Math.max(0, 70 - Math.round(f.n * 70 / 24));
    }
    if (f.n >= 24 && F > f.at + 6) { for (const k of c.loaded) k.count = 70; c.fire = null; }
  });
  for (const ar of S3.arrows) {
    if (!ar.alive) continue;
    ar.t += dt;
    const t = ar.t;
    _a.copy(ar.p0).addScaledVector(ar.v0, t); _a.y -= 0.5 * ar.grav * t * t;
    _b.copy(ar.v0); _b.y -= ar.grav * t;
    ar.g.position.copy(_a); ar.g.lookAt(_c.copy(_a).add(_b));
    S3.smoke.spawn(_a.x, _a.y, _a.z, rnd(-0.2, 0.2), rnd(0, 0.4), rnd(-0.2, 0.2), 1.5, 0.35, 1.8, 0.82, 0.8, 0.76, 0.55, -0.2, 0.6);
    if (t >= ar.T) {
      ar.alive = false; ar.g.visible = false;
      flashAt(_a, 1.4, 0.18); burst(_a, 8, { speed: 8, life: 0.5, s0: 0.6, s1: 0.1 });
      A.bursts = (A.bursts || []).filter((t) => t > E.clock); if (A.bursts.length < 2) { const h = sfx("singijeon_burst", 0.6, rnd(0.97, 1.03), 0.6); if (h) A.bursts.push(E.clock + h.dur); } // AU-4b: 0.6, at most 2 at once
      const c = S3.carts[ar.cart];
      if (c.fire) {
        c.fire.hits++;
        if (c.fire.hits === 8) {
          for (const h of alive()) { hurtHead(h, 6, null); stunHead(h); } // two carts: 12 per head for each volley; D-45-2 stun
          // the volley breaks whatever the beast was winding up
          if (E.atk && E.atk.t < E.atk.tell) { cancelAttack(); c.fire.broke = true; }
          E.stunT = 1.5;
          if (E.volleyLine === E.volley) { /* the other cart already spoke for this volley */ } else if ((E.volleyLine = E.volley) && c.fire.broke) ai(49); else if (!vo.said[5]) ai(5); else if (E.volley - 1 >= 3) ai(50); else if (E.volley - 1 >= 1) ai(48); // 6.7 volley lines
        }
      }
    }
  }
}
function updateHud() {
  const e = clamp(H.energy, 0, 100);
  D.bar.style.width = e + "%";
  D.en.classList.toggle("low", e <= 30);
  // D-62: show what the automatic weapons just did
  const cue = E.autoCue && E.clock - E.autoCue.t < 0.9 ? E.autoCue.txt : E.flareCue && E.clock - E.flareCue < 0.8 ? "플레어" : E.misCue && E.clock - E.misCue < 0.8 ? "자동 미사일" : "";
  D.mis.textContent = cue ? "▶ " + cue : H.misCD > 0 ? `미사일 재장전 ${H.misCD.toFixed(1)}초` : "미사일 준비";
  S3.w.heads.forEach((h, i) => { const el = D.heads[i]; el.classList.toggle("down", h.down); el.classList.toggle("lock", H.lock === i && !h.down); el.classList.toggle("stun", h.stun > 0 && !h.down); el.querySelector("i").style.width = (Math.max(0, h.hp) / HEAD_HP) * 100 + "%"; });
  D.red.style.opacity = e <= 10 && E.st === "s5" ? 0.6 + 0.3 * Math.sin(E.clock * 6) : 0;
}
function updateSub() {
  const on = !!vo.sub && E.clock < vo.subUntil && E.st !== "s3";
  D.sub.classList.toggle("show", !!on);
  D.por.classList.toggle("talk", E.clock < vo.until);
  if (on && D.subP._t !== vo.sub.ko) { D.subP._t = vo.sub.ko; D.subP.textContent = vo.sub.ko; }
}
function controlsText() { // UI-CH D-160 1.4: by the last-used device
  return input.last === "pad" ? "왼스틱 비행 · RT/LT 상승/하강 · A 기관포 · 대포·미사일·플레어 자동 · B 부스트 · LB/RB 대상"
    : input.last === "touch" ? "왼쪽 스틱 비행 · 「기관포」 · 대포·미사일·플레어 자동 · 「부스트」 · ◎ 대상 바꾸기"
    : "WASD 비행 · R/C 상승/하강 · J/Space/클릭 기관포 · 대포·미사일·플레어 자동 · Shift 부스트 · Q 대상 바꾸기";
}
// UI-CH D-160: the touch 「기관포」 button can be held; the touch buttons take fight names while flying
let touchDown = false;
(function initTouchHeld() {
  const tb = document.querySelector('#touch button[data-a="attack"]');
  if (!tb) return;
  tb.addEventListener("pointerdown", () => { touchDown = true; });
  for (const n of ["pointerup", "pointercancel", "pointerleave"]) tb.addEventListener(n, () => { touchDown = false; });
  addEventListener("blur", () => { touchDown = false; });
})();
const TOUCH_FIGHT = { roll: "부스트", attack: "기관포" };
let touchFight = false;
function touchLabels(on) {
  if (on === touchFight) return;
  touchFight = on;
  for (const [a, label] of Object.entries(TOUCH_FIGHT)) {
    const b = document.querySelector(`#touch button[data-a="${a}"]`);
    if (!b) continue;
    if (on && b.dataset.gwOld == null) { b.dataset.gwOld = b.textContent; b.textContent = label; }
    if (!on && b.dataset.gwOld != null) { b.textContent = b.dataset.gwOld; delete b.dataset.gwOld; }
  }
}
function stepFlight(game, dt, combat) {
  const pad = padState();
  const mv = input.move;
  const yaw = E.fly.yaw;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const wx = fx * mv.y + rx * mv.x, wz = fz * mv.y + rz * mv.x;
  let up = (E.keys.has("KeyR") ? 1 : 0) - (E.keys.has("KeyC") ? 1 : 0) + (pad.rt > 0.15 ? pad.rt : 0) - (pad.lt > 0.15 ? pad.lt : 0);
  up = clamp(up, -1, 1);
  const spd = 15;
  _a.set(wx * spd, up * 11, wz * spd);
  const hd = lockHead();
  if (!up && hd) { headWorld(hd, _b); const want = clamp(H.pos.y, _b.y - 4, _b.y + 4); _a.y = (want - H.pos.y) * 0.6; }
  H.vel.lerp(_a, 1 - Math.exp(-dt * 5));
  // boost: a short dash, 0.35 s invulnerable
  H.boostCD -= dt;
  if (combat && wasPressed("roll") && H.boostCD <= 0) {
    if (Math.hypot(wx, wz) > 0.1) H.boostDir.set(wx, up * 0.6, wz).normalize(); else H.boostDir.set(fx, up * 0.6, fz).normalize();
    H.boostT = 0.3; H.inv = Math.max(H.inv, 0.35); H.boostCD = 0.8; spend(2);
    const j = play("jet", 0.6, 1.2); if (j) j.stop(0.5);
    E.boostAt = E.clock; E.boosts = (E.boosts || []).filter((t) => E.clock - t < 5); E.boosts.push(E.clock);
    if (E.boosts.length >= 4 && !E.pre) ai(42); // 6.7: four boosts inside 5 s
    E.noAtk = 0;
  }
  H.boostT -= dt;
  _b.copy(H.vel).multiplyScalar(dt);
  if (H.boostT > 0) _b.addScaledVector(H.boostDir, 34 * dt);
  if (H.knockT > 0) { H.knockT -= dt; _b.addScaledVector(H.knock, dt * (H.knockT / 0.4)); }
  H.pos.add(_b);
  H.pos.x = clamp(H.pos.x, O.x + BOUND.x0, O.x + BOUND.x1); H.pos.z = clamp(H.pos.z, O.z + BOUND.z0, O.z + BOUND.z1);
  H.pos.y = clamp(H.pos.y, Math.max(BOUND.y0, ground(H.pos.x, H.pos.z) + 1), BOUND.y1);
  // face the locked head (or the view)
  let wantYaw = Math.atan2(fx, fz);
  if (hd) { headWorld(hd, _b); wantYaw = Math.atan2(_b.x - H.pos.x, _b.z - H.pos.z); } // EV-P2: in first person the body follows the view
  let dy = wantYaw - H.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); H.yaw += dy * (1 - Math.exp(-dt * 8));
  if (combat && wasPressed("lock")) { const n = S3.w.heads.length; for (let i = 1; i <= n; i++) { const j = (H.lock + i) % n; if (!S3.w.heads[j].down) { H.lock = j; break; } } E.lookIdle = 1; }
  // palm beams: hold to fire, hold 1.2 s and release for a charged beam
  let aimPitch = 0, charge = 0;
  if (hd) { headWorld(hd, _b); aimPitch = Math.atan2(_b.y - H.pos.y - 1.3, Math.hypot(_b.x - H.pos.x, _b.z - H.pos.z)); }
  if (combat) {
    const hold = input.keys.has("attack") || !!pad.b[0] || E.mouseHeld || touchDown; // UI-CH D-160: the touch 「기관포」 button can be held
    H.fireCD -= dt;
    if ((hold || wasPressed("attack")) && H.fireCD <= 0 && !E.fistOn) { fireBeam(false); H.fireCD = 1 / CANNON_RATE; } // EV-P2 M1: inside 9 m the fist takes over
    if (hold) {
      H.holdT += dt;
      if (H.holdT >= 1.2) charge = Math.min(1, (H.holdT - 1.2) / 0.3 + 0.5); // (line 15 "charging" retired with the charged shot, D-61)
      else charge = H.holdT / 1.2 * 0.4;
    } else {
      // D-61: the charged shot is retired; the heavy cannon took its place
      H.holdT = 0;
    }
    H.misCD = Math.max(0, H.misCD - dt);
    if (H.misCD <= 0 && AUTO_MIS && E.F > 1 && alive().length) launchMissiles(); // D-60: the pods fire on their own when ready
    H.heavyCD = Math.max(0, (H.heavyCD || 0) - dt);
    // D-62: the heavy cannon fires on its own: to break a head's wind-up (big beat), to recoil out of a closing missile, or after HEAVY_IDLE s
    if (H.heavyCD <= 0 && AUTO_HEAVY && alive().length) {
      const k = E.atk, windup = k && k.t < k.tell && k.t > k.tell * 0.4;
      const mmNear = (S3.mm || []).some((m) => m.alive && m.mode === "chase" && m.t > 0 && m.pos.distanceTo(H.pos) < 14);
      H.heavyIdle = (H.heavyIdle || 0) + dt;
      const r = ramp();
      if ((windup && r > 0.3) || (mmNear && r > 0.55) || H.heavyIdle > lerpR(22, HEAVY_IDLE)) { H.heavyIdle = 0; fireHeavy(windup ? k.head : null, windup ? "windup" : mmNear ? "dodge" : "idle"); }
    }
  }
  H.inv = Math.max(0, H.inv - dt); H.blink = Math.max(0, H.blink - dt);
  poseArmor(dt, { fly: true, beam: combat && (H.fireCD > -0.25 || H.holdT > 0 || !!E.fistOn), aimPitch, charge });
  // keep the hero's ground record under the armor (area, light and shadows follow it)
  const p = game.player; p.x = H.pos.x; p.z = H.pos.z; p.rig.root.visible = false;
}
// D-56 (user): the battle starts when Soot's opening line has finished (+0.3 s), with the metal coming in on a crash.
// While the line plays the hero can fly and aim but nothing hurts anyone and F stays at 0. Replays may skip (hold attack 0.6 s).
const PRE_BEAT = 0.3, PRE_MAX = 12;
function preFight(game, dt) {
  const p = E.pre;
  stepFlight(game, dt, true);
  poseWyrm(dt, _a.copy(H.pos).add(_b.set(0, 1, 0))); poseArms(dt); updateHud();
  const end = (vo.n === 1 ? vo.subUntil : p.t0 + 0.5) + PRE_BEAT; // D-72: after the text has finished showing
  if (E.seen && (input.keys.has("attack") || E.mouseHeld)) p.hold = (p.hold || 0) + dt; else p.hold = 0;
  const skip = p.hold >= 0.6;
  if (!skip && E.clock < end && E.clock - p.t0 < PRE_MAX) return;
  if (skip && vo.n === 1) {
    if (vo.h) vo.h.stop(0.05); vo.h = null; vo.until = 0; vo.subUntil = 0;
    const lv = VLOG[VLOG.length - 1]; if (lv && lv.t0 + lv.dur > E.clock) { lv.dur = +Math.max(0, E.clock - lv.t0).toFixed(3); lv.cut = true; lv.cutBy = "skip"; } // D-125 1
  }
  if (A.tf) { A.tf.stop(0.02); A.tf = null; } // D-149: what was left of the event tune goes; the crash starts from silence
  E.pre = null; E.F = 0; E.f0Clock = E.clock;
  romanLog("f0", { crash: +(audio.ctx ? audio.ctx.currentTime : 0).toFixed(3), skipped: skip }); // D-149: the crash and the fight share this clock
  E.attempt = retryOnFightStart(); E.atkMul = atkMulFor(E.attempt); // D-45 2-3, counted at F0
  // D-73: gw_battle_metal - the intro bar (+crash) at F0, the 64 s loop joined on the audio clock at F0 + 1.3333 s; old gw_metal if missing
  if (A.buf.bgm_battle_metal && A.buf.bgm_battle_metal_in && audio.ctx) {
    const t0 = audio.ctx.currentTime + 0.02;
    A.metalIn = play("bgm_battle_metal_in", 0.75, 1, { music: true, when: t0 });
    A.metal = play("bgm_battle_metal", 0.75, 1, { music: true, loop: true, when: t0 + 1.3333 });
  } else { sfx("jing", 0.7, 1.25); A.metal = play("bgm_metal", 1.0, 1, { music: true, loop: true, loopStart: 11.0, loopEnd: 87.27, offset: 11.0 }); } // AU-4b + D-171 5
  Object.assign(E.preLog, { lineEnd: +(skip ? E.clock : end - PRE_BEAT).toFixed(3), f0: +E.clock.toFixed(3), music: +E.clock.toFixed(3), skipped: skip, attempt: E.attempt });
}
function stepFight(game, dt) {
  if (E.pre) { preFight(game, dt); return; }
  E.F += dt;
  const F = E.F;
  stepFlight(game, dt, true);
  povStep(dt); // EV-P2: auto side-step, fire fist
  // energy: hovering drains it, the fight ends by F120 at the latest
  spend(0.9 * dt);
  if (F >= END_T) H.energy -= 3 * dt * ENERGY_K;
  if (H.energy <= 75 && !E.warn[75]) { E.warn[75] = 1; ai(21); }
  if (H.energy <= 50 && !E.warn[50]) { E.warn[50] = 1; ai(10); }
  if (H.energy <= 30 && !E.warn[30]) { E.warn[30] = 1; sfx("lowenergy", 0.7); ai(22); }
  if (H.energy < 20 && F > 50 && !E.warn[20]) { E.warn[20] = 1; ai(23); }
  if (F >= 100 && !E.warn.f100) { E.warn.f100 = 1; ai(76); }
  if (H.energy <= 10 && !E.warn[10]) { E.warn[10] = 1; sfx("lowenergy", 0.7); setTimeout(() => sfx("lowenergy", 0.7), 450); ai(7); }
  E.noAtk += dt;
  if (E.noAtk >= 2.5 && F > 8 && F >= (E.cd[12] || 0)) { const idle = vo.said[12] >= 1 && VB("gw_ai_78") && (vo.said[78] || 0) < 2 ? 78 : 12; if ((vo.n === 12 || vo.n === 78) && E.clock < vo.until) E.cd[12] = F + 15; else if (ai(idle)) E.cd[12] = F + 15; } // D-77: 2.5 s idle, 15 s apart from when it is said, F > 8
  // the beast
  E.stunT = Math.max(0, E.stunT - dt);
  if (E.reviveT > 0) {
    E.reviveT -= dt;
    if (E.reviveT <= 0) { // the ash beast does not die: the chest bursts with embers and the heads rise again at half strength
      for (const h of S3.w.heads) { h.down = false; h.hp = 50; h.droop = 0; }
      L(0, 38, MZ + 8, _a); explode(_a, 2.5); sfx("roar_a", 0.8); sfx("explosion", 0.6);
    }
  }
  for (const h of S3.w.heads) if (h.stun > 0) { h.stun -= dt; if (h.stun <= 0) { h.stun = 0; h.stunImm = E.clock + STUN_IMMUNE; const r = (E.stunLog || []).filter((x) => x.head === h.name && x.end == null).pop(); if (r) r.end = +E.F.toFixed(2); } }
  for (const h of S3.w.heads) h.droop += ((h.down ? 1 : h.stun > 0 ? 0.3 : 0) - h.droop) * (1 - Math.exp(-dt * 3));
  if (E.atk) stepAttack(dt);
  else if (E.stunT <= 0 && F >= 3) {
    E.shockT += dt;
    E.atkCD -= dt;
    if ((E.shockQ > 0 || E.shockT >= 30) && E.atkCD <= 0.8 && alive().some((h) => !(h.stun > 0))) { E.shockQ = Math.max(0, E.shockQ - 1); E.shockT = 0; startAttack("shock"); }
    else if (E.atkCD <= 0) startAttack();
  }
  stepMissiles(dt); stepBlobs(dt); stepHwacha(dt);
  stepMM(dt);
  stepShells(dt);
  poseWyrm(dt, _a.copy(H.pos).add(_b.set(0, 1, 0)));
  poseArms(dt);
  updateHud();
  if (D.help.style.opacity !== "0" && F > 14) D.help.style.opacity = "0";
  if (H.energy <= 0) startOut(game);
}

// ---------------------------------------------------------------- S6 / S7: out of energy, the portal, home
function startOut(game) {
  clearMM();
  E.st = "s6"; E.X = 0; E.ci = 0; H.energy = 0;
  E.fightLen = E.F; E.fEndClock = E.clock;
  cancelAttack();
  for (const b of S3.blobs) { b.alive = false; b.g.visible = false; }
  H.misQ = []; H.holdT = 0;
  sfx("lowenergy", 0.7); setTimeout(() => sfx("lowenergy", 0.7), 500);
  if (A.jet) { A.jet.stop(0); A.jet = null; }
  if (A.metal) { A.metal.stop(2.0); A.metal = null; }
  D.ret.classList.add("off");
  game.letterbox(true);
  E.suck = null; E.closeT = null; E.lungeT = 0;
  E.sink = { from: H.pos.y, to: ground(H.pos.x, H.pos.z) + (H.pos.y - ground(H.pos.x, H.pos.z)) * 0.5 };
}
const CUE_X = [
  [0.6, () => ai((E.game.state.flags.gwRuns || 0) > 0 && Math.random() < 0.5 ? 71 : 8)], // 6.7: a return run hears 71 half the time
  [3.0, () => { // the portal opens in the sky beside the hero
    E.portalMode = true;
    const pt = S3.portal;
    const rx = Math.cos(E.fly.yaw), rz = -Math.sin(E.fly.yaw);
    pt.g.position.set(H.pos.x + rx * 6, H.pos.y + 1.6, H.pos.z + rz * 6);
    pt.g.lookAt(CAM.pos); pt.g.visible = true; pt.g.scale.setScalar(0.01); E.portalR = 0; E.portalOpen = 0;
    sfx("portal", 0.9);
  }],
  [4.5, () => { // pulled in; the three heads roar and lunge after it
    E.suck = { from: H.pos.clone(), t: 0 };
    sfx("roar_a", 0.5); sfx("roar_b", 0.4);
    E.lungeT = 1.2;
  }],
  [5.5, () => { E.closeT = 0; D.white.style.transition = "opacity 0.8s"; D.white.style.opacity = 1; }],
  [6.5, (g) => endEvent(g)],
];
function stepOut(game, dt) {
  E.X += dt;
  const X = E.X;
  while (E.st === "s6" && E.ci < CUE_X.length && CUE_X[E.ci][0] <= X) CUE_X[E.ci++][1](game);
  if (E.st !== "s6") return;
  // sinking, the furnace going out, the eye slit flickering twice then dark, three coughs of the jets
  const k = ease(X / 2.0);
  if (!E.suck) H.pos.y = lerp(E.sink.from, E.sink.to, k);
  setArmorGlow(Math.max(0, 1 - X / 0.8));
  const eyeOn = X < 0.25 || (X > 0.4 && X < 0.55) || (X > 0.7 && X < 0.8);
  S3.armor.eyeM.opacity = eyeOn ? 1 : 0;
  const cough = [0.3, 0.9, 1.5].some((c) => X > c && X < c + 0.15);
  if (cough && Math.random() < 0.5) { S3.armor.flames.soles[0].getWorldPosition(_a); burst(_a, 3, { smoke: true, speed: 2, life: 0.8, s0: 0.5, s1: 1.2, col: [0.3, 0.3, 0.3], alpha: 0.7, grav: 0 }); }
  // the beast stops and tilts its heads at the sight
  S3.w.heads.forEach((h, i) => { h.tilt = lerp(h.tilt, (i - 1 || 0.6) * 0.35, 1 - Math.exp(-dt * 2)); h.extraPitch *= 0.95; });
  if (E.lungeT > 0) { E.lungeT -= dt; const l = Math.sin(clamp(1 - E.lungeT / 1.2, 0, 1) * Math.PI); for (const h of S3.w.heads) { h.lunge = l; h.jaw.rotation.x = 0.1 + 0.6 * l; } }
  poseWyrm(dt, _a.copy(H.pos));
  poseArms(dt);
  // the portal: radius 0 -> 4 m in 0.6 s, white bands spinning, ash drawn in
  const pt = S3.portal;
  if (pt.g.visible) {
    pt.u.time.value += dt;
    let r = 4 * easeOut((X - 3) / 0.6);
    if (E.closeT != null) { E.closeT += dt; r *= Math.max(0, 1 - E.closeT / 0.4); }
    pt.g.scale.setScalar(Math.max(0.01, r));
    pt.rings[0].rotation.z += dt * 1.5; pt.rings[1].rotation.z -= dt * 2.2;
    pt.bands.forEach((b, i) => { b.rotation.z += dt * (3 + i); });
    if (r > 0.5) for (let i = 0; i < 3; i++) { const a = Math.random() * Math.PI * 2, d = r * rnd(1.5, 2.5); _b.set(Math.cos(a) * d, Math.sin(a) * d, 0).applyQuaternion(pt.g.quaternion).add(pt.g.position); _c.subVectors(pt.g.position, _b).multiplyScalar(1.4); S3.smoke.spawn(_b.x, _b.y, _b.z, _c.x, _c.y, _c.z, 0.7, 0.4, 0.1, 0.75, 0.82, 0.9, 0.8, 0, 0); }
  }
  if (E.suck) {
    E.suck.t += dt;
    const s = ease(E.suck.t / 1.0);
    H.pos.lerpVectors(E.suck.from, pt.g.position, s); H.pos.y -= 1.0 * s;
    H.scale = lerp(1, 0.2, s);
    if (E.suck.t > 1.0) H.scale = 0;
  }
  poseArmor(dt, { fly: true, flame: X < 2 ? (Math.random() < 0.4 ? 0.3 : 0.05) : 0, aimPitch: 0 });
  const p = game.player; p.x = H.pos.x; p.z = H.pos.z; p.rig.root.visible = false;
  updateHud();
}
async function endEvent(game) {
  E.st = "out"; E.wFade = 0;
  stopAll(0.2);
  D.hud.classList.add("off");
  game.letterbox(false);
  $("wrap").classList.remove("gw-on");
  for (const b of E.bubbles) b.el.remove(); E.bubbles = [];
  // home: the white wolf's den, the hero as before, the den's music
  const fl = game.state.flags; // DESIGN 9: replay flags (display only)
  fl.gwEventSeen = true;
  fl.gwRuns = (fl.gwRuns || 0) + 1;
  fl.gwBestTime = Math.max(fl.gwBestTime || 0, Math.round(E.fightLen || 0));
  if (E.headsAll) fl.gwHeadsAll = true;
  if (E.won) { fl.gwVictory = true; fl.gwWins = (fl.gwWins || 0) + 1; } // DESIGN_ADD 5.6: the reward magic is unlocked by this flag
  H.scale = 1;
  game.teleport(DEN_BACK.x, DEN_BACK.z, DEN_BACK.yaw);
  game.player.rig.root.visible = true;
  resetScene();
  if (E.hold) { E.hold = false; game.scripting = Math.max(0, game.scripting - 1); }
  E.st = "idle";
  audio.currentName = null; game.updateBgm();
  await game.wait(0.15);
  D.white.style.opacity = 0;
  await game.wait(0.5);
  const won = !!E.won; E.won = false;
  // the epilogue (4.1): the narrator, then Soot from somewhere far away (72 lost / 73 won, radio band, DESIGN_ADD 6.4)
  await game.say(won ? ["…정신을 차려 보니 흰 늑대의 굴 앞이다. 왼손 손바닥에서 쇠 냄새가 난다. 손금 위로, 창살 넷이 박힌 붉은 고리가 희미하게 떠올랐다 사라진다."]
    : ["…정신을 차려 보니 흰 늑대의 굴 앞이다. 손끝에 아직 쇠 냄새와 재가 남아 있다."]);
  const n = won ? 73 : 72;
  play("gw_ai_" + n, VOICE_GAIN, 1, { voice: true, out: radioBus() });
  VLOG.push({ v: 2, n, file: "gw_ai_" + n, kind: "radio", lvl: 0, t0: +E.clock.toFixed(3), dur: VB("gw_ai_" + n) ? +VB("gw_ai_" + n).duration.toFixed(3) : 0, phase: "done" });
  await game.say(["숯: (어디선가 희미하게) " + SOOT.LINES[n][1]]);
  if (won && (fl.gwWins || 0) <= 3) { const w = fl.gwWins || 1; game.toast(`철화 소환이 강해졌다 — 미사일 ${Math.min(4 + w, 7)}발 · 위력 ×${Math.min(1 + 0.5 * w, 2.5)}`, 3.5); } // D-198 ⑤: wins 1-3 only (D-177 values grow until 3)
}

// ---------------------------------------------------------------- per frame (from main.js, after content animate)
function evLights() {
  if (!S3.key) return;
  const on = E.st !== "s0" && E.st !== "idle" && S3.w.root.visible;
  const k = on ? 1 : 0;
  S3.key.intensity = 1.1 * k; S3.rim.intensity = 3.0 * k; S3.fill.intensity = 0.4 * k;
  if (!on) return;
  const cam = R.camera, tgt = S3.w.root.position;
  // key: from above and behind the camera, aimed at the beast; rim: from behind the beast toward the camera
  _a.copy(cam.position).sub(tgt).setY(0).normalize();
  S3.key.position.copy(cam.position).addScaledVector(_a, 40).add(_b.set(-_a.z * 30, 60, _a.x * 30)); S3.key.target.position.copy(tgt);
  S3.rim.position.copy(tgt).addScaledVector(_a, -80).add(_b.set(0, 50, 0)); S3.rim.target.position.copy(cam.position);
  S3.key.target.updateMatrixWorld(); S3.rim.target.updateMatrixWorld();
}
// ---------- D-70: the hint near the den light - same three lines and rules as V1/V3; the drums leak from the light,
// low-passed, louder as the hero nears, panned to where the light is on screen ----------
const HINT_LINES = ["어디선가 타악기 소리가 들린다....", "둥, 둥… 북소리가 가까워진다.", "빛 너머에서 꽹과리가 부른다."];
const HINT_R = [24, 15, 8], HINT_FAR = 30;
const hint = { shown: [false, false, false], farT: 0, lastFirst: -99, el: null, t0: -99, leak: null };
window.__hintLog = window.__hintLog || [];
function leakStop() {
  if (!hint.leak) return;
  const { s, g } = hint.leak, t = audio.ctx.currentTime; hint.leak = null;
  try { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.4); s.stop(t + 0.45); } catch { /* stopped */ }
}
function denHint(game, dt) {
  const p = game.player, st = game.state;
  const ok = st && st.flags.wolfDone && game.mode === "play" && p.x < 1500;
  const d = ok ? Math.hypot(p.x - WOLF_DEN.x, p.z - WOLF_DEN.z) : 1e9;
  if (d > HINT_FAR + 6) { leakStop(); if (hint.el && performance.now() / 1000 - hint.t0 > 4) hint.el.style.opacity = 0; if (!ok) return; }
  const now = performance.now() / 1000, b = A.buf.bgm_samulnori;
  if (d < HINT_FAR + 4 && b && audio.ctx && !hint.leak) {
    const c = audio.ctx, s = c.createBufferSource(), lp = c.createBiquadFilter(), pan = c.createStereoPanner(), g = c.createGain();
    s.buffer = b; s.loop = true; lp.type = "lowpass"; lp.frequency.value = 400; g.gain.value = 0;
    s.connect(lp); lp.connect(pan); pan.connect(g); g.connect(audio.ambGain || audio.sfxGain); s.start(0, 8); // AU-2 V2: the far samulnori is ambience (ducked under voices)
    hint.leak = { s, g, lp, pan };
  }
  if (hint.leak) {
    const k = clamp(1 - d / (HINT_FAR + 4), 0, 1), t = audio.ctx.currentTime;
    hint.leak.g.gain.setTargetAtTime(0.44 * Math.pow(k, 1.5), t, 0.15); // AU-2: 0.26 x sfx 0.85 = 0.44 x amb 0.5 (same level)
    hint.leak.lp.frequency.setTargetAtTime(350 + 2200 * k * k, t, 0.15);
    _a.set(WOLF_DEN.x, ground(WOLF_DEN.x, WOLF_DEN.z) + 3, WOLF_DEN.z).applyMatrix4(R.camera.matrixWorldInverse);
    hint.leak.pan.pan.setTargetAtTime(clamp(_a.x / Math.max(1, Math.hypot(_a.x, _a.z)), -0.8, 0.8), t, 0.1);
  }
  if (d > HINT_FAR) { hint.farT += dt; if (hint.farT > 3) hint.shown = [false, false, false]; } else hint.farT = 0;
  for (let i = HINT_R.length - 1; i >= 0; i--) {
    if (d < HINT_R[i] && !hint.shown[i]) {
      for (let j = 0; j <= i; j++) hint.shown[j] = true;
      if (i === 0 && now - hint.lastFirst < 25) break;
      if (i === 0) hint.lastFirst = now;
      if (!hint.el) {
        hint.el = document.createElement("div"); hint.el.id = "gw-hint";
        hint.el.style.cssText = "position:fixed;left:50%;bottom:20%;transform:translateX(-50%);font:italic 600 clamp(14px,2.1vw,26px) 'Noto Serif KR',serif;color:#f4e6c8;text-shadow:0 0 6px #000,0 2px 0 #000;opacity:0;transition:opacity .4s;pointer-events:none;z-index:8;white-space:nowrap";
        document.body.appendChild(hint.el);
      }
      hint.el.textContent = HINT_LINES[i]; hint.el.style.opacity = 1; hint.t0 = now;
      window.__hintLog.push({ v: 2, line: i, text: HINT_LINES[i], d: +d.toFixed(2), t: +now.toFixed(2) });
      break;
    }
  }
  if (hint.el && now - hint.t0 > 3.4) hint.el.style.opacity = 0;
}
export function update(game, dt) {
  const p = game.player, st = game.state;
  if (!p || !st) return;
  E.clock += dt; E.game = game;
  touchLabels(E.st === "s4" || E.st === "s5"); // UI-CH D-160: fight names on the touch buttons while flying
  if (E.slowT > 0) { E.slowT -= dt; dt *= E.slowK || 0.5; } // EV-P2 13.4.4: the slow tell (game time only; music and voices keep running)
  denHint(game, dt); // D-70
  if (st.flags.wolfDone || p.x > 1500) { loadAudio(); preloadImages(); }
  if (p.x <= 1500) {
    if (E.st === "s0") E.st = "idle";
    return;
  }
  if (!E.built) { build(); buildDom(); povInit({ E, H, S3, D, lockHead, headWorld, mouthWorld, alive, hurtHead, spend, sfx, burst, flashAt, BOUND, O, upHeld: () => E.keys.has("KeyR") || E.keys.has("KeyC"), hitstop: (t) => E.game.hitstop(t) }); precompile(); } // EV-P2 TECH: compile and draw every event object once on arrival (under the fade)
  if (E.st === "idle") { resetScene(); E.st = "s0"; E.s0T = 0; CM.load(); CM.reset(); }
  CM.tick(cameoApi, dt); // EV-CM
  if (E.st === "s5" && D.help && D.help.style.opacity !== "0") { const t = controlsText(); if (D.help.textContent !== t) D.help.textContent = t; } // UI-CH D-160: the fight help follows the device (pre-line included)
  if (E.capT > 0) { E.capT -= dt; if (E.capT <= 0) D.cap.style.opacity = 0; }
  E.bubbles = E.bubbles.filter((b) => { if (E.clock < b.until) return true; b.el.remove(); return false; });
  if (E.st === "s0") stepS0(game, dt);
  else if (E.st === "s1") stepIntro(game, dt);
  else if (E.st === "s3") stepTransform(game, dt);
  else if (E.st === "s4") stepTakeoff(game, dt);
  else if (E.st === "s5") stepFight(game, dt);
  else if (E.st === "s6") stepOut(game, dt);
  else if (E.st === "s8") stepWin(game, dt);
  if (E.st === "s3" || E.st === "s5" || E.st === "s8" || E.st === "s6") { pumpAi(); banterTick(); quietCap(); }
  updateFx(dt);
  evLights();
  updateSub();
}
function stepS0(game, dt) {
  const p = game.player;
  animTroupe(dt);
  if (A.ready && audio.currentName !== "gw_samulnori" && game.scripting === 0) playBgm("gw_samulnori", 1.0);
  // the lead gong player can be spoken to (E / pad X); this also keeps the return button from taking that key
  const k = S3.mus[0];
  if (!E.obj) E.obj = { kind: "obj", x: 0, z: 0, r: 2.6, label: "사물놀이패를 본다", act: async (g) => startEvent(g) };
  E.obj.x = k.h.root.position.x; E.obj.z = k.h.root.position.z;
  if (!game.objs.includes(E.obj)) game.objs.push(E.obj);
  // keep the hero out of the players
  for (const m of S3.mus) {
    const dx = p.x - m.h.root.position.x, dz = p.z - m.h.root.position.z, d = Math.hypot(dx, dz);
    if (d < 0.75 && d > 1e-4) { p.x += dx / d * (0.75 - d); p.z += dz / d * (0.75 - d); }
  }
  if (game.scripting || game.dialog || game.menu) return;
  E.s0T += dt;
  const inRing = Math.hypot(p.x - O.x, p.z - (O.z - 9.6)) < 3.4;
  if (inRing || E.s0T >= 25) startEvent(game);
}
function stepTakeoff(game, dt) {
  E.F += dt;
  const F = E.F;
  if (F >= -1.0) {
    const k = easeOut((F + 1.0) / 0.8);
    H.pos.y = ground(H.pos.x, H.pos.z) + 12 * k;
  }
  poseArmor(dt, { fly: F >= -1.0, flame: F >= -1.4 ? 1 : 0.3 });
  if (Math.random() < dt * 60 && F < -0.6) S3.glow.spawn(H.pos.x + rnd(-1, 1), ground(H.pos.x, H.pos.z) + 0.1, H.pos.z + rnd(-1, 1), rnd(-2, 2), rnd(2, 5), rnd(-2, 2), 0.8, 0.3, 0.05, 1, 0.55, 0.15, 1, 2, 1);
  poseWyrm(dt, H.pos); poseArms(dt);
  const p = game.player; p.x = H.pos.x; p.z = H.pos.z; p.rig.root.visible = false;
  if (F >= 0) {
    E.st = "s5"; E.F = 0;
    D.hud.classList.remove("off"); D.help.textContent = controlsText(); D.help.style.opacity = "1";
    // D-56: Soot's opening line first; the battle and the metal start when it ends (preFight)
    if (A.tf) A.tf.ramp(1.0 * 0.25, 0.4); // D-149 + D-181 3 (user D-180): the tune stays under the pre-battle line -12 dB (transform now 1.0, AU-4b)
    E.pre = { t0: E.clock }; ai(1);
    E.preLog = { lineStart: +E.clock.toFixed(3), lineDur: vo.n === 1 ? +(vo.until - E.clock).toFixed(3) : null, tfLeft: !!A.tf };
    E.camMode = "fly"; E.lookIdle = 1;
    E.fistOn = false; E.fistN = 0; E.fistHits = 0; E.side = null; E.slowT = 0; E.slowAt = E.sideAt = -99; POV.log.length = 0; E.fovWant = 0; E.lastHead = null; E.winLift = null; // EV-P2
    updateHud();
  }
}
// read-only inspection for the final review (pre-final cleanup: the skip-ahead / force levers startEvent, setEnergy, shot, skin, wyrmColor, forceAttack removed)
export const __gw = { get E() { return E; }, get H() { return H; } };
window.__gw = __gw;
// EV-P2 TECH: make every event object visible for one compile pass, then put the visibility back
function precompile() {
  // EV-P2 TECH: the first S1 frame hitched 191-422 ms compiling the event's shaders. On arrival (under the fade) the event
  // objects are shown for one compileAsync call (parallel, no stall), then - once the programs are ready - one real frame
  // with everything unculled fills in the shadow-depth and lit variants compile() alone missed (85 ms warm, still at s0).
  const show = () => {
    const hidden = [], culled = [];
    R.scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } if (o.isMesh && o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
    const m = R.camera.layers.mask; R.camera.layers.enableAll();
    return () => { R.camera.layers.mask = m; for (const o of culled) o.frustumCulled = true; for (const o of hidden) o.visible = false; };
  };
  let undo = show(), p;
  try { p = R.renderer.compileAsync ? R.renderer.compileAsync(R.scene, R.camera) : Promise.resolve(R.renderer.compile(R.scene, R.camera)); } catch (e) { p = Promise.resolve(); }
  undo();
  p.then(() => {
    if (E.st !== "s0" && E.st !== "idle") return;
    undo = show();
    try { R.renderer.render(R.scene, R.camera); } catch (e) { console.warn("gw precompile", e); }
    undo();
  }).catch(() => { /* compile errors show up on first use anyway */ });
}
