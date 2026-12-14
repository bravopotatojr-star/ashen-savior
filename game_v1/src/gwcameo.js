// EV-CM: test_02 cameos at the Gwanghwamun plaza (user: "사물놀이 옆에 test_02 히어로와 빌런들도 구경", "사부님도",
// "다른 히어로랑 빌런은 도망가고", "사부님만 뛰어올라서 공격", "주먹질 살짝"). Low quality bar by user decision: the original's
// simple look, a few frames. El Toro, El Relampago, Ronin and Doctor Niebla watch beside the troupe and run off screen when the
// fight starts (F0.1-1.4); Sifu stays in the front row, arms folded, and in the fight now and then leaps up to a head and throws a
// few light punches - no damage, no effect on the fight (D-45). They come back with the troupe at the victory (W10.5).
// gwevent.js owns the timeline and hands in what it knows (api); this file only moves and draws them.

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const easeOut = (k) => 1 - (1 - clamp(k, 0, 1)) ** 3;

const G = {};
let loading = null;
export function load(markHires) {
  if (loading) return;
  loading = (async () => {
    const man = await (await fetch("assets/img/gw/manifest_cm.json")).json();
    await Promise.all(Object.keys(man).map((name) => new Promise((res) => {
      const im = new Image();
      im.onload = () => { G[name] = markHires(im, man[name].k); res(); };
      im.onerror = () => res();
      im.src = `assets/img/gw/${name}.png`;
    })));
  })().catch(() => {});
}

// world spots beside the troupe semicircle (TC 10.3): two on each side, Sifu in front on the left
const CAST = [
  { id: "toro", x: 8.5, y: 13.4, dir: -1, shout: 0.5, say: "워! 안 돼! 안 돼, 안 돼!", file: "gw_cm_toro", run: 5.5 },
  { id: "rel", x: 7.8, y: 12.6, dir: -1, shout: 1.1, say: "도망쳐! 다들 도망쳐!", file: "gw_cm_rel", run: 7.0 },
  { id: "ronin", x: 13.4, y: 8.5, dir: 1, shout: 1.4, say: "내 싸움 아니다. 실례!", file: "gw_cm_ronin", run: 3.2, calm: true },
  { id: "doc", x: 12.7, y: 7.8, dir: 1, shout: 0.8, say: "흥미롭군! 그리고, 싫어!", file: "gw_cm_doc", run: 5.0, zig: true },
];
const SIFU = { x: 10.6, y: 13.1 };
const LEAP_EVERY = 22, LEAP_FIRST = 9;

const S = { who: [], sifu: null, puffs: [] };
window.__cameo = S; // console testing

export function reset() {
  S.who = CAST.map((c) => ({ ...c, state: "idle", t0: 0, ox: 0, oy: 0, bubble: null }));
  S.sifu = { state: "idle", t0: 0, last: -99, sx: 0, sy: 0, n: 0, bubble: null };
  S.puffs = [];
}
reset();

// api: { ev, play, voiceGain, toScreen, headPos, aliveHead, quiet }
export function tick(api, dt) {
  const ev = api.ev, T = ev.t || 0, now = ev.clock;
  // fight start (user: "愿대Ъ???섑??섎㈃(?꾪닾 ?쒖옉)"): the intro camera never sees the ground, so they watch through it and bolt at
  // F0, where the plaza is in frame. Their shouts are crowd sound (the D-130 duck bus), so Soot's opening line stays on top.
  if (ev.phase === "fight") for (const c of S.who) {
    if (c.state === "idle" && T >= c.shout - 0.4) { c.state = "startle"; c.t0 = now; }
    if (c.state === "startle" && !c.said && T >= c.shout) { c.said = true; api.play(c.file, 0.6 * api.voiceGain, 1); c.bubble = now; }
    if (c.state === "startle" && now - c.t0 > 0.75) { c.state = "run"; c.t0 = now; }
  }
  for (const c of S.who) {
    if (c.state === "run") {
      const k = now - c.t0, sp = c.calm && k < 0.8 ? 1.2 : c.run; // Ronin walks off first, then breaks into a run
      c.ox += c.dir * sp * dt; c.oy -= c.dir * sp * dt;
      if (Math.abs(c.ox) > 14) c.state = "gone";
    }
    if (c.state === "back") {
      const k = clamp((now - c.t0) / 2, 0, 1);
      c.ox = c.dir * (1 - k) * 9; c.oy = -c.dir * (1 - k) * 9;
      if (k >= 1) { c.state = "idle"; c.ox = c.oy = 0; }
    }
  }
  sifuTick(api, dt);
  for (const p of S.puffs) p.t += dt;
  S.puffs = S.puffs.filter((p) => p.t < 0.35);
}

// W10.5: back with the troupe; W13 cheer
export function comeBack(ev) { for (const c of S.who) if (c.state !== "idle") { c.state = "back"; c.t0 = ev.clock; c.said = false; } }
export function cheer(ev) { S.cheerT = ev.clock; }

function sifuTick(api, dt) {
  const ev = api.ev, s = S.sifu, now = ev.clock;
  if (ev.phase !== "fight") { if (s.state !== "idle") { s.state = "idle"; } return; }
  const base = api.toScreen(SIFU.x, SIFU.y);
  const F = ev.t || 0;
  if (s.state === "idle") {
    // a leap only into a quiet moment: no attack on its way, Soot not talking (his shouts would step on her lines)
    if (F > LEAP_FIRST && now - s.last > LEAP_EVERY && !ev.atk && api.quiet()) {
      const hd = api.aliveHead();
      if (hd) { s.state = "go"; s.t0 = now; s.hd = hd; s.n = 0; s.last = now; }
    }
    s.sx = base.x; s.sy = base.y;
    return;
  }
  // D-133 condition: a tell starting while he is up there must not be hidden behind him - he drops at once
  if (ev.atk && (now - s.t0 > 0.55 && now - s.t0 < 1.65)) s.t0 = now - 1.65;
  const k = now - s.t0;
  const hp = api.headPos(s.hd);
  const top = { x: hp.x - 16, y: hp.y + 30 };      // under the chin, beside the head: out of the head's own bite
  if (k < 0.4) { s.state = "go"; s.sx = base.x + 10 * (k / 0.4); s.sy = base.y; }
  else if (k < 0.55) { s.state = "crouch"; }
  else if (k < 1.05) {
    if (s.state !== "leap") { s.state = "leap"; api.play("gw_cm_sifu_kiai", 0.6 * api.voiceGain, 1); api.play("gw_partfly", 0.3); s.bubble = now; s.say = "하아-얍!"; }
    const u = (k - 0.55) / 0.5, x0 = base.x + 10, y0 = base.y;
    s.sx = lerp(x0, top.x, u); s.sy = lerp(y0, top.y, easeOut(u)) - Math.sin(Math.PI * u) * 14;
  } else if (k < 1.65) {
    s.state = "punch"; s.sx = top.x; s.sy = top.y + Math.sin((k - 1.05) * 9) * 1.5;
    // a quick light combo (D-132: genre homage - fast punch-kick-punch-kick, no likeness of anyone): four hits 0.12 s apart
    const due = [1.08, 1.2, 1.32, 1.44].filter((at) => k >= at).length;
    while (s.n < due) {
      s.n++;
      S.puffs.push({ x: hp.x - 4 + Math.random() * 6, y: hp.y + 10 + Math.random() * 6, t: 0 });
      api.play("gw_cm_impact", 0.22, 1.2 + Math.random() * 0.1); // light knuckles, not a missile
      if (s.n === 4) { api.play("gw_cm_sifu_hah", 0.6 * api.voiceGain, 1); s.bubble = now; s.say = "핫!"; }
    }
  } else if (k < 2.1) {
    s.state = "fall"; const u = (k - 1.65) / 0.45;
    s.sx = lerp(top.x, base.x + 10, u); s.sy = lerp(top.y, base.y, u * u);
  } else if (k < 2.55) { s.state = "land"; s.sx = base.x + 10; s.sy = base.y - (k > 2.25 ? Math.abs(Math.sin((k - 2.25) * 11)) * 1.5 : 0); } // lands in stance, light bouncing feet
  else if (k < 3.0) { s.state = "nose"; s.sx = base.x + 10; s.sy = base.y; } // the thumb flicks the nose (D-132, gw_cm_sifu_nose)
  else if (k < 3.4) { s.state = "back"; s.sx = base.x + 10 * (1 - (k - 3.0) / 0.4); s.sy = base.y; }
  else { s.state = "idle"; s.sx = base.x; s.sy = base.y; }
}

function drawSpr(g, name, x, y, flip, dy = 0) {
  const im = G[name];
  if (!im) return;
  const w = im.width, h = im.height;
  g.save();
  if (flip) { g.translate(x, 0); g.scale(-1, 1); g.translate(-x, 0); }
  g.drawImage(im, x - w / 2, y - h + 2 + dy, w, h);
  g.restore();
}

// ground pieces, depth-sorted with the troupe (api.bubble draws a speech bubble)
export function drawables(api) {
  const ev = api.ev, list = [];
  for (const c of S.who) {
    if (c.state === "gone") continue;
    const wx = c.x + c.ox, wy = c.y + c.oy;
    list.push({ depth: wx + wy, draw: (g) => {
      const p = api.toScreen(wx, wy), now = ev.clock;
      let spr = "idle", flip = false, dy = 0;
      if (c.state === "startle") { spr = "startle"; dy = -Math.abs(Math.sin((now - c.t0) * 14)) * 2; }
      else if (c.state === "run" || c.state === "back") { spr = "run"; flip = (c.state === "run" ? c.dir : -c.dir) < 0; dy = -Math.abs(Math.sin(now * 16)) * 2; }
      else if (S.cheerT && now - S.cheerT < 6 && (c.id === "toro" || c.id === "rel")) { spr = "startle"; dy = -Math.abs(Math.sin(now * 6)) * 3; } // arms up at the cheer
      else dy = Math.floor(now / 0.6 + c.x) % 2 ? -0.5 : 0; // standing, a small weight shift
      let x = p.x;
      if (c.zig && c.state === "run") x += Math.sin(now * 12) * 4; // Doctor Niebla's zigzag
      g.fillStyle = "rgba(0,0,0,0.25)"; g.beginPath(); g.ellipse(x, p.y + 1, 6, 2.2, 0, 0, TAU); g.fill();
      drawSpr(g, `gw_cm_${c.id}_${spr}`, x, p.y, flip, dy);
      if (c.bubble != null && now - c.bubble < 1.8) api.bubble(g, x, p.y - 48, c.say);
    } });
  }
  const s = S.sifu;
  if (s && !["leap", "punch", "fall"].includes(s.state)) {
    const base = api.toScreen(SIFU.x, SIFU.y), x = s.state === "idle" ? base.x : s.sx, y = s.state === "idle" ? base.y : s.sy;
    list.push({ depth: SIFU.x + SIFU.y, draw: (g) => {
      const now = ev.clock;
      g.fillStyle = "rgba(0,0,0,0.25)"; g.beginPath(); g.ellipse(x, y + 1, 5, 2, 0, 0, TAU); g.fill();
      if (s.state === "crouch" || s.state === "land") drawSpr(g, "gw_cm_sifu_land", x, y, false);
      else if (s.state === "nose" && G.gw_cm_sifu_nose) drawSpr(g, "gw_cm_sifu_nose", x, y, false);
      else drawSpr(g, "gw_cm_sifu_idle", x, y, s.state === "back", Math.floor(now / 1.4) % 2 ? -0.5 : 0); // arms folded, a slow nod
      if (s.bubble != null && now - s.bubble < 1.2) api.bubble(g, x, y - 44, s.say);
    } });
  }
  return list;
}

// over the beast: Sifu in the air, the punch puffs
export function drawTop(g, api) {
  const s = S.sifu, ev = api.ev;
  if (s && ["leap", "punch", "fall"].includes(s.state)) {
    const name = s.state === "punch" ? "gw_cm_sifu_punch" : "gw_cm_sifu_leap";
    const kick = s.state === "punch" && s.n % 2 === 0 && s.n > 0; // even hits are the kicks (gw_cm_sifu_kick; the tipped-back leap frame only if it failed to load)
    const kf = kick && G.gw_cm_sifu_kick;
    const im = G[name];
    if (im) {
      g.save();
      const jm = kf ? G.gw_cm_sifu_kick : kick && G.gw_cm_sifu_leap ? G.gw_cm_sifu_leap : im;
      if (s.state === "fall") { g.translate(s.sx, s.sy - im.height / 2); g.rotate(-0.4); g.translate(-s.sx, -(s.sy - im.height / 2)); }
      if (kick && !kf) { g.translate(s.sx, s.sy - jm.height / 2); g.rotate(-0.55); g.translate(-s.sx, -(s.sy - jm.height / 2)); }
      g.drawImage(jm, s.sx - jm.width / 2, s.sy - jm.height + 2, jm.width, jm.height);
      g.restore();
    }
    if (s.bubble != null && ev.clock - s.bubble < 1.0) api.bubble(g, s.sx, s.sy - 40, s.say);
  }
  for (const p of S.puffs) {
    const im = G.gw_cm_puff;
    if (!im) continue;
    const k = p.t / 0.35, sc = 0.5 + 0.6 * k;
    g.save(); g.globalAlpha = 1 - k; g.globalCompositeOperation = "lighter";
    g.drawImage(im, p.x - (im.width * sc) / 2, p.y - (im.height * sc) / 2, im.width * sc, im.height * sc);
    g.restore();
  }
}
