// EV-P2 helpers for the Cheolhwa air battle, third person only (D-101 user: "v2 1인칭 하지 말자"; D-153 council): threat marks at
// the start of every tell, the fire fist inside 9 m (14.3 M1) with its ring, cannon tracers and the arm punch. The first-person
// camera, the view toggle (V), assist levels (G), the visor HUD, the arm view model and the first-person-only comfort code are gone.
// gwevent.js owns the fight; it hands its state and helpers over once (povInit) and calls the hooks below.
import { THREE, R } from "./core.js";

const V3 = THREE.Vector3;
const _a = new V3(), _b = new V3(), _d = new V3();
let X = null; // { E, H, S3, D, lockHead, headWorld, mouthWorld, alive, hurtHead, spend, sfx, burst, flashAt, BOUND, O, rnd }

export const POV = { view: "tp", fp: false, log: [] }; // fp stays false (kept so old test hooks read a value)
const FOV_TP = 55;
// M1 fire fist: 9 m, 3 hits 0.25/0.25/0.4 s, damage 1.1 x the cannon's 15/s (D-79: 14.7 per 0.9 s combo), energy like the cannon (1.5/s)
export const FIST_R = 9;
const FIST_T = [0.25, 0.25, 0.4], FIST_DMG = [4.6, 4.6, 5.5], FIST_COST = [0.45, 0.45, 0.45];

export function povInit(ctx) {
  X = ctx;
  const st = document.createElement("style");
  st.textContent = `
#gw-pov { position: absolute; inset: 0; pointer-events: none; z-index: 6; }
#gw-pov.off { display: none; }
#gw-pov .thr { position: absolute; left: 0; top: 0; width: calc(var(--s) * 30px); height: calc(var(--s) * 30px); margin: calc(var(--s) * -15px) 0 0 calc(var(--s) * -15px); border: calc(var(--s) * 1.2px) solid #e0402a; border-radius: 50%; opacity: 0; box-shadow: 0 0 10px #ff3a1a; }
#gw-pov .edge { position: absolute; left: 0; top: 0; width: calc(var(--s) * 22px); height: calc(var(--s) * 6px); margin: calc(var(--s) * -3px) 0 0 calc(var(--s) * -11px); background: #7a1c18; border-radius: 50%; opacity: 0; box-shadow: 0 0 12px #e0402a; }
#gw-ret.fist { border-radius: 30%; border-color: #ff7a2a; box-shadow: 0 0 10px #ff7a2a; }
`;
  document.head.appendChild(st);
  const d = document.createElement("div"); d.id = "gw-pov"; d.className = "off";
  d.innerHTML = `<div class="thr"></div><div class="edge"></div>`;
  X.D.hud.appendChild(d);
  X.P = { root: d, thr: d.querySelector(".thr"), edge: d.querySelector(".edge") };
  // the fist ring around the locked head
  const ring = new THREE.Mesh(new THREE.TorusGeometry(FIST_R, 0.06, 4, 64), new THREE.MeshBasicMaterial({ color: 0xff8a3a, transparent: true, opacity: 0.16, depthWrite: false }));
  ring.rotation.x = Math.PI / 2; ring.visible = false; R.scene.add(ring); X.ring = ring;
  buildTracers();
}

// camera hook (after the chase camera has placed itself): FOV, threat marks, the fist reticle and ring
export function povCamera(game, dt) {
  const E = X.E, c = R.camera;
  X.P.root.classList.toggle("off", E.st !== "s5");
  const want = E.fovWant || FOV_TP;
  if (Math.abs(c.fov - want) > 0.01) { c.fov += (want - c.fov) * (1 - Math.exp(-dt * 7)); c.updateProjectionMatrix(); }
  stepPunch(dt); stepTracers(dt);
  if (E.st === "s5") threatMark();
  X.D.ret.classList.toggle("fist", !!E.fistOn);
  const hd = E.st === "s5" ? X.lockHead() : null;
  X.ring.visible = !!hd && !E.pre;
  if (X.ring.visible) { X.headWorld(hd, X.ring.position); X.ring.scale.setScalar(headLim(hd, X.ring.position).fistR / FIST_R); } // D-94: same value as the fist
}
function attackSource(k, v) {
  if (k.type === "swipe") return X.S3.w.arms[k.arm].hand.g.getWorldPosition(v);
  if (k.type === "shock") return X.S3.w.root.getWorldPosition(v).add(_d.set(0, 40, 8));
  return X.mouthWorld(k.head || X.S3.w.heads[1], v);
}
function threatMark() {
  const E = X.E, P = X.P, k = E.atk;
  if (!k || k.t >= k.tell) { P.thr.style.opacity = 0; P.edge.style.opacity = 0; return; }
  attackSource(k, _a); R.camera.updateMatrixWorld(); // project with this frame's view, not the last rendered one
  _b.copy(_a).project(R.camera);
  const inFront = _b.z < 1, x = (_b.x * 0.5 + 0.5) * innerWidth, y = (-_b.y * 0.5 + 0.5) * innerHeight;
  const tk = k.t / k.tell;
  if (inFront && Math.abs(_b.x) < 1 && Math.abs(_b.y) < 1) {
    P.thr.style.opacity = 0.9; P.edge.style.opacity = 0;
    P.thr.style.transform = `translate(${x}px, ${y}px) scale(${1.8 - 1.0 * tk})`;
  } else {
    // off screen: a dark red arc on the border, toward the source
    let dx = _b.x, dy = -_b.y; if (!inFront) { dx = -dx; dy = -dy; }
    const m = Math.max(Math.abs(dx), Math.abs(dy)) || 1; dx /= m; dy /= m;
    const ex = (dx * 0.47 + 0.5) * innerWidth, ey = (dy * 0.45 + 0.5) * innerHeight;
    P.edge.style.opacity = Math.floor(E.clock * 4) % 2 ? 0.95 : 0.55; P.thr.style.opacity = 0;
    P.edge.style.transform = `translate(${ex}px, ${ey}px) rotate(${Math.atan2(dy, dx) + Math.PI / 2}rad)`;
  }
}

// called when a tell starts (gwevent startAttack): a log line only (the threat mark reads E.atk itself)
export function povTell(k) { POV.log.push({ ev: "tell", type: k.type, tell: k.tell, F: +X.E.F.toFixed(2) }); }

// per fight frame (after stepFlight): the fire fist
export function povStep(dt) {
  const E = X.E, H = X.H;
  // M1 fire fist: inside the fist range of the locked head the arm swings on its own (14.7: automatic), the cannon rests
  const hd = X.lockHead();
  const d = hd ? X.headWorld(hd, _a).distanceTo(H.pos) : 1e9;
  const fistR = hd ? headLim(hd, _a).fistR : FIST_R; // D-94/D-95: max(9, per-head minimum + 1.5), the ring too
  const was = E.fistOn; E.fistOn = d < fistR && !E.pre;
  if (E.fistOn !== was) { if (E.fistOn) E.autoCue = { txt: "불주먹", t: E.clock }; X.sfx("armor_lock", 0.3, E.fistOn ? 1.2 : 1.6); POV.log.push({ ev: E.fistOn ? "fistIn" : "fistOut", d: +d.toFixed(1), F: +E.F.toFixed(2) }); }
  if (!E.fistOn) { E.fistN = 0; E.fistT = 0; return false; }
  E.fistT = (E.fistT || 0) - dt;
  if (E.fistT <= 0) {
    const n = E.fistN || 0;
    X.headWorld(hd, _a); X.hurtHead(hd, FIST_DMG[n] * E.atkMul, _a); X.spend(FIST_COST[n]);
    X.burst(_a, n === 2 ? 14 : 7, { speed: n === 2 ? 12 : 8, life: 0.4, s0: 0.6, s1: 0.1 }); X.flashAt(_a, n === 2 ? 3 : 1.8, 0.1);
    X.sfx("hit", 0.6, n === 2 ? 0.55 : 0.75, 0.05); if (n === 2) X.sfx("explosion", 0.35, 1.5);
    if (n === 2) { // third hit: push off (the hero is thrown back out of the 9 m ring) + a short hitstop
      H.knock.subVectors(H.pos, _a).setY(0).normalize().multiplyScalar(14); H.knock.y = 2; H.knockT = 0.4; X.hitstop(0.05);
      if (hd.stun > 0) hd.extraPitch = -0.4;
    }
    E.fistT = FIST_T[n]; E.fistN = (n + 1) % 3; E.fistHits = (E.fistHits || 0) + 1; E.noAtk = 0;
    X.punchT = 0; X.punchD = n === 2 ? 0.9 : 0.6; // arm thrust: out in 0.08 s, back in 0.15 s
  }
  return true;
}
// the right arm thrusts with each fist hit
function stepPunch(dt) {
  const a = X.S3.armor;
  X.punchT = (X.punchT ?? 9) + dt;
  const t = X.punchT;
  const out = t < 0.08 ? t / 0.08 : t < 0.23 ? 1 - (t - 0.08) / 0.15 : 0;
  if (out > 0) { a.armR.rotation.x -= 0.5 * out; a.armR.userData.elbow.rotation.x = 0; a.armR.updateMatrixWorld(true); }
}
// ---- EV-P2 r2 (council 1.7-5, D-60): cannon tracers - a 3 m streak flying at 250 m/s, every other round drawn, no muzzle-to-target line
const TR = [];
function buildTracers() {
  const geo = new THREE.CylinderGeometry(1, 1, 1, 5); geo.rotateX(Math.PI / 2); // along z
  for (let i = 0; i < 24; i++) {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffd890, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.visible = false; m.frustumCulled = false; R.scene.add(m); TR.push({ m, p: new V3(), dir: new V3(), left: 0, t: 0 });
  }
}
let trN = 0;
export function povTracer(from, to) {
  if (++trN % 2) return; // every other round
  const s = TR.find((x) => x.left <= 0); if (!s) return;
  s.p.copy(from); s.dir.subVectors(to, from); s.left = s.dir.length(); s.dir.normalize(); s.t = 0;
}
function stepTracers(dt) {
  const w = 0.05;
  for (const s of TR) {
    if (s.left <= 0) { s.m.visible = false; continue; }
    const step = Math.min(s.left, 250 * dt); s.p.addScaledVector(s.dir, step); s.left -= step; s.t += dt;
    const len = Math.min(3, 250 * s.t);
    s.m.visible = true; s.m.scale.set(w, w, len);
    s.m.position.copy(s.p).addScaledVector(s.dir, -len / 2); s.m.lookAt(_d.copy(s.p).add(s.dir));
  }
}

// D-94/D-95: per-head limits. The box is the head's own (local) box, so it turns and nods with the head: a world box taken once
// let the spike head pitch its face past it (61 % from 30 deg above)
const MIN_D = { big: 13.5 }; // D-95: moving head, pushed at 20 m/s: 10.5 m 77 %, 12.5 m 53 %, 13.5 m 41 % of the screen at FOV 74
const _inv = new THREE.Matrix4(), _rel = new THREE.Matrix4(), _bb = new THREE.Box3();
function headLim(hd, c) {
  if (!hd.lim) {
    const b = new THREE.Box3().setFromObject(hd.g);
    hd.frontR = Math.max(0, b.max.z - c.z);
    const minD = MIN_D[hd.id] || Math.max(6.5, hd.frontR + 1.5);
    hd.g.updateWorldMatrix(true, true); _inv.copy(hd.g.matrixWorld).invert();
    const box = new THREE.Box3();
    hd.g.traverse((o) => { if (!o.geometry || o === hd.g) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); _bb.copy(o.geometry.boundingBox).applyMatrix4(_rel.multiplyMatrices(_inv, o.matrixWorld)); box.union(_bb); });
    hd.lim = { box, minD, gap: 3.5, fistR: Math.max(FIST_R, minD + 1.5), cp: new THREE.Vector3() };
  }
  return hd.lim;
}
// distance from p to the head's box surface; lim.cp = nearest box point (world)
export function headGap(hd, p) {
  const lim = hd.lim; _inv.copy(hd.g.matrixWorld).invert();
  lim.cp.copy(p).applyMatrix4(_inv).clamp(lim.box.min, lim.box.max).applyMatrix4(hd.g.matrixWorld);
  return lim.cp.distanceTo(p);
}
