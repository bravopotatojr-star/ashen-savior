// Hidden event at the Gwanghwamun plaza (room "gw"): samulnori troupe, a giant hand on the palace wall,
// the three-headed ash beast, a full-screen transformation, a flight battle in the Cheolhwa armor,
// and a portal that drops the hero back at the white wolf's den when the energy runs out.
// Hooks: content.js (onEnterPlaza, drawBehind, drawables) and main.js (tick, drawHero, drawWorldTop, drawScreen).
import { W, H, IMG, audio, input, wasPressed, toScreen, screenToWorld, markHires, sfx, fakeMouse, duck as duckBus } from "./engine.js";
import { warpButton } from "./content.js"; // the gates of light reuse the button's warp (runtime call only, no load-order use)
import { drawMissile } from "./cheolmissile.js"; // the shared steel missile sprite (DESIGN_ADD 5.3)
import * as SOOT from "./gwsoot.js";
import * as CAMEO from "./gwcameo.js"; // EV-CM: test_02 heroes, villains and Sifu watching the troupe // EV-S: every Soot line, per-attempt sets, drunk playback, banter (shared by V1/V2/V3)

const TAU = Math.PI * 2;
const FONT = "'Noto Serif KR', 'Nanum Myeongjo', Batang, serif";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const easeOut = (k) => 1 - (1 - clamp(k, 0, 1)) ** 3;
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------- assets (own folder + own loader, so the shared manifest stays untouched) ----------
const G = {};
let imgLoading = null;
function loadImages() {
  if (imgLoading) return;
  imgLoading = (async () => {
    const man = await (await fetch("assets/img/gw/manifest_gw.json")).json();
    const jobs = [];
    for (const kind of Object.keys(man)) for (const name of Object.keys(man[kind])) {
      jobs.push(new Promise((res) => {
        const im = new Image();
        im.onload = () => { G[name] = markHires(im, man[kind][name].k); res(); };
        im.onerror = () => res();
        im.src = `assets/img/gw/${name}.png`;
      }));
    }
    await Promise.all(jobs);
  })().catch(() => {});
}

const SND = {};
const BGM_F = ["gw_samulnori", "gw_metal", "gw_transform", "gw_battle_metal", "gw_battle_metal_in", "gw_battle_metal_cut", "gw_victory"]; // AU-BM D-73, EV-WA M4
const SFX_F = ["gw_armor_lock", "gw_armor_lock2", "gw_beam", "gw_explosion", "gw_firebreath", "gw_flash", "gw_handgrab", "gw_hit",
  "gw_jet", "gw_jing", "gw_lowenergy", "gw_missile", "gw_partfly", "gw_portal", "gw_roar_a", "gw_roar_b", "gw_roar_c", "gw_rumble",
  "gw_singijeon", "gw_singijeon_burst", "gw_partfly_2", "gw_partfly_3", "gw_inhale", // AU-4b: new AU-4a files
  // final sounds (AU-DS death, AU-MS fire/missiles, EV-WA victory + reward)
  "gw_stun", "gw_head_crack", "gw_roar_death", "gw_ash_rise", "gw_body_fall", "gw_stone_scrape", "gw_stone_scrape_2", "gw_stone_scrape_3",
  "gw_crowd_cheer", "gw_reward_sting", "cheol_swallow", "summon_circle", "summon_pop", "gw_fire_inhale", "gw_firebreath_start",
  "gw_firebreath_roar", "gw_sizzle", "gw_fireball_launch", "gw_pod_launch", "gw_cm_impact"];
const VOX_F = ["gw_hero_shout", "gw_hero_shout_alt", ...SOOT.FILES, "gw_sm_eolssigu", "gw_sm_scream_a", "gw_sm_scream_b", "gw_sj_fire_a", "gw_sj_fire_b",
  "gw_cm_toro", "gw_cm_rel", "gw_cm_ronin", "gw_cm_doc", "gw_cm_sifu_kiai", "gw_cm_sifu_hah"]; // every Soot line (EV-SA), people (EV-WA), cameos (EV-CM)
let sndLoading = null;
function loadSounds() {
  if (sndLoading || !audio.ctx) return;
  const list = [...BGM_F.map((n) => ["bgm", n]), ...SFX_F.map((n) => ["sfx", n]), ...VOX_F.map((n) => ["voice", n])];
  sndLoading = Promise.all(list.map(async ([d, n]) => {
    try {
      const r = await fetch(`assets/${d}/${n}.mp3`);
      if (r.ok) SND[n] = await audio.ctx.decodeAudioData(await r.arrayBuffer());
    } catch { /* missing sound: stay silent */ }
  }));
}

// ---------- audio: music bus (under the game's music volume), sfx, voice with ducking ----------
let duck = null;
function bus() {
  if (!audio.ctx || !audio.bgmGain) return null;
  if (!duck) { duck = audio.ctx.createGain(); duck.connect(audio.bgmGain); }
  return duck;
}
const mus = { src: null, gain: null, name: null, intro: null };
function playMusic(name, o = {}) {
  stopMusic(0);
  const b = bus(), buf = SND[name];
  mus.name = name;
  if (!b || !buf) return;
  const c = audio.ctx, t = c.currentTime;
  const g = c.createGain();
  g.gain.setValueAtTime(o.vol ?? 0.75, t);
  g.connect(b);
  // D-73: an intro sting (gw_battle_metal_in, one bar) on the downbeat, the loop joined sample-exact on the audio clock after it
  let at = t;
  if (o.intro && SND[o.intro]) {
    const i = c.createBufferSource();
    i.buffer = SND[o.intro]; i.connect(g); i.start(t);
    mus.intro = i; at = t + SND[o.intro].duration;
    (window.__musLog = window.__musLog || []).push({ intro: o.intro, at: +t.toFixed(4), loopAt: +at.toFixed(4) });
  }
  const s = c.createBufferSource();
  s.buffer = buf;
  if (o.loop) { s.loop = true; s.loopStart = o.loopStart || 0; s.loopEnd = o.loopEnd || buf.duration; }
  s.connect(g);
  s.start(at, o.offset || 0);
  mus.src = s; mus.gain = g;
}
function musicVol(v, dur = 0.3) {
  if (!mus.gain) return;
  const t = audio.ctx.currentTime, gg = mus.gain.gain;
  gg.cancelScheduledValues(t); gg.setValueAtTime(gg.value, t); gg.linearRampToValueAtTime(v, t + dur);
}
function stopMusic(fade = 0) {
  if (!mus.src) { mus.name = null; return; }
  const t = audio.ctx.currentTime, { src, gain } = mus;
  gain.gain.cancelScheduledValues(t); gain.gain.setValueAtTime(gain.gain.value, t);
  const stopAt = fade > 0 ? t + fade + 0.05 : t + 0.025; // a 20 ms ramp even for a hard cut (no click, D-73 _cut)
  gain.gain.linearRampToValueAtTime(0, t + Math.max(0.02, fade));
  for (const s of [src, mus.intro]) if (s) try { s.stop(stopAt); } catch { /* already stopped */ }
  mus.src = null; mus.gain = null; mus.name = null; mus.intro = null;
}
// every live sound effect, so the death blow can cut them all at once (DESIGN_ADD 3A D1)
const liveSfx = new Set();
function cutAllSfx(fade = 0.02) { for (const h of [...liveSfx]) stopSnd(h, fade); liveSfx.clear(); }
const sfxLast = {};
let booms = 0;
let lastDuck = 0.5; // the music duck of the last voice line (logged)
let lastSfxDuck = 0.42;
let voEnd = 0; // audio-clock time the current voice line ends
const DUCK_SFX = new Set(["gw_beam", "gw_hit", "gw_missile", "gw_singijeon_burst", "gw_explosion", "gw_jet",
  // D-118 (SD-12, EV-W1 r2 output recording): the attack sounds that land on a warning line - roars, breath, flash, debris, pod, impact
  "gw_roar_a", "gw_roar_b", "gw_roar_c", "gw_fire_inhale", "gw_firebreath", "gw_firebreath_start", "gw_firebreath_roar", "gw_fireball_launch", "gw_flash", "gw_partfly", "gw_pod_launch", "gw_cm_impact", "gw_shockwave"]);
const VOICE_GAIN = 1.3; // voices were mastered ~6 dB under the beams; lift them a little
// AU-2/AU-4b SD-03: the event ran at about -9 LUFS out (target -18 +-2, TP <= -1); every event sound and voice (not the music)
// passes one trim per destination. Measured once on a 46 s attempt-3 fight: -9.0 -> see wp/AU-2.
const EV_TRIM = 0.32, EV_TRIM_VOX = 0.25, EV_TRIM_TELL = 0.25; /* D-181 1: voices 0.36 -> 0.25 (-3.2 dB, user D-180) */ // sfx -12 dB, voices -8.9 dB: the voices stay ~3 dB over the effects (SD-12) (D-179 2: tells fixed at 0.25) // D-181 4: V1 fight I -20.45/-20.91 at 0.25 -> ducked effects 0.32 (same as V3)
const EV_BIG = new Set(["gw_explosion", "gw_core_burst", "gw_body_fall"]);
const trims = new Map();
function evTrim(out, k = EV_TRIM) {
  if (!out || !audio.ctx) return out;
  let t = trims.get(out);
  if (!t) { t = audio.ctx.createGain(); t.gain.value = k; t.connect(out); trims.set(out, t); }
  return t;
}
function play(name, vol = 1, rate = 1, o = {}) {
  if (!audio.ctx || !SND[name]) return null;
  const c = audio.ctx, now = c.currentTime;
  if (o.gap && sfxLast[name] && now - sfxLast[name] < o.gap) return null;
  if (name === "gw_explosion" && booms >= 3) return null;
  sfxLast[name] = now;
  // while Soot talks, the rapid-fire combat sounds step back so the line stays clear (SND: voice over beams)
  // D-130: the voice pre-duck moves every non-dialogue sound through one duck bus (sfxDuckBus); a tell sound (o.noDuck, D-119 5 /
  // D-121) skips it and goes straight to the sfx bus. The old per-sound -7 dB on DUCK_SFX is folded into the bus duck.
  const s = c.createBufferSource();
  s.buffer = SND[name];
  s.loop = !!o.loop;
  s.playbackRate.value = rate;
  const g = c.createGain();
  g.gain.value = vol;
  s.connect(g);
  let out = o.out || (o.voice ? (audio.voxGain || audio.sfxGain) : o.noDuck ? audio.sfxGain : sfxDuckBus()); // AU-4b: voices on the voice bus
  const radio = !!o.out && o.out === radioOut; // D-171 1: the epilogue radio (72, 73) is outside the event mix: no trim
  const k = radio ? 1 : o.voice ? EV_TRIM_VOX : o.noDuck ? EV_TRIM_TELL : EV_TRIM;
  if (!radio) out = evTrim(out, k);
  if (EV_BIG.has(name)) duckBus(audio.musDuck, -3, 0.05, 0.3, 0.3, "big"); // D-171 3: big event sounds dip the music (7.3)
  { const L = window.__sndLog; if (L) { L.push({ t: +(now + (o.delay || 0)).toFixed(3), real: +(performance.now() / 1000).toFixed(3), name, bus: o.voice ? "ev-vox" : "ev-sfx", vol: +(vol * k).toFixed(3), rate: +rate.toFixed(3), pan: o.pan || 0 }); if (L.length > 2000) L.splice(0, L.length - 2000); } } // D-171 4
  if (o.pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = o.pan; p.connect(out); out = p; }
  g.connect(out);
  const h = { src: s, gain: g, name };
  if (!o.voice) liveSfx.add(h);
  if (name === "gw_fire_inhale" && vo.hStart && vo.hStart > c.currentTime - 0.05 && vo.hStart < c.currentTime + 0.9) tellDuckOne(h, Math.max(vo.hStart, c.currentTime)); // D-179 1
  s.onended = () => { liveSfx.delete(h); if (name === "gw_explosion") booms--; };
  if (name === "gw_explosion") booms++;
  s.start(now + (o.delay || 0));
  if (o.dur) s.stop(now + (o.delay || 0) + o.dur);
  return h;
}
// D-130 (user: "숯이 말하기 전에 다른 효과음을 줄이면 되지"): every event sound but the voices runs through this gain; a line ducks it
// (and the music bus) from VPRE s before the voice starts, warnings deeper, and lets go over 0.3 s after the line ends.
let sfxDuck = null;
function sfxDuckBus() {
  if (!audio.ctx || !audio.sfxGain) return audio.sfxGain;
  if (!sfxDuck) { sfxDuck = audio.ctx.createGain(); sfxDuck.connect(audio.sfxGain); }
  return sfxDuck;
}
const VPRE = 0.15;                          // the voice starts this long after it is chosen; the duck ramps over that time
const DUCK_WARN = 0.28, DUCK_LINE = 0.42;   // other sounds under a warning line -11 dB, under any other line -7.5 dB (D-130)
const MUS_DUCK_WARN = 0.71, MUS_DUCK_METAL = 0.71, MUS_DUCK_LINE = 0.79; // D-181 2: music under Soot -3 / -3 / -2 dB (was -11.1 / -9 / -7.5); the effects duck above stays
const DUCK_REL = 0.3;
function preDuck(node, k, t, d, pre = VPRE) {
  const gg = node.gain;
  gg.cancelScheduledValues(t); gg.setValueAtTime(gg.value, t);
  gg.linearRampToValueAtTime(k, t + Math.max(0.02, pre));
  gg.setValueAtTime(k, t + Math.max(0.02, pre) + d); gg.linearRampToValueAtTime(1, t + Math.max(0.02, pre) + d + DUCK_REL);
}
function stopSnd(h, fade = 0) {
  if (!h) return;
  try {
    const t = audio.ctx.currentTime;
    h.gain.gain.cancelScheduledValues(t); h.gain.gain.setValueAtTime(h.gain.gain.value, t);
    h.gain.gain.linearRampToValueAtTime(0, t + Math.max(0.02, fade));
    h.src.stop(t + Math.max(0.02, fade) + 0.05);
  } catch { /* already stopped */ }
}

// ---------- Soot, the armour's AI: English voice, Korean subtitle, one line at a time (EV-S, DESIGN_ADD 6.2, D-50, D-72) ----------
// levels: 0 story (cuts anything), 1 warning (cuts reactions/banter with a 0.1 s fade, waits behind a story line or warning),
// 2 reaction (cuts banter, waits otherwise), 3 banter (only into silence). The line text, cooldowns and the per-attempt sets
// (attempt 4 sulking, attempt 5 drunk) live in gwsoot.js.
const vq = [];
const vo = { h: null, hic: null, lvl: 9, until: 0, sub: null, subUntil: 0, said: {}, files: {}, n: 0, t0: 0, st: null };
const VLOG = [];
window.__sootLog = VLOG;
const FIGHT_LOG = () => VLOG.filter((x) => x.phase === "fight" && x.kind !== "pre"); // D-125 1: the pre-battle line is not fight talk (D-120 5)
window.__sootStats = (f0, f1) => { const a = f0 ?? (ev.f0Clock ?? 0), b = f1 ?? (ev.fEndClock ?? ev.clock), L = VLOG.filter((x) => x.phase === "fight" && x.kind !== "pre"); return { ...SOOT.talkStats(L, a, b), heard: L.filter((x) => x.t0 >= a && x.t0 < b && x.dur >= 0.6).length }; }; // heard: lines that played 0.6 s or more (D-108)
let radioOut = null;
function radioBus() {
  // DESIGN_ADD 6.4: 72·73 at the den sound "faintly, from somewhere" - a radio band 400-3000 Hz, -6 dB
  if (radioOut || !audio.ctx) return radioOut;
  const c = audio.ctx, hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), g = c.createGain();
  hp.type = "highpass"; hp.frequency.value = 400; lp.type = "lowpass"; lp.frequency.value = 3000; g.gain.value = 0.5;
  hp.connect(lp); lp.connect(g); g.connect(audio.voxGain || audio.sfxGain);
  return (radioOut = hp);
}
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
  vo.h = play(name, vol * VOICE_GAIN, 1, { voice: true, out: o.radio ? radioBus() : undefined, delay: pre }); // D-130: pre s of pre-duck first
  if (!o.radio) tellDuck(pre);
  let d = SND[name] ? SND[name].duration : 3;
  if (vo.h && o.drunk) d = SOOT.applyDrunk(audio.ctx, vo.h.src, SND[name].duration); // attempt 5: slowed, wobbling pitch
  if (vo.h && o.hic && SND[o.hic]) { vo.hic = play(o.hic, VOICE_GAIN, 1, { voice: true, delay: pre + d + 0.12 }); d += 0.12 + SND[o.hic].duration; }
  if (audio.ctx) voEnd = audio.ctx.currentTime + pre + d;
  // D-130: music and every other event sound duck from the moment the line is chosen (VPRE before the voice), warnings deeper;
  // back over 0.3 s. The battle metal keeps its D-74 -9 dB floor under ordinary lines (EV-W1 r2: line 44 over the metal at 44 %).
  if (audio.ctx) {
    const t = audio.ctx.currentTime, metal = mus.name && mus.name.startsWith("gw_battle_metal");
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
// D-119 2 / D-120 4: game seconds until the next attack tell starts (V1: a tell is the attack start; after an attack the cool is 2.6 s, 2.0 after F60)
function nextTellIn() {
  if (ev.phase !== "fight") return 99;
  const a = ev.atk;
  if (a) return a.t < a.tell ? 0 : Math.max(0, a.tell + a.dur - a.t) + (ev.t > 60 ? 2.0 : 2.6);
  return Math.max(0, ev.atkCool, 3 - ev.t);
}
// D-120 2: talk brake - at 58 % talk so far, no non-must reaction and no banter starts, until 4.2 s of quiet
const braked = (dur = 0) => { // dur: the candidate line, counted as if it had played (the share it would leave behind)
  if (ev.phase !== "fight" || ev.f0Clock == null || ev.clock - ev.f0Clock < 4 || ev.clock - vo.until >= 4.2) return false;
  const span = ev.clock - ev.f0Clock, s = SOOT.talkStats(FIGHT_LOG(), ev.f0Clock, ev.clock).share;
  return (s * span + dur) / (span + dur) >= 0.58;
};
const isWarn = (n) => SOOT.LINES[n] && SOOT.LINES[n][5] === "warn";
// D-72 (user: "화면에 나오는 시간이 너무 짧아서 쓱 지나간다"): a subtitle stays for the longest of audio + 0.9 s, the Korean at
// 7 characters a second, the English at 15, and 2.5 s; its last 0.4 s fades. The queue waits for the text, so lines never stack.
const SUB_HOLD = 0.9, SUB_KO_CPS = 7, SUB_EN_CPS = 15, SUB_MIN = 2.5, SUB_FADE = 0.4;
function subHold(ko, en, dur) { return Math.max(dur + SUB_HOLD, ko.length / SUB_KO_CPS, en.length / SUB_EN_CPS, SUB_MIN); }
function sootAttempt() { return ev.pre || !ev.attempt ? gwAttempt() : ev.attempt; }
// o.kind: "line" (numbered line, may be swapped for the attempt-4/5 recording), "pre" (the pre-battle line of this attempt),
// "win" (the victory about-face of the attempt that won), "banter" (o.pick from the banter picker); o.radio: the den's radio band
// SD-16 / quality_bar 247: every line asked for and not played is logged with its fate (queued / dropped) and the line it lost to
const DROPS = (window.__sootDrop = window.__sootDrop || []);
const dropAt = {}; // D-125 2: the same line with the same fate is logged once a second
function ai(n, o = {}) {
  const r = aiCore(n, o);
  const fate = vq.some((q) => q.n === n) ? "queued" : "dropped", key = n + ":" + fate;
  if (r === false && !(ev.clock - (dropAt[key] ?? -9) < 1) && (dropAt[key] = ev.clock) != null) DROPS.push({ n, kind: o.kind || "line", F: +(ev.t || 0).toFixed(2), clock: +ev.clock.toFixed(3), phase: ev.phase, fate, busy: ev.clock < vo.until ? vo.n : ev.clock < vo.subUntil ? "sub:" + vo.n : null, force: !!o.force });
  return r;
}
// D-148 (user): in the fight Soot stays quiet until the beast's first attack tell starts (or F8 if that is late); lines asked
// for meanwhile wait in the queue (stale ones expire as usual) and play in order after. ev.sootOpen = the clock she may talk from.
const HOLD_MAX = 8;
function sootHold() {
  if (!ev || ev.phase !== "fight" || ev.pre) return false;
  if (ev.sootOpen != null) return false;
  if (ev.atk || (ev.t || 0) >= HOLD_MAX) { ev.sootOpen = ev.clock; (window.__romanLog = window.__romanLog || []).push({ k: "sootOpen", F: +(ev.t || 0).toFixed(2), by: ev.atk ? ev.atk.type : "F8" }); return false; }
  return true;
}
// D-143 (a): quiet cap - 4.5 s of silence with nothing waiting: one general line not yet said this run (P3 51-63, not the
// return-visit banter), the shortest that ends 0.8 s before the next tell; it ignores the talk brake and is logged "quietcap"
const QUIET_CAP = 4.5, QUIET_POOL = [51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63];
function quietCap() {
  if (ev.phase !== "fight" || ev.pre || vq.length || (ev.t || 0) < 1 || sootHold()) return;
  if (ev.clock < vo.subUntil || ev.clock - Math.max(vo.until, ev.sootOpen ?? 0) < QUIET_CAP) return; // D-148: the quiet opening is not counted
  const room = nextTellIn() - 0.8, attempt = sootAttempt();
  let best = null, bestD = 1e9;
  for (const n of QUIET_POOL) {
    if (vo.said[n] || !SOOT.allowed(n, vo.st, ev.clock)) continue;
    const p = SOOT.lineFor(n, attempt, vo.files);
    if (!p) continue;
    const d = (SND[p.file] ? SND[p.file].duration : 3) / (p.drunk ? 0.93 : 1) + VPRE;
    if (d <= room && d < bestD) { best = n; bestD = d; }
  }
  if (best != null) ai(best, { force: true, quietcap: true });
}
function aiCore(n, o = {}) {
  const kind = o.kind || (n === 1 && ev.pre ? "pre" : "line");
  const L = kind === "banter" ? 3 : kind === "pre" || kind === "win" ? 0 : SOOT.level(n);
  if (kind === "line" && L > 0 && (ev.phase === "win" || ev.phase === "out" || ev.phase === "home")) return false; // after the fight only story lines
  if (sootHold() && (kind === "banter" || (kind === "line" && L > 0))) { queueAi(n, L, o); return false; } // D-148: the opening stays quiet
  if (kind === "line" && !o.force && !SOOT.allowed(n, vo.st, ev.clock)) return false;
  const playing = ev.clock < vo.until;
  if (ev.phase === "fight" && kind === "line" && L === 2) {
    const keepUp = SOOT.MUST.has(n) || SOOT.HEADLINE.has(n) || n === 12 || n === 78;
    if (!keepUp && braked(SND["gw_ai_" + n] ? SND["gw_ai_" + n].duration : 2.5)) return false; // D-120 2
    if (nextTellIn() < 0.8) { queueAi(n, L, o); return false; } // D-120 4: a reaction waits out a tell that is about to start
  }
  // D-120 4: a P1 that is not a tell warning (energy 7, 22 ...) never cuts the line playing: it goes to the front of the queue (3 s)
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
  // D-105 (talk share 45-60 %, DESIGN_ADD 6.1): a reaction that is not a must-hear needs the banter gap (3.0 s, 4.6 s above 55 % talk) after the last line
  else if (L === 2 && !SOOT.MUST.has(n) && !o.force && ev.clock - vo.until < banterGap()) { if (n === 12 || n === 78) queueAi(n, L, o); return false; } // D-109 4: 12 waits up to 6 s
  // the fight's opening line owns the start: anything that would play just before it waits instead of being cut
  if (ev.phase === "fight" && !ev.pre && n !== 1 && !vo.said[1] && ev.t < 0.6) { queueAi(n, L, o); return false; }
  // D-50: a must-hear line cut in its first 0.6 s (a syllable) plays again afterwards; cut reactions and banter are dropped
  if (playing && vo.n && SOOT.MUST.has(vo.n) && ev.clock - vo.t0 < 0.6) { queueAi(vo.n, vo.lvl, vo.o); vo.said[vo.n]--; }
  // D-118: a head-down line cut before 80 % (r2: 24 cut by a warning at 0.67 s) plays once more after it
  else if (playing && SOOT.HEADLINE.has(vo.n) && !vo.headAgain[vo.n] && ev.clock - vo.t0 < 0.8 * (vo.until - vo.t0)) { vo.headAgain[vo.n] = true; queueAi(vo.n, vo.lvl, vo.o); vo.said[vo.n]--; }
  const attempt = sootAttempt();
  const pick = kind === "banter" ? o.pick : SOOT.lineFor(n, attempt, vo.files, kind);
  if (!pick) return false;
  if (ev.phase === "tf" || ev.phase === "home") pick.drunk = false; // the drinking is only revealed by the pre-battle line
  const hic = pick.drunk ? SOOT.hiccupNext() : null;
  const txt = pick.drunk ? SOOT.drunkText(pick.en, pick.ko, hic) : { en: pick.en, ko: pick.ko };
  const file = SND[pick.file] || kind !== "pre" ? pick.file : "gw_ai_1";
  if (playing && VLOG.length) { const lv = VLOG[VLOG.length - 1]; if (lv.t0 + lv.dur > ev.clock) { lv.dur = +Math.max(0, ev.clock - lv.t0).toFixed(3); lv.cut = true; lv.cutBy = n; } } // the log keeps what was heard
  if (playing) endBanter(ev.clock);
  const d = voice(file, 1, { drunk: pick.drunk, hic, cutFade: L <= 1 ? 0.1 : 0.05, radio: o.radio, warn: isWarn(n) && kind === "line" });
  vo.n = n; vo.t0 = ev.clock + VPRE; vo.lvl = L; vo.o = o; vo.file = file;
  vo.until = ev.clock + d;
  vo.sub = txt; vo.subUntil = ev.clock + subHold(txt.ko, txt.en, d); // D-72
  vo.said[n] = (vo.said[n] || 0) + 1;
  vo.files[pick.file] = (vo.files[pick.file] || 0) + 1;
  if (kind === "line") SOOT.markSaid(n, vo.st, ev.clock);
  vo.banterN = kind === "banter" && typeof n === "number" ? n : null; // D-109 2: marked heard only when 80 % of it was heard (endBanter)
  // D-143 (b): head lag = head fall to the start of its line
  const headLag = SOOT.HEADLINE.has(n) && kind === "line" && ev.headDownClock != null ? +(ev.clock + VPRE - ev.headDownClock).toFixed(2) : null;
  VLOG.push({ n, file, kind, lvl: L, t0: +(ev.clock + VPRE).toFixed(3), dur: +(d - VPRE).toFixed(3), pre: VPRE, F: +(ev.t || 0).toFixed(2), phase: ev.phase, attempt, drunk: !!pick.drunk, hic: hic || null, ko: txt.ko, trig: o.quietcap ? "quietcap" : o.trig || null, tell: ev.atk ? ev.atk.type + "@" + ev.atk.t.toFixed(2) : null, duck: lastDuck, sfxDuck: lastSfxDuck, headLag });
  (window.__subT = window.__subT || []).push({ v: 1, n, t0: +ev.clock.toFixed(3), audio: +d.toFixed(3), shownFor: +(vo.subUntil - ev.clock).toFixed(3) });
  ev.aiPulse = ev.clock;
  return true;
}
// DESIGN_ADD 6.3: banter only into 3.0 s of silence, never on top of a telegraph or just before one, nor during the volley call
// D-105: a fixed 3.0 s gap gave 64-69 % talk in the 44 s V1 fight. The gap now follows the running share: 3.0 s while the
// fight so far is under 55 % talk, 4.6 s above it (keeps the 5.0 s max-silence rule of 6.1)
const banterGap = () => (ev.f0Clock != null && ev.clock - ev.f0Clock > 4 && SOOT.talkStats(FIGHT_LOG(), ev.f0Clock, ev.clock).share >= 0.5 ? 4.6 : 3.0); // r2: 0.55 -> 0.50 (attempt 4 at 0.646)
// D-109 2-3: a banter line counts as heard only if 80 % of it played; 64/65 cut earlier come back once in the same run
function endBanter(at) {
  const n = vo.banterN; if (n == null) return;
  vo.banterN = null;
  const frac = (at - vo.t0) / Math.max(0.01, vo.until - vo.t0);
  if (frac >= 0.8) SOOT.heardMark(n);
  else { vo.said[n] = Math.max(0, (vo.said[n] || 1) - 1); if ((n === 64 || n === 65) && !vo.again) vo.again = n; }
}
function banterTick() {
  if (ev.phase !== "fight" || ev.pre || vq.length || ev.t < 1 || sootHold()) return;
  if (vo.banterN != null && ev.clock >= vo.until) endBanter(vo.until);
  if (ev.clock < vo.subUntil || ev.clock - vo.until < banterGap() + 0.3) return; // D-109 1: +0.3 s so a reaction freed at the same gap goes first
  const a = ev.atk;
  if (a && a.t < Math.min(a.tell, 0.6)) return;
  if (!a && ev.atkCool < 1.2) return;
  if (ev.carts.some((c) => c.fuse > 0)) return;
  if (braked(2.5)) return; // D-120 2
  // D-119 2: a banter starts only if it ends 0.3 s before the next tell (also while an attack runs); the first line of the usual
  // order that fits the room is taken, none fits = no banter (a silence that ends in a warning is the D-108 3 exception)
  const room = nextTellIn() - 0.3, attempt = sootAttempt(), st = ev.game ? ev.game.state.flags : {};
  const fits = (p) => p && (SND[p.file] ? SND[p.file].duration : 3) / (p.drunk ? 0.93 : 1) <= room;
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

// ---------- layout (toScreen units) ----------
const GATE_X = 512;            // the gate's centre line
const MON_TOP = -100;          // the beast's top edge when fully risen
const MON_W = 256;
const HEADS = [
  { name: "뿔머리", eye: [52, 57], mouth: [44, 64], r: 20, mul: 1 },
  { name: "큰머리", eye: [126, 57], mouth: [126, 68], r: 24, mul: 0.8 },
  { name: "가시머리", eye: [197, 57], mouth: [207, 64], r: 20, mul: 1 },
];
const CHEST = [126, 110];
const WALL_L = 9, WALL_R = 9; // wall tiles the hands grip: (0, WALL_L) and (WALL_R, 0)
const TROUPE = [
  { spr: "gw_sm_kkwaenggwari", i: -1.5 }, { spr: "gw_sm_janggu", i: -0.5 }, { spr: "gw_sm_buk", i: 0.5 }, { spr: "gw_sm_jing", i: 1.5 },
];
const TC = 10.3; // the troupe's semicircle centre (world), in front of the woldae steps
const CARTS = [{ x: 7.6, y: 11.0, flip: false }, { x: 11.0, y: 7.6, flip: true }];
const FLY = { x0: 330, x1: 694, y0: 110, y1: 205 }; // flight area for the shadow
const ALT = 24;
const VOLLEYS = [12, 27, 42, 57, 72, 87, 102, 117, 132, 147]; // D-48: the longer fight keeps its volleys to the end
const HEAD_HP = 380;   // D-45 (user, amended): head HP x4 of the old 100 (100 -> 200 -> 400); D-146 (user): 5 % lower -> 380
const ENERGY_K = 0.7;  // D-45 (user): every Cheolhwa energy loss at 0.7x
const CHARGE_CD = 6; // D-76: seconds between charged beams (DESIGN_ADD 15)
const FLOOR_T = 40, END_T = 140; // D-76: V1 floor F40 (was F43, D-59; F58/F110 before D-48) — V1 hit 7 energy to spare at attempt 3 with F43
// D-45 2-3 (user): from the second try on, Cheolhwa hits 10% harder per try (stacked), cycling every five tries
// (1.00, 1.10, 1.21, 1.33, 1.46, then 1.00 again). Counter in its own key (not the save, D-06): +1 when a fight
// starts, reset to 0 on victory, so a loss, an energy-out or leaving mid-fight all count as a failed try.
const RETRY_KEY = "ashen-gw-retry";
let retryOverride = null; // debug only (window.__gwRetry.set), never written
function retryCount() { try { return Math.max(0, parseInt(localStorage.getItem(RETRY_KEY) || "0", 10) || 0); } catch { return 0; } }
function setRetryCount(n) { try { localStorage.setItem(RETRY_KEY, String(n)); } catch { /* private mode */ } }
function gwAttempt() { return retryOverride != null ? retryOverride : (retryCount() % 5) + 1; }
function atkMulFor(a) { return Math.pow(1.1, a - 1); }
function retryOnFightStart() { const a = gwAttempt(); setRetryCount(retryCount() + 1); return a; }
function retryOnWin() { setRetryCount(0); }
window.__gwRetry = { get: gwAttempt, count: retryCount, set: (a) => { retryOverride = a == null ? null : (((Math.round(a) - 1) % 5) + 5) % 5 + 1; return gwAttempt(); } };

// ---------- event state ----------
const ev = { phase: "off", clock: 0 };
// EV-CM: what the cameos may read and call (they never touch the fight)
const cameoApi = {
  ev, play, voiceGain: VOICE_GAIN, toScreen, bubble: (g, x, y, t) => bubble(g, x, y, t),
  headPos: (hd) => headPos(hd), aliveHead: () => (ev.heads ? [ev.heads[1], ev.heads[0], ev.heads[2]].find((h) => h && !h.down) : null),
  quiet: () => ev.clock > vo.until + 0.3 && ev.clock > vo.subUntil - 0.5,
};
function resetEvent() {
  CAMEO.reset();
  // start from a clean slate (stray flags such as homing/eyeOn/rise must not leak into the next run)
  const clock = ev.clock || 0;
  for (const k of Object.keys(ev)) delete ev[k];
  ev.clock = clock;
  Object.assign(ev, {
    phase: "off", t: 0, prevT: 0, hold: false, s0: 0, first: false, replay: false,
    troupe: TROUPE.map((m) => ({ ...m, x: TC + 0.8 * m.i + 0.25 * m.i * m.i, y: TC - 0.8 * m.i + 0.25 * m.i * m.i, gone: false, frozen: false })),
    handL: null, handR: null, monY: 220, eyes: 0, monLift: 0, rumble: null, parts: [], sparks: [],
    sub: null, subUntil: 0, flashA: 0, flashT: 0, white: 0, cam: null, camZ: null, skipHold: 0,
    hero: null, energy: 100, heads: null, atk: null, atkCool: 3, shocks: [], balls: [], missiles: [], arrows: [], beams: [],
    volleyIdx: 0, carts: CARTS.map((c) => ({ ...c, fuse: 0, shout: 0 })), flinch: 0, lastShock: 0, pendingShock: 0, warned: {},
    hits: [], lastAtkInput: 0, missileCool: 0, boostCool: 0, headsDown: 0, reviveT: 0, headsAll: false, portal: null, cut: null, aiPulse: -9,
    hudA: 0, hint: null, skipped: false, tilt: null, necks: [], real: 0, lowT: 0, lowFx: false, stopUntil: 0, slow: null,
  });
  vo.until = 0; vo.sub = null; vo.subUntil = 0; vo.said = {}; vo.files = {}; vo.lvl = 9; vo.n = 0; vo.banterN = null; vo.again = null; vo.headAgain = {}; vo.st = { said: vo.said, at: {}, cls: {} };
  SOOT.resetDrunk();
  vq.length = 0;
  for (const k in dropAt) delete dropAt[k];
}
// queued lines play in the next gap, most urgent first (D-50/D-72; DESIGN_ADD 6.2 waits: warning 1.0 s, reaction 2.5 s, must-hear 6 s)
function pumpAi() {
  if (sootHold()) return; // D-148: nothing plays or ages before the opening
  for (let i = vq.length - 1; i >= 0; i--) {
    const q = vq[i], age = ev.clock - (ev.sootOpen != null ? Math.max(q.at, ev.sootOpen) : q.at); // D-148: waiting starts at the opening
    if (SOOT.HEADLINE.has(q.n) && q.down != null && ev.clock - q.down > 8) { vq.splice(i, 1); DROPS.push({ n: q.n, F: +(ev.F ?? ev.t ?? 0).toFixed(2), clock: +ev.clock.toFixed(3), phase: ev.phase, fate: "expired", waited: +(ev.clock - q.down).toFixed(2), busy: vo.n, fromFall: true }); continue; } // D-151: 8 s from the fall
    const keep = SOOT.HEADLINE.has(q.n) ? 8 : q.n === 7 || q.front ? (vq.some((h) => SOOT.HEADLINE.has(h.n)) ? 8 : 3) : q.n === 10 ? 5 : SOOT.MUST.has(q.n) || q.n === 12 || q.n === 78 ? 6 : q.lvl <= 1 ? 1.0 : 2.5;
    if (age > keep) { vq.splice(i, 1); DROPS.push({ n: q.n, F: +(ev.t || 0).toFixed(2), clock: +ev.clock.toFixed(3), phase: ev.phase, fate: "expired", waited: +age.toFixed(2), busy: vo.n }); }
  }
  if (!vq.length) return;
  // D-118 / D-143 (b): story lines and tell warnings first, then a head-down line, then the other P1 lines (energy), then reactions
  const rank = (q) => (q.lvl === 0 ? 0 : q.lvl === 1 && isWarn(q.n) ? 1 : SOOT.HEADLINE.has(q.n) ? 2 : q.lvl === 1 ? 3 : 4);
  vq.sort((a, b) => rank(a) - rank(b) || a.at - b.at);
  const q = vq[0];
  // story lines and warnings go as soon as the voice is free; reactions also wait for the text to fade (D-72)
  if (ev.clock < (q.lvl <= 1 ? vo.until : Math.max(vo.until + (SOOT.MUST.has(q.n) || q.n === 12 || q.n === 78 ? 0.35 : banterGap()), vo.subUntil))) return;
  vq.shift();
  ai(q.n, { ...(q.o || {}), force: true });
}
resetEvent();

export function isActive() { return ev.phase !== "off" && ev.phase !== "s0"; }

// ---------- entering the plaza ----------
export const ARRIVAL_LINE = "…문 앞에서 사물놀이패가 판을 벌이고 있다. 꽹과리 소리가 하늘을 찢는다.";
export function onEnterPlaza(game) {
  loadImages(); loadSounds();
  resetEvent();
  ev.phase = "s0";
  ev.room = game.room;
  ev.replay = !!game.state.flags.gwEventSeen;
  // the hwacha carts stand at the foot of the woldae (their tiles block walking)
  for (const c of CARTS) game.room.blocked[Math.floor(c.y)][Math.floor(c.x)] = true;
  // the lead (kkwaenggwari) player can be examined to start the event
  const lead = ev.troupe[0];
  game.objs.push({ kind: "obj", x: lead.x, y: lead.y, r: 1.4, gwLead: true, act: async () => { if (ev.phase === "s0") start(game); } });
  playSamulnori(game);
}
function playSamulnori(game) {
  // the plaza's own music gives way to the troupe
  if (audio.current) { const t = audio.ctx.currentTime, o = audio.current; o.gain.gain.cancelScheduledValues(t); o.gain.gain.setValueAtTime(o.gain.gain.value, t); o.gain.gain.linearRampToValueAtTime(0, t + 0.4); try { o.src.stop(t + 0.45); } catch { /* stopped */ } audio.current = null; }
  audio.currentName = "_gw";
  playMusic("gw_samulnori", { loop: true, vol: 1.0, loopEnd: 74.0 }); // AU-4b: vol 0.7 -> 1.0 (file -18.2); the last 1 s is dead air (-61 dB), the loop skips it
  ev.samulWanted = !mus.src;
}

function start(game) {
  ev.game = game;
  ev.phase = "intro"; ev.t = -1e-6; ev.prevT = -2e-6;
  ev.hold = true; game.scripting++;
  game.room.def = { ...game.room.def }; // camera tweaks stay on this room instance
  ev.def = game.room.def;
  ev.camZ = game.room.def.camZoom || 1.05;
  game.objs = game.objs.filter((o) => !o.gwLead && !o.gwGate); // the gate of light goes out with the music (DESIGN.md 2)
  game.room.gwGate = false;
  game.player.state = "idle"; game.player.moving = false;
  game.lb = 1;
}

// ---------- per frame ----------
export function tick(game, dt) {
  const room = game.room;
  if (room && (room.id === "f5" || room.id === "gw")) { loadImages(); loadSounds(); ensureGateObj(game); CAMEO.load(markHires); }
  denHint(game, dt); // D-70
  if (ev.phase === "off") return;
  if (window.__gwFreeze) dt = 0; // console testing: hold the event still for screenshots
  // left the plaza (warp button, title screen...): end everything
  if (game.mode !== "play" || !room || room !== ev.room) { if (ev.phase !== "home") abort(game); return; }
  // time: ev.real counts real seconds; the fight runs on a scaled dt (head-fall slow-mo, hit-stops, 14.8-3/-4); the death and victory
  // timeline keeps real seconds (DESIGN_ADD 3A: "게임 시간, 히트스톱 포함") while what moves on screen takes the slow-mo (vis)
  ev.real = (ev.real || 0) + dt;
  const rawDt = dt, vis = timeScale();
  if (ev.phase !== "win") dt *= vis;
  ev.vdt = rawDt * vis;
  ev.clock += ev.phase === "win" ? ev.vdt : dt;
  // sounds arrived late (audio unlocked inside the plaza): the plaza tune the engine just started must give way too (WP-90 r2 log: village under samulnori)
  if (ev.samulWanted && ev.phase === "s0" && SND.gw_samulnori) playSamulnori(game);
  // ...and if the engine's pending room tune starts after ours, it goes too: the plaza event owns the music
  if (audio.current && audio.currentName !== "_gw") {
    const t = audio.ctx.currentTime, o = audio.current;
    o.gain.gain.cancelScheduledValues(t); o.gain.gain.setValueAtTime(o.gain.gain.value, t); o.gain.gain.linearRampToValueAtTime(0, t + 0.3);
    try { o.src.stop(t + 0.35); } catch { /* stopped */ }
    audio.current = null; audio.currentName = "_gw";
  }
  updateParts(ev.phase === "win" ? ev.vdt : dt);
  // GW-19: under 50 fps for 2 s the event keeps only 60 % of new particles (sticky for the run)
  const fr = game.dtReal || 0.016;
  ev.lowT = fr > 0.02 ? (ev.lowT || 0) + rawDt : 0;
  if (ev.lowT > 2 && !ev.lowFx) { ev.lowFx = true; romanLog("lowFx", { fps: Math.round(1 / fr) }); }
  const nParts = ev.parts.length;
  if (ev.phase === "s0") return tickS0(game, dt);
  if (ev.phase === "fight" || ev.phase === "tf" || ev.phase === "out" || ev.phase === "win") { pumpAi(); banterTick(); quietCap(); }
  ev.prevT = ev.t; ev.t += dt;
  if (ev.phase === "intro") tickIntro(game, dt);
  else if (ev.phase === "tf") tickTf(game, dt);
  else if (ev.phase === "fight") tickFight(game, dt);
  else if (ev.phase === "out") tickOut(game, dt);
  else if (ev.phase === "win") tickWin(game, dt);
  CAMEO.tick(cameoApi, dt); // EV-CM
  if (ev.lowFx && ev.parts.length > nParts) { const add = ev.parts.length - nParts; ev.parts.splice(nParts, Math.round(add * 0.4)); }
  fxSample();
  applyCam(game, dt);
}
// GW-19 evidence: every 0.5 s (real) the D-63 curve value and the live particle count. V1 draws its effects from the fight itself
// (no auto weapons, WP-90 6.2 「해당 없음」) - the ramp is the D-63 formula, logged only, it scales nothing
function fxSample() {
  if (ev.phase !== "fight" && ev.phase !== "win") return;
  if ((ev.fxAt || 0) > ev.real) return;
  ev.fxAt = ev.real + 0.5;
  const hs = ev.heads || [], cut = hs.length ? hs.reduce((s, h) => s + (1 - h.hp / HEAD_HP), 0) / hs.length : 0;
  const ramp = ev.phase === "win" ? 1 : Math.min(1, 0.05 + 0.1 * ((ev.attempt || 1) - 1) + 0.75 * cut);
  (window.__fxLog = window.__fxLog || []).push({ phase: ev.phase, F: +(ev.t || 0).toFixed(2), real: +ev.real.toFixed(2), ramp: +ramp.toFixed(3), parts: ev.parts.length, lowFx: !!ev.lowFx });
}
function cue(at) { return ev.prevT < at && ev.t >= at; }
function abort(game) {
  stopMusic(0.3);
  cutAllSfx(0.2);
  stopSnd(ev.rumble, 0.2);
  if (vo.h) stopSnd(vo.h, 0.1);
  if (ev.hold) { ev.hold = false; game.scripting = Math.max(0, game.scripting - 1); }
  resetEvent();
}

function tickS0(game, dt) {
  const free = !game.dialog && !game.menu && !game.paused && game.scripting === 0;
  if (!free) return;
  ev.s0 += dt;
  const p = game.player;
  if (Math.hypot(p.x - TC, p.y - TC) < 1.9 || ev.s0 > 25) start(game);
}

// ---------- S1 + S2: the hand, the beast ----------
function tickIntro(game, dt) {
  const T = ev.t;
  // camera: up toward the left wall, then the gate front pulling back, then back to the hero
  const hl = wallTop("L");
  if (T < 3) setCam(hl.x + 60, 70, 1.05);
  else if (T < 15) setCam(GATE_X, 40, lerp(1.05, 0.9, easeOut((T - 3) / 2)));
  else {
    // the hero answers the beast: low in frame, the three heads still above him (MS-10)
    // hard cut from the roaring beast to a close shot of the hero, fists up, embers rising (reverse shot)
    const q = toScreen(game.player.x, game.player.y);
    setCam(q.x, q.y - 34, 1.6);
    if (cue(15.0)) snapCam();
  }
  if (cue(0.8)) {
    ev.handL = { t0: ev.clock };
    stopMusic(0); // the music dies on the impact, no fade
    play("gw_handgrab", 1);
    game.shake(3, 0.6);
    flash(1, 0.06);
    debris(hl.x, hl.y, 12);
    for (const m of ev.troupe) m.frozen = true;
  }
  if (cue(0.9)) { play("gw_jing", 0.5); ev.troupe[3].dropped = true; }
  if (cue(1.6)) {
    ev.handL.squeeze = ev.clock;
    ev.rumble = play("gw_rumble", 1.0, 1, { loop: true }); // AU-4b: file 15.6 dB lower (AU-4a), 0.4 -> 1.0
    if (ev.rumble) ev.rumble.gain.gain.linearRampToValueAtTime(2.5, audio.ctx.currentTime + 4);
  }
  if (T > 1.6 && T < 14) game.shake(1, 0.1);
  if (cue(2.2)) subtitle("…!", 0.8);
  if (cue(3.0)) { playMusic("gw_metal", { vol: 1.0 }); ev.rise = true; }
  if (ev.rise) ev.monY = 220 * (1 - easeOut((T - 3) / 10.5));
  if (T > 3 && T < 14.5) game.shake(T > 9 ? 2 : 1, 0.1);
  if (cue(5.0)) { play("gw_roar_a", 0.7); ev.eyeOn = ev.clock; }
  if (cue(6.0)) {
    for (const m of ev.troupe) { m.flee = ev.clock; m.bubble = ev.clock; }
    play("gw_sm_scream_a", 0.8 * VOICE_GAIN, 1, { voice: true }); play("gw_sm_scream_b", 0.8 * VOICE_GAIN, 1, { voice: true, delay: 0.35 }); // EV-WA: the troupe flees (English, D-46)
  }
  if (cue(7.5)) play("gw_roar_b", 0.6);
  if (cue(9.0)) { play("gw_roar_c", 0.6); play("gw_handgrab", 0.6); ev.handR = { t0: ev.clock }; const r = wallTop("R"); debris(r.x, r.y, 10); }
  if (cue(13.5)) ev.monLift = 2;
  if (cue(14.0)) {
    play("gw_roar_a", 0.7); play("gw_roar_b", 0.6); play("gw_roar_c", 0.6);
    flash(0.8, 0.1);
    game.shake(4, 0.8);
    musicVol(0.75, 1);
    if (ev.rumble) { stopSnd(ev.rumble, 1); ev.rumble = null; }
  }
  if (T > 15 && T < 16.4) {
    const q = toScreen(game.player.x, game.player.y);
    if (Math.random() < 0.6) ev.parts.push({ x: q.x + rnd(-14, 14), y: q.y, vx: rnd(-6, 6), vy: rnd(-40, -20), life: 1.2, max: 1.2, col: Math.random() < 0.5 ? "#ff8a2a" : "#8a847c", s: 1.2, world: true });
  }
  if (cue(15.0)) game.player.face = { x: -0.7071, y: -0.7071 };
  if (cue(16.0)) musicVol(0, 0.5);
  if (T >= 16.5) {
    stopMusic(0);
    ev.phase = "tf"; ev.t = -1e-6; ev.prevT = -2e-6;
    game.lb = 0;
    ev.tfParts = [];
  }
}

// ---------- S3: transformation (full screen) ----------
const CUTS = [
  [0.0, 0.3, null], [0.3, 4.5, "gw_tf1_call"], [4.5, 6.3, "gw_tf2_parts"], [6.3, 8.1, "gw_tf2b_parts"],
  [8.1, 10.1, "gw_tf3_gauntlet"], [10.1, 13.1, "gw_tf4_eyes"], [13.1, 19.6, "gw_tf5_pose"],
];
function tickTf(game, dt) {
  const C = ev.t;
  // replays may skip to the final pose by holding attack/confirm
  if (ev.replay && C < 13.1) {
    if (attackHeld()) ev.skipHold += dt; else ev.skipHold = 0;
    if (ev.skipHold > 0.6) {
      ev.t = 13.1; ev.prevT = 13.0999;
      if (vo.h) stopSnd(vo.h, 0.05);
      ev.tfSub = null;
      playMusic("gw_transform", { vol: 1.0, offset: 13.1 });
      ev.skipHold = 0;
      ev.skipped = true;
    }
  }
  if (cue(0.0)) { playMusic("gw_transform", { vol: 1.0 }); play("gw_flash", 0.8); }
  if (cue(0.6)) {
    const alt = ev.replay && Math.random() < 0.5;
    voice(alt ? "gw_hero_shout_alt" : "gw_hero_shout", 1.0, { now: true }); // synced to the cut: no D-130 pre-roll // already mastered hot (peak -1.6 dB)
    ev.shoutAlt = alt;
  }
  if (cue(4.6)) play("gw_partfly", 0.7, 1.0); // AU-4b: the four cues rotate the three takes
  if (cue(5.0)) play("gw_partfly_2", 0.7, 1.0);
  if (cue(5.4)) play("gw_partfly_3", 0.7, 1.0);
  if (cue(6.5)) play("gw_partfly_2", 0.7, rnd(0.97, 1.03));
  if (cue(7.6)) { play("gw_armor_lock", 0.9); ev.tfFlash = ev.clock; }
  if (cue(8.4)) { play("gw_armor_lock", 0.9); tfBurst(); }
  if (cue(9.0)) { play("gw_armor_lock2", 0.9); tfBurst(); }
  if (cue(11.2)) play("gw_flash", 0.8);
  if (cue(11.6)) ai(!ev.replay ? 2 : (game.state.flags.gwRuns || 0) >= 2 && Math.random() < 0.5 ? 74 : 14); // 6.7: 74 from the third run, half the time
  if (cue(13.1)) { play("gw_explosion", 0.5); ev.tfFlash = ev.clock; }
  if (cue(15.0)) play("gw_flash", 0.8);
  if (cue(13.6) && ev.skipped && !vo.said[14]) ai(14); // a skipped replay still gets Soot's greeting
  // cut changes flash for two frames
  for (const c of CUTS) if (cue(c[0]) && c[0] > 0) ev.cutFlash = ev.clock;
  // ember particles drift in from the edges
  if (Math.random() < 0.5) ev.tfParts.push({ x: Math.random() < 0.5 ? rnd(0, 30) : rnd(W - 30, W), y: rnd(40, H - 40), vx: rnd(-10, 10), vy: rnd(-30, -10), life: 1.4, max: 1.4 });
  for (const p of ev.tfParts) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
  ev.tfParts = ev.tfParts.filter((p) => p.life > 0);
  if (C >= 19.6) beginFight(game);
}
function tfBurst() {
  ev.tfShake = ev.clock;
  for (let i = 0; i < 26; i++) {
    const a = rnd(0, TAU), v = rnd(40, 160);
    ev.tfParts.push({ x: W * 0.5 + rnd(-30, 30), y: H * 0.5 + rnd(-20, 20), vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5, max: 0.5, spark: true });
  }
}

// ---------- S4 + S5: lift-off and the fight ----------
function beginFight(game) {
  ev.atkMul = 1; ev.pre = null; ev.preLog = null; // the try is counted at F0 (D-56), after Soot's opening line
  ev.phase = "fight"; ev.t = -1.500001; ev.prevT = -1.500002;
  flash(1, 0.15);
  snapCam(); // out of the transformation straight into the wide battle frame
  const p = game.player, q = toScreen(p.x, p.y);
  ev.hero = { sx: clamp(q.x, FLY.x0, FLY.x1), sy: clamp(q.y, FLY.y0, FLY.y1), alt: 0, face: -1, vx: 0, vy: 0, boost: 0, inv: 0, knock: 0, kx: 0, ky: 0,
    held: 0, charging: false, fireCool: 0, beamT: -9, scale: 1, blink: 0 };
  ev.heads = HEADS.map((h) => ({ ...h, hp: HEAD_HP, down: false, downT: 0, tell: 0, stun: 0, stunImm: 0 })); ev.stunLog = []; // D-45
  ev.monY = 0; ev.monLift = 2; if (ev.eyeOn == null) ev.eyeOn = ev.clock;
  for (const m of ev.troupe) m.gone = true;
  ev.atkCool = 3;
  ev.lastAtkInput = 0;
  // the two gate guards man the carts
  const guards = game.objs.filter((o) => o.spr && o.spr.startsWith("sumunjang"));
  guards.forEach((o, i) => { const c = CARTS[i]; if (c) { o.x = c.x + (i ? 0.2 : -0.9); o.y = c.y + (i ? -0.9 : 0.2); } });
}
// D-56 (user): "숯이 첫 멘트를 끝낸 후 전투가 시작되어야 한다" + "음악도 헤비메탈 전투 음악으로 바뀌면서".
// F holds at 0 while Soot's opening line plays (the hero can fly and aim, nothing hurts anyone). The line's end is its
// audio length (or the subtitle length if the file failed, see voice()), + PRE_BEAT; then F0: the try is counted,
// the drained-low intro music is replaced by the battle metal on a crash. Replays may skip the line (hold attack 0.6 s).
const PRE_BEAT = 0.3, PRE_MAX = 20; // D-71: speeches up to ~15 s
// D-71 (user: "숯의 첫 멘트가 너무 짧아"): the pre-battle speech by attempt - placeholder chains of existing Soot lines
// until the EV-S speeches arrive (attempt 1 about 10-15 s, later attempts 6-10 s)
const PRE_SPEECH = { first: [1], again: [1] }; // D-71 chain kept, longer speech cancelled (D-72: the problem was display time)
function preClips() { return retryCount() === 0 ? PRE_SPEECH.first : PRE_SPEECH.again; }
// D-75 / EV-SA (asset lane): the opening line is the per-attempt pre-battle line gw_ai_pre_1..5 (hope, let down, again?, sulking, drunk);
// it plays as line 1 (same D-56/D-72 gating). The old line 1 stays as the fallback when the file is missing.
// (EV-S: the text and the file now come from gwsoot.js PRE, chosen in ai() as kind "pre")
function preFight(game, dt) {
  const p = ev.pre;
  ev.t = 0; ev.prevT = 0;
  if (!(ev.clock < vo.until && vo.n === p.cur) && p.q.length && !(p.hold >= 0.6)) { const n = p.q.shift(); ai(n); p.cur = n; p.clips.push({ n, t: +ev.clock.toFixed(3), dur: +(vo.until - ev.clock).toFixed(3) }); }
  const end = (vo.n === p.cur ? vo.subUntil : p.t0 + 0.5) + PRE_BEAT; // D-72: after the text has finished showing
  if (ev.replay && attackHeld()) p.hold = (p.hold || 0) + dt; else p.hold = 0;
  const skip = p.hold >= 0.6;
  if (!skip && ev.clock < end && ev.clock - p.t0 < PRE_MAX) return;
  if (skip && vo.n === p.cur) {
    if (vo.h) stopSnd(vo.h, 0.05); vo.h = null; vo.until = 0; vo.subUntil = 0;
    const lv = VLOG[VLOG.length - 1]; if (lv && lv.t0 + lv.dur > ev.clock) { lv.dur = +Math.max(0, ev.clock - lv.t0).toFixed(3); lv.cut = true; lv.cutBy = "skip"; } // D-125 1: the log keeps what was heard
  }
  ev.pre = null;
  ev.attempt = retryOnFightStart(); ev.atkMul = atkMulFor(ev.attempt); // D-45 2-3, counted at F0
  // D-73: the battle metal - its intro bar (crash + power chord) on the downbeat, the 64 s loop joined on the audio clock after it
  if (SND.gw_battle_metal) playMusic("gw_battle_metal", { vol: 0.75, loop: true, intro: "gw_battle_metal_in" });
  else { play("gw_jing", 0.7, 1.25); playMusic("gw_metal", { vol: 1.0, offset: 11, loop: true, loopStart: 11, loopEnd: 87.27 }); } // D-171 5: 88-90 s is dead air (-83 dB); 87.27 = 11 + 27 x 2.825 s (170 BPM bars), on the grid
  ev.f0Clock = ev.clock; ev.game = game;
  ev.preLog.clips = p.clips; ev.preLog.lineDur = +((skip ? ev.clock : end - PRE_BEAT) - p.t0).toFixed(3);
  Object.assign(ev.preLog, { lineEnd: +(!skip ? end - PRE_BEAT : ev.clock).toFixed(3), f0: +ev.clock.toFixed(3), music: +ev.clock.toFixed(3), skipped: skip, attempt: ev.attempt });
}
function tickFight(game, dt) {
  const F = ev.t, h = ev.hero;
  if (cue(-1.5)) { play("gw_jet", 1); emberBurst(h.sx, h.sy, 20); }
  if (F < -1.0) h.alt = 0;
  else if (F < -0.2) h.alt = ALT * easeOut((F + 1.0) / 0.8);
  else h.alt = ALT;
  if (cue(0)) {
    // D-56 (user): Soot's opening line plays first; the battle (attacks, drain, timers, the try count) and the metal start when it ends
    // D-71: the speech is a chain of clips; F0 comes 0.3 s after the last
    const q = preClips(); ev.pre = { t0: ev.clock, q: q.slice(1), cur: q[0], clips: [] }; musicVol(0.19, 0.4); ai(q[0]); // D-149 + D-181 3 (user D-180): the event tune stays under the pre-battle line at 0.19 (-12 dB), not silence
    ev.pre.clips.push({ n: q[0], t: +ev.clock.toFixed(3), dur: +(vo.until - ev.clock).toFixed(3) });
    ev.preLog = { lineStart: +ev.clock.toFixed(3), lineDur: null };
    ev.hint = true; // UI-CH D-160: the text is built every frame from the last-used device (fightHint)
  }
  if (ev.pre) preFight(game, dt);
  ev.hudA = clamp(F + 0.5, 0, 1);
  ev.lastFightT = F;
  if (F >= 0) fightControls(game, dt);
  else syncPlayer(game);
  if (ev.phase !== "fight") return; // the last head fell this frame (D-45): the win beat has taken over
  if (F >= 0 && !ev.pre) {
    monsterAI(game, dt);
    singijeon(game, dt);
    energy(game, dt);
  }
  updateShots(game, dt);
  if (ev.phase !== "fight") return;
  if (h.inv > 0) h.inv -= dt;
  // the same frame the beast dies and the energy runs out: the win comes first (D-19, kept by D-45)
  if (ev.energy <= 0 && F > 0 && !ev.pre) beginOut(game);
}

function attackHeld() {
  if (input.keys.has("attack") || mouseDown || touchDown) return true;
  return padHeld(0);
}
// UI-CH D-160: the touch 「빔」 button can be held too (hold = palm beam, hold and release = charged beam), as in V3
let touchDown = false;
(function initTouchHeld() {
  const tb = document.querySelector('#touch button[data-a="attack"]');
  if (!tb) return;
  tb.addEventListener("pointerdown", () => { touchDown = true; });
  for (const n of ["pointerup", "pointercancel", "pointerleave"]) tb.addEventListener(n, () => { touchDown = false; });
})();
addEventListener("blur", () => { touchDown = false; });
// UI-CH D-160 1.4: the fight hint and the fight names of the touch buttons, by the last-used device
function fightHint() {
  return input.last === "pad" ? "비행: 왼스틱 · 빔: A (길게 눌렀다 떼면 충전 빔) · 미사일: X/Y · 부스트: B"
    : input.last === "touch" ? "비행: 왼쪽 스틱 · 빔: 「빔」 (길게 눌렀다 떼면 충전 빔) · 미사일: 「미사일」 · 부스트: 「부스트」"
    : "비행: WASD/방향키 · 빔: J/Space/클릭 (길게 눌렀다 떼면 충전 빔) · 미사일: E · 부스트: K/Shift";
}
const TOUCH_FIGHT = { interact: "미사일", roll: "부스트", attack: "빔" };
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
function padHeld(i) {
  const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter((x) => x && x.connected !== false) : [];
  return pads.some((p) => p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.5));
}
let mouseDown = false;
addEventListener("mousedown", (e) => { if (e.button === 0 && !fakeMouse()) mouseDown = true; }); // R5: not the copy of a touch
addEventListener("mouseup", (e) => { if (e.button === 0) mouseDown = false; });
addEventListener("blur", () => { mouseDown = false; });

function fightControls(game, dt) {
  const h = ev.hero, F = ev.t;
  // movement: screen directions, 1.6x walking pace
  const mv = input.move, sp = 125 * (input.moveMag || 0);
  let vx = mv.x * sp, vy = mv.y * sp;
  if (mv.x) h.face = mv.x > 0 ? 1 : -1;
  if (h.boost > 0) { h.boost -= dt; vx = h.bx * 380; vy = h.by * 380; }
  if (h.knock > 0) { h.knock -= dt; vx = h.kx; vy = h.ky; }
  h.sx = clamp(h.sx + vx * dt, FLY.x0, FLY.x1);
  h.sy = clamp(h.sy + vy * dt, FLY.y0, FLY.y1);
  // 6.7 line 75: pressing into the edge of the flight area for more than a second
  const atEdge = (h.sx <= FLY.x0 && vx < 0) || (h.sx >= FLY.x1 && vx > 0) || (h.sy <= FLY.y0 && vy < 0) || (h.sy >= FLY.y1 && vy > 0);
  h.edgeT = atEdge ? (h.edgeT || 0) + dt : 0;
  if (h.edgeT > 1) { h.edgeT = -9; ai(75); }
  syncPlayer(game);
  // boost dodge
  h.boostCool = Math.max(0, (h.boostCool || 0) - dt);
  const dashEdge = input.dashKey && !h.dashWas;
  h.dashWas = input.dashKey;
  if ((wasPressed("roll") || dashEdge) && h.boostCool <= 0) {
    let bx = mv.x, by = mv.y;
    if (!bx && !by) bx = h.face;
    const l = Math.hypot(bx, by); bx /= l; by /= l;
    h.bx = bx; h.by = by; h.boost = 0.2; h.inv = Math.max(h.inv, 0.35); h.boostCool = 0.8;
    useEnergy(2);
    h.boostInv = ev.clock + 0.35;
    const bt = (ev.boosts = (ev.boosts || []).filter((x) => ev.clock - x < 5)); bt.push(ev.clock);
    if (bt.length >= 4) ai(42); // 6.7: four boosts inside 5 s
    play("gw_jet", 0.6, 1.15, { dur: 0.5 });
    emberBurst(h.sx, h.sy - h.alt - 14, 8);
  }
  // palm beam: hold to fire, keep holding to charge, release to loose the charged beam
  const held = attackHeld() || wasPressed("attack") || wasPressed("attackMouse");
  h.fireCool -= dt;
  const ccWas = h.chargeCd || 0;
  h.chargeCd = Math.max(0, ccWas - dt); // D-76: one charged beam per CHARGE_CD; while it recharges, holding keeps the palm beam going
  if (ccWas > 0 && h.chargeCd <= 0 && (h.readyPings = (h.readyPings || 0) + 1) <= 2) play("gw_armor_lock", 0.35, 1.3); // D-76 ②: ready tick, first two per fight
  if (held) {
    ev.lastAtkInput = F;
    h.held += dt;
    if (h.held < 1.2 || h.chargeCd > 0) {
      if (h.fireCool <= 0) { h.fireCool = 1 / 6; fireBeam(game, false); }
    } else {
      if (!h.charging) { h.charging = true; h.chargeT = 0; if (!vo.said[15]) ai(15); else ai(77); }
      h.chargeT += dt;
    }
  } else {
    if (h.charging) { fireBeam(game, true); h.chargeCd = CHARGE_CD; }
    h.charging = false; h.held = 0;
  }
  // missiles
  ev.missileCool = Math.max(0, ev.missileCool - dt);
  if (wasPressed("interact") && ev.missileCool <= 0) {
    ev.lastAtkInput = F;
    ev.missileCool = 6;
    useEnergy(4);
    const alive = ev.heads.filter((x) => !x.down);
    const salvo = { hit: 0, gone: 0 };
    play(SND.gw_pod_launch ? "gw_pod_launch" : "gw_missile", 0.6); // AU-MS: the four-missile pod (0.11 s apart, matches the 0.1 s launches)
    for (let i = 0; i < 4; i++) ev.missiles.push({ delay: i * 0.1, launched: false, x: 0, y: 0, vx: 0, vy: 0, life: 3.2, tgt: alive.length ? alive[i % alive.length] : null, trail: [], salvo });
    if (!vo.said[9]) ai(9);
  }
  if (F - ev.lastAtkInput > 2.5 && F > 8 && (!ev.idleLine || F - ev.idleLine > 15)) { const idle = vo.said[12] >= 1 && SND.gw_ai_78 && (vo.said[78] || 0) < 2 ? 78 : 12; if ((vo.n === 12 || vo.n === 78) && ev.clock < vo.until) ev.idleLine = F; else if (ai(idle)) ev.idleLine = F; } // D-77: resting players hear it early (was 6 s idle, 20 s apart)
}
function syncPlayer(game) {
  const h = ev.hero, w = screenToWorld(h.sx, h.sy);
  game.player.x = w.x; game.player.y = w.y;
  game.player.face = { x: h.face > 0 ? 0.7071 : -0.7071, y: h.face > 0 ? -0.7071 : 0.7071 };
}
const palm = () => { const h = ev.hero; return { x: h.sx + h.face * 20, y: h.sy - h.alt - 37 }; };
const body = () => { const h = ev.hero; return { x: h.sx, y: h.sy - h.alt - 30 }; };
function headPos(hd) {
  // the eye point of the head after its pose (3A.1 droop, stun wobble, tell lift: headPose)
  const b = monBase(), i = ev.heads ? ev.heads.indexOf(hd) : HEADS.indexOf(hd);
  const p = i >= 0 ? headXY(i, hd.eye[0], hd.eye[1] + 4) : { x: hd.eye[0], y: hd.eye[1] + 4 };
  return { x: b.x + p.x, y: b.y + p.y };
}
function mouthPos(hd) { const b = monBase(), i = ev.heads ? ev.heads.indexOf(hd) : 0, p = headXY(i, hd.mouth[0], hd.mouth[1]); return { x: b.x + p.x, y: b.y + p.y }; }
function chestPos() { const b = monBase(); return { x: b.x + CHEST[0], y: b.y + CHEST[1] }; }
function monBase() {
  const bob = Math.sin(ev.clock * 2.1) * 1.2;
  return { x: GATE_X - MON_W / 2 + (ev.lurch || 0), y: MON_TOP + ev.monY - ev.monLift + bob + (ev.flinch > 0 ? Math.sin(ev.clock * 50) * 1.5 : 0) };
}
function nearestHead(from) {
  let best = null, bd = 1e9;
  for (const hd of ev.heads) {
    if (hd.down) continue;
    const q = headPos(hd), d = Math.hypot(q.x - from.x, q.y - from.y);
    if (d < bd) { bd = d; best = hd; }
  }
  return best;
}
function fireBeam(game, charged) {
  const h = ev.hero, p = palm();
  const tgt = nearestHead(p);
  let end;
  if (tgt) { const q = headPos(tgt); end = { x: q.x + rnd(-5, 5), y: q.y + rnd(-4, 4) }; h.face = q.x >= h.sx ? 1 : -1; }
  else end = { x: p.x + h.face * 170, y: p.y - 60 };
  const pp = palm();
  ev.beams.push({ x0: pp.x, y0: pp.y, x1: end.x, y1: end.y, t: 0, dur: charged ? 0.45 : 0.18, w: charged ? 3 : 1 });
  h.beamT = ev.clock;
  // beams break ash clumps on the way
  for (const b of ev.balls) if (segDist(b.x, b.y, pp.x, pp.y, end.x, end.y) < 8 + (charged ? 6 : 0)) { b.life = 0; sparkAt(b.x, b.y, 5, "#c8c0b0"); }
  if (charged) {
    useEnergy(6);
    play("gw_beam", 0.8, 0.7);
    game.shake(2, 0.4);
    if (tgt) { damageHead(game, tgt, 25 * ev.atkMul, "charge"); if (ev.phase === "fight") ai(31); }
    sparkAt(end.x, end.y, 14);
  } else {
    useEnergy(0.25);
    play("gw_beam", 0.45, rnd(0.95, 1.05), { gap: 0.12 });
    if (tgt) { damageHead(game, tgt, 2.5 * ev.atkMul, "beam"); beamHit(); play("gw_hit", 0.35, rnd(0.9, 1.1), { gap: 0.08 }); }
    sparkAt(end.x, end.y, 4);
  }
}
// 6.7 hit lines: 12 beam hits inside 3 s -> 29, the next time -> 30
function beamHit() {
  const c = ev.clock, b = (ev.beamHits = (ev.beamHits || []).filter((x) => c - x < 3));
  b.push(c);
  if (b.length >= 12) { ev.beamHits = []; if (!vo.said[29]) ai(29); else if (!vo.said[30]) ai(30); }
}
function damageHead(game, hd, n, src) {
  if (ev.pre) return; // D-56: no damage while Soot's opening line plays
  if (hd.down) return;
  hd.hp -= n * hd.mul;
  hd.hurt = ev.clock;
  if (!ev.halfSaid && hd.hp > 0 && hd.hp < HEAD_HP / 2) { ev.halfSaid = true; ai(28); }
  // 14.8-4 (D-78) crisis -> counter: the first singijeon or charged beam to land on a head after the 30% warning: hit-stop 0.08 + crash
  if (ev.warn30 && !ev.counterDone && (src === "sj" || src === "charge")) { ev.counterDone = true; hitStop(0.08); play("gw_jing", 0.6); romanLog("counter", { src }); }
  if (hd.hp <= 0) {
    hd.hp = 0; hd.down = true; hd.downT = ev.clock;
    ev.pendingShock++;
    const nDown = ev.heads.filter((x) => x.down).length;
    if (nDown === 3) { ev.headsAll = true; beginWin(game, hd); return; } // D-45: the last head down kills the beast (no core, no revive)
    headFall(game, hd, nDown);
  }
}
function useEnergy(n) {
  if (ev.pre) return;
  ev.energy -= n * ENERGY_K; // D-45: every energy loss runs at 0.7x
  if (ev.t < FLOOR_T) ev.energy = Math.max(12, ev.energy); // D-48: the floor holds to F90 (was F58) for the x4 heads
}
function energy(game, dt) {
  useEnergy(0.9 * dt);
  if (ev.t > END_T) ev.energy -= 3 * dt * ENERGY_K;
  const e = ev.energy, w = ev.warned;
  if (e <= 75 && !w[75]) { w[75] = true; ai(21); }
  if (e <= 50 && !w[50]) { w[50] = true; ai(10); }
  if (e <= 30 && !w[30]) { w[30] = true; play("gw_lowenergy", 0.7); ai(22); ev.warn30 = true; } // 14.8-4: the next big hit after this gets a hit-stop + crash
  if (e < 20 && ev.t > 50 && !w[20]) { w[20] = true; ai(23); }
  if (ev.t >= 100 && !w.f100) { w.f100 = true; ai(76); }
  if (e <= 10 && !w[10]) { w[10] = true; play("gw_lowenergy", 0.7); setTimeout(() => play("gw_lowenergy", 0.7), 700); ai(7); }
}
function hurtHero(game, dmg, from, big, kind) {
  if (ev.pre) return;
  const h = ev.hero;
  if (ev.phase !== "fight") return;
  if (h.inv > 0) {
    // 6.7 dodge lines: boosted straight through the breath (40) or the ring (41)
    if (h.boostInv && ev.clock < h.boostInv) { if (kind === "fire") ai(40); else if (kind === "shock") ai(41); }
    return;
  }
  h.inv = 0.9; h.knock = 0.4; h.hurtT = ev.clock;
  const b = body(), d = Math.hypot(b.x - from.x, b.y - from.y) || 1;
  h.kx = ((b.x - from.x) / d) * 120; h.ky = Math.max(-40, ((b.y - from.y) / d) * 120);
  useEnergy(dmg);
  play("gw_hit", 0.6, 0.8);
  game.shake(big ? 3 : 2, 0.25);
  sparkAt(b.x, b.y, 10, "#ffd080");
  const F = ev.t;
  ev.hits.push(F);
  ev.hits = ev.hits.filter((x) => F - x < 4);
  // the first hit by each attack has its own line (37 breath, 38 hand, 39 ash lumps), then the general ones (6.6/6.7)
  const own = { fire: 37, claw: 38, ash: 39 }[kind];
  if (own && !vo.said[own] && ai(own)) return;
  if (big && (!ev.l13 || F - ev.l13 > 15)) { ev.l13 = F; ai(13); return; }
  if (ev.hits.length >= 2 && (!ev.l4 || F - ev.l4 > 20)) { ev.l4 = F; ai(4); return; }
  if (!vo.said[3]) { ai(3); return; }
  if (!big) { ev.hurtRot = ((ev.hurtRot || 0) + 1) % 3; ai([35, 36, 3][ev.hurtRot]); }
}

// D-45-2 (user): a head hit by a singijeon volley is stunned. Council numbers (D-49): 2.5 s, the big head 2.0 s;
// no stacking while stunned (the second cart's volley 0.4 s later does not extend it); after a stun ends the head
// cannot be stunned again for STUN_IMMUNE s, so volleys every 15 s can never chain into a permanent lock.
const STUN = 2.5, STUN_BIG = 2.0, STUN_IMMUNE = 4.0;
function stunHead(game, hd) {
  if (hd.down || hd.stun > 0 || (hd.stunImm && ev.clock < hd.stunImm)) return false;
  hd.stun = hd.mul < 1 ? STUN_BIG : STUN;
  hd.stunT = ev.clock;
  hd.tell = 0;
  if (ev.atk && ev.atk.head === hd) { ev.atk.done = true; } // its own attack stops at once
  // stun read: AU-DS gw_stun (dull ringing knock + a low daze groan), the old hit+roar stand-in if it is missing
  if (SND.gw_stun) play("gw_stun", 0.6); else { play("gw_hit", 0.55, 0.55); play(hd === ev.heads[0] ? "gw_roar_b" : hd === ev.heads[1] ? "gw_roar_a" : "gw_roar_c", 0.25, 0.7); }
  const q = headPos(hd); sparkAt(q.x, q.y - 10, 10, "#ffe6a0");
  (ev.stunLog = ev.stunLog || []).push({ head: hd.name, start: +ev.t.toFixed(2) });
  return true;
}
// the beast: telegraph -> attack, alternating between live heads
function monsterAI(game, dt) {
  const F = ev.t;
  ev.flinch = Math.max(0, ev.flinch - dt);
  for (const hd of ev.heads) hd.tell = Math.max(0, hd.tell - dt);
  for (const hd of ev.heads) if (hd.stun > 0) { hd.stun -= dt; if (hd.stun <= 0) { hd.stun = 0; hd.stunImm = ev.clock + STUN_IMMUNE; const r = (ev.stunLog || []).filter((x) => x.head === hd.name && x.end == null).pop(); if (r) r.end = +ev.t.toFixed(2); } }
  if (ev.reviveT > 0) {
    ev.reviveT -= dt;
    if (ev.reviveT <= 0) {
      for (const hd of ev.heads) { hd.down = false; hd.hp = 50; }
      play("gw_roar_a", 0.7); play("gw_roar_c", 0.5);
      const c = chestPos(); sparkAt(c.x, c.y, 30, "#ff8a2a");
      game.shake(3, 0.5);
    }
  }
  const a = ev.atk;
  if (a) {
    a.t += dt;
    if (a.type === "fire") fireAttack(game, a, dt);
    else if (a.type === "claw") clawAttack(game, a, dt);
    else if (a.type === "ash") ashAttack(game, a, dt);
    else if (a.type === "shock") shockAttack(game, a, dt);
    // a head stunned in the middle of its own attack drops it (D-45-2)
    if (a.head && a.head.stun > 0 && (!a.fired || a.type === "fire")) { a.head.tell = 0; a.done = true; }
    if (a.done) { if (a.loopH) { stopSnd(a.loopH, 0.4); play("gw_sizzle", 0.5); } ev.atk = null; ev.atkCool = F > 60 ? 2.0 : 2.6; }
    return;
  }
  if (ev.flinch > 0) return;
  ev.atkCool -= dt;
  if (ev.atkCool > 0 || F < 3) return;
  const alive = ev.heads.filter((x) => !x.down && !(x.stun > 0)); // stunned heads neither aim nor attack (D-45-2)
  if (ev.pendingShock > 0 || (F - ev.lastShock > 30 && F > 20)) {
    if (alive.length) { ev.pendingShock = Math.max(0, ev.pendingShock - 1); ev.lastShock = F; return startAtk(game, { type: "shock" }); }
  }
  if (!alive.length) { ev.atkCool = 1; return; }
  const opts = ["fire", "fire", "claw"];
  if (!ev.heads[1].down && !(ev.heads[1].stun > 0)) opts.push("ash");
  const type = opts[Math.floor(Math.random() * opts.length)];
  ev.rr = ((ev.rr || 0) + 1) % alive.length;
  const head = type === "ash" ? ev.heads[1] : alive[ev.rr];
  startAtk(game, { type, head });
}
function startAtk(game, a) {
  a.t = 0;
  const h = ev.hero;
  if (a.type === "fire") {
    a.tell = 0.9; a.dur = 1.4;
    const m = mouthPos(a.head);
    a.gy = clamp(h.sy - h.alt - 10, m.y + 60, FLY.y1);
    a.dir = Math.random() < 0.5 ? 1 : -1;
    a.span = Math.tan((40 * Math.PI) / 180) * (a.gy - m.y);
    a.head.tell = a.tell;
    play(a.head === ev.heads[0] ? "gw_roar_b" : a.head === ev.heads[1] ? "gw_roar_a" : "gw_roar_c", 0.35, 1, { noDuck: true });
    play("gw_fire_inhale", 0.7, 1, { noDuck: true }); // AU-MS D-84: the 0.9 s in-breath = the 0.9 s tell
    ev.fireLine = !vo.said[11] ? 11 : ev.fireLine === 11 ? 46 : 11; ai(ev.fireLine); // 6.6: 11 first, then 11 and 46 by turns
  } else if (a.type === "claw") {
    a.tell = 1.0; a.dur = 0.4;
    a.by = clamp(h.sy - h.alt - 20, 40, 230);
    a.side = Math.random() < 0.5 ? -1 : 1;
    play("gw_roar_c", 0.6, 1, { noDuck: true });
    ai(43);
  } else if (a.type === "ash") {
    a.tell = 0.6; a.dur = 0.2;
    ai(45);
  } else if (a.type === "shock") {
    a.tell = 1.2; a.dur = 0.1;
    for (const hd of ev.heads) hd.tell = 1.2;
    play("gw_roar_a", 0.5, 0.8, { noDuck: true });
    ai(44);
  }
  ev.atk = a;
}
function fireAttack(game, a, dt) {
  if (a.head.down) { a.done = true; return; }
  const m = mouthPos(a.head);
  if (a.t < a.tell) {
    if (Math.random() < 0.7) { const ang = rnd(0, TAU), r = rnd(12, 22); ev.parts.push({ x: m.x + Math.cos(ang) * r, y: m.y + Math.sin(ang) * r, tx: m.x, ty: m.y, life: 0.3, max: 0.3, col: "#ffb050", s: 1, world: true, suck: true }); }
    return;
  }
  if (!a.fired) {
    a.fired = true;
    if (SND.gw_firebreath_start) { play("gw_firebreath_start", 0.7); a.loopH = play("gw_firebreath_roar", 0.45, 1, { loop: true }); } // AU-MS fire breath: start -> loop -> 0.4 s fade + sizzle
    else play("gw_firebreath", 0.8);
  }
  const k = (a.t - a.tell) / a.dur;
  if (k >= 1) { a.done = true; return; }
  a.px = m.x + a.dir * a.span * (2 * k - 1);
  a.py = a.gy;
  const b = body();
  if (segDist(b.x, b.y, m.x, m.y, a.px, a.py) < 7 + 7) hurtHero(game, 6, { x: m.x, y: m.y }, true, "fire");
  if (Math.random() < 0.8) ev.parts.push({ x: a.px + rnd(-6, 6), y: a.py + rnd(-3, 3), vx: rnd(-10, 10), vy: rnd(-30, -10), life: 0.6, max: 0.6, col: "#ff7a20", s: 1.6, world: true });
}
function clawAttack(game, a) {
  if (a.t < a.tell) return;
  if (!a.fired) { a.fired = true; play("gw_handgrab", 0.6, 1.2); }
  const k = (a.t - a.tell) / a.dur;
  if (k >= 1) { a.done = true; return; }
  const x0 = FLY.x0 - 60, x1 = FLY.x1 + 60;
  a.hx = a.side < 0 ? lerp(x0, x1, k) : lerp(x1, x0, k);
  const b = body();
  if (Math.abs(b.y - a.by) < 12 && Math.abs(b.x - a.hx) < 34) hurtHero(game, 3, { x: a.hx, y: a.by - 20 }, false, "claw");
}
function ashAttack(game, a) {
  if (a.t < a.tell) return;
  if (!a.fired) {
    a.fired = true;
    const c = chestPos(), b = body();
    const base = Math.atan2(b.y - c.y, b.x - c.x);
    for (let i = -2; i <= 2; i++) { const ang = base + i * 0.28; ev.balls.push({ x: c.x, y: c.y, vx: Math.cos(ang) * 60, vy: Math.sin(ang) * 60, life: 3 }); }
    play("gw_roar_a", 0.4, 1.3);
    play("gw_fireball_launch", 0.35, 1.15);
  }
  if (a.t > a.tell + a.dur) a.done = true;
}
function shockAttack(game, a) {
  if (a.t < a.tell) { game.shake(1, 0.1); return; }
  if (!a.fired) { a.fired = true; ev.shocks.push({ r: 0, t: 0 }); play("gw_roar_a", 0.7); play("gw_roar_b", 0.5); play("gw_roar_c", 0.5); game.shake(3, 0.5); }
  a.done = true;
}

// singijeon: the gate guards' carts fire rocket-arrow volleys at the beast
function singijeon(game, dt) {
  const F = ev.t;
  for (let v = 0; v < VOLLEYS.length; v++) {
    const s = VOLLEYS[v];
    if (cue(s - 1.5)) {
      for (const c of ev.carts) { c.fuse = 1.5 + 0.4 * ev.carts.indexOf(c); c.shout = ev.clock; }
      if (ev.clock > vo.until + 0.3 && !vq.length) { play("gw_sj_fire_a", 0.5 * VOICE_GAIN, 1, { voice: true }); play("gw_sj_fire_b", 0.5 * VOICE_GAIN, 1, { voice: true, delay: 0.4 }); } // AU-2 SD-12: the guards never talk over Soot, and sit -5 dB under her // EV-WA: the guards call it (English, D-46)
      if (v >= 1) ai(47);
    }
    ev.carts.forEach((c, i) => {
      if (cue(s + i * 0.4)) {
        play("gw_singijeon", 0.9);
        const vol = { id: v * 2 + i, v, i, hit: new Set(), landed: 0, first: true };
        const cs = toScreen(c.x, c.y);
        for (let k = 0; k < 24; k++) {
          const hd = ev.heads[Math.floor(Math.random() * 3)];
          const onBody = Math.random() < 0.35;
          ev.arrows.push({ vol, delay: (k / 24) * 1.2, t: 0, dur: rnd(1.2, 1.8), x0: cs.x + rnd(-8, 8), y0: cs.y - 22, head: hd, onBody,
            jx: rnd(-14, 14), jy: rnd(-10, 10), arc: rnd(50, 90), trail: [] });
        }
      }
    });
  }
  for (const c of ev.carts) {
    if (c.fuse > 0) {
      c.fuse -= dt;
      const cs = toScreen(c.x, c.y);
      if (Math.random() < 0.6) ev.parts.push({ x: cs.x + rnd(-8, 8), y: cs.y - 24, vx: rnd(-8, 8), vy: rnd(-20, -5), life: 0.4, max: 0.4, col: "#ffd060", s: 1, world: true });
    }
  }
}

function updateShots(game, dt) {
  const h = ev.hero;
  // beams
  for (const b of ev.beams) b.t += dt;
  ev.beams = ev.beams.filter((b) => b.t < b.dur);
  // missiles
  for (const m of ev.missiles) {
    if (m.delay > 0) { m.delay -= dt; continue; }
    if (!m.launched) {
      const b = body();
      m.launched = true; m.x = b.x + rnd(-4, 4); m.y = b.y - 8; m.vx = rnd(-60, 60) + h.face * 30; m.vy = -140; m.sp = 150;
      if (!SND.gw_pod_launch) play("gw_missile", 0.5, rnd(0.95, 1.05));
    }
    m.life -= dt;
    if (m.tgt && m.tgt.down) m.tgt = nearestHead({ x: m.x, y: m.y });
    if (m.tgt) {
      const q = headPos(m.tgt);
      const want = Math.atan2(q.y - m.y, q.x - m.x), cur = Math.atan2(m.vy, m.vx);
      let d = want - cur; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
      const na = cur + clamp(d, -4.5 * dt, 4.5 * dt);
      m.sp = Math.min(280, m.sp + 200 * dt);
      m.vx = Math.cos(na) * m.sp; m.vy = Math.sin(na) * m.sp;
      if (Math.hypot(q.x - m.x, q.y - m.y) < m.tgt.r * 0.7) {
        m.life = 0; damageHead(game, m.tgt, 6 * ev.atkMul, "missile"); if (m.salvo) m.salvo.hit++; play(SND.gw_cm_impact ? "gw_cm_impact" : "gw_explosion", 0.55, rnd(0.97, 1.03), { gap: 0.05 }); sparkAt(m.x, m.y, 14, "#ffb050"); boomAt(m.x, m.y);
      }
    }
    m.x += m.vx * dt; m.y += m.vy * dt;
    m.trail.push({ x: m.x, y: m.y, t: ev.clock });
    if (m.trail.length > 14) m.trail.shift();
  }
  for (const m of ev.missiles) if (m.life <= 0 && m.salvo && !m.counted) {
    m.counted = true; const s = m.salvo; s.gone++;
    if (s.gone === 4 && ev.phase === "fight") { if (s.hit === 4) ai(32); else if (s.hit === 0) ai(33); } // 6.7: four for four / all four missed
  }
  ev.missiles = ev.missiles.filter((m) => m.life > 0);
  // singijeon arrows
  for (const a of ev.arrows) {
    if (a.delay > 0) { a.delay -= dt; continue; }
    a.t += dt;
    const tg = a.onBody ? chestPos() : headPos(a.head);
    const k = Math.min(1, a.t / a.dur);
    const x1 = tg.x + a.jx, y1 = tg.y + a.jy;
    a.x = lerp(a.x0, x1, k); a.y = lerp(a.y0, y1, k) - Math.sin(k * Math.PI) * a.arc;
    const lt = a.trail[a.trail.length - 1];
    if (!lt || Math.hypot(a.x - lt.x, a.y - lt.y) > 4) a.trail.push({ x: a.x, y: a.y, t: ev.clock });
    if (k >= 1 && !a.done) {
      a.done = true;
      sparkAt(a.x, a.y, 4, "#ffe0a0");
      boomAt(a.x, a.y, 0.9);
      if ([...liveSfx].filter((x) => x.name === "gw_singijeon_burst").length < 2) play("gw_singijeon_burst", 0.6, rnd(0.97, 1.03), { gap: 0.25 }); // AU-4b: file +10.7 dB, 2.34 s - at most 2 at once
      const v = a.vol;
      const hd = a.onBody ? nearestHead({ x: a.x, y: a.y }) || a.head : a.head;
      if (v.first) {
        v.first = false;
        ev.flinch = 1.5;
        if (ev.atk && ev.atk.t < ev.atk.tell) { for (const x of ev.heads) x.tell = 0; ev.atk = null; ev.atkCool = 1.5; ai(49); }
        else if (v.i === 0) { if (!vo.said[5]) ai(5); else if (v.v >= 3) ai(50); else if (v.v >= 1) ai(48); } // 6.7 volley lines
      }
      if (!v.hit.has(hd) && !hd.down) { v.hit.add(hd); damageHead(game, hd, 12, "sj"); stunHead(game, hd); }
    }
  }
  for (const a of ev.arrows) if (a.done) a.trail = a.trail.filter((p) => ev.clock - p.t < 1.5);
  ev.arrows = ev.arrows.filter((a) => !a.done || a.trail.length);
  // ash clumps
  for (const b of ev.balls) {
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    const q = body();
    if (Math.hypot(q.x - b.x, q.y - b.y) < 11 && b.life > 0) { b.life = 0; hurtHero(game, 3, b, false, "ash"); sparkAt(b.x, b.y, 6, "#a8a098"); }
  }
  ev.balls = ev.balls.filter((b) => b.life > 0);
  // shock rings
  for (const s of ev.shocks) {
    s.t += dt; s.r = (s.t / 1.5) * 460;
    const c = chestPos(), q = body();
    if (!s.hitDone && Math.abs(Math.hypot(q.x - c.x, q.y - c.y) - s.r) < 9) { s.hitDone = true; hurtHero(game, 6, c, true, "shock"); }
  }
  ev.shocks = ev.shocks.filter((s) => s.t < 1.6);
}

// ---------- S6 + S7: out of energy, portal, home ----------
function beginOut(game) {
  ev.phase = "out"; ev.t = -1e-6; ev.prevT = -2e-6;
  if (ev.atk && ev.atk.loopH) stopSnd(ev.atk.loopH, 0.4);
  ev.fEndClock = ev.clock;
  ev.energy = 0; ev.atk = null; ev.balls = []; ev.shocks = [];
  vq.length = 0;
  for (const k in dropAt) delete dropAt[k];
  for (const hd of ev.heads) hd.tell = 0;
  ev.hero.charging = false;
  ev.fightLen = ev.lastFightT || 0;
}
function tickOut(game, dt) {
  const E = ev.t, h = ev.hero;
  updateShots(game, dt);
  if (cue(0)) {
    play("gw_lowenergy", 0.7);
    setTimeout(() => play("gw_lowenergy", 0.7), 700);
    musicVol(0, 2);
    ev.tilt = ev.clock;
  }
  if (E < 1.5) h.alt = lerp(ALT, 12, easeOut(E / 1.5));
  if (cue(0.6)) ai((game.state.flags.gwRuns || 0) > 0 && Math.random() < 0.5 ? 71 : 8); // 6.7: a return run hears 71 half the time
  for (const at of [0.2, 0.5, 0.8]) if (cue(at)) emberBurst(h.sx, h.sy - h.alt - 4, 6);
  if (cue(3.0)) {
    play("gw_portal", 0.9);
    ev.portal = { t0: ev.clock, x: h.sx - h.face * 8, y: h.sy - h.alt - 58 }; // open sky behind the hero, big enough to read in the wide shot
  }
  if (cue(3.8)) ev.cut = { name: "gw_key4_portal", t0: ev.clock, dur: 1.5 };
  if (cue(5.3)) { play("gw_roar_a", 0.5); for (const hd of ev.heads) hd.tell = 1; }
  if (E > 5.3 && E < 6.3) {
    const k = easeOut((E - 5.3) / 1.0);
    h.scale = lerp(1, 0.2, k);
    h.sx = lerp(h.sx, ev.portal.x, k * 0.25); h.alt = lerp(h.alt, h.sy - ev.portal.y - 16, k * 0.25);
  }
  if (E >= 6.3) h.gone = true;
  if (E > 6.1 && ev.portal && !ev.portal.close) ev.portal.close = ev.clock;
  if (E > 6.3) ev.white = clamp((E - 6.3) / 0.8, 0, 1);
  if (E >= 7.2 && !ev.homing) goHome(game);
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
    if (a < s.hold) return s.k;
    if (a < s.hold + s.back) return lerp(s.k, 1, (a - s.hold) / s.back);
    ev.slow = null;
  }
  return 1;
}
function hitStop(sec) { ev.stopUntil = Math.max(ev.stopUntil || 0, (ev.real || 0) + sec); }
const romanLog = (k, extra = {}) => (window.__romanLog = window.__romanLog || []).push({ k, F: +(ev.t || 0).toFixed(2), real: +(ev.real || 0).toFixed(3), ...extra });

// ---------- a head falls in the fight (DESIGN_ADD 3A.1 + 14.8-3) ----------
function headFall(game, hd, nDown) {
  hd.fallReal = ev.real;
  // 14.8-3 (D-78): game time x0.35 for a real 0.5 s, back to x1 over 0.15 s; a riff accent - the jing and the troupe's cheer
  hitStop(0.08);
  ev.slow = { t0: ev.real + 0.08, k: 0.35, hold: 0.5, back: 0.15 };
  play("gw_head_crack", 0.9);
  play("gw_jing", 0.8);
  play("gw_crowd_cheer", 0.45, 1, { dur: 1.6 });
  for (const o of ev.heads) if (!o.down) play(o === ev.heads[0] ? "gw_roar_b" : o === ev.heads[1] ? "gw_roar_a" : "gw_roar_c", 0.4, 1.2); // the others yelp
  game.shake(3, 0.4);
  const q = headPos(hd);
  sparkAt(q.x, q.y, 24);
  for (let k = 0; k < 3; k++) ev.necks.push({ hd, k, t0: ev.clock, life: 1.2 }); // three ember threads out of the neck
  ev.lookAt = { hd, until: ev.clock + 0.6 + 1.2, from: ev.clock + 1.2 }; // the others stare at it for 0.6 s (VET), no attack starts
  ev.atkCool = Math.max(ev.atkCool, 1.9);
  ev.downHud = { n: 3 - nDown, t0: ev.clock };
  play("gw_armor_lock2", 0.3);
  ev.bounceAt = ev.clock + 1.0; ev.bounceHd = hd;
  romanLog("headFall", { head: hd.name, n: nDown });
  // D-143 (b): a new head down drops the earlier head's line that has not started yet
  for (let k = vq.length - 1; k >= 0; k--) if (SOOT.HEADLINE.has(vq[k].n)) { DROPS.push({ n: vq[k].n, F: +(ev.t || 0).toFixed(2), clock: +ev.clock.toFixed(3), phase: ev.phase, fate: "superseded", waited: +(ev.clock - vq[k].at).toFixed(2), busy: vo.n }); vq.splice(k, 1); }
  ev.headDownClock = ev.clock;
  // lines: the first head of the first ever run is line 6, later the head's own line; the second head is 27 (DESIGN_ADD 6.6/6.7)
  const st = game.state.flags;
  if (nDown === 2) ai(27);
  else if (!(st.gwRuns > 0) && !vo.said[6]) ai(6);
  else ai(hd === ev.heads[0] ? 24 : hd === ev.heads[1] ? 26 : 25);
  // D-74: the last head - the metal goes up 3 dB (music bus 0.55 -> 0.78)
  if (nDown === 2) musicVol(0.75 * 1.41, 0.5);
}
// a head's pose on the one-piece sprite: each head is drawn from its own clip of the picture, turned about its neck root
const HEAD_CLIP = [[[28, 24, 72, 66]], [[72, 0, 108, 24], [100, 24, 56, 64]], [[156, 24, 68, 64]]]; // sprite px (logical)
const HEAD_ROOT = [[80, 90], [128, 88], [176, 90]];
const HEAD_SIDE = [-1, 0, 1];
function headPose(i) {
  const hd = ev.heads ? ev.heads[i] : null;
  if (!hd) return { dx: 0, dy: 0, rot: 0 };
  let dx = 0, dy = 0, rot = 0;
  const side = HEAD_SIDE[i] || 0.3;
  if (hd.down) {
    // VET: the jaw goes first (0.2 s), then the neck sags from the root by weight (ease-in 1.0 s), one bounce on the roof tiles at K1.0
    const a = (ev.clock - hd.downT) - 0.2, k = clamp(a / 1.0, 0, 1);
    rot = side * 0.32 * k * k; dy = 9 * k * k;
    if (a > 1.0 && a < 1.12) dy -= 2 * Math.sin(((a - 1.0) / 0.12) * Math.PI);
  } else if (hd.tell > 0) dy = -2;
  if (hd.stun > 0 && !hd.down) { dx = Math.sin(ev.clock * 19) * 1.5; dy += 3; }
  // the others stare at a fallen head (3A.1 K1.2-1.8)
  if (ev.lookAt && !hd.down && ev.clock > ev.lookAt.from && ev.clock < ev.lookAt.until) {
    const j = ev.heads.indexOf(ev.lookAt.hd);
    rot += (j < i ? -1 : 1) * 0.1;
  }
  // the death (3A D2/D4): the fallen heads twitch once more, the last throws its head back in a soundless roar, then all sag
  if (ev.phase === "win") {
    const W = ev.t, last = ev.heads.indexOf(ev.lastHead);
    if (i !== last) {
      const order = i === 1 ? 0 : 1; // big head first, then the spiked one (VET)
      const tw = W - (0.6 + order * 0.3);
      if (tw > 0 && tw < 0.35) { const s = Math.sin((tw / 0.35) * Math.PI); rot *= 1 - 0.7 * s; dy *= 1 - 0.7 * s; }
    } else {
      const k = clamp((W - 0.35) / 0.5, 0, 1) * (1 - clamp((W - 1.8) / 0.4, 0, 1));
      rot = -side * 0.22 * k - (side === 0 ? 0 : 0); dy = -6 * k; dx = 0;
      if (side === 0) rot = 0, dy = -7 * k;
    }
    // D4: the necks follow the sinking body, spiked -> horned -> big (4.1 W5 order)
    const at = [4.0, 4.6, 3.6][i], k2 = clamp((W - at) / 1.2, 0, 1);
    if (k2 > 0) { rot += side * 0.45 * k2 * k2 + (side === 0 ? 0 : 0); dy += 14 * k2 * k2; }
  }
  return { dx, dy, rot };
}
function headXY(i, px, py) {
  // a point on head i (sprite px) after its pose, relative to the sprite origin
  const p = headPose(i), [rx, ry] = HEAD_ROOT[i], c = Math.cos(p.rot), s = Math.sin(p.rot);
  const x = px - rx, y = py - ry;
  return { x: rx + x * c - y * s + p.dx, y: ry + x * s + y * c + p.dy };
}
function drawMonster(g, im, b) {
  const posed = ev.heads && ev.heads.some((hd, i) => { const p = headPose(i); return Math.abs(p.rot) > 0.003 || Math.abs(p.dy) > 0.3 || Math.abs(p.dx) > 0.3; });
  const ox = Math.round(b.x * 3) / 3, oy = Math.round(b.y * 3) / 3;
  if (!posed) { g.drawImage(im, ox, oy); return; }
  const W = im.width, Hh = im.height;
  g.save();
  g.beginPath(); g.rect(ox, oy, W, Hh);
  for (const rs of HEAD_CLIP) for (const [x, y, w, h] of rs) g.rect(ox + x + w, oy + y, -w, h); // holes (opposite winding)
  g.clip("nonzero");
  g.drawImage(im, ox, oy);
  g.restore();
  HEAD_CLIP.forEach((rs, i) => {
    const p = headPose(i), [rx, ry] = HEAD_ROOT[i];
    g.save();
    g.translate(ox + rx + p.dx, oy + ry + p.dy); g.rotate(p.rot); g.translate(-(ox + rx), -(oy + ry));
    g.beginPath(); for (const [x, y, w, h] of rs) g.rect(ox + x, oy + y, w, h); g.clip();
    g.drawImage(im, ox, oy);
    g.restore();
  });
}

// ---------- the death (DESIGN_ADD 3A.2, D-53) and the victory (4.1, D-34/D-35) — one timeline W, D8.0 = W8.0 ----------
function beginWin(game, lastHd) {
  const st = game.state.flags;
  ev.winAttempt = ev.attempt || gwAttempt();
  retryOnWin(); // D-45 2-3: a victory starts the count over
  ev.phase = "win"; ev.t = -1e-6; ev.prevT = -2e-6;
  ev.won = true; ev.lastHead = lastHd || ev.heads[1]; ev.firstWin = !st.gwVictory;
  ev.fEndClock = ev.clock;
  ev.atk = null; ev.balls = []; ev.shocks = []; ev.missiles = []; ev.arrows = []; ev.beams = [];
  vq.length = 0;
  for (const k in dropAt) delete dropAt[k];
  for (const hd of ev.heads) hd.tell = 0;
  ev.hero.charging = false; ev.hero.knock = 0; ev.hero.boost = 0;
  if (vo.h) stopSnd(vo.h, 0.02); vo.h = null; vo.until = 0; vo.sub = null; vo.subUntil = 0; // the kill cuts every sound, Soot too (D1)
  ev.fightLen = ev.lastFightT || 0;
  ev.winY0 = ev.monY; ev.hx0 = ev.hero.sx; ev.hy0 = ev.hero.sy;
  ev.skipHold = 0;
  romanLog("lastHead", { head: ev.lastHead.name, attempt: ev.winAttempt, first: ev.firstWin });
}
const LAND = () => { const q = toScreen(TC + 0.7, TC + 0.7); return { x: GATE_X, y: q.y }; }; // the gate axis, in front of the troupe
function tickWin(game, dt) {
  const W = ev.t, h = ev.hero;
  ev.hudA = clamp(1 - W / 0.4, 0, 1); // the event HUD leaves in W0.0-0.4
  updateShots(game, ev.vdt);
  // replays of a won fight may skip: through the death to W8.0, through the landing and cheer to W16.0 (3A / 4.1)
  if (!ev.firstWin && W > 0.4 && W < 16) {
    if (attackHeld()) ev.skipHold += dt; else ev.skipHold = 0;
    if (ev.skipHold > 0.6) { ev.skipHold = 0; return winSkip(game, W < 8 ? 8.0 : 16.0); }
  }
  // D1 the last blow: everything stops, the cut of the metal, the head cracks
  if (cue(0)) {
    stopMusic(0); cutAllSfx(0.02); stopSnd(ev.rumble, 0.02); ev.rumble = null;
    play("gw_battle_metal_cut", 1.0); play("gw_head_crack", 1.0);
    ev.invFlash = ev.real; ev.cross = { t0: ev.real, at: headPos(ev.lastHead) };
    game.lb = 1;
    romanLog("D0", { metalCut: true });
  }
  if (cue(1.4)) { play("gw_roar_death", 0.9); romanLog("D1.4 roar"); }
  // camera push toward the beast (camZoom x1.0 -> x1.08)
  // D3 the body lurches to the horned side, the hands lose the wall finger by finger
  if (cue(2.2)) {
    ev.deathHands = { t0: ev.clock };
    ev.rumble = play("gw_rumble", 0.5, 1, { loop: true }); // AU-4b 0.2 -> 0.5; D-85: starts 6 dB low, up by D3.5
    if (ev.rumble) { const t = audio.ctx.currentTime; ev.rumble.gain.gain.setValueAtTime(0.5, t); ev.rumble.gain.gain.linearRampToValueAtTime(2.0, t + 1.3); }
  }
  for (let side = 0; side < 2; side++) for (let f = 0; f < 4; f++) {
    const at = 2.4 + side * 0.6 + f * 0.12;
    if (cue(at)) play(["gw_stone_scrape", "gw_stone_scrape_2", "gw_stone_scrape_3"][(side * 4 + f) % 3], 0.5, rnd(0.95, 1.05));
    if (f === 3 && cue(at + 0.3)) { play("gw_handgrab", 0.4, 0.7, { dur: 0.6 }); const p = wallTop(side ? "R" : "L"); debris(p.x, p.y, 6); }
  }
  ev.lurch = W > 2.2 ? -6 * easeOut((W - 2.2) / 1.4) : 0; ev.lurchRot = W > 2.2 ? -0.05 * easeOut((W - 2.2) / 1.4) : 0;
  if (W > 2.2 && W < 3.6) game.shake(3, 0.1);
  // D4 it sinks behind the gate tower (3.0 s ease-in, weight); D6.0 it meets the ground
  if (W > 3.6 && W < 6.0) ev.monY = lerp(ev.winY0 || 0, 220, ((W - 3.6) / 2.4) ** 2);
  if (cue(6.0)) {
    ev.monY = 220;
    play("gw_body_fall", 1.0); ev.bodyFall = liveLast("gw_body_fall");
    game.shake(6, 0.5);
    const y = MON_TOP + 202;
    for (let i = 0; i < 60; i++) ev.parts.push({ x: GATE_X + rnd(-150, 150), y: y + rnd(-6, 6), vx: rnd(-30, 30), vy: rnd(-34, -8), life: 2, max: 2, col: "rgba(150,140,128,0.5)", s: rnd(3, 6), world: true, dust: true });
    if (ev.rumble) { stopSnd(ev.rumble, 1.5); ev.rumble = null; }
  }
  // D5 ash: the beast goes back to ash (LORE) - a plume rises from behind the wall and scatters into the sky
  if (cue(6.4)) { ev.plume = { t0: W }; play("gw_ash_rise", 0.6); romanLog("D6.4 plume"); }
  if (W > 6.4 && W < 12.5) ashRain(dt, W < 8 ? 0.5 : 1);
  if (cue(7.6)) { stopSnd(ev.bodyFall, 0.4); romanLog("D7.6 fade"); }
  // the hero drifts onto the gate axis while the sky empties (4.1 W2 slide, moved after the fall)
  if (W > 6.4 && W < 8.0) { const k = easeOut((W - 6.4) / 1.6), L = LAND(); h.sx = lerp(ev.hx0, L.x, k); h.sy = lerp(ev.hy0, L.y, k); h.face = 1; }
  // W7 ash rain: Soot's about-face for the attempt that won (EV-S, user: "이겼을 때는 태세 전환을 찐하게")
  if (cue(8.6)) { ai(0, { kind: "win" }); romanLog("W8.6 win line", { attempt: ev.winAttempt, file: "gw_ai_win_" + ev.winAttempt }); }
  if (cue(10.0)) { play("gw_jing", 0.6, 1, { pan: 0.4 }); ev.troupe[3].dropped = false; } // the dropped jing picked up and struck, off screen right
  // W8 landing: down from the sky, knees take it, one wobble; the troupe comes back to its semicircle
  if (W >= 10.5 && W < 11.7) { const L = LAND(); h.sx = L.x; h.sy = L.y; h.alt = ALT * (1 - easeOut((W - 10.5) / 1.2)); }
  if (cue(10.5)) { play("gw_jet", 0.4, 0.8, { dur: 0.4 }); for (const m of ev.troupe) { m.gone = false; m.flee = null; m.frozen = true; m.ret = ev.clock; } CAMEO.comeBack(ev); }
  if (cue(11.7)) { h.alt = 0; h.landed = ev.clock; sfx("clang", 0.4 * EV_TRIM, 0.6); game.shake(1, 0.2); } // D-171 2: inside the event trim }
  // W9 cheer: a still frame on the axis, the troupe strikes up, the victory piece (M4)
  if (cue(13.0)) { for (const m of ev.troupe) m.frozen = false; play("gw_sm_eolssigu", 1.0 * VOICE_GAIN); play("gw_crowd_cheer", 0.6); playMusic("gw_victory", { vol: 0.75 }); ev.cheer = ev.clock; CAMEO.cheer(ev); romanLog("W13 cheer"); }
  // W10a the reward: the shoulder pod's four missiles come out, hover, lose their way, and dive into the left palm (D-34)
  const full = ev.firstWin;
  if (cue(16.0)) { ev.reward = { t0: W, full }; for (let i = 0; i < 4; i++) play("gw_armor_lock2", 0.4, 1 + 0.05 * i, { delay: 0.1 * i }); }
  const pop = full ? 16.4 : 16.2, dive = full ? 16.9 : 16.45, circ = full ? 17.1 : 16.65;
  if (cue(pop)) for (let i = 0; i < 4; i++) play("gw_missile", 0.4, rnd(0.97, 1.03), { delay: 0.06 * i });
  if (full && cue(16.6)) play("summon_pop", 0.3, 0.8, { dur: 0.15 });
  if (cue(dive)) play("cheol_swallow", 0.8);
  if (cue(circ)) { play("summon_circle", 0.6); ev.circle = W; h.win = true; }
  if (cue(17.3)) ai(16);
  if (cue(17.9)) musicVol(0.75, 0.3); // the -3 dB dip under the card comes back on game time (EV-W1 r1 review)
  // W10b the reward card (first win) or one line
  if (cue(17.6)) { play("gw_reward_sting", 0.8); play("gw_flash", 0.5); musicVol(0.75 * 0.71, 0.05); ev.card = { t0: W, full }; }
  // W11 the portal: Soot's bill first, then the pull
  if (cue(21.5)) { ai(18); play("gw_portal", 0.9); ev.portal = { t0: ev.clock, x: h.sx - 12, y: h.sy - h.alt - 64 }; ev.suckAt = Math.max(22.8, W + (vo.until - ev.clock) + 0.2); }
  if (ev.suckAt && W >= ev.suckAt && !ev.sucking) { ev.sucking = W; stopMusic(1.2); }
  if (ev.sucking) {
    const k = easeOut((W - ev.sucking) / 1.0);
    h.scale = lerp(1, 0.2, k);
    h.sx = lerp(h.sx, ev.portal.x, k * 0.25); h.alt = lerp(h.alt, h.sy - ev.portal.y - 16, k * 0.25);
    if (W - ev.sucking > 1.0) h.gone = true;
    if (W - ev.sucking > 0.8 && !ev.portal.close) ev.portal.close = ev.clock;
    if (W - ev.sucking > 0.6) ev.white = clamp((W - ev.sucking - 0.6) / 0.6, 0, 1);
    if (W - ev.sucking > 1.3 && !ev.homing) goHome(game);
  }
}
function liveLast(name) { let r = null; for (const x of liveSfx) if (x.name === name) r = x; return r; }
function ashRain(dt, k) {
  // W7 (and from D5): grey flakes over the whole view, about 120 alive
  const want = 120 * k, have = ev.parts.reduce((n, p) => n + (p.ash ? 1 : 0), 0);
  for (let i = have; i < want && i < have + 6; i++) ev.parts.push({ x: GATE_X + rnd(-330, 330), y: rnd(-200, -60), vx: rnd(-6, 6), vy: rnd(10, 22), life: 9, max: 9, col: Math.random() < 0.5 ? "rgba(200,196,188,0.75)" : "rgba(150,146,140,0.7)", s: rnd(0.8, 1.6), world: true, ash: true });
}
function winSkip(game, to) {
  const h = ev.hero;
  cutAllSfx(0.1); stopSnd(ev.rumble, 0.1); ev.rumble = null;
  if (vo.h) stopSnd(vo.h, 0.05); vo.until = 0; vo.subUntil = 0;
  ev.monY = 220; ev.plume = null; ev.deathHands = null;
  const L = LAND(); h.sx = L.x; h.sy = L.y; h.face = 1;
  if (to >= 16) {
    h.alt = 0; h.landed = ev.clock;
    for (const m of ev.troupe) { m.gone = false; m.flee = null; m.frozen = false; m.ret = ev.clock - 2; }
    playMusic("gw_victory", { vol: 0.75, offset: 3.0 });
  }
  ev.t = to; ev.prevT = to - 1e-4;
  romanLog("skip", { to });
}
async function goHome(game) {
  ev.homing = true;
  stopMusic(0);
  const st = game.state.flags;
  st.gwEventSeen = true;
  st.gwRuns = (st.gwRuns || 0) + 1;
  st.gwBestTime = Math.max(st.gwBestTime || 0, Math.round(ev.fightLen || 0));
  if (ev.headsAll) st.gwHeadsAll = true;
  const won = !!ev.won;
  if (won) { st.gwVictory = true; st.gwWins = (st.gwWins || 0) + 1; } // DESIGN_ADD 5.6: the reward magic is unlocked by this flag
  ev.phase = "home";
  game.camFocus = null; game.lb = 0;
  if (ev.hold) { ev.hold = false; game.scripting = Math.max(0, game.scripting - 1); }
  game.player.face = { x: -0.7071, y: -0.7071 };
  homeWhite = { t0: performance.now() };
  await game.goRoom("f5", null, { x: 15, y: 20 });
  resetEvent();
  await game.wait(0.6);
  // the epilogue (4.1): the narrator's line, then Soot from somewhere far away (72 lost / 73 won, radio band)
  game.script(async () => {
    await game.say(won ? ["…정신을 차려 보니 흰 늑대의 굴 앞이다. 왼손 손바닥에서 쇠 냄새가 난다. 손금 위로, 창살 넷이 박힌 붉은 고리가 희미하게 떠올랐다 사라진다."]
      : ["…정신을 차려 보니 흰 늑대의 굴 앞이다. 손끝에 아직 쇠 냄새와 재가 남아 있다."]);
    const n = won ? 73 : 72;
    play("gw_ai_" + n, VOICE_GAIN, 1, { voice: true, out: radioBus() });
    VLOG.push({ n, file: "gw_ai_" + n, kind: "radio", lvl: 0, t0: +ev.clock.toFixed(3), dur: SND["gw_ai_" + n] ? +SND["gw_ai_" + n].duration.toFixed(3) : 0, phase: "home" });
    await game.say(["숯: (어디선가 희미하게) " + SOOT.LINES[n][1]]);
    if (won && (st.gwWins || 0) <= 3) { const w = st.gwWins || 1; game.toast(`철화 소환이 강해졌다 — 미사일 ${Math.min(4 + w, 7)}발 · 위력 ×${Math.min(1 + 0.5 * w, 2.5)}`, 3.5); } // D-198 ⑤: wins 1-3 only (D-177 values grow until 3)
  });
}
let homeWhite = null;

// ---------- camera ----------
function setCam(cx, cy, z) { ev.cam = { cx, cy }; ev.camZ = z; }
// a cut instead of a pan: main.js snaps its camera when it thinks the room changed
function snapCam() { if (window.__cam) window.__cam.room = null; }
function applyCam(game, dt) {
  const def = ev.def;
  if (!def) return;
  if (ev.phase === "fight" || ev.phase === "out" || ev.phase === "win") {
    // a fixed wide shot: the whole beast and the whole flight area
    const z = 0.75, vh = H / z;
    setCam(GATE_X, -95 + vh / 2, z);
    if (ev.phase === "win") {
      // 3A: a slow push toward the beast (x1.08), a tilt up to the plume (-12 px), then 4.1 W7: in toward the hero on the axis
      const W = ev.t, wcy = -95 + vh / 2, h = ev.hero;
      const push = 1 + 0.08 * easeOut((W - 0.35) / 1.85), up = -12 * easeOut((W - 6.4) / 1.2);
      const k = W < 8 ? 0 : (W < 10.5 ? 0.5 - 0.5 * Math.cos(((W - 8) / 2.5) * Math.PI) : 1);
      const hz = W < 10.5 ? 0.95 : 1.0;
      setCam(lerp(GATE_X, h.sx, k), lerp(wcy + up, h.sy - h.alt - 40, k), lerp(z * push, hz, k));
    }
  }
  if (!ev.cam) return;
  def.camLift = 0;
  def.camZoom = ev.camZ;
  const w = screenToWorld(ev.cam.cx, ev.cam.cy + 18);
  game.camFocus = { x: w.x, y: w.y };
}

// ---------- effects ----------
function flash(a, dur) { ev.flashA = a; ev.flashDur = dur; ev.flashT = ev.clock; }
function subtitle(text, dur) { ev.sub = text; ev.subUntil = ev.clock + dur; }
function debris(x, y, n) {
  for (let i = 0; i < n; i++) ev.parts.push({ x: x + rnd(-30, 30), y: y + rnd(-4, 4), vx: rnd(-40, 40), vy: rnd(-60, -10), g: 220, life: 1.1, max: 1.1, col: Math.random() < 0.5 ? "#4a4a50" : "#8a7a64", s: 1.6, world: true, sq: true });
  for (let i = 0; i < 10; i++) ev.parts.push({ x: x + rnd(-36, 36), y: y + rnd(-6, 6), vx: rnd(-14, 14), vy: rnd(-16, -4), life: 1.6, max: 1.6, col: "rgba(150,132,110,0.22)", s: 4, world: true, dust: true });
}
function sparkAt(x, y, n, col = "#ffb050") {
  for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = rnd(30, 110); ev.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.35, max: 0.35, col, s: 1, world: true }); }
}
function boomAt(x, y, k = 1) { ev.parts.push({ x, y, life: 0.35 * k, max: 0.35 * k, boom: 10 * k, world: true }); }
function emberBurst(x, y, n) {
  for (let i = 0; i < n; i++) ev.parts.push({ x: x + rnd(-6, 6), y, vx: rnd(-40, 40), vy: rnd(-50, 10), life: 0.6, max: 0.6, col: Math.random() < 0.5 ? "#ff8a2a" : "#ffd27a", s: 1.3, world: true });
}
function updateParts(dt) {
  for (const p of ev.parts) {
    p.life -= dt;
    if (p.suck) { const k = 1 - p.life / p.max; p.x = lerp(p.x, p.tx, k * 0.3); p.y = lerp(p.y, p.ty, k * 0.3); continue; }
    if (p.vx != null) { p.x += p.vx * dt; p.y += p.vy * dt; }
    if (p.g) p.vy += p.g * dt;
  }
  ev.parts = ev.parts.filter((p) => p.life > 0);
  if (ev.parts.length > 900) ev.parts.splice(0, ev.parts.length - 900);
}
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
  const k = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
  return Math.hypot(px - (ax + dx * k), py - (ay + dy * k));
}

// ---------- drawing: behind the gate (called at the end of drawSky) ----------
function wallTop(side) {
  // top of the palace wall where a hand grips it (toScreen units)
  const p = side === "L" ? toScreen(0, WALL_L) : toScreen(WALL_R, 0);
  return { x: p.x, y: p.y - 22 };
}
function handBox(side, st) {
  const im = G.gw_hand;
  if (!im || !st) return null;
  const wt = wallTop(side), age = ev.clock - st.t0;
  let dy = age < 0.12 ? -60 * (1 - age / 0.12) : 0;
  if (st.squeeze && ev.clock - st.squeeze < 0.25) dy += 2;
  // the hands let go of the wall as the beast rises; in the fight one only shows to telegraph a wall sweep
  let alpha = 1;
  if (ev.phase === "intro") alpha = clamp((13.5 - ev.t) / 1.5, 0, 1);
  else if (ev.phase !== "s0") alpha = 0;
  const a = ev.atk, mine = a && a.type === "claw" && (a.side < 0) === (side === "L");
  if (mine && a.t < a.tell) { alpha = Math.min(1, a.t / 0.25); dy -= 18 * Math.min(1, a.t / 0.3); }
  if (alpha <= 0) return null;
  const w = im.width * 0.8, h = im.height * 0.8;
  return { im, x: wt.x - w / 2, y: wt.y + h / 3 - h + dy, w, h, flip: side === "R", alpha };
}
function drawHand(g, b, part) {
  if (!b) return;
  g.save();
  g.globalAlpha = b.alpha;
  if (b.flip) { g.translate(b.x + b.w, 0); g.scale(-1, 1); g.translate(-b.x, 0); }
  if (part === "all") g.drawImage(b.im, b.x, b.y, b.w, b.h);
  else { const k = 0.64, ih = b.im.height; g.drawImage(b.im, 0, ih * k, b.im.width, ih * (1 - k), b.x, b.y + b.h * k, b.w, b.h * (1 - k)); }
  g.restore();
}
export function drawBehind(g, game, t) {
  if (ev.phase === "off" || ev.phase === "s0" || game.room !== ev.room) return;
  const im = G.gw_monster;
  if (im && ev.monY < 219) {
    const b = monBase();
    g.save();
    if (ev.tilt != null) {
      // out of energy: the attacks stop and the beast cocks its heads, puzzled
      const c0 = chestPos(), k = easeOut((ev.clock - ev.tilt) / 0.9);
      g.translate(c0.x, c0.y); g.rotate(-0.07 * k); g.translate(-c0.x, -c0.y);
    }
    if (ev.lurchRot) { const c0 = { x: b.x + 128, y: b.y + 200 }; g.translate(c0.x, c0.y); g.rotate(ev.lurchRot); g.translate(-c0.x, -c0.y); } // 3A D3: the body lurches to the horned side
    drawMonster(g, im, b);
    // a fallen head goes dark (its eyes are out and it smokes, below)
    if (ev.heads) for (const hd of ev.heads) if (hd.down) {
      const q = headPos(hd), k = clamp((ev.clock - hd.downT) / 0.4, 0, 1);
      const gr = g.createRadialGradient(q.x, q.y, 2, q.x, q.y, hd.r + 8);
      gr.addColorStop(0, `rgba(14,12,12,${0.55 * k})`); gr.addColorStop(1, "rgba(14,12,12,0)");
      g.fillStyle = gr; g.fillRect(q.x - hd.r - 8, q.y - hd.r - 8, (hd.r + 8) * 2, (hd.r + 8) * 2);
    }
    // ember cracks breathe
    const pulse = 0.5 + 0.5 * Math.sin(ev.clock * (TAU / 1.2));
    const c = chestPos();
    const glow = (x, y, r, a, col) => {
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    };
    g.save();
    g.globalCompositeOperation = "lighter";
    const ashTell = ev.atk && ev.atk.type === "ash" && ev.atk.t < ev.atk.tell;
    glow(c.x, c.y, ashTell ? 40 : 26, ashTell ? 0.7 : 0.12 + 0.12 * pulse, "255,110,30");
    // eyes: pale ash-white, off when a head is down
    const eyeK = ev.eyeOn != null ? clamp((ev.clock - ev.eyeOn) / 0.2, 0, 1) : 0;
    if (eyeK > 0) {
      HEADS.forEach((hd0, i) => {
        const hd = ev.heads ? ev.heads[i] : hd0;
        if (hd.down) { if (ev.clock - hd.downT < 0.06) { const q = headPos(hd); glow(q.x, q.y - 4, 16, 1, "255,255,255"); } return; } // 3A.1 K0: one big white flash, then out
        if (hd.stun > 0 && Math.floor(ev.clock * 7) % 3 === 0) return; // dazed: the eyes gutter
        const q = ev.heads ? headPos(hd) : { x: b.x + hd0.eye[0], y: b.y + hd0.eye[1] + 4 };
        for (const dx of [-5, 5]) glow(q.x + dx, q.y - 4, 4, 0.7 * eyeK, "232,238,240");
        if (hd.hurt && ev.clock - hd.hurt < 0.08) glow(q.x, q.y, 18, 0.5, "255,240,220");
      });
    }
    // fire-breath tell: mouth glow
    const a = ev.atk;
    if (a && a.type === "fire" && !a.head.down) {
      const m = mouthPos(a.head), k = a.t < a.tell ? a.t / a.tell : 1;
      if (g.getTransform) { const p = g.getTransform().transformPoint(new DOMPoint(m.x, m.y)); ev.tellScr = { x: p.x, y: p.y, at: a.t }; } // where the telegraph sits on screen (GW-19 contrast check)
      if (a.t < a.tell) {
        // GW-19 (>= 3:1 around the mouth for the whole tell): a dark halo under the glow, then a hot core that is bright from the first frame
        g.save(); g.globalCompositeOperation = "source-over";
        const dk = g.createRadialGradient(m.x, m.y, 6, m.x, m.y, 36);
        dk.addColorStop(0, "rgba(8,4,2,0.75)"); dk.addColorStop(0.7, "rgba(8,4,2,0.62)"); dk.addColorStop(1, "rgba(8,4,2,0)");
        g.fillStyle = dk; g.fillRect(m.x - 36, m.y - 36, 72, 72);
        g.fillStyle = `rgba(255,236,190,${0.85 + 0.15 * k})`; g.beginPath(); g.arc(m.x, m.y, 5 + 1.5 * k, 0, TAU); g.fill(); // the hot core
        g.restore();
        glow(m.x, m.y, 7 + 3 * k, 0.9, "255,226,160");
      }
      glow(m.x, m.y, a.t < a.tell ? 8 + 3 * k : 18, 0.4 + 0.5 * k, "255,150,50"); // kept tight during the tell so the ring stays dark (GW-19)
    }
    g.restore();
    // a stunned head: three sparks circle above it (D-45-2 stun read; the one-piece sprite cannot droop a single head)
    if (ev.heads) for (const hd of ev.heads) if (hd.stun > 0 && !hd.down) {
      const q = headPos(hd);
      for (let k = 0; k < 3; k++) {
        const a = ev.clock * 7 + k * (TAU / 3), sx = q.x + Math.cos(a) * 13, sy = q.y - 20 + Math.sin(a) * 4;
        g.fillStyle = "rgba(255,230,150,0.95)"; g.beginPath(); g.arc(sx, sy, 2.2, 0, TAU); g.fill();
        g.fillStyle = "#fff"; g.fillRect(sx - 0.5, sy - 3, 1, 6); g.fillRect(sx - 3, sy - 0.5, 6, 1);
      }
    }
    // a fallen head smokes
    if (ev.heads) for (const hd of ev.heads) if (hd.down) {
      const q = headPos(hd);
      for (let k = 0; k < 4; k++) {
        const ph = (ev.clock * 0.6 + k / 4) % 1;
        g.fillStyle = `rgba(60,56,54,${0.45 * (1 - ph)})`;
        g.beginPath(); g.arc(q.x + Math.sin(k * 2 + ev.clock) * 4, q.y - 8 - ph * 30, 4 + ph * 8, 0, TAU); g.fill();
      }
    }
    g.restore();
  }
  drawDeathBits(g);
  drawHand(g, handBox("L", ev.handL), "all");
  drawHand(g, handBox("R", ev.handR), "all");
}
function drawDeathBits(g) {
  // three ember threads out of a fallen head's neck (3A.1 K0)
  for (const n of ev.necks) {
    const age = ev.clock - n.t0;
    if (age > n.life) continue;
    const q = headPos(n.hd), a = 1 - age / n.life;
    g.save(); g.globalCompositeOperation = "lighter"; g.strokeStyle = `rgba(255,140,50,${0.8 * a})`; g.lineWidth = 1.2;
    g.beginPath();
    const x0 = q.x + (n.k - 1) * 5, y0 = q.y + 16;
    g.moveTo(x0, y0);
    for (let s = 1; s <= 6; s++) g.lineTo(x0 + Math.sin(ev.clock * 9 + s + n.k * 2) * 2.5 + (n.k - 1) * s * 1.5, y0 - s * 6 * Math.min(1, age * 3));
    g.stroke(); g.restore();
  }
  ev.necks = ev.necks.filter((n) => ev.clock - n.t0 < n.life);
  if (ev.phase !== "win") return;
  const W = ev.t;
  // 3A D3: both hands grip the wall again and slip off finger by finger (2 px x 4, 0.12 s apart), the left first
  if (ev.deathHands && G.gw_hand && W < 4.5) {
    const im = G.gw_hand, w = im.width * 0.8, h = im.height * 0.8;
    ["L", "R"].forEach((side, i) => {
      const start = 2.4 + i * 0.6, slip = W < start ? 0 : 2 * Math.min(4, Math.floor((W - start) / 0.12) + 1), drop = W - (start + 0.48 + 0.3);
      const alpha = clamp((W - 2.0) / 0.2, 0, 1) * (drop > 0 ? 1 - clamp(drop / 0.3, 0, 1) : 1);
      if (alpha <= 0) return;
      const wt = wallTop(side);
      drawHand(g, { im, x: wt.x - w / 2, y: wt.y + h / 3 - h + slip + (drop > 0 ? 60 * drop * drop : 0), w, h, flip: side === "R", alpha }, "all");
    });
  }
  // 3A D5: the ash plume rises from behind the wall, stretches upward and thins away
  if (ev.plume && G.gw_death_ash_plume) {
    const a = W - 6.4, im = G.gw_death_ash_plume, k = easeOut(a / 1.6);
    const ph = im.height * (0.8 + 0.6 * k), pw = im.width * (1 + 0.15 * k), base = MON_TOP + 196;
    g.save();
    g.globalAlpha = Math.min(clamp(a / 0.3, 0, 1), 1 - clamp((a - 0.7) / 1.0, 0, 1));
    if (g.globalAlpha > 0) g.drawImage(im, GATE_X - pw / 2, base - ph, pw, ph);
    g.restore();
  }
}

// ---------- drawing: depth-sorted pieces (troupe, carts, fingers over the wall) ----------
export function drawables(game, t) {
  const list = [];
  if (game.room !== ev.room || ev.phase === "off") return list;
  const gs = gateSpot(game);
  if (gs) list.push({ depth: gs.x + gs.y, draw: (g) => drawLightGate(g, gs, game.time) });
  // the hwacha carts
  for (const c of ev.carts) {
    list.push({ depth: c.x + c.y, draw: (g) => {
      const im = G.gw_hwacha;
      if (!im) return;
      const p = toScreen(c.x, c.y);
      g.save();
      if (c.flip) { g.translate(p.x, 0); g.scale(-1, 1); g.translate(-p.x, 0); }
      g.drawImage(im, p.x - im.width / 2, p.y - im.height + 4, im.width, im.height);
      g.restore();
    } });
  }
  // the troupe
  for (const m of ev.troupe) {
    if (m.gone) continue;
    let mx = m.x, my = m.y;
    if (m.flee != null) {
      const k = (ev.clock - m.flee) / 2;
      if (k >= 1) { m.gone = true; continue; }
      const dir = m.i < 0 ? -1 : 1;
      mx += dir * k * 9; my -= dir * k * 9;
    } else if (m.ret != null) { // 4.1 W8: back to the semicircle
      const k = clamp((ev.clock - m.ret) / 2, 0, 1), dir = m.i < 0 ? -1 : 1;
      mx += dir * (1 - k) * 9; my -= dir * (1 - k) * 9;
    }
    list.push({ depth: mx + my, draw: (g) => {
      const im = G[m.spr];
      if (!im) return;
      const p = toScreen(mx, my);
      const playing = ev.phase === "s0" || (!m.frozen && m.flee == null);
      const beat = Math.floor(ev.clock / 0.25 + m.i * 2) % 2;
      let dy = playing && beat ? -1 : 0;
      if (m.flee != null) dy = -Math.abs(Math.sin(ev.clock * 18)) * 2;
      let sc = 1;
      if (m.spr === "gw_sm_jing" && playing) sc = 1 + 0.04 * Math.max(0, Math.sin(ev.clock * Math.PI));
      let flip = m.spr === "gw_sm_kkwaenggwari" && playing ? Math.floor(ev.clock / 0.5) % 2 === 1 : false;
      if (m.flee != null) flip = m.i > 0;
      const w = im.width * sc, h = im.height * sc;
      g.save();
      if (flip) { g.translate(p.x, 0); g.scale(-1, 1); g.translate(-p.x, 0); }
      g.drawImage(im, p.x - w / 2, p.y - h + 2 + dy, w, h);
      g.restore();
      if (m.dropped && m.flee == null) { g.fillStyle = "#c8a040"; g.beginPath(); g.ellipse(p.x + 7, p.y + 1, 5, 2, 0, 0, TAU); g.fill(); }
      if (m.bubble != null && ev.clock - m.bubble < 2) bubble(g, p.x, p.y - 40, "으아아!");
    } });
  }
  list.push(...CAMEO.drawables(cameoApi)); // EV-CM
  // fingers in front of the wall coping
  for (const [side, st, tile] of [["L", ev.handL, WALL_L], ["R", ev.handR, WALL_R]]) {
    if (!st) continue;
    list.push({ depth: tile + 3.5, draw: (g) => drawHand(g, handBox(side, st), "front") });
  }
  // the guards shout before a volley
  if (ev.phase === "fight") for (const c of ev.carts) if (c.shout && ev.clock - c.shout < 1.5) {
    const p = toScreen(c.x, c.y);
    list.push({ depth: 99, draw: (g) => bubble(g, p.x, p.y - 44, "쏴라!") });
  }
  return list;
}
function bubble(g, x, y, text) {
  g.save();
  g.font = `bold 7px ${FONT}`;
  g.textAlign = "center"; g.textBaseline = "middle";
  const w = g.measureText(text).width + 8;
  g.fillStyle = "rgba(248,242,226,0.95)";
  g.beginPath(); g.roundRect ? g.roundRect(x - w / 2, y - 6, w, 12, 4) : g.rect(x - w / 2, y - 6, w, 12); g.fill();
  g.beginPath(); g.moveTo(x - 2, y + 6); g.lineTo(x + 2, y + 6); g.lineTo(x, y + 9); g.fill();
  g.fillStyle = "#2a1a14"; g.fillText(text, x, y + 0.5);
  g.restore();
}


// ---------- the gates of light for the warp button (D-47: V1 showed the button only, no gate) ----------
// DESIGN.md 2: the button and the ring of light show together; in the plaza only at S0. Standing on / examining a gate
// uses the same warp as the button (content.js warpButton), so there is one path in and out.
const DEN_GATE = { x: 12.5, y: 16.5 }; // f5: on the dirt in front of the standing stones, in view from the return spot (15,20)
const GW_GATE = { x: 13.8, y: 10.6 };  // gw: at the arrival spot's right hand, inside the first frame
function gateSpot(game) {
  const r = game.room;
  if (!r || game.mode !== "play") return null;
  if (r.id === "f5" && game.state.flags.wolfDone) return DEN_GATE;
  if (r.id === "gw" && ev.phase === "s0" && r === ev.room) return GW_GATE;
  return null;
}
function ensureGateObj(game) {
  const s = gateSpot(game);
  if (!s || game.room.gwGate) return;
  game.room.gwGate = true;
  game.objs.push({ kind: "obj", x: s.x, y: s.y, r: 1.6, gwGate: true, act: async (gm) => {
    if (!gateSpot(gm)) return;
    const w = warpButton(gm);
    if (w) await w.act(gm);
  } });
}
function drawLightGate(g, s, t) {
  const q = toScreen(s.x, s.y), cx = Math.round(q.x), cy = Math.round(q.y);
  g.save();
  // the pool of light on the ground
  g.fillStyle = `rgba(110,170,255,${0.35 + 0.1 * Math.sin(t * 3)})`;
  g.beginPath(); g.ellipse(cx, cy + 1, 17, 6, 0, 0, TAU); g.fill();
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < 3; i++) {
    g.fillStyle = `rgba(120,180,255,${0.2 + 0.08 * Math.sin(t * 3 + i)})`;
    g.beginPath(); g.ellipse(cx, cy - 22, 14 - i * 4, 25 - i * 6, 0, 0, TAU); g.fill();
  }
  g.strokeStyle = `rgba(150,200,255,${0.7 + 0.3 * Math.sin(t * 5)})`; g.lineWidth = 2;
  g.beginPath(); g.ellipse(cx, cy - 22, 14, 25, 0, 0, TAU); g.stroke();
  for (let k = 0; k < 8; k++) {
    const a = t * 1.6 + k * 0.785, r = 11 + 3 * Math.sin(t * 2 + k);
    g.fillStyle = "#f2fbff"; g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy - 22 + Math.sin(a) * r * 1.7), 1.5, 1.5);
  }
  g.restore();
}
// f5 has no depth-sorted hook of ours: draw the den gate just before the hero when it stands behind him,
// otherwise over the world (the den floor in front of the stones is open ground)
function drawDenGate(g, game, beforeHero) {
  const r = game.room;
  if (!r || r.id !== "f5") return;
  const s = gateSpot(game);
  if (!s) return;
  const p = game.player, behind = s.x + s.y <= p.x + p.y;
  if (behind === beforeHero) drawLightGate(g, s, game.time);
}
// ---------- D-70: the hint near the den gate - 「어디선가 타악기 소리가 들린다....」 + drums leaking from the light ----------
// (user: near the portal show 「어디선가 타악기 소리가 들린다....」). Three lines that grow as the hero closes in, each
// shown once per approach; an approach re-arms after he has been beyond HINT_FAR for 3 s, and the first line has a 25 s
// cooldown. The plaza's samulnori leaks from the gate through a low-pass filter, louder and brighter as he nears.
const HINT_LINES = ["어디선가 타악기 소리가 들린다....", "둥, 둥… 북소리가 가까워진다.", "빛 너머에서 꽹과리가 부른다."];
const HINT_R = [9, 5, 2.4], HINT_FAR = 12;
const hint = { shown: [false, false, false], farT: 0, lastFirst: -99, text: null, t0: 0, leak: null };
window.__hintLog = window.__hintLog || [];
function leakStop() { if (hint.leak) { stopSnd(hint.leak, 0.4); hint.leak = null; } }
function denHint(game, dt) {
  const r = game.room, s = r && r.id === "f5" && game.mode === "play" ? gateSpot(game) : null;
  const now = performance.now() / 1000;
  if (!s) { leakStop(); hint.shown = [false, false, false]; return; } // leaving the den re-arms the lines
  const p = game.player, d = Math.hypot(p.x - s.x, p.y - s.y);
  // the drums from the gate
  if (d < HINT_FAR + 1 && SND.gw_samulnori && audio.ctx && !hint.leak) {
    const c = audio.ctx, src = c.createBufferSource(), lp = c.createBiquadFilter(), g = c.createGain();
    src.buffer = SND.gw_samulnori; src.loop = true; lp.type = "lowpass"; lp.frequency.value = 400; g.gain.value = 0;
    src.connect(lp); lp.connect(g); g.connect(audio.sfxGain); src.start(0, 8);
    hint.leak = { src, gain: g, lp };
  }
  if (hint.leak) {
    const k = Math.max(0, Math.min(1, 1 - d / (HINT_FAR + 1)));
    hint.leak.gain.gain.setTargetAtTime(0.26 * Math.pow(k, 1.5), audio.ctx.currentTime, 0.15);
    hint.leak.lp.frequency.setTargetAtTime(350 + 2200 * k * k, audio.ctx.currentTime, 0.15);
    if (d > HINT_FAR + 2) leakStop();
  }
  // the lines
  if (d > HINT_FAR) { hint.farT += dt; if (hint.farT > 3) hint.shown = [false, false, false]; } else hint.farT = 0;
  for (let i = HINT_R.length - 1; i >= 0; i--) {
    if (d < HINT_R[i] && !hint.shown[i]) {
      for (let j = 0; j <= i; j++) hint.shown[j] = true;
      if (i === 0 && now - hint.lastFirst < 25) break;
      if (i === 0) hint.lastFirst = now;
      hint.text = HINT_LINES[i]; hint.t0 = now;
      window.__hintLog.push({ v: 1, line: i, text: HINT_LINES[i], d: +d.toFixed(2), t: +now.toFixed(2) });
      break;
    }
  }
}
function drawHint(g) {
  if (!hint.text) return;
  const a = performance.now() / 1000 - hint.t0, k = a < 0.4 ? a / 0.4 : a < 3.4 ? 1 : 1 - (a - 3.4) / 0.6;
  if (k <= 0) { hint.text = null; return; }
  g.save(); g.globalAlpha = k;
  g.font = `italic 8px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 2.5; g.strokeStyle = "rgba(0,0,0,0.8)"; g.lineJoin = "round";
  g.strokeText(hint.text, W / 2, H - 34); g.fillStyle = "#f4e6c8"; g.fillText(hint.text, W / 2, H - 34);
  g.restore();
}
// ---------- drawing: the armored hero (replaces the normal hero while armored) ----------
export function drawHero(g, game) {
  drawDenGate(g, game, true);
  if (game.room !== ev.room) return false;
  // T15-16.5: the hero lifts his fists at the beast (the finisher's raise frame, no sword: the blade only shows in attacks)
  if (ev.phase === "intro" && ev.t >= 15) {
    const p = game.player, im = IMG.spr && IMG.spr.hero_ne_raise;
    if (!im) return false;
    const q = toScreen(p.x, p.y), k = clamp((ev.t - 15) / 0.12, 0, 1);
    g.fillStyle = "rgba(0,0,0,0.3)"; g.beginPath(); g.ellipse(q.x, q.y + 1, 7, 3, 0, 0, TAU); g.fill();
    const w = im.width, h = im.height, x = Math.round((q.x - w / 2) * 3) / 3, y = Math.round((q.y - h + 2 - k) * 3) / 3;
    g.save(); g.translate(x + w, y); g.scale(-1, 1); g.drawImage(im, 0, 0, w, h); g.restore(); // facing nw = ne mirrored
    return true;
  }
  return (ev.phase === "fight" || ev.phase === "out" || ev.phase === "win") && !!ev.hero;
}

// ---------- drawing: over the world (flight, shots, effects) ----------
export function drawWorldTop(g, game, t) {
  drawDenGate(g, game, false);
  if (game.room !== ev.room || ev.phase === "off" || ev.phase === "s0") return;
  CAMEO.drawTop(g, cameoApi); // EV-CM: Sifu in the air and his punch puffs (over the beast, under the attacks)
  const a = ev.atk;
  // telegraphs
  if (a && a.type === "fire" && !a.head.down && a.t < a.tell) {
    const m = mouthPos(a.head);
    g.fillStyle = `rgba(255,140,40,${0.12 + 0.1 * Math.sin(ev.clock * 20)})`;
    g.beginPath(); g.moveTo(m.x, m.y); g.lineTo(m.x - a.span - 8, a.gy); g.lineTo(m.x + a.span + 8, a.gy); g.closePath(); g.fill();
    g.fillStyle = "rgba(255,150,50,0.35)";
    g.fillRect(m.x - a.span, a.gy - 2, a.span * 2, 4);
  }
  if (a && a.type === "claw") {
    const x0 = FLY.x0 - 80, x1 = FLY.x1 + 80;
    if (a.t < a.tell) { g.fillStyle = `rgba(200,30,20,${0.15 + 0.12 * Math.sin(ev.clock * 18)})`; g.fillRect(x0, a.by - 10, x1 - x0, 20); }
    else if (G.gw_hand) {
      const im = G.gw_hand, w = im.width, h = im.height;
      g.save();
      g.translate(a.hx, a.by);
      g.rotate(a.side < 0 ? -1.2 : 1.2);
      if (a.side > 0) g.scale(-1, 1);
      g.drawImage(im, -w / 2, -h / 2, w, h);
      g.restore();
      g.fillStyle = "rgba(255,240,220,0.25)"; g.fillRect(x0, a.by - 2, x1 - x0, 4);
    }
  }
  if (a && a.type === "fire" && a.fired && a.px != null && !a.done) {
    const m = mouthPos(a.head);
    flameLine(g, m.x, m.y, a.px, a.py);
  }
  // shock rings
  for (const s of ev.shocks) {
    const c = chestPos();
    const fa = 1 - s.t / 1.6;
    g.save(); g.globalCompositeOperation = "lighter";
    g.strokeStyle = `rgba(255,120,40,${0.35 * fa})`; g.lineWidth = 14; // a thick heat band so the ring reads in the wide shot
    g.beginPath(); g.ellipse(c.x, c.y + 40, s.r, s.r * 0.6, 0, 0, TAU); g.stroke();
    g.strokeStyle = `rgba(255,200,130,${0.85 * fa})`; g.lineWidth = 5; g.stroke();
    g.restore();
    g.strokeStyle = `rgba(255,255,240,${0.9 * fa})`; g.lineWidth = 1.5;
    g.stroke();
  }
  // ash clumps
  for (const b of ev.balls) {
    g.fillStyle = "#3a3634"; g.beginPath(); g.arc(b.x, b.y, 5, 0, TAU); g.fill();
    g.fillStyle = `rgba(255,120,40,${0.5 + 0.3 * Math.sin(ev.clock * 12 + b.x)})`; g.beginPath(); g.arc(b.x, b.y, 2.2, 0, TAU); g.fill();
  }
  // singijeon arrows and their smoke
  for (const ar of ev.arrows) {
    for (const p of ar.trail) {
      const age = ev.clock - p.t;
      if (age > 1.5) continue;
      g.fillStyle = `rgba(206,200,190,${0.34 * (1 - age / 1.5)})`;
      const r = 0.8 + age * 2.2;
      g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.fill();
    }
    if (!ar.done && ar.delay <= 0 && ar.trail.length > 1) {
      const p0 = ar.trail[ar.trail.length - 2];
      const ang = Math.atan2(ar.y - p0.y, ar.x - p0.x);
      g.save(); g.translate(ar.x, ar.y); g.rotate(ang);
      g.fillStyle = "#6a4a2a"; g.fillRect(-11, -0.5, 11, 1);
      g.fillStyle = "#b02a24"; g.fillRect(-4, -1.2, 4, 2.4);
      g.globalCompositeOperation = "lighter"; // the burning fuse: a hot spark that reads at the wide shot
      g.fillStyle = "rgba(255,190,80,0.55)"; g.beginPath(); g.arc(-12, 0, 3, 0, TAU); g.fill();
      g.fillStyle = "#fff0b0"; g.fillRect(-13, -0.8, 2.5, 1.6);
      g.restore();
    }
  }
  // the armored hero
  if (ev.phase === "fight" || ev.phase === "out" || ev.phase === "win") drawArmor(g);
  if (ev.phase === "win") drawWinWorld(g);
  // missiles
  for (const m of ev.missiles) {
    if (!m.launched) continue;
    for (let i = 0; i < m.trail.length; i++) { const p = m.trail[i]; g.fillStyle = `rgba(190,186,180,${(i / m.trail.length) * 0.4})`; g.fillRect(p.x - 1, p.y - 1, 2, 2); }
    drawMissile(g, m.x, m.y, Math.atan2(m.vy, m.vx), 6); // the shared steel missile (cheolmissile.js, DESIGN_ADD 5.3)
  }
  // beams
  for (const b of ev.beams) {
    const grow = clamp(b.t / 0.08, 0, 1), fade = b.t > b.dur - 0.1 ? (b.dur - b.t) / 0.1 : 1;
    const x1 = lerp(b.x0, b.x1, grow), y1 = lerp(b.y0, b.y1, grow);
    g.save();
    g.globalCompositeOperation = "lighter";
    g.lineCap = "round";
    g.strokeStyle = `rgba(255,138,42,${0.55 * fade})`; g.lineWidth = 4 * b.w;
    g.beginPath(); g.moveTo(b.x0, b.y0); g.lineTo(x1, y1); g.stroke();
    g.strokeStyle = `rgba(255,241,192,${fade})`; g.lineWidth = 1 * b.w;
    g.beginPath(); g.moveTo(b.x0, b.y0); g.lineTo(x1, y1); g.stroke();
    g.restore();
  }
  // portal
  if (ev.portal) drawPortal(g);
  // particles
  for (const p of ev.parts) {
    if (!p.world) continue;
    const k = p.life / p.max;
    if (p.boom) {
      const r = p.boom * (1.4 - k);
      const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      gr.addColorStop(0, `rgba(255,240,200,${k})`); gr.addColorStop(0.5, `rgba(255,130,40,${0.7 * k})`); gr.addColorStop(1, "rgba(120,40,10,0)");
      g.fillStyle = gr; g.fillRect(p.x - r, p.y - r, r * 2, r * 2);
      continue;
    }
    if (p.dust) { g.fillStyle = p.col; g.globalAlpha = k; g.beginPath(); g.arc(p.x, p.y, p.s * (2 - k), 0, TAU); g.fill(); g.globalAlpha = 1; continue; }
    g.globalAlpha = Math.min(1, k * 1.5);
    g.fillStyle = p.col;
    g.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
    g.globalAlpha = 1;
  }
}
function drawWinWorld(g) {
  const W = ev.t, h = ev.hero;
  // 3A D1: white cross of light where the last head was struck
  if (ev.cross && ev.real - ev.cross.t0 < 0.45) {
    const a = 1 - (ev.real - ev.cross.t0) / 0.45, { x, y } = ev.cross.at, L = 70 + 40 * (1 - a);
    g.save(); g.globalCompositeOperation = "lighter"; g.strokeStyle = `rgba(255,255,250,${a})`;
    g.lineWidth = 2.5; g.beginPath(); g.moveTo(x - L, y); g.lineTo(x + L, y); g.moveTo(x, y - L); g.lineTo(x, y + L); g.stroke();
    g.lineWidth = 6; g.strokeStyle = `rgba(255,220,160,${0.35 * a})`; g.stroke(); g.restore();
  }
  // 4.1 W10a: the pod's four missiles come out, hover lost, and dive into the left palm; the summoning circle under the palm
  const R = ev.reward;
  if (R && !h.gone) {
    const full = R.full, pop = full ? 16.4 : 16.2, dive = full ? 16.9 : 16.45, end = dive + 0.2;
    const pod = { x: h.sx - h.face * 6, y: h.sy - h.alt - 44 }, palmP = { x: h.sx + h.face * 5, y: h.sy - h.alt - 26 };
    for (let i = 0; i < 4; i++) {
      if (W < 16.0 + 0.1 * i) continue;
      if (W < pop + 0.06 * i) { // the launch tubes light one by one
        g.save(); g.globalCompositeOperation = "lighter"; g.fillStyle = "rgba(255,138,42,0.9)"; g.fillRect(pod.x + (i - 1.5) * 2.4 - 0.8, pod.y - 0.8, 1.6, 1.6); g.restore();
        continue;
      }
      if (W > end) continue;
      const hx = pod.x + (i - 1.5) * 6, hy = pod.y - 40;
      let x, y, ang = -Math.PI / 2;
      const up = clamp((W - pop - 0.06 * i) / 0.12, 0, 1);
      if (W < dive) { x = lerp(pod.x, hx, up); y = lerp(pod.y, hy, up); if (full && W > 16.6) { x += Math.sin(ev.clock * 23 + i * 1.7); ang += Math.sin(ev.clock * 17 + i) * 0.5; } }
      else { const k = clamp((W - dive) / 0.2, 0, 1) ** 2; x = lerp(hx, palmP.x, k); y = lerp(hy, palmP.y, k); ang = Math.atan2(palmP.y - hy, palmP.x - hx); }
      g.save(); g.translate(x, y); g.rotate(ang);
      g.fillStyle = "#ff8a2a"; g.fillRect(-7 - Math.random() * 2, -1, 3, 2);
      g.fillStyle = "#8a8a92"; g.fillRect(-4, -1.2, 6, 2.4); g.fillStyle = "#e8e8ec"; g.fillRect(-1, -1.2, 0.8, 2.4);
      g.restore();
    }
    if (W >= end && W < end + 0.25) { g.save(); g.globalCompositeOperation = "lighter"; for (let i = 0; i < 4; i++) { g.fillStyle = "rgba(255,150,50,0.8)"; g.beginPath(); g.arc(palmP.x + (i - 1.5) * 1.5, palmP.y, 1.5, 0, TAU); g.fill(); } g.restore(); }
  }
  if (ev.circle != null && W - ev.circle < 0.5) {
    const a = 1 - (W - ev.circle) / 0.5, cx = h.sx + h.face * 8, cy = h.sy + 1;
    g.save(); g.globalAlpha = a;
    g.strokeStyle = "#7a1c18"; g.lineWidth = 1.5; g.beginPath(); g.ellipse(cx, cy, 14, 5, 0, 0, TAU); g.stroke();
    g.globalCompositeOperation = "lighter"; g.fillStyle = "#ff8a2a";
    for (let i = 0; i < 4; i++) g.fillRect(cx - 6 + i * 4, cy - 3, 1, 6);
    g.restore();
  }
}
function flameLine(g, x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
  g.save();
  g.globalCompositeOperation = "lighter";
  for (const [w, col] of [[14, "rgba(255,90,20,0.45)"], [9, "rgba(255,160,50,0.6)"], [4, "rgba(255,240,190,0.8)"]]) {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(x0 + nx * 2, y0 + ny * 2);
    for (let k = 0; k <= 8; k++) { const u = k / 8, ww = (w / 2) * (0.4 + u * 0.8) + Math.sin(ev.clock * 30 + k) * 1.2; g.lineTo(x0 + dx * u + nx * ww, y0 + dy * u + ny * ww); }
    for (let k = 8; k >= 0; k--) { const u = k / 8, ww = (w / 2) * (0.4 + u * 0.8) + Math.cos(ev.clock * 27 + k) * 1.2; g.lineTo(x0 + dx * u - nx * ww, y0 + dy * u - ny * ww); }
    g.closePath(); g.fill();
  }
  g.restore();
}
function drawArmor(g) {
  const h = ev.hero;
  if (h.gone) return;
  const F = ev.t;
  // hit: a white flash, then the armor flickers half-transparent (it never vanishes, the player keeps track of it)
  const hurtAge = h.hurtT != null ? ev.clock - h.hurtT : 9;
  const flicker = hurtAge < 0.9 && Math.floor(ev.clock * 20) % 2 === 0;
  const grounded = (ev.phase === "fight" && F < -1.0) || (ev.phase === "win" && h.landed != null);
  const firing = ev.phase === "fight" && (ev.clock - h.beamT < 0.25 || h.charging);
  const im = grounded ? (h.win && G.gw_armor_win ? G.gw_armor_win : G.gw_armor_idle) : firing ? G.gw_armor_beam : G.gw_armor_fly;
  if (!im) return;
  const bob = grounded ? (ev.phase === "win" ? Math.sin(ev.clock * (TAU / 1.6)) * 0.5 : 0) : Math.sin(ev.clock * (TAU / 1.6)) * 1.2;
  const sc = (h.scale || 1) * 1.5; // the armor reads a little larger than life (and holds up in the wide battle shot)
  const w = im.width * sc, hh = im.height * sc;
  const x = h.sx, y = h.sy - h.alt + bob;
  // ground shadow under the flight position (collisions use this point)
  if (h.scale > 0.3) {
    const sa = clamp(0.38 - h.alt / 120, 0.12, 0.38);
    g.fillStyle = `rgba(0,0,0,${sa})`; g.beginPath(); g.ellipse(x, h.sy + 2, 9 * (h.scale || 1), 3.2 * (h.scale || 1), 0, 0, TAU); g.fill();
  }
  // a faint ember aura so the dark armor separates from the dark wall behind it
  if (ev.phase === "fight") {
    g.save(); g.globalCompositeOperation = "lighter";
    const gr = g.createRadialGradient(x, y - hh * 0.55, 0, x, y - hh * 0.55, hh * 0.65);
    gr.addColorStop(0, "rgba(255,120,40,0.22)"); gr.addColorStop(1, "rgba(255,80,20,0)");
    g.fillStyle = gr; g.fillRect(x - hh, y - hh * 1.2, hh * 2, hh * 1.3);
    g.restore();
  }
  // thruster flames (cough out when the energy is gone)
  const out = ev.phase === "out";
  if (!grounded && (!out || Math.random() < 0.15)) {
    g.save(); g.globalCompositeOperation = "lighter";
    const fl = (h.boost > 0 ? 2 : 1) * (6 + Math.random() * 4) * sc;
    for (const ox of [-3, 3]) {
      const gr = g.createLinearGradient(x + ox * sc, y - 2, x + ox * sc, y + fl);
      gr.addColorStop(0, "rgba(255,220,140,0.9)"); gr.addColorStop(1, "rgba(255,70,16,0)");
      g.fillStyle = gr; g.fillRect(x + ox * sc - 1.5, y - 2, 3, fl);
    }
    g.restore();
  }
  g.save();
  const flip = h.face < 0;
  // knockback: the body snaps back away from the blow and eases upright again
  if (h.knock > 0) { const k = h.knock / 0.4, lean = Math.sign(h.kx || 1) * 0.3 * k; g.translate(x, y - hh / 2); g.rotate(lean); g.translate(-x, -(y - hh / 2)); }
  if (flip) { g.translate(x, 0); g.scale(-1, 1); g.translate(-x, 0); }
  if (out) g.filter = "brightness(0.7)";
  if (flicker) g.globalAlpha = 0.4;
  g.drawImage(im, x - w / 2, y - hh + 2, w, hh);
  if (hurtAge < 0.07) { g.globalCompositeOperation = "lighter"; g.globalAlpha = 0.8; g.drawImage(im, x - w / 2, y - hh + 2, w, hh); }
  g.restore();
  // eye slit: two blinks then dark when the energy runs out
  if (out && ev.t < 1.2 && Math.floor(ev.t * 5) % 2 === 0) {
    g.fillStyle = "rgba(255,120,30,0.9)"; g.fillRect(x + h.face * 1 - 2, y - hh + 6 * sc, 4, 1);
  }
  // the charging palm
  if (h.charging) {
    const p = palm(), r = 2 + Math.min(1, h.chargeT / 0.8) * 6;
    g.save(); g.globalCompositeOperation = "lighter";
    const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 1.8);
    gr.addColorStop(0, "rgba(255,245,210,1)"); gr.addColorStop(0.4, "rgba(255,150,50,0.8)"); gr.addColorStop(1, "rgba(255,90,20,0)");
    g.fillStyle = gr; g.fillRect(p.x - r * 2, p.y - r * 2, r * 4, r * 4);
    g.restore();
  }
}
function drawPortal(g) {
  const P = ev.portal, age = ev.clock - P.t0;
  let r = 54 * easeOut(age / 0.6);
  if (P.close) r *= 1 - clamp((ev.clock - P.close) / 0.3, 0, 1);
  if (r <= 0.5) return;
  g.save();
  g.translate(P.x, P.y);
  g.globalCompositeOperation = "lighter";
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
  gr.addColorStop(0, "rgba(235,248,255,0.95)"); gr.addColorStop(0.45, "rgba(120,180,255,0.6)"); gr.addColorStop(1, "rgba(40,80,200,0)");
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
  g.lineWidth = 2;
  for (let k = 0; k < 3; k++) {
    g.strokeStyle = `rgba(255,255,255,${0.7 - k * 0.15})`;
    const a0 = ev.clock * (3 + k) + (k * TAU) / 3;
    g.beginPath(); g.arc(0, 0, r * (0.45 + k * 0.17), a0, a0 + 2.2); g.stroke();
  }
  g.restore();
  // ash drawn into it
  if (Math.random() < 0.8) { const a = rnd(0, TAU); ev.parts.push({ x: P.x + Math.cos(a) * r * 1.6, y: P.y + Math.sin(a) * r * 1.6, tx: P.x, ty: P.y, life: 0.5, max: 0.5, col: "#cfd8e8", s: 1.2, world: true, suck: true }); }
}

// ---------- drawing: screen layer (HUD, subtitles, transformation, flashes) ----------
export function drawScreen(g, game, t) {
  drawHint(g); // D-70
  touchLabels(ev.phase === "fight"); // UI-CH D-160: fight names on the touch buttons only while flying
  if (homeWhite) {
    const k = Math.min(1, 1 - (performance.now() - homeWhite.t0 - 600) / 900);
    if (k <= 0) homeWhite = null;
    else { g.fillStyle = `rgba(255,252,244,${k})`; g.fillRect(0, 0, W, H); }
  }
  if (ev.phase === "off" || ev.phase === "s0" || game.room !== ev.room) return;
  if (ev.phase === "tf") drawTf(g);
  if ((ev.phase === "fight" || ev.phase === "out" || ev.phase === "win") && ev.hudA > 0) drawHud(g);
  if (ev.downHud && ev.phase === "fight" && ev.clock - ev.downHud.t0 < 0.8) centerText(g, `남은 머리 ${ev.downHud.n}`, 72, 16, "#ffd27a"); // 3A.1 HUD
  if (ev.card) drawCard(g);
  if (ev.invFlash != null && ev.real - ev.invFlash < 0.07) { g.save(); g.globalCompositeOperation = "difference"; g.fillStyle = "rgb(128,128,128)"; g.fillRect(0, 0, W, H); g.restore(); } // 3A D1: two frames, half-strength inversion
  if (ev.cut) {
    const age = ev.clock - ev.cut.t0, im = G[ev.cut.name];
    if (age > ev.cut.dur) ev.cut = null;
    else if (im) {
      const a = Math.min(1, age / 0.3, (ev.cut.dur - age) / 0.3);
      g.save(); g.globalAlpha = a;
      g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
      g.drawImage(im, 0, (H - im.height) / 2, im.width, im.height);
      g.restore();
    }
  }
  // AI subtitle box (portrait at the lower left)
  if (vo.sub && ev.clock < vo.subUntil && ev.phase !== "tf") drawAiSub(g);
  else if (vo.sub && ev.clock < vo.subUntil && ev.phase === "tf") drawAiSub(g, true);
  // plain subtitles
  if (ev.sub && ev.clock < ev.subUntil) centerText(g, ev.sub, H - 34, 9);
  // flashes
  if (ev.flashA > 0) {
    const k = 1 - (ev.clock - ev.flashT) / (ev.flashDur || 0.1);
    if (k > 0) { g.fillStyle = `rgba(255,252,240,${ev.flashA * k})`; g.fillRect(0, 0, W, H); }
  }
  if (ev.white > 0) { g.fillStyle = `rgba(255,252,244,${ev.white})`; g.fillRect(0, 0, W, H); }
}
function drawCard(g) {
  const c = ev.card, a = ev.t - c.t0;
  if (a < 0 || a > 3.9) return;
  const k = easeOut(a / 0.3), fade = Math.min(1, (3.9 - a) / 0.4);
  g.save(); g.globalAlpha = fade;
  if (c.full) {
    g.fillStyle = `rgba(8,6,6,${0.55 * k})`; g.fillRect(0, H * 0.64, W, H * 0.3);
    centerText(g, "철화 소환(鐵火召喚)", H * 0.72, 14 * (0.8 + 0.2 * k), "#fff4e0");
    centerText(g, "갑주의 미사일 넷이 손바닥에 새겨졌다. 부르면 온다.", H * 0.8, 7, "#e8dcc8");
    // D-122: the input line only when the summon itself exists (cheolmissile.js sets window.__cheolSummon when it loads)
    const dev = input.last === "pad" ? "RT" : input.last === "touch" ? "鐵 버튼" : "L · 가운데 클릭"; // UI-CH D-160
    if (window.__cheolSummon) centerText(g, `${dev} — 소환진에서 철화 미사일 넷을 부른다`, H * 0.87, 6, "#ffcf9a");
  } else centerText(g, "손바닥의 소환진이 다시 한 번 달아올랐다.", H * 0.78, 8, "#fff4e0");
  g.restore();
}
function centerText(g, text, y, px, col = "#fff") {
  g.save();
  g.font = `bold ${px}px ${FONT}`;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 2.5; g.strokeStyle = "rgba(0,0,0,0.85)"; g.lineJoin = "round";
  g.strokeText(text, W / 2, y);
  g.fillStyle = col; g.fillText(text, W / 2, y);
  g.restore();
}
function wrap(g, text, maxW) {
  const out = [];
  let line = "";
  for (const word of text.split(" ")) {
    const tryL = line ? line + " " + word : word;
    if (g.measureText(tryL).width > maxW && line) { out.push(line); line = word; } else line = tryL;
  }
  if (line) out.push(line);
  return out;
}
function drawAiSub(g, tf) {
  const x = 4, y = H - 40, s = vo.sub;
  const pulse = clamp(1 - (ev.clock - ev.aiPulse) / 0.4, 0, 1);
  g.save();
  g.globalAlpha = clamp((vo.subUntil - ev.clock) / SUB_FADE, 0, 1); // D-72 fade-out
  // portrait
  g.fillStyle = "rgba(10,8,8,0.8)"; g.beginPath(); g.arc(x + 17, y + 18, 17, 0, TAU); g.fill();
  if (G.gw_ai_portrait) g.drawImage(G.gw_ai_portrait, x + 1, y + 2, 32, 32);
  if (ev.clock < vo.until) { g.globalCompositeOperation = "lighter"; g.fillStyle = `rgba(255,120,30,${0.15 + 0.15 * Math.sin(ev.clock * 18) + pulse * 0.3})`; g.beginPath(); g.arc(x + 17, y + 18, 15, 0, TAU); g.fill(); g.globalCompositeOperation = "source-over"; }
  // box
  const bx = x + 38, bw = W - bx - 6;
  g.font = `7px ${FONT}`;
  const lines = wrap(g, s.ko, bw - 12).slice(0, 2);
  g.font = `5px ${FONT}`;
  const en = wrap(g, s.en, bw - 12)[0] + (wrap(g, s.en, bw - 12).length > 1 ? "…" : "");
  const bh = 12 + lines.length * 9 + 2;
  const by = H - 6 - bh;
  g.fillStyle = "rgba(12,10,10,0.82)"; g.fillRect(bx, by, bw, bh);
  g.fillStyle = "#ff8a2a"; g.fillRect(bx, by, 2, bh);
  g.font = `bold 6.5px ${FONT}`; g.textBaseline = "top"; g.textAlign = "left";
  g.fillStyle = "#ff9a40"; g.fillText("숯", bx + 6, by + 3);
  g.font = `5px ${FONT}`; g.fillStyle = "rgba(200,196,188,0.8)"; g.fillText(en, bx + 18, by + 4);
  g.font = `7px ${FONT}`; g.fillStyle = "#fff";
  lines.forEach((l, i) => g.fillText(l, bx + 6, by + 12 + i * 9));
  g.restore();
}
function drawHud(g) {
  const a = ev.hudA;
  g.save();
  // controls hint for the first seconds of the fight
  if (ev.hint && ev.phase === "fight" && ev.t < 10) {
    g.globalAlpha = clamp(10 - ev.t, 0, 1);
    g.font = `6px ${FONT}`;
    const hintTxt = fightHint(), tw = g.measureText(hintTxt).width + 10;
    g.fillStyle = "rgba(12,10,10,0.7)"; g.fillRect(W / 2 - tw / 2, 214, tw, 10); // GW-19: moved off the heads (it covered the centre mouth at F3), just above Soot's box
    g.fillStyle = "#ffe6c0"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(hintTxt, W / 2, 219.5);
  }
  g.globalAlpha = a;
  // energy (top right, under the top bar)
  const e = clamp(ev.energy, 0, 100), x = 240, y = 24, w = 94;
  g.font = `bold 6px ${FONT}`; g.textAlign = "right"; g.textBaseline = "middle";
  g.fillStyle = "#0c0908"; g.fillText("철화 에너지", x - 3 + 0.5, y + 3.5);
  g.fillStyle = "#ffcf9a"; g.fillText("철화 에너지", x - 3, y + 3);
  g.fillStyle = "#120e0c"; g.fillRect(x - 1, y - 1, w + 2, 8);
  g.fillStyle = "#3a2c28"; g.fillRect(x, y, w, 6);
  const warn = e <= 30 && Math.floor(ev.clock * 4) % 2 === 0;
  g.fillStyle = warn ? "#ffe0a0" : e <= 10 ? "#d23a1a" : "#ff8a2a";
  g.fillRect(x, y, Math.round((w * e) / 100), 6);
  g.fillStyle = "rgba(255,240,200,0.5)"; g.fillRect(x, y, Math.round((w * e) / 100), 1);
  g.textAlign = "left"; g.font = `bold 5px ${FONT}`; g.fillStyle = "#fff"; g.fillText(Math.ceil(e) + "%", x + 2, y + 3.2);
  // the three heads (top left, clear of the beast itself)
  ev.heads && ev.heads.forEach((hd, i) => {
    const cx = 24 + i * 40, cy = 27;
    g.fillStyle = "rgba(12,10,10,0.75)"; g.fillRect(cx - 18, cy - 7, 36, 14);
    g.fillStyle = hd.down ? "#555" : "#e8eef0";
    g.beginPath(); g.arc(cx - 12, cy, 2.5, 0, TAU); g.fill();
    g.fillStyle = "#3a2c28"; g.fillRect(cx - 7, cy + 2, 23, 3);
    g.fillStyle = hd.down ? "#555" : "#c8341c"; g.fillRect(cx - 7, cy + 2, Math.round((23 * hd.hp) / HEAD_HP), 3); // bar = share of the full head HP (D-45)
    g.font = `5px ${FONT}`; g.textAlign = "left"; g.fillStyle = hd.down ? "#777" : "#e2d6ba"; g.fillText(hd.name, cx - 7, cy - 2.5);
    if (hd.down) { g.strokeStyle = "rgba(220,60,40,0.9)"; g.lineWidth = 1; g.beginPath(); g.moveTo(cx - 17, cy + 6); g.lineTo(cx + 17, cy - 6); g.stroke(); g.textAlign = "right"; g.fillStyle = "#ff9a80"; g.fillText("쓰러짐", cx + 16, cy - 2.5); } // 3A.1 HUD: struck through
    if (hd.stun > 0 && !hd.down) { g.textAlign = "right"; g.fillStyle = Math.floor(ev.clock * 6) % 2 ? "#ffd27a" : "#fff4c0"; g.fillText("기절", cx + 16, cy - 2.5); } // D-45-2: stunned by a singijeon volley
  });
  // missile ready marker
  g.font = `5px ${FONT}`; g.textAlign = "right"; g.fillStyle = ev.missileCool > 0 ? "#776" : "#ffd27a";
  g.fillText(ev.missileCool > 0 ? `미사일 ${Math.ceil(ev.missileCool)}` : "미사일 준비", x + w, y + 12);
  { const cc = ev.hero ? ev.hero.chargeCd || 0 : 0; g.fillStyle = cc > 0 ? "#776" : "#ffd27a"; g.fillText(cc > 0 ? `충전 빔 ${Math.ceil(cc)}` : "충전 빔 준비", x + w, y + 19); } // D-76 ①
  g.restore();
  // red edges at 10%
  if (e <= 10 && ev.phase === "fight") {
    const al = 0.3 + 0.14 * Math.sin(ev.clock * 5);
    for (let k = 0; k < 4; k++) {
      g.fillStyle = `rgba(150,22,16,${al * (1 - k / 4)})`;
      const i = k * 3, top = 18 + i;
      g.fillRect(i, top, W - i * 2, 3); g.fillRect(i, H - i - 3, W - i * 2, 3);
      g.fillRect(i, top, 3, H - top - i); g.fillRect(W - i - 3, top, 3, H - top - i);
    }
  }
}
function drawTf(g) {
  const C = ev.t;
  g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
  const cut = CUTS.find((c) => C >= c[0] && C < c[1]) || CUTS[CUTS.length - 1];
  const name = cut[2], im = name && G[name], ct = C - cut[0];
  if (!name) { g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); return; }
  let z = 1, ox = 0, oy = 0, bright = 1;
  if (name === "gw_tf1_call") { z = lerp(1.0, 1.08, ct / 4.2); bright = 1 + (Math.floor(C * 10) % 2 ? 0.08 : -0.08); if (C > 0.6) { ox = rnd(-1, 1); oy = rnd(-1, 1); } }
  if (name === "gw_tf2_parts") z = ct < 0.3 ? lerp(1.15, 1, ct / 0.3) : 1;
  if (name === "gw_tf2b_parts") ox = rnd(-2, 2);
  if (name === "gw_tf3_gauntlet") ox = ct < 0.15 ? (1 - ct / 0.15) * W : 0;
  if (name === "gw_tf4_eyes") bright = C < 11.2 ? 0.25 : 1;
  if (name === "gw_tf5_pose") z = lerp(1.1, 1.0, easeOut(ct / 1.5));
  if (ev.tfShake && ev.clock - ev.tfShake < 0.2) { ox += rnd(-3, 3); oy += rnd(-3, 3); }
  if (name === "gw_tf5_pose" && C > 13.3 && C < 13.8) { ox += rnd(-4, 4); oy += rnd(-4, 4); }
  const ih = 191.33, top = (H - ih) / 2;
  if (im) {
    g.save();
    g.beginPath(); g.rect(0, top, W, ih); g.clip();
    g.translate(W / 2 + ox, H / 2 + oy); g.scale(z, z); g.translate(-W / 2, -H / 2);
    g.drawImage(im, 0, top, W, ih);
    if (bright < 1) { g.fillStyle = `rgba(0,0,0,${1 - bright})`; g.fillRect(0, top, W, ih); }
    if (bright > 1) { g.globalCompositeOperation = "lighter"; g.fillStyle = `rgba(255,150,60,${bright - 1})`; g.fillRect(0, top, W, ih); g.globalCompositeOperation = "source-over"; }
    // eyes light up
    if (name === "gw_tf4_eyes" && C >= 11.2) {
      const k = clamp(1 - (C - 11.2) / 0.6, 0, 1) * 0.8 + 0.2;
      g.globalCompositeOperation = "lighter";
      for (const [ex, ey] of [[0.40, 0.43], [0.61, 0.43]]) {
        const px = ex * W, py = top + ey * ih;
        const gr = g.createRadialGradient(px, py, 0, px, py, 26 * k + 6);
        gr.addColorStop(0, `rgba(255,240,200,${k})`); gr.addColorStop(0.3, `rgba(255,140,40,${0.8 * k})`); gr.addColorStop(1, "rgba(255,80,10,0)");
        g.fillStyle = gr; g.fillRect(px - 40, py - 40, 80, 80);
        g.fillStyle = `rgba(255,200,140,${0.7 * k})`; g.fillRect(px - 90 * k - 10, py - 0.6, 180 * k + 20, 1.2);
      }
      g.globalCompositeOperation = "source-over";
    }
    g.restore();
  }
  // speed lines
  g.save();
  g.beginPath(); g.rect(0, top, W, ih); g.clip();
  g.strokeStyle = "rgba(255,255,255,0.35)";
  const n = 40 + Math.floor(Math.random() * 20), conv = name === "gw_tf2_parts";
  for (let i = 0; i < n; i++) {
    const ang = Math.random() * TAU, r0 = (conv ? 60 : 90) + Math.random() * 60, r1 = r0 + 60 + Math.random() * 140;
    g.lineWidth = 0.5 + Math.random() * 1.2;
    g.beginPath(); g.moveTo(W / 2 + Math.cos(ang) * r0, H / 2 + Math.sin(ang) * r0 * 0.7); g.lineTo(W / 2 + Math.cos(ang) * r1, H / 2 + Math.sin(ang) * r1 * 0.7); g.stroke();
  }
  g.restore();
  // embers
  for (const p of ev.tfParts) {
    g.fillStyle = p.spark ? `rgba(255,230,150,${p.life / p.max})` : `rgba(255,140,40,${p.life / p.max})`;
    g.fillRect(p.x, p.y, p.spark ? 1.5 : 1.2, p.spark ? 1.5 : 1.2);
  }
  // title
  if (C >= 15.0) {
    const k = clamp((C - 15) / 0.3, 0, 1);
    g.save();
    g.translate(W / 2, top + ih * 0.8);
    g.scale(0.6 + 0.4 * easeOut(k), 0.6 + 0.4 * easeOut(k));
    g.globalAlpha = k;
    g.font = `900 30px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle";
    g.shadowColor = "rgba(255,140,40,0.9)"; g.shadowBlur = 14;
    g.lineWidth = 4; g.strokeStyle = "#1a0e08"; g.strokeText("鐵火", -26, 0);
    g.fillStyle = C < 15.5 ? "#fff" : "#fff1d0"; g.fillText("鐵火", -26, 0);
    g.font = `900 16px ${FONT}`;
    g.strokeText("철화", 40, 4); g.fillText("철화", 40, 4);
    g.restore();
  }
  // shout subtitles (in the lower band)
  const alt = ev.shoutAlt;
  if (C >= 0.6 && C < 2.6) centerText(g, alt ? "재여, 나의 강철이 되어라!" : "재가 되어 타올라라! 강철로 일어서라!", H - 15, 9);
  if (C >= 2.9 && C < 4.4) centerText(g, "갑주—점화(點火)!", H - 15, 10, "#ffd9a0");
  // white flashes on cuts
  const fl = (at, d) => at != null && ev.clock - at < d;
  if (fl(ev.cutFlash, 0.035) || fl(ev.tfFlash, 0.15)) { g.fillStyle = "rgba(255,255,250,0.9)"; g.fillRect(0, 0, W, H); }
  if (ev.replay && C < 13.1) {
    g.font = `6px ${FONT}`; g.textAlign = "right"; g.textBaseline = "top"; g.fillStyle = "rgba(255,255,255,0.6)";
    g.fillText(ev.skipHold > 0 ? "건너뛰는 중…" : "공격 길게: 건너뛰기", W - 6, 4);
  }
}

// for console checks
window.__gw = ev;
window.__gwMouth = (i) => (ev.heads ? mouthPos(ev.heads[i]) : null); // console testing: a head's mouth in event screen units (GW-19 measure points)
