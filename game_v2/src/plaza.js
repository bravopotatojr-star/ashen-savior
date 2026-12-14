// Before Gwanghwamun, in the Joseon era: a small separate zone far east of the map (PLAZA in world.js), reached
// from the white wolf's den. An original, stylized low-poly rendition: a dressed-stone platform with three
// rainbow arches (the middle one larger), a two-storey wooden gate tower under a hip roof of dark tiles with
// white ridges and little guardian figures, red pillars and dancheong under the eaves, a blank name board;
// the raised stone terrace (woldae) with railings before it, a pair of seated haechi, two gate guards with spears,
// torch stands, the palace walls, the wide earthen avenue lined with walled government compounds, and the
// rocky granite peak of Bugaksan with pines behind, the roof of the throne hall showing over the wall.
import { THREE, toon, basic, LAYERS, rng } from "./core.js";
import { PLAZA, WOLDAE, addBox, addCircle, W } from "./world.js";

let scene, O;
// handles for the hidden gate event (gwevent.js): the two gate guards, the ring of light home
export const plazaRefs = { guards: [], ring: null, col: null };
const M = (c, o) => toon(c, o);
function put(geo, mat, x, y, z, cast = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(O.x + x, y, O.z + z);
  m.castShadow = cast; m.receiveShadow = true;
  scene.add(m);
  return m;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const COL = {
  granite: 0xc2bba8, graniteD: 0xa69e8c, red: 0x9a2e24, redD: 0x6e2a22, green: 0x2f6e5a, blue: 0x2a5a8a, tile: 0x3a3e42,
  ridge: 0xe8e4da, plaster: 0xe6dfcc, wood: 0x6a4630, earth: 0xb39874, earthD: 0xa08562,
};

// a hip roof: a frustum from a w0 x d0 eave rectangle up to a w1 x d1 top, a green soffit, white hip ridges
// with a row of small guardian figures (japsang), and the corners swept up
function hipRoof(x, y, z, w0, d0, w1, d1, h, o = {}) {
  const g = new THREE.BufferGeometry();
  const b = [[-w0 / 2, 0, -d0 / 2], [w0 / 2, 0, -d0 / 2], [w0 / 2, 0, d0 / 2], [-w0 / 2, 0, d0 / 2]];
  const t = [[-w1 / 2, h, -d1 / 2], [w1 / 2, h, -d1 / 2], [w1 / 2, h, d1 / 2], [-w1 / 2, h, d1 / 2]];
  const pos = [];
  const quad = (a, c, d, e) => pos.push(...a, ...c, ...d, ...a, ...d, ...e);
  quad(b[1], b[0], t[0], t[1]); quad(b[2], b[1], t[1], t[2]); quad(b[3], b[2], t[2], t[3]); quad(b[0], b[3], t[3], t[0]);
  quad(t[0], t[3], t[2], t[1]);
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  put(g, M(COL.tile), x, y, z);
  // tile courses: thin dark lines running down the long slopes
  if (o.courses !== false) {
    const n = Math.floor(w0 / 0.9);
    for (const s of [-1, 1]) for (let i = 1; i < n; i++) {
      const u = -0.5 + i / n, xb = u * w0, xt = u * w1;
      const a = new THREE.Vector3(O.x + x + xb, y + 0.04, O.z + z + s * d0 / 2), c = new THREE.Vector3(O.x + x + xt, y + h + 0.04, O.z + z + s * d1 / 2);
      const r = new THREE.Mesh(box(0.1, 0.1, a.distanceTo(c)), M(0x2a2e32));
      r.position.copy(a).lerp(c, 0.5); r.lookAt(c); scene.add(r);
    }
  }
  if (o.soffit !== false) { const s = put(new THREE.PlaneGeometry(w0, d0), M(COL.green, { side: THREE.DoubleSide }), x, y - 0.02, z, false); s.rotation.x = Math.PI / 2; }
  for (const [px, pz, w, d] of [[0, -d0 / 2, w0, 0.25], [0, d0 / 2, w0, 0.25], [-w0 / 2, 0, 0.25, d0], [w0 / 2, 0, 0.25, d0]]) put(box(w + 0.1, 0.28, d + 0.1), M(0x2e3236), x + px, y + 0.05, z + pz);
  const fig = o.figures ?? 3, rw = o.ridgeW ?? 0.42;
  for (let i = 0; i < 4; i++) {
    const a = new THREE.Vector3(O.x + x + b[i][0], y + 0.1, O.z + z + b[i][2]), c = new THREE.Vector3(O.x + x + t[i][0], y + h + 0.1, O.z + z + t[i][2]);
    const r = new THREE.Mesh(box(rw, rw, a.distanceTo(c)), M(COL.ridge));
    r.position.copy(a).lerp(c, 0.5); r.lookAt(c); r.castShadow = true; scene.add(r);
    for (let k = 0; k < fig; k++) {
      const f = new THREE.Group(); f.position.copy(a).lerp(c, 0.18 + k * 0.11); f.position.y += rw * 0.7;
      const bd = new THREE.Mesh(box(0.22, 0.3, 0.22), M(0x55595e)); bd.position.y = 0.15; f.add(bd);
      const hd = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 4), M(0x55595e)); hd.position.y = 0.4; f.add(hd);
      scene.add(f);
    }
    const tip = new THREE.Mesh(new THREE.ConeGeometry(rw * 0.7, 1.4, 4), M(COL.ridge));
    const out = new THREE.Vector3(b[i][0], 0, b[i][2]).normalize();
    tip.position.set(O.x + x + b[i][0] + out.x * 0.45, y + 0.45, O.z + z + b[i][2] + out.z * 0.45);
    tip.rotation.set(out.z * 0.9, 0, -out.x * 0.9);
    scene.add(tip);
  }
  if (o.ridge !== false && w1 > 0.5) {
    put(box(w1 + 0.6, 0.75, Math.max(0.7, d1 + 0.2)), M(COL.ridge), x, y + h + 0.3, z);
    // the owl-tail finials at both ends of the main ridge
    for (const sx of [-1, 1]) { const e = put(box(0.55, 1.5, 0.6), M(COL.ridge), x + sx * (w1 / 2 + 0.25), y + h + 0.95, z); e.rotation.z = -sx * 0.28; }
  }
}
// a band of dancheong on a beam: a green base with blue, red and white motifs along it
function beamBand(x, y, z, w, alongX) {
  put(alongX ? box(w, 0.55, 0.5) : box(0.5, 0.55, w), M(COL.green), x, y, z);
  put(alongX ? box(w + 0.2, 0.3, 0.62) : box(0.62, 0.3, w + 0.2), M(COL.blue), x, y + 0.42, z);
  const n = Math.floor(w / 1.2);
  for (let i = 0; i < n; i++) {
    const o = -w / 2 + (i + 0.5) * (w / n);
    const c = [0xb03a2a, 0xe8e2d0, 0x3a7aa8][i % 3];
    put(box(0.3, 0.3, 0.3), M(c), alongX ? x + o : x, y, alongX ? z : z + o, false).scale.set(alongX ? 1 : 1.9, 1, alongX ? 1.9 : 1);
  }
}
// bracket clusters (gongpo): stacked blocks widening upward along a beam
function brackets(x, y, z, w, alongX, n) {
  for (let i = 0; i < n; i++) {
    const o = -w / 2 + (i + 0.5) * (w / n);
    const px = alongX ? x + o : x, pz = alongX ? z : z + o;
    put(box(0.5, 0.25, 0.5), M(COL.green), px, y, pz);
    put(alongX ? box(1.0, 0.22, 0.6) : box(0.6, 0.22, 1.0), M(COL.blue), px, y + 0.24, pz);
    put(alongX ? box(1.5, 0.22, 0.75) : box(0.75, 0.22, 1.5), M(COL.green), px, y + 0.46, pz);
    put(box(0.2, 0.2, 0.2), M(0xb03a2a), px, y + 0.24, pz, false);
  }
}
function pavilionStory(cz, y, w, d, colH, xs) {
  for (const x of xs) for (const z of [-d / 2, d / 2]) { put(new THREE.CylinderGeometry(0.3, 0.34, colH, 10), M(COL.red), x, y + colH / 2, cz + z); put(box(0.8, 0.3, 0.8), M(COL.graniteD), x, y + 0.15, cz + z); }
  for (const z of [-d / 2, d / 2]) {
    // lattice panels in the side bays, the middle bays open
    const mid = (xs.length - 1) / 2;
    for (let i = 0; i < xs.length - 1; i++) {
      if (Math.abs(i + 0.5 - mid) < 1) continue;
      const cx = (xs[i] + xs[i + 1]) / 2, pw = xs[i + 1] - xs[i] - 0.6;
      put(box(pw, colH * 0.7, 0.14), M(COL.redD), cx, y + colH * 0.45, cz + z);
      for (let k = 1; k < 4; k++) put(box(0.08, colH * 0.66, 0.2), M(0x4a2018), cx - pw / 2 + (pw * k) / 4, y + colH * 0.45, cz + z, false);
    }
    beamBand(0, y + colH + 0.25, cz + z, w + 0.6, true);
  }
  for (const x of [xs[0], xs[xs.length - 1]]) beamBand(x, y + colH + 0.25, cz, d + 0.6, false);
  brackets(0, y + colH + 0.95, cz - d / 2, w, true, xs.length * 2 - 1);
  brackets(0, y + colH + 0.95, cz + d / 2, w, true, xs.length * 2 - 1);
  brackets(xs[0], y + colH + 0.95, cz, d, false, 3);
  brackets(xs[xs.length - 1], y + colH + 0.95, cz, d, false, 3);
}
function archShape(w, spring) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, spring); s.absarc(0, spring, w / 2, 0, Math.PI, false); s.lineTo(-w / 2, 0);
  return s;
}
const GZ = -38; // centre of the gate platform (local z)
function buildGate() {
  // the dressed-stone platform (seokchuk) with three rainbow arches (hongyemun), the middle one the largest
  const W = 34, H = 8, D = 13, B = WOLDAE.h;
  const arches = [[0, 5.0, 4.4], [-9.2, 3.8, 3.6], [9.2, 3.8, 3.6]];
  const s = new THREE.Shape();
  s.moveTo(-W / 2, -0.5); s.lineTo(W / 2, -0.5); s.lineTo(W / 2, H); s.lineTo(-W / 2, H); s.lineTo(-W / 2, -0.5);
  for (const [ax, aw, sp] of arches) { const p = new THREE.Path(); p.moveTo(ax - aw / 2, -0.3); p.lineTo(ax + aw / 2, -0.3); p.lineTo(ax + aw / 2, sp); p.absarc(ax, sp, aw / 2, 0, Math.PI, false); p.lineTo(ax - aw / 2, -0.3); s.holes.push(p); }
  const g = new THREE.ExtrudeGeometry(s, { depth: D, bevelEnabled: false, curveSegments: 10 });
  g.translate(0, 0, -D / 2);
  put(g, M(COL.granite), 0, B, GZ);
  addBox(O.x, O.z + GZ, W / 2, D / 2, H + B, true);
  // ashlar courses: staggered joints over the face, a ring of voussoirs round each arch, a cornice
  const fz = GZ + D / 2 + 0.03;
  for (let r = 0; r < 8; r++) {
    const y = B + 0.5 + r;
    put(box(W, 0.06, 0.05), M(COL.graniteD), 0, y, fz, false);
    for (let x = -W / 2 + (r % 2 ? 1.1 : 0.2); x < W / 2; x += 2.2) {
      if (arches.some(([ax, aw, sp]) => Math.abs(x - ax) < aw / 2 + 0.5 && y < sp + aw / 2 + 0.6)) continue;
      put(box(0.06, 1, 0.05), M(COL.graniteD), x, y + 0.5, fz, false);
    }
  }
  for (const [ax, aw, sp] of arches) for (const z of [GZ + D / 2 + 0.06, GZ - D / 2 - 0.06]) put(new THREE.TorusGeometry(aw / 2 + 0.3, 0.3, 5, 18, Math.PI), M(COL.graniteD), ax, B + sp, z);
  put(box(W + 0.8, 0.45, D + 0.8), M(COL.graniteD), 0, B + H + 0.2, GZ);
  // red wooden doors closed inside each passage, studded
  for (const [ax, aw, sp] of arches) {
    const dg = new THREE.ExtrudeGeometry(archShape(aw - 0.05, sp), { depth: 0.3, bevelEnabled: false, curveSegments: 10 });
    put(dg, M(0x8a2a20), ax, B, GZ - 0.2);
    put(box(0.06, sp + aw / 2 - 0.2, 0.36), M(0x3a1a14), ax, B + (sp + aw / 2) / 2, GZ + 0.02, false);
    for (let r = 0; r < 4; r++) for (const sx of [-1, 1]) put(new THREE.SphereGeometry(0.07, 6, 4), M(0xc8a040), ax + sx * aw * 0.25, B + 0.8 + r * (sp / 4), GZ + 0.15, false);
  }
  // the low crenellated parapet (yeojang) round the top of the platform
  const top = B + H;
  for (let i = 0; i < 17; i++) for (const z of [GZ - D / 2 + 0.3, GZ + D / 2 - 0.3]) put(box(1.5, 0.9, 0.5), M(COL.granite), -W / 2 + 1 + i * 2, top + 0.85, z);
  for (let i = 0; i < 6; i++) for (const x of [-W / 2 + 0.3, W / 2 - 0.3]) put(box(0.5, 0.9, 1.5), M(COL.granite), x, top + 0.85, GZ - D / 2 + 1.2 + i * 2.1);
  // the gate tower (munru): two storeys, two hip roofs
  put(box(21, 0.5, 9.2), M(COL.graniteD), 0, top + 0.65, GZ);
  pavilionStory(GZ, top + 0.9, 19.2, 7.2, 4.2, [-9.6, -5.8, -1.9, 1.9, 5.8, 9.6]);
  hipRoof(0, top + 6.6, GZ, 28, 16.5, 19, 7.5, 2.4, { ridge: false, figures: 4 });
  pavilionStory(GZ, top + 9.0, 14.8, 5.6, 3.2, [-7.4, -3.7, 0, 3.7, 7.4]);
  for (const z of [GZ - 3.5, GZ + 3.5]) { put(box(16.4, 0.12, 0.12), M(COL.redD), 0, top + 9.75, z, false); for (let x = -8; x <= 8; x += 1) put(box(0.08, 0.6, 0.08), M(COL.redD), x, top + 9.45, z, false); }
  hipRoof(0, top + 13.6, GZ, 24.5, 13, 14.5, 1.0, 4.0, { figures: 5 });
  // the name board under the upper eave, left dark and blank
  put(box(4.6, 1.6, 0.2), M(0x1c1612), 0, top + 11.4, GZ + 2.95, false);
  put(box(4.1, 1.15, 0.05), M(0x2a221c), 0, top + 11.4, GZ + 3.08, false);
  // the palace walls (gungjang): a stone base, a plastered upper part, a tiled cap
  for (const sx of [-1, 1]) {
    for (const [x0, z0, x1, z1] of [[17, GZ, 75, GZ], [75, GZ, 75, -120]]) {
      const xa = sx * x0, xb = sx * x1, cx = (xa + xb) / 2, cz = (z0 + z1) / 2, alongX = z0 === z1;
      const w = alongX ? Math.abs(xb - xa) : 1.8, d = alongX ? 1.8 : Math.abs(z1 - z0);
      put(box(w, 2.6, d), M(0xb0a894), cx, 1.3, cz);
      put(box(alongX ? w : 1.5, 2.2, alongX ? 1.5 : d), M(COL.plaster), cx, 3.7, cz);
      hipRoof(cx, 4.8, cz, alongX ? w : 3.2, alongX ? 3.2 : d, alongX ? w - 1.2 : 0.4, alongX ? 0.4 : d - 1.2, 0.9, { soffit: false, figures: 0, ridgeW: 0.3, courses: false });
      if (alongX && x0 === 17) addBox(O.x + cx, O.z + cz, w / 2, 1.1, 5, true);
    }
  }
}
// the raised stone terrace before the gate, with railing posts and rails, and a ramp down the middle
function buildWoldae() {
  const W = WOLDAE, hw = W.hw, h = W.h, zc = (W.z0 + W.z1) / 2, d = W.z1 - W.z0;
  put(box(hw * 2, h, d), M(COL.granite), 0, h / 2, zc);
  put(box(hw * 2 + 0.3, 0.12, d + 0.1), M(COL.graniteD), 0, h - 0.02, zc, false);
  // the slightly raised royal path down the middle
  put(box(3.4, 0.08, d + 0.2), M(0xd2cbb8), 0, h + 0.03, zc, false);
  for (let z = W.z0 + 1.2; z < W.z1; z += 1.6) put(box(hw * 2, 0.02, 0.05), M(COL.graniteD), 0, h + 0.01, z, false);
  // the ramp
  const rg = new THREE.BoxGeometry(W.rampW * 2, 0.2, Math.hypot(W.ramp, h));
  const ramp = put(rg, M(0xcac2ae), 0, h / 2 - 0.08, W.z1 + W.ramp / 2);
  ramp.rotation.x = Math.atan2(h, W.ramp);
  // stone railings (nangan): posts, a top rail and a lower rail, open where the ramp comes up
  const rail = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 2));
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n;
      put(box(0.32, 1.1, 0.32), M(COL.granite), x, h + 0.55, z);
      put(new THREE.SphereGeometry(0.2, 6, 4), M(COL.granite), x, h + 1.2, z);
    }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, along = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    for (const [y, t] of [[h + 0.95, 0.16], [h + 0.35, 0.22]]) put(along ? box(len, t, t) : box(t, t, len), M(COL.graniteD), cx, y, cz);
    addBox(O.x + cx, O.z + cz, along ? len / 2 : 0.25, along ? 0.25 : len / 2, h + 1.2, false);
  };
  rail(-hw, W.z0 + 0.5, -hw, W.z1);
  rail(hw, W.z0 + 0.5, hw, W.z1);
  rail(-hw, W.z1, -W.rampW - 0.2, W.z1);
  rail(W.rampW + 0.2, W.z1, hw, W.z1);
}
// a seated haechi on its plinth facing out down the avenue: lion-like, curly mane, one horn, big round eyes
function haechi(x, z) {
  const st = M(0xc8c0b0), dk = M(0xa0988a), eyeD = M(0x2a2622);
  put(box(2.4, 1.4, 3.4), M(COL.graniteD), x, 0.7, z);
  put(box(2.7, 0.25, 3.7), M(COL.granite), x, 1.5, z);
  const s = (r, sx, sy, sz, px, py, pz, m = st) => { const k = put(new THREE.SphereGeometry(r, 10, 8), m, x + px, py, z + pz); k.scale.set(sx, sy, sz); return k; };
  // haunches and tail, the chest upright on straight forelegs
  s(0.8, 1.05, 0.75, 1.1, 0, 2.2, -0.6);
  const torso = put(new THREE.CapsuleGeometry(0.58, 0.9, 3, 10), st, x, 2.8, z + 0.1); torso.rotation.x = -0.45;
  for (const sx of [-1, 1]) {
    put(new THREE.CylinderGeometry(0.2, 0.24, 1.4, 8), st, x + sx * 0.38, 2.25, z + 0.85);
    s(0.26, 1, 0.6, 1.3, sx * 0.38, 1.7, 1.02, dk);
    s(0.32, 1, 0.65, 1.35, sx * 0.68, 1.76, -0.2, dk);
  }
  // the head: a wide face ringed by a curled mane, big eyes, a broad nose, a single horn on top
  s(0.62, 1.1, 0.95, 1, 0, 3.95, 0.72);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; s(0.22, 1, 1, 0.8, Math.cos(a) * 0.68, 3.95 + Math.sin(a) * 0.64, 0.45, dk); }
  for (let i = 0; i < 5; i++) s(0.2, 1, 1, 0.8, (i - 2) * 0.26, 3.2, 0.2 - Math.abs(i - 2) * 0.05, dk); // curls down the chest
  s(0.36, 1.25, 0.75, 0.85, 0, 3.68, 1.22);
  s(0.16, 1.3, 0.8, 0.8, 0, 3.78, 1.52, dk);
  put(box(0.62, 0.06, 0.1), eyeD, x, 3.5, z + 1.5, false);
  for (const sx of [-1, 1]) { s(0.17, 1, 1, 0.8, sx * 0.26, 4.08, 1.22); s(0.08, 1, 1, 1, sx * 0.26, 4.08, 1.35, eyeD); put(box(0.32, 0.08, 0.14), dk, x + sx * 0.26, 4.28, z + 1.2); s(0.14, 0.7, 1, 0.5, sx * 0.55, 4.4, 0.6, dk); }
  const horn = put(new THREE.ConeGeometry(0.12, 0.5, 6), dk, x, 4.75, z + 0.75);
  horn.rotation.x = 0.35;
  const tail = put(new THREE.TorusGeometry(0.34, 0.12, 6, 12, Math.PI * 1.5), dk, x, 2.7, z - 1.3);
  tail.rotation.y = Math.PI / 2;
  addCircle(O.x + x, O.z + z, 1.6);
}
// a wooden torch stand: a tall post with an iron fire basket
function torchStand(x, z, y0 = 0) {
  put(new THREE.CylinderGeometry(0.09, 0.12, 2.6, 6), M(COL.wood), x, y0 + 1.3, z);
  for (let i = 0; i < 3; i++) { const l = put(box(0.08, 0.9, 0.08), M(COL.wood), x + Math.cos(i * 2.1) * 0.3, y0 + 0.35, z + Math.sin(i * 2.1) * 0.3); l.rotation.set(Math.sin(i * 2.1) * 0.5, 0, -Math.cos(i * 2.1) * 0.5); }
  put(new THREE.CylinderGeometry(0.32, 0.18, 0.4, 8, 1, true), M(0x2a2622, { side: THREE.DoubleSide }), x, y0 + 2.7, z);
  const f = put(new THREE.ConeGeometry(0.26, 0.75, 7), M(0xffb050, { emissive: 0xff8a30, ei: 1.4 }), x, y0 + 3.15, z, false);
  f.layers.set(LAYERS.FX);
  // lit at dusk: joins the fire-light pool and gets a glow
  W.fires.push({ x: O.x + x, y: y0 + 3.1, z: O.z + z, gy: y0, power: 0.9, flame: f, on: true });
  addCircle(O.x + x, O.z + z, 0.3);
}
// a gate guard: a felt hat (jeollip) with a red tassel, a dark blue coat (cheollik) with a full skirt, a spear
function guard(x, z, yaw, y0 = 0) {
  const g = new THREE.Group();
  const skin = M(0xd8b48c), coat = M(0x2a3450), belt = M(0xb03a2a), blk = M(0x1c1a1c);
  const add = (geo, m, px, py, pz) => { const k = new THREE.Mesh(geo, m); k.position.set(px, py, pz); k.castShadow = true; g.add(k); return k; };
  for (const sx of [-1, 1]) add(box(0.2, 0.25, 0.34), blk, sx * 0.14, 0.12, 0.04);
  add(new THREE.CylinderGeometry(0.3, 0.55, 1.05, 10), coat, 0, 0.75, 0);
  add(new THREE.CylinderGeometry(0.27, 0.3, 0.6, 10), coat, 0, 1.55, 0);
  add(new THREE.CylinderGeometry(0.31, 0.31, 0.1, 10), belt, 0, 1.28, 0);
  for (const sx of [-1, 1]) { const a = add(new THREE.CylinderGeometry(0.09, 0.12, 0.7, 6), coat, sx * 0.36, 1.5, 0.05); a.rotation.z = sx * 0.15; add(new THREE.SphereGeometry(0.08, 6, 4), skin, sx * 0.42, 1.13, 0.08); }
  add(new THREE.SphereGeometry(0.2, 10, 8), skin, 0, 2.05, 0);
  add(new THREE.CylinderGeometry(0.46, 0.46, 0.04, 14), blk, 0, 2.2, 0);
  add(new THREE.SphereGeometry(0.18, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), blk, 0, 2.21, 0);
  add(new THREE.ConeGeometry(0.09, 0.2, 6), belt, 0, 2.45, 0);
  for (const sx of [-1, 1]) add(new THREE.SphereGeometry(0.03, 4, 4), blk, sx * 0.07, 2.08, 0.18);
  // the spear held upright in the right hand
  add(new THREE.CylinderGeometry(0.03, 0.03, 3.0, 5), M(COL.wood), 0.42, 1.5, 0.1);
  add(new THREE.ConeGeometry(0.06, 0.35, 4), M(0xb8bcc0), 0.42, 3.15, 0.1);
  add(new THREE.SphereGeometry(0.07, 6, 4), belt, 0.42, 2.9, 0.1);
  g.position.set(O.x + x, y0, O.z + z); g.rotation.y = yaw;
  scene.add(g);
  plazaRefs.guards.push(g);
  addCircle(O.x + x, O.z + z, 0.4);
}
// a walled government compound (gwana) beside the avenue: a plastered wall with a tiled cap, a gate, tiled halls
function compound(side, z0, z1, r) {
  const wx = side * 29, len = z1 - z0, cz = (z0 + z1) / 2;
  const gz = cz + (r() - 0.5) * len * 0.3;
  for (const [a, b] of [[z0, gz - 1.8], [gz + 1.8, z1]]) {
    const l = b - a, c = (a + b) / 2;
    put(box(1.2, 1.0, l), M(0xa89c86), wx, 0.5, c);
    put(box(1.0, 1.6, l), M(COL.plaster), wx, 1.8, c);
    hipRoof(wx, 2.6, c, 2.2, l, 0.3, l - 0.6, 0.7, { soffit: false, figures: 0, ridgeW: 0.24, courses: false });
  }
  addBox(PLAZA.x + wx, PLAZA.z + cz, 0.6, len / 2, 3, true);
  // the compound gate: two red posts and a little roof, doors ajar
  for (const s of [-1, 1]) put(new THREE.CylinderGeometry(0.18, 0.2, 3, 8), M(COL.red), wx, 1.5, gz + s * 1.7);
  hipRoof(wx, 3.2, gz, 3.0, 4.6, 0.4, 2.6, 1.0, { figures: 0, ridgeW: 0.26, courses: false });
  for (const s of [-1, 1]) { const d = put(box(0.12, 2.6, 1.6), M(0x7a3a26), wx + side * 0.5, 1.3, gz + s * 1.2); d.rotation.y = s * side * 0.6; }
  // the halls inside
  const n = len > 26 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const hz = z0 + (len * (i + 0.5)) / n, w = 7 + r() * 3, d = Math.min(len / n - 4, 9 + r() * 4), hx = side * (29 + 3 + w / 2 + r() * 3);
    put(box(w + 0.8, 0.6, d + 0.8), M(COL.granite), hx, 0.3, hz);
    for (const sx of [-1, 1]) for (const sz of [-1, 0, 1]) put(new THREE.CylinderGeometry(0.17, 0.2, 2.8, 8), M(COL.wood), hx + sx * w / 2, 2, hz + sz * d / 2);
    put(box(w - 0.3, 2.5, d - 0.3), M(COL.plaster), hx, 1.95, hz);
    for (let k = -1; k <= 1; k++) put(box(0.1, 1.6, 1.3), M(0x8a5a3a), hx - side * (w / 2 - 0.1), 1.8, hz + k * d / 3.2, false);
    put(box(w + 0.2, 0.35, d + 0.2), M(COL.green), hx, 3.35, hz);
    hipRoof(hx, 3.55, hz, w + 3, d + 3, w * 0.5, 0.5, 2.0, { figures: 0, ridgeW: 0.32 });
  }
}
// a pine: a crooked trunk with flat layered crowns
function pine(x, z, r, s = 1) {
  const tr = put(new THREE.CylinderGeometry(0.16 * s, 0.26 * s, 3.4 * s, 6), M(0x6a4a3a), x, 1.7 * s, z);
  tr.rotation.z = (r() - 0.5) * 0.3;
  for (let i = 0; i < 3; i++) { const c = put(new THREE.CylinderGeometry((1.6 - i * 0.4) * s, (1.9 - i * 0.4) * s, 0.55 * s, 7), M(i % 2 ? 0x3e5a3a : 0x46653e), x + (r() - 0.5) * 0.6 * s, (2.8 + i * 0.75) * s, z + (r() - 0.5) * 0.6 * s); c.rotation.y = r() * 3; }
}
export function buildPlaza(sc) {
  scene = sc;
  O = { x: PLAZA.x, z: PLAZA.z };
  const r = rng(321);
  // the land around, then the packed-earth avenue (Yukjo-geori), worn in patches
  const land = put(new THREE.PlaneGeometry(1400, 1400), M(0x7a7a58), 0, 0, 0, false); land.rotation.x = -Math.PI / 2; land.position.y = -0.05;
  put(box(58, 0.1, 190), M(COL.earth), 0, -0.04, 55, false);
  for (let i = 0; i < 40; i++) { const p = put(new THREE.CircleGeometry(0.4 + r() * 1.4, 7), M(r() < 0.5 ? COL.earthD : 0xc0a682), (r() - 0.5) * 52, 0.02, -14 + r() * 130, false); p.rotation.x = -Math.PI / 2; }
  // a stone gutter along each side of the avenue in front of the compounds
  for (const sx of [-1, 1]) put(box(0.9, 0.15, 150), M(COL.graniteD), sx * 27.8, 0.02, 58, false);
  buildGate();
  buildWoldae();
  haechi(-19, -24); haechi(19, -24);
  guard(-6.2, -29.2, 0, WOLDAE.h); guard(6.2, -29.2, 0, WOLDAE.h);
  torchStand(-12.5, -29, WOLDAE.h); torchStand(12.5, -29, WOLDAE.h); torchStand(-5, -13); torchStand(5, -13);
  // government compounds down both sides of the avenue
  for (const side of [-1, 1]) { let z = -14; while (z < 120) { const len = 22 + r() * 12; compound(side, z, z + len, r); z += len + 2; } }
  // Bugaksan behind the palace: a steep granite peak with pines clinging to it, lower green ridges to either side
  const peak = put(new THREE.IcosahedronGeometry(1, 1), M(0x9a968a), 0, -10, -230, false); peak.scale.set(80, 95, 60);
  const cap = put(new THREE.IcosahedronGeometry(1, 0), M(0xb4b0a4), 6, 70, -225, false); cap.scale.set(30, 22, 26); cap.rotation.y = 0.6;
  for (const [x, z, sx, sy, sz, c] of [[-120, -230, 100, 55, 80, 0x5a6a48], [130, -225, 100, 52, 80, 0x5a6a48], [-40, -340, 170, 85, 90, 0x76848a], [140, -340, 140, 70, 90, 0x7a888e], [-250, -160, 120, 45, 120, 0x627050], [260, -150, 120, 48, 120, 0x627050]]) {
    const m = put(new THREE.IcosahedronGeometry(1, 1), M(c), x, -sy * 0.25, z, false);
    m.scale.set(sx, sy, sz); m.rotation.y = x * 0.01;
  }
  for (let i = 0; i < 60; i++) { const a = r() * Math.PI * 2, d = 40 + r() * 45; const x = Math.cos(a) * d * 1.1, z = -225 + Math.sin(a) * d * 0.5 + 20; const c = put(new THREE.ConeGeometry(3 + r() * 2, 8 + r() * 5, 6), M(0x34502e), x, 0, z, false); c.position.y = Math.max(4, 60 - d + r() * 8); }
  // pines in the palace grounds behind the walls
  for (let i = 0; i < 22; i++) { const x = (r() - 0.5) * 140, z = -50 - r() * 60; if (Math.abs(x) < 30 && z > -110) continue; pine(x, z, r, 1.6); }
  // the throne hall's roof showing over the gate from far inside the palace
  put(box(30, 3, 16), M(COL.granite), 0, 1.5, -125);
  put(box(26, 7, 12), M(COL.red), 0, 6.5, -125);
  hipRoof(0, 10.5, -125, 36, 22, 24, 10, 3.0, { figures: 4, courses: false });
  put(box(26, 3, 12), M(COL.red), 0, 15, -125);
  hipRoof(0, 16.5, -125, 32, 18, 20, 1.0, 5.0, { figures: 5, courses: false });
  // the ring of light that leads back to the wolf den
  const ring = put(new THREE.RingGeometry(1.6, 2.1, 36), basic(0xcfe8ff, { opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }), 0, 0.1, 67, false);
  ring.rotation.x = -Math.PI / 2; ring.layers.set(LAYERS.FX);
  const col = put(new THREE.CylinderGeometry(1.5, 1.9, 7, 20, 1, true), basic(0xe8f4ff, { opacity: 0.2, depthWrite: false, side: THREE.FrontSide }), 0, 3.5, 67, false); // front faces only: arriving inside it must not wash the screen white
  col.layers.set(LAYERS.FX);
  plazaRefs.ring = ring; plazaRefs.col = col;
}
