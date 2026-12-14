// EV-CM (V2, D-153 ⑤): the test_02 cameos at the Gwanghwamun plaza in 3D - the V1 pictures (gw_cm_*.png) as ground-anchored
// billboards (THREE.Sprite, centre (0.5, 0), 1.7 m tall, colour x0.8 so they never outshine the plaza light; they fade from
// 4.0 m to 2.5 m from the camera and hide inside it). Same rules as V1/V3 (D-132/D-133/D-135, low bar D-147): El Toro and
// El Relampago stand left of the troupe, Ronin and Doctor Niebla right; they bolt off the sides at the fight start (F0.1-1.4).
// Sifu stays in the front row, arms folded; in the fight, after F9 and then every 22 s, only into a quiet moment with no attack
// coming, he leaps up to a head for a light punch-kick-punch-kick (no damage, D-45 / D-06), drops at once if a tell starts while
// he is up, lands in stance and flicks his nose. All come back at W10.5 and cheer at W13. gwevent.js owns the timeline.
import { THREE, R } from "./core.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const easeOut = (k) => 1 - (1 - clamp(k, 0, 1)) ** 3;
const NAMES = ["toro", "rel", "ronin", "doc"].flatMap((c) => ["idle", "run", "startle"].map((s) => `gw_cm_${c}_${s}`))
  .concat(["gw_cm_sifu_idle", "gw_cm_sifu_land", "gw_cm_sifu_leap", "gw_cm_sifu_punch", "gw_cm_sifu_kick", "gw_cm_sifu_nose", "gw_cm_puff"]);
const TEX = {}, FLIP = {};
let loaded = false;
export function load() {
  if (loaded) return; loaded = true;
  const ld = new THREE.TextureLoader();
  for (const n of NAMES) ld.load(`assets/img/gw/${n}.png`, (t) => {
    t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearFilter; TEX[n] = t;
    const f = t.clone(); f.wrapS = THREE.RepeatWrapping; f.repeat.x = -1; f.offset.x = 1; f.needsUpdate = true; FLIP[n] = f;
  });
}

// plaza-local metres (the troupe is at x -3.6..3.6, z -8.4..-10.3 and faces +z)
const CAST = [
  { id: "toro", x: -4.7, z: -8.9, dir: -1, shout: 0.5, say: "워! 안 돼! 안 돼, 안 돼!", file: "gw_cm_toro", run: 6.0 },
  { id: "rel", x: -5.5, z: -7.4, dir: -1, shout: 1.1, say: "도망쳐! 다들 도망쳐!", file: "gw_cm_rel", run: 7.5 },
  { id: "ronin", x: 4.7, z: -8.9, dir: 1, shout: 1.4, say: "내 싸움 아니다. 실례!", file: "gw_cm_ronin", run: 4.0, calm: true },
  { id: "doc", x: 5.5, z: -7.4, dir: 1, shout: 0.8, say: "흥미롭군! 그리고, 싫어!", file: "gw_cm_doc", run: 5.7, zig: true },
];
const SIFU = { x: -3.4, z: -5.4 };
const LEAP_EVERY = 22, LEAP_FIRST = 9, H = 1.7, GONE = 14;

const S = { who: [], sifu: null, puffs: [], spr: {}, built: false };
window.__cameo = S; // console testing
export function reset() {
  S.who = CAST.map((c) => ({ ...c, state: "idle", t0: 0, ox: 0, said: false }));
  S.sifu = { state: "idle", t0: 0, last: -99, n: 0, pos: new THREE.Vector3() };
  S.puffs = []; S.cheerT = null; S.leaps = [];
}
reset();
function sprite() {
  const m = new THREE.SpriteMaterial({ color: 0xcccccc, transparent: true, depthWrite: false, alphaTest: 0.05 });
  const s = new THREE.Sprite(m); s.center.set(0.5, 0); s.visible = false; R.scene.add(s); return s;
}
function build() {
  if (S.built) return; S.built = true;
  for (const c of CAST) S.spr[c.id] = sprite();
  S.spr.sifu = sprite();
  S.spr.puffs = Array.from({ length: 4 }, () => sprite());
}
const _v = new THREE.Vector3();
// name: picture, p: world feet point, flip: face the other way, lift: m above the feet
function place(s, name, p, flip = false, lift = 0, h = H) {
  const t = (flip ? FLIP : TEX)[name];
  if (!t) { s.visible = false; return; }
  if (s.material.map !== t) { s.material.map = t; s.material.needsUpdate = true; }
  const img = t.image, asp = img && img.height ? img.width / img.height : 0.6;
  s.position.set(p.x, p.y + lift, p.z); s.scale.set(h * asp, h, 1);
  const d = R.camera.position.distanceTo(_v.set(p.x, p.y + lift + h * 0.5, p.z));
  const a = clamp((d - 2.5) / 1.5, 0, 1); // D-153 ⑤: fade 4.0 -> 2.5 m, hidden inside
  s.material.opacity = a; s.visible = a > 0.01;
}

// api: { E, fight, pre, F, clock, play(name, vol, rate), voiceGain, bubble(text, getPos, secs), L(x, y, z, v), ground(x, z),
//        headPos(i, v), aliveHead() -> i | null, quiet(), atk, show }
export function tick(api, dt) {
  build();
  const now = api.clock, F = api.F || 0;
  if (api.fight && !api.pre) for (const c of S.who) {
    if (c.state === "idle" && F >= c.shout - 0.4) { c.state = "startle"; c.t0 = now; }
    if (c.state === "startle" && !c.said && F >= c.shout) {
      c.said = true; api.play(c.file, 0.6 * api.voiceGain, 1);
      const cc = c; api.bubble(c.say, () => api.L(cc.x + cc.ox, api.groundL(cc.x + cc.ox, cc.z) + 2.3, cc.z, new THREE.Vector3()), 1.8);
    }
    if (c.state === "startle" && now - c.t0 > 0.75) { c.state = "run"; c.t0 = now; }
  }
  for (const c of S.who) {
    if (c.state === "run") {
      const k = now - c.t0, sp = c.calm && k < 0.8 ? 1.5 : c.run; // Ronin walks off first, then breaks into a run
      c.ox += c.dir * sp * dt;
      if (Math.abs(c.ox) > GONE) c.state = "gone";
    }
    if (c.state === "back") {
      const k = clamp((now - c.t0) / 2, 0, 1);
      c.ox = c.dir * (1 - k) * GONE;
      if (k >= 1) { c.state = "idle"; c.ox = 0; }
    }
  }
  sifuTick(api);
  for (const p of S.puffs) p.t += dt;
  S.puffs = S.puffs.filter((p) => p.t < 0.35);
  draw(api);
}
export function comeBack(api) { for (const c of S.who) if (c.state !== "idle") { c.state = "back"; c.t0 = api.clock; c.said = false; } }
export function cheer(api) { S.cheerT = api.clock; }
export function hide() { if (!S.built) return; for (const c of CAST) S.spr[c.id].visible = false; S.spr.sifu.visible = false; for (const p of S.spr.puffs) p.visible = false; }

const _h = new THREE.Vector3(), _b = new THREE.Vector3(), _t = new THREE.Vector3();
function sifuTick(api) {
  const s = S.sifu, now = api.clock;
  api.L(SIFU.x, api.groundL(SIFU.x, SIFU.z), SIFU.z, _b);
  if (!api.fight || api.pre) { s.state = "idle"; s.pos.copy(_b); return; }
  const F = api.F || 0;
  if (s.state === "idle") {
    if (F > LEAP_FIRST && now - s.last > LEAP_EVERY && !api.atk && api.quiet()) {
      const i = api.aliveHead();
      if (i != null) { s.state = "go"; s.t0 = now; s.hd = i; s.n = 0; s.last = now; S.leaps.push({ F: +F.toFixed(2), head: i }); }
    }
    s.pos.copy(_b);
    return;
  }
  // D-133 condition: a tell starting while he is up there must not be hidden behind him - he drops at once
  if (api.atk && now - s.t0 > 0.55 && now - s.t0 < 1.65) { s.t0 = now - 1.65; const l = S.leaps[S.leaps.length - 1]; if (l) l.dropped = +F.toFixed(2); }
  const k = now - s.t0;
  api.headPos(s.hd, _h);
  _t.set(_h.x + 2.5, _h.y - 3.0, _h.z + 4.0); // under the chin, toward the plaza, out of the bite
  const side = _b.clone().add(_v.set(0.8, 0, 0));
  if (k < 0.4) { s.state = "go"; s.pos.lerpVectors(_b, side, k / 0.4); }
  else if (k < 0.55) { s.state = "crouch"; s.pos.copy(side); }
  else if (k < 1.05) {
    if (s.state !== "leap") { s.state = "leap"; api.play("gw_cm_sifu_kiai", 0.6 * api.voiceGain, 1); api.play("gw_partfly", 0.3, 1); api.bubble("하아-얍!", () => _v.copy(side).add(new THREE.Vector3(0, 2.4, 0)), 1.0); }
    const u = (k - 0.55) / 0.5;
    s.pos.lerpVectors(side, _t, u); s.pos.y = lerp(side.y, _t.y, easeOut(u)) + Math.sin(Math.PI * u) * 3;
  } else if (k < 1.65) {
    s.state = "punch"; s.pos.copy(_t); s.pos.y += Math.sin((k - 1.05) * 9) * 0.1;
    const due = [1.08, 1.2, 1.32, 1.44].filter((at) => k >= at).length;
    while (s.n < due) {
      s.n++;
      S.puffs.push({ p: _h.clone().add(_v.set(1.2 + Math.random(), -1.5 + Math.random(), 2.5)), t: 0 });
      api.play("gw_cm_impact", 0.22, 1.2 + Math.random() * 0.1); // light knuckles, not a missile
      if (s.n === 4) { api.play("gw_cm_sifu_hah", 0.6 * api.voiceGain, 1); const at = _t.clone(); api.bubble("핫!", () => at.clone().add(new THREE.Vector3(0, 2.2, 0)), 0.9); }
    }
  } else if (k < 2.1) { s.state = "fall"; const u = (k - 1.65) / 0.45; s.pos.lerpVectors(_t, side, u); s.pos.y = lerp(_t.y, side.y, u * u); }
  else if (k < 2.55) { s.state = "land"; s.pos.copy(side); }
  else if (k < 3.0) { s.state = "nose"; s.pos.copy(side); } // the thumb flicks the nose (D-132)
  else if (k < 3.4) { s.state = "back"; s.pos.lerpVectors(side, _b, (k - 3.0) / 0.4); }
  else { s.state = "idle"; s.pos.copy(_b); }
}

function draw(api) {
  const now = api.clock;
  if (!api.show) { hide(); return; }
  for (const c of S.who) {
    const s = S.spr[c.id];
    if (c.state === "gone") { s.visible = false; continue; }
    const x = c.x + c.ox, p = api.L(x, api.groundL(x, c.z), c.z, new THREE.Vector3());
    const spr = c.state === "run" || c.state === "back" ? "run" : c.state === "startle" ? "startle" : "idle";
    // pictures face left; running right (dir 1) or coming back from the left flips them
    const flip = c.state === "run" ? c.dir > 0 : c.state === "back" ? c.dir < 0 : false;
    const hop = c.state === "run" || c.state === "back" ? Math.abs(Math.sin(now * 12)) * 0.08 : S.cheerT != null && now - S.cheerT < 3 ? Math.abs(Math.sin((now - S.cheerT) * 9)) * 0.25 : 0;
    place(s, `gw_cm_${c.id}_${spr}`, p, flip, hop);
  }
  const s = S.sifu, sp = S.spr.sifu;
  const kick = s.state === "punch" && s.n > 0 && s.n % 2 === 0;
  const name = s.state === "crouch" || s.state === "land" ? "gw_cm_sifu_land" : s.state === "nose" ? "gw_cm_sifu_nose" : kick ? "gw_cm_sifu_kick"
    : s.state === "punch" ? "gw_cm_sifu_punch" : s.state === "leap" || s.state === "fall" ? "gw_cm_sifu_leap" : "gw_cm_sifu_idle";
  place(sp, name, s.pos, s.state === "back", s.state === "idle" ? (Math.floor(now / 1.4) % 2 ? 0.02 : 0) : 0);
  S.spr.puffs.forEach((q, i) => { const p = S.puffs[i]; if (!p) { q.visible = false; return; } place(q, "gw_cm_puff", p.p, false, 0, 0.9); q.material.opacity *= 1 - p.t / 0.35; });
}
