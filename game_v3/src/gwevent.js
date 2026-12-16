// Hidden event at the Gwanghwamun plaza (room "gw"):
// samulnori -> the giant hand -> the three-headed ash wyrm -> full-screen transformation
// -> armored air fight with hwacha rocket-arrow support -> energy out -> portal back to the wolf's den.
// Hooks: main.js (tick, withCam, drawTop) and content.js (populate, onEnter, behindGate, overGate, drawables, drawOverlay).
import { W, H, T, IMG, input, audio, playBgm, wasPressed, pixelText, sfx, fakeMouse, duck as duckBus } from "./engine.js";
import { drawMissile } from "./cheolmissile.js"; // the shared steel missile (DESIGN_ADD 5.3)
import * as CAMEO from "./gwcameo.js"; // EV-CM: test_02 heroes, villains and Sifu watching the troupe
import * as SOOT from "./gwsoot.js"; // EV-S3: every Soot line, per-attempt sets, drunk playback, banter (shared by V1/V2/V3)

const TAU = Math.PI * 2;
const CAM = 48;                    // the view opens two tiles upward during the event
const RX0 = 40, RX1 = 280;         // room columns on screen
const WALL_Y = 71;                 // top of the palace wall (room px)
const MON = { x: 60, y: -48 };     // monster picture top-left when fully risen (room px)
const TF_Y = 30;                   // transformation cuts: 320x180 centred
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (k) => 1 - Math.pow(1 - clamp(k, 0, 1), 3);
const lerp = (a, b, k) => a + (b - a) * k;
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------- assets ----------
const IMGS = ["gw_ai_portrait", "gw_armor_beam", "gw_armor_fly", "gw_armor_idle", "gw_armor_win", "gw_death_ash_plume", "gw_hand", "gw_hwacha", "gw_key4_portal", "gw_monster",
  "gw_sm_buk", "gw_sm_janggu", "gw_sm_jing", "gw_sm_kkwaenggwari", "gw_tf1_call", "gw_tf2_parts", "gw_tf2b_parts", "gw_tf3_gauntlet", "gw_tf4_eyes", "gw_tf5_pose"];
const SNDS = [
  ...["gw_samulnori", "gw_metal", "gw_transform", "gw_battle_metal", "gw_battle_metal_in", "gw_battle_metal_cut", "gw_victory"].map((n) => ["bgm", n]), // AU-BM D-73, EV-WA M4
  ...["handgrab", "rumble", "roar_a", "roar_b", "roar_c", "jing", "flash", "partfly", "armor_lock", "armor_lock2", "jet", "beam", "missile",
    "explosion", "hit", "singijeon", "singijeon_burst", "firebreath", "lowenergy", "portal", "partfly_2", "partfly_3", "inhale"].map((n) => ["sfx", "gw_" + n]), // AU-4b: + the three new AU-4a files
  // final sounds (AU-DS death, AU-MS fire/missiles, EV-WA victory + reward)
  ...["gw_stun", "gw_head_crack", "gw_roar_death", "gw_ash_rise", "gw_body_fall", "gw_stone_scrape", "gw_stone_scrape_2", "gw_stone_scrape_3",
    "gw_crowd_cheer", "gw_reward_sting", "cheol_swallow", "summon_circle", "summon_pop", "gw_fire_inhale", "gw_firebreath_start",
    "gw_firebreath_roar", "gw_sizzle", "gw_fireball_launch", "gw_pod_launch", "gw_cm_impact", "gw_hero_bighit"].map((n) => ["sfx", n]),
  ...["gw_hero_shout", "gw_hero_shout_alt", ...SOOT.FILES, "gw_sm_eolssigu", "gw_sm_scream_a", "gw_sm_scream_b", "gw_sj_fire_a", "gw_sj_fire_b",
    "gw_cm_toro_atk", "gw_cm_rel_atk", "gw_cm_ronin_atk", "gw_cm_ronin_atk2", "gw_cm_ronin_atk3", "gw_cm_doc_atk", // D-262: their own languages
    ...["toro", "rel", "ronin", "doc"].flatMap((h) => [`gw_cm_${h}_flee`, `gw_cm_${h}_back`])].map((n) => ["voice", n]),
  ...["gw_cm_sifu_kiai", "gw_cm_sifu_hah", "gw_cm_sifu_hit1", "gw_cm_sifu_hit2", "gw_cm_sifu_hit3", "gw_cm_sifu_nose"].map((n) => ["voice/young", n]), // D-254/D-255: the young Sifu's shouts // Soot (EV-SA), people (EV-WA), cameos (EV-CM)
];
const IM = {}, BUF = {};
let imgP = null, sndP = null, imgReady = false, sndReady = false;
function loadImages() {
  if (imgP) return;
  imgP = Promise.all(IMGS.map((n) => new Promise((res) => {
    const im = new Image();
    im.onload = () => { IM[n] = im; res(); };
    im.onerror = () => res();
    im.src = `assets/img/gw/${n}.png`;
  }))).then(() => { prepImages(); imgReady = true; });
  // an empty sprite for the troupe's npc bodies (they are drawn by this module)
  if (!IMG.spr.gw_blank) { const c = document.createElement("canvas"); c.width = c.height = 1; IMG.spr.gw_blank = c; }
}
function loadSounds() {
  if (sndP || !audio.ctx) return;
  sndP = Promise.all(SNDS.map(async ([dir, n]) => {
    try {
      const r = await fetch(`assets/${dir}/${n}.mp3`);
      if (r.ok) BUF[n] = await audio.ctx.decodeAudioData(await r.arrayBuffer());
    } catch { /* missing sound stays silent */ }
  })).then(() => { sndReady = true; });
}
const ready = () => imgReady && (!audio.ctx || sndReady);

// derived pictures: ember glow mask and white silhouettes
const DER = {};
function canvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
function derive(im, fn) {
  const c = canvas(im.width, im.height), g = c.getContext("2d");
  g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) fn(d.data, i);
  g.putImageData(d, 0, 0);
  return c;
}
function prepImages() {
  const m = IM.gw_monster;
  if (m) {
    DER.ember = derive(m, (p, i) => { const hot = p[i] > 165 && p[i] > p[i + 1] * 1.7 && p[i + 2] < 80; if (!hot) p[i + 3] = 0; });
    DER.monWhite = derive(m, (p, i) => { p[i] = p[i + 1] = p[i + 2] = 255; });
  }
  for (const n of ["gw_armor_idle", "gw_armor_fly", "gw_armor_beam"]) if (IM[n]) DER[n + "_w"] = derive(IM[n], (p, i) => { p[i] = p[i + 1] = p[i + 2] = 255; });
}

// ---------- audio: music bus (under the game's music volume), sfx through the D-130 duck bus, voices ----------
let duck = null;
const mus = { cur: null };
function bus() {
  if (!audio.ctx) return null;
  if (!duck) { duck = audio.ctx.createGain(); duck.connect(audio.bgmGain); }
  return duck;
}
function musicPlay(name, o = {}) {
  musicStop(0);
  const b = BUF[name], out = bus();
  if (!b || !out) { (window.__musLog = window.__musLog || []).push({ v: 3, play: name, missing: !b, noBus: !out }); return; }
  const ctx = audio.ctx, s = ctx.createBufferSource(), g = ctx.createGain(), t = ctx.currentTime;
  s.buffer = b;
  if (o.loop) { s.loop = true; s.loopStart = o.loopStart || 0; s.loopEnd = o.loopEnd || b.duration; }
  const v = o.vol ?? 1;
  g.gain.setValueAtTime(o.fade ? 0 : v, t);
  if (o.fade) g.gain.linearRampToValueAtTime(v, t + o.fade);
  g.connect(out);
  // D-73: an intro sting (gw_battle_metal_in, one bar) on the downbeat, the loop joined sample-exact on the audio clock after it
  let at = t, intro = null;
  if (o.intro && BUF[o.intro]) {
    intro = ctx.createBufferSource(); intro.buffer = BUF[o.intro]; intro.connect(g); intro.start(t);
    at = t + BUF[o.intro].duration;
    (window.__musLog = window.__musLog || []).push({ v: 3, intro: o.intro, at: +t.toFixed(4), loopAt: +at.toFixed(4) });
  }
  s.connect(g);
  s.start(at, o.offset || 0);
  mus.cur = { s, g, name, intro };
  (window.__musLog = window.__musLog || []).push({ v: 3, play: name, at: +at.toFixed(4), offset: o.offset || 0, vol: v, clock: ev ? +ev.clock.toFixed(3) : null, W: ev && ev.phase === "win" ? +ev.t.toFixed(2) : null }); // D-144 4: every tune start
}
function musicVol(v, dur = 0.3) {
  if (!mus.cur) return;
  const g = mus.cur.g.gain, t = audio.ctx.currentTime;
  g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v, t + dur);
}
function musicStop(fade = 0) {
  if (!mus.cur) return;
  const { s, g, intro } = mus.cur, t = audio.ctx.currentTime;
  mus.cur = null;
  // a 20 ms ramp even for a hard cut (no click, D-73 _cut)
  try { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + Math.max(0.02, fade)); } catch { /* gone */ }
  for (const x of [s, intro]) if (x) try { x.stop(t + Math.max(0.025, fade + 0.05)); } catch { /* already stopped */ }
}
// every live sound effect, so the death blow can cut them all at once (DESIGN_ADD 3A D1)
const liveSfx = new Set();
function cutAllSfx(fade = 0.02) { for (const h of [...liveSfx]) stopSnd(h, fade); liveSfx.clear(); }
function stopSnd(h, fade = 0) {
  if (!h || !audio.ctx) return;
  try {
    const t = audio.ctx.currentTime;
    h.g.gain.cancelScheduledValues(t); h.g.gain.setValueAtTime(h.g.gain.value, t);
    h.g.gain.linearRampToValueAtTime(0, t + Math.max(0.02, fade));
    h.s.stop(t + Math.max(0.02, fade) + 0.05);
  } catch { /* already stopped */ }
}
const lastSnd = {};
// snd(name, vol, rate, gap, o): o.noDuck (a tell sound, D-119 5 / D-121) and o.voice skip the D-130 duck bus; o.out, o.delay, o.loop, o.dur, o.pan
function snd(name, vol = 1, rate = 1, gap = 0, o = {}) {
  const b = BUF[name];
  if (!b || !audio.ctx) return null;
  const now = performance.now() / 1000;
  if (gap && now - (lastSnd[name] || -9) < gap) return null;
  lastSnd[name] = now;
  const c = audio.ctx, s = c.createBufferSource(), g = c.createGain();
  s.buffer = b; s.playbackRate.value = rate; s.loop = !!o.loop;
  g.gain.value = vol;
  s.connect(g);
  let out = o.out || (o.voice ? (audio.voxGain || audio.sfxGain) : o.noDuck ? audio.sfxGain : sfxDuckBus()); // AU-4b: voices on the voice bus
  const radio = !!o.out && o.out === radioOut; // D-171 1: the epilogue radio is outside the event mix
  const k = radio ? 1 : o.voice ? EV_TRIM_VOX : o.noDuck ? EV_TRIM_TELL : EV_TRIM;
  if (!radio) out = evTrim(out, k);
  if (EV_BIG.has(name)) duckBus(audio.musDuck, -3, 0.05, 0.3, 0.3, "big"); // D-171 3
  { const L = window.__sndLog; if (L) { L.push({ t: +(c.currentTime + (o.delay || 0)).toFixed(3), real: +now.toFixed(3), name, bus: o.voice ? "ev-vox" : "ev-sfx", vol: +(vol * k).toFixed(3), rate: +rate.toFixed(3), pan: o.pan || 0 }); if (L.length > 2000) L.splice(0, L.length - 2000); } } // D-171 4
  if (o.pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = o.pan; p.connect(out); out = p; }
  g.connect(out);
  const t0 = c.currentTime + (o.delay || 0);
  s.start(t0);
  if (o.dur) s.stop(t0 + o.dur);
  const h = { s, g, src: s, gain: g, name, dur: b.duration / rate };
  if (!o.voice) { liveSfx.add(h); s.onended = () => liveSfx.delete(h); }
  if (name === "gw_fire_inhale" && vo.hStart && vo.hStart > c.currentTime - 0.05 && vo.hStart < c.currentTime + 0.9) tellDuckOne(h, Math.max(vo.hStart, c.currentTime)); // D-179 1
  return h;
}
let boomCount = 0;
function boom(vol = 0.6) {
  if (boomCount >= 3) return;
  const h = snd("gw_explosion", vol, rnd(0.92, 1.08));
  if (h) { boomCount++; h.s.onended = () => { boomCount--; liveSfx.delete(h); }; }
}
// D-130 (user: "숯이 말하기 전에 다른 효과음을 줄이면 되지"): every event sound but the voices runs through this gain; a line ducks it
// (and the music bus) from VPRE s before the voice starts, warnings deeper, and lets go over 0.3 s after the line ends (D-134: V1 values)
let sfxDuck = null;
function sfxDuckBus() {
  if (!audio.ctx || !audio.sfxGain) return audio.sfxGain;
  if (!sfxDuck) { sfxDuck = audio.ctx.createGain(); sfxDuck.connect(audio.sfxGain); }
  return sfxDuck;
}
const VPRE = 0.15, DUCK_WARN = 0.28, DUCK_LINE = 0.42, DUCK_REL = 0.3;
const MUS_DUCK_WARN = 0.71, MUS_DUCK_METAL = 0.71, MUS_DUCK_LINE = 0.79; // D-181 2: music under Soot -3 / -3 / -2 dB (was -11.1 / -9 / -7.5); the effects duck stays
const VOICE_GAIN = 1.3; // voices were mastered ~6 dB under the beams (same lift as V1)
// AU-2/AU-4b (D-171, V1 values): every event sound and voice (not the music, not the epilogue radio) passes one trim per destination
const EV_TRIM = 0.32, EV_TRIM_VOX = 0.25, EV_TRIM_TELL = 0.25; /* D-181 1: voices 0.36 -> 0.25 (-3.2 dB, user D-180) */ // D-179 2: V3 ducked effects 0.32 (V3 event effects ran 2.8 dB under V1); tells (noDuck) stay 0.25 in every version
const EV_BIG = new Set(["gw_explosion", "gw_core_burst", "gw_body_fall"]);
const trims = new Map();
function evTrim(out, k = EV_TRIM) { if (!out || !audio.ctx) return out; let t = trims.get(out); if (!t) { t = audio.ctx.createGain(); t.gain.value = k; t.connect(out); trims.set(out, t); } return t; }
let lastDuck = 0.55;
let lastSfxDuck = 0.42;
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
  hp.connect(lp); lp.connect(g); g.connect(audio.voxGain || audio.sfxGain);
  return (radioOut = hp);
}

// ---------- Soot, the armour's AI (EV-S3: the shared gwsoot.js lines, levels, per-attempt sets, drunk playback, banter; same rules as V1) ----------
// levels: 0 story (cuts anything), 1 warning (cuts reactions/banter with a 0.1 s fade, waits behind a story line or warning),
// 2 reaction (cuts banter, waits otherwise), 3 banter (only into silence)
const vq = [];
const vo = { h: null, hic: null, lvl: 9, until: 0, sub: null, subUntil: 0, said: {}, files: {}, n: 0, t0: 0, st: { said: {}, at: {}, cls: {} }, headAgain: {} };
const VLOG = [];
window.__sootLog = VLOG;
const FIGHT_LOG = () => VLOG.filter((x) => x.phase === "fight" && x.kind !== "pre"); // D-125 1
window.__sootStats = (f0, f1) => { const a = f0 ?? (ev && ev.f0Clock != null ? ev.f0Clock : 0), b = f1 ?? (ev ? (ev.fEndClock ?? ev.clock) : 0), L = FIGHT_LOG(); return { ...SOOT.talkStats(L, a, b), heard: L.filter((x) => x.t0 >= a && x.t0 < b && x.dur >= 0.6).length }; };
const DROPS = (window.__sootDrop = window.__sootDrop || []);
const dropAt = {};
const fNow = () => (!ev ? 0 : ev.phase === "fight" ? ev.F : ev.t) || 0;
// D-179 1: a Soot line that starts over the fire-breath inhale (a breathy tell that hides "Breath!") pulls that one sound down
// -4 dB from the line's start, holds 0.5 s and lets go over 0.15 s. The roar, the picture tell and the flame start are untouched.
function tellDuckOne(h, t) {
  if (h.tellDucked) return; h.tellDucked = true;
  const p = h.gain.gain, base = p.value;
  p.cancelScheduledValues(t); p.setValueAtTime(base, t); p.linearRampToValueAtTime(base * 0.32, t + 0.01);
  p.setValueAtTime(base * 0.32, t + 0.5); p.linearRampToValueAtTime(base, t + 0.65);
  const L = window.__sndLog; if (L) L.push({ t: +t.toFixed(3), name: "tellduck:gw_fire_inhale", bus: "ev-sfx", vol: 0.32 });
}
function tellDuck(pre) {
  if (!audio.ctx) return;
  const t = audio.ctx.currentTime + pre;
  vo.hStart = t; // the inhale may also start a moment after the line was chosen: play()/snd() checks this
  for (const h of liveSfx) if (h.name === "gw_fire_inhale") tellDuckOne(h, t);
}
function voice(name, vol = 1, o = {}) {
  const pre = o.now ? 0 : VPRE; // D-130 pre-roll (a shout synced to a picture cut plays at once)
  if (vo.h) stopSnd(vo.h, o.cutFade ?? 0.05);
  if (vo.hic) { stopSnd(vo.hic, 0.02); vo.hic = null; }
  vo.h = snd(name, vol * VOICE_GAIN, 1, 0, { voice: true, out: o.radio ? radioBus() : undefined, delay: pre });
  if (!o.radio) tellDuck(pre);
  let d = BUF[name] ? BUF[name].duration : 3;
  if (vo.h && o.drunk) d = SOOT.applyDrunk(audio.ctx, vo.h.s, BUF[name].duration); // attempt 5: slowed, wobbling pitch
  if (vo.h && o.hic && BUF[o.hic]) { vo.hic = snd(o.hic, VOICE_GAIN, 1, 0, { voice: true, delay: pre + d + 0.12 }); d += 0.12 + BUF[o.hic].duration; }
  if (audio.ctx) {
    const t = audio.ctx.currentTime, metal = mus.cur && mus.cur.name.startsWith("gw_battle_metal");
    const dk = (lastDuck = o.warn ? MUS_DUCK_WARN : metal ? MUS_DUCK_METAL : MUS_DUCK_LINE); // D-181 2 (user D-180): the music stays almost put under Soot
    const b = bus(); if (b) preDuck(b, dk, t, d, pre);
    lastSfxDuck = o.warn ? DUCK_WARN : DUCK_LINE; // D-181: logged next to the music duck
    const s = sfxDuckBus(); if (s && s !== audio.sfxGain) preDuck(s, o.warn ? DUCK_WARN : DUCK_LINE, t, d, pre);
  }
  return pre + d;
}
function queueAi(n, lvl, o, front = false) {
  if (vq.some((q) => q.n === n)) return;
  if (lvl === 3) return; // banter never waits
  vq.push({ n, lvl, at: ev.clock, o, front, down: SOOT.HEADLINE.has(n) ? ev.headDownClock : null }); // D-151: a head line (and its replay) counts from the fall
}
// D-119 2 / D-120 4: game seconds until the next attack tell starts (V3: a tell is the attack start; the cool after one is ev.atkCd)
function nextTellIn() {
  if (!ev || ev.phase !== "fight" || ev.pre) return 99;
  const a = ev.atk;
  if (a) return a.t < a.tell ? 0 : Math.max(0, a.tell + (a.act || 0) - a.t) + Math.max(0, ev.atkCd);
  if (ev.F >= 3 && (ev.queueShock > 0 || ev.shockT <= 0)) return 0;
  return Math.max(0, Math.min(ev.atkCd, ev.shockT), 3 - ev.F);
}
// D-120 2 / D-125 1: talk brake - at 58 % talk so far (the candidate counted in), no non-must reaction and no banter, until 4.2 s of quiet
const braked = (dur = 0) => {
  if (ev.phase !== "fight" || ev.f0Clock == null || ev.clock - ev.f0Clock < 4 || ev.clock - vo.until >= 4.2) return false;
  const span = ev.clock - ev.f0Clock, s = SOOT.talkStats(FIGHT_LOG(), ev.f0Clock, ev.clock).share;
  return (s * span + dur) / (span + dur) >= 0.58;
};
const isWarn = (n) => SOOT.LINES[n] && SOOT.LINES[n][5] === "warn";
// D-72: a subtitle stays for the longest of audio + 0.9 s, the Korean at 7 characters a second, the English at 15, and 2.5 s; last 0.4 s fades
const SUB_HOLD = 0.9, SUB_KO_CPS = 7, SUB_EN_CPS = 15, SUB_MIN = 2.5, SUB_FADE = 0.4;
function subHold(ko, en, dur) { return Math.max(dur + SUB_HOLD, ko.length / SUB_KO_CPS, en.length / SUB_EN_CPS, SUB_MIN); }
function sootAttempt() { return voiceTier(ev.pre || !ev.attempt ? gwAttempt() : ev.attempt); } // D-252: tier 6 speaks as 5
const isMustLike = (n) => SOOT.MUST.has(n) || SOOT.HEADLINE.has(n) || n === 12 || n === 78;
// SD-16 / quality_bar 247: every line asked for and not played is logged with its fate (queued / dropped)
function ai(n, o = {}) {
  if (!ev) return false;
  const r = aiCore(n, o);
  const fate = vq.some((q) => q.n === n) ? "queued" : "dropped", key = n + ":" + fate;
  if (r === false && !(ev.clock - (dropAt[key] ?? -9) < 1) && (dropAt[key] = ev.clock) != null) DROPS.push({ v: 3, n, kind: o.kind || "line", F: +fNow().toFixed(2), clock: +ev.clock.toFixed(3), phase: ev.phase, fate, busy: ev.clock < vo.until ? vo.n : ev.clock < vo.subUntil ? "sub:" + vo.n : null, force: !!o.force });
  return r;
}
// D-148 (user): in the fight Soot stays quiet until the beast's first attack tell starts (or F8 if that is late); lines asked
// for meanwhile wait in the queue (stale ones expire as usual) and play in order after. ev.sootOpen = the clock she may talk from.
const HOLD_MAX = 8;
function sootHold() {
  if (!ev || ev.phase !== "fight" || ev.pre) return false;
  if (ev.sootOpen != null) return false;
  if (ev.atk || ev.F >= HOLD_MAX) { ev.sootOpen = ev.clock; romanLog("sootOpen", { by: ev.atk ? ev.atk.type : "F8" }); return false; }
  return true;
}
function aiCore(n, o = {}) {
  const kind = o.kind || (n === 1 && ev.pre ? "pre" : "line");
  const L = kind === "banter" ? 3 : kind === "pre" || kind === "win" ? 0 : SOOT.level(n);
  if (kind === "line" && L > 0 && (ev.phase === "win" || ev.phase === "out" || ev.phase === "done")) return false; // after the fight only story lines
  if (sootHold() && (kind === "banter" || (kind === "line" && L > 0))) { queueAi(n, L, o); return false; } // D-148: the opening stays quiet
  if (kind === "line" && !o.force && !SOOT.allowed(n, vo.st, ev.clock)) return false;
  const playing = ev.clock < vo.until;
  if (ev.phase === "fight" && kind === "line" && L === 2) {
    if (!isMustLike(n) && braked(BUF["gw_ai_" + n] ? BUF["gw_ai_" + n].duration : 2.5)) return false; // D-120 2
    if (nextTellIn() < 0.8) { queueAi(n, L, o); return false; } // D-120 4: a reaction waits out a tell that is about to start
  }
  // D-120 4: a P1 that is not a tell warning (energy 7, 22 ...) never cuts the line playing: front of the queue (3 s)
  if (playing && ev.phase === "fight" && kind === "line" && L === 1 && !isWarn(n)) { queueAi(n, L, o, true); return false; }
  // D-143 (b): ...and it goes behind a head-down line that is already waiting
  if (!o.force && ev.phase === "fight" && kind === "line" && L === 1 && !isWarn(n) && vq.some((q) => SOOT.HEADLINE.has(q.n))) { queueAi(n, L, o, true); return false; }
  if (playing) {
    if (L === 3) return false;
    // D-109: a reaction never cuts banter (it waits like behind another reaction); only story lines and warnings cut banter
    // D-143 (b) r2: a head-down line cuts an ordinary reaction that is playing (not a must-hear, not banter, not another head line)
    const cutsReaction = L === 2 && SOOT.HEADLINE.has(n) && kind === "line" && vo.lvl === 2 && vo.banterN == null && !SOOT.MUST.has(vo.n) && !SOOT.HEADLINE.has(vo.n);
    if (L === 2 && vo.lvl <= 3 && !cutsReaction) { if (SOOT.MUST.has(n) || n === 12 || n === 78 || vo.until - ev.clock > 1.2) queueAi(n, L, o); return false; }
    if (L === 1 && vo.lvl <= 1) { queueAi(n, L, o); return false; }
  } else if (ev.clock < vo.subUntil && L >= 2 && !(SOOT.HEADLINE.has(n) && vo.lvl === 2 && !SOOT.MUST.has(vo.n) && !SOOT.HEADLINE.has(vo.n))) { if (L === 2) queueAi(n, L, o); return false; } // D-72: reactions wait for the text (a head line may replace an ordinary reaction's, D-143 r2)
  // D-105: a reaction that is not a must-hear needs the banter gap after the last line
  else if (L === 2 && !SOOT.MUST.has(n) && !o.force && ev.clock - vo.until < banterGap()) { if (n === 12 || n === 78) queueAi(n, L, o); return false; }
  // the fight's opening line owns the start: anything that would play just before it waits instead of being cut
  if (ev.phase === "fight" && !ev.pre && n !== 1 && !vo.said[1] && ev.F < 0.6) { queueAi(n, L, o); return false; }
  // D-50: a must-hear line cut in its first 0.6 s plays again afterwards; D-118: a head-down line cut before 80 % plays once more
  if (playing && vo.n && SOOT.MUST.has(vo.n) && ev.clock - vo.t0 < 0.6) { queueAi(vo.n, vo.lvl, vo.o); vo.said[vo.n]--; }
  else if (playing && SOOT.HEADLINE.has(vo.n) && !vo.headAgain[vo.n] && ev.clock - vo.t0 < 0.8 * (vo.until - vo.t0)) { vo.headAgain[vo.n] = true; queueAi(vo.n, vo.lvl, vo.o); vo.said[vo.n]--; }
  const attempt = sootAttempt();
  const pick = kind === "banter" ? o.pick : SOOT.lineFor(n, attempt, vo.files, kind);
  if (!pick) return false;
  if (ev.phase === "tf" || ev.phase === "done") pick.drunk = false; // the drinking is only revealed by the pre-battle line
  const hic = pick.drunk ? SOOT.hiccupNext() : null;
  const txt = pick.drunk ? SOOT.drunkText(pick.en, pick.ko, hic) : { en: pick.en, ko: pick.ko };
  const file = BUF[pick.file] || kind !== "pre" ? pick.file : "gw_ai_1";
  if (playing && VLOG.length) { const lv = VLOG[VLOG.length - 1]; if (lv.t0 + lv.dur > ev.clock) { lv.dur = +Math.max(0, ev.clock - lv.t0).toFixed(3); lv.cut = true; lv.cutBy = n; } }
  if (playing) endBanter(ev.clock);
  const d = voice(file, 1, { drunk: pick.drunk, hic, cutFade: L <= 1 ? 0.1 : 0.05, radio: o.radio, warn: isWarn(n) && kind === "line" });
  vo.n = n; vo.t0 = ev.clock + VPRE; vo.lvl = L; vo.o = o; vo.file = file;
  vo.until = ev.clock + d;
  vo.sub = txt; vo.subUntil = ev.clock + subHold(txt.ko, txt.en, d); // D-72
  vo.said[n] = (vo.said[n] || 0) + 1;
  vo.files[pick.file] = (vo.files[pick.file] || 0) + 1;
  if (kind === "line") SOOT.markSaid(n, vo.st, ev.clock);
  vo.banterN = kind === "banter" && typeof n === "number" ? n : null; // D-109 2
  // D-143 (b): head lag = head fall to the start of its line
  const headLag = SOOT.HEADLINE.has(n) && kind === "line" && ev.headDownClock != null ? +(ev.clock + VPRE - ev.headDownClock).toFixed(2) : null;
  VLOG.push({ v: 3, n, file, kind, lvl: L, t0: +(ev.clock + VPRE).toFixed(3), dur: +(d - VPRE).toFixed(3), pre: VPRE, F: +fNow().toFixed(2), phase: ev.phase, attempt, drunk: !!pick.drunk, hic: hic || null, ko: txt.ko, trig: o.quietcap ? "quietcap" : o.trig || null, tell: ev.atk ? ev.atk.type + "@" + ev.atk.t.toFixed(2) : null, duck: lastDuck, sfxDuck: lastSfxDuck, headLag });
  (window.__subT = window.__subT || []).push({ v: 3, n, t0: +ev.clock.toFixed(3), audio: +d.toFixed(3), shownFor: +(vo.subUntil - ev.clock).toFixed(3) });
  ev.aiPulse = ev.clock;
  return true;
}
// DESIGN_ADD 6.3 / D-105: banter only into silence - 3.0 s, 4.6 s once the fight so far is at 50 % talk
const banterGap = () => (ev.f0Clock != null && ev.clock - ev.f0Clock > 4 && SOOT.talkStats(FIGHT_LOG(), ev.f0Clock, ev.clock).share >= 0.5 ? 4.6 : 3.0);
// D-109 2-3: a banter line counts as heard only if 80 % of it played; 64/65 cut earlier come back once in the same run
function endBanter(at) {
  const n = vo.banterN; if (n == null) return;
  vo.banterN = null;
  const frac = (at - vo.t0) / Math.max(0.01, vo.until - vo.t0);
  if (frac >= 0.8) SOOT.heardMark(n);
  else { vo.said[n] = Math.max(0, (vo.said[n] || 1) - 1); if ((n === 64 || n === 65) && !vo.again) vo.again = n; }
}
function banterTick() {
  if (ev.phase !== "fight" || ev.pre || vq.length || ev.F < 1 || sootHold()) return;
  if (vo.banterN != null && ev.clock >= vo.until) endBanter(vo.until);
  if (ev.clock < vo.subUntil || ev.clock - vo.until < banterGap() + 0.3) return; // D-109 1
  const a = ev.atk;
  if (a && a.t < Math.min(a.tell, 0.6)) return;
  if (!a && ev.atkCd < 1.2) return;
  if (ev.vTell) return; // the volley call
  if (braked(2.5)) return; // D-120 2
  // D-119 2: a banter starts only if it ends 0.3 s before the next tell; the first line of the usual order that fits is taken
  const room = nextTellIn() - 0.3, attempt = sootAttempt(), st = curGame ? curGame.state.flags : {};
  const fits = (p) => p && (BUF[p.file] ? BUF[p.file].duration : 3) / (p.drunk ? 0.93 : 1) <= room;
  const files = { ...vo.files }, said = { ...vo.said };
  for (let k = 0; k < 6; k++) {
    const p = SOOT.attemptBanter(attempt, files);
    if (!p) break;
    if (fits(p)) return void ai(p.file, { kind: "banter", pick: p });
    files[p.file] = 1;
  }
  if (typeof vo.again === "number") { const p = SOOT.lineFor(vo.again, attempt, vo.files); if (fits(p)) { const n = vo.again; vo.again = true; return void ai(n, { kind: "banter", pick: p }); } } // D-109 3
  for (let k = 0; k < 8; k++) {
    const n = SOOT.pickBanter({ runs: st.gwRuns || 0, victory: !!st.gwVictory, said });
    if (n == null) return;
    const p = SOOT.lineFor(n, attempt, vo.files);
    if (fits(p)) return void ai(n, { kind: "banter", pick: p });
    said[n] = 1;
  }
}
// D-143 (a): quiet cap - 4.5 s of silence with nothing waiting: one general line not yet said this run (P3 51-63, not the
// return-visit banter), the shortest that ends 0.8 s before the next tell; it ignores the talk brake and is logged "quietcap"
const QUIET_CAP = 4.5, QUIET_POOL = [51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63];
function quietCap() {
  if (ev.phase !== "fight" || ev.pre || vq.length || ev.F < 1 || ev.vTell) return;
  if (sootHold() || ev.clock < vo.subUntil || ev.clock - Math.max(vo.until, ev.sootOpen ?? 0) < QUIET_CAP) return; // D-148: the quiet opening is not counted
  const room = nextTellIn() - 0.8, attempt = sootAttempt();
  let best = null, bestD = 1e9;
  for (const n of QUIET_POOL) {
    if (vo.said[n] || !SOOT.allowed(n, vo.st, ev.clock)) continue;
    const p = SOOT.lineFor(n, attempt, vo.files);
    if (!p) continue;
    const d = (BUF[p.file] ? BUF[p.file].duration : 3) / (p.drunk ? 0.93 : 1) + VPRE;
    if (d <= room && d < bestD) { best = n; bestD = d; }
  }
  if (best != null) ai(best, { force: true, quietcap: true });
}
// queued lines play in the next gap, most urgent first (D-50/D-72; DESIGN_ADD 6.2 waits: warning 1.0 s, reaction 2.5 s, must-hear 6 s)
function pumpAi() {
  if (sootHold()) return; // D-148: nothing plays or ages before the opening
  for (let i = vq.length - 1; i >= 0; i--) {
    const q = vq[i], age = ev.clock - (ev.sootOpen != null ? Math.max(q.at, ev.sootOpen) : q.at); // D-148: waiting starts at the opening
    if (SOOT.HEADLINE.has(q.n) && q.down != null && ev.clock - q.down > 8) { vq.splice(i, 1); DROPS.push({ n: q.n, F: +(ev.F ?? ev.t ?? 0).toFixed(2), clock: +ev.clock.toFixed(3), phase: ev.phase, fate: "expired", waited: +(ev.clock - q.down).toFixed(2), busy: vo.n, fromFall: true }); continue; } // D-151: 8 s from the fall
    const keep = SOOT.HEADLINE.has(q.n) ? 8 : q.n === 7 || q.front ? (vq.some((h) => SOOT.HEADLINE.has(h.n)) ? 8 : 3) : q.n === 10 ? 5 : SOOT.MUST.has(q.n) || q.n === 12 || q.n === 78 ? 6 : q.lvl <= 1 ? 1.0 : 2.5; // D-143 (b): head lines 8 s
    if (age > keep) { vq.splice(i, 1); DROPS.push({ v: 3, n: q.n, F: +fNow().toFixed(2), clock: +ev.clock.toFixed(3), phase: ev.phase, fate: "expired", waited: +age.toFixed(2), busy: vo.n }); }
  }
  if (!vq.length) return;
  // D-118 / D-143 (b): story lines and tell warnings first, then a head-down line, then the other P1 lines (energy), then reactions
  const rank = (q) => (q.lvl === 0 ? 0 : q.lvl === 1 && isWarn(q.n) ? 1 : SOOT.HEADLINE.has(q.n) ? 2 : q.lvl === 1 ? 3 : 4);
  vq.sort((a, b) => rank(a) - rank(b) || a.at - b.at);
  const q = vq[0];
  if (ev.clock < (q.lvl <= 1 ? vo.until : Math.max(vo.until + (SOOT.MUST.has(q.n) || q.n === 12 || q.n === 78 ? 0.35 : banterGap()), vo.subUntil))) return;
  vq.shift();
  ai(q.n, { ...(q.o || {}), force: true });
}
function sootReset() {
  vo.until = 0; vo.sub = null; vo.subUntil = 0; vo.said = {}; vo.files = {}; vo.lvl = 9; vo.n = 0; vo.banterN = null; vo.again = null; vo.headAgain = {}; vo.st = { said: vo.said, at: {}, cls: {} };
  SOOT.resetDrunk();
  vq.length = 0;
  for (const k in dropAt) delete dropAt[k];
}
function sootStop(fade = 0.05) { if (vo.h) stopSnd(vo.h, fade); if (vo.hic) stopSnd(vo.hic, 0.02); vo.h = null; vo.hic = null; vo.until = 0; vo.sub = null; vo.subUntil = 0; vq.length = 0; }

// ---------- DOM text layer (Korean text stays sharp above the 320x240 canvas) ----------
const u = (n) => `calc(var(--s) * ${n}px)`;
const dom = {};
function wrapEl() { return document.getElementById("wrap"); }
function mk(key, css) {
  if (dom[key]) return dom[key];
  const d = document.createElement("div");
  d.style.cssText = "position:absolute;pointer-events:none;z-index:6;font-family:inherit;color:#f2ecdc;" + css;
  wrapEl().appendChild(d);
  dom[key] = d;
  return d;
}
function show(key, on) { if (dom[key]) dom[key].style.display = on ? "" : "none"; }
function setHtml(key, html) { const d = dom[key]; if (d && d._h !== html) { d._h = html; d.innerHTML = html; } }
const bubbles = [];
function bubble(text, sx, sy, dur = 1.6) {
  const d = document.createElement("div");
  d.style.cssText = `position:absolute;pointer-events:none;z-index:6;left:${u(sx)};top:${u(sy)};transform:translate(-50%,-100%);` +
    `background:rgba(242,236,220,0.95);color:#1a1210;border:${u(1)} solid #120e0c;border-radius:${u(3)};padding:${u(1)} ${u(4)};` +
    `font-size:${u(7)};font-weight:bold;white-space:nowrap;`;
  d.textContent = text;
  wrapEl().appendChild(d);
  bubbles.push({ d, until: ev ? ev.clock + dur : 0 });
}
function clearDom() {
  for (const k of Object.keys(dom)) { dom[k].remove(); delete dom[k]; }
  for (const b of bubbles) b.d.remove();
  bubbles.length = 0;
  touchLabels(false);
}
// the touch buttons get fight names while flying
const TOUCH_FIGHT = { interact: "미사일", heavy: "미사일", roll: "부스트", attack: "빔" }; // D-215: the 강공 button fires missiles here
function touchLabels(on) {
  for (const [a, label] of Object.entries(TOUCH_FIGHT)) {
    const b = document.querySelector(`#touch button[data-a="${a}"]`);
    if (!b) continue;
    if (on && b.dataset.gwOld == null) { b.dataset.gwOld = b.textContent; b.textContent = label; }
    if (!on && b.dataset.gwOld != null) { b.textContent = b.dataset.gwOld; delete b.dataset.gwOld; }
  }
}

// ---------- held buttons (engine only reports presses) ----------
const held = { mouse: false, touch: false };
(function initHeld() {
  const cv = document.getElementById("screen");
  if (cv) cv.addEventListener("mousedown", (e) => { if (e.button === 0 && !fakeMouse()) held.mouse = true; }); // UI-CH D-160 R5: not the copy of a touch
  addEventListener("mouseup", (e) => { if (e.button === 0) held.mouse = false; });
  addEventListener("blur", () => { held.mouse = false; held.touch = false; });
  const tb = document.querySelector('#touch button[data-a="attack"]');
  if (tb) {
    tb.addEventListener("pointerdown", () => { held.touch = true; });
    for (const ev of ["pointerup", "pointercancel", "pointerleave"]) tb.addEventListener(ev, () => { held.touch = false; });
  }
})();
const attackHeld = () => input.keys.has("attack") || !!input.pad.prev[0] || held.mouse || held.touch;
const skipHeld = () => attackHeld() || input.keys.has("confirm");

// ---------- run state ----------
let ev = null;
let seenThisSession = false;
const wo = { a: 0, fadeIn: false };   // white-out that survives the room change
const TROUPE = [["gw_sm_kkwaenggwari", 3.4, 6.45, -1], ["gw_sm_janggu", 4.4, 6.05, -1], ["gw_sm_buk", 5.6, 6.05, 1], ["gw_sm_jing", 6.6, 6.45, 1]];
const HWACHA = [{ x: 3.55, y: 7.65 }, { x: 6.45, y: 7.65, flip: true }];
const HEADS = [
  { key: "horn", name: "뿔머리", eye: [41, 45], mouth: [34, 50], rect: [12, 12, 56, 54], mul: 1 },
  { key: "big", name: "큰머리", eye: [98, 45], mouth: [98, 53], rect: [70, 0, 60, 76], mul: 0.8 },
  { key: "spike", name: "가시머리", eye: [154, 45], mouth: [162, 50], rect: [132, 12, 56, 54], mul: 1 },
];
const CHEST = [98, 86];
const VOLLEYS = [12, 27, 42, 57, 72, 87, 102, 117, 132, 147]; // D-48: the longer fight keeps its volleys to the end
// D-45 (user, amended): heads 400 each (old 100 x4; the big head still takes 0.8x), every energy loss x0.7
const HEAD_HP = 380, ENERGY_K = 0.7; // D-146 (user): head HP 5 % lower (was 400)
const CHARGE_CD = 6; // D-76: seconds between charged beams (DESIGN_ADD 15)
const FLOOR_T = 43, END_T = 140; // D-48: energy floor and forced-end times for the 400 HP fight (were F50 / F110)
// D-45 2-3 -> D-252 (user): the help tier. Cheolhwa hits 10% harder per tier, stacked: x1.1^(tier-1), tiers 1..6
// (1.00 ... 1.61). Counter in its own key (not the save, D-06): +1 when a fight starts, it stops at tier 6 and stays
// there through wins, retries and reloads; only a new game (main.js newGame -> resetRetry) puts it back to tier 1.
// Stored value: 0..5 = fights started (tier = value + 1); 6 = tier 6 and its one-time "auto-targeting on" line said.
const RETRY_KEY = "ashen-gw-retry", TIER_MAX = 6;
// (pre-final cleanup: the __gwRetry.set test override removed; __gwRetry is read-only)
function retryCount() { try { return Math.max(0, parseInt(localStorage.getItem(RETRY_KEY) || "0", 10) || 0); } catch { return 0; } }
function setRetryCount(n) { try { localStorage.setItem(RETRY_KEY, String(n)); } catch { /* private mode */ } }
function gwAttempt() { return Math.min(TIER_MAX, retryCount() + 1); }
function atkMulFor(a) { return Math.pow(1.1, a - 1); }
// returns the tier of the fight that starts now; ev.autoFirst = this is the first fight ever at tier 6
function retryOnFightStart() { const c = retryCount(), a = gwAttempt(); ev.autoFirst = a === TIER_MAX && c < TIER_MAX; setRetryCount(Math.min(TIER_MAX, c + 1)); return a; }
function retryOnWin() { /* D-252: a victory no longer starts the count over */ }
export function resetRetry() { try { localStorage.removeItem(RETRY_KEY); } catch { /* private mode */ } } // D-252: a new game only
// Soot's per-attempt moods and lines exist for 1..5. Tier 6 (council D-252 r1): drunk (5) until the first plaza win, then the
// off-duty grumble (4) - the drunk gag pays off piled-up failures and would wear out if it lasted forever after a win
const voiceTier = (a) => a >= TIER_MAX ? (curGame && curGame.state && curGame.state.flags.gwWins > 0 ? 4 : 5) : Math.min(5, a);
window.__gwRetry = { get: gwAttempt, count: retryCount }; // read-only (final review evidence)
window.__gw3 = { get ev() { return ev; } };
// EV-CM: what the cameos may read and call (they never touch the fight)
const cameoApi = {
  get ev() { return ev; }, play: (n, v, r) => snd(n, v, r), voiceGain: VOICE_GAIN, toSx: (x) => toSx(x), toSy: (y) => toSy(y),
  shake: (a, t) => shake(a, t), bubble: (t, x, y, d) => bubble(t, x, y + Math.round(ev.cam), d), headPos: (i) => headPos(ev.heads[i], i),
  aliveHead: () => { const i = [1, 0, 2].find((j) => !ev.heads[j].down); return i == null ? null : i; },
  alive: () => [0, 1, 2].filter((j) => !ev.heads[j].down), // D-258: helpers pick a free head
  quiet: () => ev.clock > vo.until + 0.3 && ev.clock > vo.subUntil - 0.5,
  // D-252: Sifu helps - the tier, his blows (through hurtHead, x the tier multiplier) and the stun on his last blow (shared rules)
  tier: () => ev.attempt || 1, atkMul: () => ev.atkMul || 1,
  hurt: (i, dmg) => hurtHead(i, dmg, "sifu"), stun: (i, dur) => stunHead(i, dur),
  // now and then (half the combos, 25 s apart, only into a quiet moment - forced past the reaction gap, which otherwise always ate it)
  cheer: () => { if (ev.phase !== "fight" || Math.random() >= 0.5 || ev.clock - (ev.sifuCheer ?? -99) < 25 || !(ev.clock > vo.until + 0.3 && ev.clock > vo.subUntil)) return; ev.sifuCheer = ev.clock; ai(Math.random() < 0.5 ? 91 : 92, { force: true }); },
}; // test hook (WP-90): read the running event state
// D-45-2 (user): a head hit by a singijeon volley is stunned. Council numbers (D-49): 2.5 s, the big head 2.0 s;
// no stacking while stunned, then STUN_IMMUNE s of immunity so volleys every 15 s can never chain into a lock.
const STUN = 2.5, STUN_BIG = 2.0, STUN_IMMUNE = 4.0;
function stunHead(i, dur) { // dur: D-252 Sifu's own stun length (the volleys keep STUN / STUN_BIG)
  const hd = ev.heads[i];
  if (hd.down || hd.stun > 0 || (hd.stunImm && ev.clock < hd.stunImm)) return false;
  hd.stun = dur != null ? dur * (hd.mul < 1 ? STUN_BIG / STUN : 1) : hd.mul < 1 ? STUN_BIG : STUN;
  const a = ev.atk;
  if (a && ((a.type === "breath" && a.i === i) || (a.type === "ash" && i === 1))) { hd.wantTilt = 0; ev.atk = null; } // its own attack stops at once
  // stun read: a dull knock and a low daze groan (placeholder until the audio lane makes gw_stun)
  snd("gw_hit", 0.55, 0.55); snd(["gw_roar_b", "gw_roar_a", "gw_roar_c"][i], 0.25, 0.7);
  const q = headPos(hd, i);
  for (let k = 0; k < 10; k++) ev.parts.push(part(q.x, q.y - 8, rnd(-40, 40), rnd(-50, -10), rnd(0.3, 0.6), "#ffe6a0", 1, 60));
  (ev.stunLog = ev.stunLog || []).push({ head: hd.name, start: +ev.F.toFixed(2) });
  return true;
}
// ---------- the death (DESIGN_ADD 3A.2, D-53) and the victory (4.1, D-34/D-35) - one timeline W, D8.0 = W8.0 (EV-W3, V1 beats in V3 pixels) ----------
const LAND = { x: 5, y: 6.55 }; // the gate axis (screen x 160), in the gap of the troupe's semicircle
const easeIO = (k) => { k = clamp(k, 0, 1); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
function beginWin(game, lastI) {
  if (ev.phase !== "fight") return;
  const st = game.state.flags;
  ev.winAttempt = voiceTier(ev.attempt || gwAttempt()); // D-252: the win line files are 1..5
  ev.bestTime = ev.F; ev.won = true; ev.firstWin = !st.gwVictory;
  retryOnWin();
  // D-253 (user): the win pays EXP at once - +30 the first time (flag in the save's flags, so a new game starts over), +10 after.
  // The win scene hides the LV / EXP HUD (ownsHud); the level is already up when it comes back.
  const expN = st.gwExpFirst ? 10 : 30; st.gwExpFirst = true;
  game.gainExp(expN); game.popExp(expN, { sx: 160, sy: 70 }); ev.expGiven = expN;
  setPhase("win");
  ev.lastHead = lastI ?? 1; ev.wPrev = -1; ev.skipHold = 0;
  ev.fEndClock = ev.clock; vq.length = 0; for (const k in dropAt) delete dropAt[k];
  ev.atk = null; ev.balls = []; ev.rings = []; ev.beams = []; ev.missiles = []; ev.arrows = []; ev.vTell = null;
  for (const hd of ev.heads) { hd.wantTilt = 0; hd.tilt = 0; hd.stun = 0; hd.dx = 0; }
  const h = ev.hero;
  h.mQueue = []; h.holdT = 0; h.charged = false; h.boostT = 0; h.hurtT = 0; h.inv = 0; h.kx = h.ky = 0; h.vx = h.vy = 0; h.moving = false;
  ev.hx0 = h.x; ev.hy0 = h.y; ev.alt0 = h.alt || 16; ev.rise0w = ev.rise;
  sootStop(0.02); // the kill cuts every sound, Soot too (D1)
  touchLabels(false);
  romanLog("lastHead", { head: ev.heads[ev.lastHead].name, attempt: ev.winAttempt, first: ev.firstWin });
}
function tickWin(game, dt) {
  const W = ev.t, h = ev.hero, p = ev.wPrev ?? -1;
  const cue = (x) => p < x && W >= x;
  ev.wPrev = W;
  ev.atk = null;
  // replays of a won fight may skip: through the death to W8.0, through the landing and cheer to W16.0 (3A / 4.1)
  if (!ev.firstWin && W > 0.4 && W < 16) {
    if (skipHeld()) ev.skipHold += dt; else ev.skipHold = 0;
    if (ev.skipHold > 0.6) { ev.skipHold = 0; return winSkip(W < 8 ? 8.0 : 16.0); }
  }
  // D1 the last blow: everything stops, the cut of the metal, the head cracks; letterbox in 0.3 s
  if (cue(0)) {
    musicStop(0); cutAllSfx(0.02); if (rumble) { stopSnd(rumble, 0.02); rumble = null; }
    if (ev.breathLoop) { stopSnd(ev.breathLoop, 0.02); ev.breathLoop = null; }
    snd("gw_battle_metal_cut", 1.0); snd("gw_head_crack", 1.0);
    ev.invFlash = ev.real; ev.cross = { t0: ev.real, at: headPos(ev.heads[ev.lastHead], ev.lastHead) };
    ev.lbTarget = 1;
    romanLog("D0", { metalCut: !!BUF.gw_battle_metal_cut });
  }
  // D2: one silent second, then the death roar
  if (cue(1.4)) { snd("gw_roar_death", 0.9); romanLog("D1.4 roar"); }
  // D3 the body lurches to the horned side, the hands lose the wall finger by finger
  if (cue(2.2)) {
    ev.deathHands = { t0: ev.clock };
    ev.wRumble = snd("gw_rumble", 0.5, 1, 0, { loop: true }); // AU-4b 0.2 -> 0.5; D-85: starts 6 dB low, up by D3.5
    if (ev.wRumble) { const t = audio.ctx.currentTime; ev.wRumble.g.gain.setValueAtTime(0.5, t); ev.wRumble.g.gain.linearRampToValueAtTime(2.0, t + 1.3); }
  }
  for (let side = 0; side < 2; side++) for (let f = 0; f < 4; f++) {
    const at = 2.4 + side * 0.6 + f * 0.12;
    if (cue(at)) snd(["gw_stone_scrape", "gw_stone_scrape_2", "gw_stone_scrape_3"][(side * 4 + f) % 3], 0.5, rnd(0.95, 1.05));
    if (f === 3 && cue(at + 0.3)) { snd("gw_handgrab", 0.4, 0.7, 0, { dur: 0.6 }); debris(side ? 252 : 68, WALL_Y); }
  }
  ev.lurch = W > 2.2 ? -4 * ease((W - 2.2) / 1.4) : 0;
  if (W > 2.2 && W < 3.6 && Math.random() < 0.3) shake(2, 0.1);
  // D4 it sinks behind the gate tower (2.4 s ease-in, weight); D6.0 it meets the ground
  if (W > 3.6 && W < 6.0) ev.rise = lerp(ev.rise0w || 0, 150, ((W - 3.6) / 2.4) ** 2);
  if (cue(6.0)) {
    ev.rise = 150;
    ev.bodyFall = snd("gw_body_fall", 1.0);
    shake(5, 0.5);
    for (let i = 0; i < 60; i++) ev.parts.push(part(rnd(56, 264), WALL_Y - rnd(0, 6), rnd(-24, 24), rnd(-34, -8), 2, Math.random() < 0.5 ? "#968c80" : "#7a726a", 3, -4, true));
    if (ev.wRumble) { stopSnd(ev.wRumble, 1.5); ev.wRumble = null; }
  }
  // D5 ash: the beast goes back to ash (LORE) - a plume rises from behind the wall and scatters into the sky
  if (cue(6.4)) { ev.plume = { t0: W }; snd("gw_ash_rise", 0.6); romanLog("D6.4 plume"); }
  if (W > 6.4 && W < 12.5) ashRain(W < 8 ? 0.5 : 1);
  if (cue(7.6)) { if (ev.bodyFall) stopSnd(ev.bodyFall, 0.4); romanLog("D7.6 fade"); }
  // the hero drifts onto the gate axis while the sky empties (4.1 W2 slide, moved after the fall)
  if (W > 6.4 && W < 8.0) { const k = easeIO((W - 6.4) / 1.6); h.x = lerp(ev.hx0, LAND.x, k); h.y = lerp(ev.hy0, LAND.y, k); h.face = 1; }
  // W7 the view tilts down to the hero (V3 has no zoom: the 4.1 push-in is a 24 px tilt over 2.5 s)
  if (cue(8.0)) ev.camTarget = CAM - 24;
  // W8.6 Soot's about-face for the attempt that won (EV-S)
  if (cue(8.6)) { ai(0, { kind: "win" }); romanLog("W8.6 win line", { attempt: ev.winAttempt, file: "gw_ai_win_" + ev.winAttempt }); }
  if (cue(10.0)) { snd("gw_jing", 0.6, 1, 0, { pan: 0.4 }); ev.jingDropped = false; } // the dropped jing picked up and struck, off screen right
  // W8 landing: down from the sky (16 -> 0 px, 1.2 s), one wobble; the troupe comes back to its semicircle (2.0 s)
  if (W >= 10.5 && W < 11.7) { h.x = LAND.x; h.y = LAND.y; h.alt = ev.alt0 * (1 - easeIO((W - 10.5) / 1.2)); }
  if (cue(10.5)) {
    snd("gw_jet", 0.4, 0.8, 0, { dur: 0.4 });
    ev.fleeT = null; ev.frozen = true;
    for (const n of ev.troupe) { n.hidden = false; n.from = { x: n.side < 0 ? -0.8 : 10.8, y: n.home.y + 0.5 }; n.retT = W; n.retK = 0; }
    CAMEO.comeBack(ev); romanLog("W10.5 troupe back");
  }
  for (const n of ev.troupe) if (n.retT != null && n.retK < 1) {
    n.retK = clamp((W - n.retT) / 2.0, 0, 1);
    const k = easeIO(n.retK);
    n.x = lerp(n.from.x, n.home.x, k); n.y = lerp(n.from.y, n.home.y, k); n.flip = n.side < 0;
    if (n.retK >= 1) n.flip = false;
  }
  if (cue(11.7)) { h.alt = 0; h.landed = ev.clock; sfx("clang", 0.4 * EV_TRIM, 0.6); shake(1, 0.2); } // D-171 2
  // W9 cheer: a still frame on the axis, the troupe strikes up, the victory piece (M4)
  if (cue(13.0)) {
    ev.frozen = false;
    snd("gw_sm_eolssigu", 1.0 * VOICE_GAIN, 1, 0, { voice: true }); snd("gw_crowd_cheer", 0.6);
    musicPlay("gw_victory", { vol: 0.75 }); ev.cheer = ev.clock; CAMEO.cheer(ev); romanLog("W13 cheer");
  }
  // W10a the reward: the shoulder pod's four missiles come out, hover, lose their way, and dive into the left palm (D-34)
  const full = ev.firstWin;
  if (cue(16.0)) { ev.reward = { t0: W, full }; for (let i = 0; i < 4; i++) snd("gw_armor_lock2", 0.4, 1 + 0.05 * i, 0, { delay: 0.1 * i }); }
  const pop = full ? 16.4 : 16.2, dive = full ? 16.9 : 16.45, circ = full ? 17.1 : 16.65;
  if (cue(pop)) for (let i = 0; i < 4; i++) snd("gw_missile", 0.4, rnd(0.97, 1.03), 0, { delay: 0.06 * i });
  if (full && cue(16.6)) snd("summon_pop", 0.3, 0.8, 0, { dur: 0.15 });
  if (cue(dive)) snd("cheol_swallow", 0.8);
  if (cue(circ)) { snd("summon_circle", 0.6); ev.circle = W; h.win = true; }
  if (cue(17.3)) ai(16);
  // W10b the reward card (first win) or one line; the music dips 3 dB under it and comes back on game time
  if (cue(17.6)) { snd("gw_reward_sting", 0.8); snd("gw_flash", 0.5); musicVol(0.75 * 0.71, 0.05); ev.card = { t0: W, full }; }
  if (cue(17.9)) musicVol(0.75, 0.3);
  // W11 the portal: Soot's bill first, then the pull (18 must finish before it)
  if (cue(21.5)) { ai(18); snd("gw_portal", 0.9); ev.portal = { t0: ev.clock }; ev.suckAt = Math.max(22.8, W + Math.max(0, vo.until - ev.clock) + 0.2); }
  if (ev.suckAt && W >= ev.suckAt && !ev.suck) { ev.suck = ev.clock; ev.suckW = W; musicStop(1.2); romanLog("W suck", { at: +W.toFixed(2) }); }
  if (ev.suck) {
    const a = W - ev.suckW;
    h.scale = Math.max(0.2, 1 - a * 0.8);
    if (a > 0.6 && wo.target !== 1) { wo.target = 1; wo.speed = 1 / 0.6; }
    if (a > 1.25 && !ev.homing) { ev.homing = true; finish(game); return; }
  }
  if (ev.portal && Math.random() < 0.6) {
    const c = portalCenter(), an = rnd(0, TAU), r = rnd(40, 60);
    ev.parts.push(part(c.x + Math.cos(an) * r, c.y + Math.sin(an) * r, -Math.cos(an) * 50, -Math.sin(an) * 50, 0.6, Math.random() < 0.5 ? "#9a948c" : "#dff0ff", 1, 0));
  }
}
function ashRain(k) {
  // W7 (and from D5): grey flakes over the whole view, about 90 alive (V1 120 on a wider view)
  const want = 90 * k;
  let have = 0;
  for (const q of ev.parts) if (q.ash) have++;
  for (let i = have; i < want && i < have + 4; i++) {
    const q = part(rnd(RX0, RX1), -CAM - rnd(0, 30), rnd(-5, 5), rnd(12, 22), 14, Math.random() < 0.5 ? "#c8c4bc" : "#96928c", 1, 0);
    q.ash = true; ev.parts.push(q);
  }
}
function winSkip(to) {
  const h = ev.hero;
  cutAllSfx(0.1); if (ev.wRumble) { stopSnd(ev.wRumble, 0.1); ev.wRumble = null; }
  sootStop(0.05);
  ev.rise = 150; ev.plume = null; ev.deathHands = null; ev.lurch = 0; ev.lbTarget = 1; ev.camTarget = CAM - 24;
  h.x = LAND.x; h.y = LAND.y; h.face = 1;
  if (to >= 16) {
    h.alt = 0; h.landed = ev.clock;
    ev.fleeT = null; ev.frozen = false; ev.jingDropped = false;
    for (const n of ev.troupe) { n.hidden = false; n.x = n.home.x; n.y = n.home.y; n.retT = null; n.retK = 1; n.flip = false; }
    CAMEO.reset(); musicPlay("gw_victory", { vol: 0.75, offset: 3.0 });
  }
  ev.t = to; ev.wPrev = to - 1e-4;
  romanLog("skip", { to });
}
// drawn in the room (drawOverlay): the white cross of the last blow, the reward missiles, the summoning circle
function drawWinRoom(g) {
  if (ev.phase !== "win") return;
  const W = ev.t, h = ev.hero;
  if (ev.cross && ev.real - ev.cross.t0 < 0.45) {
    const a = 1 - (ev.real - ev.cross.t0) / 0.45, x = Math.round(ev.cross.at.x), y = Math.round(ev.cross.at.y), L = Math.round(46 + 26 * (1 - a));
    g.save(); g.globalCompositeOperation = "lighter";
    g.fillStyle = `rgba(255,220,160,${0.35 * a})`; g.fillRect(x - L, y - 2, L * 2 + 1, 5); g.fillRect(x - 2, y - L, 5, L * 2 + 1);
    g.fillStyle = `rgba(255,255,250,${a})`; g.fillRect(x - L, y, L * 2 + 1, 1); g.fillRect(x, y - L, 1, L * 2 + 1);
    g.restore();
  }
  const R = ev.reward, b = heroPx(h);
  if (R && h.scale > 0.9) {
    const full = R.full, pop = full ? 16.4 : 16.2, dive = full ? 16.9 : 16.45, end = dive + 0.2;
    const pod = { x: b.x - h.face * 4, y: b.y - h.alt - 34 }, palm = { x: b.x + h.face * 6, y: b.y - h.alt - 19 };
    for (let i = 0; i < 4; i++) {
      if (W < 16.0 + 0.1 * i) continue;
      if (W < pop + 0.06 * i) { g.fillStyle = "#ff8a2a"; g.fillRect(Math.round(pod.x + (i - 1.5) * 2), Math.round(pod.y), 1, 1); continue; } // the launch tubes light one by one
      if (W > end) continue;
      const hx = pod.x + (i - 1.5) * 5, hy = pod.y - 28; // hover 28 px over the head (4.1 V3)
      let x, y, ang = -Math.PI / 2;
      const up = clamp((W - pop - 0.06 * i) / 0.12, 0, 1);
      if (W < dive) { x = lerp(pod.x, hx, up); y = lerp(pod.y, hy, up); if (full && W > 16.6) x += Math.round(Math.sin(ev.clock * 23 + i * 1.7)); }
      else { const k = clamp((W - dive) / 0.2, 0, 1) ** 2; x = lerp(hx, palm.x, k); y = lerp(hy, palm.y, k); ang = Math.atan2(palm.y - hy, palm.x - hx); }
      x = Math.round(x); y = Math.round(y);
      drawMissile(g, x, y, ang, 4); // the same steel as the fight and the summon (DESIGN_ADD 5.3, V3 4 px)
    }
    if (W >= end && W < end + 0.25) { g.fillStyle = "#ff9632"; for (let i = 0; i < 4; i++) g.fillRect(Math.round(palm.x + (i - 1.5) * 2), Math.round(palm.y), 1, 1); }
  }
  if (ev.circle != null && W - ev.circle < 0.5) { // the summoning circle under the palm: a blood-red ring, four bars of ember
    const a = 1 - (W - ev.circle) / 0.5, cx = Math.round(b.x + h.face * 7), cy = Math.round(b.y + 1);
    g.save(); g.globalAlpha = a;
    g.strokeStyle = "#7a1c18"; g.lineWidth = 1; g.beginPath(); g.ellipse(cx + 0.5, cy + 0.5, 10, 4, 0, 0, TAU); g.stroke();
    g.fillStyle = "#ff8a2a"; for (let i = 0; i < 4; i++) g.fillRect(cx - 5 + i * 3, cy - 2, 1, 5);
    g.restore();
  }
}
// behind the gate: the ash plume (3A D5)
function drawPlume(g) {
  if (ev.phase !== "win" || !ev.plume || !IM.gw_death_ash_plume) return;
  // D-144 2: three columns (the body spans the wall: x 90 / 160 / 230), the middle one first and biggest; each in view 2.2 s
  const im = IM.gw_death_ash_plume, base = WALL_Y + 6; // the V3 gate tower hides the plume foot
  for (const [cx, delay, sc] of [[160, 0, 1], [90, 0.15, 0.8], [230, 0.25, 0.8]]) {
    const a = ev.t - 6.4 - delay, k = ease(a / 1.6);
    const al = Math.min(clamp(a / 0.3, 0, 1), 1 - clamp((a - 1.2) / 1.0, 0, 1));
    if (al <= 0) continue;
    const ph = Math.round(im.height * (1.0 + 0.7 * k) * sc), pw = Math.round(im.width * (1.5 + 0.3 * k) * sc);
    g.save(); g.globalAlpha = al; g.drawImage(im, cx - Math.round(pw / 2), base - ph, pw, ph); g.restore();
  }
}
// screen-space text over the canvas (DOM, sharp): 3A.1 "remaining heads N" and the 4.1 reward card
function drawWinDom() {
  if (ev.phase === "win" && dom.hudlab) show("hudlab", false); // D-152 3: drawHud no longer runs, its labels go too
  const dh = ev.downHud && ev.phase === "fight" && ev.clock - ev.downHud.t0 < 0.8 ? ev.downHud : null;
  const d1 = mk("downhud", `left:0;width:100%;top:${u(60)};text-align:center;font-size:${u(13)};font-weight:bold;color:#ffd27a;text-shadow:0 0 ${u(2)} #000,0 0 ${u(3)} #000;`);
  setHtml("downhud", dh ? `남은 머리 ${dh.n}` : "");
  show("downhud", !!dh);
  const c = ev.card, a = c ? ev.t - c.t0 : -1, on = c && a >= 0 && a <= 3.9 && ev.phase === "win";
  const d2 = mk("card", `left:0;width:100%;top:${u(150)};text-align:center;color:#fff4e0;text-shadow:0 0 ${u(2)} #000,0 0 ${u(3)} #000;`);
  if (on) {
    const k = ease(a / 0.3), fade = Math.min(1, (3.9 - a) / 0.4);
    const devl = input.last === "pad" ? "RT" : input.last === "touch" ? "鐵 버튼" : "L · 가운데 클릭"; // UI-CH D-160
    setHtml("card", c.full
      ? `<div style="background:rgba(8,6,6,.55);padding:${u(4)} 0"><div style="font-size:${u(14)};font-weight:bold;transform:scale(${(0.8 + 0.2 * k).toFixed(3)})">철화 소환(鐵火召喚)</div>` +
        `<div style="font-size:${u(7)};color:#e8dcc8;margin-top:${u(2)}">갑주의 미사일 넷이 손바닥에 새겨졌다. 부르면 온다.</div>` +
        (window.__cheolSummon ? `<div style="font-size:${u(6.5)};color:#ffcf9a;margin-top:${u(2)}">${devl} — 소환진에서 철화 미사일 넷을 부른다</div>` : "") + `</div>`
      : `<div style="background:rgba(8,6,6,.55);padding:${u(4)} 0;font-size:${u(8)}">손바닥의 소환진이 다시 한 번 달아올랐다.</div>`); // D-152 4: the same band as the first card
    d2.style.opacity = String(fade);
  }
  show("card", !!on);
}

export function busy() { return !!ev && ev.phase !== "s0"; }
export function ownsHud() { return !!ev && ev.phase === "win"; } // D-144 3: the victory hides the game HUD (LV / EXP)

function newRun(game) {
  const f = game.state.flags;
  return {
    phase: "s0", t: 0, ci: 0, clock: 0, idle: 0, cam: 0, camTarget: 0, lb: 0, lbTarget: 0,
    first: !f.gwSeen, rerun: !!f.gwEventSeen || seenThisSession, wantStart: false, wantSam: true, paused: false,
    troupe: [], frozen: false, jingDropped: false,
    hands: { L: null, R: null }, rise: 999, eyes: [-1, -1, -1], headLift: 0,
    heads: HEADS.map((h) => ({ ...h, hp: HEAD_HP, stun: 0, stunImm: 0, down: false, flash: 0, tilt: 0, dx: 0, eyeOn: -1 })),
    parts: [], beams: [], missiles: [], arrows: [], balls: [], rings: [], pops: [],
    energy: 100, warned: {}, F: 0, atk: null, atkCd: 3, flinch: 0, shockT: 30, queueShock: 0, volley: 0, downs: 0, headsAll: false,
    hero: null, flash: 0, pulseShake: 0,
  };
}

// ---------- hooks from content.js ----------
export function populate(game) {
  loadImages();
  loadSounds();
  ev = newRun(game);
  CAMEO.load(); CAMEO.reset(); // EV-CM
  sootReset();
  ev.troupe = TROUPE.map(([spr, x, y, side], i) => {
    const n = {
      kind: "npc", sprite: "gw_blank", x, y, r: 0.24, home: { x, y }, noTurn: true, flip: false, wt: 99, img: spr, side, ph: i * 0.37,
      act: i === 0 ? async () => { if (ev) ev.wantStart = true; } : null,
    };
    game.npcs.push(n);
    return n;
  });
}
export async function onEnter(game) {
  if (!ev) return;
  playBgm("none", 0.6);
  startSamulnori();
  if (ev.first) await game.say(["…문 앞에서 사물놀이패가 판을 벌이고 있다. 꽹과리 소리가 하늘을 찢는다."]);
}
function startSamulnori() {
  if (!ev || !ev.wantSam || !BUF.gw_samulnori) return;
  ev.wantSam = false;
  musicPlay("gw_samulnori", { vol: 1.0, loop: true, loopEnd: 74.0, fade: 0.8 }); // AU-4b: vol 1.0, skip the dead last second
}

// ---------- cue runner ----------
function setPhase(p) { ev.phase = p; ev.t = 0; ev.ci = 0; }
function runCues(list) {
  const ph = ev && ev.phase;
  while (ev && ev.phase === ph && ev.ci < list.length && ev.t >= list[ev.ci][0]) { const c = list[ev.ci++]; c[1](); }
}
function shake(a, t) { if (curGame) curGame.shake(a, t); }
function flash(a, d) { if (curGame) curGame.whiteFlash(a, d); }
let curGame = null;

// ---------- per-frame update (main.js) ----------
// ---------- D-70: the hint near the den gate (f5, gate at 5,2.2) - same lines and rules as V1 ----------
const HINT_LINES = ["어디선가 타악기 소리가 들린다....", "둥, 둥… 북소리가 가까워진다.", "빛 너머에서 꽹과리가 부른다."];
const DEN_GATE = { x: 5, y: 2.2 }, HINT_R = [5.5, 3.6, 2], HINT_FAR = 6.5; // f5 is small: leaving the room also re-arms
const hint = { shown: [false, false, false], farT: 0, lastFirst: -99, text: null, t0: 0, leak: null };
window.__hintLog = window.__hintLog || [];
function leakStop() {
  if (!hint.leak) return;
  const { s, g } = hint.leak, t = audio.ctx.currentTime; hint.leak = null;
  try { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.4); s.stop(t + 0.45); } catch { /* stopped */ }
}
function denHint(game, dt) {
  const ok = game.room && game.room.id === "f5" && game.mode === "play" && game.state && game.state.flags.wolfDone && game.player;
  if (!ok) { leakStop(); hint.shown = [false, false, false]; return; }
  const now = performance.now() / 1000, p = game.player, d = Math.hypot(p.x - DEN_GATE.x, p.y - DEN_GATE.y);
  if (d < HINT_FAR + 1 && BUF.gw_samulnori && audio.ctx && !hint.leak) {
    const c = audio.ctx, s = c.createBufferSource(), lp = c.createBiquadFilter(), g = c.createGain();
    s.buffer = BUF.gw_samulnori; s.loop = true; lp.type = "lowpass"; lp.frequency.value = 400; g.gain.value = 0;
    s.connect(lp); lp.connect(g); g.connect(audio.sfxGain); s.start(0, 8);
    hint.leak = { s, g, lp };
  }
  if (hint.leak) {
    const k = Math.max(0, Math.min(1, 1 - d / (HINT_FAR + 1))), t = audio.ctx.currentTime;
    hint.leak.g.gain.setTargetAtTime(0.26 * Math.pow(k, 1.5), t, 0.15);
    hint.leak.lp.frequency.setTargetAtTime(350 + 2200 * k * k, t, 0.15);
    if (d > HINT_FAR + 2) leakStop();
  }
  if (d > HINT_FAR) { hint.farT += dt; if (hint.farT > 3) hint.shown = [false, false, false]; } else hint.farT = 0;
  for (let i = HINT_R.length - 1; i >= 0; i--) {
    if (d < HINT_R[i] && !hint.shown[i]) {
      for (let j = 0; j <= i; j++) hint.shown[j] = true;
      if (i === 0 && now - hint.lastFirst < 25) break;
      if (i === 0) hint.lastFirst = now;
      hint.text = HINT_LINES[i]; hint.t0 = now;
      window.__hintLog.push({ v: 3, line: i, text: HINT_LINES[i], d: +d.toFixed(2), t: +now.toFixed(2) });
      break;
    }
  }
}
function drawHint(g) {
  if (!hint.text) return;
  const a = performance.now() / 1000 - hint.t0, k = a < 0.4 ? a / 0.4 : a < 3.4 ? 1 : 1 - (a - 3.4) / 0.6;
  if (k <= 0) { hint.text = null; return; }
  g.save(); g.globalAlpha = k;
  g.font = "italic bold 8px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 2.5; g.strokeStyle = "rgba(0,0,0,0.8)"; g.lineJoin = "round";
  g.strokeText(hint.text, W / 2, H - 30); g.fillStyle = "#f4e6c8"; g.fillText(hint.text, W / 2, H - 30);
  g.restore();
}
export function tick(game, dt) {
  dt = Math.max(0, dt || 0); // frame timestamps can step back a hair
  curGame = game;
  if (game.room && (game.room.id === "f5" || game.room.id === "gw")) { loadImages(); loadSounds(); }
  denHint(game, dt); // D-70
  updateWhiteOut(dt);
  if (!ev) return;
  if (!game.room || game.room.id !== "gw" || game.mode !== "play" || !game.state) {
    if (ev.phase !== "done") cleanup(game);
    return;
  }
  if (ev.phase === "done") return;
  if (ev.wantSam) startSamulnori();
  // the event's own pause (the main menu is closed while a scene runs)
  if (ev.phase !== "s0" && wasPressed("menu")) setPause(!ev.paused);
  if (ev.paused) { if (wasPressed("confirm") && !wasPressed("attackMouse")) setPause(false); else { const k = dom.pause && dom.pause.querySelector(".gwpk"); if (k && k.textContent !== pauseKeys()) k.textContent = pauseKeys(); } return; } // UI-CH D-160: the resume line follows the device
  // EV-W3 (same as V1): ev.real counts real seconds; the fight runs on a scaled dt (head-fall slow-mo, hit-stops, 14.8-3/-4);
  // the death and victory timeline W keeps real seconds while what moves on screen takes the slow-mo (ev.vdt)
  ev.real = (ev.real || 0) + dt;
  const rawDt = dt, vis = timeScale();
  if (ev.phase !== "win") dt *= vis;
  ev.vdt = rawDt * vis;
  ev.clock += ev.phase === "win" ? ev.vdt : dt;
  ev.t += dt;
  ev.cam += (ev.camTarget - ev.cam) * Math.min(1, dt * 3.2);
  if (Math.abs(ev.camTarget - ev.cam) < 0.4) ev.cam = ev.camTarget;
  ev.lb = clamp(ev.lb + Math.sign(ev.lbTarget - ev.lb) * dt / 0.4, 0, 1);
  for (const h of ev.heads) h.flash = Math.max(0, h.flash - dt);
  ev.flash = Math.max(0, ev.flash - dt);
  updateParts(ev.phase === "win" ? ev.vdt : dt);
  for (let i = bubbles.length - 1; i >= 0; i--) if (ev.clock > bubbles[i].until) { bubbles[i].d.remove(); bubbles.splice(i, 1); }
  if (ev.phase === "fight" || ev.phase === "tf" || ev.phase === "out" || ev.phase === "win") { pumpAi(); banterTick(); quietCap(); }
  switch (ev.phase) {
    case "s0": tickS0(game, dt); break;
    case "intro": tickIntro(game, dt); break;
    case "tf": tickTF(game, dt); break;
    case "lift": tickLift(game, dt); break;
    case "fight": tickFight(game, dt); break;
    case "out": tickOut(game, dt); break;
    case "win": tickWin(game, dt); break;
  }
  if (ev) CAMEO.tick(cameoApi, ev.phase === "win" ? ev.vdt : dt); // EV-CM
}
// UI-CH D-160 1.4: how to resume, by the last-used device
const pauseKeys = () => (input.last === "pad" ? "Start · A 로 계속" : input.last === "touch" ? "≡ 로 계속" : "Esc · Enter 로 계속");
function setPause(on) {
  ev.paused = on;
  const d = mk("pause", `left:0;top:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;flex-direction:column;background:rgba(0,0,0,0.55);font-size:${u(12)};`);
  d.innerHTML = `<div style="font-weight:bold;letter-spacing:.1em">잠시 멈춤</div><div class="gwpk" style="font-size:.55em;color:#c4a052;margin-top:.6em">${pauseKeys()}</div>`;
  show("pause", on);
  if (audio.ctx) { if (on) audio.ctx.suspend(); else audio.ctx.resume(); }
}
function cleanup(game) {
  musicStop(0.3);
  cutAllSfx(0.2); sootStop(0.1);
  if (audio.ctx && audio.ctx.state === "suspended") audio.ctx.resume();
  clearDom();
  if (ev && ev.release) { const r = ev.release; ev.release = null; r(); }
  ev = null;
}

// ---------- S0: samulnori, free movement ----------
function tickS0(game, dt) {
  const p = game.player;
  const free = game.scripting === 0 && !game.dialog && !game.menu && !game.paused;
  if (!free) return;
  ev.idle += dt;
  const inRing = p.y < 6.8 && Math.abs(p.x - 5) < 2.2;
  if ((ev.wantStart || inRing || ev.idle >= 25) && ready()) startEvent(game);
}
function startEvent(game) {
  ev.wantStart = false;
  game.script(() => new Promise((res) => { if (ev) ev.release = res; else res(); }));
  const p = game.player;
  p.state = "idle"; p.t = 0; p.moving = false; p.knock = null;
  p.face = { x: 0, y: -1 };
  setPhase("intro");
}

// ---------- S1-S2: the hand and the rising wyrm ----------
let rumble = null;
const INTRO = [
  [0.0, () => { ev.lbTarget = 1; ev.camTarget = CAM; }],
  [0.8, () => {
    ev.hands.L = { t0: ev.clock };
    snd("gw_handgrab", 1.0);
    musicStop(0);                     // the samulnori stops dead
    shake(3, 0.6); flash(1, 0.05);
    debris(68, WALL_Y + 2);
  }],
  [0.9, () => { ev.frozen = true; ev.jingDropped = true; snd("gw_jing", 0.5); }],
  [1.6, () => {
    ev.hands.L.squeeze = ev.clock;
    rumble = snd("gw_rumble", 1.0); // AU-4b: file 15.6 dB lower (AU-4a), 0.4 -> 1.0
    if (rumble) { rumble.s.loop = true; const t = audio.ctx.currentTime; rumble.g.gain.setValueAtTime(1.0, t); rumble.g.gain.linearRampToValueAtTime(2.5, t + 4); }
    ev.pulseShake = 1;
  }],
  [2.2, () => { const s = heroScreen(curGame.player.x, curGame.player.y, 0); bubble("…!", s.x, s.y - 34, 1.6); }],
  [3.0, () => { musicPlay("gw_metal", { vol: 1.0 }); ev.rise0 = ev.clock; }],
  [5.0, () => { ev.heads[1].eyeOn = ev.clock; snd("gw_roar_a", 0.7); shake(1, 0.6); }],
  [6.0, () => { ev.fleeT = ev.clock; const tr = ev.troupe; for (const n of [tr[0], tr[3]]) { const s = heroScreen(n.x, n.y, 0); bubble("으아아!", s.x, s.y - 34, 1.5); } }],
  [7.5, () => { ev.heads[0].eyeOn = ev.clock; snd("gw_roar_b", 0.6); }],
  [9.0, () => { ev.heads[2].eyeOn = ev.clock; snd("gw_roar_c", 0.6); snd("gw_handgrab", 0.6); ev.hands.R = { t0: ev.clock }; debris(252, WALL_Y + 2); shake(2, 0.4); }],
  [13.5, () => { ev.headLift = -2; }],
  [14.0, () => {
    snd("gw_roar_a", 0.8); snd("gw_roar_b", 0.6); snd("gw_roar_c", 0.6);
    flash(0.7, 0.15); shake(4, 0.8);
    if (rumble) { const t = audio.ctx.currentTime; rumble.g.gain.cancelScheduledValues(t); rumble.g.gain.setValueAtTime(rumble.g.gain.value, t); rumble.g.gain.linearRampToValueAtTime(0, t + 1); rumble.s.stop(t + 1.1); rumble = null; }
    ev.pulseShake = 0;
    musicVol(0.75, 0.5);
  }],
  [15.0, () => {
    const p = curGame.player;
    p.face = { x: 0, y: 1 };
    ev.camTarget = Math.max(0, Math.min(CAM, 222 - p.y * T));
    ev.raise = ev.clock;
  }],
  [16.0, () => { musicVol(0, 0.5); }],
  [16.5, () => { musicStop(0); startTF(); }],
];
function tickIntro(game, dt) {
  runCues(INTRO);
  if (!ev || ev.phase !== "intro") return;
  if (ev.rise0 != null) ev.rise = 135 * (1 - ease((ev.clock - ev.rise0) / 10.5));
  if (ev.pulseShake && Math.random() < 0.5) shake(1, 0.05);
  // the troupe runs off to the office compounds
  if (ev.fleeT != null) {
    for (const n of ev.troupe) {
      if (n.hidden) continue;
      n.x += n.side * 3.6 * dt; n.y += 0.5 * dt; n.flip = n.side > 0;
      if (n.x < -0.8 || n.x > 10.8) n.hidden = true;
    }
  }
  if (ev.raise != null && Math.random() < 0.5) {
    const p = game.player;
    ev.parts.push(part(toSx(p.x) + rnd(-8, 8), toSy(p.y) + rnd(-2, 2), rnd(-4, 4), rnd(-30, -14), rnd(0.6, 1.2), Math.random() < 0.5 ? "#ff9a3a" : "#9a948c", 1, -10));
  }
}

// ---------- S3: the transformation bank (full screen) ----------
const CUTS = [[0.3, "gw_tf1_call"], [4.5, "gw_tf2_parts"], [6.3, "gw_tf2b_parts"], [8.1, "gw_tf3_gauntlet"], [10.1, "gw_tf4_eyes"], [13.1, "gw_tf5_pose"]];
function startTF() {
  setPhase("tf");
  ev.lbTarget = 0; ev.lb = 0;
  ev.tfp = [];
  ev.tfShake = { a: 0, until: 0 };
  ev.shout = ev.rerun && Math.random() < 0.5 ? "alt" : "main";
  ev.skipHold = 0;
}
const SHOUT_SUB = {
  main: [[0.6, 2.6, "재가 되어 타올라라! 강철로 일어서라!"], [2.9, 4.4, "갑주—점화(點火)!"]],
  alt: [[0.6, 2.8, "재여, 나의 강철이 되어라!"], [3.1, 4.6, "갑주—점화(點火)!"]],
};
const TF_CUES = [
  [0.0, () => { snd("gw_flash", 0.8); musicPlay("gw_transform", { vol: 1.0 }); }],
  [0.6, () => { voice(ev.shout === "alt" ? "gw_hero_shout_alt" : "gw_hero_shout", 1.0, { now: true }); }], // AU-4b 0.77 -> 1.0; synced to the cut: no D-130 pre-roll
  [4.6, () => snd("gw_partfly", 0.7, 1.0)], [5.0, () => snd("gw_partfly_2", 0.7, 1.0)], [5.4, () => snd("gw_partfly_3", 0.7, 1.0)], // AU-4b rotation
  [6.5, () => snd("gw_partfly_2", 0.7, rnd(0.97, 1.03))],
  [7.6, () => { snd("gw_armor_lock", 0.9); ev.tfFlash = { t: ev.t, d: 0.1 }; }],
  [8.4, () => { snd("gw_armor_lock", 0.9); tfImpact(3); }],
  [9.0, () => { snd("gw_armor_lock2", 0.9); tfImpact(3); }],
  [11.2, () => { snd("gw_flash", 0.8); }],
  [11.6, () => { ai(!ev.rerun ? 2 : (curGame.state.flags.gwRuns || 0) >= 2 && Math.random() < 0.5 ? 74 : 14); }], // 6.7: 74 from the third run, half the time
  [13.1, () => { boom(0.5); ev.tfFlash = { t: ev.t, d: 0.15 }; }],
  [13.3, () => { ev.tfShake = { a: 4, until: ev.t + 0.35 }; }],
  [13.6, () => { if (ev.skipped && !vo.said[14]) ai(14); }], // a skipped replay still gets Soot's greeting
  [15.0, () => { snd("gw_flash", 0.8); ev.titleT = ev.clock; }],
  [19.6, () => { flash(1, 0.15); show("title", false); show("cine", false); show("skip", false); startLift(curGame); }],
];
function tfImpact(a) {
  ev.tfShake = { a, until: ev.t + 0.15 };
  for (let i = 0; i < 22; i++) {
    const an = rnd(0, TAU), v = rnd(40, 160);
    ev.tfp.push(part(rnd(170, 230), rnd(90, 130), Math.cos(an) * v, Math.sin(an) * v - 30, rnd(0.3, 0.7), i % 3 ? "#ffcf6a" : "#fff4d0", 1, 160));
  }
}
function tickTF(game, dt) {
  // a second viewing can be skipped to the final pose by holding attack/confirm
  if (ev.rerun && ev.t < 13.1) {
    ev.skipHold = skipHeld() ? ev.skipHold + dt : 0;
    if (ev.skipHold >= 0.6) {
      ev.t = 13.1;
      while (ev.ci < TF_CUES.length && TF_CUES[ev.ci][0] < 13.1) ev.ci++;
      if (mus.cur && BUF.gw_transform) musicPlay("gw_transform", { vol: 1.0, offset: 13.1 });
      if (vo.h) stopSnd(vo.h, 0.05);
      ev.skipHold = 0; ev.skipped = true;
    }
  }
  runCues(TF_CUES);
  if (!ev || ev.phase !== "tf") return;
  // embers drifting along the edges
  if (Math.random() < 0.7) {
    const side = Math.random() < 0.5;
    ev.tfp.push(part(side ? rnd(0, 40) : rnd(280, 320), rnd(TF_Y + 100, TF_Y + 185), rnd(-8, 8), rnd(-50, -20), rnd(0.8, 1.6), Math.random() < 0.6 ? "#ff8a2a" : "#ffd27a", 1, -8));
  }
  for (const q of ev.tfp) stepPart(q, dt);
  ev.tfp = ev.tfp.filter((q) => q.age < q.life);
}

// ---------- S4: lift off ----------
function startLift(game) {
  setPhase("lift");
  const p = game.player;
  ev.hero = { x: clamp(p.x, 0.8, 9.2), y: clamp(p.y, 1.2, 7.5), alt: 0, vx: 0, vy: 0, face: 1, inv: 0, hurtT: 0, boostT: 0, boostCd: 0, fireCd: 0,
    holdT: 0, charged: false, shotT: -9, missileCd: 0, mQueue: [], kx: 0, ky: 0, lastAtk: 0, hits: [], dark: 0, scale: 1 };
  ev.parked = { x: p.x, y: p.y };
  p.x = -40; p.y = -40;   // the plain hero is hidden while the armor flies
  ev.camTarget = CAM;
  snd("gw_jet", 1.0);
  for (let i = 0; i < 26; i++) {
    const an = rnd(0, TAU), v = rnd(20, 70);
    ev.parts.push(part(toSx(ev.hero.x), toSy(ev.hero.y), Math.cos(an) * v, Math.sin(an) * v * 0.4 - 10, rnd(0.4, 0.9), i % 2 ? "#ff8a2a" : "#ffd27a", 1, 20));
  }
}
function tickLift(game, dt) {
  const h = ev.hero;
  if (ev.t >= 0.5) h.alt = 16 * ease((ev.t - 0.5) / 0.8);
  thrust(h, dt);
  if (ev.t >= 1.5) startFight();
}
// D-56 (user): the fight starts when Soot's opening line has finished (+0.3 s): attacks, drain, volleys, the try count
// and the metal all start at that F0. The hero can fly and aim during the line; nothing hurts anyone. Replays may skip.
const PRE_BEAT = 0.3, PRE_MAX = 20; // D-71: speeches up to ~15 s
// D-71 (user: "숯의 첫 멘트가 너무 짧아"): the pre-battle speech, by attempt. Placeholder chains of existing Soot lines until
// the asset lane's EV-S speeches arrive (attempt 1 about 10-15 s, later attempts 6-10 s).
const PRE_SPEECH = { first: [1], again: [1] }; // D-71 chain kept, longer speech cancelled (D-72: the problem was display time)
function preClips() { return retryCount() === 0 ? PRE_SPEECH.first : PRE_SPEECH.again; }
// D-75 / EV-SA: the opening line is the per-attempt pre-battle line gw_ai_pre_1..5 (hope, let down, again?, sulking, drunk);
// EV-S3: the text and the file come from gwsoot.js PRE, chosen in ai() as kind "pre" (line 1 while ev.pre is set)
function preFight() {
  const p = ev.pre;
  if (!(ev.clock < vo.until && vo.n === p.cur) && p.q.length && !(p.hold >= 0.6)) { const n = p.q.shift(); ai(n); p.cur = n; p.clips.push({ n, t: +ev.clock.toFixed(3), dur: +(vo.until - ev.clock).toFixed(3) }); }
  const end = (vo.n === p.cur ? vo.subUntil : p.t0 + 0.5) + PRE_BEAT; // D-72: after the text has finished showing
  if (ev.rerun && attackHeld()) p.hold = (p.hold || 0) + (ev.clock - (p.last ?? ev.clock)); else p.hold = 0;
  p.last = ev.clock;
  const skip = p.hold >= 0.6;
  if (!skip && ev.clock < end && ev.clock - p.t0 < PRE_MAX) return;
  if (skip && vo.n === p.cur) {
    if (vo.h) stopSnd(vo.h, 0.05); vo.h = null; vo.until = 0; vo.subUntil = 0;
    const lv = VLOG[VLOG.length - 1]; if (lv && lv.t0 + lv.dur > ev.clock) { lv.dur = +Math.max(0, ev.clock - lv.t0).toFixed(3); lv.cut = true; lv.cutBy = "skip"; } // D-125 1
  }
  ev.pre = null; ev.F = 0;
  ev.attempt = retryOnFightStart(); ev.atkMul = atkMulFor(ev.attempt); // D-45 2-3, counted at F0
  // D-73: the battle metal - its intro bar (crash + power chord) on the downbeat, the 64 s loop joined on the audio clock after it
  if (BUF.gw_battle_metal) musicPlay("gw_battle_metal", { vol: 0.75, loop: true, intro: "gw_battle_metal_in" });
  else { snd("gw_jing", 0.7, 1.25); musicPlay("gw_metal", { vol: 1.0, offset: 11, loop: true, loopStart: 11, loopEnd: 87.27, fade: 0 }); } // AU-4b + D-171 5
  ev.f0Clock = ev.clock;
  ev.preLog.clips = p.clips; ev.preLog.lineDur = +((skip ? ev.clock : end - PRE_BEAT) - p.t0).toFixed(3);
  Object.assign(ev.preLog, { lineEnd: +(skip ? ev.clock : end - PRE_BEAT).toFixed(3), f0: +ev.clock.toFixed(3), music: +ev.clock.toFixed(3), skipped: skip, attempt: ev.attempt });
}
function startFight() {
  setPhase("fight");
  ev.F = 0;
  touchLabels(true);
  ev.cues = [];
  // D-56 (user): Soot's opening line first; the battle, the try count and the metal start when it ends (preFight)
  ev.atkMul = 1; musicVol(0.19, 0.4); // D-149 + D-181 3 (user D-180): the event tune stays under the pre-battle line at 0.19 (-12 dB from 0.75), not silence
  // D-71: Soot's pre-battle speech is a chain of clips; F0 comes 0.3 s after the last one ends
  const q = preClips(); ev.pre = { t0: ev.clock, q: q.slice(1), clips: [], cur: q[0] };
  ai(q[0]); ev.pre.clips.push({ n: q[0], t: +ev.clock.toFixed(3), dur: +(vo.until - ev.clock).toFixed(3) });
  ev.preLog = { lineStart: +ev.clock.toFixed(3), lineDur: null };
}

// ---------- S5: the fight ----------
function headPos(hd, i, mouth) {
  const p = mouth ? hd.mouth : hd.eye;
  return { x: MON.x + p[0] + hd.dx, y: MON.y + p[1] + monY() + hd.tilt + headOff(i) };
}
function headOff(i) { return ev.headLift + headPose(i).dy; }
// EV-W3 head poses (V1 headPose in V3 pixels; V3 heads only shift, they do not turn):
// 3A.1 a fallen head - jaw first 0.2 s, then the neck sags by weight (ease-in 1.0 s, 7 px), one 2 px bounce on the tiles at K1.0;
// the others stare at it for 0.6 s; 3A D2/D4 in the death - the fallen heads twitch once more, the last throws its head back, all sag
const HEAD_SIDE = [-1, 0, 1];
function headPose(i) {
  const hd = ev.heads[i];
  let dx = 0, dy = 0;
  if (hd.down) {
    const a = (ev.clock - (hd.downT ?? -9)) - 0.2, k = clamp(a / 1.0, 0, 1);
    dy = 4 + 3 * k * k;
    if (a > 1.0 && a < 1.12) dy -= 2 * Math.sin(((a - 1.0) / 0.12) * Math.PI);
  }
  if (ev.lookAt && !hd.down && ev.clock > ev.lookAt.from && ev.clock < ev.lookAt.until) dx += ev.lookAt.i < i ? -1 : 1;
  if (ev.phase === "win") {
    const W = ev.t, last = ev.lastHead, side = HEAD_SIDE[i];
    if (i !== last) {
      const tw = W - (0.6 + (i === 1 ? 0 : 0.3)); // big head first, then the next (VET)
      if (tw > 0 && tw < 0.35) dy *= 1 - 0.7 * Math.sin((tw / 0.35) * Math.PI);
    } else {
      const k = clamp((W - 0.35) / 0.5, 0, 1) * (1 - clamp((W - 1.8) / 0.4, 0, 1));
      dy = (side === 0 ? -7 : -6) * k; dx = -side * 2 * k;
    }
    const at = [4.0, 4.6, 3.6][i], k2 = clamp((W - at) / 1.2, 0, 1); // D4: the necks follow the sinking body, spiked -> horned -> big
    if (k2 > 0) { dy += 12 * k2 * k2; dx += side * 4 * k2 * k2; }
  }
  return { dx: Math.round(dx), dy: Math.round(dy) };
}
function monY() { return Math.max(0, ev.rise === 999 ? 999 : ev.rise); }
const alive = () => ev.heads.map((h, i) => i).filter((i) => !ev.heads[i].down);
const heroPx = (h) => ({ x: 40 + h.x * T, y: h.y * T });                 // shadow point (room px)
const heroBody = (h) => ({ x: 40 + h.x * T, y: h.y * T - h.alt - 18 });  // chest (room px)

function tickFight(game, dt) {
  const h = ev.hero;
  ev.F += dt;
  if (ev.pre) { ev.F = 0; preFight(); }
  if (ev.bounce && ev.clock >= ev.bounce.at) { ev.bounce = null; snd("gw_body_fall", 0.4, 1.3, 0, { dur: 0.6 }); shake(2, 0.2); } // 3A.1 K1.0: the head bounces on the roof tiles
  while (ev.cues.length && ev.F >= ev.cues[0][0]) ev.cues.shift()[1]();
  // ---- movement ----
  const mv = input.move;
  h.inv = Math.max(0, h.inv - dt); h.hurtT = Math.max(0, h.hurtT - dt);
  h.boostCd = Math.max(0, h.boostCd - dt); h.missileCd = Math.max(0, h.missileCd - dt);
  if (h.boostT > 0) {
    h.boostT -= dt;
    h.x += h.bx * 13 * dt; h.y += h.by * 13 * dt;
  } else {
    const spd = 5.3;
    h.vx += (mv.x * spd - h.vx) * Math.min(1, dt * 10);
    h.vy += (mv.y * spd - h.vy) * Math.min(1, dt * 10);
    h.x += (h.vx + h.kx) * dt; h.y += (h.vy + h.ky) * dt;
  }
  h.kx *= Math.pow(0.02, dt); h.ky *= Math.pow(0.02, dt);
  // 6.7 line 75: pressing into the edge of the flight area for more than a second
  const atEdge = (h.x <= 0.5 && mv.x < -0.2) || (h.x >= 9.5 && mv.x > 0.2) || (h.y <= 0.55 && mv.y < -0.2) || (h.y >= 7.7 && mv.y > 0.2);
  h.x = clamp(h.x, 0.5, 9.5); h.y = clamp(h.y, 0.55, 7.7);
  h.edgeT = atEdge && !ev.pre ? (h.edgeT || 0) + dt : 0;
  if (h.edgeT > 1) { h.edgeT = -9; ai(75); }
  if (Math.abs(mv.x) > 0.2) h.face = Math.sign(mv.x);
  h.moving = Math.hypot(mv.x, mv.y) > 0.2;
  // ---- boost ----
  if (wasPressed("roll") && h.boostCd <= 0) {
    const l = Math.hypot(mv.x, mv.y);
    h.bx = l > 0.2 ? mv.x / l : h.face; h.by = l > 0.2 ? mv.y / l : 0;
    h.boostT = 0.2; h.inv = Math.max(h.inv, 0.35); h.boostCd = 0.8;
    drain(2);
    h.boostInv = ev.clock + 0.35;
    const bt = (ev.boosts = (ev.boosts || []).filter((x) => ev.clock - x < 5)); bt.push(ev.clock);
    if (bt.length >= 4 && !ev.pre) ai(42); // 6.7: four boosts inside 5 s
    const j = snd("gw_jet", 0.6, 1.15, 0.3);
    if (j) j.s.stop(audio.ctx.currentTime + 0.5);
    for (let i = 0; i < 10; i++) { const b = heroBody(h); ev.parts.push(part(b.x - h.bx * 6, b.y + 14, -h.bx * rnd(30, 70) + rnd(-10, 10), -h.by * rnd(30, 70) + rnd(-10, 10), rnd(0.2, 0.45), i % 2 ? "#ffb24a" : "#ff6a10", 2, 0)); }
  }
  // ---- palm beam (hold), charged beam (hold 1.2s and release) ----
  const hold = attackHeld();
  const ccWas = h.chargeCd || 0;
  h.chargeCd = Math.max(0, ccWas - dt); // D-76: one charged beam per CHARGE_CD (tap-release cycling outran the fight)
  if (ccWas > 0 && h.chargeCd <= 0 && (h.readyPings = (h.readyPings || 0) + 1) <= 2) snd("gw_armor_lock", 0.35, 1.3); // D-76 ②: ready tick, first two per fight
  if (hold) {
    h.lastAtk = ev.F;
    h.holdT += dt;
    h.fireCd -= dt;
    if (h.fireCd <= 0) { fireBeam(h, false); h.fireCd = 1 / 6; }
    if (h.holdT >= 1.2 && !h.charged && h.chargeCd <= 0) { h.charged = true; ai(vo.said[15] ? 77 : 15); }
  } else {
    if (h.charged) { fireBeam(h, true); h.chargeCd = CHARGE_CD; }
    h.holdT = 0; h.charged = false; h.fireCd = 0;
  }
  // ---- missiles ----
  if ((wasPressed("interact") || wasPressed("heavy")) && h.missileCd <= 0) { // D-214: Y is now "heavy" on the pad; in the event X/Y both still fire missiles
    h.lastAtk = ev.F;
    drain(4); fireSalvo(h, null);
    if (!vo.said[9]) ai(9);
  } else if (ev.attempt === TIER_MAX && !ev.pre && h.missileCd <= 0 && alive().length) { // D-252 ②: tier 6 fires by itself on cooldown at the nearest live head
    const b = heroBody(h); let best = null, bd = 1e9;
    for (const i of alive()) { const q = headPos(ev.heads[i], i), d = Math.hypot(q.x - b.x, q.y - b.y); if (d < bd) { bd = d; best = i; } }
    fireSalvo(h, best); ev.autoShots = (ev.autoShots || 0) + 1; // no energy cost: the help tier pays for its own salvo
    if (ev.autoFirst && !ev.autoSaid) { ev.autoSaid = true; ai(90); } // once, the first fight ever at tier 6
  }
  while (h.mQueue.length && ev.F >= h.mQueue[0]) { h.mQueue.shift(); launchMissile(h, h.mQueue.length); }
  if (ev.F - h.lastAtk > 2.5 && (ev.F - (ev.cd12 ?? -99)) > 15 && ev.F > 8) { const idle = vo.said[12] >= 1 && BUF.gw_ai_78 && (vo.said[78] || 0) < 2 ? 78 : 12; if ((vo.n === 12 || vo.n === 78) && ev.clock < vo.until) ev.cd12 = ev.F; else if (ai(idle)) ev.cd12 = ev.F; } // D-77: was 6 s idle, 20 s apart; the 15 s count starts when the line is actually said (a busy voice queues it)
  thrust(h, dt);
  // ---- energy ----
  if (!ev.pre) drain(0.9 * dt);
  if (ev.F >= END_T) drain(3 * dt);
  if (ev.F < FLOOR_T) ev.energy = Math.max(12, ev.energy); // D-48: floor to F90 (was F50)
  if (ev.energy <= 75 && !ev.warned[75]) { ev.warned[75] = 1; ai(21); }
  if (ev.energy <= 50 && !ev.warned[50]) { ev.warned[50] = 1; ai(10); }
  if (ev.energy <= 30 && !ev.warned[30]) { ev.warned[30] = 1; snd("gw_lowenergy", 0.7); ai(22); ev.warn30 = true; } // 14.8-4: the next big hit after this gets a hit-stop + crash
  if (ev.energy < 20 && ev.F > 50 && !ev.warned[20]) { ev.warned[20] = 1; ai(23); }
  if (ev.F >= 100 && !ev.warned.f100) { ev.warned.f100 = 1; ai(76); }
  if (ev.energy <= 10 && !ev.warned[10]) { ev.warned[10] = 1; snd("gw_lowenergy", 0.7); setTimeout(() => snd("gw_lowenergy", 0.7), 700); ai(7); }
  if (!ev.pre) updateMonster(dt);
  updateShots(dt);
  if (!ev.pre) updateVolleys(dt);
  if (ev.phase === "fight" && ev.energy <= 0) startOut();
}
function drain(n) { if (ev.pre) return; ev.energy = Math.max(0, ev.energy - n * ENERGY_K); } // D-45: every energy loss runs at 0.7x
function thrust(h, dt) {
  if (h.alt < 2 || h.dark) return;
  const b = heroPx(h), n = h.boostT > 0 ? 3 : 1;
  for (let i = 0; i < n; i++) if (Math.random() < 0.6) ev.parts.push(part(b.x + rnd(-3, 3), b.y - h.alt + 2, rnd(-6, 6), rnd(20, 40), rnd(0.12, 0.3), Math.random() < 0.5 ? "#ffb24a" : "#ff6a10", 1, 0));
}

// target: the nearest standing head within 60 degrees of where the hero faces, else the nearest one
function pickTarget(h) {
  const b = heroBody(h), list = alive();
  if (!list.length) return null;
  const mv = input.move, l = Math.hypot(mv.x, mv.y);
  const dir = l > 0.3 ? Math.atan2(mv.y, mv.x) : -Math.PI / 2;
  let best = null, bd = 1e9, near = null, nd = 1e9;
  for (const i of list) {
    const q = headPos(ev.heads[i], i), d = Math.hypot(q.x - b.x, q.y - b.y);
    let da = Math.abs(Math.atan2(q.y - b.y, q.x - b.x) - dir); if (da > Math.PI) da = TAU - da;
    if (da < Math.PI / 3 && d < bd) { bd = d; best = i; }
    if (d < nd) { nd = d; near = i; }
  }
  return best ?? near;
}
function fireBeam(h, charged) {
  const b = heroBody(h), ti = pickTarget(h);
  const x0 = b.x + h.face * 9, y0 = b.y - 2;
  let x1, y1;
  if (ti != null) { const q = headPos(ev.heads[ti], ti); x1 = q.x + rnd(-3, 3); y1 = q.y + rnd(-3, 3); }
  else { x1 = MON.x + CHEST[0]; y1 = MON.y + CHEST[1] + monY(); }
  h.shotT = ev.F;
  if (x1 !== x0) h.face = Math.sign(x1 - x0) || h.face;
  ev.beams.push({ x0, y0, x1, y1, t: 0, w: charged ? 3 : 1, dur: charged ? 0.5 : 0.18 });
  // beams break ash balls on their path
  for (const ball of ev.balls) if (segDist(ball.x, ball.y, x0, y0, x1, y1) < 6) ball.dead = true;
  if (charged) {
    drain(6); shake(2, 0.3);
    snd("gw_beam", 0.7, 0.7);
    if (ti != null) { hurtHead(ti, 25 * ev.atkMul, "charge"); if (ev.phase === "fight") ai(31); }
  } else {
    drain(0.25);
    snd("gw_beam", 0.45, rnd(0.95, 1.05), 0.12);
    if (ti != null) { hurtHead(ti, 2.5 * ev.atkMul, "beam"); beamHit(); }
  }
  for (let i = 0; i < (charged ? 12 : 4); i++) ev.parts.push(part(x1, y1, rnd(-50, 50), rnd(-50, 30), rnd(0.15, 0.35), i % 2 ? "#ffcf6a" : "#ff8a2a", 1, 60));
}
// 6.7 hit lines: 12 beam hits inside 3 s -> 29, the next time -> 30
function beamHit() {
  const c = ev.clock, b = (ev.beamHits = (ev.beamHits || []).filter((x) => c - x < 3));
  b.push(c);
  if (b.length >= 12) { ev.beamHits = []; if (!vo.said[29]) ai(29); else if (!vo.said[30]) ai(30); }
}
// four missiles 0.1 s apart; ti = one head for all four (the tier-6 auto salvo) or null (spread over the live heads, as before)
function fireSalvo(h, ti) {
  h.missileCd = 6;
  for (let i = 0; i < 4; i++) h.mQueue.push(ev.F + i * 0.1);
  h.salvo = { hit: 0, gone: 0, ti, auto: ti != null };
  if (BUF.gw_pod_launch) snd("gw_pod_launch", 0.6); // AU-MS: the four-missile pod (0.11 s apart, matches the 0.1 s launches)
}
function launchMissile(h, k) {
  const b = heroBody(h);
  const list = alive();
  if (!BUF.gw_pod_launch) snd("gw_missile", 0.5, rnd(0.95, 1.05));
  ev.missiles.push({ x: b.x - h.face * 4, y: b.y - 8, vx: (k % 2 ? -1 : 1) * rnd(30, 60), vy: -rnd(90, 120), t: 0, ti: h.salvo && h.salvo.ti != null && !ev.heads[h.salvo.ti].down ? h.salvo.ti : list.length ? list[k % list.length] : null, salvo: h.salvo });
}
function hurtHead(i, dmg, src) {
  const hd = ev.heads[i];
  if (ev.pre) return; // D-56
  if (hd.down) return;
  hd.hp -= dmg * hd.mul;
  if (!ev.halfSaid && hd.hp > 0 && hd.hp < HEAD_HP / 2) { ev.halfSaid = true; ai(28); }
  hd.flash = 0.08;
  snd("gw_hit", 0.35, rnd(0.9, 1.1), 0.08);
  // 14.8-4 (D-78): after the 30 % warning, the next big hit (charged beam or a singijeon volley) gets a hit-stop + the jing
  if (ev.warn30 && !ev.counterDone && (src === "sj" || src === "charge") && ev.phase === "fight") { ev.counterDone = true; hitStop(0.08); snd("gw_jing", 0.6); romanLog("counter", { src }); }
  if (hd.hp <= 0) {
    hd.hp = 0; hd.down = true; hd.downT = ev.clock;
    ev.downs++;
    const nDown = ev.heads.filter((x) => x.down).length;
    ev.queueShock++;
    if (alive().length === 0) { ev.headsAll = true; beginWin(curGame, i); return; } // D-45: the last head down kills the beast (no core, no revive)
    headFall(i, nDown);
  }
}
// ---------- time scale: hit-stops and slow-motion (3A.1 K hit-stop 0.08, 14.8-3 head-fall slow-mo, 14.8-4 counter hit-stop) ----------
function timeScale() {
  const r = ev.real || 0;
  if (ev.phase === "win") { // the death blow: 0.25 s stop, then half speed to D1.4 (3A D1-D2)
    const W = ev.t;
    if (W < 0.25) return 0;
    if (W < 1.4) return W < 0.35 ? 1 : 0.5;
    return 1;
  }
  if (ev.stopUntil && r < ev.stopUntil) return 0;
  const s = ev.slow;
  if (s) {
    const a = r - s.t0;
    if (a < 0) return 1;
    if (a < s.hold) return s.k;
    if (a < s.hold + s.back) return s.k + (1 - s.k) * ((a - s.hold) / s.back);
    ev.slow = null;
  }
  return 1;
}
function hitStop(sec) { ev.stopUntil = Math.max(ev.stopUntil || 0, (ev.real || 0) + sec); }
const romanLog = (k, extra = {}) => (window.__romanLog = window.__romanLog || []).push({ v: 3, k, F: +((ev.phase === "fight" ? ev.F : ev.t) || 0).toFixed(2), real: +(ev.real || 0).toFixed(3), ...extra });

// ---------- a head falls in the fight (DESIGN_ADD 3A.1 + 14.8-3, same beats as V1) ----------
function headFall(i, nDown) {
  const hd = ev.heads[i];
  hitStop(0.08);
  ev.slow = { t0: ev.real + 0.08, k: 0.35, hold: 0.5, back: 0.15 }; // game time x0.35 for a real 0.5 s, back over 0.15 s
  snd("gw_head_crack", 0.9);
  snd("gw_jing", 0.8);
  snd("gw_crowd_cheer", 0.45, 1, 0, { dur: 1.6 });
  ev.heads.forEach((o, j) => { if (!o.down) snd(["gw_roar_b", "gw_roar_a", "gw_roar_c"][j], 0.4, 1.2, 0, { noDuck: true }); }); // the others yelp
  shake(3, 0.4);
  const q = headPos(hd, i);
  for (let k = 0; k < 18; k++) ev.parts.push(part(q.x, q.y, rnd(-60, 60), rnd(-70, 20), rnd(0.4, 0.9), k % 3 ? "#ff8a2a" : "#fff0b0", 2, 80));
  hd.necks = ev.clock; // three ember threads out of the neck for 1.2 s (drawMonster)
  ev.lookAt = { i, from: ev.clock + 1.2, until: ev.clock + 1.8 }; // the others stare at it for 0.6 s (VET), no attack starts
  ev.atkCd = Math.max(ev.atkCd, 1.9);
  ev.downHud = { n: 3 - nDown, t0: ev.clock };
  snd("gw_armor_lock2", 0.3);
  ev.bounce = { at: ev.clock + 1.0, i };
  romanLog("headFall", { head: hd.name, n: nDown });
  // D-143 (b): a new head down drops the earlier head's line that has not started yet
  for (let k = vq.length - 1; k >= 0; k--) if (SOOT.HEADLINE.has(vq[k].n)) { DROPS.push({ v: 3, n: vq[k].n, F: +fNow().toFixed(2), clock: +ev.clock.toFixed(3), phase: ev.phase, fate: "superseded", waited: +(ev.clock - vq[k].at).toFixed(2), busy: vo.n }); vq.splice(k, 1); }
  ev.headDownClock = ev.clock;
  // lines: the first head of the first ever run is line 6, later the head's own line; the second head is 27 (DESIGN_ADD 6.6/6.7)
  if (nDown === 2) ai(27);
  else if (!(curGame.state.flags.gwRuns > 0) && !vo.said[6]) ai(6);
  else ai(i === 0 ? 24 : i === 1 ? 26 : 25);
  if (nDown === 2) musicVol(0.75 * 1.41, 0.5); // D-74: the last head - the metal goes up 3 dB
}
function hitHero(dmg, big, kind) {
  const h = ev.hero;
  if (ev.phase !== "fight" || ev.pre) return; // D-56
  if (h.inv > 0) {
    // 6.7 dodge lines: boosted straight through the breath (40) or the ring (41)
    if (h.boostInv && ev.clock < h.boostInv) { if (kind === "fire") ai(40); else if (kind === "shock") ai(41); }
    return;
  }
  drain(dmg);
  h.inv = 0.9; h.hurtT = 0.4;
  const b = heroBody(h);
  h.kx = (b.x < 160 ? -1 : 1) * 4; h.ky = 3;
  snd("gw_hit", 0.6, 0.8);
  shake(big ? 3 : 2, 0.25);
  h.hits.push(ev.F);
  h.hits = h.hits.filter((t) => ev.F - t < 4);
  // the first hit by each attack has its own line (37 breath, 38 hand, 39 ash lumps), then the general ones (6.6/6.7, same as V1)
  const F = ev.F, own = { fire: 37, claw: 38, ash: 39 }[kind];
  if (own && !vo.said[own] && ai(own)) return;
  if (big && (!ev.l13 || F - ev.l13 > 15)) { ev.l13 = F; ai(13); return; }
  if (h.hits.length >= 2 && (!ev.l4 || F - ev.l4 > 20)) { ev.l4 = F; ai(4); return; }
  if (!vo.said[3]) { ai(3); return; }
  if (!big) { ev.hurtRot = ((ev.hurtRot || 0) + 1) % 3; ai([35, 36, 3][ev.hurtRot]); }
}

// ---- the wyrm's attacks: tell first, then the blow ----
function updateMonster(dt) {
  if (ev.breathLoop && !(ev.atk && ev.atk.type === "breath")) { stopSnd(ev.breathLoop, 0.4); snd("gw_sizzle", 0.5); ev.breathLoop = null; }
  for (const hd of ev.heads) { hd.tilt += ((hd.wantTilt || 0) - hd.tilt) * Math.min(1, dt * 12); hd.dx = 0; }
  for (const hd of ev.heads) if (hd.stun > 0) { // D-45-2: stunned heads sag and shudder
    hd.stun -= dt; hd.dx = Math.round(Math.sin(ev.clock * 26) * 1.5); hd.tilt += (3 - hd.tilt) * Math.min(1, dt * 8);
    if (hd.stun <= 0) { hd.stun = 0; hd.stunImm = ev.clock + STUN_IMMUNE; hd.wantTilt = 0; const r = (ev.stunLog || []).filter((x) => x.head === hd.name && x.end == null).pop(); if (r) r.end = +ev.F.toFixed(2); }
  }
  if (ev.reviveAt && ev.F >= ev.reviveAt) {
    ev.reviveAt = 0;
    for (const hd of ev.heads) { hd.down = false; hd.hp = 50; hd.eyeOn = ev.clock; }
    snd("gw_roar_a", 0.6); snd("gw_roar_b", 0.4); shake(3, 0.5);
  }
  if (ev.flinch > 0) {
    ev.flinch -= dt;
    for (const hd of ev.heads) hd.dx = Math.round(Math.sin(ev.clock * 40)) ;
    return;
  }
  const a = ev.atk;
  if (a) {
    a.t += dt;
    stepAttack(a, dt);
    return;
  }
  ev.shockT -= dt;
  ev.atkCd -= dt;
  if (ev.F < 3) return;
  if ((ev.queueShock > 0 || ev.shockT <= 0) && alive().some((i) => !(ev.heads[i].stun > 0))) {
    if (ev.queueShock > 0) ev.queueShock--; else ev.shockT = 30;
    ev.atk = { type: "shock", t: 0, tell: 1.2 };
    for (const hd of ev.heads) if (!hd.down) hd.wantTilt = -3;
    snd("gw_roar_a", 0.5, 0.8, 0, { noDuck: true });
    ai(44);
    return;
  }
  if (ev.atkCd > 0) return;
  ev.atkCd = ev.F >= 60 ? 2.0 : 2.6;
  const list = alive().filter((i) => !(ev.heads[i].stun > 0)); // stunned heads neither aim nor attack (D-45-2)
  const opts = [];
  if (list.length) opts.push("breath", "breath");
  opts.push("claw");
  if (list.includes(1)) opts.push("ash");
  const type = opts[Math.floor(Math.random() * opts.length)];
  if (type === "breath") {
    let pick = list.filter((i) => i !== ev.lastHead);
    if (!pick.length) pick = list;
    const i = pick[Math.floor(Math.random() * pick.length)];
    ev.lastHead = i;
    const m = headPos(ev.heads[i], i, true), hp = heroPx(ev.hero);
    const a0 = Math.atan2(hp.y - m.y, hp.x - m.x), dir = Math.random() < 0.5 ? -1 : 1;
    ev.atk = { type, i, t: 0, tell: 0.9, act: 1.4, a0, dir, len: 330 };
    ev.heads[i].wantTilt = -2;
    snd(["gw_roar_b", "gw_roar_a", "gw_roar_c"][i], 0.3, 1.1, 0, { noDuck: true });
    snd("gw_fire_inhale", 0.7, 1, 0, { noDuck: true }); // AU-MS D-84: the 0.9 s in-breath = the 0.9 s tell
    ev.fireLine = !vo.said[11] ? 11 : ev.fireLine === 11 ? 46 : 11; ai(ev.fireLine); // 6.6: 11 first, then 11 and 46 by turns
  } else if (type === "claw") {
    const side = heroPx(ev.hero).x < 160 ? "R" : "L";
    ev.atk = { type, t: 0, tell: 1.0, act: 0.4, side, y: heroPx(ev.hero).y };
    snd("gw_roar_c", 0.6, 1, 0, { noDuck: true });
    ai(43);
  } else {
    ev.atk = { type: "ash", t: 0, tell: 0.6 };
    ai(45);
  }
}
function stepAttack(a, dt) {
  const h = ev.hero, hp = heroPx(h), hb = heroBody(h);
  if (a.type === "breath") {
    const m = headPos(ev.heads[a.i], a.i, true);
    if (a.t < a.tell) {
      if (Math.random() < 0.8) { const an = rnd(0, TAU); ev.parts.push(part(m.x + Math.cos(an) * 14, m.y + Math.sin(an) * 14, -Math.cos(an) * 40, -Math.sin(an) * 40, 0.3, "#ff9a3a", 1, 0)); }
      return;
    }
    if (!a.started) {
      a.started = true; ev.heads[a.i].wantTilt = 1;
      if (BUF.gw_firebreath_start) { snd("gw_firebreath_start", 0.7); ev.breathLoop = snd("gw_firebreath_roar", 0.45, 1, 0, { loop: true }); } // AU-MS: start -> loop -> 0.4 s fade + sizzle
      else snd("gw_firebreath", 0.8);
    }
    const k = (a.t - a.tell) / a.act;
    a.ang = a.a0 + a.dir * (-0.35 + 0.7 * k);
    const x1 = m.x + Math.cos(a.ang) * a.len, y1 = m.y + Math.sin(a.ang) * a.len;
    if (segDist(hp.x, hp.y, m.x, m.y, x1, y1) < 8 || segDist(hb.x, hb.y, m.x, m.y, x1, y1) < 8) hitHero(6, true, "fire");
    if (Math.random() < 0.9) { const s = rnd(0.2, 1); ev.parts.push(part(m.x + (x1 - m.x) * s + rnd(-5, 5), m.y + (y1 - m.y) * s, rnd(-15, 15), rnd(-25, -5), rnd(0.25, 0.5), Math.random() < 0.5 ? "#ffb24a" : "#ff5a10", 2, -20)); }
    if (k >= 1) { ev.heads[a.i].wantTilt = 0; ev.atk = null; }
  } else if (a.type === "claw") {
    if (a.t >= a.tell) {
      if (!a.started) { a.started = true; snd("gw_handgrab", 0.6, 1.2); }
      const k = (a.t - a.tell) / a.act;
      a.hx = a.side === "L" ? RX0 - 30 + (RX1 - RX0 + 60) * k : RX1 + 30 - (RX1 - RX0 + 60) * k;
      if (Math.abs(hp.y - a.y) < 11 && Math.abs(hp.x - a.hx) < 16) hitHero(3, false, "claw");
      if (k >= 1) ev.atk = null;
    }
  } else if (a.type === "ash") {
    if (a.t >= a.tell) {
      const m = headPos(ev.heads[1], 1, true);
      const base = Math.atan2(hb.y - m.y, hb.x - m.x);
      for (let k = -2; k <= 2; k++) { const an = base + k * 0.26; ev.balls.push({ x: m.x, y: m.y, vx: Math.cos(an) * 62, vy: Math.sin(an) * 62, t: 0 }); }
      snd("gw_roar_a", 0.35, 1.3); snd("gw_fireball_launch", 0.35, 1.15);
      ev.atk = null;
    }
  } else if (a.type === "shock") {
    if (a.t < a.tell) { if (Math.random() < 0.5) shake(1, 0.05); return; }
    for (const hd of ev.heads) hd.wantTilt = 0;
    ev.rings.push({ x: MON.x + CHEST[0], y: MON.y + CHEST[1] + monY(), r: 0, t: 0, hit: false });
    snd("gw_roar_a", 0.7); snd("gw_roar_c", 0.5); boom(0.6); shake(3, 0.5);
    ev.atk = null;
  }
}
function updateShots(dt) {
  const h = ev.hero, hb = heroBody(h), hp = heroPx(h);
  for (const b of ev.beams) b.t += dt;
  ev.beams = ev.beams.filter((b) => b.t < b.dur);
  for (const m of ev.missiles) {
    m.t += dt;
    let tx, ty;
    if (m.ti != null && !ev.heads[m.ti].down) { const q = headPos(ev.heads[m.ti], m.ti); tx = q.x; ty = q.y; }
    else { const l = alive(); if (l.length) m.ti = l[0]; tx = MON.x + CHEST[0]; ty = MON.y + 40; }
    if (m.t > 0.18) {
      const want = Math.atan2(ty - m.y, tx - m.x), cur = Math.atan2(m.vy, m.vx);
      let d = want - cur; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
      const na = cur + clamp(d, -5 * dt, 5 * dt), sp = Math.min(190, Math.hypot(m.vx, m.vy) + 220 * dt);
      m.vx = Math.cos(na) * sp; m.vy = Math.sin(na) * sp;
    }
    m.x += m.vx * dt; m.y += m.vy * dt;
    if (Math.random() < 0.8) ev.parts.push(part(m.x, m.y, rnd(-4, 4), rnd(-4, 4), rnd(0.4, 0.8), "#a8a29a", 1, -6, true));
    if (Math.hypot(tx - m.x, ty - m.y) < 7 || m.t > 3) {
      m.dead = true; boom(0.5);
      for (let k = 0; k < 10; k++) ev.parts.push(part(m.x, m.y, rnd(-60, 60), rnd(-60, 30), rnd(0.2, 0.5), k % 2 ? "#ffcf6a" : "#ff6a10", 2, 60));
      if (m.ti != null && m.t <= 3) { hurtHead(m.ti, 6 * ev.atkMul, "missile"); if (m.salvo) m.salvo.hit++; }
      if (m.salvo && !m.counted) { m.counted = true; const s = m.salvo; s.gone++; if (s.gone === 4 && ev.phase === "fight") { if (s.hit === 4) ai(32); else if (s.hit === 0) ai(33); } } // 6.7: four for four / all four missed
    }
  }
  ev.missiles = ev.missiles.filter((m) => !m.dead);
  for (const b of ev.balls) {
    b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt;
    if (Math.hypot(b.x - hb.x, b.y - hb.y) < 8) { b.dead = true; hitHero(3, false, "ash"); }
    if (b.t > 4) b.dead = true;
    if (b.dead) for (let k = 0; k < 5; k++) ev.parts.push(part(b.x, b.y, rnd(-30, 30), rnd(-30, 10), 0.3, "#6a625a", 1, 30));
  }
  ev.balls = ev.balls.filter((b) => !b.dead);
  for (const r of ev.rings) {
    r.t += dt; r.r = (r.t / 1.5) * 300;
    if (!r.hit && Math.abs(Math.hypot(hp.x - r.x, hp.y - r.y) - r.r) < 7) { r.hit = true; hitHero(6, true, "shock"); }
  }
  ev.rings = ev.rings.filter((r) => r.t < 1.5);
}

// ---- hwacha rocket-arrow volleys ----
function updateVolleys(dt) {
  const next = VOLLEYS[ev.volley];
  if (next != null) {
    if (ev.F >= next - 1.5 && !ev.vTell) {
      ev.vTell = true;
      for (const c of HWACHA) { const s = heroScreen(c.x, c.y, 0); bubble("쏴라!", s.x, s.y - 26, 1.4); }
      if (ev.clock > vo.until + 0.3 && !vq.length) { snd("gw_sj_fire_a", 0.5 * VOICE_GAIN, 1, 0, { voice: true }); snd("gw_sj_fire_b", 0.5 * VOICE_GAIN, 1, 0, { voice: true, delay: 0.4 }); } // AU-2 SD-12: the guards never talk over Soot, and sit -5 dB under her // EV-WA: the guards call it (English, D-46)
      if (ev.volley >= 1) ai(47);
    }
    if (ev.F >= next) {
      ev.vTell = false; ev.volley++;
      const id = ev.volley;
      ev.vHit = { id, heads: new Set(), first: false };
      HWACHA.forEach((c, ci) => {
        const t0 = ev.F + ci * 0.4;
        ev.cues.push([t0, () => snd("gw_singijeon", 0.9)]);
        for (let k = 0; k < 24; k++) ev.arrows.push(makeArrow(c, t0 + (k / 24) * 1.2, id));
      });
      ev.cues.sort((a, b) => a[0] - b[0]);
    }
  }
  for (const a of ev.arrows) {
    if (ev.F < a.start) continue;
    if (!a.lit) { a.lit = true; for (let k = 0; k < 3; k++) ev.parts.push(part(a.x0, a.y0, rnd(-20, 20), rnd(-30, 0), 0.25, "#ffcf6a", 1, 40)); }
    const k = (ev.F - a.start) / a.dur;
    const px = a.x, py = a.y;
    const q = bez(a, Math.min(1, k));
    a.x = q.x; a.y = q.y; a.ang = Math.atan2(a.y - py, a.x - px);
    if (Math.random() < 0.7) ev.parts.push(part(a.x, a.y, rnd(-3, 3), rnd(-6, 0), rnd(1.0, 1.5), "#d8d2c8", 1, -4, true));
    if (k >= 1) {
      a.dead = true;
      for (let j = 0; j < 6; j++) ev.parts.push(part(a.x, a.y, rnd(-40, 40), rnd(-40, 20), rnd(0.15, 0.35), j % 2 ? "#fff0b0" : "#ff8a2a", 1, 40));
      ev.pops.push({ x: a.x, y: a.y, t: 0 });
      if ([...liveSfx].filter((x) => x.name === "gw_singijeon_burst").length < 2) snd("gw_singijeon_burst", 0.6, rnd(0.97, 1.03), 0.6); // AU-4b: at most 2 at once
      landArrow(a);
    }
  }
  ev.arrows = ev.arrows.filter((a) => !a.dead);
  for (const p of ev.pops) p.t += dt;
  ev.pops = ev.pops.filter((p) => p.t < 0.12);
}
function makeArrow(c, start, id) {
  const x0 = toSx(c.x) + (c.flip ? 8 : -8) + rnd(-3, 3), y0 = toSy(c.y) - 20;
  let tx, ty, head = null;
  const list = alive();
  if (list.length && Math.random() < 0.55) {
    head = list[Math.floor(Math.random() * list.length)];
    const q = headPos(ev.heads[head], head); tx = q.x + rnd(-8, 8); ty = q.y + rnd(-6, 10);
  } else { tx = MON.x + rnd(40, 160); ty = MON.y + monY() + rnd(55, 115); }
  return { x0, y0, x: x0, y: y0, tx, ty, cx: (x0 + tx) / 2 + rnd(-30, 30), cy: Math.min(y0, ty) - rnd(70, 120), start, dur: rnd(1.2, 1.8), id, head, ang: -Math.PI / 2 };
}
function bez(a, k) {
  const u1 = 1 - k;
  return { x: u1 * u1 * a.x0 + 2 * u1 * k * a.cx + k * k * a.tx, y: u1 * u1 * a.y0 + 2 * u1 * k * a.cy + k * k * a.ty };
}
function landArrow(a) {
  const v = ev.vHit;
  if (!v || v.id !== a.id) return;
  if (!v.first) {
    v.first = true;
    // the volley breaks whatever the wyrm was winding up
    ev.flinch = 1.5;
    if (ev.atk && ev.atk.t < (ev.atk.tell || 0)) { for (const hd of ev.heads) hd.wantTilt = 0; ev.atk = null; ai(49); }
    else if (!vo.said[5]) ai(5); else if (v.id - 1 >= 3) ai(50); else if (v.id - 1 >= 1) ai(48); // 6.7 volley lines
  }
  // body hits count for the nearest standing head
  let hi = a.head;
  if (hi == null || ev.heads[hi].down) {
    let bd = 1e9;
    for (const i of alive()) { const q = headPos(ev.heads[i], i), d = Math.hypot(q.x - a.x, q.y - a.y); if (d < bd) { bd = d; hi = i; } }
  }
  if (hi != null && !v.heads.has(hi)) { v.heads.add(hi); hurtHead(hi, 12, "sj"); stunHead(hi); } // D-45-2: only heads the volley actually hits are stunned
}

// ---------- S6-S7: energy out, the portal ----------
function startOut() {
  setPhase("out");
  ev.E = 0;
  ev.fEndClock = ev.clock; vq.length = 0; for (const k in dropAt) delete dropAt[k];
  if (ev.breathLoop) { stopSnd(ev.breathLoop, 0.4); ev.breathLoop = null; }
  const h = ev.hero;
  h.dark = 1; h.boostT = 0; h.vx = h.vy = 0;
  snd("gw_lowenergy", 0.7);
  musicStop(2);
  for (const hd of ev.heads) hd.wantTilt = 0;
  ev.atk = null; ev.balls = []; ev.rings = []; ev.beams = []; ev.missiles = [];
  ev.bestTime = ev.F;
  touchLabels(false);
}
const OUT = [
  [0.6, () => { snd("gw_lowenergy", 0.7); ai((curGame.state.flags.gwRuns || 0) > 0 && Math.random() < 0.5 ? 71 : 8); }], // 6.7: a return run hears 71 half the time
  [0.3, () => cough()], [0.9, () => cough()], [1.5, () => cough()],
  [3.0, () => { ev.portal = { t0: ev.clock }; snd("gw_portal", 0.9); }],
  [3.4, () => { ev.keyArt = ev.clock; }],
  [5.0, () => { ev.suck = ev.clock; snd("gw_roar_a", 0.5); snd("gw_roar_b", 0.35); }],
  [6.0, () => { wo.target = 1; wo.speed = 1 / 0.8; }],
  [6.9, () => finish(curGame)],
];
OUT.sort((a, b) => a[0] - b[0]);
function cough() {
  const h = ev.hero, b = heroPx(h);
  for (let i = 0; i < 6; i++) ev.parts.push(part(b.x + rnd(-3, 3), b.y - h.alt + 2, rnd(-10, 10), rnd(10, 30), rnd(0.2, 0.4), i % 2 ? "#ff8a2a" : "#6a625a", 1, 0));
}
function tickOut(game, dt) {
  ev.E = ev.t;
  runCues(OUT);
  if (!ev || ev.phase !== "out") return;
  const h = ev.hero;
  h.alt = Math.max(8, h.alt - dt * 8 / 1.5);
  // the heads cock, puzzled
  ev.heads.forEach((hd, i) => { hd.dx = Math.round(Math.sin(ev.clock * 1.5 + i) * 1.5); });
  for (const a of ev.arrows) { a.dead = true; }
  ev.arrows = [];
  if (ev.suck) h.scale = Math.max(0.2, 1 - (ev.clock - ev.suck) * 0.8);
  if (ev.portal && Math.random() < 0.8) {
    const c = portalCenter(), an = rnd(0, TAU), r = rnd(40, 60);
    ev.parts.push(part(c.x + Math.cos(an) * r, c.y + Math.sin(an) * r, -Math.cos(an) * 50, -Math.sin(an) * 50, 0.6, Math.random() < 0.5 ? "#9a948c" : "#dff0ff", 1, 0));
  }
}
function portalCenter() { const h = ev.hero, b = heroBody(h); return { x: b.x, y: b.y - 6 }; }
async function finish(game) {
  const run = ev;
  run.phase = "done";
  const f = game.state.flags;
  f.gwEventSeen = true;
  f.gwRuns = (f.gwRuns || 0) + 1;
  f.gwBestTime = Math.max(f.gwBestTime || 0, Math.round(run.bestTime || 0));
  if (run.headsAll) f.gwHeadsAll = true;
  const won = !!run.won;
  if (won) { f.gwVictory = true; f.gwWins = (f.gwWins || 0) + 1; } // DESIGN_ADD 5.6: the reward magic is unlocked by this flag
  seenThisSession = true;
  sootStop(0.05);
  musicStop(0);
  clearDom();
  const release = run.release; run.release = null;
  ev = null;
  try {
    await game.goRoom("f5", null, { x: 5, y: 4.4 });
    wo.target = 0; wo.speed = 1 / 0.8;
    await game.wait(0.5);
    // the epilogue (4.1): the narrator's line, then Soot from somewhere far away (72 lost / 73 won, radio band, DESIGN_ADD 6.4)
    await game.say(won ? ["…정신을 차려 보니 흰 늑대의 굴 앞이다. 왼손 손바닥에서 쇠 냄새가 난다. 손금 위로, 창살 넷이 박힌 붉은 고리가 희미하게 떠올랐다 사라진다."]
      : ["…정신을 차려 보니 흰 늑대의 굴 앞이다. 손끝에 아직 쇠 냄새와 재가 남아 있다."]);
    const n = won ? 73 : 72;
    const vh = snd("gw_ai_" + n, VOICE_GAIN, 1, 0, { voice: true, out: radioBus() });
    game.extVoice = vh && audio.ctx ? { dur: vh.dur, end: audio.ctx.currentTime + vh.dur } : { dur: 0, end: 0 }; // D-241: the next line is voiced (auto-advance)
    VLOG.push({ v: 3, n, file: "gw_ai_" + n, kind: "radio", lvl: 0, t0: +(performance.now() / 1000).toFixed(3), dur: BUF["gw_ai_" + n] ? +BUF["gw_ai_" + n].duration.toFixed(3) : 0, phase: "done" });
    await game.say(["숯: (어디선가 희미하게) " + SOOT.LINES[n][1]]);
    if (won && (f.gwWins || 0) <= 3) { const w = f.gwWins || 1; game.toast(`철화 소환이 강해졌다 — 미사일 ${Math.min(4 + w, 7)}발 · 위력 ×${Math.min(1 + 0.5 * w, 2.5)}`, 3.5); } // D-198 ⑤: wins 1-3 only (D-177 values grow until 3)
  } finally { if (release) release(); }
}
function updateWhiteOut(dt) {
  if (wo.target == null) return;
  wo.a += Math.sign(wo.target - wo.a) * Math.min(Math.abs(wo.target - wo.a), dt * (wo.speed || 1));
}

// ---------- particles ----------
function part(x, y, vx, vy, life, col, size = 1, grav = 0, smoke = false) { return { x, y, vx, vy, life, age: 0, col, size, grav, smoke }; }
function stepPart(q, dt) { q.age += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += q.grav * dt; if (q.smoke) { q.vx *= 0.96; q.vy *= 0.96; } }
function updateParts(dt) {
  for (const q of ev.parts) stepPart(q, dt);
  ev.parts = ev.parts.filter((q) => q.age < q.life);
  if (ev.parts.length > 700) ev.parts.splice(0, ev.parts.length - 700);
}
function drawParts(g, list) {
  for (const q of list) {
    const k = q.age / q.life;
    const s = q.smoke ? q.size + Math.floor(k * 3) : q.size;
    g.globalAlpha = q.smoke ? 0.55 * (1 - k) : 1 - k * 0.7;
    g.fillStyle = q.col;
    g.fillRect(Math.round(q.x - s / 2), Math.round(q.y - s / 2), s, s);
  }
  g.globalAlpha = 1;
}
function debris(x, y) {
  for (let i = 0; i < 12; i++) ev.parts.push(part(x + rnd(-20, 20), y + rnd(-4, 2), rnd(-50, 50), rnd(-80, -20), rnd(0.6, 1.0), i % 3 ? "#2e2a2c" : "#5c5650", 2, 260));
  for (let i = 0; i < 10; i++) ev.parts.push(part(x + rnd(-24, 24), y + rnd(-2, 6), rnd(-20, 20), rnd(-14, -4), rnd(0.8, 1.4), "#b8ab94", 2, 0, true));
}

// ---------- drawing helpers ----------
const toSx = (x) => 40 + x * T;
const toSy = (y) => y * T;
function heroScreen(x, y, alt) { return { x: toSx(x), y: toSy(y) - alt + (ev ? Math.round(ev.cam) : 0) }; }
function segDist(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1;
  const k = clamp(((px - x0) * dx + (py - y0) * dy) / l2, 0, 1);
  return Math.hypot(px - x0 - dx * k, py - y0 - dy * k);
}
function clipRoom(g) { g.beginPath(); g.rect(RX0, -400, RX1 - RX0, 900); g.clip(); }

// ---------- camera (main.js wraps drawScene) ----------
export function withCam(g, game, fn) {
  const c = ev && game.room && game.room.id === "gw" ? Math.round(ev.cam) : 0;
  if (!c) { fn(); return; }
  const top = skyColor();
  const gr = g.createLinearGradient(0, 0, 0, c);
  gr.addColorStop(0, top[0]); gr.addColorStop(1, top[1]);
  g.fillStyle = gr; g.fillRect(RX0, 0, RX1 - RX0, c + 1);
  g.save(); g.translate(0, c);
  try { fn(); g.restore(); }
  catch (e) { g.canvas.width = g.canvas.width; g.imageSmoothingEnabled = false; throw e; } // reset any unbalanced canvas state
  // the side panels' strip that the shift uncovered
  for (const x0 of [0, 280]) {
    g.fillStyle = "#0d0a09"; g.fillRect(x0, 0, 40, c);
    g.fillStyle = "#1a1412"; for (let y = 0; y < c; y += 12) g.fillRect(x0 + 2, y + 2, 36, 9);
    g.fillStyle = "#0d0a09"; for (let y = 0; y < c; y += 24) g.fillRect(x0 + 20, y + 2, 1, 9), g.fillRect(x0 + 10, y + 14, 1, 9), g.fillRect(x0 + 30, y + 14, 1, 9);
  }
  g.fillStyle = "#5a4636"; g.fillRect(39, 0, 1, c); g.fillRect(280, 0, 1, c);
  g.fillStyle = "#000"; g.fillRect(38, 0, 1, c); g.fillRect(281, 0, 1, c);
}
let skyC = null;
function skyColor() {
  if (skyC) return skyC;
  const m = IMG.prop.gw_bugaksan;
  let r = 150, gg = 190, b = 225;
  try {
    const c = canvas(m.width, 2), x = c.getContext("2d");
    x.drawImage(m, 0, 0);
    const d = x.getImageData(Math.floor(m.width / 2), 0, 1, 1).data;
    r = d[0]; gg = d[1]; b = d[2];
  } catch { /* keep default */ }
  // the warm grade of the plaza, roughly
  const w = (v, k) => Math.round(Math.min(255, v * k));
  skyC = [`rgb(${w(r, 0.86)},${w(gg, 0.9)},${w(b, 0.98)})`, `rgb(${w(r, 1.04)},${w(gg, 1.0)},${w(b, 0.93)})`];
  return skyC;
}

// ---------- behind the gate (after the mountain): sky tint, the wyrm, the hands ----------
export function behindGate(g, game, t) {
  if (!ev || !imgReady || ev.phase === "s0") return;
  g.save(); clipRoom(g);
  // the sky darkens to ash as the wyrm rises
  const k = ev.rise === 999 ? (ev.hands.L ? 0.15 : 0) : clamp(1 - ev.rise / 135, 0.15, 1);
  if (k > 0) { g.fillStyle = `rgba(48,20,14,${0.38 * k})`; g.fillRect(RX0, -CAM, RX1 - RX0, WALL_Y + CAM + 2); }
  drawMonster(g);
  drawPlume(g); // 3A D5
  for (const s of ["L", "R"]) drawHand(g, s, false);
  g.restore();
}
export function overGate(g, game, t) {
  if (!ev || !imgReady || ev.phase === "s0") return;
  g.save(); clipRoom(g);
  for (const s of ["L", "R"]) drawHand(g, s, true);
  g.restore();
}
function handGeom(s) {
  const hd = ev.hands[s];
  if (!hd) return null;
  if (ev.phase === "win" && ev.deathHands) {
    // 3A D3: the hands let go of the wall finger by finger (2 px x 4, 0.12 s apart), the left first, then drop behind it
    const W = ev.t, start = 2.4 + (s === "L" ? 0 : 0.6), slip = W < start ? 0 : 2 * Math.min(4, Math.floor((W - start) / 0.12) + 1), drop = W - (start + 0.48 + 0.3);
    if (drop > 0.35) return null;
    return { x: s === "L" ? 40 : 224, y: 29 + slip + (drop > 0 ? Math.round(160 * drop * drop) : 0), h: 63, lifted: drop > 0 };
  }
  if (ev.atk && ev.atk.type === "claw" && ev.atk.side === s) {
    // the hand lifts off the wall for the rake
    const k = clamp(ev.atk.t / ev.atk.tell, 0, 1);
    if (ev.atk.t >= ev.atk.tell) return null;
    return { x: s === "L" ? 40 : 224, y: 29 - Math.round(14 * ease(k)), h: 63, lifted: true };
  }
  const dt = ev.clock - hd.t0;
  const k = clamp(dt / 0.12, 0, 1);
  let y = 29 - Math.round(36 * (1 - k)), h = 63;
  if (hd.squeeze != null && ev.clock - hd.squeeze < 0.25) { y += 2; h = 61; }
  return { x: s === "L" ? 40 : 224, y, h, lifted: false };
}
function drawHand(g, s, front) {
  const im = IM.gw_hand, q = handGeom(s);
  if (!im || !q || (front && q.lifted)) return;
  g.save();
  if (s === "R") { g.translate(q.x + im.width, 0); g.scale(-1, 1); g.translate(-q.x, 0); }
  if (front) g.drawImage(im, 0, 42, im.width, 21, q.x, q.y + q.h - 21, im.width, 21);  // the fingers over the tiles
  else g.drawImage(im, 0, 0, im.width, im.height, q.x, q.y, im.width, q.h);
  g.restore();
}
function drawMonster(g) {
  const im = IM.gw_monster;
  if (!im || ev.rise === 999) return;
  const bx = MON.x + Math.round(ev.lurch || 0), by = MON.y + Math.round(monY()); // 3A D3: the body lurches to the horned side
  g.save();
  g.beginPath(); g.rect(RX0, -400, RX1 - RX0, 400 + WALL_Y + 3); g.clip();
  const pulse = 0.45 + 0.4 * Math.sin(ev.clock * TAU / 1.2);
  const layer = (ox, oy) => {
    g.drawImage(im, bx + ox, by + oy);
    if (DER.ember) { g.globalCompositeOperation = "lighter"; g.globalAlpha = pulse * 0.8; g.drawImage(DER.ember, bx + ox, by + oy); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; }
  };
  // body without the heads
  g.save();
  g.beginPath(); g.rect(bx, by, im.width, im.height);
  for (const hd of HEADS) g.rect(bx + hd.rect[0] + hd.rect[2], by + hd.rect[1], -hd.rect[2], hd.rect[3]);
  g.clip("evenodd");
  layer(0, 0);
  if (ev.flinch > 0 && DER.monWhite) { g.globalAlpha = 0.18; g.drawImage(DER.monWhite, bx, by); g.globalAlpha = 1; }
  g.restore();
  // each head on its own, so it can rear, droop or flinch
  ev.heads.forEach((hd, i) => {
    const ox = hd.dx + headPose(i).dx, oy = Math.round(hd.tilt) + headOff(i);
    g.save();
    g.beginPath(); g.rect(bx + hd.rect[0] + ox, by + hd.rect[1] + oy, hd.rect[2], hd.rect[3]); g.clip();
    if (hd.down) g.filter = "brightness(0.55)";
    layer(ox, oy);
    g.filter = "none";
    if (hd.flash > 0 && DER.monWhite) { g.globalAlpha = 0.6; g.drawImage(DER.monWhite, bx + ox, by + oy); g.globalAlpha = 1; }
    g.restore();
    // pale ash eyes
    if (hd.eyeOn >= 0 && !hd.down) {
      const a = clamp((ev.clock - hd.eyeOn) / 0.2, 0, 1) * (hd.stun > 0 && Math.floor(ev.clock * 7) % 3 === 0 ? 0.15 : 1); // stunned: the eyes gutter
      const ex = bx + hd.eye[0] + ox, ey = by + hd.eye[1] + oy;
      g.fillStyle = `rgba(232,238,240,${0.22 * a})`;
      g.fillRect(ex - 4, ey - 1, 9, 3);
      g.fillStyle = `rgba(240,246,248,${a})`;
      g.fillRect(ex - 3, ey, 2, 1); g.fillRect(ex + 2, ey, 2, 1);
    }
    if (hd.stun > 0 && !hd.down) for (let k = 0; k < 3; k++) { // D-45-2 stun read: three sparks circling the head
      const an = ev.clock * 7 + k * (TAU / 3), sx = Math.round(bx + hd.eye[0] + ox + Math.cos(an) * 12), sy = Math.round(by + hd.eye[1] + oy - 14 + Math.sin(an) * 3);
      g.fillStyle = "#ffe6a0"; g.fillRect(sx - 1, sy - 1, 3, 3); g.fillStyle = "#fff"; g.fillRect(sx, sy - 3, 1, 7); g.fillRect(sx - 3, sy, 7, 1);
    }
    if (hd.down && ev.clock - (hd.downT ?? -9) < 0.06) { // 3A.1 K0: the eyes flare white once, then go out
      const ex = bx + hd.eye[0] + ox, ey = by + hd.eye[1] + oy;
      g.fillStyle = "rgba(255,255,250,0.9)"; g.fillRect(ex - 6, ey - 2, 13, 5);
    }
    if (hd.necks != null && ev.clock - hd.necks < 1.2 && ev.phase === "fight") // three ember threads out of the neck
      for (let k = 0; k < 3; k++) if (Math.random() < 0.5) ev.parts.push(part(bx + hd.eye[0] + ox + (k - 1) * 7 + rnd(-1, 1), by + hd.rect[1] + hd.rect[3] + oy - 6, (k - 1) * 8 + rnd(-3, 3), rnd(-34, -18), rnd(0.3, 0.6), k === 1 ? "#ffd27a" : "#ff8a2a", 1, -6));
    if (hd.down && Math.random() < 0.3) ev.parts.push(part(bx + hd.eye[0] + rnd(-6, 6), by + hd.eye[1] + oy, rnd(-4, 4), rnd(-20, -10), rnd(0.8, 1.4), "#5a5450", 2, -4, true));
  });
  g.restore();
}

// ---------- depth-sorted sprites: the troupe and the hwacha carts ----------
export function drawables(game, t, list) {
  if (!ev || !imgReady) return;
  for (const n of ev.troupe) {
    if (n.hidden) continue;
    list.push({ depth: n.y + 0.001, draw: (g) => drawMusician(g, n, t) });
  }
  for (const c of HWACHA) list.push({ depth: c.y, draw: (g) => drawCart(g, c, t) });
  CAMEO.drawables(cameoApi, list); // EV-CM
}
function drawMusician(g, n, t) {
  const im = IM[n.img];
  if (!im) return;
  let dy = 0, flip = n.flip;
  const running = ev.fleeT != null || (n.retK != null && n.retK < 1); // fleeing, or coming back after the win (4.1 W8)
  if (running) dy = -Math.round(Math.abs(Math.sin(ev.clock * 14 + n.ph * 9)) * 2);
  else if (!ev.frozen) {
    dy = Math.floor((t + n.ph * 0.25) / 0.125) % 2 ? -1 : 0;
    if (n.img === "gw_sm_kkwaenggwari") flip = Math.floor(t / 0.5) % 2 === 1;
  }
  const x = Math.round(toSx(n.x) - im.width / 2), y = Math.round(toSy(n.y) - im.height + 2 + dy);
  g.save();
  if (flip) { g.translate(x + im.width, y); g.scale(-1, 1); g.drawImage(im, 0, 0); } else g.drawImage(im, x, y);
  g.restore();
  // the gong player's strike swells every four beats
  if (n.img === "gw_sm_jing" && !ev.frozen && !running && (t % 2) < 0.12) {
    g.fillStyle = "rgba(255,236,170,0.7)"; g.fillRect(x + 2, y + 14, 2, 2);
  }
  if (n.img === "gw_sm_jing" && ev.jingDropped && !running) {
    // the dropped gong still ringing on the stones
    const sx = Math.round(toSx(n.x) + 8), sy = Math.round(toSy(n.y) + 1), w = Math.round(Math.sin(ev.clock * 30) * 0.6);
    g.fillStyle = "#5a4418"; g.fillRect(sx - 4 - w, sy - 1, 9 + w * 2, 3);
    g.fillStyle = "#d8b048"; g.fillRect(sx - 3 - w, sy - 1, 7 + w * 2, 2);
  }
}
function drawCart(g, c, t) {
  const im = IM.gw_hwacha;
  if (!im) return;
  const x = Math.round(toSx(c.x) - im.width / 2), y = Math.round(toSy(c.y) - im.height + 2);
  g.save();
  if (c.flip) { g.translate(x + im.width, y); g.scale(-1, 1); g.drawImage(im, 0, 0); } else g.drawImage(im, x, y);
  g.restore();
  // fuse sparks while the crew readies a volley
  if (ev.vTell) for (let i = 0; i < 3; i++) {
    g.fillStyle = Math.random() < 0.5 ? "#ffe08a" : "#ff8a2a";
    g.fillRect(x + (c.flip ? 26 : 10) + Math.round(rnd(-4, 4)), y + 4 + Math.round(rnd(-3, 3)), 1, 1);
  }
}

// ---------- over everything in the room: attacks, arrows, beams, the flying armor ----------
export function drawOverlay(g, game, t) {
  if (!ev || !imgReady || ev.phase === "s0") return;
  g.save(); clipRoom(g);
  CAMEO.drawTop(g, cameoApi); // EV-CM: Sifu in the air and his punch puffs (over the beast, under the attacks)
  drawAttacks(g);
  for (const r of ev.rings) {
    const a = 1 - r.t / 1.5;
    g.strokeStyle = `rgba(255,190,120,${0.7 * a})`; g.lineWidth = 3;
    g.beginPath(); g.ellipse(r.x, r.y, Math.max(0, r.r), Math.max(0, r.r) * 0.8, 0, 0, TAU); g.stroke();
    g.strokeStyle = `rgba(120,100,90,${0.5 * a})`; g.lineWidth = 6;
    g.beginPath(); g.ellipse(r.x, r.y, Math.max(0, r.r - 5), Math.max(0, r.r - 5) * 0.8, 0, 0, TAU); g.stroke();
  }
  for (const b of ev.balls) {
    g.fillStyle = "#2a2624"; g.fillRect(Math.round(b.x) - 3, Math.round(b.y) - 3, 6, 6);
    g.fillStyle = "#5c5450"; g.fillRect(Math.round(b.x) - 2, Math.round(b.y) - 3, 3, 2);
    g.fillStyle = Math.floor(ev.clock * 10) % 2 ? "#ff8a2a" : "#c04a10"; g.fillRect(Math.round(b.x), Math.round(b.y), 2, 2);
  }
  drawParts(g, ev.parts);
  for (const a of ev.arrows) {
    if (ev.F < a.start) continue;
    const x = Math.round(a.x), y = Math.round(a.y), dx = Math.cos(a.ang), dy = Math.sin(a.ang);
    g.fillStyle = "#4a3a2a"; for (let k = 1; k < 6; k++) g.fillRect(Math.round(x - dx * k), Math.round(y - dy * k), 1, 1);
    g.fillStyle = "#a82418"; g.fillRect(Math.round(x - dx * 2) - 1, Math.round(y - dy * 2) - 1, 2, 2);
    g.fillStyle = "#ffcf6a"; g.fillRect(Math.round(x - dx * 6), Math.round(y - dy * 6), 1, 1);
  }
  for (const p of ev.pops) { g.fillStyle = "rgba(255,240,190,0.9)"; g.fillRect(Math.round(p.x) - 2, Math.round(p.y) - 2, 5, 5); }
  for (const m of ev.missiles) {
    const a = Math.atan2(m.vy, m.vx), x = Math.round(m.x), y = Math.round(m.y);
    drawMissile(g, m.x, m.y, a, 4); // the shared steel missile (cheolmissile.js, DESIGN_ADD 5.3)
  }
  drawBeams(g);
  drawWinRoom(g); // EV-W3
  if (ev.hero && ev.phase !== "tf") drawHero(g);
  drawPortal(g);
  g.restore();
}
function drawAttacks(g) {
  const a = ev.atk;
  if (!a) return;
  if (a.type === "breath") {
    const m = headPos(ev.heads[a.i], a.i, true);
    if (a.t < a.tell) {
      const k = a.t / a.tell;
      // warning: the swept fan glows faintly, the mouth gathers fire
      g.fillStyle = `rgba(255,140,40,${0.08 + 0.1 * k})`;
      g.beginPath(); g.moveTo(m.x, m.y);
      g.arc(m.x, m.y, a.len, a.a0 - 0.35, a.a0 + 0.35); g.closePath(); g.fill();
      g.fillStyle = `rgba(255,170,60,${0.5 + 0.5 * k})`;
      const r = 2 + Math.round(4 * k); g.fillRect(m.x - r, m.y - r, r * 2, r * 2);
    } else {
      const x1 = m.x + Math.cos(a.ang) * a.len, y1 = m.y + Math.sin(a.ang) * a.len;
      const fl = Math.random() * 2;
      for (const [w, c] of [[12 + fl, "rgba(255,110,30,0.45)"], [7, "rgba(255,170,60,0.8)"], [3, "rgba(255,240,180,0.95)"]]) {
        g.strokeStyle = c; g.lineWidth = w; g.lineCap = "round";
        g.beginPath(); g.moveTo(m.x, m.y); g.lineTo(x1, y1); g.stroke();
      }
      g.lineCap = "butt";
    }
  } else if (a.type === "claw") {
    const k = clamp(a.t / a.tell, 0, 1);
    if (a.t < a.tell) {
      g.fillStyle = `rgba(170,20,14,${0.15 + 0.2 * k * (0.6 + 0.4 * Math.sin(ev.clock * 20))})`;
      g.fillRect(RX0, Math.round(a.y) - 10, RX1 - RX0, 20);
    } else if (IM.gw_hand) {
      const im = IM.gw_hand, x = Math.round(a.hx - im.width / 2), y = Math.round(a.y - im.height + 14);
      g.fillStyle = "rgba(170,20,14,0.25)"; g.fillRect(RX0, Math.round(a.y) - 10, RX1 - RX0, 20);
      g.save();
      if (a.side === "R") { g.translate(x + im.width, 0); g.scale(-1, 1); g.drawImage(im, 0, y); } else g.drawImage(im, x, y);
      g.restore();
      g.fillStyle = "rgba(230,220,200,0.5)";
      for (let i = 0; i < 4; i++) g.fillRect(Math.round(a.hx + (a.side === "L" ? -20 : 20) - i * (a.side === "L" ? 8 : -8)), Math.round(a.y) - 8 + i * 5, 8, 1);
    }
  } else if (a.type === "ash" || a.type === "shock") {
    // the chest crack glows through the gate roof, or all heads rear for the shockwave
    const c = { x: MON.x + CHEST[0], y: MON.y + CHEST[1] + monY() };
    const k = clamp(a.t / a.tell, 0, 1);
    const gr = g.createRadialGradient(c.x, c.y, 0, c.x, c.y, 30 + 20 * k);
    gr.addColorStop(0, `rgba(255,150,60,${0.5 * k})`); gr.addColorStop(1, "rgba(255,120,40,0)");
    g.fillStyle = gr; g.fillRect(c.x - 60, c.y - 60, 120, 120);
  }
}
function drawBeams(g) {
  for (const b of ev.beams) {
    const grow = clamp(b.t / 0.08, 0, 1), fade = b.t < b.dur - 0.1 ? 1 : clamp((b.dur - b.t) / 0.1, 0, 1);
    const x1 = b.x0 + (b.x1 - b.x0) * grow, y1 = b.y0 + (b.y1 - b.y0) * grow;
    g.globalAlpha = fade;
    g.strokeStyle = "rgba(255,138,42,0.55)"; g.lineWidth = 4 * b.w;
    g.beginPath(); g.moveTo(b.x0, b.y0); g.lineTo(x1, y1); g.stroke();
    g.strokeStyle = "#fff1c0"; g.lineWidth = b.w;
    g.beginPath(); g.moveTo(b.x0, b.y0); g.lineTo(x1, y1); g.stroke();
    g.globalAlpha = 1;
  }
}
function drawHero(g) {
  const h = ev.hero;
  const b = heroPx(h);
  // shadow on the ground
  g.fillStyle = "rgba(0,0,0,0.35)";
  g.beginPath(); g.ellipse(Math.round(b.x), Math.round(b.y) + 1, 5 * h.scale, 2 * h.scale, 0, 0, TAU); g.fill();
  const firing = ev.phase === "fight" && ev.F - h.shotT < 0.15;
  const name = ev.phase === "win" ? (h.alt > 0.5 ? "gw_armor_fly" : h.win && IM.gw_armor_win ? "gw_armor_win" : "gw_armor_idle") // 4.1 W10a: palm raised
    : ev.phase === "lift" && ev.t < 0.5 ? "gw_armor_idle" : firing ? "gw_armor_beam" : (h.moving || h.alt > 2) && ev.phase !== "lift" ? "gw_armor_fly" : (ev.phase === "lift" ? "gw_armor_fly" : "gw_armor_idle");
  const im = IM[name];
  if (!im) return;
  const blink = h.hurtT > 0 && Math.floor(ev.clock * 20) % 2 === 0;
  const bob = h.alt > 2 && !h.dark ? Math.round(Math.sin(ev.clock * TAU / 1.6)) : ev.phase === "win" && ev.t > 12 && Math.sin(ev.clock * TAU / 1.6) > 0.6 ? -1 : 0; // 4.1 W9: the shoulders heave (DOC)
  const s = h.scale;
  const w = Math.max(1, Math.round(im.width * s)), hh = Math.max(1, Math.round(im.height * s));
  const x = Math.round(b.x - w / 2), y = Math.round(b.y - h.alt + 2 - hh + bob - (s < 1 ? (1 - s) * 20 : 0));
  // charge glow at the palm
  if (h.holdT > 0.2 && ev.phase === "fight") {
    const r = 2 + Math.min(6, (h.chargeCd > 0 ? 0.3 : h.holdT / 1.2) * 6), cx = b.x + h.face * 9, cy = b.y - h.alt - 20;
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r * 2);
    gr.addColorStop(0, h.charged ? "rgba(255,250,220,0.95)" : "rgba(255,200,120,0.8)"); gr.addColorStop(1, "rgba(255,120,40,0)");
    g.fillStyle = gr; g.fillRect(cx - r * 2, cy - r * 2, r * 4, r * 4);
  }
  if (blink) return;
  g.save();
  if (h.dark) g.filter = `brightness(${ev.E < 1.2 && Math.floor(ev.E * 6) % 2 ? 1 : 0.55})`;
  if (h.face < 0) { g.translate(x + w, y); g.scale(-1, 1); g.drawImage(im, 0, 0, w, hh); } else g.drawImage(im, x, y, w, hh);
  g.restore();
  if (h.inv > 0 && h.boostT > 0 && DER[name + "_w"]) { g.globalAlpha = 0.35; g.save(); if (h.face < 0) { g.translate(x + w, y); g.scale(-1, 1); g.drawImage(DER[name + "_w"], 0, 0, w, hh); } else g.drawImage(DER[name + "_w"], x, y, w, hh); g.restore(); g.globalAlpha = 1; }
}
function drawPortal(g) {
  if (!ev.portal) return;
  const c = portalCenter(), k = ease((ev.clock - ev.portal.t0) / 0.6);
  const closing = ev.suck ? clamp((ev.clock - ev.suck - 0.7) / 0.4, 0, 1) : 0;
  const r = 40 * k * (1 - closing);
  if (r < 1) return;
  const gr = g.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
  gr.addColorStop(0, "rgba(235,248,255,0.95)"); gr.addColorStop(0.5, "rgba(120,180,255,0.7)"); gr.addColorStop(1, "rgba(40,80,160,0)");
  g.fillStyle = gr; g.beginPath(); g.arc(c.x, c.y, r, 0, TAU); g.fill();
  for (let i = 0; i < 3; i++) {
    const a0 = ev.clock * (3 + i) + i * 2.1;
    g.strokeStyle = `rgba(255,255,255,${0.7 - i * 0.15})`; g.lineWidth = 1.5;
    g.beginPath(); g.arc(c.x, c.y, r * (0.45 + i * 0.18), a0, a0 + 2.2); g.stroke();
  }
}

// ---------- on top of everything (main.js render, screen coords) ----------
export function drawTop(g, game) {
  drawHint(g); // D-70
  if (ev && ev.phase !== "done" && game.room && game.room.id === "gw") {
    if (ev.lb > 0 && ev.phase !== "tf") {
      const h = Math.round(24 * ease(ev.lb));
      g.fillStyle = "#000"; g.fillRect(0, 0, W, h); g.fillRect(0, H - h, W, h);
    }
    if (ev.phase === "tf") drawTF(g);
    else if (["lift", "fight", "out"].includes(ev.phase)) drawHud(g);
    if (ev.keyArt && IM.gw_key4_portal) {
      const tt = ev.clock - ev.keyArt, a = tt < 0.3 ? tt / 0.3 : tt > 1.2 ? clamp((1.5 - tt) / 0.3, 0, 1) : 1;
      if (a > 0) { g.globalAlpha = a; g.fillStyle = "#000"; g.fillRect(0, 0, W, H); g.drawImage(IM.gw_key4_portal, 0, TF_Y); g.globalAlpha = 1; }
    }
    drawSubs(g);
    drawWinDom(); // EV-W3: remaining heads, reward card
    if (ev.invFlash != null && ev.real - ev.invFlash < 0.07) { g.save(); g.globalCompositeOperation = "difference"; g.fillStyle = "rgb(128,128,128)"; g.fillRect(0, 0, W, H); g.restore(); } // 3A D1: inverted flash, toned down to 50 % grey
  }
  if (wo.a > 0) { g.fillStyle = `rgba(255,252,244,${wo.a})`; g.fillRect(0, 0, W, H); }
}
function drawTF(g) {
  const C = ev.t;
  g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
  if (C < 0.3) { g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); return; }
  let ci = 0;
  for (let i = 0; i < CUTS.length; i++) if (C >= CUTS[i][0]) ci = i;
  const [c0, name] = CUTS[ci], im = IM[name], lt = C - c0;
  let z = 1, ox = 0, oy = 0, dim = 0;
  if (ci === 0) { z = 1 + 0.08 * clamp(lt / 4.2, 0, 1); if (C > 0.6) { ox = Math.round(rnd(-1, 1)); oy = Math.round(rnd(-1, 1)); } }
  else if (ci === 1) z = 1.15 - 0.15 * ease(lt / 0.3);
  else if (ci === 2) ox = Math.floor(C * 30) % 2 ? 2 : -2;
  else if (ci === 3) ox = Math.round(320 * (1 - ease(lt / 0.15)));
  else if (ci === 4) dim = C < 11.2 ? 0.75 : 0;
  else if (ci === 5) z = 1.1 - 0.1 * ease(lt / 1.5);
  if (ev.tfShake && ev.t < ev.tfShake.until) { ox += Math.round(rnd(-1, 1) * ev.tfShake.a); oy += Math.round(rnd(-1, 1) * ev.tfShake.a); }
  g.save();
  g.beginPath(); g.rect(0, TF_Y, W, 180); g.clip();
  if (im) {
    const sw = 320 / z, sh = 180 / z;
    g.drawImage(im, (320 - sw) / 2, (180 - sh) / 2, sw, sh, ox, TF_Y + oy, 320, 180);
  }
  if (ci === 0) { const on = Math.floor(C * 10) % 2; g.fillStyle = on ? "rgba(255,200,140,0.08)" : "rgba(0,0,0,0.08)"; g.fillRect(0, TF_Y, W, 180); }
  if (dim) { g.fillStyle = `rgba(0,0,0,${dim})`; g.fillRect(0, TF_Y, W, 180); }
  // the eyes light: additive glow and a horizontal lens streak, settling over 0.6s
  if (ci === 4 && C >= 11.2) {
    const k = 0.35 + 0.65 * (1 - clamp((C - 11.2) / 0.6, 0, 1));
    g.globalCompositeOperation = "lighter";
    for (const [fx, fy] of [[0.40, 0.43], [0.61, 0.43]]) {
      const x = fx * 320 + ox, y = TF_Y + fy * 180 + oy;
      const gr = g.createRadialGradient(x, y, 0, x, y, 26);
      gr.addColorStop(0, `rgba(255,230,180,${k})`); gr.addColorStop(0.4, `rgba(255,140,40,${0.6 * k})`); gr.addColorStop(1, "rgba(255,100,20,0)");
      g.fillStyle = gr; g.fillRect(x - 26, y - 26, 52, 52);
      g.fillStyle = `rgba(255,210,150,${0.7 * k})`; g.fillRect(Math.round(x - 70 * k), Math.round(y), Math.round(140 * k), 1);
      g.fillStyle = `rgba(255,160,80,${0.35 * k})`; g.fillRect(Math.round(x - 40 * k), Math.round(y) - 1, Math.round(80 * k), 3);
    }
    g.globalCompositeOperation = "source-over";
  }
  // speed lines from the centre
  g.strokeStyle = "rgba(255,255,255,0.35)"; g.lineWidth = 1;
  g.beginPath();
  const n = 40 + Math.floor(Math.random() * 20), cx = 160, cy = TF_Y + 90;
  for (let i = 0; i < n; i++) {
    const an = Math.random() * TAU, r0 = (ci === 1 ? 50 : 85) + Math.random() * 70, r1 = r0 + 40 + Math.random() * 160;
    g.moveTo(cx + Math.cos(an) * r0, cy + Math.sin(an) * r0 * 0.75); g.lineTo(cx + Math.cos(an) * r1, cy + Math.sin(an) * r1 * 0.75);
  }
  g.stroke();
  drawParts(g, ev.tfp);
  g.restore();
  // cut flashes (two frames) and the scripted ones
  if (lt < 0.035) { g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); }
  if (ev.tfFlash && C - ev.tfFlash.t < ev.tfFlash.d) { g.fillStyle = `rgba(255,255,255,${1 - (C - ev.tfFlash.t) / ev.tfFlash.d})`; g.fillRect(0, 0, W, H); }
  // the title in brush strokes
  const tl = mk("title", `left:0;width:100%;top:${u(TF_Y + 112)};text-align:center;font-weight:900;letter-spacing:.12em;color:#fff7e6;` +
    `font-size:${u(30)};text-shadow:0 0 ${u(4)} #ff9a3a,0 0 ${u(10)} #ff6a10,0 ${u(1)} 0 #3a1a08;font-family:"Noto Serif KR","Nanum Brush Script","Batang",serif;transition:none;`);
  if (ev.titleT != null) {
    const k = clamp((ev.clock - ev.titleT) / 0.3, 0, 1);
    tl.innerHTML = `鐵火 <span style="font-size:.6em;letter-spacing:.3em">철화</span>`;
    tl.style.transform = `scale(${1.6 - 0.6 * ease(k)})`;
    tl.style.opacity = String(k);
    tl.style.filter = k < 1 ? `brightness(${2 - k})` : "none";
    show("title", true);
  } else show("title", false);
  const sk = mk("skip", `right:${u(6)};top:${u(TF_Y + 184)};font-size:${u(6)};color:#8c806a;`);
  sk.textContent = "길게 눌러 건너뛰기";
  show("skip", ev.rerun && C < 13.1);
}
function drawHud(g) {
  const show2 = ev.phase !== "lift" || ev.t > 1.0;
  if (!show2) return;
  // side panels become the armor's display
  for (const x0 of [0, 280]) {
    g.fillStyle = "#0d0a09"; g.fillRect(x0, 0, 40, H);
    g.fillStyle = "#17110f"; for (let y = 0; y < H; y += 12) g.fillRect(x0 + 2, y + 2, 36, 9);
  }
  g.fillStyle = "#5a4636"; g.fillRect(39, 0, 1, H); g.fillRect(280, 0, 1, H);
  // right: energy
  const e = ev.energy, gx = 292, gy = 22, gh = 150;
  const blink = (e <= 30 && Math.floor(ev.clock * 4) % 2 === 0);
  g.fillStyle = "#3a2c28"; g.fillRect(gx - 1, gy - 1, 18, gh + 2);
  g.fillStyle = "#120e0c"; g.fillRect(gx, gy, 16, gh);
  const fh = Math.round(gh * e / 100);
  g.fillStyle = blink ? "#ffd27a" : e <= 10 ? "#d8401c" : "#ff8a2a"; g.fillRect(gx, gy + gh - fh, 16, fh);
  g.fillStyle = "#ffd9a0"; g.fillRect(gx, gy + gh - fh, 2, fh);
  g.fillStyle = "rgba(0,0,0,0.3)"; for (let y = gy + 5; y < gy + gh; y += 6) g.fillRect(gx, y, 16, 1);
  pixelText(g, 290, 178, String(Math.ceil(e)).padStart(3, " "), "#ffd9a0");
  // missile pips
  const h = ev.hero, rdy = h && h.missileCd <= 0;
  for (let i = 0; i < 4; i++) {
    g.fillStyle = rdy ? "#e6e2d8" : "#3a3430"; g.fillRect(288 + i * 7, 206, 3, 8);
    g.fillStyle = rdy ? "#ff8a2a" : "#2a2420"; g.fillRect(288 + i * 7, 214, 3, 2);
  }
  if (h && !rdy) { g.fillStyle = "#8c806a"; g.fillRect(288, 218, Math.round(24 * (1 - h.missileCd / 6)), 1); }
  if (h) { const cr = !(h.chargeCd > 0); g.fillStyle = cr ? "#fff0b0" : "#3a3430"; g.fillRect(310, 196, 7, 6); g.fillStyle = cr ? "#ff8a2a" : "#2a2420"; g.fillRect(310, 202, 7, 2); if (!cr) { g.fillStyle = "#8c806a"; g.fillRect(310, 205, Math.round(7 * (1 - h.chargeCd / CHARGE_CD)), 1); } } // D-76 ①: charged-beam pip beside the missile pips, dark while it recharges
  if (ev.attempt === TIER_MAX && ev.phase === "fight" && !ev.pre) { // D-252 ②: the tier-6 auto missiles, top of the right panel
    g.fillStyle = "#2a1c14"; g.fillRect(282, 6, 36, 12); g.fillStyle = "#ff8a2a"; g.fillRect(282, 6, 36, 1); g.fillRect(282, 17, 36, 1);
    g.save(); g.font = "bold 7px sans-serif"; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillStyle = "#ffd9a0"; g.fillText("🚀 자동", 300, 15); g.restore();
  }
  // left: the three heads
  ev.heads.forEach((hd, i) => {
    const y = 20 + i * 52, im = IM.gw_monster;
    if (im) {
      g.save();
      if (hd.down) g.filter = "grayscale(1) brightness(0.5)";
      g.drawImage(im, hd.rect[0], hd.rect[1] + (i === 1 ? 14 : 4), hd.rect[2], hd.rect[2] * 0.75, 6, y, 28, 21);
      g.restore();
    }
    g.fillStyle = "#3a2c28"; g.fillRect(5, y + 24, 30, 4);
    g.fillStyle = "#8a1a14"; g.fillRect(6, y + 25, Math.round(28 * hd.hp / HEAD_HP), 2);
    if (hd.stun > 0 && !hd.down) { g.font = "bold 7px sans-serif"; g.textAlign = "left"; g.fillStyle = Math.floor(ev.clock * 6) % 2 ? "#ffd27a" : "#fff4c0"; g.fillText("기절", 36, y + 14); }
    if (hd.down) { g.fillStyle = "#c4a052"; for (let k = 0; k < 8; k++) { g.fillRect(16 + k, y + 6 + k, 1, 1); g.fillRect(23 - k, y + 6 + k, 1, 1); } }
  });
  drawPortrait(g, 4, 196);
  // the 10% warning: red at the edges
  if (e <= 10) {
    const a = 0.3 + 0.14 * Math.sin(ev.clock * 5);
    for (let k = 0; k < 4; k++) {
      g.fillStyle = `rgba(150,22,16,${a * (1 - k / 4)})`;
      const i = 40 + k * 3, top = k * 3;
      g.fillRect(i, top, 240 - k * 6, 3); g.fillRect(i, H - top - 3, 240 - k * 6, 3);
      g.fillRect(i, top, 3, H - top * 2); g.fillRect(280 - k * 3 - 3, top, 3, H - top * 2);
    }
  }
  const lab = mk("hudlab", `left:0;top:0;width:100%;height:100%;font-size:${u(6)};color:#c4a052;`);
  setHtml("hudlab", `<div style="position:absolute;left:${u(281)};width:${u(39)};top:${u(6)};text-align:center;line-height:1.15">철화<br>에너지</div>` +
    `<div style="position:absolute;left:${u(281)};width:${u(39)};top:${u(222)};text-align:center">미사일</div>` +
    `<div style="position:absolute;left:0;width:${u(39)};top:${u(5)};text-align:center">삼두 재룡</div>` +
    `<div style="position:absolute;left:0;width:${u(39)};top:${u(229)};text-align:center;color:#ff9a3a">숯</div>`);
  show("hudlab", true);
}
// SOOT: the frame from the picture, the half-lidded ember eye drawn here
function drawPortrait(g, x, y) {
  const im = IM.gw_ai_portrait;
  if (im) g.drawImage(im, x, y);
  g.fillStyle = "#0a0808"; g.fillRect(x + 7, y + 9, 18, 13);
  const talking = ev.clock < vo.until;
  const lid = !talking && (ev.clock % 2) > 1.4 ? 2 : 0;
  const glowA = talking ? 0.6 + 0.4 * Math.sin(ev.clock * 18) : 0.7;
  g.fillStyle = `rgba(255,140,40,${0.25 * glowA})`; g.fillRect(x + 9, y + 12, 14, 7);
  g.fillStyle = `rgba(255,150,50,${glowA})`; g.fillRect(x + 11, y + 14 + lid, 2, 2 - Math.min(1, lid)); g.fillRect(x + 19, y + 14 + lid, 2, 2 - Math.min(1, lid));
  g.fillStyle = "#3a302a"; g.fillRect(x + 9, y + 12 + lid, 14, 1);
}
// UI-CH D-160 1.4: the fight hint for the first 10 s of the fight (same words as V1), by the last-used device
function fightHint() {
  return input.last === "pad" ? "비행: 왼스틱 · 빔: A (길게 눌렀다 떼면 충전 빔) · 미사일: X/Y · 부스트: B"
    : input.last === "touch" ? "비행: 왼쪽 스틱 · 빔: 「빔」 (길게 눌렀다 떼면 충전 빔) · 미사일: 「미사일」 · 부스트: 「부스트」"
    : "비행: WASD/방향키 · 빔: J/Space/클릭 (길게 눌렀다 떼면 충전 빔) · 미사일: E · 부스트: K/Shift";
}
function drawFightHint() {
  const on = ev.phase === "fight" && ev.F < 10;
  const d = mk("fhint", `left:${u(44)};width:${u(232)};text-align:center;font-size:${u(5.2)};line-height:1.3;color:#ffe6c0;background:rgba(12,10,10,0.7);padding:${u(1)} ${u(3)};box-sizing:border-box;`);
  if (on) {
    const t = fightHint(); setHtml("fhint", t); d.style.opacity = String(Math.max(0, Math.min(1, 10 - ev.F))); // (pre-final cleanup: the __gwHint test mirror removed)
    const box = dom.aisub, bh = box && box.style.display !== "none" ? box.offsetHeight : 0; // sits just above Soot's box (V1 GW-19), however tall it is
    const b = bh ? `calc(${u(6)} + ${bh}px)` : u(30); if (d.style.bottom !== b) d.style.bottom = b;
  }
  show("fhint", on);
}
function drawSubs(g) {
  drawFightHint(); // UI-CH D-160
  const tf = ev.phase === "tf";
  // the hero's shout during the transformation
  let line = null;
  if (tf) for (const [a, b, s] of SHOUT_SUB[ev.shout || "main"]) if (ev.t >= a && ev.t <= b) line = s;
  const cine = mk("cine", `left:0;width:100%;top:${u(TF_Y + 182)};text-align:center;font-size:${u(9)};font-weight:bold;color:#fff3dc;text-shadow:0 0 ${u(2)} #000,0 0 ${u(3)} #000;`);
  setHtml("cine", line ? `「${line}」` : "");
  show("cine", !!line);
  // SOOT's subtitle box beside the portrait (or under the cut during the transformation)
  const ai = vo.sub && ev.clock < vo.subUntil ? vo.sub : null;
  const box = mk("aisub", `left:${u(44)};width:${u(232)};bottom:${u(4)};background:rgba(10,8,8,0.6);border:${u(1)} solid #5a4636;border-radius:${u(2)};` +
    `padding:${u(2)} ${u(4)};font-size:${u(7.5)};line-height:1.35;box-sizing:border-box;`);
  if (ai && !line) {
    setHtml("aisub", `<span style="color:#ff9a3a;font-weight:bold">숯</span>  ${ai.ko}<div style="font-size:.68em;color:#b0a48c;font-style:italic;margin-top:${u(1)}">"${ai.en}"</div>`);
    show("aisub", true);
    box.style.opacity = String(Math.min(1, (vo.subUntil - ev.clock) / SUB_FADE));
  } else show("aisub", false);
}

// test hook: read-only view of the run
export function debugState() { return ev ? { phase: ev.phase, t: ev.t, F: ev.F, energy: ev.energy, music: mus.cur && mus.cur.name, ready: ready(), heads: ev.heads.map((h) => h.hp), ai: ev.clock < vo.until ? vo.n : null } : null; }
// (pre-final cleanup: debugSet, a state-forcing test lever, removed)
