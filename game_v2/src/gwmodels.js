// Procedural models for the hidden Gwanghwamun event "Cheolhwa": the ember-iron armor, the three-headed ash beast
// and its hands, two hwacha carts with singijeon arrows, the samulnori troupe, the escape portal, and a particle pool.
import { THREE, toon, LAYERS } from "./core.js";
import { humanoid } from "./models.js";

const S = THREE;
export function mesh(geo, mat, cast = true) { const m = new S.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; return m; }
const U = (c, o = {}) => toon(c, { unique: true, ...o });
export function glowMat(c, o = 1, add = true, side = S.FrontSide) {
  return new S.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, blending: add ? S.AdditiveBlending : S.NormalBlending, fog: false, side });
}
export function toFx(o) { o.traverse((k) => { k.layers.set(LAYERS.FX); k.castShadow = false; }); return o; }
function fxMesh(geo, mat) { const m = new S.Mesh(geo, mat); m.layers.set(LAYERS.FX); return m; }
// a box whose top and bottom faces have different widths/depths
function taper(wt, wb, h, d, dt = 1, db = 1) {
  const g = new S.BoxGeometry(1, h, d);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const top = p.getY(i) > 0; p.setX(i, p.getX(i) * (top ? wt : wb)); p.setZ(i, p.getZ(i) * (top ? dt : db)); }
  g.computeVertexNormals();
  return g;
}
// a skull-like wedge: the front (+z) narrower and lower
function wedge(w, h, d, fx = 0.55, fy = 0.62) {
  const g = new S.BoxGeometry(w, h, d, 2, 1, 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = (p.getZ(i) / d + 0.5);
    p.setX(i, p.getX(i) * (1 - (1 - fx) * k));
    p.setY(i, p.getY(i) * (1 - (1 - fy) * k) - h * 0.12 * k);
  }
  g.computeVertexNormals();
  return g;
}
// a tube along a curve that thins toward its end (horns, spikes)
function taperTube(curve, r, tip = 0.15, segs = 18, rad = 7) {
  const g = new S.TubeGeometry(curve, segs, r, rad, false);
  const p = g.attributes.position, P = new S.Vector3(), V = new S.Vector3();
  for (let i = 0; i < p.count; i++) {
    const ring = Math.floor(i / (rad + 1)), t = ring / segs;
    curve.getPointAt(t, P);
    V.fromBufferAttribute(p, i).sub(P).multiplyScalar(1 - (1 - tip) * t).add(P);
    p.setXYZ(i, V.x, V.y, V.z);
  }
  g.computeVertexNormals();
  return g;
}
// a lumpy rock-like blob (non-indexed icosahedron displaced by a smooth function of position, so no cracks)
function lumpy(detail, sx, sy, sz, amp = 0.08, seed = 1) {
  const g = new S.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const f = 1 + amp * (Math.sin(x * 5.1 + y * 3.7 + seed) * Math.cos(z * 4.3 - y * 2.1 + seed * 2) + 0.5 * Math.sin(x * 11.3 - z * 9.1 + seed * 3));
    p.setXYZ(i, x * f * sx, y * f * sy, z * f * sz);
  }
  g.computeVertexNormals();
  return g;
}
// a jet flame pointing down local -y from its origin; scale.y sets its length
export function flame(r) {
  const g = new S.Group();
  const a = new S.ConeGeometry(r, 1, 10, 1, true); a.rotateX(Math.PI); a.translate(0, -0.5, 0);
  const b = new S.ConeGeometry(r * 0.5, 1, 8, 1, true); b.rotateX(Math.PI); b.translate(0, -0.5, 0);
  const outer = new S.Mesh(a, glowMat(0xff5a14, 0.75, true, S.DoubleSide)), inner = new S.Mesh(b, glowMat(0xffd27a, 0.95, true, S.DoubleSide));
  inner.scale.y = 0.6;
  g.add(outer, inner);
  toFx(g);
  return g;
}

// ======================= the ember-iron armor (CHEOLHWA) =======================
// About 1.9 m: Joseon general's helmet with one finial spike and a flared neck guard, a faceplate with an ember
// eye slit, a vertical furnace grille of four fire cells on the chest, layered cloud-pattern pauldrons, scale skirt
// plates with rivets, a charcoal sash with frayed cloth, calf and back thrusters, palm vents. No red-and-gold.
export function armorRig() {
  // D-65: lighter blued-iron plates (they read as black before: median screen L 14/255), warm bronze trim, oxblood cloth
  const iron = U(0x56606e), plate = U(0x687284), sh = U(0x7c879a), dark = U(0x4c5462), bronze = U(0xb88a46), rivet = U(0xd4a458);
  const cloth = U(0x7a3a2e, { side: S.DoubleSide }), under = U(0x3a3840), guardM = U(0x56606e, { side: S.DoubleSide });
  const mats = [iron, plate, sh, dark, bronze, rivet, cloth, under, guardM];
  const fire = glowMat(0xff8a2a, 1), seam = glowMat(0xff6a10, 0.9), eyeM = glowMat(0xffa040, 1), palmM = glowMat(0xffc070, 0.95, true, S.DoubleSide);
  const root = new S.Group(), body = new S.Group(); root.add(body);
  const hips = new S.Group(); hips.position.y = 1.0; body.add(hips);
  const seams = [];
  const seamRing = (r, parent, y, rotX = Math.PI / 2) => { const s = fxMesh(new S.TorusGeometry(r, 0.008, 4, 18), seam); s.rotation.x = rotX; s.position.y = y; parent.add(s); seams.push(s); return s; };
  const mkLeg = (s) => {
    const g = new S.Group(); g.position.set(0.12 * s, -0.02, 0); hips.add(g);
    const th = mesh(new S.CylinderGeometry(0.1, 0.085, 0.42, 10), under); th.position.y = -0.22; g.add(th);
    const tp = mesh(taper(0.2, 0.16, 0.3, 0.06), plate); tp.position.set(0, -0.2, 0.07); g.add(tp);
    const knee = new S.Group(); knee.position.y = -0.46; g.add(knee);
    const kp = mesh(new S.SphereGeometry(0.085, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), sh); kp.rotation.x = Math.PI / 2; kp.position.set(0, 0.01, 0.05); knee.add(kp);
    const shin = mesh(new S.CylinderGeometry(0.095, 0.075, 0.42, 10), iron); shin.position.y = -0.22; knee.add(shin);
    const sg = mesh(taper(0.15, 0.11, 0.36, 0.05), plate); sg.position.set(0, -0.2, 0.075); knee.add(sg);
    const boot = mesh(new S.BoxGeometry(0.15, 0.1, 0.27), iron); boot.position.set(0, -0.46, 0.04); knee.add(boot);
    const thr = mesh(new S.CylinderGeometry(0.04, 0.05, 0.16, 8), bronze); thr.position.set(0, -0.28, -0.1); knee.add(thr);
    const tf = flame(0.035); tf.position.set(0, -0.36, -0.1); knee.add(tf);
    seamRing(0.088, knee, -0.02);
    const fl = flame(0.06); fl.position.set(0, -0.51, 0.03); knee.add(fl);
    g.userData.knee = knee; g.userData.flame = fl; g.userData.calf = tf;
    return g;
  };
  const legL = mkLeg(1), legR = mkLeg(-1);
  const torso = new S.Group(); hips.add(torso);
  const core = mesh(new S.CapsuleGeometry(0.19, 0.36, 3, 10), under); core.position.y = 0.32; core.scale.z = 0.8; torso.add(core);
  const chest = mesh(taper(0.46, 0.36, 0.38, 0.12), plate); chest.position.set(0, 0.42, 0.1); torso.add(chest);
  const back = mesh(taper(0.44, 0.36, 0.4, 0.1), plate); back.position.set(0, 0.42, -0.1); torso.add(back);
  const abd = mesh(new S.BoxGeometry(0.34, 0.16, 0.26), iron); abd.position.set(0, 0.17, 0.02); torso.add(abd);
  for (let i = 0; i < 3; i++) { const b = mesh(new S.BoxGeometry(0.3 - i * 0.02, 0.012, 0.02), bronze, false); b.position.set(0, 0.11 + i * 0.05, 0.14); torso.add(b); }
  // the furnace grille: an iron frame, four fire cells stacked, iron bars across
  const frame = mesh(new S.BoxGeometry(0.11, 0.33, 0.03), iron); frame.position.set(0, 0.43, 0.165); torso.add(frame);
  const cells = [];
  for (let i = 0; i < 4; i++) { const c = fxMesh(new S.BoxGeometry(0.064, 0.056, 0.02), fire); c.position.set(0, 0.325 + i * 0.07, 0.179); torso.add(c); cells.push(c); }
  for (let i = 0; i < 5; i++) { const b = mesh(new S.BoxGeometry(0.1, 0.013, 0.02), iron, false); b.position.set(0, 0.29 + i * 0.07, 0.19); torso.add(b); }
  for (const s of [-1, 1]) { const b = mesh(new S.BoxGeometry(0.013, 0.3, 0.02), iron, false); b.position.set(s * 0.05, 0.43, 0.19); torso.add(b); }
  for (const [x, y] of [[-0.18, 0.57], [0.18, 0.57], [-0.15, 0.29], [0.15, 0.29], [-0.2, 0.44], [0.2, 0.44]]) { const r = mesh(new S.SphereGeometry(0.014, 5, 4), rivet, false); r.position.set(x, y, 0.165); torso.add(r); }
  // a collar and the back thrusters
  const collar = mesh(new S.CylinderGeometry(0.13, 0.17, 0.08, 12), dark); collar.position.y = 0.64; torso.add(collar);
  const backFl = [];
  for (const s of [-1, 1]) {
    const t = mesh(new S.CylinderGeometry(0.045, 0.055, 0.22, 8), bronze); t.position.set(s * 0.11, 0.44, -0.18); torso.add(t);
    const f = flame(0.05); f.position.set(s * 0.11, 0.32, -0.19); f.rotation.x = 0.35; torso.add(f); backFl.push(f);
  }
  // the charcoal sash, scale skirt front and back with rivet rows, two frayed cloth strips
  const belt = mesh(new S.TorusGeometry(0.2, 0.045, 6, 18), dark); belt.rotation.x = Math.PI / 2; belt.scale.set(1, 0.82, 1.4); belt.position.y = 0.05; torso.add(belt);
  const knot = mesh(new S.BoxGeometry(0.08, 0.09, 0.05), bronze); knot.position.set(0.1, 0.05, 0.17); torso.add(knot);
  seamRing(0.2, torso, 0.0);
  for (const zs of [1, -1]) for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 0.085, pl = mesh(new S.BoxGeometry(0.08, 0.3, 0.02), plate);
    pl.position.set(x, -0.13, 0.16 * zs); pl.rotation.x = -0.13 * zs; pl.rotation.z = -x * 0.4; torso.add(pl);
    for (let k = 0; k < 3; k++) { const rv = mesh(new S.SphereGeometry(0.009, 4, 3), rivet, false); rv.position.set(x, -0.02 - k * 0.1, 0.172 * zs + (zs * k * 0.012)); torso.add(rv); }
  }
  for (const sx of [-1, 1]) { const pl = mesh(new S.BoxGeometry(0.02, 0.26, 0.2), plate); pl.position.set(sx * 0.215, -0.11, 0); pl.rotation.z = sx * 0.15; torso.add(pl); }
  const clothes = [];
  for (const [x, z] of [[-0.12, 0.19], [0.14, -0.19]]) {
    const piv = new S.Group(); piv.position.set(x, -0.02, z); torso.add(piv);
    const geo = new S.PlaneGeometry(0.1, 0.5, 1, 4); geo.translate(0, -0.25, 0);
    const pa = geo.attributes.position; for (let i = 0; i < pa.count; i++) if (pa.getY(i) < -0.45) pa.setX(i, pa.getX(i) * (0.4 + (i % 3) * 0.3)); // frayed end
    const c = mesh(geo, cloth); piv.add(c); clothes.push(piv);
  }
  // pauldrons: three layered plates each side, rivets
  const mkArm = (s) => {
    const g = new S.Group(); g.position.set(0.25 * s, 0.56, 0); torso.add(g);
    for (let k = 0; k < 3; k++) {
      const p = mesh(new S.SphereGeometry(0.15 - k * 0.017, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), sh);
      p.scale.set(1.15, 0.75, 1.05); p.position.set(0.04 * s * k, 0.04 - k * 0.07, 0); p.rotation.z = -s * (0.3 + k * 0.14); g.add(p);
      const edge = mesh(new S.TorusGeometry((0.15 - k * 0.017) * 1.08, 0.006, 3, 16), bronze, false);
      edge.rotation.x = Math.PI / 2; edge.scale.set(1.08, 1.0, 1); p.add(edge);
    }
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, r = mesh(new S.SphereGeometry(0.012, 4, 3), rivet, false); r.position.set(Math.cos(a) * 0.1 + 0.02 * s, 0.1, Math.sin(a) * 0.1); g.add(r); }
    const ua = mesh(new S.CylinderGeometry(0.066, 0.06, 0.28, 10), under); ua.position.y = -0.16; g.add(ua);
    const elbow = new S.Group(); elbow.position.y = -0.31; g.add(elbow);
    const ec = mesh(new S.SphereGeometry(0.07, 8, 6), sh); elbow.add(ec);
    seamRing(0.068, elbow, 0.0);
    const fa = mesh(new S.CylinderGeometry(0.06, 0.086, 0.26, 10), iron); fa.position.y = -0.14; elbow.add(fa);
    const cuff = mesh(new S.CylinderGeometry(0.092, 0.092, 0.035, 10), bronze); cuff.position.y = -0.27; elbow.add(cuff);
    const hand = new S.Group(); hand.position.y = -0.33; elbow.add(hand);
    hand.add(mesh(new S.BoxGeometry(0.085, 0.1, 0.055), iron));
    const fg = mesh(new S.BoxGeometry(0.08, 0.07, 0.045), dark); fg.position.y = -0.075; hand.add(fg);
    const palm = fxMesh(new S.CircleGeometry(0.036, 14), palmM); palm.rotation.x = Math.PI / 2; palm.position.y = -0.115; hand.add(palm);
    const charge = fxMesh(new S.SphereGeometry(1, 12, 8), glowMat(0xffb04a, 0.85)); charge.position.y = -0.14; charge.scale.setScalar(0.001); hand.add(charge);
    g.userData.elbow = elbow; g.userData.hand = hand; g.userData.palm = palm; g.userData.charge = charge;
    return g;
  };
  const armL = mkArm(1), armR = mkArm(-1);
  // the helmet: dome, bronze rim, flared neck guard open at the face, one finial spike; a faceplate with an eye slit
  const neck = new S.Group(); neck.position.y = 0.66; torso.add(neck);
  const nk = mesh(new S.CylinderGeometry(0.07, 0.08, 0.1, 8), under); nk.position.y = 0.03; neck.add(nk);
  const head = new S.Group(); head.position.y = 0.15; neck.add(head);
  const dome = mesh(new S.SphereGeometry(0.17, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), iron); dome.position.y = 0.04; head.add(dome);
  const rim = mesh(new S.TorusGeometry(0.172, 0.012, 4, 22), bronze); rim.rotation.x = Math.PI / 2; rim.position.y = 0.04; head.add(rim);
  const guard = mesh(new S.CylinderGeometry(0.165, 0.26, 0.13, 18, 1, true, Math.PI * 0.32, Math.PI * 1.36), guardM); guard.position.y = -0.03; head.add(guard);
  const knob = mesh(new S.SphereGeometry(0.035, 8, 6), bronze); knob.position.y = 0.21; head.add(knob);
  const spike = mesh(new S.ConeGeometry(0.025, 0.3, 6), iron); spike.position.y = 0.38; head.add(spike);
  const face = mesh(taper(0.21, 0.15, 0.17, 0.045), plate); face.position.set(0, 0.0, 0.145); face.rotation.x = -0.08; head.add(face);
  const ridge = mesh(new S.BoxGeometry(0.014, 0.15, 0.02), bronze, false); ridge.position.set(0, -0.005, 0.17); head.add(ridge);
  const eye = fxMesh(new S.BoxGeometry(0.15, 0.019, 0.012), eyeM); eye.position.set(0, 0.04, 0.172); head.add(eye);
  root.traverse((o) => { if (o.isMesh && o.layers.mask === 1) o.castShadow = true; });
  return { root, body, hips, torso, neck, head, legL, legR, armL, armR, cells, eye, clothes, mats, fire, seam, eyeM, palmM, seams,
    flames: { soles: [legL.userData.flame, legR.userData.flame], calves: [legL.userData.calf, legR.userData.calf], back: backFl } };
}

// ======================= the three-headed ash beast =======================
// Charred obsidian scales over a giant torso, molten ember cracks, two huge clawed arms, three dragon heads:
// the big head in the middle (fangs, two great horns), the horn head on the left (curled ram horns), the spike
// head on the right (a fan of bone spikes). Pale ash-white eyes. Units here are beast-local; the root is scaled.
export const WYRM = {
  shoulders: [new S.Vector3(-12.5, 33, 0), new S.Vector3(12.5, 33, 0)],
  heads: [
    { id: "horn", name: "뿔머리", base: new S.Vector3(-6.5, 35, 1), rest: new S.Vector3(-12.5, 43, 4.5), s: 1.0 },
    { id: "big", name: "큰머리", base: new S.Vector3(0, 36.5, 2), rest: new S.Vector3(0, 47.5, 6.5), s: 1.3 },
    { id: "spike", name: "가시머리", base: new S.Vector3(6.5, 35, 1), rest: new S.Vector3(12.5, 43, 4.5), s: 1.0 },
  ],
};
export function ashWyrm() {
  // D-65: ash-grey hide with a faint ember warmth from inside (was near-black 0x23232a: median screen L 9/255)
  // D-68 colour (user: 「매우 어두운 그린」; V1/V3 sprites unchanged): very dark green hide matched to the V1/V3 sprite value
  // (sprite body median L 39-40, V2 on screen L 40), no red in the hide so the green survives the sunset light; embers only in cracks
  const scaleM = U(0x234a2c), neckM = U(0x295232), bellyM = U(0x6e6a58), hornM = U(0x8a7a58), boneM = U(0xc8c0aa), clawM = U(0xd8d0bc), mouthM = U(0x3a1614);
  for (const m of [scaleM, neckM, hornM, boneM]) m.flatShading = true;
  const crackM = glowMat(0xff7a1a, 1);
  const root = new S.Group(), body = new S.Group(); root.add(body);
  const add = (geo, m, x, y, z, parent = body) => { const k = mesh(geo, m); k.position.set(x, y, z); parent.add(k); return k; };
  add(lumpy(2, 9, 7, 6.5, 0.08, 3), scaleM, 0, 6, 0);
  add(lumpy(2, 8.5, 8, 5.6, 0.08, 5), scaleM, 0, 17, 0.6);
  add(lumpy(2, 11, 9.5, 6.5, 0.07, 7), scaleM, 0, 28, 0);
  for (const s of [-1, 1]) { add(lumpy(1, 5.6, 4.2, 3.2, 0.08, 9 + s), scaleM, s * 5, 30.5, 3.6); add(lumpy(1, 4.8, 4.8, 4.8, 0.1, 11 + s), scaleM, s * 12.5, 33, 0); }
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) add(lumpy(1, 2.6, 1.6, 1.6, 0.1, 13 + i), scaleM, s * 2.7, 21.5 - i * 3.2, 5.6 - i * 0.3); // belly plates
  // ember cracks: random walks over the front of the chest and belly, plus one long crack down the sternum
  const cracks = new S.Group(); body.add(cracks);
  const ell = (c, rx, ry, rz, th, ph, k = 1.04) => new S.Vector3(c.x + Math.sin(th) * Math.cos(ph) * rx * k, c.y + Math.sin(ph) * ry * k, c.z + Math.cos(th) * Math.cos(ph) * rz * k);
  let seed = 17;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const blobs = [[new S.Vector3(0, 28, 0), 11, 9.5, 6.5, 16], [new S.Vector3(0, 17, 0.6), 8.5, 8, 5.6, 7]];
  for (const [c, rx, ry, rz, n] of blobs) for (let i = 0; i < n; i++) {
    let th = (rnd() - 0.5) * 2.2, ph = (rnd() - 0.5) * 1.5, dir = rnd() * Math.PI * 2;
    const pts = [];
    for (let k = 0; k < 7; k++) { pts.push(ell(c, rx, ry, rz, th, ph)); dir += (rnd() - 0.5) * 1.2; th += Math.cos(dir) * 0.16; ph += Math.sin(dir) * 0.16; }
    const tube = fxMesh(new S.TubeGeometry(new S.CatmullRomCurve3(pts), 18, 0.16 + rnd() * 0.08, 4, false), crackM); cracks.add(tube);
  }
  const st = []; for (let k = 0; k <= 8; k++) st.push(new S.Vector3(Math.sin(k * 1.7) * 0.4, 36 - k * 3.2, 6.9 - Math.abs(k - 3) * 0.12));
  cracks.add(fxMesh(new S.TubeGeometry(new S.CatmullRomCurve3(st), 30, 0.3, 5, false), crackM));
  // necks and heads
  const handMs = [];
  const heads = WYRM.heads.map((d) => makeWyrmHead(d, { scaleM, neckM, bellyM, hornM, boneM, mouthM }));
  for (const h of heads) { body.add(h.g); for (const n of h.neck) body.add(n); }
  // the arms are posed in world space between the shoulders and the hands (see the event), built here
  const arms = [-1, 1].map((s) => {
    const up = mesh(new S.CylinderGeometry(3.4, 3.0, 1, 10), scaleM), fore = mesh(new S.CylinderGeometry(3.0, 2.5, 1, 10), scaleM);
    const elbow = mesh(lumpy(1, 3.4, 3.4, 3.4, 0.1, 21 + s), scaleM);
    const crk = fxMesh(new S.CylinderGeometry(3.05, 2.55, 1, 10, 1, true), glowMat(0xff7a1a, 0.0)); // faint ember sheen on the forearm
    const handM = U(0x274e30); handM.flatShading = true; handMs.push(handM);
    const hand = makeHand(s, { scaleM: handM, clawM, crackM });
    return { s, up, fore, elbow, crk, hand };
  });
  return { root, body, cracks, crackM, heads, arms, mats: { scaleM, neckM, bellyM, handMs } };
}
function makeWyrmHead(d, m) {
  const g = new S.Group(); g.rotation.order = "YXZ";
  const k = d.s;
  const skull = mesh(wedge(4 * k, 3 * k, 6 * k), m.scaleM); skull.position.z = 0.6 * k; g.add(skull);
  for (const sx of [-1, 1]) { const br = mesh(new S.BoxGeometry(1.4 * k, 0.5 * k, 2.2 * k), m.scaleM); br.position.set(sx * 1.2 * k, 1.25 * k, 0.6 * k); br.rotation.z = -sx * 0.25; g.add(br); }
  const jaw = new S.Group(); jaw.position.set(0, -1.0 * k, -1.6 * k); g.add(jaw);
  const jm = mesh(wedge(3.3 * k, 1.0 * k, 5.4 * k, 0.5, 0.8), m.scaleM); jm.position.set(0, -0.25 * k, 2.6 * k); jaw.add(jm);
  const inner = mesh(new S.BoxGeometry(2.4 * k, 0.4 * k, 4.4 * k), m.mouthM, false); inner.position.set(0, 0.25 * k, 2.4 * k); jaw.add(inner);
  const toothM = toon(0xe8e0cc);
  for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) {
    const z = 3.4 * k - i * 0.62 * k, x = sx * (0.75 + i * 0.12) * k, big = i === 1 && d.id === "big";
    const t = mesh(new S.ConeGeometry((big ? 0.26 : 0.17) * k, (big ? 1.3 : 0.65) * k, 5), toothM, false); t.rotation.x = Math.PI; t.position.set(x, -1.05 * k - (big ? 0.3 : 0), z); g.add(t);
    const b = mesh(new S.ConeGeometry(0.15 * k, 0.55 * k, 5), toothM, false); b.position.set(x * 0.9, 0.45 * k, 2.6 * k + 0.4 * k - i * 0.6 * k); jaw.add(b);
  }
  const eyeM = glowMat(0xe8eef0, 1);
  const eyes = [];
  for (const sx of [-1, 1]) { const e = fxMesh(new S.SphereGeometry(0.36 * k, 10, 8), eyeM); e.position.set(sx * 1.25 * k, 0.62 * k, 1.5 * k); e.scale.set(1, 0.7, 1); g.add(e); eyes.push(e); }
  for (const sx of [-1, 1]) { const n = mesh(new S.SphereGeometry(0.18 * k, 6, 4), m.mouthM, false); n.position.set(sx * 0.45 * k, 0.15 * k, 3.75 * k); g.add(n); }
  const mouth = fxMesh(new S.SphereGeometry(1, 12, 8), glowMat(0xff8a2a, 0.9)); mouth.position.set(0, -0.8 * k, 3.4 * k); mouth.scale.setScalar(0.001); g.add(mouth);
  // horns
  if (d.id === "big") for (const sx of [-1, 1]) {
    const c = new S.CatmullRomCurve3([new S.Vector3(sx * 1.2, 1.3, -1.2), new S.Vector3(sx * 2.8, 3.4, -2.6), new S.Vector3(sx * 4.4, 5.4, -1.8), new S.Vector3(sx * 5.0, 6.2, 0.3)].map((v) => v.multiplyScalar(k)));
    g.add(mesh(taperTube(c, 0.6 * k, 0.12), m.hornM));
  }
  if (d.id === "horn") for (const sx of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 14; i++) { const a = i * 0.48, rr = (1.9 - i * 0.09) * k; pts.push(new S.Vector3(sx * (1.5 + i * 0.11) * k, 0.4 * k + Math.cos(a) * rr, -1.3 * k - Math.sin(a) * rr)); }
    g.add(mesh(taperTube(new S.CatmullRomCurve3(pts), 0.55 * k, 0.2, 40), m.hornM));
  }
  if (d.id === "spike") {
    for (let i = 0; i < 5; i++) {
      const a = (i - 2) * 0.38, sp = mesh(new S.ConeGeometry(0.38 * k, (2.6 + (2 - Math.abs(i - 2)) * 0.6) * k, 6), m.boneM);
      sp.position.set(Math.sin(a) * 1.4 * k, 1.4 * k + Math.cos(a) * 0.6 * k, -1.8 * k); sp.rotation.set(-0.9, 0, -a * 1.2); g.add(sp);
    }
    for (const sx of [-1, 1]) { const hn = mesh(new S.ConeGeometry(0.3 * k, 1.6 * k, 6), m.hornM); hn.position.set(sx * 1.3 * k, 1.5 * k, -0.6 * k); hn.rotation.set(-0.7, 0, -sx * 0.5); g.add(hn); }
  }
  // the neck: spheres along a curve from the shoulders to the back of the skull, the pale belly side forward
  const neck = [];
  for (let i = 0; i < 8; i++) {
    const r = (2.4 - i * 0.11) * (d.id === "big" ? 1.15 : 1);
    const n = new S.Group();
    n.add(mesh(new S.SphereGeometry(r, 10, 8), m.neckM));
    const b = mesh(new S.SphereGeometry(r * 0.78, 8, 6), m.bellyM); b.position.z = r * 0.32; n.add(b);
    for (const sx of [-1, 1]) { const sp = mesh(new S.ConeGeometry(r * 0.22, r * 0.8, 4), m.scaleM); sp.position.set(sx * r * 0.3, r * 0.85, -r * 0.35); sp.rotation.x = -0.6; n.add(sp); }
    neck.push(n);
  }
  return { ...d, g, jaw, eyes, eyeM, mouth, neck, k };
}
// a huge clawed hand: palm down, fingers along +z with three joints each, ivory claws; s = -1 left of the gate, +1 right
function makeHand(s, m) {
  const g = new S.Group();
  const palm = mesh(lumpy(1, 3.2, 1.2, 2.8, 0.1, 30 + s), m.scaleM); g.add(palm);
  // ember cracks over the back of the hand
  for (let i = 0; i < 5; i++) {
    const pts = []; let x = (i - 2) * 1.15 + Math.sin(i * 3.1) * 0.3;
    for (let k = 0; k < 6; k++) { const z = -1.6 + k * 0.85; x += Math.sin(i * 7.3 + k * 2.1) * 0.35; pts.push(new S.Vector3(x, 1.2 * Math.sqrt(Math.max(0.05, 1 - (z / 3) ** 2 - (x / 3.6) ** 2)) + 0.06, z)); }
    g.add(fxMesh(new S.TubeGeometry(new S.CatmullRomCurve3(pts), 12, 0.1, 4, false), m.crackM));
  }
  const wrist = mesh(new S.CylinderGeometry(2.4, 2.6, 3.5, 10), m.scaleM); wrist.rotation.x = Math.PI / 2; wrist.position.z = -3.2; g.add(wrist);
  const fingers = [];
  const xs = [-2.25, -0.75, 0.75, 2.25];
  for (let f = 0; f < 4; f++) {
    let parent = g; const joints = [];
    const base = new S.Group(); base.position.set(xs[f], 0, 2.2 + (f === 1 || f === 2 ? 0.4 : 0)); parent.add(base);
    let cur = base;
    for (let j = 0; j < 3; j++) {
      const len = [2.1, 1.8, 1.4][j], r = [0.78, 0.66, 0.55][j];
      const seg = mesh(new S.CylinderGeometry(r * 0.9, r, len, 7), m.scaleM); seg.rotation.x = Math.PI / 2; seg.position.z = len / 2; cur.add(seg);
      if (m.crackM) { const ck = fxMesh(new S.BoxGeometry(0.13, 0.07, len * 0.7), m.crackM); ck.position.set(0, r * 0.9, len / 2); cur.add(ck); }
      const kn = mesh(new S.SphereGeometry(r * 1.05, 7, 5), m.scaleM); cur.add(kn);
      joints.push(cur);
      if (j < 2) { const nx = new S.Group(); nx.position.z = len; cur.add(nx); cur = nx; }
      else { const cl = mesh(new S.ConeGeometry(0.55, 2.0, 6), m.clawM); cl.rotation.x = Math.PI / 2 + 0.3; cl.position.set(0, -0.15, len + 0.75); cur.add(cl); }
    }
    fingers.push(joints);
  }
  // the thumb on the inner side
  const tb = new S.Group(); tb.position.set(-s * 3.0, -0.2, 0.2); tb.rotation.set(0, -s * 0.9, 0); g.add(tb);
  const t1 = mesh(new S.CylinderGeometry(0.75, 0.85, 2.0, 7), m.scaleM); t1.rotation.x = Math.PI / 2; t1.position.z = 1.0; tb.add(t1);
  const tj = new S.Group(); tj.position.z = 2.0; tb.add(tj);
  const t2 = mesh(new S.CylinderGeometry(0.6, 0.72, 1.6, 7), m.scaleM); t2.rotation.x = Math.PI / 2; t2.position.z = 0.8; tj.add(t2);
  const tc = mesh(new S.ConeGeometry(0.45, 1.4, 6), m.clawM); tc.rotation.x = Math.PI / 2; tc.position.z = 2.1; tj.add(tc);
  return { g, fingers, thumb: [tb, tj] };
}

// ======================= hwacha =======================
// a two-wheeled wooden cart, two shafts, a launcher frame tilted up 35 degrees with a 10x7 grid of holes and
// singijeon (arrow + red paper powder tube) loaded in them; faces -z
export function hwacha() {
  const wood = toon(0x7a5236), woodD = toon(0x5a3a26), iron = toon(0x3a3a3e), hole = toon(0x140e0a), redP = toon(0xa8302a), shaftM = toon(0xb89a6a);
  const root = new S.Group();
  const put = (geo, mat, x, y, z, p = root) => { const k = mesh(geo, mat); k.position.set(x, y, z); p.add(k); return k; };
  put(new S.BoxGeometry(1.2, 0.18, 2.2), wood, 0, 0.78, 0.15);
  for (const sx of [-1, 1]) put(new S.BoxGeometry(0.08, 0.3, 2.2), woodD, sx * 0.6, 0.95, 0.15);
  for (const sx of [-1, 1]) {
    const w = new S.Group(); w.position.set(sx * 0.72, 0.6, 0.2); root.add(w);
    const rim = mesh(new S.TorusGeometry(0.56, 0.06, 6, 20), woodD); rim.rotation.y = Math.PI / 2; w.add(rim);
    const hub = mesh(new S.CylinderGeometry(0.1, 0.1, 0.2, 8), iron); hub.rotation.z = Math.PI / 2; w.add(hub);
    for (let i = 0; i < 8; i++) { const sp = mesh(new S.BoxGeometry(0.04, 1.05, 0.04), wood); sp.rotation.x = (i / 8) * Math.PI; w.add(sp); }
    const sh = mesh(new S.BoxGeometry(0.08, 0.08, 1.9), woodD); sh.position.set(sx * 0.48, 0.55, 1.95); sh.rotation.x = 0.36; root.add(sh);
  }
  put(new S.CylinderGeometry(0.05, 0.05, 1.5, 6), iron, 0, 0.6, 0.2).rotation.z = Math.PI / 2;
  // the launcher frame
  const rack = new S.Group(); rack.position.set(0, 1.05, -0.15); rack.rotation.x = 0.61; root.add(rack);
  put(new S.BoxGeometry(1.5, 1.1, 0.5), wood, 0, 0.55, 0, rack);
  put(new S.BoxGeometry(1.56, 0.08, 0.56), woodD, 0, 1.1, 0, rack);
  put(new S.BoxGeometry(1.56, 0.08, 0.56), woodD, 0, 0.0, 0, rack);
  for (const sx of [-1, 1]) put(new S.BoxGeometry(0.08, 1.1, 0.56), woodD, sx * 0.76, 0.55, 0, rack);
  const holes = new S.InstancedMesh(new S.CylinderGeometry(0.035, 0.035, 0.02, 6).rotateX(Math.PI / 2), hole, 70);
  const shafts = new S.InstancedMesh(new S.CylinderGeometry(0.012, 0.012, 0.7, 4).rotateX(Math.PI / 2), shaftM, 70);
  const tubes = new S.InstancedMesh(new S.CylinderGeometry(0.03, 0.03, 0.16, 6).rotateX(Math.PI / 2), redP, 70);
  const mm = new S.Matrix4(), muzzles = [];
  for (let r = 0; r < 7; r++) for (let c = 0; c < 10; c++) {
    const i = r * 10 + c, x = -0.6 + c * 0.1333, y = 0.13 + r * 0.14;
    mm.makeTranslation(x, y, -0.255); holes.setMatrixAt(i, mm);
    mm.makeTranslation(x, y, -0.52); shafts.setMatrixAt(i, mm);
    mm.makeTranslation(x, y, -0.78); tubes.setMatrixAt(i, mm);
    muzzles.push(new S.Vector3(x, y, -0.6));
  }
  for (const k of [holes, shafts, tubes]) { k.castShadow = true; rack.add(k); }
  // struts holding the frame up
  for (const sx of [-1, 1]) { const st = put(new S.BoxGeometry(0.07, 0.7, 0.07), woodD, sx * 0.55, 1.05, 0.55); st.rotation.x = -0.5; }
  return { root, rack, muzzles, loaded: [shafts, tubes] };
}
// a singijeon in flight: a long thin shaft, a red paper powder tube near the head; points along +z
export function arrowMesh() {
  const g = new S.Group();
  const s = mesh(new S.CylinderGeometry(0.02, 0.02, 1.2, 4), toon(0xb89a6a), false); s.rotation.x = Math.PI / 2; g.add(s);
  const t = mesh(new S.CylinderGeometry(0.05, 0.05, 0.22, 6), toon(0xa8302a), false); t.rotation.x = Math.PI / 2; t.position.z = 0.42; g.add(t);
  const f = fxMesh(new S.SphereGeometry(0.09, 6, 4), glowMat(0xffb04a, 1)); f.position.z = 0.28; g.add(f);
  return g;
}

// ======================= the samulnori troupe =======================
// white jeogori and baji, a three-colour sash (blue, red, yellow), a white headband; the lead gong player wears a
// black felt hat with a spinning streamer. kind: kkwaenggwari | janggu | buk | jing
export function musician(kind) {
  const h = humanoid({ body: 0xeeeae0, legs: 0xeeeae0, boots: 0x4a3c30, skin: 0xd9a888, hair: 0x1a1412 });
  const tor = h.torso;
  [0x2a4a9a, 0xb02a24, 0xd8b030].forEach((c, i) => {
    const b = mesh(new S.BoxGeometry(0.62, 0.05, 0.035), toon(c)); b.position.set(0, 0.42 - i * 0.055, 0.17 - i * 0.004); b.rotation.z = 0.55; tor.add(b);
    const w = mesh(new S.CylinderGeometry(0.225, 0.225, 0.035, 12), toon(c)); w.position.y = 0.04 + i * 0.035; w.scale.z = 0.86; tor.add(w);
  });
  const extra = {};
  if (kind === "kkwaenggwari") {
    const blk = toon(0x18161a);
    const dome = mesh(new S.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), blk); dome.position.y = 0.05; h.head.add(dome);
    const brim = mesh(new S.CylinderGeometry(0.26, 0.26, 0.025, 14), blk); brim.position.y = 0.05; h.head.add(brim);
    const piv = new S.Group(); piv.position.y = 0.23; h.head.add(piv);
    const st = mesh(new S.BoxGeometry(0.9, 0.015, 0.05), toon(0xf4f0e6), false); st.position.x = 0.45; piv.add(st);
    extra.ribbon = piv;
  } else {
    const band = mesh(new S.TorusGeometry(0.153, 0.022, 4, 16), toon(0xf4f0e6)); band.rotation.x = Math.PI / 2 - 0.15; band.position.y = 0.05; h.head.add(band);
  }
  const gold = toon(0xd0a848), stick = toon(0x8a6a44);
  const mallet = (len, headR) => { const g = new S.Group(); const s = mesh(new S.CylinderGeometry(0.012, 0.012, len, 5), stick); s.position.y = -len / 2; g.add(s); if (headR) { const k = mesh(new S.SphereGeometry(headR, 6, 4), toon(0xe8dcc0)); k.position.y = -len; g.add(k); } return g; };
  let inst = null;
  if (kind === "kkwaenggwari") {
    inst = mesh(new S.CylinderGeometry(0.13, 0.13, 0.03, 16), gold); inst.rotation.x = Math.PI / 2; inst.position.set(0, -0.08, 0.06); h.armL.userData.hand.add(inst);
    h.armR.userData.hand.add(mallet(0.28, 0.025));
  } else if (kind === "janggu") {
    inst = new S.Group();
    const red = toon(0x9a2a22), skin = toon(0xe8dcc0);
    for (const sx of [-1, 1]) { const c = mesh(new S.CylinderGeometry(0.05, 0.17, 0.3, 12), red); c.rotation.z = -sx * Math.PI / 2; c.position.x = sx * 0.15; inst.add(c); const f = mesh(new S.CylinderGeometry(0.19, 0.19, 0.02, 14), skin); f.rotation.z = Math.PI / 2; f.position.x = sx * 0.3; inst.add(f); }
    inst.position.set(0, 0.0, 0.3); tor.add(inst);
    h.armR.userData.hand.add(mallet(0.35, 0)); h.armL.userData.hand.add(mallet(0.3, 0.03));
  } else if (kind === "buk") {
    inst = new S.Group();
    const bd = mesh(new S.CylinderGeometry(0.25, 0.25, 0.3, 16), toon(0x9a2a22)); bd.rotation.z = Math.PI / 2; inst.add(bd);
    for (const sx of [-1, 1]) { const f = mesh(new S.CylinderGeometry(0.255, 0.255, 0.02, 16), toon(0xe8dcc0)); f.rotation.z = Math.PI / 2; f.position.x = sx * 0.16; inst.add(f); }
    inst.position.set(0.05, 0.2, 0.33); tor.add(inst);
    h.armR.userData.hand.add(mallet(0.36, 0));
  } else {
    inst = new S.Group();
    const d = mesh(new S.CylinderGeometry(0.3, 0.3, 0.035, 20), gold); d.rotation.x = Math.PI / 2; inst.add(d);
    const b = mesh(new S.SphereGeometry(0.08, 8, 6), gold); b.scale.z = 0.5; b.position.z = 0.02; inst.add(b);
    inst.position.set(0, -0.1, 0.32); h.armL.userData.hand.add(inst);
    h.armR.userData.hand.add(mallet(0.34, 0.06));
  }
  h.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { h, kind, inst, ...extra };
}

// ======================= the portal =======================
// a swirling pale-blue disc, two counter-rotating rings, three white bands; radius 1 (scale it)
export function portal() {
  const g = new S.Group();
  const u = { time: { value: 0 }, op: { value: 1 } };
  const disc = new S.Mesh(new S.CircleGeometry(1, 48), new S.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: S.AdditiveBlending, side: S.DoubleSide,
    vertexShader: "varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float time; uniform float op; varying vec2 vU;
      void main(){ vec2 p = vU * 2.0 - 1.0; float r = length(p); if (r > 1.0) discard; float a = atan(p.y, p.x);
        float s1 = sin(a * 3.0 + r * 10.0 - time * 6.0) * 0.5 + 0.5, s2 = sin(a * 5.0 - r * 16.0 + time * 3.0) * 0.5 + 0.5;
        vec3 c = mix(vec3(0.25, 0.45, 0.85), vec3(0.75, 0.88, 1.0), s1) * (0.3 + 0.7 * s1 * s2) + vec3(0.92, 0.96, 1.0) * smoothstep(0.5, 0.0, r);
        gl_FragColor = vec4(c * smoothstep(1.0, 0.82, r) * op, 1.0); }`,
  }));
  g.add(disc);
  const rings = [];
  for (const [r, t] of [[1.06, 0.05], [1.18, 0.03]]) { const k = new S.Mesh(new S.TorusGeometry(r, t, 6, 48), glowMat(0xbfe0ff, 0.9)); g.add(k); rings.push(k); }
  const bands = [];
  for (let i = 0; i < 3; i++) { const b = new S.Mesh(new S.TorusGeometry(0.55 + i * 0.15, 0.025, 4, 24, Math.PI * 0.6), glowMat(0xffffff, 0.8)); b.rotation.z = i * 2.1; g.add(b); bands.push(b); }
  toFx(g);
  return { g, u, rings, bands };
}

// ======================= particles =======================
// pooled soft round points with per-particle size, colour and alpha
const PVS = `attribute float aSize; attribute float aAlpha; attribute vec3 aCol; uniform float uScale; uniform float uNear; varying float vA; varying vec3 vC;
void main(){ vC = aCol; vec4 mv = modelViewMatrix * vec4(position, 1.0); vA = aAlpha * (uNear > 0.0 ? smoothstep(uNear * 0.3, uNear, -mv.z) : 1.0); gl_PointSize = aSize * uScale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }`;
const PFS = `varying float vA; varying vec3 vC;
void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0; if (r > 1.0) discard; gl_FragColor = vec4(vC, vA * (1.0 - r * r)); }`;
export class Parts {
  constructor(n, additive) {
    this.n = n; this.i = 0;
    const F = (k) => new Float32Array(n * k);
    Object.assign(this, { pos: F(3), col: F(3), al: F(1), sz: F(1), vel: F(3), life: F(1), max: F(1), s0: F(1), s1: F(1), a0: F(1), grav: F(1), drag: F(1) });
    const g = new S.BufferGeometry();
    g.setAttribute("position", new S.BufferAttribute(this.pos, 3));
    g.setAttribute("aCol", new S.BufferAttribute(this.col, 3));
    g.setAttribute("aAlpha", new S.BufferAttribute(this.al, 1));
    g.setAttribute("aSize", new S.BufferAttribute(this.sz, 1));
    this.u = { uScale: { value: 500 }, uNear: { value: 0 } }; // EV-P2: uNear > 0 fades particles right at the helmet camera
    this.mat = new S.ShaderMaterial({ uniforms: this.u, vertexShader: PVS, fragmentShader: PFS, transparent: true, depthWrite: false, blending: additive ? S.AdditiveBlending : S.NormalBlending });
    this.pts = new S.Points(g, this.mat);
    this.pts.frustumCulled = false;
    this.pts.layers.set(LAYERS.FX);
    this.alive = 0;
  }
  spawn(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a0 = 1, grav = 0, drag = 0) {
    const i = this.i; this.i = (this.i + 1) % this.n;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
    this.life[i] = life; this.max[i] = life; this.s0[i] = s0; this.s1[i] = s1; this.a0[i] = a0; this.grav[i] = grav; this.drag[i] = drag;
  }
  update(dt) {
    let any = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { if (this.al[i]) { this.al[i] = 0; this.sz[i] = 0; } continue; }
      any++;
      this.life[i] -= dt;
      const k = 1 - Math.max(0, this.life[i]) / this.max[i], j = i * 3;
      this.vel[j + 1] -= this.grav[i] * dt;
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[j] *= dr; this.vel[j + 1] *= dr; this.vel[j + 2] *= dr;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      this.sz[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * k;
      this.al[i] = this.life[i] <= 0 ? 0 : this.a0[i] * Math.min(1, k * 10) * (1 - k);
    }
    this.alive = any;
    const a = this.pts.geometry.attributes;
    a.position.needsUpdate = a.aCol.needsUpdate = a.aAlpha.needsUpdate = a.aSize.needsUpdate = true;
  }
  clear() { this.life.fill(0); this.al.fill(0); this.sz.fill(0); }
}
// D-65: event models get a softer toon ramp (shadow side 0.47 instead of 0.31) so the dark side still shows its form
let evGrad = null;
export function eventShading(root) {
  if (!evGrad) {
    const d = new Uint8Array([120, 120, 120, 255, 175, 175, 175, 255, 225, 225, 225, 255, 255, 255, 255, 255]);
    evGrad = new S.DataTexture(d, 4, 1, S.RGBAFormat); evGrad.minFilter = evGrad.magFilter = S.NearestFilter; evGrad.generateMipmaps = false; evGrad.needsUpdate = true;
  }
  root.traverse((k) => { if (k.isMesh && k.material && k.material.isMeshToonMaterial) { k.material.gradientMap = evGrad; k.material.needsUpdate = true; } });
}
// D-69 stopgap (until the asset lane delivers gw_wyrm_skin_*): a procedural tileable scale/wrinkle texture used as the
// colour detail map and bump map of the hide. Grey around 1.0 so the D-68 colour stays the identity.
let skinTex = null, skinSrc = null;
export function wyrmSkin() {
  if (skinTex) return skinTex;
  const N = 256, c = document.createElement("canvas"); c.width = c.height = N; const g = c.getContext("2d");
  g.fillStyle = "#d8d8d8"; g.fillRect(0, 0, N, N);
  let seed = 7; const r = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  // overlapping scales in offset rows, drawn on a 3x3 tiling so the edges wrap
  const rows = 12, cols = 10, sw = N / cols, sh = N / rows;
  for (let y = -1; y <= rows; y++) for (let x = -1; x <= cols; x++) {
    const cx = (x + (y % 2 ? 0.5 : 0)) * sw + (r() - 0.5) * 3, cy = y * sh + (r() - 0.5) * 3, v = 190 + Math.floor(r() * 55);
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      const gr = g.createRadialGradient(cx + ox, cy + oy - sh * 0.2, 1, cx + ox, cy + oy, sw * 0.62);
      gr.addColorStop(0, `rgb(${v},${v},${v})`); gr.addColorStop(0.8, `rgb(${v - 70},${v - 70},${v - 70})`); gr.addColorStop(1, "rgb(70,70,70)");
      g.fillStyle = gr; g.beginPath(); g.ellipse(cx + ox, cy + oy, sw * 0.6, sh * 0.75, 0, 0, Math.PI * 2); g.fill();
    }
  }
  // fine wrinkles
  g.globalAlpha = 0.18; g.strokeStyle = "#202020";
  for (let i = 0; i < 160; i++) { const x = r() * N, y = r() * N; g.lineWidth = 0.6 + r(); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (r() - 0.5) * 20, y + r() * 10, x + (r() - 0.5) * 30, y + (r() - 0.5) * 12); g.stroke(); }
  g.globalAlpha = 1;
  skinSrc = c; const out = document.createElement("canvas"); out.width = out.height = N;
  skinTex = new S.CanvasTexture(out); skinTex.wrapS = skinTex.wrapT = S.RepeatWrapping; skinTex.repeat.set(5, 5); skinTex.anisotropy = 4;
  return skinTex;
}
// D-69 (user: "반투명하게 입힌다면?"): the detail is laid over the base colour at SKIN_K strength (texture lerped toward white),
// the base colour is lifted by the mean darkening so the D-68 value holds at any strength
export const SKIN = { k: 0.45 }; // D-69: 45 %
export function setWyrmSkin(w, k) {
  SKIN.k = k; const t = wyrmSkin(), o = t.image, g = o.getContext("2d");
  g.globalAlpha = 1; g.drawImage(skinSrc, 0, 0, o.width, o.height); g.globalAlpha = 1 - k; g.fillStyle = "#fff"; g.fillRect(0, 0, o.width, o.height); g.globalAlpha = 1; t.needsUpdate = true;
  for (const m of [w.mats.scaleM, w.mats.neckM, ...w.mats.handMs]) {
    m.userData.base = m.userData.base ?? m.color.getHex(); m.color.setHex(m.userData.base).multiplyScalar(1 + 0.25 * k); m.bumpScale = 3 * k;
    if (m.normalMap) m.normalScale.set(0.9 * k, 0.9 * k); // weak relief only: the model's own lines stay readable (D-69)
  }
}
export function applyWyrmSkin(w) {
  const t = wyrmSkin();
  for (const m of [w.mats.scaleM, w.mats.neckM, ...w.mats.handMs]) { m.map = t; m.bumpMap = t; m.needsUpdate = true; }
  setWyrmSkin(w, SKIN.k);
  // the painted detail (EV-SK) replaces the procedural one when it exists
  const im = new Image(); im.onload = () => {
    const N = im.width, c = document.createElement("canvas"); c.width = c.height = N; c.getContext("2d").drawImage(im, 0, 0); skinSrc = c;
    if (t.image.width !== N) { t.dispose(); t.image.width = t.image.height = N; } // full 512 detail (EV-SK), not a 256 downsample
    setWyrmSkin(w, SKIN.k);
  };
  im.onerror = () => {}; im.src = "assets/img/gw/gw_wyrm_skin_detail.png";
  // EV-SK normal map (tangent space, +Y up): soft relief that follows the scales; replaces the bump from the colour detail
  new S.TextureLoader().load("assets/img/gw/gw_wyrm_skin_normal.png", (n) => {
    n.wrapS = n.wrapT = S.RepeatWrapping; n.repeat.copy(t.repeat); n.anisotropy = 4;
    for (const m of [w.mats.scaleM, w.mats.neckM, ...w.mats.handMs]) { m.normalMap = n; m.bumpMap = null; m.needsUpdate = true; }
    setWyrmSkin(w, SKIN.k);
  }, undefined, () => {});
}
