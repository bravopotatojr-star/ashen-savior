// Characters and props built from primitive shapes, plus procedural animation.
import { THREE, toon, basic, LAYERS } from "./core.js";

const S = THREE;
function mesh(geo, mat, cast = true) {
  const m = new S.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
}
const box = (w, h, d) => new S.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 8) => new S.CylinderGeometry(rt, rb, h, seg);
const cap = (r, l, seg = 8) => new S.CapsuleGeometry(r, l, 2, seg);
const sph = (r, ws = 10, hs = 8) => new S.SphereGeometry(r, ws, hs);
const cone = (r, h, seg = 8) => new S.ConeGeometry(r, h, seg);

// ======================= humanoids =======================
// merge several transformed geometries into one (one draw call per material per joint)
const _mm = new S.Matrix4(), _mq = new S.Quaternion(), _me = new S.Euler(), _mv = new S.Vector3(), _ms = new S.Vector3();
// parts: [geo, [x,y,z]?, [rx,ry,rz]?, [sx,sy,sz]?, color?] - a colour on any part adds vertex colours (use a vc material)
const _mc = new S.Color();
function merge(parts) {
  const pos = [], nor = [], uv = [], col = [];
  const hasCol = parts.some((q) => q[4] != null);
  let n = 0;
  for (const [g0, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], c] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    g0.dispose();
    _mm.compose(_mv.set(p[0], p[1], p[2]), _mq.setFromEuler(_me.set(r[0], r[1], r[2])), _ms.set(s[0], s[1], s[2]));
    g.applyMatrix4(_mm);
    const cnt = g.attributes.position.count;
    pos.push(g.attributes.position.array); nor.push(g.attributes.normal.array);
    uv.push(g.attributes.uv ? g.attributes.uv.array : new Float32Array(cnt * 2));
    if (hasCol) { _mc.set(c ?? 0xffffff); const a = new Float32Array(cnt * 3); for (let i = 0; i < cnt; i++) { a[i * 3] = _mc.r; a[i * 3 + 1] = _mc.g; a[i * 3 + 2] = _mc.b; } col.push(a); }
    n += cnt;
    g.dispose();
  }
  const cat = (list, k) => { const a = new Float32Array(n * k); let o = 0; for (const x of list) { a.set(x, o); o += x.length; } return a; };
  const out = new S.BufferGeometry();
  out.setAttribute("position", new S.BufferAttribute(cat(pos, 3), 3));
  out.setAttribute("normal", new S.BufferAttribute(cat(nor, 3), 3));
  out.setAttribute("uv", new S.BufferAttribute(cat(uv, 2), 2));
  if (hasCol) out.setAttribute("color", new S.BufferAttribute(cat(col, 3), 3));
  out.computeBoundingSphere();
  return out;
}
const segS = (r, ws, hs, p0, pl, t0, tl) => new S.SphereGeometry(r, ws, hs, p0, pl, t0, tl);

// ---------- rim light: a fresnel edge added to character toon materials (CA-06) ----------
// hero: cool blue-white rim, strong; everyone else a soft warm-grey rim
export const RIM = { hero: [0xa8c8ff, 0.62], other: [0xe6dccb, 0.34] };
function rimify(m, col, k) {
  if (!m || !m.isMeshToonMaterial) return;
  if (m.userData.rim) { m.userData.rim.c.value.set(col); m.userData.rim.k.value = k; return; }
  const u = { c: { value: new S.Color(col) }, k: { value: k } };
  m.userData.rim = u;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.rimC = u.c; sh.uniforms.rimK = u.k;
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 rimC;\nuniform float rimK;")
      .replace("#include <opaque_fragment>", "float rimF = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);\noutgoingLight += rimC * rimK * rimF * rimF * diffuseColor.a;\n#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => "rim";
}

// ---------- skin: one skinned mesh per material for the whole rig, the joints are its bones (TE-05) ----------
// The joint groups stay exactly as they were (names, API, poses); every static mesh under them is folded into
// one SkinnedMesh whose vertices are rigidly bound (weight 1) to the nearest joint above them. Plain toon meshes
// share one vertex-coloured material, other materials get one skinned mesh each. The weapon and off-hand are
// skinned on their own so actors.js can still hide them. Face patches and glowing bits (eyes, lantern flame) are
// drawn in the colour pass only (FX layer: no normals/outline pass, no shadow pass), the skull stays as an
// invisible measuring marker. Result: about 3 meshes per rig instead of 15-40.
const FX_LAYER = LAYERS.FX;
function skinPart(h, top, stopAt, vcMat, used) {
  top.updateMatrixWorld(true);
  const bones = [], bIdx = new Map(), take = [];
  const walk = (o, joint) => {
    if (o !== top && stopAt.has(o)) return;
    let j = joint;
    if (!o.isMesh) { bIdx.set(o, bones.length); bones.push(o); j = o; }
    else if (o.userData.face || o.userData.keep || (o.material && o.material.emissive && o.material.emissive.getHex() !== 0)) {
      o.layers.set(FX_LAYER); o.castShadow = false; o.userData.noShadow = true; // colour pass only
    } else if (o.visible && o.material && o.material.isMeshToonMaterial && !o.material.map && !o.material.transparent) take.push([o, j]);
    for (const c of o.children) walk(c, j);
  };
  walk(top, top);
  if (!take.length) return;
  const inv = new S.Matrix4().copy(top.matrixWorld).invert(), m4 = new S.Matrix4(), nm = new S.Matrix3();
  const buckets = new Map();
  for (const it of take) { const mt = it[0].material; const key = mt.emissive.getHex() === 0 && !mt.userData.noBake ? "vc" : mt.uuid; if (!buckets.has(key)) buckets.set(key, []); buckets.get(key).push(it); }
  for (const [key, list] of buckets) {
    const isVc = key === "vc";
    const pos = [], nor = [], uv = [], col = [], si = [];
    let n = 0, cast = false;
    for (const [c, j] of list) {
      m4.multiplyMatrices(inv, c.matrixWorld); nm.getNormalMatrix(m4);
      const geo = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone();
      geo.applyMatrix4(m4);
      const cnt = geo.attributes.position.count;
      pos.push(geo.attributes.position.array); nor.push(geo.attributes.normal.array);
      uv.push(geo.attributes.uv ? geo.attributes.uv.array : new Float32Array(cnt * 2));
      if (isVc) {
        if (c.material.vertexColors && geo.attributes.color) col.push(geo.attributes.color.array);
        else { const cc = c.material.color, a = new Float32Array(cnt * 3); for (let i = 0; i < cnt; i++) { a[i * 3] = cc.r; a[i * 3 + 1] = cc.g; a[i * 3 + 2] = cc.b; } col.push(a); }
      }
      const b = bIdx.get(j), ix = new Uint16Array(cnt * 4); for (let i = 0; i < cnt; i++) ix[i * 4] = b; si.push(ix);
      n += cnt; cast = cast || c.castShadow;
      geo.dispose();
      if (c.userData.skull) { c.visible = false; c.userData.marker = true; } // kept for measuring (no draw call)
      else { c.parent.remove(c); c.geometry.dispose(); }
    }
    const cat = (arr, k, T = Float32Array) => { const a = new T(n * k); let o = 0; for (const x of arr) { a.set(x, o); o += x.length; } return a; };
    const w = new Float32Array(n * 4); for (let i = 0; i < n; i++) w[i * 4] = 1;
    const out = new S.BufferGeometry();
    out.setAttribute("position", new S.BufferAttribute(cat(pos, 3), 3));
    out.setAttribute("normal", new S.BufferAttribute(cat(nor, 3), 3));
    out.setAttribute("uv", new S.BufferAttribute(cat(uv, 2), 2));
    if (isVc) out.setAttribute("color", new S.BufferAttribute(cat(col, 3), 3));
    out.setAttribute("skinIndex", new S.Uint16BufferAttribute(cat(si, 4, Uint16Array), 4));
    out.setAttribute("skinWeight", new S.Float32BufferAttribute(w, 4));
    const mat = isVc ? vcMat : list[0][0].material;
    const sm = new S.SkinnedMesh(out, mat);
    sm.castShadow = cast; sm.receiveShadow = true; sm.userData.skin = true;
    top.add(sm); sm.updateMatrixWorld(true);
    sm.bind(new S.Skeleton(bones), sm.matrixWorld);
    // the bind-pose bounds, padded: limbs swing out of them while the rig moves (frustum culling stays on)
    out.computeBoundingSphere(); sm.boundingSphere = out.boundingSphere.clone(); sm.boundingSphere.radius *= 1.6;
    used.add(mat);
  }
}
function bakeRig(h) {
  const used = new Set(), mine = new Set(h.mats);
  const vcMat = toon(0xffffff, { unique: true, vc: true, side: S.DoubleSide });
  const apart = [h.weapon, h.offhand].filter(Boolean);
  skinPart(h, h.root, new Set(apart), vcMat, used);
  for (const p of apart) skinPart(h, p, new Set(), vcMat, used);
  // the flash list: the rig's own materials still in use (glow materials stay out of it)
  const flash = new Set([vcMat]);
  h.root.traverse((o) => { if (o.isMesh && o.visible && (mine.has(o.material) || o.material === vcMat)) flash.add(o.material); });
  h.mats = [...flash];
  return h;
}
function finishRig(h, hero) {
  const [c, k] = hero ? RIM.hero : RIM.other;
  for (const m of h.mats) rimify(m, c, k);
  return h;
}

// V2 height table (metres, feet to crown, hats and weapons excluded). V1 logical px x 0.04825 (hero 40 px = 1.93 m).
// heads = head-heights per body. Roles are read from the look options (actors.js LOOK), or given as o.role.
const ROLE = {
  hero: { h: 1.93, heads: 6.5, base: "normal", tabard: true, lining: 0x7a1c18 },
  leader: { h: 1.93, heads: 6.5, base: "normal", pal: { robe: 0xb4ab98, body: 0xa69e8c } }, // plain undyed linen: an ordinary man
  bandit: { h: 1.83, heads: 6.3, base: "angry", tunic: true, bandana: true, shoulderCape: 0x4a3a2c }, // CA-05: head knot + one-shoulder cape
  cultist: { h: 1.83, heads: 6.3, base: "angry", mantle: true, pal: { hood: 0x856658, body: 0x684c43, robe: 0x49352e } }, // dull rust-brown family, art-direction 7-8 (D-07)
  xbow: { h: 1.83, heads: 6.3, base: "angry", tunic: true },
  spearman: { h: 1.83, heads: 6.3, base: "angry", mantle: true },
  owner: { h: 1.83, heads: 6.3, base: "normal", tunic: true, mantle: true, furWrap: 0x9a8a72 }, // CA-05: fur shoulder wrap
  villager_m: { h: 1.83, heads: 6.3, base: "normal", tunic: true, vest: 0x3a2a1e, cap: 0x8a7a5e, pal: { body: 0x8a7f6a } }, // CA-05: short vest + soft cap; mid shirt, dark vest (CA-06)
  fisher: { h: 1.83, heads: 6.3, base: "normal", tunic: true, strawHat: true },
  smith: { h: 1.91, heads: 6.4, base: "normal", broad: 1.62, apronFlap: true },
  villager_f: { h: 1.74, heads: 6.2, base: "normal", female: true, apronFlap: true, pal: { body: 0x46302a, robe: 0x3a2824, apron: 0x7a7060 } }, // darker dress and apron: reads on both the pale square and the dark lane (CA-06)
  innkeeper: { h: 1.74, heads: 6.2, base: "normal", female: true, apronFlap: true, bun: true, pal: { body: 0x4a3228, apron: 0x9c907a } }, // darker dress, linen-grey apron (CA-06)
  elder: { h: 1.66, heads: 6.0, base: "normal", hunch: 0.2 },
  kid_boy: { h: 1.30, heads: 4.5, base: "normal", kid: true, tunic: true, pal: { body: 0x3a4a66 } }, // deep slate tunic under the white kerchief (MS-04): reads dark on the pale village ground (CA-06)
  kid_girl: { h: 1.30, heads: 4.5, base: "normal", kid: true, female: true, braid: true },
  gateknight: { h: 2.22, heads: 6.8, base: "angry" },
  axechief: { h: 2.17, heads: 6.6, base: "angry", tunic: true },
  witch: { h: 1.80, heads: 6.3, fitTop: 2.03, base: "angry", female: true, noEyes: true },
  adult: { h: 1.83, heads: 6.3, base: "normal" },
  statue: { base: "normal", noFace: true, noRim: true }, // the cathedral angel: carved stone keeps its own o.scale (1.6), no painted face
};
function roleOf(o) {
  if (o.role) return o.role;
  const w = o.weapon;
  if (w === "greatsword" || w === "mace") return "hero";
  if (w === "staff") return "leader";
  if (w === "knightmace") return "gateknight";
  if (w === "battleaxe") return "axechief";
  if (w === "witchstaff") return "witch";
  if (w === "sword") return "bandit";
  if (w === "dagger") return "cultist";
  if (w === "crossbow") return "xbow";
  if (w === "spear") return "spearman";
  if ((o.scale || 1) < 0.75) return o.longHair ? "kid_girl" : "kid_boy";
  if (w === "stick") return "owner";
  if (o.apron && o.sleeve) return "smith";
  if (o.apron && o.bulky) return "innkeeper";
  if (o.apron || o.longHair) return "villager_f";
  if (o.helmet) return "fisher";
  if (o.robe && o.beard) return "elder";
  if (o.beard) return "villager_m";
  return "adult";
}

// ---------- faces: eyes, brows, mouth painted on a canvas, laid on the front of the head ----------
const FACE_PX = 128;
const faceCache = new Map();
const css = (c) => "#" + c.toString(16).padStart(6, "0");
function shade(c, k) { const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255; return (Math.min(255, r * k) << 16) | (Math.min(255, g * k) << 8) | Math.min(255, b * k); }
// expr: normal | angry | fear | closed
function faceTexture(expr, f) {
  const key = [expr, f.brow, f.iris, f.skin, f.noEyes ? 1 : 0, f.kid ? 1 : 0, f.female ? 1 : 0].join("|");
  if (faceCache.has(key)) return faceCache.get(key);
  const cv = document.createElement("canvas"); cv.width = cv.height = FACE_PX;
  const g = cv.getContext("2d");
  g.lineCap = "round"; g.lineJoin = "round";
  const ink = "#1a1210", lid = f.noEyes ? "#120c0c" : ink;
  const ey = 65, big = f.kid ? 1.18 : 1;
  for (const s of [-1, 1]) {
    const cx = 64 + s * 26 * (f.kid ? 1.05 : 1), inner = -s; // inner = toward the nose
    const ew = 9.5 * big, eh = (expr === "fear" ? 7.5 : expr === "angry" ? 4.6 : 6) * big;
    // brows: normal soft arch, angry inner end pressed down, fear inner end lifted
    const bIn = expr === "angry" ? 49 : expr === "fear" ? 37 : 45, bOut = expr === "angry" ? 39 : expr === "fear" ? 45 : 43;
    g.strokeStyle = css(f.brow); g.lineWidth = f.female || f.kid ? 3.2 : 4.4;
    g.beginPath(); g.moveTo(cx + inner * 11, bIn); g.quadraticCurveTo(cx, Math.min(bIn, bOut) - (expr === "fear" ? 1 : 3), cx - inner * 12, bOut); g.stroke();
    if (f.noEyes) { // the witch: sunken dark sockets under her glowing eyes
      g.fillStyle = "rgba(20,12,16,0.85)"; g.beginPath(); g.ellipse(cx, ey, ew + 2, eh + 3, 0, 0, Math.PI * 2); g.fill();
      continue;
    }
    if (expr === "closed") { // a soft downward lid line
      g.strokeStyle = ink; g.lineWidth = 3;
      g.beginPath(); g.moveTo(cx - ew, ey); g.quadraticCurveTo(cx, ey + 4, cx + ew, ey); g.stroke();
      continue;
    }
    // white, iris, pupil, catchlight, then a heavy upper lid
    g.save();
    g.beginPath(); g.ellipse(cx, ey, ew, eh, 0, 0, Math.PI * 2); g.closePath(); g.clip();
    g.fillStyle = "#ece6dc"; g.fillRect(cx - ew, ey - eh, ew * 2, eh * 2);
    const ir = expr === "fear" ? 3.6 * big : 5.2 * big;
    g.fillStyle = css(f.iris); g.beginPath(); g.arc(cx + inner * 0.6, ey + 0.5, ir, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#0c0808"; g.beginPath(); g.arc(cx + inner * 0.6, ey + 0.5, ir * 0.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#fffaf0"; g.beginPath(); g.arc(cx + inner * 0.6 - 1.6, ey - 1.6, 1.4 * big, 0, Math.PI * 2); g.fill();
    if (expr === "angry") { g.globalCompositeOperation = "destination-out"; g.fillStyle = "#000"; g.beginPath(); g.moveTo(cx - ew - 1, ey - eh - 2); g.lineTo(cx + ew + 1, ey - eh - 2); g.lineTo(cx + ew + 1, ey - eh * (inner > 0 ? -0.1 : 0.9)); g.lineTo(cx - ew - 1, ey - eh * (inner > 0 ? 0.9 : -0.1)); g.closePath(); g.fill(); g.globalCompositeOperation = "source-over"; }
    g.restore();
    g.strokeStyle = lid; g.lineWidth = 2.8;
    g.beginPath();
    if (expr === "angry") { g.moveTo(cx - ew - 1, ey - eh * (inner > 0 ? 0.9 : -0.1)); g.lineTo(cx + ew + 1, ey - eh * (inner > 0 ? -0.1 : 0.9)); }
    else g.ellipse(cx, ey, ew + 0.6, eh + 0.6, 0, Math.PI * 1.05, Math.PI * 1.95);
    g.stroke();
    if (f.female && expr !== "angry") { g.lineWidth = 2; g.beginPath(); g.moveTo(cx - inner * ew, ey - eh * 0.5); g.lineTo(cx - inner * (ew + 3.5), ey - eh * 0.9); g.stroke(); }
    if (expr === "fear") { g.lineWidth = 1.4; g.beginPath(); g.ellipse(cx, ey, ew + 0.6, eh + 0.6, 0, Math.PI * 0.15, Math.PI * 0.85); g.stroke(); }
  }
  // mouth
  const my = f.kid ? 104 : 108, mc = css(shade(f.skin, 0.45));
  g.strokeStyle = mc; g.fillStyle = css(shade(f.skin, 0.3)); g.lineWidth = 2.6;
  g.beginPath();
  if (expr === "fear") { g.ellipse(64, my + 1, 5, 6.5, 0, 0, Math.PI * 2); g.fill(); }
  else if (expr === "angry") { g.moveTo(52, my + 3); g.quadraticCurveTo(64, my - 3, 76, my + 3); g.stroke(); }
  else { g.moveTo(56, my); g.quadraticCurveTo(64, my + 2, 72, my); g.stroke(); }
  const tex = new S.CanvasTexture(cv);
  tex.colorSpace = S.SRGBColorSpace;
  tex.anisotropy = 4;
  faceCache.set(key, tex);
  return tex;
}
// the face patch: a slightly larger slice of the head sphere, front only
const FACE_PATCH = { p0: Math.PI / 2 - 0.95, pl: 1.9, t0: 0.62, tl: 1.6 };

// ---------- hands: a palm, two finger pairs and a thumb (fist when it holds something) ----------
function handGeo(side, style) {
  const parts = [];
  parts.push([cyl(0.025, 0.03, 0.07, 7), [0, 0.035, 0]]); // wrist into the sleeve
  const sph1 = () => new S.SphereGeometry(1, 6, 5);
  const fcap = (r, l) => new S.CapsuleGeometry(r, l, 1, 5);
  if (style === "fist") {
    parts.push([sph1(), [0, 0.004, 0], [0, 0, 0], [0.034, 0.046, 0.044]]);
    parts.push([fcap(0.021, 0.05), [side * 0.016, -0.028, 0.002], [Math.PI / 2, 0, 0], [1, 1, 1]]); // the curled knuckle roll
    parts.push([fcap(0.012, 0.026), [-side * 0.02, -0.012, 0.036], [0.9, 0, side * 0.5], [1, 1, 1]]); // thumb over the grip
  } else {
    const thin = style === "claw" ? 0.75 : 1;
    parts.push([sph1(), [0, -0.012, 0], [0, 0, 0], [0.024 * thin, 0.046, 0.04 * thin]]);
    if (style !== "claw") for (const z of [-0.013, 0.013]) parts.push([fcap(0.0135, 0.04), [side * 0.002, -0.062, z], [z > 0 ? 0.28 : 0.18, 0, 0], [0.85, 1, 1]]);
    parts.push([fcap(0.0115, 0.028), [-side * 0.012, -0.028, 0.034], [0.55, 0, side * 0.35], [1, 1, 1]]);
  }
  return merge(parts);
}

// o: { skin, body, legs, boots, cloak, hood, hair, helmet, robe, beard, apron, scale, weapon, offhand, bulky, role }
export function humanoid(o0 = {}) {
  const role = roleOf(o0), RO = ROLE[role] || ROLE.adult;
  const o = Object.assign({}, o0, RO.pal || {});
  const mats = [];
  const M = (c, opt) => { const m = toon(c, Object.assign({ unique: true }, opt)); mats.push(m); return m; };
  const skin = M(o.skin || 0xd9a888), body = M(o.body || 0x6b5a48), legs = M(o.legs || 0x4a3e34), boots = M(o.boots || 0x2e241e);
  const sleeve = o.sleeve ? M(o.sleeve) : body;
  const wl = (o.bulky ? 1.2 : 1) * (RO.female ? 0.9 : 1); // limb thickness
  const sh = (RO.broad || (o.bulky ? 1.15 : 1)) * (RO.female && !o.bulky ? 0.9 : 1); // shoulder spread
  const root = new S.Group();
  const bodyG = new S.Group(); root.add(bodyG);
  const hips = new S.Group(); hips.position.y = 0.95; bodyG.add(hips);
  // legs: tapered thigh and shin (frustums with round joints), a shaped boot
  const mkLeg = (side) => {
    const g = new S.Group(); g.position.set(0.13 * side, 0, 0); hips.add(g);
    g.add(mesh(merge([[new S.SphereGeometry(0.1 * wl, 7, 5), [0, -0.02, 0]], [cyl(0.104 * wl, 0.076 * wl, 0.46, 9), [0, -0.25, 0]]]), legs));
    const knee = new S.Group(); knee.position.y = -0.48; g.add(knee);
    knee.add(mesh(merge([[new S.SphereGeometry(0.077 * wl, 7, 5)], [cyl(0.077 * wl, 0.052 * wl, 0.34, 9), [0, -0.18, 0]]]), legs));
    knee.add(mesh(merge([
      [cyl(0.062 * wl, 0.068 * wl, 0.12, 9), [0, -0.38, 0]],
      [new S.SphereGeometry(1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), [0, -0.455, 0.085], [0, 0, 0], [0.068 * wl, 0.06, 0.1]],
      [box(0.13 * wl, 0.05, 0.27), [0, -0.455, 0.05]],
    ]), boots));
    g.userData.knee = knee;
    return g;
  };
  const legL = mkLeg(1), legR = mkLeg(-1);
  // torso: chest, a shoulder yoke, belt
  const torso = new S.Group(); hips.add(torso);
  const cw = o.bulky ? 1.24 : RO.female ? 0.92 : 1;
  torso.add(mesh(merge([
    [cap(0.21, 0.32, 10), [0, 0.33, 0], [0, 0, 0], [cw, 1, 0.8]],
    [cap(0.085 * wl, 0.42 * sh, 8), [0, 0.55, 0], [0, 0, Math.PI / 2], [1, 1, 0.9]],
  ]), body));
  if (o.armor) { const pl = mesh(box(0.42 * cw, 0.42, 0.3), M(o.armor)); pl.position.set(0, 0.38, 0.03); torso.add(pl); }
  let apronFlap = null;
  if (o.apron) {
    const am = M(o.apron);
    if (RO.apronFlap) {
      const bib = mesh(box(0.34 * cw, 0.3, 0.04), am); bib.position.set(0, 0.28, 0.19 * cw); torso.add(bib);
      apronFlap = new S.Group(); apronFlap.position.set(0, 0.1, 0.2 * cw); hips.add(apronFlap);
      const ap = mesh(box(0.4 * cw, 0.5, 0.03), am); ap.position.y = -0.25; apronFlap.add(ap);
    } else { const ap = mesh(box(0.38, 0.6, 0.05), am); ap.position.set(0, 0.12, 0.2); torso.add(ap); }
  }
  const belt = mesh(cyl(0.22 * cw, 0.22 * cw, 0.07, 12), M(0x3a2a1e)); belt.position.y = 0.08; belt.scale.z = 0.85; torso.add(belt);
  if (RO.kid) { // a white kerchief at the throat (white = children, MS-04)
    const kc = mesh(merge([[new S.TorusGeometry(0.1, 0.035, 5, 12), [0, 0.6, 0.01], [Math.PI / 2, 0, 0]], [cone(0.07, 0.14, 4), [0, 0.53, 0.13], [Math.PI + 0.3, 0, 0], [1, 1, 0.4]]]), M(0xe8e4da));
    torso.add(kc);
  }
  // cloth flaps hinged at the belt: secondary motion (front and back), driven by poseHumanoid
  const flaps = [];
  const addFlap = (z, w, l, mat) => {
    const f = new S.Group(); f.position.set(0, 0.04, z); hips.add(f);
    const pm = mesh(box(w, l, 0.03), mat); pm.position.y = -l / 2; f.add(pm);
    f.userData.front = z > 0; f.userData.ang = 0; f.userData.vel = 0;
    flaps.push(f); return f;
  };
  if (RO.tabard) { addFlap(0.17, 0.3, 0.44, body); addFlap(-0.17, 0.34, 0.48, body); }
  else if (RO.tunic && !o.robe) { addFlap(0.17 * cw, 0.36 * cw, 0.3, body); addFlap(-0.17 * cw, 0.38 * cw, 0.32, body); }
  if (apronFlap) { apronFlap.userData.front = true; apronFlap.userData.ang = 0; apronFlap.userData.vel = 0; flaps.push(apronFlap); }
  // neck and head (head scaled so the body is RO.heads heads tall)
  const neck = new S.Group(); neck.position.y = 0.66; torso.add(neck);
  const s = RO.h ? (RO.h - RO.h / RO.heads) / 1.63 : (o.scale || 1);
  const kH = RO.h ? (RO.h / RO.heads) / (0.3 * s) : 1;
  const head = new S.Group(); head.position.y = 0.02 + 0.15 * kH; head.scale.setScalar(kH); neck.add(head);
  const sk = mesh(merge([
    [new S.SphereGeometry(0.15, 11, 8), [0, 0, 0], [0, 0, 0], [RO.kid ? 1.02 : 0.96, 1.04, 1]],
    [cyl(0.05 * (RO.female ? 0.9 : 1), 0.058, 0.16, 8), [0, -0.18, -0.01]],
    [cone(0.024, 0.06, 5), [0, -0.012, 0.148], [Math.PI / 2 + 0.5, 0, 0], [1, 1, 0.8]], // nose
    [new S.SphereGeometry(0.03, 6, 5), [0.142, 0, -0.01], [0, 0, 0], [0.5, 1, 0.8]], // ears
    [new S.SphereGeometry(0.03, 6, 5), [-0.142, 0, -0.01], [0, 0, 0], [0.5, 1, 0.8]],
  ]), skin);
  sk.userData.skull = true;
  head.add(sk);
  // face
  let faceMat = null, faceTex = null;
  if (!o.visor && !RO.noFace) {
    const browC = o.hair || o.beard || 0x2a1e16;
    const fopt = { brow: shade(browC, browC > 0xb00000 ? 0.85 : 0.75), iris: role === "hero" ? 0x4a1a16 : 0x3a2a20, skin: o.skin || 0xd9a888, noEyes: RO.noEyes, kid: RO.kid, female: RO.female };
    faceTex = {}; for (const e of ["normal", "angry", "fear", "closed"]) faceTex[e] = faceTexture(e, fopt);
    faceMat = M(0xffffff); faceMat.map = faceTex[RO.base || "normal"]; faceMat.alphaTest = 0.5;
    const fp = FACE_PATCH;
    const face = mesh(segS(0.152, 12, 9, fp.p0, fp.pl, fp.t0, fp.tl), faceMat, false);
    face.scale.set(RO.kid ? 1.02 : 0.96, 1.04, 1);
    face.userData.face = true; face.userData.noMeasure = true;
    head.add(face);
  }
  // hair: a cap, a back mass to the nape, a fringe and side locks; long hair / braid / bun on a swinging joint
  let hairTail = null;
  if (o.hair) {
    const hm = M(o.hair);
    const hp = [
      [segS(0.163, 12, 5, 0, Math.PI * 2, 0, Math.PI * 0.42), [0, 0.012, -0.004], [0, 0, 0], [1, 1, 1.05]],
      [segS(0.162, 9, 5, Math.PI * 1.5 - 1.55, 3.1, Math.PI * 0.38, Math.PI * 0.42), [0, 0.005, -0.006], [0, 0, 0], [1, 1, 1.06]],
    ];
    for (const x of [-0.065, 0, 0.065]) hp.push([new S.SphereGeometry(0.05, 6, 4), [x, 0.084 - Math.abs(x) * 0.2, 0.126 - Math.abs(x) * 0.25], [-0.6, x * 4, x * -3], [1.3, 0.42, 0.5]]);
    for (const x of [-0.138, 0.138]) hp.push([new S.SphereGeometry(0.05, 6, 4), [x, 0.03, 0.035], [0, 0, 0], [0.38, 1.05, 0.7]]);
    head.add(mesh(merge(hp), hm));
    if (o.longHair || RO.braid || RO.bun) {
      hairTail = new S.Group(); hairTail.position.set(0, 0.04, -0.12); head.add(hairTail);
      let tp;
      if (RO.bun) tp = [[new S.SphereGeometry(0.075, 8, 6), [0, 0.04, -0.03]]];
      else if (RO.braid) tp = [0, 1, 2, 3].map((i) => [new S.SphereGeometry(0.045 - i * 0.004, 7, 5), [0, -0.1 - i * 0.07, -0.02], [0, 0, 0], [1, 1.2, 1]]);
      else tp = [[cyl(0.13, 0.1, 0.34, 10), [0, -0.19, -0.01], [0.08, 0, 0], [1, 1, 0.45]], [new S.SphereGeometry(0.1, 8, 6), [0, -0.36, 0], [0, 0, 0], [1, 0.5, 0.45]]];
      hairTail.add(mesh(merge(tp), hm));
      hairTail.userData.ang = 0; hairTail.userData.vel = 0;
    }
  }
  if (o.beard) {
    // jaw chops and a chin tuft (no shell over the mouth), a pointed beard below, a moustache
    const bp = [
      [new S.SphereGeometry(1, 6, 4), [0.078, -0.08, 0.085], [0, 0.5, 0.25], [0.042, 0.075, 0.05]],
      [new S.SphereGeometry(1, 6, 4), [-0.078, -0.08, 0.085], [0, -0.5, -0.25], [0.042, 0.075, 0.05]],
      [new S.SphereGeometry(1, 6, 4), [0, -0.118, 0.1], [0, 0, 0], [0.075, 0.06, 0.055]],
      [cone(0.1, role === "elder" ? 0.24 : 0.16, 8), [0, role === "elder" ? -0.2 : -0.16, 0.075], [Math.PI, 0, 0], [1, 1, 0.75]],
      [new S.SphereGeometry(1, 8, 5), [0, -0.047, 0.142], [0.2, 0, 0], [0.052, 0.015, 0.02]],
    ];
    head.add(mesh(merge(bp), M(o.beard)));
  }
  if (o.helmet) {
    const hmat = M(o.helmet, { side: S.DoubleSide });
    let hg;
    if (RO.strawHat) hg = merge([[cyl(0.3, 0.32, 0.02, 18), [0, 0.07, 0]], [cyl(0.13, 0.165, 0.13, 12), [0, 0.14, -0.005]]]);
    else if (o.visor) hg = merge([[segS(0.18, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), [0, 0.02, 0]], [cyl(0.2, 0.22, 0.05, 12), [0, -0.02, -0.02]], [box(0.28, 0.17, 0.08), [0, -0.04, 0.14]]]);
    else hg = merge([[segS(0.176, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.4), [0, 0.03, 0], [0, 0, 0], [1, 1.22, 1]], [cone(0.04, 0.06, 8), [0, 0.25, 0]], [new S.CylinderGeometry(0.165, 0.255, 0.06, 14, 1, true), [0, 0.06, -0.01]]]); // open-faced kettle helm
    const hmesh = mesh(hg, hmat); hmesh.userData.noMeasure = true; head.add(hmesh);
  }
  if (o.hood) {
    // an open cowl: the face shows; the inside is drawn too (double sided)
    const hd = M(o.hood, { side: S.DoubleSide });
    const hg = merge([
      [segS(0.19, 14, 5, 0, Math.PI * 2, 0, Math.PI * 0.4), [0, 0.02, -0.02], [0, 0, 0], [1, 1.05, 1.1]],
      [segS(0.19, 12, 8, Math.PI / 2 + 0.78, Math.PI * 2 - 1.56, Math.PI * 0.4, Math.PI * 0.5), [0, 0.02, -0.02], [0, 0, 0], [1, 1.05, 1.1]],
      [cone(0.12, 0.22, 8), [0, 0.06, -0.2], [-1.2, 0, 0]],
    ]);
    const hm = mesh(hg, hd); hm.userData.noMeasure = true; head.add(hm);
    if (RO.mantle) { const mt = mesh(new S.CylinderGeometry(0.17, 0.36 * cw, 0.3, 14, 1, true), hd); mt.position.y = 0.52; mt.scale.z = 0.85; torso.add(mt); }
  }
  // CA-05 silhouette marks: each look in the same class gets one shape of its own
  if (RO.bandana) { // a head cloth knotted at the back, two tails hanging behind the neck
    const bm = M(0x5e4c3c);
    head.add(mesh(merge([
      [new S.TorusGeometry(0.157, 0.024, 5, 18), [0, 0.06, -0.005], [Math.PI / 2 + 0.12, 0, 0]],
      [new S.SphereGeometry(0.042, 7, 5), [0, 0.05, -0.17]],
      [box(0.05, 0.26, 0.014), [0.035, -0.07, -0.19], [0.3, 0, 0.32]],
      [box(0.05, 0.22, 0.014), [-0.035, -0.06, -0.185], [0.3, 0, -0.4]],
    ]), bm));
  }
  if (RO.shoulderCape) { // a short cape thrown over the left shoulder only
    const cm = M(RO.shoulderCape, { side: S.DoubleSide });
    const cp = mesh(new S.CylinderGeometry(0.11, 0.3, 0.56, 12, 1, true, -0.3, Math.PI * 1.25), cm);
    cp.position.set(0.2 * sh, 0.32, -0.01); cp.rotation.set(0, 0, 0.32); cp.scale.z = 0.9;
    torso.add(cp);
  }
  if (RO.furWrap) { // a thick fur ring over the shoulders: heavy, round shoulders
    const fp = [[new S.TorusGeometry(0.25 * sh, 0.1, 6, 14), [0, 0.56, 0], [Math.PI / 2, 0, 0], [1, 0.85, 1]]];
    for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2 + 0.3; fp.push([new S.IcosahedronGeometry(0.085, 0), [Math.cos(a) * 0.3 * sh, 0.55 + (i % 2) * 0.03, Math.sin(a) * 0.24], [i, i * 2, 0]]); }
    torso.add(mesh(merge(fp), M(RO.furWrap)));
  }
  if (RO.vest) { // a short open vest over a light shirt
    const vm = M(RO.vest);
    torso.add(mesh(merge([
      [box(0.15 * cw, 0.44, 0.03), [0.135 * cw, 0.3, 0.165], [0.05, 0, -0.06]],
      [box(0.15 * cw, 0.44, 0.03), [-0.135 * cw, 0.3, 0.165], [0.05, 0, 0.06]],
      [box(0.44 * cw, 0.46, 0.03), [0, 0.3, -0.165], [-0.05, 0, 0]],
      [box(0.1 * cw, 0.46, 0.3), [0.2 * cw, 0.3, 0], [0, 0, -0.08]],
      [box(0.1 * cw, 0.46, 0.3), [-0.2 * cw, 0.3, 0], [0, 0, 0.08]],
    ]), vm));
  }
  if (RO.cap) { // a soft peasant cap slouched to one side
    const cpm = mesh(merge([
      [new S.SphereGeometry(0.17, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), [0.03, 0.07, -0.01], [0, 0, -0.3], [1.22, 0.85, 1.15]],
      [new S.CylinderGeometry(0.162, 0.165, 0.04, 14), [0, 0.06, 0], [0.05, 0, -0.08]],
      [new S.SphereGeometry(0.03, 6, 4), [0.08, 0.2, -0.01]],
    ]), M(RO.cap));
    cpm.userData.noMeasure = true; head.add(cpm);
  }
  // arms: tapered upper arm and forearm, hands with thumbs
  const handStyle = (side) => RO.noEyes ? "claw" : (side < 0 ? (o.weapon ? "fist" : "open") : ((o.offhand || role === "hero") ? "fist" : "open"));
  const mkArm = (side) => {
    const g = new S.Group(); g.position.set(0.3 * side * sh, 0.58, 0); torso.add(g);
    g.add(mesh(merge([[new S.SphereGeometry(0.08 * wl, 7, 5)], [cyl(0.076 * wl, 0.06 * wl, 0.3, 9), [0, -0.17, 0]]]), sleeve));
    if (o.armor) { const pad = mesh(sph(0.12, 8, 6), M(o.armor)); pad.scale.y = 0.7; g.add(pad); }
    const elbow = new S.Group(); elbow.position.y = -0.34; g.add(elbow);
    // forearm; the hero gets a blood-red cuff in the same draw call (vertex colours)
    const sc = RO.lining ? (o.sleeve || o.body) : undefined, I = [0, 0, 0], U1 = [1, 1, 1];
    const fp = [[new S.SphereGeometry(0.062 * wl, 7, 5), I, I, U1, sc], [cyl(0.062 * wl, 0.045 * wl, 0.27, 9), [0, -0.135, 0], I, U1, sc]];
    if (RO.lining) fp.push([cyl(0.05 * wl, 0.052 * wl, 0.05, 9), [0, -0.24, 0], I, U1, RO.lining]);
    elbow.add(mesh(merge(fp), RO.lining ? M(0xffffff, { vc: true }) : sleeve));
    const hand = new S.Group(); hand.position.y = -0.31; elbow.add(hand);
    hand.add(mesh(handGeo(side, handStyle(side)), skin));
    g.userData.elbow = elbow; g.userData.hand = hand;
    return g;
  };
  const armL = mkArm(1), armR = mkArm(-1);
  // cloak in two hinged panels (upper, lower) with a blood-red lining for the hero
  let cloak = null;
  if (o.cloak) {
    // outer cloth and (hero) a blood-red lining on the inner face, one mesh per panel
    const lc = RO.lining, cm = lc ? M(0xffffff, { vc: true }) : M(o.cloak), I = [0, 0, 0], U1 = [1, 1, 1];
    const panel = (w, hgt) => merge(lc ? [[box(w, hgt, 0.04), I, I, U1, o.cloak], [box(w - 0.03, hgt - 0.02, 0.01), [0, 0, 0.022], I, U1, lc]] : [[box(w, hgt, 0.04)]]);
    cloak = new S.Group(); cloak.position.set(0, 0.62, -0.17 * cw); torso.add(cloak);
    const up = mesh(panel(0.5 * sh, 0.52), cm); up.position.y = -0.26; cloak.add(up);
    const lower = new S.Group(); lower.position.y = -0.5; cloak.add(lower);
    const lo = mesh(panel(0.54 * sh, 0.56), cm); lo.position.y = -0.27; lower.add(lo);
    cloak.userData.lower = lower; lower.userData.ang = 0; lower.userData.vel = 0;
  }
  let robeG = null;
  if (o.robe) {
    robeG = new S.Group(); hips.add(robeG);
    const r = mesh(cyl(0.22, 0.4, 0.85, 14), M(o.robe)); r.position.y = -0.38; robeG.add(r);
    hips.userData.robe = r;
    robeG.userData.ang = 0; robeG.userData.vel = 0;
  }
  // the children's monster game: the play sword is a wooden copy of the hero's greatsword (CA-11)
  const wk = RO.kid && o.weapon === "stick" ? "woodsword" : o.weapon;
  const weapon = wk ? makeWeapon(wk, M) : null;
  if (weapon) armR.userData.hand.add(weapon);
  if (weapon && role === "leader") { // a plain wooden knob, no glow: the leader looks like an ordinary man
    const orb = weapon.children[weapon.children.length - 1]; if (orb) orb.material = M(0x8a7458);
  }
  const offhand = o.offhand ? makeWeapon(o.offhand, M) : null;
  if (offhand) armL.userData.hand.add(offhand);
  root.scale.setScalar(s);
  const h = { root, bodyG, hips, torso, neck, head, legL, legR, armL, armR, cloak, weapon, offhand, mats, phase: Math.random() * 6, kind: "human", o, role,
    flaps, hairTail, robeG, faceMat, faceTex, expr: RO.base || "normal", baseExpr: RO.base || "normal", hunch: RO.hunch || 0, robed: !!o.robe, blinkPh: Math.random() * 4 };
  h.setExpr = (e) => { if (!faceMat || h.expr === e || !faceTex[e]) return; h.expr = e; faceMat.map = faceTex[e]; };
  root.userData.rig = h;
  if (o0._noBake) return h; // the witch adds parts first, then bakes
  bakeRig(h);
  return RO.noRim ? h : finishRig(h, role === "hero");
}

function makeWeapon(kind, M) {
  const g = new S.Group();
  const steel = M(0x9aa0a8), dark = M(0x3a2c22), wood = M(0x6a4a30);
  if (kind === "greatsword") {
    // the cursed greatsword: blackened steel with a red vein down the blade
    const black = M(0x3e3a42), vein = toon(0xb0281c, { emissive: 0x901810, ei: 0.6 });
    const grip = mesh(cyl(0.03, 0.03, 0.34), dark); grip.position.y = 0.05; g.add(grip);
    const guard = mesh(box(0.38, 0.05, 0.07), dark); guard.position.y = 0.23; g.add(guard);
    const blade = mesh(box(0.11, 1.35, 0.03), black); blade.position.y = 0.93; g.add(blade);
    const v = mesh(box(0.025, 1.2, 0.04), vein, false); v.position.y = 0.9; g.add(v);
    const tip = mesh(cone(0.055, 0.16, 4), black); tip.position.y = 1.68; tip.rotation.y = Math.PI / 4; tip.scale.z = 0.3; g.add(tip);
  } else if (kind === "mace") {
    const h = mesh(cyl(0.035, 0.035, 0.95), wood); h.position.y = 0.3; g.add(h);
    const hd = mesh(sph(0.16, 8, 6), steel); hd.position.y = 0.82; g.add(hd);
    for (let i = 0; i < 6; i++) { const f = mesh(box(0.05, 0.26, 0.2), steel); f.position.y = 0.82; f.rotation.y = (i / 6) * Math.PI; g.add(f); }
  } else if (kind === "sword" || kind === "dagger") {
    // the grip is angled out from the fist so the blade clears the body outline at rest (CA-05)
    const tg = new S.Group(); tg.rotation.z = kind === "sword" ? 0.62 : 0.75; g.add(tg);
    const L = kind === "sword" ? 0.75 : 0.36;
    const grip = mesh(cyl(0.025, 0.025, kind === "sword" ? 0.2 : 0.13), dark); tg.add(grip);
    const guard = mesh(box(kind === "sword" ? 0.22 : 0.12, 0.04, 0.05), dark); guard.position.y = 0.09; tg.add(guard);
    const blade = mesh(box(kind === "sword" ? 0.07 : 0.055, L, 0.02), steel); blade.position.y = 0.11 + L / 2; tg.add(blade);
    const tip = mesh(cone(kind === "sword" ? 0.035 : 0.028, 0.09, 4), steel); tip.position.y = 0.11 + L + 0.045; tip.rotation.y = Math.PI / 4; tip.scale.z = 0.3; tg.add(tip);
  } else if (kind === "crossbow") {
    const stock = mesh(box(0.08, 0.08, 0.7), wood); stock.position.set(0, 0, 0.25); g.add(stock);
    const bow = mesh(box(0.7, 0.05, 0.06), dark); bow.position.set(0, 0, 0.55); g.add(bow);
  } else if (kind === "knightmace") {
    const h = mesh(cyl(0.04, 0.04, 0.9), dark); h.position.y = 0.3; g.add(h);
    const hd = mesh(sph(0.2, 8, 6), steel); hd.position.y = 0.82; g.add(hd);
    for (let i = 0; i < 8; i++) { const sp = mesh(cone(0.05, 0.16, 5), steel); const a = (i / 8) * Math.PI * 2; sp.position.set(Math.cos(a) * 0.2, 0.82, Math.sin(a) * 0.2); sp.rotation.z = -Math.cos(a) * Math.PI / 2; sp.rotation.x = Math.sin(a) * Math.PI / 2; g.add(sp); }
  } else if (kind === "towershield") {
    const sh = mesh(box(0.75, 1.3, 0.1), M(0x5a6068)); sh.position.set(0.05, 0.1, 0.18); g.add(sh);
    const rim = mesh(box(0.8, 0.08, 0.12), M(0x8a7040)); rim.position.set(0.05, 0.72, 0.18); g.add(rim);
    const em = mesh(box(0.08, 0.7, 0.12), M(0x8a7040)); em.position.set(0.05, 0.1, 0.2); g.add(em);
    g.userData.shield = sh;
  } else if (kind === "staff") {
    const h = mesh(cyl(0.03, 0.035, 1.7), wood); h.position.y = 0.45; g.add(h);
    const orb = mesh(sph(0.08, 8, 6), toon(0xf0e2b0, { emissive: 0xf0d890, ei: 0.4 })); orb.position.y = 1.32; g.add(orb);
  } else if (kind === "battleaxe") {
    // a labrys: ONE head at the top of a long haft, two wide crescent blades mirrored left and right of it,
    // dark steel faces with a pale sharpened rim, a short spike above the head, a leather-wrapped grip
    const darkSteel = M(0x3c3e44), edge = M(0xd8dce2), leather = M(0x4a3020);
    const h = mesh(cyl(0.035, 0.04, 1.6), wood); h.position.y = 0.45; g.add(h);
    const grip = mesh(cyl(0.048, 0.048, 0.42), leather); grip.position.y = 0.08; g.add(grip);
    for (let i = 0; i < 4; i++) { const r = mesh(cyl(0.052, 0.052, 0.025), dark); r.position.y = -0.08 + i * 0.1; g.add(r); }
    const spike = mesh(cone(0.045, 0.22, 6), steel); spike.position.y = 1.39; g.add(spike);
    const hub = mesh(cyl(0.07, 0.07, 0.3, 8), darkSteel); hub.position.y = 1.1; g.add(hub);
    const face = new S.Shape();
    face.moveTo(0.05, -0.13); face.quadraticCurveTo(0.24, -0.18, 0.42, -0.36);
    face.quadraticCurveTo(0.6, 0, 0.42, 0.36); face.quadraticCurveTo(0.24, 0.18, 0.05, 0.13); face.lineTo(0.05, -0.13);
    const rim = new S.Shape();
    rim.moveTo(0.42, -0.36); rim.quadraticCurveTo(0.6, 0, 0.42, 0.36); rim.lineTo(0.385, 0.3); rim.quadraticCurveTo(0.54, 0, 0.385, -0.3); rim.lineTo(0.42, -0.36);
    const faceGeo = new S.ExtrudeGeometry(face, { depth: 0.04, bevelEnabled: false }); faceGeo.translate(0, 0, -0.02);
    const rimGeo = new S.ExtrudeGeometry(rim, { depth: 0.05, bevelEnabled: false }); rimGeo.translate(0, 0, -0.025);
    for (const turn of [0, Math.PI]) { // the second blade is the first turned half way round the haft: a mirror image
      const bg = new S.Group(); bg.position.y = 1.1; bg.rotation.y = turn; g.add(bg);
      bg.add(mesh(faceGeo, darkSteel)); bg.add(mesh(rimGeo, edge));
    }
  } else if (kind === "spear") {
    const h = mesh(cyl(0.025, 0.03, 2.3), wood); h.position.y = 0.75; g.add(h);
    const hd = mesh(cone(0.07, 0.34, 4), steel); hd.position.y = 2.06; g.add(hd);
    const col = mesh(cyl(0.04, 0.04, 0.08), dark); col.position.y = 1.88; g.add(col);
  } else if (kind === "stick") {
    const h = mesh(cyl(0.03, 0.03, 0.8), wood); h.position.y = 0.3; g.add(h);
  } else if (kind === "witchstaff") {
    // a knotted black staff gripped a third of the way up, a horned beast skull on top, a lantern on a crook
    const bark = M(0x2e2420), bone = M(0xcfc6ae), sock = M(0x141010);
    for (const [y, l, rz] of [[-0.42, 0.7, 0], [0.24, 0.66, 0.07], [0.86, 0.62, -0.06]]) { const s = mesh(cyl(0.028, 0.036, l, 6), bark); s.position.y = y; s.rotation.z = rz; g.add(s); }
    for (const y of [-0.08, 0.56]) { const k = mesh(sph(0.048, 6, 5), bark); k.position.y = y; g.add(k); }
    const skull = mesh(sph(0.095, 8, 6), bone); skull.position.y = 1.25; skull.scale.set(1, 0.85, 1.25); g.add(skull);
    const snout = mesh(box(0.09, 0.07, 0.12), bone); snout.position.set(0, 1.2, 0.1); g.add(snout);
    for (const s of [-1, 1]) {
      const e = mesh(sph(0.022, 5, 4), sock, false); e.position.set(0.045 * s, 1.27, 0.08); g.add(e);
      const horn = mesh(cone(0.028, 0.22, 5), bone); horn.position.set(0.09 * s, 1.36, -0.02); horn.rotation.z = -0.9 * s; horn.rotation.x = -0.4; g.add(horn);
    }
    const crook = mesh(new S.TorusGeometry(0.1, 0.014, 4, 10, Math.PI), bark); crook.position.set(0.1, 1.08, 0); g.add(crook);
    const lan = new S.Group(); lan.position.set(0.2, 0.94, 0); g.add(lan);
    const iron = M(0x26221e);
    for (const y of [0.09, -0.09]) { const c = mesh(cyl(0.06, 0.06, 0.025, 6), iron); c.position.y = y; lan.add(c); }
    for (let i = 0; i < 4; i++) { const b = mesh(cyl(0.008, 0.008, 0.18, 3), iron, false); const a = (i / 4) * Math.PI * 2; b.position.set(Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05); lan.add(b); }
    const flame = mesh(sph(0.04, 6, 5), toon(0x9ef06a, { emissive: 0x7ad040, ei: 1.4, unique: true }), false); flame.userData.keep = true; lan.add(flame);
    g.userData.lantern = flame;
  } else if (kind === "rustsword") {
    const rust = M(0x7a4a2a), grip = M(0x3a2a20);
    const gp = mesh(cyl(0.022, 0.022, 0.18), grip); g.add(gp);
    const guard = mesh(box(0.2, 0.035, 0.05), rust); guard.position.y = 0.1; g.add(guard);
    const blade = mesh(box(0.065, 0.62, 0.02), rust); blade.position.y = 0.42; blade.rotation.z = 0.04; g.add(blade);
    const nick = mesh(box(0.03, 0.06, 0.03), grip); nick.position.set(0.03, 0.5, 0); g.add(nick);
  } else if (kind === "woodsword") {
    // a child-sized wooden copy of the hero's greatsword: lashed grip, crossguard, broad blade, pointed tip
    const pale = M(0x9a7c56), darkW = M(0x5a4030), cord = M(0xb8a07a);
    const grip = mesh(cyl(0.028, 0.028, 0.3), darkW); grip.position.y = 0.04; g.add(grip);
    for (const y of [-0.04, 0.04, 0.12]) { const c = mesh(cyl(0.034, 0.034, 0.025, 6), cord); c.position.y = y; g.add(c); }
    const guard = mesh(box(0.36, 0.06, 0.07), darkW); guard.position.y = 0.21; g.add(guard);
    const blade = mesh(box(0.11, 1.05, 0.035), pale); blade.position.y = 0.765; g.add(blade);
    const tip = mesh(cone(0.055, 0.16, 4), pale); tip.position.y = 1.37; tip.rotation.y = Math.PI / 4; tip.scale.z = 0.32; g.add(tip);
  }
  g.userData.kind = kind;
  return g;
}

// ======================= the tomb witch =======================
// Built on the humanoid rig so the shared poses (cast, kneel, lie) work. copy = an illusion: translucent ash,
// no shadow, dim eyes and a cold lantern, so the real one can be told apart by her shadow and her light.
export function witchRig(copy = false) {
  const h = humanoid({ skin: 0xaeb4a0, body: 0x3a2438, sleeve: 0x2e1e2e, robe: 0x34203a, hair: 0xd8d4cc, longHair: true, boots: 0x1e1618, weapon: "witchstaff", role: "witch", _noBake: true });
  const M = (c) => { const m = toon(c, { unique: true }); h.mats.push(m); return m; };
  const robe = M(0x34203a), shawlM = M(0x5a4c5e), hatM = M(0x2a2030), band = M(0xb8a888), hair = M(0xd8d4cc), skin = M(0xaeb4a0);
  // the robe: longer, flaring to the floor, its hem torn into points
  const r = h.hips.userData.robe;
  r.geometry = cyl(0.2, 0.54, 0.98, 12); r.position.y = -0.46;
  for (let i = 0; i < 13; i++) { const a = (i / 13) * Math.PI * 2; const t = mesh(cone(0.075, 0.2 + (i % 3) * 0.06, 4), robe); t.rotation.x = Math.PI; t.position.set(Math.cos(a) * 0.48, -0.8, Math.sin(a) * 0.48); (h.robeG || h.hips).add(t); } // hem tips end at the floor, not under it
  // a ragged shawl over hunched shoulders, tatters hanging down the back
  const shawl = mesh(cyl(0.17, 0.44, 0.42, 10), shawlM); shawl.position.set(0, 0.5, -0.02); shawl.rotation.x = 0.12; h.torso.add(shawl);
  for (let i = 0; i < 5; i++) { const t = mesh(box(0.09, 0.42 + (i % 2) * 0.14, 0.03), shawlM); t.position.set(-0.24 + i * 0.12, 0.2, -0.22); t.rotation.set(0.25, 0, (i - 2) * 0.08); h.torso.add(t); }
  h.torso.rotation.x = 0.12;
  // the hat: a very broad brim, a band of bone-coloured cloth, the crown bending back to a crooked tip
  const hat = new S.Group(); hat.position.set(0, 0.1, -0.01); hat.rotation.x = -0.1; h.head.add(hat);
  const brim = mesh(cyl(0.47, 0.49, 0.025, 18), hatM); hat.add(brim);
  // a low crown folding back on itself: the broad brim carries the silhouette, the tip stays under 2.03 m (CA-04)
  const crown = mesh(cyl(0.12, 0.18, 0.2, 10), hatM); crown.position.y = 0.11; hat.add(crown);
  const bd = mesh(cyl(0.183, 0.183, 0.06, 12), band); bd.position.y = 0.05; hat.add(bd);
  const tip = mesh(cone(0.12, 0.3, 10), hatM); tip.position.set(0, 0.29, -0.08); tip.rotation.x = -0.95; hat.add(tip);
  const tip2 = mesh(cone(0.055, 0.18, 8), hatM); tip2.position.set(0, 0.31, -0.25); tip2.rotation.x = -1.75; hat.add(tip2);
  // long ash-white strands from under the brim, a long crooked nose, glowing eyes
  for (const [x, z, l, rz] of [[0.15, 0.02, 0.55, 0.12], [-0.15, 0.02, 0.6, -0.12], [0.1, -0.1, 0.65, 0.05], [-0.1, -0.1, 0.62, -0.05], [0, -0.13, 0.7, 0]]) { const s = mesh(box(0.06, l, 0.04), hair); s.position.set(x, -l / 2 + 0.04, z); s.rotation.z = rz; h.head.add(s); }
  const nose = mesh(cone(0.032, 0.16, 5), skin); nose.rotation.x = Math.PI / 2 + 0.35; nose.position.set(0, -0.02, 0.19); h.head.add(nose);
  const eyeMat = toon(copy ? 0x6a7060 : 0x9ef06a, { emissive: copy ? 0x202418 : 0x7ad040, ei: copy ? 0.4 : 1.6, unique: true });
  for (const s of [-1, 1]) { const e = mesh(sph(0.027, 6, 4), eyeMat, false); e.position.set(0.055 * s, 0.025, 0.138); h.head.add(e); }
  // wide sleeves and long bony fingers
  for (const arm of [h.armL, h.armR]) {
    const sl = mesh(cyl(0.07, 0.16, 0.3, 8), shawlM); sl.position.y = -0.2; arm.userData.elbow.add(sl);
    for (let i = 0; i < 3; i++) { const f = mesh(cyl(0.012, 0.009, 0.14, 4), skin); f.position.set((i - 1) * 0.03, -0.09, 0.02); f.rotation.x = 0.25; arm.userData.hand.add(f); }
  }
  h.kind = "human"; h.witch = true;
  h.lantern = h.weapon.userData.lantern;
  bakeRig(h);
  // fit: hat tip at the table height (42 px incl. hood and hat = 2.03 m) in the rest pose
  poseHumanoid(h, { t: 0 }, 0); h.root.updateMatrixWorld(true);
  const top = new S.Box3().setFromObject(h.root, true).max.y;
  h.root.scale.multiplyScalar(ROLE.witch.fitTop / top);
  h.weapon.scale.setScalar(1.12); // the table: her staff is longer than she is tall, hat included (2.03 m -> staff ~2.28 m)
  finishRig(h, false);
  if (copy) {
    // the illusion: one shared translucent ash material over everything but the eyes
    const ghost = toon(0x8a8298, { opacity: 0.5, unique: true });
    ghost.depthWrite = false;
    h.root.traverse((o) => { if (o.userData.face) o.visible = false; if (o.isMesh && o.material !== eyeMat) { o.material = ghost; o.castShadow = false; } });
    h.lantern.material = toon(0x2a2a26, { unique: true });
    h.mats = [ghost];
    h.noShadow = true;
  }
  return h;
}

// ======================= skeleton warriors =======================
// Same joint layout as the humanoid rig (hips, knees, elbows, hands) so poseHumanoid drives it.
export function skeletonRig(o = {}) {
  const mats = [];
  const M = (c) => { const m = toon(c, { unique: true }); mats.push(m); return m; };
  const bone = M(0xd2c8ae), dark = M(0x2a221c);
  const root = new S.Group();
  const bodyG = new S.Group(); root.add(bodyG);
  const hips = new S.Group(); hips.position.y = 0.95; bodyG.add(hips);
  const pelvis = mesh(box(0.3, 0.12, 0.15), bone); pelvis.position.y = -0.02; hips.add(pelvis);
  const mkLeg = (side) => {
    const g = new S.Group(); g.position.set(0.11 * side, 0, 0); hips.add(g);
    const th = mesh(cyl(0.035, 0.03, 0.44, 5), bone); th.position.y = -0.24; g.add(th);
    const knee = new S.Group(); knee.position.y = -0.48; g.add(knee);
    knee.add(mesh(sph(0.05, 6, 4), bone));
    const sh = mesh(cyl(0.03, 0.026, 0.4, 5), bone); sh.position.y = -0.2; knee.add(sh);
    const ft = mesh(box(0.09, 0.05, 0.2), bone); ft.position.set(0, -0.43, 0.05); knee.add(ft);
    g.userData.knee = knee;
    return g;
  };
  const legL = mkLeg(1), legR = mkLeg(-1);
  const torso = new S.Group(); hips.add(torso);
  const spine = mesh(cyl(0.03, 0.035, 0.62, 5), bone); spine.position.set(0, 0.3, -0.06); torso.add(spine);
  for (let i = 0; i < 4; i++) { const rr = 0.17 - Math.abs(i - 1.3) * 0.02; const rib = mesh(new S.TorusGeometry(rr, 0.022, 4, 12), bone); rib.rotation.x = Math.PI / 2; rib.scale.y = 0.72; rib.position.set(0, 0.27 + i * 0.08, 0); torso.add(rib); }
  const sternum = mesh(box(0.04, 0.24, 0.03), bone); sternum.position.set(0, 0.38, 0.12); torso.add(sternum);
  const clav = mesh(cyl(0.025, 0.025, 0.5, 5), bone); clav.rotation.z = Math.PI / 2; clav.position.y = 0.57; torso.add(clav);
  const neck = new S.Group(); neck.position.y = 0.66; torso.add(neck);
  const nb = mesh(cyl(0.025, 0.025, 0.12, 5), bone); nb.position.y = 0.05; neck.add(nb);
  const head = new S.Group(); head.position.y = 0.17; neck.add(head);
  const skull = mesh(sph(0.135, 9, 7), bone); skull.scale.set(0.95, 1.02, 1.1); head.add(skull);
  const jaw = mesh(box(0.15, 0.06, 0.12), bone); jaw.position.set(0, -0.11, 0.05); head.add(jaw);
  const glow = toon(0x9ef06a, { emissive: 0x7ad040, ei: 1.5, unique: true });
  for (const s of [-1, 1]) {
    const so = mesh(sph(0.04, 6, 4), dark, false); so.position.set(0.05 * s, 0.0, 0.11); head.add(so);
    const e = mesh(sph(0.016, 5, 4), glow, false); e.position.set(0.05 * s, 0.0, 0.135); head.add(e);
  }
  const nose = mesh(box(0.03, 0.04, 0.02), dark, false); nose.position.set(0, -0.045, 0.13); head.add(nose);
  if (o.helmet) { const hm = mesh(new S.SphereGeometry(0.16, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), M(0x5a4a3a)); hm.position.y = 0.03; hm.rotation.z = 0.15; head.add(hm); }
  const mkArm = (side) => {
    const g = new S.Group(); g.position.set(0.25 * side, 0.56, 0); torso.add(g);
    g.add(mesh(sph(0.045, 5, 4), bone));
    const ua = mesh(cyl(0.028, 0.025, 0.32, 5), bone); ua.position.y = -0.17; g.add(ua);
    const elbow = new S.Group(); elbow.position.y = -0.34; g.add(elbow);
    elbow.add(mesh(sph(0.038, 5, 4), bone));
    const fa = mesh(cyl(0.024, 0.02, 0.28, 5), bone); fa.position.y = -0.14; elbow.add(fa);
    const hand = new S.Group(); hand.position.y = -0.31; elbow.add(hand);
    const hb = mesh(merge([[box(0.06, 0.08, 0.03)], [cyl(0.012, 0.009, 0.06, 4), [-side * 0.035, -0.01, 0.02], [0.5, 0, side * 0.4]]]), bone); hand.add(hb); // with a thumb bone
    g.userData.elbow = elbow; g.userData.hand = hand;
    return g;
  };
  const armL = mkArm(1), armR = mkArm(-1);
  const weapon = makeWeapon("rustsword", M);
  armR.userData.hand.add(weapon);
  root.scale.setScalar(o.scale || 0.925); // 37 px on the height table
  const h = { root, bodyG, hips, torso, neck, head, legL, legR, armL, armR, cloak: null, weapon, offhand: null, mats, phase: Math.random() * 6, kind: "human", o };
  root.userData.rig = h;
  bakeRig(h);
  return finishRig(h, false);
}

// hero swing keyframes: arm yaw (y0 -> y1, + is the hero's left), arm raise (x0 -> x1, -1.57 = level forward),
// torso twist (t0 -> t1), blade angle in the hand (wr: pi = straight on from the fist)
const SLASH = [
  { y0: -1.7, y1: 1.25, x0: -1.45, x1: -1.25, t0: -0.75, t1: 0.65, wr: 2.55 },
  { y0: 1.25, y1: -1.6, x0: -1.4, x1: -1.3, t0: 0.65, t1: -0.7, wr: 2.55 },
  { y0: -0.15, y1: -0.05, x0: -3.0, x1: -0.55, t0: -0.2, t1: 0.05, wr: 2.6 },
];
// pose: { move (0..1), t, attack (0..1 or -1), wind (0..1), kneel, roll (0..1 or -1), dead, cower, guard, lie }
export function poseHumanoid(h, p, dt) {
  const mv = p.move || 0;
  h.phase += dt * (4 + mv * 7) * (mv > 0.05 ? 1 : 0);
  const ph = h.phase;
  const sw = Math.sin(ph) * 0.75 * mv * (h.robed ? 0.62 : 1); // a shorter stride under a long robe
  const R = (o, x = 0, y = 0, z = 0) => o.rotation.set(x, y, z);
  // reset
  h.bodyG.position.set(0, 0, 0); h.bodyG.rotation.set(0, 0, 0);
  h.hips.position.y = 0.95;
  R(h.torso); R(h.neck); R(h.head);
  R(h.legL, -sw); R(h.legR, sw);
  h.legL.userData.knee.rotation.x = Math.max(0, Math.sin(ph + 1.4)) * 0.6 * mv;
  h.legR.userData.knee.rotation.x = Math.max(0, Math.sin(ph + 1.4 + Math.PI)) * 0.6 * mv;
  R(h.armL, sw * 0.8, 0, 0.12); R(h.armR, -sw * 0.8, 0, -0.12);
  h.armL.userData.elbow.rotation.x = -0.25; h.armR.userData.elbow.rotation.x = -0.25;
  if (h.weapon) h.weapon.rotation.set(1.3, 0, 0);
  if (h.offhand) h.offhand.rotation.set(0.2, 0, 0);
  // the gate knight rests his tower shield open at his side (CA-04: shield silhouette >= 1.45 m wide)
  if (h.offhand && h.offhand.userData.shield) {
    R(h.armL, sw * 0.5, 0, 0.62); h.armL.userData.elbow.rotation.x = -0.12;
    h.offhand.rotation.set(0.12, 0, -0.62);
  }
  // the axe chief stands his axe upright in front of him, haft grounded by his foot (CA-04: >= 2.51 m with the axe)
  const axeUp = h.weapon && h.weapon.userData.kind === "battleaxe";
  if (axeUp) { R(h.armR, -0.28 - sw * 0.3, 0, -0.1); h.armR.userData.elbow.rotation.x = -1.0; h.weapon.rotation.set(1.28, 0, 0.1); }
  // smooth walk: a soft sine rise and fall twice per stride, no sharp bounce at each footfall
  h.bodyG.position.y = (0.5 - 0.5 * Math.cos(ph * 2)) * 0.022 * mv;
  h.torso.rotation.x = mv * 0.08;
  // the upper cloak panel stays close to the back (<= 0.15 rad); the swing lives in the lower panel spring
  if (h.cloak) h.cloak.rotation.x = Math.min(0.15, 0.07 + mv * 0.06 + Math.sin(p.t * 2.3) * 0.02);
  const idle = Math.sin(p.t * 1.6) * 0.02;
  h.torso.rotation.z = idle;
  if (h.hunch) { h.torso.rotation.x += h.hunch; h.neck.rotation.x = -h.hunch * 0.6; }
  if (p.held && !(axeUp && mv < 0.05)) { // two-handed resting grip (the axe chief keeps his axe upright while he stands)
    R(h.armR, -0.5, 0, -0.1); R(h.armL, -0.5, 0, 0.35);
    h.armR.userData.elbow.rotation.x = -0.9; h.armL.userData.elbow.rotation.x = -0.9;
    if (h.weapon) h.weapon.rotation.set(0.9, 0.2, 0.4);
    h.armR.rotation.x += -sw * 0.25; h.armL.rotation.x += sw * 0.25;
  }
  if (p.guard) { R(h.armL, -1.2, 0.3, 0.2); h.armL.userData.elbow.rotation.x = -0.4; if (h.offhand) h.offhand.rotation.set(1.55, -0.2, 0); }
  if (p.wind > 0) {
    const k = p.wind;
    h.torso.rotation.y = 0.9 * k;
    R(h.armR, -2.2 * k, 0, -0.3 * k); h.armR.userData.elbow.rotation.x = -0.6 * k;
    if (p.twoHand) { R(h.armL, -2.0 * k, 0, 0.5 * k); h.armL.userData.elbow.rotation.x = -0.6 * k; }
    if (h.weapon) h.weapon.rotation.set(1.3 + 0.6 * k, 0, 0);
  }
  if (p.attack >= 0) {
    const k = p.attack, e = 1 - Math.pow(1 - k, 3);
    h.torso.rotation.y = 0.9 - 2.0 * e;
    R(h.armR, -1.45, 0, -0.1); h.armR.userData.elbow.rotation.x = -0.15;
    if (p.twoHand) { R(h.armL, -1.4, -0.6, 0.6); h.armL.userData.elbow.rotation.x = -0.4; }
    if (h.weapon) h.weapon.rotation.set(1.57, 0, 0);
    h.bodyG.position.z = 0.15 * Math.sin(k * Math.PI);
  }
  if (p.slash) {
    // the hero's swing: the arm sweeps around the shoulder and the blade follows it out past the fist.
    // type 0 = right-to-left cut, 1 = backhand left-to-right, 2 = overhead chop; wind 0..1 raises it, k 0..1 swings
    const s = p.slash, T = SLASH[s.type] || SLASH[0];
    const ez = (u) => 1 - Math.pow(1 - u, 3);
    let yaw, ax, tw, lean;
    if (s.k < 0) { const w = s.wind * s.wind * (3 - 2 * s.wind); yaw = T.y0 * w; ax = -0.6 + (T.x0 + 0.6) * w; tw = T.t0 * w; lean = -0.05 * w; }
    else { const e = ez(s.k), back = s.k > 0.75 ? (s.k - 0.75) / 0.25 : 0; yaw = T.y0 + (T.y1 - T.y0) * e; ax = T.x0 + (T.x1 - T.x0) * e + back * 0.25; tw = T.t0 + (T.t1 - T.t0) * e; lean = 0.18 * Math.sin(Math.min(1, s.k * 1.4) * Math.PI); }
    h.armR.rotation.order = "YXZ"; h.armL.rotation.order = "YXZ";
    R(h.armR, ax, yaw, 0); h.armR.userData.elbow.rotation.x = -0.18;
    if (p.twoHand) { R(h.armL, ax + 0.15, yaw - 0.75, 0); h.armL.userData.elbow.rotation.x = -0.55; }
    h.torso.rotation.y = tw;
    h.torso.rotation.x = lean + (s.type === 2 ? 0.25 * Math.max(0, s.k) : 0);
    if (h.weapon) h.weapon.rotation.set(T.wr, 0, 0);
    h.bodyG.position.z = s.k >= 0 ? 0.15 * Math.sin(s.k * Math.PI) : 0;
    // step into it: front foot forward
    R(h.legL, -0.35 * (s.k >= 0 ? 1 : s.wind)); R(h.legR, 0.25 * (s.k >= 0 ? 1 : s.wind));
  }
  if (p.overhead >= 0) {
    const k = p.overhead;
    R(h.armR, -2.8 + 2.4 * k, 0, -0.1); h.armR.userData.elbow.rotation.x = -0.2;
    if (h.weapon) h.weapon.rotation.set(1.3, 0, 0);
    h.torso.rotation.x = 0.4 * k;
  }
  if (p.aim) { R(h.armR, -1.5, 0, 0); R(h.armL, -1.5, 0.4, 0); if (h.weapon) h.weapon.rotation.set(1.57, 0, 0); }
  if (p.cast > 0) { R(h.armR, -2.6 * p.cast, 0, 0); R(h.armL, -2.4 * p.cast, 0, 0.3); h.head.rotation.x = -0.3 * p.cast; }
  if (p.cower) {
    h.hips.position.y = 0.6; R(h.legL, -1.3); R(h.legR, -1.3);
    h.legL.userData.knee.rotation.x = 2.0; h.legR.userData.knee.rotation.x = 2.0;
    h.torso.rotation.x = 0.5;
    R(h.armL, -2.4, 0, 0.6); R(h.armR, -2.4, 0, -0.6);
    h.armL.userData.elbow.rotation.x = -1.6; h.armR.userData.elbow.rotation.x = -1.6;
    h.bodyG.position.x = Math.sin(p.t * 40) * 0.015;
  }
  if (p.kneel) {
    h.hips.position.y = 0.55;
    R(h.legL, -1.5); h.legL.userData.knee.rotation.x = 1.55;
    R(h.legR, 0.1); h.legR.userData.knee.rotation.x = 1.6;
    h.torso.rotation.x = 0.45; h.head.rotation.x = 0.45;
    R(h.armL, 0.2, 0, 0.2); R(h.armR, 0.2, 0, -0.2);
    h.armL.userData.elbow.rotation.x = -0.2; h.armR.userData.elbow.rotation.x = -0.2;
    if (h.cloak) h.cloak.rotation.x = 0.45; // hangs straight down from the leaning back
    if (h.weapon && !p.keepWeapon) h.weapon.visible = false;
    if (h.offhand && !p.keepWeapon) h.offhand.visible = false;
  }
  if (p.arms) { R(h.armL, -1.6, 0, 1.2); R(h.armR, -1.6, 0, -1.2); h.armL.userData.elbow.rotation.x = 0; h.armR.userData.elbow.rotation.x = 0; }
  if (p.roll >= 0 && p.roll !== undefined) {
    h.hips.position.y = 0.6;
    h.bodyG.rotation.x = p.roll * Math.PI * 2;
    h.bodyG.position.y = 0.35 - Math.abs(Math.sin(p.roll * Math.PI)) * 0.1;
    R(h.legL, -1.6); R(h.legR, -1.6);
    h.legL.userData.knee.rotation.x = 2; h.legR.userData.knee.rotation.x = 2;
  }
  if (p.lie) {
    h.bodyG.rotation.set(-Math.PI / 2, 0, 0);
    h.bodyG.position.set(0, 0.18, -0.9);
    R(h.armL, -0.2, 0, 0.6); R(h.armR, -0.3, 0, -0.5);
  }
  if (p.flinch) h.head.rotation.y = p.flinch;
  secondary(h, p, dt, mv);
}

// secondary motion (cloth flaps, robe, lower cloak, long hair: damped springs) and the face
function spring(node, target, dt, k = 70, d = 11) {
  const u = node.userData;
  u.vel += ((target - u.ang) * k - u.vel * d) * dt;
  u.ang += u.vel * dt;
  if (u.ang > 1.6) { u.ang = 1.6; u.vel = 0; } else if (u.ang < -1.6) { u.ang = -1.6; u.vel = 0; }
  return u.ang;
}
function secondary(h, p, dt, mv) {
  const st = Math.min(dt || 0, 0.05);
  const lx = h.legL.rotation.x, rx = h.legR.rotation.x;
  if (h.flaps) for (const f of h.flaps) {
    // the front panel is pushed forward by the leading thigh, the back one trails; moving drags both back
    const tgt = f.userData.front ? Math.max(-0.9, Math.min(0, Math.min(lx, rx)) * 0.85) + mv * 0.1 : Math.max(0, Math.max(lx, rx)) * 0.6 + mv * 0.28;
    if (st > 0) f.rotation.x = spring(f, tgt, st); else { f.userData.ang = tgt; f.rotation.x = tgt; }
  }
  if (h.robeG) {
    const tgt = mv * 0.1 + Math.min(lx, rx) * -0.05;
    h.robeG.rotation.x = st > 0 ? spring(h.robeG, tgt, st, 50, 9) : tgt;
    h.robeG.rotation.z = Math.sin(h.phase) * 0.035 * mv;
  }
  if (h.cloak && h.cloak.userData.lower) {
    // walking drags the hem back and it sways twice a stride; the spring makes it lag and settle
    const lw = h.cloak.userData.lower, tgt = mv * 0.32 + Math.sin(h.phase * 2) * 0.05 * mv + (h.bodyG.position.y > 0.01 ? -0.04 : 0.03);
    lw.rotation.x = st > 0 ? spring(lw, tgt, st, 40, 6) : tgt;
  }
  if (h.hairTail) {
    const tgt = mv * 0.3 - h.head.rotation.x * 0.8 - h.torso.rotation.x * 0.5;
    h.hairTail.rotation.x = st > 0 ? spring(h.hairTail, tgt, st, 60, 8) : tgt;
  }
  if (h.setExpr) {
    let ex = h.baseExpr;
    const act = p.wind > 0 || p.attack >= 0 || p.slash || p.overhead >= 0 || p.cast > 0 || p.aim;
    if (act) ex = "angry";
    if (p.cower || p.flinch || p.kneel) ex = "fear";
    if (p.lie) ex = "closed";
    if (p.expr) ex = p.expr;
    // a blink every few seconds, each character on its own beat
    if (!act && (ex === "normal" || ex === "angry") && ((p.t || 0) + h.blinkPh) % 3.7 < 0.12) ex = "closed";
    h.setExpr(ex);
  }
}

export function setFlash(h, r, g, b, k) {
  for (const m of h.mats) { m.emissive.setRGB(r * k, g * k, b * k); m.emissiveIntensity = 1; }
}

// ======================= quadrupeds =======================
// V2 beast table (metres, V1 px x 0.04825): height on four legs (to the top of the head/hump), nose-to-tail length.
// bl = body length per height: a bear is long and low, a wolf leaner. Kind is read from the look (QUAD in actors.js).
const QFIT = {
  bear: { h: 1.64, len: 3.09, bl: 1.62 },  // 34 px high, 64 long (rearing: 60 px, WP-21 pose)
  wolf: { h: 1.93, len: 3.47, bl: 0.92 }, // 40 px high, 72 long
  dog: { h: 0.82, len: 1.45, bl: 1.0 },   // 17 px high, 30 long
};
const quadKind = (o) => o.kind || (o.hump ? "bear" : o.mane ? "wolf" : "dog");
// Legs (VET): three segments on joints - upper leg, lower leg, then the paw on a wrist (front) or hock (hind) joint.
// Angles are measured from straight down, + = the lower end points backward. Dog and wolf stand on their toes with
// the hock bent 40-45 deg; the bear is plantigrade (heel down, a long flat sole).
const LEGS = {
  digi: { front: [0.32, -0.12, 0.22], hind: [-0.5, 0.55, -0.18], len: [0.44, 0.38, 0.22], sole: 0.2 },
  plant: { front: [0.18, -0.05, 0.0], hind: [-0.22, 0.2, 0.0], len: [0.46, 0.42, 0.1], sole: 0.34 },
};
export function quadruped(o) {
  const mats = [];
  const M = (c) => { const m = toon(c, { unique: true }); mats.push(m); return m; };
  const fur = M(o.fur), dark = M(o.dark || 0x221810);
  const L = o.size || 1, kind = quadKind(o), bear = kind === "bear", wolf = kind === "wolf";
  const fit = QFIT[kind], BL = fit ? fit.bl : 1; // BL stretches the barrel and leg spacing, not the head
  const root = new S.Group();
  const bodyG = new S.Group(); root.add(bodyG);
  // barrel: deeper chest at the front, a tucked waist for the dog and wolf
  const body = mesh(cap(0.32 * L, 0.7 * L * BL), fur); body.rotation.x = Math.PI / 2; body.position.y = 0.72 * L; if (!bear) body.scale.set(0.9, 1, 1.02); bodyG.add(body);
  const chest = mesh(sph(0.33 * L, 10, 8), fur); chest.scale.set(bear ? 1.05 : 0.95, bear ? 1.0 : 1.08, 1.0); chest.position.set(0, (bear ? 0.72 : 0.7) * L, 0.3 * L * BL); bodyG.add(chest);
  if (o.hump) { const hu = mesh(sph(0.33 * L), fur); hu.position.set(0, 0.95 * L, 0.25 * L * BL); bodyG.add(hu); }
  // neck and head: the head sits well forward of the shoulders (out of the wolf's ruff)
  const fwd = wolf ? 0.14 : 0;
  const neck = new S.Group(); neck.position.set(0, 0.85 * L, (0.5 + 0.35 * (BL - 1) + fwd) * L); bodyG.add(neck);
  const nk = mesh(cyl(0.15 * L, 0.2 * L, 0.3 * L, 8), fur); nk.rotation.x = 1.1; nk.position.set(0, -0.04 * L, -0.02 * L); neck.add(nk);
  const head = mesh(sph(0.22 * L, 10, 8), fur); head.scale.set(1, 0.92, 1.05); head.position.set(0, 0.05 * L, 0.18 * L); neck.add(head);
  if (bear) { // a short blunt muzzle
    neck.add(mesh(merge([[box(0.17 * L, 0.14 * L, 0.2 * L), [0, -0.02 * L, 0.4 * L]]]), fur));
  } else { // a long wedge: broad at the skull, narrowing to the nose, the jaw line flat underneath
    neck.add(mesh(merge([[cone(0.11 * L, 0.34 * L, 4), [0, -0.03 * L, 0.46 * L], [Math.PI / 2, Math.PI / 4, 0], [1.05, 1, 0.75]]]), fur));
  }
  const nose = mesh(sph(0.045 * L, 6, 4), dark); nose.position.set(0, (bear ? 0.0 : -0.01) * L, (bear ? 0.5 : 0.62) * L); neck.add(nose);
  for (const s of [-1, 1]) {
    const ear = mesh(o.pointyEars ? cone(0.07 * L, 0.18 * L, 5) : sph(0.07 * L, 6, 5), fur); ear.position.set(0.12 * L * s, 0.24 * L, 0.1 * L); ear.rotation.z = -0.25 * s; neck.add(ear);
    const eye = mesh(sph((o.eyeGlow ? 0.035 : 0.028) * L, 6, 4), o.eyeGlow ? toon(o.eyeGlow, { emissive: o.eyeGlow, ei: 1.2 }) : dark, false); eye.position.set(0.1 * L * s, 0.1 * L, 0.33 * L); neck.add(eye);
  }
  // the white wolf's ruff: a collar of fur round the neck base, behind the head
  if (o.mane) { const mn = mesh(sph(0.3 * L, 10, 8), fur); mn.scale.set(1.1, 1.0, 0.7); mn.position.set(0, 0.86 * L, (0.38 + 0.35 * (BL - 1)) * L); bodyG.add(mn); }
  // legs: hip/shoulder joint -> knee/elbow joint -> hock/wrist joint -> paw
  const LG = bear ? LEGS.plant : LEGS.digi;
  const legs = [];
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const front = z > 0, A = front ? LG.front : LG.hind;
    const reach = 0.62 * L - 0.04 * L; // joint to paw centre
    const k = reach / (LG.len[0] * Math.cos(A[0]) + LG.len[1] * Math.cos(A[1]) + LG.len[2] * Math.cos(A[2]));
    const [l1, l2, l3] = LG.len.map((v) => v * k);
    const r1 = (front ? 0.1 : 0.12) * L * (bear ? 1.25 : 1), r2 = 0.07 * L * (bear ? 1.3 : 1), r3 = 0.05 * L * (bear ? 1.5 : 1);
    const g = new S.Group(); g.position.set(0.2 * L * x, 0.62 * L, 0.38 * L * z * BL); bodyG.add(g);
    g.add(mesh(merge([[sph(r1 * 1.15, 8, 6)], [cyl(r1, r2, l1, 8), [0, -l1 / 2, 0]]]), fur));
    const knee = new S.Group(); knee.position.y = -l1; g.add(knee);
    knee.add(mesh(merge([[sph(r2, 7, 5)], [cyl(r2, r3, l2, 7), [0, -l2 / 2, 0]]]), fur));
    const hock = new S.Group(); hock.position.y = -l2; knee.add(hock);
    hock.add(mesh(merge([[sph(r3 * 1.05, 6, 5)], [cyl(r3, r3 * 0.9, l3, 6), [0, -l3 / 2, 0]]]), fur));
    const pawJ = new S.Group(); pawJ.position.y = -l3; hock.add(pawJ);
    const sole = LG.sole * L;
    pawJ.add(mesh(box(r3 * 2.6, 0.08 * L, sole), dark).translateZ(bear ? sole * 0.3 : sole * 0.25));
    g.rotation.x = A[0]; knee.rotation.x = A[1] - A[0]; hock.rotation.x = A[2] - A[1]; pawJ.rotation.x = -A[2];
    g.userData = { rest: A[0], knee, hock, paw: pawJ, front, A, len: [l1, l2, l3], reach };
    legs.push(g);
  }
  // the tail hangs from the rump: its mesh starts at the pivot and runs out along local +y, carried low (>= 55 deg down)
  const tl = (o.tail || 0.3) * L, tr = (o.tail > 0.45 ? 0.08 : 0.05) * L;
  const tail = new S.Group(); tail.position.set(0, 0.84 * L, -(0.62 + 0.35 * (BL - 1)) * L); bodyG.add(tail);
  const tm = mesh(cap(tr, tl), fur); tm.position.y = tl / 2 + tr * 0.6; tail.add(tm);
  tail.rotation.x = -2.6;
  const q = { root, bodyG, neck, legs, tail, mats, phase: Math.random() * 6, kind: "quad", L, beast: kind };
  root.userData.rig = q;
  bakeRig(q);
  if (fit) { // CA-04: fit the standing beast to the table height, then trim the length (<= 10% stretch)
    const ph = q.phase; poseQuad(q, { t: 0 }, 0); q.phase = ph; root.updateMatrixWorld(true);
    const b = new S.Box3().setFromObject(root, true), k = fit.h / b.max.y;
    const kz = Math.max(0.9, Math.min(1.1, fit.len / ((b.max.z - b.min.z) * k)));
    root.scale.set(k, k, k * kz);
  }
  finishRig(q, false);
  return q;
}
export function poseQuad(q, p, dt) {
  const mv = p.move || 0;
  q.phase += dt * (5 + mv * 9) * (mv > 0.05 ? 1 : 0);
  q.bodyG.rotation.set(0, 0, 0);
  const bob = (0.5 - 0.5 * Math.cos(q.phase * 2)) * 0.022 * mv;
  q.bodyG.position.set(0, bob, 0);
  // trot: diagonal pairs. Each leg swings from the hip; the knee is solved so a planted paw stays on the ground
  // (no dip, no float) and a swinging paw lifts clear; the hock/wrist folds while the paw is in the air.
  const swing = q.beast === "bear" ? 0.42 : 0.55;
  q.legs.forEach((g, i) => {
    const ph = q.phase + (i === 0 || i === 3 ? 0 : Math.PI), u = g.userData, A = u.A, [l1, l2, l3] = u.len;
    const s = Math.sin(ph) * swing * mv, lift = Math.max(0, -Math.cos(ph)) * mv;
    const hf = (u.front ? 0.6 : -0.4) * lift; // front: wrist folds back; hind: hock swings the cannon forward
    const want = u.reach + bob - lift * 0.1 * q.L; // joint-to-paw height wanted in the body frame
    let d = 0;
    for (let it = 0; it < 5; it++) {
      const b2 = A[1] + s + d, b3 = A[2] + s + d + hf;
      const f = l1 * Math.cos(A[0] + s) + l2 * Math.cos(b2) + l3 * Math.cos(b3) - want;
      const df = -l2 * Math.sin(b2) - l3 * Math.sin(b3);
      if (Math.abs(df) < 1e-3) break;
      d = Math.max(-1.2, Math.min(1.2, d - f / df));
    }
    g.rotation.x = u.rest + s;
    u.knee.rotation.x = A[1] - A[0] + d;
    u.hock.rotation.x = A[2] - A[1] + hf;
    u.paw.rotation.x = -(A[2] + s + d + hf) + (u.front ? 0.5 : 0.3) * lift; // flat when planted, toes curl when lifted
  });
  q.neck.rotation.set(0, 0, 0);
  q.tail.rotation.set(-2.6 + Math.sin(p.t * 6) * 0.12, Math.sin(p.t * 4) * 0.3, 0);
  if (p.wind > 0) { q.bodyG.rotation.x = -0.25 * p.wind; q.neck.rotation.x = -0.3 * p.wind; q.bodyG.position.z = -0.15 * p.wind; }
  if (p.rear > 0) { q.bodyG.rotation.x = -0.9 * p.rear; q.legs[0].rotation.x = q.legs[0].userData.rest - 1.2 * p.rear; q.legs[1].rotation.x = q.legs[1].userData.rest - 1.0 * p.rear; }
  if (p.cower) { q.bodyG.position.y = -0.2 * q.L; q.neck.rotation.x = 0.5; q.tail.rotation.x = -2.95; q.bodyG.position.x = Math.sin(p.t * 40) * 0.015; }
  if (p.down) { q.bodyG.rotation.z = Math.PI / 2 * 0.95; q.bodyG.position.y = 0.3 * q.L; q.neck.rotation.x = 0.3; for (const l of q.legs) l.rotation.x = l.userData.rest + 0.3; }
}

// ======================= props =======================
// each returns { obj, col: [colliders in local coords], cam: bool }
const P = {};
const C = (x, z, r) => ({ t: "c", x, z, r });
const B = (x, z, hw, hd, h = 3) => ({ t: "b", x, z, hw, hd, h });

function prism(w, h, d) {
  const sh = new S.Shape();
  sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(0, h); sh.lineTo(-w / 2, 0);
  const g = new S.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2);
  return g;
}

P.house = (o = {}) => {
  const g = new S.Group();
  const w = o.w || 6, d = o.d || 5, h = o.h || 3.2;
  const wall = toon(o.wall || 0xcbbd9e), wood = toon(0x5a4030), roof = toon(o.roof || 0x7a3e2e);
  const base = mesh(box(w, h, d), wall); base.position.y = h / 2; g.add(base);
  for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) for (const z of [-d / 2 + 0.1, d / 2 - 0.1]) { const b = mesh(box(0.25, h, 0.25), wood); b.position.set(x, h / 2, z); g.add(b); }
  const beam = mesh(box(w + 0.1, 0.25, d + 0.1), wood); beam.position.y = h; g.add(beam);
  const r = mesh(prism(w + 0.8, o.rh || 2.4, d + 0.8), roof); r.position.y = h + 0.1; g.add(r);
  if (o.broken) { const hole = mesh(box(1.4, 0.4, 1.6), toon(0x2a2018)); hole.position.set(w * 0.15, h + 1.0, d * 0.25); hole.rotation.x = -0.75; g.add(hole); }
  const door = mesh(box(1.1, 2.0, 0.12), toon(0x3a2818)); door.position.set(0, 1.0, d / 2 + 0.03); g.add(door);
  const winMat = o.lit ? toon(0xffd890, { emissive: 0xffb050, ei: 0.8 }) : toon(0x2a2420);
  for (const x of [-w * 0.3, w * 0.3]) { const wi = mesh(box(0.8, 0.8, 0.1), winMat, false); wi.position.set(x, h * 0.6, d / 2 + 0.04); g.add(wi); }
  for (const z of [-d * 0.2, d * 0.2]) for (const s of [-1, 1]) { const wi = mesh(box(0.1, 0.8, 0.7), winMat, false); wi.position.set(s * (w / 2 + 0.04), h * 0.6, z); g.add(wi); }
  if (o.chimney) { const c = mesh(box(0.7, 2.2, 0.7), toon(0x7a7068)); c.position.set(w * 0.3, h + 1.6, -d * 0.2); g.add(c); }
  if (o.sign) { const s = mesh(box(1.4, 0.6, 0.08), toon(0x6a4a30)); s.position.set(w * 0.3 + 0.8, h * 0.85, d / 2 + 0.6); s.rotation.y = Math.PI / 2; g.add(s);
    const arm = mesh(box(0.08, 0.08, 1.2), wood); arm.position.set(w * 0.3 + 0.8, h * 0.85 + 0.35, d / 2 + 0.4); g.add(arm); }
  return { obj: g, col: [B(0, 0, w / 2, d / 2, h + 2)] };
};
P.smithy = () => {
  const g = new S.Group();
  const wood = toon(0x5a4030), roof = toon(0x4a3a30), stone = toon(0x6e6a66);
  for (const [x, z] of [[-2.6, -2], [2.6, -2], [-2.6, 2], [2.6, 2]]) { const p = mesh(box(0.3, 3, 0.3), wood); p.position.set(x, 1.5, z); g.add(p); }
  const r = mesh(prism(6.4, 1.6, 5.2), roof); r.position.y = 3; g.add(r);
  const back = mesh(box(5.4, 3, 0.3), toon(0xa89c84)); back.position.set(0, 1.5, -2.1); g.add(back);
  const forge = mesh(box(1.6, 1.0, 1.2), stone); forge.position.set(-1.4, 0.5, -1.2); g.add(forge);
  const coals = mesh(box(1.2, 0.1, 0.8), toon(0xff7a30, { emissive: 0xff5010, ei: 1.0, unique: true }), false); coals.position.set(-1.4, 1.03, -1.2); g.add(coals);
  const anvil = mesh(box(0.7, 0.5, 0.35), toon(0x3a3a3e)); anvil.position.set(1, 0.5, 0.2); g.add(anvil);
  const ab = mesh(box(0.35, 0.4, 0.3), toon(0x3a3a3e)); ab.position.set(1, 0.2, 0.2); g.add(ab);
  g.userData.coals = coals;
  return { obj: g, col: [B(0, -1.2, 2.8, 1.1, 3), B(1, 0.2, 0.4, 0.3, 1)] };
};
P.gallows = () => {
  const g = new S.Group();
  const wood = toon(0x4e3a2a);
  const plat = mesh(box(3.2, 1.0, 3.2), wood); plat.position.y = 0.5; g.add(plat);
  for (const x of [-1.2, 1.2]) { const p = mesh(box(0.25, 4.2, 0.25), wood); p.position.set(x, 3.1, 0); g.add(p); }
  const beam = mesh(box(2.8, 0.25, 0.3), wood); beam.position.y = 5.1; g.add(beam);
  const rope = mesh(cyl(0.025, 0.025, 1.3), toon(0xb0a070)); rope.position.set(0, 4.35, 0); g.add(rope);
  const loop = mesh(new S.TorusGeometry(0.14, 0.025, 4, 10), toon(0xb0a070)); loop.position.set(0, 3.6, 0); g.add(loop);
  const steps = mesh(box(1, 0.5, 1), wood); steps.position.set(0, 0.25, 2.0); g.add(steps);
  return { obj: g, col: [B(0, 0, 1.6, 1.6, 5)] };
};
P.well = () => {
  const g = new S.Group();
  const st = toon(0x7a746c);
  const ring = mesh(cyl(1.1, 1.2, 0.9, 12), st); ring.position.y = 0.45; g.add(ring);
  const water = mesh(cyl(0.9, 0.9, 0.05, 12), toon(0x203038)); water.position.y = 0.8; g.add(water);
  for (const x of [-1, 1]) { const p = mesh(box(0.15, 2.2, 0.15), toon(0x5a4030)); p.position.set(x, 1.5, 0); g.add(p); }
  const r = mesh(prism(2.8, 0.9, 1.6), toon(0x6a3a2a)); r.position.y = 2.6; g.add(r);
  return { obj: g, col: [C(0, 0, 1.25)] };
};
P.swing = () => {
  const g = new S.Group();
  const wood = toon(0x6a4a30);
  // A-frame legs: feet spread apart on the ground, meeting under the top beam
  for (const x of [-1.4, 1.4]) for (const z of [-0.6, 0.6]) { const l = mesh(cyl(0.06, 0.06, 2.6), wood); l.position.set(x, 1.25, z * 0.6); l.rotation.x = -z * 0.45; g.add(l); }
  const top = mesh(cyl(0.07, 0.07, 3.0), wood); top.rotation.z = Math.PI / 2; top.position.y = 2.45; g.add(top);
  const seat = new S.Group(); seat.position.y = 2.45; g.add(seat);
  for (const x of [-0.3, 0.3]) { const r = mesh(cyl(0.015, 0.015, 1.9), toon(0xb0a070)); r.position.set(x, -0.95, 0); seat.add(r); }
  const sb = mesh(box(0.75, 0.06, 0.3), wood); sb.position.y = -1.9; seat.add(sb);
  g.userData.seat = seat;
  const box2 = mesh(box(2.6, 0.25, 2.6), toon(0x8a6a48)); box2.position.set(3.2, 0.12, 0); g.add(box2);
  const sand = mesh(box(2.3, 0.2, 2.3), toon(0xc8b890)); sand.position.set(3.2, 0.15, 0); g.add(sand);
  return { obj: g, col: [C(-1.4, 0, 0.3), C(1.4, 0, 0.3)] };
};
P.pine = () => {
  const g = new S.Group();
  const tr = mesh(cyl(0.18, 0.28, 2.2, 6), toon(0x4a3426)); tr.position.y = 1.1; g.add(tr);
  const leaf = toon(0x2e4a34);
  const sizes = [[2.0, 3.2, 2.6], [1.55, 2.6, 4.2], [1.0, 2.2, 5.6]];
  for (const [r, h, y] of sizes) { const c = mesh(cone(r, h, 7), leaf); c.position.y = y; g.add(c); }
  return { obj: g, col: [C(0, 0, 0.45)] };
};
P.deadtree = () => {
  const g = new S.Group();
  const bark = toon(0x3e3028);
  const tr = mesh(cyl(0.16, 0.32, 4, 6), bark); tr.position.y = 2; g.add(tr);
  const br = [[0.9, 2.6, 0.7, 1.6], [-0.8, 3.0, -0.8, 1.4], [0.2, 3.6, 0.4, 1.2], [-0.4, 2.2, 1.0, 1.1]];
  for (const [x, y, rz, l] of br) { const b = mesh(cyl(0.05, 0.1, l, 5), bark); b.position.set(x * 0.5, y, 0); b.rotation.z = -rz; b.rotation.y = x * 2; g.add(b); }
  return { obj: g, col: [C(0, 0, 0.4)] };
};
P.bush = () => {
  const g = new S.Group();
  const c = toon(0x46583a);
  for (const [x, y, z, r] of [[0, 0.4, 0, 0.6], [0.45, 0.3, 0.2, 0.45], [-0.4, 0.32, -0.1, 0.45]]) { const s = mesh(new S.IcosahedronGeometry(r, 0), c); s.position.set(x, y, z); g.add(s); }
  return { obj: g, col: [] };
};
P.rock = (o = {}) => {
  const s = o.s || 1;
  const m = mesh(new S.IcosahedronGeometry(1, 0), toon(o.color || 0x7a766e));
  m.scale.set(1.2 * s, 0.8 * s, 1.0 * s); m.position.y = 0.4 * s; m.rotation.set(0.3, Math.random() * 6, 0.2);
  const g = new S.Group(); g.add(m);
  return { obj: g, col: [C(0, 0, 1.0 * s)] };
};
P.rubble = () => {
  const g = new S.Group();
  const c = toon(0x7a746c);
  for (let i = 0; i < 9; i++) { const r = mesh(new S.IcosahedronGeometry(0.5 + Math.random() * 0.6, 0), c); r.position.set((Math.random() - 0.5) * 4, 0.3 + Math.random() * 0.8, (Math.random() - 0.5) * 2.5); r.rotation.set(Math.random(), Math.random(), Math.random()); g.add(r); }
  return { obj: g, col: [B(0, 0, 2.4, 1.6, 2)] };
};
// the locked wooden gate on the forest road: two log posts, a mossy lintel, two plank doors chained shut
P.forestgate = () => {
  const g = new S.Group();
  const wood = toon(0x4e3a2a), dark = toon(0x3a2a1e), iron = toon(0x2e2c30), moss = toon(0x4f6a38);
  for (const x of [-3.7, 3.7]) {
    const p = mesh(cyl(0.38, 0.45, 4.6, 8), wood); p.position.set(x, 2.3, 0); g.add(p);
    const m = mesh(sph(0.3, 6, 4), moss); m.scale.set(1.2, 0.5, 1.2); m.position.set(x, 4.62, 0); g.add(m);
    // palisade stubs beside the posts
    for (const k of [1, 2]) { const st = mesh(cyl(0.18, 0.22, 2.6 - k * 0.4, 6), dark); st.position.set(x + Math.sign(x) * k * 0.75, 1.3 - k * 0.2, 0.1); g.add(st);
      const tip = mesh(cone(0.2, 0.4, 6), dark); tip.position.set(x + Math.sign(x) * k * 0.75, 2.8 - k * 0.6, 0.1); g.add(tip); }
  }
  const lintel = mesh(cyl(0.34, 0.34, 8.6, 8), wood); lintel.rotation.z = Math.PI / 2; lintel.position.y = 4.55; g.add(lintel);
  const mk = (side) => {
    const hinge = new S.Group(); hinge.position.set(3.3 * side, 0, 0); g.add(hinge);
    for (let i = 0; i < 4; i++) { const pl = mesh(box(0.8, 3.6, 0.16), i % 2 ? wood : dark); pl.position.set(-side * (0.42 + i * 0.82), 1.9, 0); hinge.add(pl); }
    for (const y of [0.8, 3.0]) { const b = mesh(box(3.2, 0.14, 0.06), iron); b.position.set(-side * 1.65, y, 0.11); hinge.add(b); }
    const br = mesh(box(0.2, 3.3, 0.1), dark); br.position.set(-side * 1.65, 1.9, 0.1); br.rotation.z = side * 0.75; hinge.add(br);
    return hinge;
  };
  const doorL = mk(-1), doorR = mk(1);
  // chain and padlock across the middle
  const lock = new S.Group(); g.add(lock);
  const pad = mesh(box(0.42, 0.5, 0.18), iron); pad.position.set(0, 1.9, 0.25); lock.add(pad);
  const sh = mesh(new S.TorusGeometry(0.14, 0.04, 4, 10, Math.PI), iron); sh.position.set(0, 2.15, 0.25); lock.add(sh);
  for (let i = -4; i <= 4; i++) { if (!i) continue; const l = mesh(new S.TorusGeometry(0.1, 0.03, 4, 8), iron); l.position.set(i * 0.2, 1.95 + Math.abs(i) * 0.06, 0.2); l.rotation.y = (i % 2) * Math.PI / 2; lock.add(l); }
  g.userData.doors = [doorL, doorR]; g.userData.lock = lock;
  return { obj: g, col: [C(-2.8, 0, 0.8), C(-1.4, 0, 0.8), C(0, 0, 0.8), C(1.4, 0, 0.8), C(2.8, 0, 0.8), C(-3.7, 0, 0.5), C(3.7, 0, 0.5), C(-4.9, 0, 0.45), C(4.9, 0, 0.45)] };
};
P.log = () => {
  const g = new S.Group();
  const l = mesh(cyl(0.55, 0.6, 9, 8), toon(0x5a4232)); l.rotation.z = Math.PI / 2; l.position.y = 0.55; g.add(l);
  for (const x of [-2.5, 1.8]) { const b = mesh(cyl(0.08, 0.12, 1.4, 5), toon(0x5a4232)); b.position.set(x, 1.1, 0.3); b.rotation.x = 0.6; g.add(b); }
  return { obj: g, col: [B(0, 0, 4.6, 0.7, 1.4)] };
};
P.wall = (o) => { // axis aligned segment
  const g = new S.Group();
  const w = o.w, d = o.d, h = o.h || 4;
  const m = mesh(box(w, h, d), toon(o.color || 0x8a8478)); m.position.y = h / 2; g.add(m);
  if (o.crenel) { const top = mesh(box(w + 0.2, 0.3, d + 0.2), toon(0x6e6a62)); top.position.y = h; g.add(top); }
  return { obj: g, col: [B(0, 0, w / 2, d / 2, h)], cam: true };
};
P.ruinwall = (o = {}) => {
  const g = new S.Group();
  const w = o.w || 6;
  const c = toon(0x8a8478);
  const n = Math.max(2, Math.round(w / 1.2));
  for (let i = 0; i < n; i++) {
    const h = 1 + Math.abs(Math.sin(i * 2.3 + w)) * (o.h || 4);
    const m = mesh(box(w / n + 0.02, h, 0.8), c); m.position.set(-w / 2 + (i + 0.5) * (w / n), h / 2, 0); g.add(m);
  }
  return { obj: g, col: [B(0, 0, w / 2, 0.45, 3)] };
};
P.pillar = (o = {}) => {
  const g = new S.Group();
  const h = o.h || 4.5;
  const c = toon(0x8e8a82);
  const base = mesh(box(1.0, 0.4, 1.0), c); base.position.y = 0.2; g.add(base);
  const p = mesh(cyl(0.35, 0.4, h, 8), c); p.position.y = h / 2 + 0.3; g.add(p);
  if (!o.broken) { const cap2 = mesh(box(0.95, 0.35, 0.95), c); cap2.position.y = h + 0.45; g.add(cap2); }
  return { obj: g, col: [C(0, 0, 0.55)] };
};
P.grave = () => {
  const g = new S.Group();
  const c = toon(0x6e6e68);
  const s = mesh(box(0.7, 0.9, 0.18), c); s.position.y = 0.45; s.rotation.z = (Math.random() - 0.5) * 0.3; g.add(s);
  const t = mesh(cyl(0.35, 0.35, 0.18, 10, 1), c); t.rotation.x = Math.PI / 2; t.position.y = 0.9; g.add(t);
  const mound = mesh(box(0.8, 0.15, 1.6), toon(0x4a4030)); mound.position.set(0, 0.07, 0.9); g.add(mound);
  return { obj: g, col: [C(0, 0, 0.4)] };
};
P.barrel = () => { const g = new S.Group(); const b = mesh(cyl(0.38, 0.38, 0.95, 10), toon(0x6a4a30)); b.position.y = 0.48; g.add(b); for (const y of [0.2, 0.75]) { const r = mesh(cyl(0.4, 0.4, 0.06, 10), toon(0x3a3a3a)); r.position.y = y; g.add(r); } return { obj: g, col: [C(0, 0, 0.42)] }; };
P.crate = () => { const g = new S.Group(); const b = mesh(box(0.9, 0.9, 0.9), toon(0x7a5a3a)); b.position.y = 0.45; g.add(b); return { obj: g, col: [C(0, 0, 0.6)] }; };
P.cart = () => {
  const g = new S.Group(); const w = toon(0x6a4a30);
  const bed = mesh(box(1.6, 0.5, 2.6), w); bed.position.y = 0.9; g.add(bed);
  for (const [x, z] of [[-0.9, 0.7], [0.9, 0.7], [-0.9, -0.7], [0.9, -0.7]]) { const wh = mesh(cyl(0.5, 0.5, 0.12, 10), toon(0x3a2a20)); wh.rotation.z = Math.PI / 2; wh.position.set(x, 0.5, z); g.add(wh); }
  const shaft = mesh(box(0.1, 0.1, 2), w); shaft.position.set(0, 0.7, 2.2); g.add(shaft);
  return { obj: g, col: [B(0, 0, 0.9, 1.4, 1.5)] };
};
P.campfire = () => {
  const g = new S.Group();
  const stone = toon(0x6e6a66);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; const s = mesh(new S.IcosahedronGeometry(0.2, 0), stone); s.position.set(Math.cos(a) * 0.6, 0.12, Math.sin(a) * 0.6); g.add(s); }
  for (let i = 0; i < 3; i++) { const l = mesh(cyl(0.07, 0.08, 0.9, 5), toon(0x4a3020)); l.rotation.z = Math.PI / 2; l.rotation.y = (i / 3) * Math.PI; l.position.y = 0.12; g.add(l); }
  const flame = makeFlame(1); flame.position.y = 0.15; g.add(flame);
  g.userData.flame = flame;
  return { obj: g, col: [C(0, 0, 0.75)], fire: { y: 0.6, power: 1 } };
};
export function makeFlame(s) {
  const g = new S.Group();
  const o = mesh(cone(0.32 * s, 0.9 * s, 6), basic(0xe8641c, { fog: true }), false); o.position.y = 0.42 * s; g.add(o);
  const y = mesh(cone(0.18 * s, 0.6 * s, 6), basic(0xffd060), false); y.position.y = 0.3 * s; g.add(y);
  for (const m of [o, y]) m.layers.set(LAYERS.FX);
  g.userData.parts = [o, y];
  return g;
}
P.brazier = () => {
  const g = new S.Group();
  const iron = toon(0x2e2a28);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; const l = mesh(cyl(0.04, 0.04, 1.3, 5), iron); l.position.set(Math.cos(a) * 0.22, 0.6, Math.sin(a) * 0.22); l.rotation.set(Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25); g.add(l); }
  const bowl = mesh(cyl(0.42, 0.22, 0.3, 8), iron); bowl.position.y = 1.25; g.add(bowl);
  const flame = makeFlame(0.75); flame.position.y = 1.35; g.add(flame);
  g.userData.flame = flame;
  return { obj: g, col: [C(0, 0, 0.4)], fire: { y: 1.8, power: 0.8 } };
};
P.herb = () => {
  const g = new S.Group();
  const leafMat = toon(0x5aa04a, { unique: true }), flowerMat = toon(0xf0e8d0, { unique: true });
  for (let i = 0; i < 6; i++) { const l = mesh(cone(0.07, 0.4, 4), leafMat, false); const a = (i / 6) * Math.PI * 2; l.position.set(Math.cos(a) * 0.1, 0.18, Math.sin(a) * 0.1); l.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); g.add(l); }
  for (let i = 0; i < 3; i++) { const f = mesh(sph(0.05, 6, 4), flowerMat, false); f.position.set((i - 1) * 0.08, 0.42, (i % 2) * 0.06); g.add(f); }
  g.userData.mats = [leafMat, flowerMat];
  return { obj: g, col: [] };
};
P.signpost = () => {
  const g = new S.Group(); const w = toon(0x6a4a30);
  const p = mesh(cyl(0.1, 0.12, 2.6, 6), w); p.position.y = 1.3; g.add(p);
  for (const [y, ry] of [[2.2, 0.8], [1.85, -0.9], [1.5, 2.4]]) { const b = mesh(box(1.2, 0.25, 0.06), toon(0x8a6a48)); b.position.set(Math.sin(ry) * 0.5, y, Math.cos(ry) * 0.5); b.rotation.y = ry + Math.PI / 2; g.add(b); }
  return { obj: g, col: [C(0, 0, 0.3)] };
};
// a rough standing stone; o.carve adds a faint red spiral on its +z face
P.menhir = (o = {}) => {
  const g = new S.Group();
  const h = o.h || 3;
  const st = mesh(cyl(0.38, 0.62, h, 5), toon(0x55524e)); st.position.y = h / 2 - 0.1; st.scale.z = 0.62; st.rotation.y = 0.3; g.add(st);
  const top = mesh(cone(0.4, 0.45, 5), toon(0x55524e)); top.position.y = h + 0.1; top.scale.z = 0.62; top.rotation.y = 0.3; g.add(top);
  g.rotation.z = o.tilt || 0;
  if (o.carve) {
    const pts = [];
    for (let i = 0; i <= 60; i++) { const a = i * 0.32, r = 0.03 + i * 0.0045; pts.push(new S.Vector3(Math.cos(a) * r, h * 0.55 + Math.sin(a) * r, 0.42)); }
    const sp = new S.Mesh(new S.TubeGeometry(new S.CatmullRomCurve3(pts), 90, 0.018, 4), basic(0xb0301c));
    sp.layers.set(LAYERS.FX);
    g.add(sp);
  }
  return { obj: g, col: [C(0, 0, 0.62)] };
};
// the low stone slab the hero wakes on
P.slab = () => {
  const g = new S.Group();
  const b = mesh(box(2.5, 0.45, 1.3), toon(0x5e5a56)); b.position.y = 0.22; g.add(b);
  const t = mesh(box(2.3, 0.08, 1.15), toon(0x6e6a64)); t.position.y = 0.48; g.add(t);
  return { obj: g, col: [B(0, 0, 1.3, 0.7, 0.6)] };
};
P.altar = () => { const g = new S.Group(); const c = toon(0x8a8478); const b = mesh(box(3, 1.1, 1.4), c); b.position.y = 0.55; g.add(b); const t = mesh(box(3.3, 0.2, 1.7), toon(0x6e6a62)); t.position.y = 1.15; g.add(t); return { obj: g, col: [B(0, 0, 1.6, 0.8, 1.3)] }; };
P.angel = () => {
  const h = humanoid({ skin: 0x9a968e, body: 0x9a968e, legs: 0x9a968e, boots: 0x9a968e, robe: 0x9a968e, hair: 0x9a968e, longHair: true, scale: 1.6, role: "statue" });
  poseHumanoid(h, { t: 0, arms: true }, 0);
  h.armL.rotation.set(-2.6, 0, 0.3); h.armR.rotation.set(-2.6, 0, -0.3);
  const g = new S.Group(); g.add(h.root);
  const ped = mesh(box(1.6, 1.0, 1.6), toon(0x7a766e)); ped.position.y = -0.5; g.add(ped);
  h.root.position.y = 0;
  const wingMat = toon(0xa8a49c, { side: THREE.DoubleSide });
  for (const s of [-1, 1]) { const w = mesh(prism(1.6, 2.4, 0.1), wingMat); w.position.set(0.5 * s, 1.6, -0.35); w.rotation.set(0, s * 0.5, s * -0.5); g.add(w); }
  g.position.y = 1.0;
  const outer = new S.Group(); outer.add(g);
  return { obj: outer, col: [C(0, 0, 0.9)] };
};
P.sarcophagus = () => { const g = new S.Group(); const b = mesh(box(1.3, 0.9, 2.6), toon(0x7a766e)); b.position.y = 0.45; g.add(b); const lid = mesh(box(1.45, 0.25, 2.75), toon(0x8e8a82)); lid.position.y = 1.0; lid.rotation.y = 0.08; g.add(lid); return { obj: g, col: [B(0, 0, 0.7, 1.35, 1.2)] }; };
P.pedestal = () => { const g = new S.Group(); const c = toon(0x7e7a72); const p = mesh(cyl(0.35, 0.45, 1.0, 8), c); p.position.y = 0.5; g.add(p); const t = mesh(box(0.8, 0.15, 0.8), c); t.position.y = 1.05; g.add(t); const gem = mesh(new S.OctahedronGeometry(0.16, 0), toon(0xd8c088, { emissive: 0x806020, ei: 0.4 })); gem.position.y = 1.3; g.add(gem); g.userData.gem = gem; return { obj: g, col: [C(0, 0, 0.5)] }; };
P.kiln = () => {
  const g = new S.Group();
  const d = mesh(new S.SphereGeometry(1.8, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), toon(0x5a4a3a)); d.scale.y = 0.75; g.add(d);
  const ash = mesh(cyl(3.2, 3.4, 0.06, 14), toon(0x8a8680)); ash.position.y = 0.02; g.add(ash);
  const top = mesh(cyl(0.25, 0.3, 0.3, 6), toon(0x2a2420)); top.position.y = 1.4; g.add(top);
  return { obj: g, col: [C(0, 0, 1.8)], smoke: true };
};
P.hut = () => {
  const r = P.house({ w: 4.5, d: 4, h: 2.6, wall: 0x6a5040, roof: 0x3e3028, rh: 1.8 });
  return r;
};
P.bones = () => { const g = new S.Group(); const c = toon(0xd8d0bc); for (let i = 0; i < 4; i++) { const b = mesh(cyl(0.03, 0.03, 0.5, 5), c); b.rotation.set(Math.PI / 2, Math.random() * 3, 0); b.position.set((Math.random() - 0.5) * 0.6, 0.04, (Math.random() - 0.5) * 0.6); g.add(b); } const s = mesh(sph(0.11, 8, 6), c); s.position.set(0.25, 0.1, 0.1); g.add(s); return { obj: g, col: [] }; };
// the greatsword standing in the ash, point buried
P.cursedsword = () => {
  const g = new S.Group();
  const w = makeWeapon("greatsword", (c) => toon(c));
  w.rotation.set(Math.PI + 0.12, 0, 0.08); w.position.y = 1.85; g.add(w);
  const ash = mesh(cyl(0.5, 0.7, 0.12, 8), toon(0x3a3430)); ash.position.y = 0.02; g.add(ash);
  return { obj: g, col: [] };
};
P.scroll = () => { const g = new S.Group(); const p = mesh(box(0.42, 0.02, 0.32), toon(0xe0d4b0)); p.position.y = 0.03; g.add(p); const r = mesh(cyl(0.05, 0.05, 0.42, 6), toon(0xc8b890)); r.rotation.z = Math.PI / 2; r.position.set(0, 0.05, -0.16); g.add(r); return { obj: g, col: [] }; };
P.bigshield = () => { const g = new S.Group(); const s = mesh(box(0.9, 1.5, 0.12), toon(0x6a6e74)); s.position.set(0, 0.75, 0); s.rotation.x = -0.25; g.add(s); const r = mesh(box(0.12, 1.2, 0.16), toon(0x8a7040)); r.position.set(0, 0.75, 0.04); r.rotation.x = -0.25; g.add(r); return { obj: g, col: [] }; };
P.slit = () => { const g = new S.Group(); const s = mesh(box(0.12, 0.6, 0.18), toon(0x141010)); s.position.y = 1.3; g.add(s); return { obj: g, col: [] }; };
P.door = () => { const g = new S.Group(); const s = mesh(box(6.2, 5, 0.9), toon(0x6e6a62)); s.position.y = 2.5; g.add(s); const m = mesh(box(1.2, 1.2, 1.0), toon(0x8a7a5a)); m.position.y = 2.6; g.add(m); return { obj: g, col: [B(0, 0, 3.1, 0.6, 5)], cam: true }; };
P.mural = (tex) => {
  const g = new S.Group();
  const frame = mesh(box(8.6, 4.6, 0.3), toon(0x5a5048)); frame.position.y = 2.6; g.add(frame);
  const strips = [];
  for (let i = 0; i < 4; i++) {
    const t = tex.clone(); t.needsUpdate = true; t.repeat.set(0.25, 1); t.offset.set(i * 0.25, 0);
    const m = new S.Mesh(new S.PlaneGeometry(2, 4), new S.MeshBasicMaterial({ map: t, fog: true }));
    m.position.set(-3 + i * 2, 2.6, 0.17);
    g.add(m); strips.push(m);
  }
  g.userData.strips = strips;
  return { obj: g, col: [] };
};
P.ritual = () => {
  const g = new S.Group();
  const mat = basic(0xe8d090, { opacity: 0.55, depthWrite: false });
  for (const [r, w] of [[8.5, 0.18], [6, 0.14], [2.2, 0.12]]) { const ring = new S.Mesh(new S.RingGeometry(r - w, r, 48), mat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; ring.layers.set(LAYERS.FX); g.add(ring); }
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; const l = new S.Mesh(new S.PlaneGeometry(0.12, 6.3), mat); l.rotation.x = -Math.PI / 2; l.rotation.z = a; l.position.set(Math.cos(a) * 0, 0.06, 0); l.layers.set(LAYERS.FX); g.add(l); }
  g.userData.mat = mat;
  return { obj: g, col: [] };
};
// a wall torch: an iron bracket out of the wall (local -z), a pitch-soaked stick, a small flame
P.torch = () => {
  const g = new S.Group();
  const iron = toon(0x2a2624);
  const plate = mesh(box(0.25, 0.4, 0.06), iron); plate.position.set(0, 2.1, -0.05); g.add(plate);
  const arm = mesh(box(0.06, 0.06, 0.35), iron); arm.position.set(0, 2.05, 0.12); g.add(arm);
  const stick = mesh(cyl(0.045, 0.035, 0.6, 5), toon(0x4a3020)); stick.position.set(0, 2.25, 0.3); stick.rotation.x = 0.3; g.add(stick);
  const flame = makeFlame(0.45); flame.position.set(0, 2.5, 0.38); g.add(flame);
  g.userData.flame = flame;
  return { obj: g, col: [], fire: { y: 2.7, power: 0.55 } };
};
P.floor = (o) => { const g = new S.Group(); const m = mesh(box(o.w, 0.3, o.d), toon(o.color || 0x7e7a72), false); m.position.y = -0.1; g.add(m); return { obj: g, col: [] }; };

export const PROPS = P;
