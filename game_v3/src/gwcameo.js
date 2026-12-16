// EV-CM (V3): test_02 cameos at the Gwanghwamun plaza - port of V1 gwcameo.js (D-132/D-133/D-135) to the V3 top-down room.
// El Toro and El Relampago watch on the left of the troupe, Ronin and Doctor Niebla on the right; they bolt off the sides when the
// fight starts (F0.1-1.4). Sifu stays in the front row the whole fight and leaps up to a head on his own interval (D-252: his blows
// hurt and the last one stuns). D-254: a young, quick Sifu - step in, flying kick, rapid punches, spin kick, land, thumb to the nose.
// D-256 / D-258: from tier 2 the heroes come back one by one (2 Toro, 3 + Relampago, 4 + Ronin, 5 + Niebla, 6 all) and take
// turns: one hero at a time rushes in from off screen, lands one big hit on a head (damage only, no stun / delay / block - only
// Sifu stuns), and runs off again. All come back at W10.5.
// gwevent.js owns the timeline and hands in what it knows (api); this file only moves and draws them. Pixels are whole (V3).

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const easeOut = (k) => 1 - (1 - clamp(k, 0, 1)) ** 3;

const HEROES = ["toro", "rel", "ronin", "ronin2", "ronin3", "doc"];
const NAMES = HEROES.flatMap((c) => ["idle", "run", "startle", "atk"].map((s) => `gw_cm_${c}_${s}`))
  .concat(["gw_cm_sifu_idle", "gw_cm_sifu_land", "gw_cm_sifu_leap", "gw_cm_sifu_punch", "gw_cm_sifu_kick", "gw_cm_sifu_nose", "gw_cm_puff"]);
// D-254: the young Sifu's pictures (image lane, assets/img/gw/young/); any one missing falls back to the old picture of that pose
const YOUNG = ["idle", "idle2", "step", "land", "leap", "flykick", "punch", "punch2", "spinkick", "kick", "nose"].map((s) => `gw_cm_sifu_${s}`);
const G = {};
let loading = null;
function loadOne(key, src) {
  return new Promise((res) => {
    const im = new Image();
    im.onload = () => { G[key] = im; res(); };
    im.onerror = () => res();
    im.src = src;
  });
}
export function load() {
  if (loading) return;
  loading = Promise.all([...NAMES.map((n) => loadOne(n, `assets/img/gw/${n}.png`)), ...YOUNG.map((n) => loadOne("y:" + n, `assets/img/gw/young/${n}.png`)),
    ...NAMES.filter((n) => /_(atk)$|^gw_cm_ronin[23]_/.test(n)).map((n) => loadOne("h:" + n, `assets/img/gw/young/heroes/${n}.png`)),
    ...["gw_cm_toro_jab", "gw_cm_rel_leap", "gw_cm_doc_scalpel"].map((n) => loadOne("h:" + n, `assets/img/gw/young/heroes/${n}.png`)), loadOne("gw_cm_doc_scalpel", "assets/img/gw/gw_cm_doc_scalpel.png")]); // + round 2 (if there) // D-256/D-258 hit frames + the ronin pair
}
const pic = (...names) => { for (const n of names) { const im = G["y:" + n] || G[n]; if (im) return im; } return null; };

// room tiles: beside the troupe semicircle (troupe x 3.4-6.6, y 6.05-6.45; carts at y 7.65), Sifu in front on the left
const CAST = [
  { id: "toro", x: 2.45, y: 6.25, dir: -1, shout: 0.5, say: "숨차다! 먼저 가라!", file: "gw_cm_toro_flee", back: "gw_cm_toro_back", backSay: "열 세기 전에 돌아왔다!", run: 4.0, join: 2, atkSay: "토로 러시!" },
  { id: "rel", x: 1.95, y: 6.85, dir: -1, shout: 1.1, say: "렐람파고, 퇴장합니다!", file: "gw_cm_rel_flee", back: "gw_cm_rel_back", backSay: "렐람파고가 돌아왔다!", run: 5.0, join: 3, atkSay: "번개 파워밤!" },
  { id: "ronin", x: 7.55, y: 6.25, dir: 1, shout: 1.4, say: "길은 여기서 갈린다.", file: "gw_cm_ronin_flee", back: "gw_cm_ronin_back", backSay: "…돌아왔다.", backVol: 1.3, run: 2.6, calm: true, join: 4, atkSay: "삼연거합!", atkAlt: [["gw_cm_ronin_atk", "삼연거합!", 0.8], ["gw_cm_ronin_atk2", "일도양단!", 0.8], ["gw_cm_ronin_atk3", "각오해라!", 1.0]] },
  // D-258 (user 「로닌은 3인 1조」): two more ronin stand with him, flee and come back with him, and share his one turn
  { id: "ronin2", base: "ronin", lead: "ronin", m: 1, x: 7.95, y: 6.5, dir: 1, shout: 1.5, run: 2.7, calm: true, join: 4 },
  { id: "ronin3", base: "ronin", lead: "ronin", m: 2, x: 7.25, y: 5.95, dir: 1, shout: 1.6, run: 2.5, calm: true, join: 4 },
  { id: "doc", x: 8.05, y: 6.85, dir: 1, shout: 0.8, say: "안개와 함께 실례하지.", file: "gw_cm_doc_flee", back: "gw_cm_doc_back", backSay: "의사가 다시 왕진 왔네.", run: 3.8, zig: true, join: 5, atkSay: "진홍의 수술!", throw: true },
];
const SIFU = { x: 2.75, y: 7.15 };
// D-252 (user): Sifu helps and grows with the tier - leaps every 22/20/17/15/12/10 s, his four blows hurt (2 each x the
// tier multiplier 1.1^(tier-1): 8 a combo at tier 1, about 12.9 at tier 6), and the last one stuns that head 1.5 s at tier 1
// up to 3.0 s at tier 6 (the shared stun rules: no stun on a stunned or immune head, so no chain-lock)
const LEAP_BY_TIER = [22, 20, 17, 15, 12, 10], LEAP_FIRST = 9, SIFU_HIT = 2;
const leapEvery = (t) => LEAP_BY_TIER[Math.max(1, Math.min(6, t)) - 1];
const stunFor = (t) => 1.5 + 0.3 * (Math.max(1, Math.min(6, t)) - 1);
// D-258: a hero's one big hit = 10 x the tier multiplier (a little over Sifu's four-blow 8); each hero again 24 s after its own
// last turn; one hero on screen at a time, the next at least 3 s after the last one left, none during a tell; first turn F12
const HERO_HIT = 10, HERO_EVERY = 24, HERO_GAP = 3, HERO_FIRST = 12;

const S = { who: [], sifu: null, puffs: [] };
let fleeN = 0;
window.__cameo = S; // console testing

export function reset() {
  S.who = CAST.map((c, i) => ({ ...c, state: "idle", t0: 0, ox: 0, said: false, last: -99 + i, hits: 0 }));
  S.sifu = { state: "idle", t0: 0, last: -99, sx: 0, sy: 0, n: 0 };
  S.puffs = []; S.cheerT = null; S.dealt = 0; S.log = []; S.heroLog = []; S.turnLog = []; S.turn = { on: null, lastEnd: -99 }; S.voiceUntil = 0; S.voiceLog = [];
  const fl = CAST.filter((c) => c.file); S.fleeVoice = fl[(fleeN++) % fl.length].id;
}
reset();

// api: { ev, play(name, vol, rate), voiceGain, toSx, toSy, bubble(text, x, y, dur), headPos(i), aliveHead() -> i, alive() -> [i],
//        quiet(), tier(), atkMul(), hurt(i, dmg), stun(i, dur), cheer() }
export function tick(api, dt) {
  const ev = api.ev, now = ev.clock, F = ev.F || 0;
  // fight start: they bolt at F0, where the plaza is in frame; their shouts are crowd sound (the D-130 duck bus), under Soot
  if (ev.phase === "fight" && !ev.pre) for (const c of S.who) {
    if (c.state === "idle" && F >= c.shout - 0.4) { c.state = "startle"; c.t0 = now; }
    if (c.state === "startle" && !c.said && F >= c.shout) {
      c.said = true; if (c.file && c.id === S.fleeVoice) heroVoice(api, c.file, 0.6 * api.voiceGain); // one flee line a fight, in turn fight by fight (the others: bubbles)
      if (c.say) api.bubble(c.say, api.toSx(c.x + c.ox), api.toSy(c.y) - 40, 1.8);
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
      if (c.sayBack && now - c.t0 > 0.6) { c.sayBack = false; heroVoice(api, c.back, Math.min(1, 0.6 * (c.backVol || 1) * api.voiceGain)); api.bubble(c.backSay, api.toSx(c.x + c.ox), api.toSy(c.y) - 40, 2.2); }
      const k = clamp((now - c.t0) / 2, 0, 1);
      c.ox = c.dir * (1 - k) * 4;
      if (k >= 1) { c.state = "idle"; c.ox = 0; }
    }
  }
  heroTurns(api);
  for (const c of S.who) if (c.state === "strike") heroTick(api, c);
  sifuTick(api);
  for (const p of S.puffs) p.t += dt;
  S.puffs = S.puffs.filter((p) => p.t < 0.35);
}

// D-262 (council D-270 advice): one hero voice at a time - a flee/back line is skipped (the bubble stays) while another hero
// voice is still playing; a turn shout always plays (turns are >= 3 s apart) and holds the line for its length
const VOICE_LEN = { gw_cm_toro_atk: 1.04, gw_cm_toro_flee: 2.16, gw_cm_toro_back: 1.66, gw_cm_rel_atk: 1.61, gw_cm_rel_flee: 3.19, gw_cm_rel_back: 1.99,
  gw_cm_doc_atk: 2.23, gw_cm_doc_flee: 2.47, gw_cm_doc_back: 3.41, gw_cm_ronin_atk: 1.59, gw_cm_ronin_atk2: 3.11, gw_cm_ronin_atk3: 1.13,
  gw_cm_ronin_flee: 1.76, gw_cm_ronin_back: 1.08 };
function heroVoice(api, name, vol, always) {
  const now = api.ev.clock;
  if (!always && now < (S.voiceUntil || 0)) { (S.voiceLog = S.voiceLog || []).push({ name, skipped: true, t: +now.toFixed(2) }); return; }
  api.play(name, vol, 1);
  S.voiceUntil = Math.max(S.voiceUntil || 0, now + (VOICE_LEN[name] || 2));
  (S.voiceLog = S.voiceLog || []).push({ name, t: +now.toFixed(2) });
}

// W10.5: back with the troupe; W13 cheer
export function comeBack(ev) {
  for (const c of S.who) if (c.state !== "idle") { c.state = "back"; c.t0 = ev.clock; c.said = false; c.sayBack = false; }
  S.turn.on = null;
  const back = S.who.filter((c) => c.state === "back" && c.back); // D-262: one of them says his back line, in turn win by win
  if (back.length) back[(S.backN = (S.backN || 0) + 1) % back.length].sayBack = true;
}
export function cheer(ev) { S.cheerT = ev.clock; }

// a head for a newcomer: alive, not the one another helper is on, nearest the side it comes from
function pickHead(api, fromX, not) {
  const list = (api.alive ? api.alive() : [api.aliveHead()]).filter((i) => i != null);
  if (!list.length) return null;
  const free = list.filter((i) => i !== not);
  const pool = free.length ? free : list;
  let best = pool[0], bd = 1e9;
  for (const i of pool) { const d = Math.abs(api.headPos(i).x - fromX); if (d < bd) { bd = d; best = i; } }
  return best;
}
const sifuHead = () => (S.sifu && S.sifu.state !== "idle" ? S.sifu.hd : null);
const heroHead = () => (S.turn.on ? S.turn.on.hd : null);

// D-258: the heroes' turn queue - one on screen; fair: of the heroes whose time has come, the one waiting longest goes first.
// The ronin trio is one turn: the three rush in together (0.12 s apart) and slash one after another, a third of a big hit each.
function heroTurns(api) {
  const ev = api.ev, now = ev.clock, F = ev.F || 0, tier = api.tier ? api.tier() : 1;
  if (ev.phase !== "fight" || ev.pre || S.turn.on || F < HERO_FIRST || ev.atk || now - S.turn.lastEnd < HERO_GAP) return;
  let pick = null;
  for (const c of S.who) {
    if (c.lead || tier < c.join || c.state !== "gone" || now - c.last < HERO_EVERY) continue;
    if (!pick || c.last < pick.last) pick = c;
  }
  if (!pick) return;
  const crew = [pick, ...S.who.filter((o) => o.lead === pick.id && o.state === "gone")];
  const off = api.toSx(pick.x) + pick.dir * 150; // off the edge of the view on its own side
  const hd = pickHead(api, off, sifuHead());
  if (hd == null) return;
  crew.forEach((c, j) => { c.state = "strike"; c.t0 = now + j * 0.12; c.last = now; c.hd = hd; c.hit = false; c.n = 0; c.fr = null; c.knives = null; c.offX = off + c.dir * j * 10; c.share = 1 / crew.length; c.m = j; });
  S.turn.on = pick; S.turn.crew = crew.length;
  (S.turnLog = S.turnLog || []).push({ id: pick.id, crew: crew.length, F: +F.toFixed(2), hd, gapAfterLast: +(now - S.turn.lastEnd).toFixed(2) });
  pick.turns = (pick.turns || 0) + 1;
  const alt = pick.atkAlt && pick.atkAlt[(pick.turns - 1) % pick.atkAlt.length]; // the ronin: 三連居合, 一刀両断, 覚悟, in turn
  api.bubble(alt ? alt[1] : pick.atkSay, api.toSx(pick.x), api.toSy(pick.y) - 40, 1.6);
  heroVoice(api, alt ? alt[0] : `gw_cm_${pick.id}_atk`, Math.min(1, (alt ? alt[2] : 0.6) * api.voiceGain), true); // D-262: the hero's own-language shout (the calm ronin louder; his atk3 a further +2.5 dB)
}
// D-256 (user, the original troupe): each hero's own big hit, the same total (split over the blows)
//  Toro the boxer: jab, jab, uppercut / Relampago the wrestler: a high leap and a body slam onto the head (a small shake) /
//  the ronin: one slash each / Doctor Niebla: thrown scalpels (throwTick)
const STYLE = {
  toro: { hits: [0.9, 1.05, 1.2], frames: ["jab", "jab", "atk"], end: 1.35 },
  rel: { hits: [0.9], frames: ["atk"], end: 1.15, slam: true },
};
const STYLE_ONE = { hits: [0.9], frames: ["atk"], end: 1.15 };
// rush in (0.45 s) - jump (0.4) - the blows - drop (0.4) - run off (0.8)
function heroTick(api, c) {
  if (c.throw) return throwTick(api, c);
  const ev = api.ev, now = ev.clock, st = STYLE[c.base || c.id] || STYLE_ONE;
  // a tell starting while it is up there must not be hidden: it drops at once, without the hit
  if (ev.atk && now - c.t0 > 0.45 && now - c.t0 < 0.9 && !c.n) c.t0 = now - st.end;
  const k = Math.max(0, now - c.t0);
  const hp = api.headPos(c.hd), sp = (c.m || 0) * 7, gx = Math.round(hp.x - c.dir * (12 + sp)), gy = api.toSy(c.y);
  const top = { x: Math.round(hp.x + c.dir * (12 - sp)), y: Math.round(hp.y + 22 - (c.m || 0) * 4) };
  if (k < 0.45) { c.ph = "in"; c.sx = lerp(c.offX, gx, k / 0.45); c.sy = gy; }
  else if (k < 0.85) {
    c.ph = "air"; const u = (k - 0.45) / 0.4; c.sx = lerp(gx, top.x, u);
    if (st.slam) { const hi = top.y - 30; c.sy = u < 0.75 ? lerp(gy, hi, easeOut(u / 0.75)) : lerp(hi, top.y, ((u - 0.75) / 0.25) ** 2); } // up high, then down on it
    else c.sy = lerp(gy, top.y, easeOut(u)) - Math.sin(Math.PI * u) * 8;
  } else if (k < st.end) {
    c.ph = "hit"; c.sx = top.x; c.sy = top.y;
    while (c.n < st.hits.length && k >= st.hits[c.n]) {
      c.n++; c.hit = true; c.hits++;
      const dmg = HERO_HIT * (c.share || 1) / st.hits.length * (api.atkMul ? api.atkMul() : 1);
      if (api.hurt) api.hurt(c.hd, dmg);
      for (let n = 0; n < 3; n++) S.puffs.push({ x: hp.x - 4 + Math.random() * 8, y: hp.y + 6 + Math.random() * 6, t: 0 });
      const last = c.n === st.hits.length;
      api.play("gw_hero_bighit", c.share < 1 ? 0.5 : last ? 0.7 : 0.45, 1 + (c.m || 0) * 0.08 + (last ? 0 : 0.15)); // the jabs lighter, the uppercut full
      if (st.slam && api.shake) api.shake(2, 0.25);
      S.heroLog.push({ id: c.id, F: +(ev.F || 0).toFixed(2), hd: c.hd, dmg: +dmg.toFixed(2), blow: c.n, sifuOn: sifuHead() });
    }
    c.fr = st.frames[Math.max(0, c.n - 1)];
    if (c.n === 1 && st.hits.length === 3) c.sx += c.dir * -1; // the second jab: a small step in
  } else if (k < st.end + 0.4) { c.ph = "fall"; const u = (k - st.end) / 0.4; c.sx = lerp(top.x, gx, u); c.sy = lerp(top.y, gy, u * u); }
  else if (k < st.end + 1.2) { c.ph = "out"; c.sx = lerp(gx, c.offX, (k - st.end - 0.4) / 0.8); c.sy = gy; }
  else {
    c.state = "gone"; c.ph = null; c.ox = c.dir * 4.5;
    if (S.turn.on && --S.turn.crew <= 0) { S.turn.on = null; S.turn.lastEnd = now; } // the turn ends when the last of the crew is off
  }
}

// Doctor Niebla: run in (0.45 s) to a short distance, the throw pose, three scalpels in a small fan reach the head in 0.3 s
// (a third of the big hit each), hold, run off.
const THROW_AT = 0.55, KNIFE_FLY = 0.3, KNIFE_GAP = 0.05;
function throwTick(api, c) {
  const ev = api.ev, now = ev.clock, k = Math.max(0, now - c.t0);
  const hp = api.headPos(c.hd), gy = api.toSy(c.y), gx = Math.round(hp.x + c.dir * 46); // on his own side of the head, facing it
  const end = THROW_AT + 2 * KNIFE_GAP + KNIFE_FLY;
  if (k < 0.45) { c.ph = "in"; c.sx = lerp(c.offX, gx, k / 0.45); c.sy = gy; }
  else if (k < end + 0.25) {
    c.ph = "throw"; c.sx = gx; c.sy = gy;
    if (k >= THROW_AT && !c.knives) c.knives = [-1, 0, 1].map((f, n) => ({ x0: gx - c.dir * 11, y0: gy - 25, t0: c.t0 + THROW_AT + n * KNIFE_GAP, f, hit: false }));
    (c.knives || []).forEach((kn, n) => {
      const u = (now - kn.t0) / KNIFE_FLY;
      if (u < 0) return;
      const tx = hp.x + kn.f * 3, ty = hp.y + 8 + kn.f * 4, v = Math.min(1, u);
      kn.x = lerp(kn.x0, tx, v); kn.y = lerp(kn.y0, ty, v) + kn.f * 7 * Math.sin(Math.PI * v); // the fan opens, then closes on the head
      kn.a = Math.atan2(ty - kn.y0, tx - kn.x0);
      if (u >= 1 && !kn.hit) {
        kn.hit = true; c.hit = true; c.n++; c.hits++;
        const dmg = HERO_HIT * (c.share || 1) / 3 * (api.atkMul ? api.atkMul() : 1);
        if (api.hurt) api.hurt(c.hd, dmg);
        S.puffs.push({ x: tx, y: ty, t: 0 });
        api.play("gw_hero_bighit", 0.45, 1.15 + n * 0.08);
        S.heroLog.push({ id: c.id, F: +(ev.F || 0).toFixed(2), hd: c.hd, dmg: +dmg.toFixed(2), blow: n + 1, sifuOn: sifuHead() });
      }
    });
  } else if (k < end + 1.05) { c.ph = "out"; c.knives = null; c.sx = lerp(gx, c.offX, (k - end - 0.25) / 0.8); c.sy = gy; }
  else {
    c.state = "gone"; c.ph = null; c.knives = null; c.ox = c.dir * 4.5;
    if (S.turn.on && --S.turn.crew <= 0) { S.turn.on = null; S.turn.lastEnd = now; }
  }
}

// D-254: the young Sifu - step in 0.25, crouch 0.1, flying kick 0.45, three quick punches, the spin kick (the stun), drop, land,
// thumb to the nose, back. The four blows and the stun keep the D-252 numbers.
const HITS = [0.82, 0.94, 1.06, 1.32];
function sifuTick(api) {
  const ev = api.ev, s = S.sifu, now = ev.clock;
  const bx = api.toSx(SIFU.x), by = api.toSy(SIFU.y);
  if (ev.phase !== "fight" || ev.pre) { s.state = "idle"; s.sx = bx; s.sy = by; return; }
  const F = ev.F || 0;
  if (s.state === "idle") {
    // a leap only into a quiet moment: no attack on its way, Soot not talking (his shouts would step on her lines)
    if (F > LEAP_FIRST && now - s.last > leapEvery(api.tier ? api.tier() : 1) && !ev.atk && api.quiet()) {
      const i = pickHead(api, bx, heroHead());
      if (i != null) { s.state = "go"; s.t0 = now; s.hd = i; s.n = 0; s.last = now; }
    }
    s.sx = bx; s.sy = by;
    return;
  }
  // D-133 condition: a tell starting while he is up there must not be hidden behind him - he drops at once
  if (ev.atk && (now - s.t0 > 0.35 && now - s.t0 < 1.5)) s.t0 = now - 1.5;
  const k = now - s.t0;
  const hp = api.headPos(s.hd);
  const top = { x: Math.round(hp.x - 14), y: Math.round(hp.y + 24) }; // under the chin, beside the head: out of the head's own bite
  if (k < 0.25) { s.state = "go"; s.sx = bx + 8 * (k / 0.25); s.sy = by; }
  else if (k < 0.35) s.state = "crouch";
  else if (k < 0.8) {
    if (s.state !== "leap") { s.state = "leap"; api.play("gw_cm_sifu_kiai", 0.6 * api.voiceGain, 1); api.play("gw_partfly", 0.3, 1); api.bubble("하앗!", bx + 8, by - 36, 0.9); }
    const u = (k - 0.35) / 0.45;
    s.sx = lerp(bx + 8, top.x, u); s.sy = lerp(by, top.y, easeOut(u)) - Math.sin(Math.PI * u) * 10;
  } else if (k < 1.5) {
    s.state = k < 1.3 ? "punch" : "spin"; s.sx = top.x; s.sy = top.y + Math.round(Math.sin((k - 0.8) * 9));
    const due = HITS.filter((at) => k >= at).length;
    while (s.n < due) {
      s.n++;
      S.puffs.push({ x: hp.x - 3 + Math.random() * 5, y: hp.y + 8 + Math.random() * 5, t: 0 });
      api.play("gw_cm_impact", 0.22, 1.2 + Math.random() * 0.1); // light knuckles, not a missile
      if (api.hurt) { api.hurt(s.hd, SIFU_HIT * api.atkMul()); S.dealt = (S.dealt || 0) + SIFU_HIT * api.atkMul(); }
      if (s.n < 4) api.play("gw_cm_sifu_hit" + s.n, 0.6 * api.voiceGain, 1); // D-255: three short shouts for the quick punches
      else {
        api.play("gw_cm_sifu_hah", 0.6 * api.voiceGain, 1); api.bubble("핫!", top.x, top.y - 32, 0.9);
        if (api.stun) { const ok = api.stun(s.hd, stunFor(api.tier())); (S.log = S.log || []).push({ F: +(ev.F || 0).toFixed(2), hd: s.hd, tier: api.tier(), stun: ok, heroOn: heroHead() }); if (api.cheer) api.cheer(); }
      }
    }
  } else if (k < 1.9) {
    s.state = "fall"; const u = (k - 1.5) / 0.4;
    s.sx = lerp(top.x, bx + 8, u); s.sy = lerp(top.y, by, u * u);
  } else if (k < 2.3) { s.state = "land"; s.sx = bx + 8; s.sy = by - (k > 2.0 ? Math.round(Math.abs(Math.sin((k - 2.0) * 11))) : 0); } // lands in stance, light bouncing feet
  else if (k < 2.75) { if (s.state !== "nose") { s.state = "nose"; api.play("gw_cm_sifu_nose", 0.6 * api.voiceGain, 1); } s.sx = bx + 8; s.sy = by; } // the thumb wipes the nose (D-132)
  else if (k < 3.05) { s.state = "back"; s.sx = Math.round(bx + 8 * (1 - (k - 2.75) / 0.3)); s.sy = by; }
  else { s.state = "idle"; s.sx = bx; s.sy = by; }
}

function drawIm(g, im, x, y, flip, dy = 0) {
  if (!im) return;
  const w = im.width, h = im.height, px = Math.round(x - w / 2), py = Math.round(y - h + 2 + dy);
  g.save();
  if (flip) { g.translate(px + w, py); g.scale(-1, 1); g.drawImage(im, 0, 0); } else g.drawImage(im, px, py);
  g.restore();
}
const hg = (n) => G["h:" + n] || G[n]; // a hero picture: the young/heroes/ one first
function drawSpr(g, name, x, y, flip, dy = 0) { drawIm(g, hg(name) || hg(name.replace(/^gw_cm_ronin[23]_/, "gw_cm_ronin_")), x, y, flip, dy); }
function shadow(g, x, y, w) { g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(Math.round(x - w), Math.round(y), w * 2 + 1, 2); }

// ground pieces, depth-sorted with the troupe and the carts (gwevent.js drawables)
export function drawables(api, list) {
  const ev = api.ev;
  for (const c of S.who) {
    if (c.state === "gone") continue;
    if (c.state === "strike") { // D-258: a hero on its turn - on the ground while running in and off
      if (c.ph === "throw") list.push({ depth: c.y, draw: (g) => { // Doctor Niebla's throw, on the ground, facing the head
        shadow(g, c.sx, c.sy, 5);
        const im = ev.clock - c.t0 >= THROW_AT - 0.12 ? hg("gw_cm_doc_atk") : hg("gw_cm_doc_startle");
        drawIm(g, im || hg("gw_cm_doc_idle"), c.sx, c.sy, c.dir > 0, 0);
      } });
      if (c.ph === "in" || c.ph === "out") list.push({ depth: c.y, draw: (g) => {
        const dy = -Math.round(Math.abs(Math.sin(ev.clock * 18)) * 2);
        shadow(g, c.sx, c.sy, 5);
        drawSpr(g, `gw_cm_${c.id}_run`, c.sx, c.sy, (c.ph === "in" ? -c.dir : c.dir) < 0, dy);
      } });
      continue;
    }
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
  if (s && !["leap", "punch", "spin", "fall"].includes(s.state)) {
    list.push({ depth: SIFU.y, draw: (g) => {
      const now = ev.clock, x = s.sx || api.toSx(SIFU.x), y = s.sy || api.toSy(SIFU.y);
      shadow(g, x, y, 4);
      if (s.state === "go") drawIm(g, pic("gw_cm_sifu_step", "gw_cm_sifu_idle"), x, y, false);
      else if (s.state === "crouch" || s.state === "land") drawIm(g, pic("gw_cm_sifu_land"), x, y, false);
      else if (s.state === "nose") drawIm(g, pic("gw_cm_sifu_nose", "gw_cm_sifu_idle"), x, y, false);
      else { const two = G["y:gw_cm_sifu_idle2"] && Math.floor(now / 0.3) % 2; drawIm(g, two ? G["y:gw_cm_sifu_idle2"] : pic("gw_cm_sifu_idle"), x, y, s.state === "back", two || G["y:gw_cm_sifu_idle2"] ? 0 : Math.floor(now / 1.4) % 2 ? -1 : 0); } // D-254: a light two-frame bounce (old: a slow bob)
    } });
  }
}

// over the beast (gwevent.js drawOverlay, under the attacks): Sifu and a hero in the air, the punch puffs
export function drawTop(g, api) {
  const s = S.sifu;
  if (s && ["leap", "punch", "spin", "fall"].includes(s.state)) {
    let im;
    if (s.state === "leap") im = (api.ev.clock - s.t0) < 0.55 ? pic("gw_cm_sifu_leap") : pic("gw_cm_sifu_flykick", "gw_cm_sifu_kick"); // tucked jump, then the flying kick
    else if (s.state === "punch") im = s.n % 2 ? pic("gw_cm_sifu_punch2", "gw_cm_sifu_punch") : pic("gw_cm_sifu_punch");
    else if (s.state === "spin") im = pic("gw_cm_sifu_spinkick", "gw_cm_sifu_kick");
    else im = pic("gw_cm_sifu_leap");
    if (im) {
      g.save();
      const cx = Math.round(s.sx), cy = Math.round(s.sy - im.height / 2);
      if (s.state === "fall") { g.translate(cx, cy); g.rotate(-0.4); g.translate(-cx, -cy); }
      if (s.state === "spin" && !G["y:gw_cm_sifu_spinkick"]) { g.translate(cx, cy); g.scale(Math.cos(api.ev.clock * 30) < 0 ? -1 : 1, 1); g.translate(-cx, -cy); } // a turn when no spin picture
      g.drawImage(im, Math.round(s.sx - im.width / 2), Math.round(s.sy - im.height + 2));
      g.restore();
    }
  }
  for (const c of S.who) {
    if (c.state !== "strike" || !["air", "hit", "fall"].includes(c.ph)) continue;
    const b = c.base || c.id, im = (c.ph === "hit" && (hg(`gw_cm_${c.id}_${c.fr}`) || hg(`gw_cm_${b}_${c.fr}`) || hg(`gw_cm_${c.id}_atk`) || hg(`gw_cm_${b}_atk`))) || (c.ph === "air" && hg(`gw_cm_${b}_leap`)) || hg(`gw_cm_${c.id}_startle`) || hg(`gw_cm_${b}_startle`);
    if (!im) continue;
    g.save();
    const cx = Math.round(c.sx), cy = Math.round(c.sy - im.height / 2);
    if (c.ph === "fall") { g.translate(cx, cy); g.rotate(0.4 * c.dir); g.translate(-cx, -cy); }
    const flip = c.dir > 0; // faces the head
    const bx = c.sx + (b === "ronin" && im.width >= 40 ? -c.dir * 5.5 : 0); // the round-2 ronin slash frame grew to the right only: keep the body in place
    if (flip) { g.translate(Math.round(bx + im.width / 2), Math.round(c.sy - im.height + 2)); g.scale(-1, 1); g.drawImage(im, 0, 0); }
    else g.drawImage(im, Math.round(bx - im.width / 2), Math.round(c.sy - im.height + 2));
    g.restore();
  }
  for (const c of S.who) { // Doctor Niebla's scalpels in flight
    if (c.state !== "strike" || !c.knives) continue;
    const im = hg("gw_cm_doc_scalpel");
    for (const kn of c.knives) {
      if (kn.hit || kn.x == null || api.ev.clock < kn.t0) continue;
      g.save(); g.translate(Math.round(kn.x), Math.round(kn.y)); g.rotate(kn.a);
      if (im) g.drawImage(im, -Math.round(im.width / 2), -Math.round(im.height / 2));
      else { g.fillStyle = "#e4e9ef"; g.fillRect(-3, -1, 6, 1); g.fillStyle = "#7d8794"; g.fillRect(-3, 0, 3, 1); } // a small steel line until the picture lands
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
