// EV-CM (V3): test_02 cameos at the Gwanghwamun plaza - port of V1 gwcameo.js (D-132/D-133/D-135) to the V3 top-down room.
// El Toro and El Relampago watch on the left of the troupe, Ronin and Doctor Niebla on the right; they bolt off the sides when the
// fight starts (F0.1-1.4). Sifu stays in the front row, arms folded, and in the fight now and then leaps up to a head for a light
// punch-kick-punch-kick (D-252: now it hurts and the last blow stuns, see below; was no damage, D-133), lands in stance and flicks his nose. All come back at W10.5.
// gwevent.js owns the timeline and hands in what it knows (api); this file only moves and draws them. Pixels are whole (V3).

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const easeOut = (k) => 1 - (1 - clamp(k, 0, 1)) ** 3;

const NAMES = ["toro", "rel", "ronin", "doc"].flatMap((c) => ["idle", "run", "startle"].map((s) => `gw_cm_${c}_${s}`))
  .concat(["gw_cm_sifu_idle", "gw_cm_sifu_land", "gw_cm_sifu_leap", "gw_cm_sifu_punch", "gw_cm_sifu_kick", "gw_cm_sifu_nose", "gw_cm_puff"]);
const G = {};
let loading = null;
export function load() {
  if (loading) return;
  loading = Promise.all(NAMES.map((name) => new Promise((res) => {
    const im = new Image();
    im.onload = () => { G[name] = im; res(); };
    im.onerror = () => res();
    im.src = `assets/img/gw/${name}.png`;
  })));
}

// room tiles: beside the troupe semicircle (troupe x 3.4-6.6, y 6.05-6.45; carts at y 7.65), Sifu in front on the left
const CAST = [
  { id: "toro", x: 2.45, y: 6.25, dir: -1, shout: 0.5, say: "워! 안 돼! 안 돼, 안 돼!", file: "gw_cm_toro", run: 4.0 },
  { id: "rel", x: 1.95, y: 6.85, dir: -1, shout: 1.1, say: "도망쳐! 다들 도망쳐!", file: "gw_cm_rel", run: 5.0 },
  { id: "ronin", x: 7.55, y: 6.25, dir: 1, shout: 1.4, say: "내 싸움 아니다. 실례!", file: "gw_cm_ronin", run: 2.6, calm: true },
  { id: "doc", x: 8.05, y: 6.85, dir: 1, shout: 0.8, say: "흥미롭군! 그리고, 싫어!", file: "gw_cm_doc", run: 3.8, zig: true },
];
const SIFU = { x: 2.75, y: 7.15 };
// D-252 (user): Sifu helps and grows with the tier - leaps every 22/20/17/15/12/10 s, his four blows hurt (2 each x the
// tier multiplier 1.1^(tier-1): 8 a combo at tier 1, about 12.9 at tier 6), and the last one stuns that head 1.5 s at tier 1
// up to 3.0 s at tier 6 (the shared stun rules: no stun on a stunned or immune head, so no chain-lock)
const LEAP_BY_TIER = [22, 20, 17, 15, 12, 10], LEAP_FIRST = 9, SIFU_HIT = 2;
const leapEvery = (t) => LEAP_BY_TIER[Math.max(1, Math.min(6, t)) - 1];
const stunFor = (t) => 1.5 + 0.3 * (Math.max(1, Math.min(6, t)) - 1);

const S = { who: [], sifu: null, puffs: [] };
window.__cameo = S; // console testing

export function reset() {
  S.who = CAST.map((c) => ({ ...c, state: "idle", t0: 0, ox: 0, said: false }));
  S.sifu = { state: "idle", t0: 0, last: -99, sx: 0, sy: 0, n: 0 };
  S.puffs = []; S.cheerT = null; S.dealt = 0; S.log = [];
}
reset();

// api: { ev, play(name, vol, rate), voiceGain, toSx, toSy, bubble(text, x, y, dur), headPos(i), aliveHead() -> i, quiet() }
export function tick(api, dt) {
  const ev = api.ev, now = ev.clock, F = ev.F || 0;
  // fight start: they bolt at F0, where the plaza is in frame; their shouts are crowd sound (the D-130 duck bus), under Soot
  if (ev.phase === "fight" && !ev.pre) for (const c of S.who) {
    if (c.state === "idle" && F >= c.shout - 0.4) { c.state = "startle"; c.t0 = now; }
    if (c.state === "startle" && !c.said && F >= c.shout) {
      c.said = true; api.play(c.file, 0.6 * api.voiceGain, 1);
      api.bubble(c.say, api.toSx(c.x + c.ox), api.toSy(c.y) - 40, 1.8);
    }
    if (c.state === "startle" && now - c.t0 > 0.75) { c.state = "run"; c.t0 = now; }
  }
  for (const c of S.who) {
    if (c.state === "run") {
      const k = now - c.t0, sp = c.calm && k < 0.8 ? 1.0 : c.run; // Ronin walks off first, then breaks into a run
      c.ox += c.dir * sp * dt;
      if (Math.abs(c.ox) > 4) c.state = "gone";
    }
    if (c.state === "back") {
      const k = clamp((now - c.t0) / 2, 0, 1);
      c.ox = c.dir * (1 - k) * 4;
      if (k >= 1) { c.state = "idle"; c.ox = 0; }
    }
  }
  sifuTick(api);
  for (const p of S.puffs) p.t += dt;
  S.puffs = S.puffs.filter((p) => p.t < 0.35);
}

// W10.5: back with the troupe; W13 cheer
export function comeBack(ev) { for (const c of S.who) if (c.state !== "idle") { c.state = "back"; c.t0 = ev.clock; c.said = false; } }
export function cheer(ev) { S.cheerT = ev.clock; }

function sifuTick(api) {
  const ev = api.ev, s = S.sifu, now = ev.clock;
  const bx = api.toSx(SIFU.x), by = api.toSy(SIFU.y);
  if (ev.phase !== "fight" || ev.pre) { s.state = "idle"; s.sx = bx; s.sy = by; return; }
  const F = ev.F || 0;
  if (s.state === "idle") {
    // a leap only into a quiet moment: no attack on its way, Soot not talking (his shouts would step on her lines)
    if (F > LEAP_FIRST && now - s.last > leapEvery(api.tier ? api.tier() : 1) && !ev.atk && api.quiet()) {
      const i = api.aliveHead();
      if (i != null) { s.state = "go"; s.t0 = now; s.hd = i; s.n = 0; s.last = now; }
    }
    s.sx = bx; s.sy = by;
    return;
  }
  // D-133 condition: a tell starting while he is up there must not be hidden behind him - he drops at once
  if (ev.atk && (now - s.t0 > 0.55 && now - s.t0 < 1.65)) s.t0 = now - 1.65;
  const k = now - s.t0;
  const hp = api.headPos(s.hd);
  const top = { x: Math.round(hp.x - 14), y: Math.round(hp.y + 24) }; // under the chin, beside the head: out of the head's own bite
  if (k < 0.4) { s.state = "go"; s.sx = bx + 8 * (k / 0.4); s.sy = by; }
  else if (k < 0.55) s.state = "crouch";
  else if (k < 1.05) {
    if (s.state !== "leap") { s.state = "leap"; api.play("gw_cm_sifu_kiai", 0.6 * api.voiceGain, 1); api.play("gw_partfly", 0.3, 1); api.bubble("하아-얍!", bx + 8, by - 36, 1.0); }
    const u = (k - 0.55) / 0.5;
    s.sx = lerp(bx + 8, top.x, u); s.sy = lerp(by, top.y, easeOut(u)) - Math.sin(Math.PI * u) * 10;
  } else if (k < 1.65) {
    s.state = "punch"; s.sx = top.x; s.sy = top.y + Math.round(Math.sin((k - 1.05) * 9));
    // a quick light combo (D-132: genre homage - punch, kick, punch, kick; no likeness of anyone): four hits 0.12 s apart
    const due = [1.08, 1.2, 1.32, 1.44].filter((at) => k >= at).length;
    while (s.n < due) {
      s.n++;
      S.puffs.push({ x: hp.x - 3 + Math.random() * 5, y: hp.y + 8 + Math.random() * 5, t: 0 });
      api.play("gw_cm_impact", 0.22, 1.2 + Math.random() * 0.1); // light knuckles, not a missile
      if (api.hurt) { api.hurt(s.hd, SIFU_HIT * api.atkMul()); S.dealt = (S.dealt || 0) + SIFU_HIT * api.atkMul(); }
      if (s.n === 4) {
        api.play("gw_cm_sifu_hah", 0.6 * api.voiceGain, 1); api.bubble("핫!", top.x, top.y - 32, 0.9);
        if (api.stun) { const ok = api.stun(s.hd, stunFor(api.tier())); (S.log = S.log || []).push({ F: +(ev.F || 0).toFixed(2), hd: s.hd, tier: api.tier(), stun: ok }); if (api.cheer) api.cheer(); }
      }
    }
  } else if (k < 2.1) {
    s.state = "fall"; const u = (k - 1.65) / 0.45;
    s.sx = lerp(top.x, bx + 8, u); s.sy = lerp(top.y, by, u * u);
  } else if (k < 2.55) { s.state = "land"; s.sx = bx + 8; s.sy = by - (k > 2.25 ? Math.round(Math.abs(Math.sin((k - 2.25) * 11))) : 0); } // lands in stance, light bouncing feet
  else if (k < 3.0) { s.state = "nose"; s.sx = bx + 8; s.sy = by; } // the thumb flicks the nose (D-132)
  else if (k < 3.4) { s.state = "back"; s.sx = Math.round(bx + 8 * (1 - (k - 3.0) / 0.4)); s.sy = by; }
  else { s.state = "idle"; s.sx = bx; s.sy = by; }
}

function drawSpr(g, name, x, y, flip, dy = 0) {
  const im = G[name];
  if (!im) return;
  const w = im.width, h = im.height, px = Math.round(x - w / 2), py = Math.round(y - h + 2 + dy);
  g.save();
  if (flip) { g.translate(px + w, py); g.scale(-1, 1); g.drawImage(im, 0, 0); } else g.drawImage(im, px, py);
  g.restore();
}
function shadow(g, x, y, w) { g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(Math.round(x - w), Math.round(y), w * 2 + 1, 2); }

// ground pieces, depth-sorted with the troupe and the carts (gwevent.js drawables)
export function drawables(api, list) {
  const ev = api.ev;
  for (const c of S.who) {
    if (c.state === "gone") continue;
    const wx = c.x + c.ox, wy = c.y;
    list.push({ depth: wy, draw: (g) => {
      const now = ev.clock;
      let spr = "idle", flip = c.dir > 0, dy = 0; // they face the troupe
      if (c.state === "startle") dy = -Math.round(Math.abs(Math.sin((now - c.t0) * 14)) * 2), spr = "startle";
      else if (c.state === "run" || c.state === "back") { spr = "run"; flip = (c.state === "run" ? c.dir : -c.dir) < 0; dy = -Math.round(Math.abs(Math.sin(now * 16)) * 2); }
      else if (S.cheerT != null && now - S.cheerT < 6 && (c.id === "toro" || c.id === "rel")) { spr = "startle"; dy = -Math.round(Math.abs(Math.sin(now * 6)) * 3); } // arms up at the cheer
      else dy = Math.floor(now / 0.6 + c.x) % 2 ? -1 : 0; // standing, a small weight shift
      let x = api.toSx(wx);
      if (c.zig && c.state === "run") x += Math.round(Math.sin(now * 12) * 3); // Doctor Niebla's zigzag
      const y = api.toSy(wy);
      shadow(g, x, y, 5);
      drawSpr(g, `gw_cm_${c.id}_${spr}`, x, y, flip, dy);
    } });
  }
  const s = S.sifu;
  if (s && !["leap", "punch", "fall"].includes(s.state)) {
    list.push({ depth: SIFU.y, draw: (g) => {
      const now = ev.clock, x = s.sx || api.toSx(SIFU.x), y = s.sy || api.toSy(SIFU.y);
      shadow(g, x, y, 4);
      if (s.state === "crouch" || s.state === "land") drawSpr(g, "gw_cm_sifu_land", x, y, false);
      else if (s.state === "nose" && G.gw_cm_sifu_nose) drawSpr(g, "gw_cm_sifu_nose", x, y, false);
      else drawSpr(g, "gw_cm_sifu_idle", x, y, s.state === "back", Math.floor(now / 1.4) % 2 ? -1 : 0); // arms folded, a slow nod
    } });
  }
}

// over the beast (gwevent.js drawOverlay, under the attacks): Sifu in the air, the punch puffs
export function drawTop(g, api) {
  const s = S.sifu;
  if (s && ["leap", "punch", "fall"].includes(s.state)) {
    const kick = s.state === "punch" && s.n > 0 && s.n % 2 === 0; // even hits are the kicks (gw_cm_sifu_kick)
    const name = kick && G.gw_cm_sifu_kick ? "gw_cm_sifu_kick" : s.state === "punch" ? "gw_cm_sifu_punch" : "gw_cm_sifu_leap";
    const im = G[name];
    if (im) {
      g.save();
      if (s.state === "fall") { const cx = Math.round(s.sx), cy = Math.round(s.sy - im.height / 2); g.translate(cx, cy); g.rotate(-0.4); g.translate(-cx, -cy); }
      g.drawImage(im, Math.round(s.sx - im.width / 2), Math.round(s.sy - im.height + 2));
      g.restore();
    }
  }
  for (const p of S.puffs) {
    const im = G.gw_cm_puff;
    if (!im) continue;
    const k = p.t / 0.35, sc = 0.5 + 0.6 * k, w = Math.round(im.width * sc), h = Math.round(im.height * sc);
    g.save(); g.globalAlpha = 1 - k; g.globalCompositeOperation = "lighter";
    g.drawImage(im, Math.round(p.x - w / 2), Math.round(p.y - h / 2), w, h);
    g.restore();
  }
}
