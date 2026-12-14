// The open world: terrain, grass, sky, lighting, collision, and every place in the game.
import { THREE, R, toon, basic, LAYERS, fbm, clamp, lerp, smooth, rng, distToPath } from "./core.js";
import { PROPS, makeFlame } from "./models.js";

// ================= layout constants =================
export const SPOT = {
  start: { x: 0, z: 127 }, village: { x: 0, z: 40 }, cross: { x: 0, z: -15 },
  monGate: { x: -90, z: -55 }, forestGate: { x: 62, z: -57 }, tombGate: { x: 78, z: 67 },
};
const PATHS = [
  [[0, 118], [0, 70], [0, 40], [0, 10], [0, -15]],
  [[0, -15], [-40, -28], [-75, -50], [-92, -55], [-110, -55], [-110, -68]],
  [[0, -15], [30, -32], [50, -48], [62, -57]],
  [[0, -15], [35, 0], [70, 40], [76, 58], [79, 67]],
];
export const MON = { x0: -132, x1: -88, z0: -152, z1: -38 };
export const TOMB = { x0: 98, x1: 152, z0: 53, z1: 112 };
export const FOREST = { x0: 58, x1: 166, z0: -172, z1: -42 };
export const TRAIL = [[60, -57], [70, -62], [78, -68], [88, -82], [80, -97], [92, -112], [108, -110], [118, -122], [124, -128]];
export const FALSE_TRAILS = [
  [[88, -82], [104, -74], [114, -70]],
  [[80, -97], [70, -110], [66, -124]],
  [[92, -112], [96, -128], [100, -146]],
];
export const ASH = [[84, -90, 4.2], [100, -111, 4.2]];
export const HUT = { x: 125, z: -126, r: 14 };
// a narrow path slips away behind the charcoal burners' hut to the white wolf's den
export const WOLF_PATH = [[135, -132], [141, -139], [146, -147], [150, -153]];
export const WOLF_DEN = { x: 151, z: -157, r: 10 };
export const ARENAS = {
  village: { x: 0, z: 40, r: 24 }, mon: { x: -110, z: -125, r: 13 }, forest: { x: 125, z: -126, r: 13 }, tomb: { x: 115, z: 95, r: 13 },
};

function rectDist(x, z, r) { const dx = Math.max(r.x0 - x, 0, x - r.x1), dz = Math.max(r.z0 - z, 0, z - r.z1); return Math.hypot(dx, dz); }
const baseH = (x, z) => (fbm(x * 0.011 + 3, z * 0.011 - 7) - 0.5) * 16 + (fbm(x * 0.05, z * 0.05) - 0.5) * 1.6;
const FLAT = [
  { c: { x: 0, z: 40 }, r: 46, f: 16 }, { c: { x: 0, z: 128 }, r: 22, f: 12 }, { c: { x: 0, z: -15 }, r: 10, f: 10 },
  { rect: MON, f: 14 }, { rect: TOMB, f: 14 }, { c: { x: 125, z: -126 }, r: 16, f: 8 }, { c: { x: 70, z: -63 }, r: 7, f: 6 },
  { c: { x: 151, z: -157 }, r: 12, f: 8 },
  // the field around the buried tomb's stairwell sits level with the field over the crypt
  { rect: { x0: 74, x1: 100, z0: 59, z1: 75 }, f: 10, same: 4 },
];
for (const f of FLAT) {
  const cx = f.rect ? (f.rect.x0 + f.rect.x1) / 2 : f.c.x, cz = f.rect ? (f.rect.z0 + f.rect.z1) / 2 : f.c.z;
  f.h = f.same != null ? FLAT[f.same].h : baseH(cx, cz);
}
// the old king's tomb lies buried: its floor is TOMB_D under the field, reached by a stairwell from the west
export const TOMB_D = 9;
const PIT = { x0: 99.6, x1: 150.4, z0: 54.6, z1: 111.4 };
export const STAIR = { x0: 79, x1: 100.5, z0: 65, z1: 69, top: 81, bot: 97, roof: 90 };
function tombSink(x, z) {
  if (x < 78 || x > 151 || z < 54 || z > 112) return 0;
  if (x > PIT.x0 && x < PIT.x1 && z > PIT.z0 && z < PIT.z1) return TOMB_D;
  const s = STAIR;
  if (x > s.x0 && x <= PIT.x0 && z > s.z0 - 1 && z < s.z1 + 1) return TOMB_D * clamp((x - s.top) / (s.bot - s.top), 0, 1);
  return 0;
}
// the field level over the crypt
export const tombSurface = () => FLAT[4].h;
// the rock ceiling over the player, if any (the crypt and the covered end of the stairwell)
export function ceilAt(x, z) {
  if ((x > 98 && x < 152 && z > 53 && z < 112) || (x > STAIR.roof && x < 101 && z > 61 && z < 73)) return FLAT[4].h - 0.7;
  return Infinity;
}
// the plaza before Gwanghwamun: a separate flat zone far east of the map, reached after the white wolf
export const PLAZA = { x: 2000, z: 0, x0: -27, x1: 27, z0: -31, z1: 104 };
export const inPlaza = (x) => x > 1500;
// the Gwanghwamun zone: flat earth, the raised stone terrace (woldae) before the gate, a ramp down its middle
export const WOLDAE = { hw: 15, z0: -31.5, z1: -17, h: 0.9, ramp: 4.5, rampW: 3.2 };
function plazaGround(x, z) {
  const lx = x - PLAZA.x, lz = z - PLAZA.z, W = WOLDAE;
  if (Math.abs(lx) <= W.hw && lz >= W.z0 && lz <= W.z1) return W.h;
  if (Math.abs(lx) <= W.rampW && lz > W.z1 && lz < W.z1 + W.ramp) return W.h * (1 - (lz - W.z1) / W.ramp);
  return 0;
}
// the river between the ruins and the village: deep everywhere except the ford on the road
export const RIVER = [[-188, 97], [-140, 93], [-100, 92], [-62, 92], [-36, 88], [-16, 86], [0, 86], [20, 86], [33, 93], [39, 108], [46, 128], [54, 150], [60, 182]];
export const FORD = { x: 0, z: 86, hw: 3 };
const RIV_BB = { x0: -200, x1: 72, z0: 78, z1: 195 };
const RIV_WALL = 3.6, RIV_DEPTH = 1.6, RIV_LEVEL = 0.45;
// nearest point on the river's centre line
export function riverNear(x, z) {
  if (x < RIV_BB.x0 || x > RIV_BB.x1 || z < RIV_BB.z0 || z > RIV_BB.z1) return null;
  let best = 1e9, bx = 0, bz = 0, tx = 1, tz = 0;
  for (let i = 0; i < RIVER.length - 1; i++) {
    const [ax, az] = RIVER[i], [cx, cz] = RIVER[i + 1];
    const dx = cx - ax, dz = cz - az, l2 = dx * dx + dz * dz;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
    const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < best) { best = d; bx = px; bz = pz; const l = Math.sqrt(l2); tx = dx / l; tz = dz / l; }
  }
  return { d: best, x: bx, z: bz, tx, tz };
}
const inFordBand = (x, z) => Math.abs(z - FORD.z) < 9 && Math.abs(x - FORD.x) < 20;
function riverCarve(x, z) {
  const n = riverNear(x, z);
  if (!n || n.d >= 5.5) return 0;
  let k = 1 - smooth(2.5, 5.5, n.d);
  if (inFordBand(x, z)) k *= 0.36 + 0.64 * smooth(FORD.hw, FORD.hw + 2.5, Math.abs(x - FORD.x));
  return RIV_DEPTH * k;
}

// terrain before the river cuts its bed
function ground0(x, z) {
  let h = baseH(x, z);
  if (rectDist(x, z, FOREST) < 1) h = lerp(h, baseH(110, -105), 0.5);
  for (const f of FLAT) {
    const d = f.rect ? rectDist(x, z, f.rect) : Math.max(0, Math.hypot(x - f.c.x, z - f.c.z) - f.r);
    const k = 1 - smooth(0, f.f, d);
    if (k > 0) h = lerp(h, f.h, k);
  }
  const ex = Math.max(-165 - x, x - 185, 0), ez = Math.max(-195 - z, z - 165, 0);
  const e = Math.hypot(ex, ez);
  if (e > 0) h += e * e * 0.03 + e * 0.5 + fbm(x * 0.04, z * 0.04) * e * 0.4;
  return h;
}
export function ground(x, z) { if (x > 1500) return plazaGround(x, z); return ground0(x, z) - riverCarve(x, z) - tombSink(x, z); }
// height of the river surface
export const waterY = (x, z) => ground0(x, z) - RIV_LEVEL;
// the slab at the centre of the ash altar (the start)
export const ALTAR = { x: 0, z: 125 };
export const BOUND = { x0: -175, x1: 195, z0: -205, z1: 175 };

// ================= collision =================
export const COL = { grid: new Map(), boxes: [], dyn: [], arena: null };
const CELL = 8;
const ck = (i, j) => i * 10007 + j;
export function addCircle(x, z, r) {
  const c = { x, z, r };
  const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
  const k = ck(i, j);
  if (!COL.grid.has(k)) COL.grid.set(k, []);
  COL.grid.get(k).push(c);
  return c;
}
export function addBox(x, z, hw, hd, h, cam = false) {
  const b = { x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, y0: ground(x, z) - 1, y1: ground(x, z) + h, cam, on: true };
  COL.boxes.push(b);
  return b;
}
export function resolve(e) {
  const r = e.r;
  const i0 = Math.floor((e.x - 3) / CELL), i1 = Math.floor((e.x + 3) / CELL), j0 = Math.floor((e.z - 3) / CELL), j1 = Math.floor((e.z + 3) / CELL);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const list = COL.grid.get(ck(i, j));
    if (!list) continue;
    for (const c of list) {
      const dx = e.x - c.x, dz = e.z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
      if (d < m && d > 1e-5) { e.x = c.x + (dx / d) * m; e.z = c.z + (dz / d) * m; e.bumped = true; }
    }
  }
  for (const b of COL.boxes) {
    if (!b.on) continue;
    if (e.x < b.x0 - r || e.x > b.x1 + r || e.z < b.z0 - r || e.z > b.z1 + r) continue;
    const cx = clamp(e.x, b.x0, b.x1), cz = clamp(e.z, b.z0, b.z1);
    const dx = e.x - cx, dz = e.z - cz, d = Math.hypot(dx, dz);
    if (d > 1e-5) {
      if (d < r) { e.x = cx + (dx / d) * r; e.z = cz + (dz / d) * r; e.bumped = true; }
    } else {
      const l = e.x - b.x0, rr = b.x1 - e.x, t = e.z - b.z0, bt = b.z1 - e.z;
      const m = Math.min(l, rr, t, bt);
      if (m === l) e.x = b.x0 - r; else if (m === rr) e.x = b.x1 + r; else if (m === t) e.z = b.z0 - r; else e.z = b.z1 + r;
      e.bumped = true;
    }
  }
  riverBlock(e);
  if (COL.arena && e.useArena) {
    const a = COL.arena;
    const dx = e.x - a.x, dz = e.z - a.z, d = Math.hypot(dx, dz);
    if (d > a.r - r) { e.x = a.x + (dx / d) * (a.r - r); e.z = a.z + (dz / d) * (a.r - r); e.hitArena = true; }
  }
  if (inPlaza(e.x)) {
    e.x = clamp(e.x, PLAZA.x + PLAZA.x0, PLAZA.x + PLAZA.x1);
    e.z = clamp(e.z, PLAZA.z + PLAZA.z0, PLAZA.z + PLAZA.z1);
    return;
  }
  e.x = clamp(e.x, BOUND.x0, BOUND.x1);
  e.z = clamp(e.z, BOUND.z0, BOUND.z1);
}
// deep water pushes back to the nearest bank; the ford on the road can be waded
function riverBlock(e) {
  const n = riverNear(e.x, e.z);
  const r = e.r || 0.4, wall = RIV_WALL + r;
  if (!n || n.d >= wall) return;
  const ford = inFordBand(e.x, e.z), fx = Math.abs(e.x - FORD.x), lim = FORD.hw - r;
  if (ford && fx < lim) return;
  const penBank = wall - n.d, penFord = ford ? fx - lim : Infinity;
  if (penFord < penBank) e.x = FORD.x + Math.sign(e.x - FORD.x) * lim;
  else {
    let nx = -n.tz, nz = n.tx;
    if (n.d > 1e-4) { nx = (e.x - n.x) / n.d; nz = (e.z - n.z) / n.d; }
    e.x = n.x + nx * wall; e.z = n.z + nz * wall;
  }
  e.bumped = true;
}
export function solidAt(x, z, overPit = false) {
  for (const b of COL.boxes) if (b.on && !(overPit && b.pit) && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return true;
  return false;
}
const _ray = new THREE.Ray(), _box = new THREE.Box3(), _hit = new THREE.Vector3();
export function camRay(from, to) {
  const dir = to.clone().sub(from);
  const len = dir.length();
  dir.normalize();
  _ray.set(from, dir);
  let best = len;
  for (const b of COL.boxes) {
    if (!b.on || !b.cam) continue;
    _box.min.set(b.x0, b.y0, b.z0); _box.max.set(b.x1, b.y1, b.z1);
    if (_ray.intersectBox(_box, _hit)) { const d = _hit.distanceTo(from); if (d < best) best = d; }
  }
  // trees and rocks: vertical cylinders on the xz plane
  const hl = Math.hypot(dir.x, dir.z);
  if (hl > 1e-4) {
    const ux = dir.x / hl, uz = dir.z / hl, hlen = len * hl;
    const x0 = Math.min(from.x, to.x) - 2, x1 = Math.max(from.x, to.x) + 2, z0 = Math.min(from.z, to.z) - 2, z1 = Math.max(from.z, to.z) + 2;
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
      const list = COL.grid.get(ck(i, j));
      if (!list) continue;
      for (const c of list) {
        if (c.r < 0.35) continue;
        const ox = c.x - from.x, oz = c.z - from.z;
        const tc = ox * ux + oz * uz;
        if (tc < 0) continue;
        const perp2 = ox * ox + oz * oz - tc * tc, rr = (c.r + 0.25) * (c.r + 0.25);
        if (perp2 > rr) continue;
        const th = tc - Math.sqrt(rr - perp2);
        if (th < 0 || th > hlen) continue;
        const d = th / hl;
        const y = from.y + dir.y * d;
        if (y < ground(c.x, c.z) + 6.5 && d < best) best = d;
      }
    }
  }
  return best;
}

// ================= world building =================
export const W = { herbs: [], fires: [], props: {}, prints: null, envCur: null, time: 0 };
let scene;

export function place(kind, x, z, rot = 0, opts) {
  const p = PROPS[kind](opts);
  p.obj.position.set(x, ground(x, z), z);
  p.obj.rotation.y = rot;
  scene.add(p.obj);
  const quarter = Math.round(rot / (Math.PI / 2)) & 3;
  const cos = Math.cos(rot), sin = Math.sin(rot);
  p.colliders = [];
  for (const c of p.col) {
    const wx = x + c.x * cos + c.z * sin, wz = z - c.x * sin + c.z * cos;
    if (c.t === "c") p.colliders.push(addCircle(wx, wz, c.r));
    else {
      const swap = quarter % 2 === 1;
      p.colliders.push(addBox(wx, wz, swap ? c.hd : c.hw, swap ? c.hw : c.hd, c.h, !!p.cam || c.h >= 3));
    }
  }
  if (p.fire) W.fires.push({ x, y: ground(x, z) + p.fire.y, z, power: p.fire.power, flame: p.obj.userData.flame, on: true });
  return p;
}
function wallSeg(x0, z0, x1, z1, h = 5, th = 1, color = 0x8a8478, crenel = true) {
  const w = Math.abs(x1 - x0) || th, d = Math.abs(z1 - z0) || th;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const p = PROPS.wall({ w: w + (x0 === x1 ? 0 : th), d: d + (z0 === z1 ? 0 : th), h, color, crenel });
  p.obj.position.set(cx, ground(cx, cz) - 0.5, cz);
  p.obj.scale.y = (h + 0.5) / h;
  scene.add(p.obj);
  addBox(cx, cz, (w + (x0 === x1 ? 0 : th)) / 2, (d + (z0 === z1 ? 0 : th)) / 2, h, true);
}
function floorRect(x0, z0, x1, z1, color) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const p = PROPS.floor({ w: x1 - x0, d: z1 - z0, color });
  p.obj.position.set(cx, ground(cx, cz), cz);
  scene.add(p.obj);
}

function buildTerrain() {
  const size = 400, seg = 200;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  geo.translate(10, 0, -15);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = ground(x, z);
    pos.setY(i, h);
    terrainColor(x, z, h, c);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, toon(0xffffff, { vc: true }));
  mesh.receiveShadow = true;
  scene.add(mesh);
  W.terrain = mesh;
  W.terrainBase = col.slice();
}
const C_GRASS = new THREE.Color(0x5c8838), C_GRASS2 = new THREE.Color(0x88a044), C_DIRT = new THREE.Color(0x8a7050), C_COBBLE = new THREE.Color(0x857a6c);
const C_FOREST = new THREE.Color(0x48593a), C_ROCK = new THREE.Color(0x8a867c), C_ASH = new THREE.Color(0x8e8a84), C_DRY = new THREE.Color(0x9a8a5a);
export const C_WITHER = new THREE.Color(0x8a7a5e);
const C_MUD = new THREE.Color(0x4e4836);
function terrainColor(x, z, h, c) {
  const n = fbm(x * 0.06, z * 0.06);
  c.copy(C_GRASS).lerp(C_GRASS2, smooth(0.35, 0.7, n));
  if (rectDist(x, z, FOREST) < 2) c.lerp(C_FOREST, 0.85);
  if (rectDist(x, z, TOMB) < 20) c.lerp(C_DRY, 0.5 * (1 - smooth(0, 20, rectDist(x, z, TOMB))));
  const dr = Math.hypot(x - SPOT.start.x, z - SPOT.start.z);
  if (dr < 30) c.lerp(C_ASH, 0.75 * (1 - smooth(14, 30, dr)));
  for (const [ax, az, ar] of ASH) { const d = Math.hypot(x - ax, z - az); if (d < ar) c.lerp(C_ASH, 0.9 * (1 - smooth(ar * 0.6, ar, d))); }
  let dp = 1e9;
  for (const p of PATHS) dp = Math.min(dp, distToPath(x, z, p));
  dp = Math.min(dp, distToPath(x, z, TRAIL) + 0.6, distToPath(x, z, WOLF_PATH) + 1.3);
  if (Math.hypot(x - WOLF_DEN.x, z - WOLF_DEN.z) < WOLF_DEN.r) c.lerp(C_DIRT, 0.55 * (1 - smooth(WOLF_DEN.r - 3, WOLF_DEN.r, Math.hypot(x - WOLF_DEN.x, z - WOLF_DEN.z))));
  if (dp < 2.6) c.lerp(C_DIRT, 1 - smooth(1.4, 2.6, dp));
  const dv = Math.hypot(x - SPOT.village.x, z - SPOT.village.z);
  if (dv < 14) c.lerp(C_COBBLE, 1 - smooth(12, 14, dv));
  const ex = Math.max(-165 - x, x - 185, 0), ez = Math.max(-195 - z, z - 165, 0);
  const rn = riverNear(x, z);
  if (rn && rn.d < 7.5) c.lerp(C_MUD, 0.85 * (1 - smooth(4.6, 7.5, rn.d)));
  if (ex + ez > 0) c.lerp(C_ROCK, smooth(0, 12, Math.hypot(ex, ez)));
}

// --------- grass ---------
export const grassU = { time: { value: 0 }, wither: { value: 0 } };
function buildGrass() {
  const N = 46000;
  const blade = new THREE.BufferGeometry();
  const v = [], cl = [], nm = [];
  const tri = (ax, ay, az, bx, by, bz, cx, cy, cz, ca, cb, cc) => { v.push(ax, ay, az, bx, by, bz, cx, cy, cz); cl.push(ca, ca, ca, cb, cb, cb, cc, cc, cc); nm.push(0, 1, 0, 0, 1, 0, 0, 1, 0); };
  tri(-0.06, 0, 0, 0.06, 0, 0, 0, 0.55, 0, 0.45, 0.45, 1.0);
  tri(0, 0, -0.06, 0, 0, 0.06, 0.02, 0.5, 0, 0.45, 0.45, 1.0);
  blade.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  blade.setAttribute("color", new THREE.Float32BufferAttribute(cl, 3));
  blade.setAttribute("normal", new THREE.Float32BufferAttribute(nm, 3));
  const mat = toon(0xffffff, { vc: true, unique: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = grassU.time; sh.uniforms.uWither = grassU.wither;
    sh.vertexShader = "uniform float uTime;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vec4 ip = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float sw = sin(uTime * 1.6 + ip.x * 0.31 + ip.z * 0.23) * 0.13 + sin(uTime * 3.3 + ip.x * 0.9) * 0.035;
      transformed.x += sw * position.y; transformed.z += sw * 0.6 * position.y;`);
    sh.fragmentShader = "uniform float uWither;\n" + sh.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      float gl = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(gl * 1.18, gl * 1.0, gl * 0.62), uWither);`);
  };
  const im = new THREE.InstancedMesh(blade, mat, N);
  im.layers.set(LAYERS.GRASS);
  im.receiveShadow = true;
  const r = rng(7);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
  const col = new THREE.Color();
  const pos = new Float32Array(N * 2);
  let n = 0;
  for (let tries = 0; n < N && tries < N * 6; tries++) {
    const x = BOUND.x0 + 10 + r() * (BOUND.x1 - BOUND.x0 - 20), z = BOUND.z0 + 10 + r() * (BOUND.z1 - BOUND.z0 - 20);
    if (Math.max(-165 - x, x - 185, 0) + Math.max(-195 - z, z - 165, 0) > 0) continue;
    if (rectDist(x, z, MON) < 0.5 && !(x > -130 && x < -90 && z > -70 && z < -40)) continue;
    if (x > 76 && x < 92 && z > 60 && z < 74) continue; // the open stairwell
    if (Math.hypot(x, z - 40) < 14) continue;
    if (Math.hypot(x - ALTAR.x, z - ALTAR.z) < 9.5) continue;
    const rn = riverNear(x, z);
    if (rn && rn.d < 4.8) continue;
    let dp = 1e9;
    for (const pp of PATHS) dp = Math.min(dp, distToPath(x, z, pp));
    if (dp < 1.6) continue;
    const inForest = rectDist(x, z, FOREST) < 1;
    if (inForest && r() < 0.6) continue;
    const dense = fbm(x * 0.03 + 9, z * 0.03);
    if (r() > 0.25 + dense * 1.1) continue;
    // over the buried tomb the grass grows on the field above, not on the crypt floor
    const h = ceilAt(x, z) < Infinity ? tombSurface() : ground(x, z);
    e.set(0, r() * Math.PI * 2, 0); q.setFromEuler(e);
    const sc = 0.65 + r() * 0.75;
    s.set(sc, sc * (0.8 + r() * 0.6), sc);
    p.set(x, h - 0.02, z);
    m.compose(p, q, s);
    im.setMatrixAt(n, m);
    col.setHSL(0.2 + r() * 0.07, 0.42 + r() * 0.18, 0.34 + r() * 0.12);
    if (inForest) col.multiplyScalar(0.75);
    im.setColorAt(n, col);
    pos[n * 2] = x; pos[n * 2 + 1] = z;
    n++;
  }
  im.count = n;
  im.instanceMatrix.needsUpdate = true;
  im.instanceColor.needsUpdate = true;
  im.computeBoundingSphere();
  scene.add(im);
  W.grass = { im, pos, n, base: im.instanceColor.array.slice() };
}

// --------- instanced trees / scatter ---------
function instanced(parts, transforms, cast = true) {
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  for (const part of parts) {
    const im = new THREE.InstancedMesh(part.geo, part.mat, transforms.length);
    transforms.forEach((t, i) => {
      e.set(0, t.rot, 0); q.setFromEuler(e); s.setScalar(t.s); p.set(t.x, t.y, t.z);
      m.compose(p, q, s);
      im.setMatrixAt(i, m);
    });
    im.castShadow = cast; im.receiveShadow = true;
    im.computeBoundingSphere();
    scene.add(im);
  }
}
const pineParts = () => {
  const tr = new THREE.CylinderGeometry(0.18, 0.28, 2.2, 6); tr.translate(0, 1.1, 0);
  const parts = [{ geo: tr, mat: toon(0x4a3426) }];
  for (const [r, h, y] of [[2.0, 3.2, 2.6], [1.55, 2.6, 4.2], [1.0, 2.2, 5.6]]) { const c = new THREE.ConeGeometry(r, h, 7); c.translate(0, y, 0); parts.push({ geo: c, mat: toon(0x2e4a34) }); }
  return parts;
};
const deadParts = () => {
  const bark = toon(0x3e3028);
  const tr = new THREE.CylinderGeometry(0.16, 0.32, 4, 6); tr.translate(0, 2, 0);
  const parts = [{ geo: tr, mat: bark }];
  for (const [x, y, rz, l, ry] of [[0.5, 2.8, 0.8, 1.6, 0.3], [-0.4, 3.2, -0.8, 1.4, 1.8], [0.1, 3.8, 0.3, 1.2, 3.5], [-0.2, 2.4, 1.0, 1.1, 4.6]]) {
    const b = new THREE.CylinderGeometry(0.05, 0.1, l, 5); b.rotateZ(-rz); b.translate(x, y, 0); b.rotateY(ry); parts.push({ geo: b, mat: bark });
  }
  return parts;
};
const rockParts = () => { const g = new THREE.IcosahedronGeometry(1, 0); g.scale(1.2, 0.75, 1); g.translate(0, 0.3, 0); return [{ geo: g, mat: toon(0x7c786f) }]; };
const bushParts = () => {
  const c = toon(0x4a5c3a), out = [];
  for (const [x, y, z, r] of [[0, 0.4, 0, 0.6], [0.45, 0.3, 0.2, 0.45], [-0.4, 0.32, -0.1, 0.45]]) { const g = new THREE.IcosahedronGeometry(r, 0); g.translate(x, y, z); out.push({ geo: g, mat: c }); }
  return out;
};

function buildForest() {
  const r = rng(99);
  const pines = [];
  const clear = [[70, -63, 6.5], [HUT.x, HUT.z, HUT.r + 1.5], [WOLF_DEN.x, WOLF_DEN.z, WOLF_DEN.r + 1]];
  for (let x = FOREST.x0; x <= FOREST.x1; x += 3.1) {
    for (let z = FOREST.z0; z <= FOREST.z1; z += 3.1) {
      const px = x + (r() - 0.5) * 1.6, pz = z + (r() - 0.5) * 1.6;
      if (distToPath(px, pz, TRAIL) < 3.3) continue;
      if (FALSE_TRAILS.some((t) => distToPath(px, pz, t) < 2.9)) continue;
      if (distToPath(px, pz, WOLF_PATH) < 2.2) continue;
      if (clear.some(([cx, cz, cr]) => Math.hypot(px - cx, pz - cz) < cr)) continue;
      if (ASH.some(([ax, az, ar]) => Math.hypot(px - ax, pz - az) < ar + 1)) continue;
      const s = 0.85 + r() * 0.5;
      pines.push({ x: px, z: pz, y: ground(px, pz), rot: r() * 6, s });
      addCircle(px, pz, 0.55 * s);
    }
  }
  // field groves
  const grove = (cx, cz, n, rad) => { for (let i = 0; i < n; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * rad; const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; const rn = riverNear(x, z); if (rn && rn.d < 7) continue; const s = 0.8 + r() * 0.5; pines.push({ x, z, y: ground(x, z), rot: r() * 6, s }); addCircle(x, z, 0.55 * s); } };
  grove(-60, 70, 14, 14); grove(55, 95, 10, 10); grove(-120, 20, 18, 16); grove(150, 0, 14, 14); grove(-40, -90, 12, 12); grove(30, 140, 8, 9);
  instanced(pineParts(), pines);
  // dead trees, rocks, bushes scattered in the field
  const dead = [], rocks = [], bushes = [];
  const free = (x, z) => {
    if (rectDist(x, z, FOREST) < 4 || rectDist(x, z, MON) < 4 || rectDist(x, z, TOMB) < 4) return false;
    if (x > 72 && x < 104 && z > 56 && z < 78) return false;
    if (Math.hypot(x, z - 40) < 40 || Math.hypot(x, z + 15) < 10) return false;
    const rn = riverNear(x, z);
    if (rn && rn.d < 8) return false;
    for (const p of PATHS) if (distToPath(x, z, p) < 4) return false;
    if (Math.max(-160 - x, x - 180, 0) + Math.max(-190 - z, z - 160, 0) > 0) return false;
    return true;
  };
  for (let i = 0; i < 900 && (dead.length < 55 || rocks.length < 70 || bushes.length < 90); i++) {
    const x = BOUND.x0 + r() * (BOUND.x1 - BOUND.x0), z = BOUND.z0 + r() * (BOUND.z1 - BOUND.z0);
    if (!free(x, z)) continue;
    const k = r();
    if (k < 0.3 && dead.length < 55) { const s = 0.8 + r() * 0.6; dead.push({ x, z, y: ground(x, z), rot: r() * 6, s }); addCircle(x, z, 0.4 * s); }
    else if (k < 0.6 && rocks.length < 70) { const s = 0.6 + r() * 1.6; rocks.push({ x, z, y: ground(x, z) - 0.1, rot: r() * 6, s }); addCircle(x, z, 1.0 * s); }
    else if (bushes.length < 90) bushes.push({ x, z, y: ground(x, z), rot: r() * 6, s: 0.8 + r() * 0.6 });
  }
  instanced(deadParts(), dead);
  instanced(rockParts(), rocks);
  instanced(bushParts(), bushes);
  // mountain rocks around the edge
  const big = [];
  for (let i = 0; i < 160; i++) {
    const side = Math.floor(r() * 4), t = r();
    let x, z;
    if (side === 0) { x = lerp(BOUND.x0, BOUND.x1, t); z = BOUND.z0 + 12 + r() * 10; }
    else if (side === 1) { x = lerp(BOUND.x0, BOUND.x1, t); z = BOUND.z1 - 12 - r() * 10; }
    else if (side === 2) { z = lerp(BOUND.z0, BOUND.z1, t); x = BOUND.x0 + 12 + r() * 10; }
    else { z = lerp(BOUND.z0, BOUND.z1, t); x = BOUND.x1 - 12 - r() * 10; }
    big.push({ x, z, y: ground(x, z) - 1, rot: r() * 6, s: 3 + r() * 5 });
  }
  instanced(rockParts(), big);
}

// --------- footprints in the forest ---------
function buildPrints() {
  const pts = [];
  let acc = 0, side = 1;
  for (let i = 0; i < TRAIL.length - 1; i++) {
    const [ax, az] = TRAIL[i], [bx, bz] = TRAIL[i + 1];
    const len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
    for (let t = acc; t < len; t += 1.15) {
      const x = ax + dx * t - dz * 0.22 * side, z = az + dz * t + dx * 0.22 * side;
      side = -side;
      if (Math.hypot(x - HUT.x, z - HUT.z) < 9) continue;
      const faint = ASH.some(([qx, qz, qr]) => Math.hypot(x - qx, z - qz) < qr);
      pts.push({ x, z, yaw: Math.atan2(dx, dz), faint });
    }
    acc = 0;
  }
  const geo = new THREE.CircleGeometry(0.13, 7); geo.rotateX(-Math.PI / 2); geo.scale(1, 1, 1.5);
  const mk = (op) => {
    const m = new THREE.MeshBasicMaterial({ color: 0xcfc4ae, transparent: true, opacity: op, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const list = pts.filter((p) => p.faint === (op < 0.3));
    const im = new THREE.InstancedMesh(geo, m, list.length);
    im.layers.set(LAYERS.FX);
    scene.add(im);
    return { im, list };
  };
  W.prints = [mk(0.5), mk(0.1)];
  updatePrints({ x: 1e5, z: 1e5 });
}
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
export function updatePrints(p) {
  if (!W.prints) return;
  for (const { im, list } of W.prints) {
    list.forEach((pt, i) => {
      const x = pt.x, z = pt.z;
      _e.set(0, pt.yaw, 0); _q.setFromEuler(_e); _v.set(x, ground(x, z) + 0.04, z);
      _m4.compose(_v, _q, _s);
      im.setMatrixAt(i, _m4);
    });
    im.instanceMatrix.needsUpdate = true;
  }
}

// --------- withering ---------
const _c = new THREE.Color();
export function witherAt(x, z, rad) {
  const g = W.grass;
  if (g) {
    for (let i = 0; i < g.n; i++) {
      const dx = g.pos[i * 2] - x, dz = g.pos[i * 2 + 1] - z;
      if (dx * dx + dz * dz < rad * rad) { _c.setRGB(0.42, 0.36, 0.24); g.im.setColorAt(i, _c); }
    }
    g.im.instanceColor.needsUpdate = true;
  }
  const geo = W.terrain.geometry, pos = geo.attributes.position, col = geo.attributes.color;
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i) - x, dz = pos.getZ(i) - z, d2 = dx * dx + dz * dz;
    if (d2 < rad * rad) {
      const k = 1 - Math.sqrt(d2) / rad;
      col.setXYZ(i, lerp(col.getX(i), C_WITHER.r, k), lerp(col.getY(i), C_WITHER.g, k), lerp(col.getZ(i), C_WITHER.b, k));
    }
  }
  col.needsUpdate = true;
}

// --------- sky, clouds, ash, lights ---------
const SKY_VS = `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKY_FS = `uniform vec3 top; uniform vec3 hor; uniform vec3 low; uniform vec3 glow; uniform vec3 sdir; uniform float gAmt; varying vec3 vP;
void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(hor, top, smoothstep(0.0, 0.5, h)) : mix(hor, low, smoothstep(0.0, 0.2, -h));
  float s = max(dot(normalize(vP), sdir), 0.0);
  c += glow * (pow(s, 5.0) * 0.32 + pow(s, 80.0) * 0.9) * gAmt * smoothstep(-0.12, 0.05, h);
  gl_FragColor = vec4(c, 1.0);
#include <colorspace_fragment>
}`;
// a soft round dot, shared by the falling ash, the fire glows and the floor light pools
let softTex = null;
function softDot() {
  if (softTex) return softTex;
  const cv = document.createElement("canvas"); cv.width = cv.height = 64;
  const x = cv.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.35, "rgba(255,255,255,0.55)"); g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  softTex = new THREE.CanvasTexture(cv);
  return softTex;
}
function buildSky() {
  const u = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, low: { value: new THREE.Color() }, glow: { value: new THREE.Color() }, sdir: { value: new THREE.Vector3(0, 1, 0) }, gAmt: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 24, 12), new THREE.ShaderMaterial({ vertexShader: SKY_VS, fragmentShader: SKY_FS, uniforms: u, side: THREE.BackSide, depthWrite: false, fog: false }));
  sky.layers.set(LAYERS.FX);
  sky.renderOrder = -10;
  scene.add(sky);
  W.sky = { mesh: sky, u };
  const clouds = new THREE.Group();
  const cm = toon(0xeee6dc);
  const r = rng(5);
  for (let i = 0; i < 16; i++) {
    const g = new THREE.Group();
    const a = (i / 16) * Math.PI * 2 + r() * 0.3, d = 320 + r() * 120;
    for (let k = 0; k < 4; k++) { const s = new THREE.Mesh(new THREE.IcosahedronGeometry(12 + r() * 10, 1), cm); s.position.set((k - 1.5) * 14 + r() * 6, r() * 6, r() * 10); s.scale.y = 0.55; g.add(s); }
    g.position.set(Math.cos(a) * d, 95 + r() * 50, Math.sin(a) * d);
    clouds.add(g);
  }
  scene.add(clouds);
  W.clouds = clouds;
  // falling ash (soft flakes)
  const N = 900, arr = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { arr[i * 3] = (Math.random() - 0.5) * 70; arr[i * 3 + 1] = Math.random() * 30; arr[i * 3 + 2] = (Math.random() - 0.5) * 70; }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(arr, 3));
  const ash = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xd8d4cc, size: 0.1, map: softDot(), transparent: true, opacity: 0.75, depthWrite: false }));
  ash.layers.set(LAYERS.FX);
  ash.frustumCulled = false;
  scene.add(ash);
  W.ash = ash;
  buildMotes();
}

// --------- ambient motes: dust in the light, fireflies, rising embers (one cloud, retinted per area) ---------
const MOTE_VS = `attribute float ph; uniform float time; uniform float size; uniform float amt; uniform float mode; uniform float psc;
varying float vA;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float z = -mv.z;
  float tw = mode > 0.5 ? 0.35 + 0.65 * pow(0.5 + 0.5 * sin(time * (1.3 + ph * 2.2) + ph * 40.0), 2.0) : 0.75 + 0.25 * sin(time * 0.8 + ph * 30.0);
  vA = tw * step(ph, amt) * smoothstep(1.8, 4.5, z) * (1.0 - smoothstep(13.0, 19.0, z));
  gl_PointSize = min(size * (0.55 + ph * 0.9) * psc / max(z, 0.5), psc * 0.012);
}`;
const MOTE_FS = `uniform vec3 col; uniform float op; varying float vA;
void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.05, d); gl_FragColor = vec4(col * a * vA * op, 1.0); }`;
const MOTE_N = 360, MOTE_BOX = 36;
function buildMotes() {
  const pos = new Float32Array(MOTE_N * 3), ph = new Float32Array(MOTE_N);
  for (let i = 0; i < MOTE_N; i++) { pos[i * 3] = (Math.random() - 0.5) * MOTE_BOX; pos[i * 3 + 1] = Math.random() * 10; pos[i * 3 + 2] = (Math.random() - 0.5) * MOTE_BOX; ph[i] = Math.random(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("ph", new THREE.BufferAttribute(ph, 1));
  const u = { time: { value: 0 }, size: { value: 0.06 }, amt: { value: 0 }, mode: { value: 0 }, psc: { value: 600 }, col: { value: new THREE.Color(1, 1, 1) }, op: { value: 1 } };
  const m = new THREE.ShaderMaterial({ vertexShader: MOTE_VS, fragmentShader: MOTE_FS, uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(g, m);
  pts.layers.set(LAYERS.FX);
  pts.frustumCulled = false;
  scene.add(pts);
  W.motes = { pts, u, ph, init: false };
}
function updateMotes(dt, e, camPos, floorY) {
  const M = W.motes, u = M.u, arr = M.pts.geometry.attributes.position.array;
  u.time.value = W.time; u.amt.value = e.motes; u.mode.value = e.moteMode; u.col.value.copy(e.moteCol);
  u.size.value = e.moteMode === 1 ? 0.07 : e.moteMode === 2 ? 0.06 : 0.04;
  u.psc.value = R.renderer.getDrawingBufferSize(_v2).y * 0.95;
  M.pts.visible = e.motes > 0.02;
  if (!M.pts.visible) return;
  const H = MOTE_BOX / 2, t = W.time, mode = e.moteMode;
  const vy = mode === 2 ? 0.55 : mode === 1 ? 0 : -0.12, sw = mode === 1 ? 0.5 : 0.22;
  const recenter = !M.init || Math.abs(M.lastY - floorY) > 6;
  M.init = true; M.lastY = floorY;
  for (let i = 0, k = 0; i < MOTE_N; i++, k += 3) {
    const p = M.ph[i];
    arr[k] += Math.sin(t * (0.3 + p) + p * 20) * sw * dt;
    arr[k + 2] += Math.cos(t * (0.25 + p * 0.8) + p * 13) * sw * dt;
    arr[k + 1] += (vy * (0.6 + p * 0.8) + (mode === 1 ? Math.sin(t * 0.9 + p * 9) * 0.25 : 0)) * dt;
    // keep the cloud around the camera in world space, at walking height
    let dx = arr[k] - camPos.x; if (dx > H) arr[k] -= MOTE_BOX; else if (dx < -H) arr[k] += MOTE_BOX;
    let dz = arr[k + 2] - camPos.z; if (dz > H) arr[k + 2] -= MOTE_BOX; else if (dz < -H) arr[k + 2] += MOTE_BOX;
    if (recenter) { arr[k] = camPos.x + (Math.random() - 0.5) * MOTE_BOX; arr[k + 2] = camPos.z + (Math.random() - 0.5) * MOTE_BOX; arr[k + 1] = floorY + Math.random() * 6; }
    const hy = mode === 2 ? 7 : 5;
    if (arr[k + 1] > floorY + hy) arr[k + 1] -= hy - 0.2; else if (arr[k + 1] < floorY + 0.2) arr[k + 1] += hy - 0.4;
  }
  M.pts.geometry.attributes.position.needsUpdate = true;
}

// --------- light shafts: soft additive beams through the broken roof, the forest canopy, the stair mouth ---------
const SHAFT_VS = `varying float vV; varying vec3 vN; varying vec3 vVd; varying float vZ;
void main(){ vV = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vVd = normalize(-mv.xyz); vZ = -mv.z; gl_Position = projectionMatrix * mv; }`;
const SHAFT_FS = `uniform vec3 col; uniform float op; uniform float time; uniform float ph; varying float vV; varying vec3 vN; varying vec3 vVd; varying float vZ;
void main(){
  float edge = pow(abs(dot(vN, vVd)), 2.0);
  float along = smoothstep(0.0, 0.18, vV) * (1.0 - smoothstep(0.55, 1.0, vV));
  float fl = 0.78 + 0.22 * sin(time * 0.6 + ph) * sin(time * 0.37 + ph * 2.0);
  float a = op * edge * along * fl * smoothstep(1.0, 4.0, vZ) * (1.0 - smoothstep(55.0, 95.0, vZ));
  gl_FragColor = vec4(col * a, 1.0);
}`;
const SHAFTS = [];
// x, z: where the beam lands; len; r: radius at the floor; dir: toward the light; area: which ENV shows it
function shaft(x, z, len, r, dir, color, op, area, y0) {
  const geo = new THREE.CylinderGeometry(r * 1.35, r, len, 14, 1, true);
  const u = { col: { value: new THREE.Color(color) }, op: { value: 0 }, time: { value: 0 }, ph: { value: Math.random() * 6 } };
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: SHAFT_VS, fragmentShader: SHAFT_FS, uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  const d = new THREE.Vector3(...dir).normalize();
  const b = new THREE.Vector3(x, y0 ?? ground(x, z), z);
  m.position.copy(b).addScaledVector(d, len / 2);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
  m.layers.set(LAYERS.FX);
  m.renderOrder = 2;
  m.visible = false;
  scene.add(m);
  SHAFTS.push({ m, u, base: op, area, x, z });
}
function buildShafts() {
  // the cathedral: the nave roof is gone, light falls in along the sun
  const sd = [40, 80, 25], warm = 0xfff0d6;
  for (const [x, z, r, op] of [[-112, -47, 1.6, 0.2], [-104, -58, 1.2, 0.17], [-117, -63, 1.4, 0.16], [-110, -82, 2.0, 0.18], [-103, -88, 1.1, 0.13],
    [-114, -101, 1.1, 0.15], [-110, -121, 1.8, 0.19], [-103, -129, 1.2, 0.15], [-110, -146.5, 1.5, 0.22]]) shaft(x, z, 24, r, sd, warm, op, "mon");
  // the forest: thin golden beams through gaps in the canopy, mostly over the trail and the clearings
  const fd = [45, 75, 30], gold = 0xffe4a0;
  for (const [x, z, r, op] of [[72, -64, 1.3, 0.13], [86, -86, 1.0, 0.1], [84, -99, 1.6, 0.12], [96, -108, 1.0, 0.1], [109, -113, 1.2, 0.11], [120, -124, 1.8, 0.12],
    [128, -130, 1.0, 0.09], [143, -142, 0.9, 0.1], [150, -156, 2.2, 0.15], [104, -76, 0.9, 0.08], [70, -112, 1.0, 0.08], [98, -140, 1.0, 0.08]]) shaft(x, z, 28, r, fd, gold, op, "forest");
  // the buried tomb: daylight at the stair mouth, and a faint cold light over the ritual circle
  shaft(85, 67, 18, 1.6, [0.35, 1, 0.1], 0xdce6ff, 0.14, "tomb");
  shaft(115, 95, FLAT[4].h - 0.7 - (FLAT[4].h - TOMB_D), 2.4, [0, 1, 0], 0xe6eeff, 0.06, "tomb", FLAT[4].h - TOMB_D);
}

// --------- fire glow: a soft halo on every flame and a warm pool of light on the floor under it ---------
function buildFireFx() {
  const tex = softDot();
  const old = W.fireFx;
  const glowM = old ? old.glowM : new THREE.SpriteMaterial({ map: tex, color: 0xff9a48, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 });
  const poolM = old ? old.poolM : new THREE.MeshBasicMaterial({ map: tex, color: 0xff9a48, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.3, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const disc = old ? old.disc : new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  for (const f of W.fires) {
    if (f.fx) continue;
    const s = new THREE.Sprite(glowM);
    s.position.set(f.x, f.y + 0.15, f.z);
    s.layers.set(LAYERS.FX);
    const pool = new THREE.Mesh(disc, poolM);
    const gy = f.gy ?? ground(f.x, f.z);
    pool.position.set(f.x, gy + 0.09, f.z);
    pool.layers.set(LAYERS.FX);
    scene.add(s); scene.add(pool);
    f.fx = { s, pool, k: Math.random() * 10, high: f.y - gy };
  }
  W.fireFx = { glowM, poolM, disc };
}
export function addFireFx() { if (W.fireFx) buildFireFx(); }

function buildLights() {
  const hemi = new THREE.HemisphereLight(0xd6dce4, 0x4a4030, 0.8);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d8, 1.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -42; sc.right = 42; sc.top = 42; sc.bottom = -42; sc.near = 1; sc.far = 220;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
  scene.add(sun); scene.add(sun.target);
  const pool = [];
  for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xff9040, 0, 16, 1.4); scene.add(l); pool.push(l); }
  W.lights = { hemi, sun, pool };
  scene.fog = new THREE.Fog(0xb8b0a0, 40, 260);
}

// Per-area mood. Sky/fog/light as before, plus: sun and ambient colours, the sun's direction (dir) and its glow in the sky,
// the colour grade (expo, sat, contrast, lift = shadow tint, gain = highlight tint, vign, grain), ambient motes
// (0 dust, 1 fireflies, 2 embers), light shafts and how strongly fires glow.
const MOOD0 = { sunCol: 0xffe8c8, hemiSky: 0xd0d6dc, hemiGnd: 0x4a4030, dir: [45, 75, 30], glow: 0xfff0d0, gAmt: 0.45, expo: 0.82, sat: 0.82, contrast: 1.06, lift: [0.93, 0.97, 1.06], gain: [1.05, 1.0, 0.92], vign: 0.42, grain: 0.05, motes: 0, moteCol: 0xffffff, moteMode: 0, shafts: 0, fire: 0.25 };
export const ENV = {
  field: { ...MOOD0, top: 0x6a7f96, hor: 0xd2c6aa, fog: 0xc4b9a0, near: 55, far: 300, sun: 2.0, hemi: 0.7, ash: 0.4, sat: 0.74 },
  village: { ...MOOD0, top: 0x6a7f96, hor: 0xd8c8a6, fog: 0xc6b9a0, near: 55, far: 300, sun: 2.0, hemi: 0.7, ash: 0.3, sat: 0.76, fire: 0.35 },
  ruins: { ...MOOD0, top: 0x6c7178, hor: 0xb6aea2, fog: 0xa49e94, near: 18, far: 170, sun: 1.3, sunCol: 0xf0d8c0, hemi: 0.78, hemiSky: 0xc8ccd0, hemiGnd: 0x403630, gAmt: 0.25, ash: 1, expo: 0.85, sat: 0.62, contrast: 1.1, lift: [0.94, 0.96, 1.04], gain: [1.08, 0.98, 0.9], vign: 0.55, motes: 0.45, moteCol: 0xff8a40, moteMode: 2, fire: 0.7 },
  mon: { ...MOOD0, top: 0x5c6672, hor: 0x9ea2a4, fog: 0x84868c, near: 14, far: 120, sun: 1.6, sunCol: 0xfff2dc, hemi: 0.55, hemiSky: 0xb8c4d4, hemiGnd: 0x3a3430, dir: [40, 80, 25], glow: 0xfff4e0, gAmt: 0.35, ash: 0.5, expo: 0.85, sat: 0.66, contrast: 1.14, lift: [0.9, 0.95, 1.1], gain: [1.08, 1.02, 0.92], vign: 0.55, motes: 0.8, moteCol: 0xfff0d0, moteMode: 0, shafts: 1, fire: 0.75 },
  forest: { ...MOOD0, top: 0x4a5852, hor: 0x7e8a76, fog: 0x4c5a4a, near: 6, far: 62, sun: 1.15, sunCol: 0xffe2a8, hemi: 0.66, hemiSky: 0xa8b8a0, hemiGnd: 0x2a2a1e, gAmt: 0.2, ash: 0.6, expo: 0.9, sat: 0.78, contrast: 1.04, lift: [0.92, 1.0, 1.0], gain: [1.1, 1.03, 0.86], vign: 0.6, motes: 0.7, moteCol: 0xd8f080, moteMode: 1, shafts: 1, fire: 0.55 },
  tomb: { ...MOOD0, top: 0x141418, hor: 0x1c1a1c, fog: 0x0f0e12, near: 4, far: 42, sun: 0.05, sunCol: 0xffffff, hemi: 1.5, hemiSky: 0x7a88b0, hemiGnd: 0x2a2018, gAmt: 0, ash: 0, expo: 1.6, sat: 0.85, contrast: 0.98, lift: [0.86, 0.94, 1.18], gain: [1.18, 1.0, 0.78], vign: 0.6, motes: 0.6, moteCol: 0xffa860, moteMode: 2, shafts: 1, fire: 1.2 },
  // the plaza before Gwanghwamun at dusk: a low sun in the west, a warm horizon, the torches already lit
  plaza: { ...MOOD0, top: 0x34406e, hor: 0xeea672, fog: 0xb88a78, near: 80, far: 480, sun: 1.55, sunCol: 0xffb27a, hemi: 0.8, hemiSky: 0x8c94c8, hemiGnd: 0x5a3e2c, dir: [-75, 26, 20], glow: 0xffb070, gAmt: 1.0, ash: 0, expo: 0.92, sat: 0.82, contrast: 1.06, lift: [0.92, 0.92, 1.1], gain: [1.1, 1.0, 0.86], vign: 0.45, motes: 0.45, moteCol: 0xffc070, moteMode: 1, fire: 0.9 },
};
export function areaAt(x, z) {
  if (x > 1500) return "plaza";
  if (rectDist(x, z, TOMB) < 0.5 || (x > 86 && x < 101 && z > 62 && z < 72)) return "tomb";
  if (x > -134 && x < -86 && z > -152 && z < -71) return "mon";
  if (x > -132 && x < -88 && z > -72 && z < -38) return "mon";
  if (rectDist(x, z, FOREST) < 0.5) return "forest";
  if (Math.hypot(x - SPOT.village.x, z - SPOT.village.z) < 48) return "village";
  if (Math.hypot(x - SPOT.start.x, z - SPOT.start.z) < 28) return "ruins";
  return "field";
}
const _ca = new THREE.Color(), _cb = new THREE.Color(), _v2 = new THREE.Vector2();
const COLS = ["top", "hor", "fog", "sunCol", "hemiSky", "hemiGnd", "glow", "moteCol"], NUMS = ["near", "far", "sun", "hemi", "ash", "gAmt", "expo", "sat", "contrast", "vign", "grain", "motes", "shafts", "fire"], VECS = ["dir", "lift", "gain"];
export function updateEnv(dt, p, camPos) {
  const area = areaAt(p.x, p.z), t = ENV[area];
  if (!W.envCur) { W.envCur = { ...t }; for (const k of COLS) W.envCur[k] = new THREE.Color(t[k]); for (const k of VECS) W.envCur[k] = [...t[k]]; }
  const e = W.envCur, k = 1 - Math.exp(-dt * 1.8);
  for (const key of COLS) e[key].lerp(_ca.set(t[key]), k);
  for (const key of NUMS) e[key] = lerp(e[key], t[key], k);
  for (const key of VECS) for (let i = 0; i < 3; i++) e[key][i] = lerp(e[key][i], t[key][i], k);
  e.moteMode = t.moteMode;
  W.sky.u.top.value.copy(e.top); W.sky.u.hor.value.copy(e.hor); W.sky.u.low.value.copy(e.fog);
  W.sky.u.glow.value.copy(e.glow); W.sky.u.gAmt.value = e.gAmt; W.sky.u.sdir.value.set(e.dir[0], e.dir[1], e.dir[2]).normalize();
  R.scene.fog.color.copy(e.fog); R.scene.fog.near = e.near; R.scene.fog.far = e.far;
  R.clearColor.copy(e.fog);
  const { sun, hemi, pool } = W.lights;
  sun.intensity = e.sun; hemi.intensity = e.hemi;
  sun.color.copy(e.sunCol); hemi.color.copy(e.hemiSky); hemi.groundColor.copy(e.hemiGnd);
  const gy = ground(p.x, p.z);
  sun.position.set(p.x + e.dir[0], gy + e.dir[1], p.z + e.dir[2]);
  sun.target.position.set(p.x, gy, p.z);
  W.sky.mesh.position.copy(camPos);
  W.clouds.position.set(camPos.x, 0, camPos.z);
  W.clouds.rotation.y += dt * 0.004;
  // the grade lives in the post pass
  const u = R.post.uniforms;
  u.expo.value = e.expo; u.contrast.value = e.contrast; u.lift.value.set(...e.lift); u.gain.value.set(...e.gain); u.grain.value = e.grain; u.time.value = W.time;
  W.mood = e;
  // ash
  const a = W.ash, arr = a.geometry.attributes.position.array;
  a.position.set(camPos.x, camPos.y - 12, camPos.z);
  a.material.opacity = 0.8 * e.ash;
  a.visible = e.ash > 0.02;
  for (let i = 0; i < arr.length; i += 3) {
    arr[i + 1] -= dt * 1.2;
    arr[i] += Math.sin(W.time * 0.7 + i) * dt * 0.4;
    if (arr[i + 1] < 0) arr[i + 1] += 30;
  }
  a.geometry.attributes.position.needsUpdate = true;
  updateMotes(dt, e, camPos, p.y != null ? p.y : gy);
  // light shafts of this area only
  for (const s of SHAFTS) {
    const on = e.shafts > 0.02 && (s.area === area || Math.abs(s.x - p.x) + Math.abs(s.z - p.z) < 90) && ENV[s.area].shafts > 0;
    const w = s.area === area ? e.shafts : e.shafts * 0.5;
    s.m.visible = on && w > 0.02;
    if (s.m.visible) { s.u.op.value = s.base * w; s.u.time.value = W.time; }
  }
  // fire lights: closest four
  const fires = W.fires.filter((f) => f.on).map((f) => ({ f, d: Math.hypot(f.x - p.x, f.z - p.z) })).sort((u, v) => u.d - v.d);
  for (let i = 0; i < pool.length; i++) {
    const l = pool[i], it = fires[i];
    if (it && it.d < 45) {
      l.position.set(it.f.x, it.f.y, it.f.z);
      l.intensity = (14 + Math.sin(W.time * 13 + i) * 2 + Math.sin(W.time * 7.3 + i * 2) * 1.5) * it.f.power * (1 - smooth(30, 45, it.d));
    } else l.intensity = 0;
  }
  if (W.fireFx) { W.fireFx.glowM.opacity = 0.55 * e.fire; W.fireFx.poolM.opacity = 0.3 * e.fire * (1 - Math.min(1, e.sun / 2)); }
  for (const f of W.fires) {
    if (f.flame) {
      f.flame.visible = f.on;
      const s = 1 + Math.sin(W.time * 15 + f.x) * 0.1;
      f.flame.scale.set(s, 1 + Math.sin(W.time * 11 + f.z) * 0.18, s);
    }
    if (f.fx) {
      const near = f.on && e.fire > 0.05 && Math.abs(f.x - p.x) + Math.abs(f.z - p.z) < 80;
      f.fx.s.visible = f.fx.pool.visible = near;
      if (near) {
        const fl = 1 + Math.sin(W.time * 9 + f.fx.k) * 0.08 + Math.sin(W.time * 23 + f.fx.k * 3) * 0.05;
        const g = (1.3 + f.power * 1.6) * fl;
        f.fx.s.scale.set(g, g, 1);
        const pr = (2.2 + f.power * 3.2 + f.fx.high * 0.6) * fl;
        f.fx.pool.scale.set(pr, 1, pr);
      }
    }
  }
  grassU.time.value = W.time;
  if (W.chalk) W.chalk.color.setRGB(0.9, 0.88, 0.82).lerp(_cb.setRGB(0.85, 0.25, 0.18), 0.22 + 0.22 * Math.sin(W.time * 1.3));
}

// ================= places =================
// the ash altar where the hero wakes: a ring of standing stones, a low slab, two braziers, a chalk circle
function buildRuins() {
  const { x, z } = ALTAR;
  W.props.slab = place("slab", x, z, 0);
  // seven stones, open to the north where the road leaves
  [[0, 3.2], [50, 2.6], [-50, 3.0], [100, 3.4], [-100, 2.8], [150, 2.7], [-150, 3.1]].forEach(([deg, h], i) => {
    const a = (deg * Math.PI) / 180, R = 8.5;
    const sx = x + Math.sin(a) * R, sz = z + Math.cos(a) * R;
    place("menhir", sx, sz, Math.atan2(x - sx, z - sz), { h, tilt: ((i * 37) % 7 - 3) * 0.02, carve: deg === -50 });
  });
  place("brazier", x - 3.2, z + 2.4); place("brazier", x + 3.2, z + 2.4);
  // chalk circle: concentric rings and spokes, pale with a faint red pulse (see updateEnv)
  const mat = new THREE.MeshBasicMaterial({ color: 0xe6e0d0, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const chalk = new THREE.Group();
  for (const r of [2.6, 3.4, 5.4, 6.4]) { const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.07, r + 0.07, 72), mat); m.rotation.x = -Math.PI / 2; chalk.add(m); }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, r0 = i % 2 ? 3.4 : 2.6, r1 = i % 3 === 0 ? 7.2 : 6.4, l = r1 - r0;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.12, l), mat);
    m.rotation.x = -Math.PI / 2; m.rotation.z = a;
    m.position.set(-Math.sin(a) * (r0 + l / 2), 0, -Math.cos(a) * (r0 + l / 2));
    chalk.add(m);
  }
  chalk.traverse((o) => o.layers.set(LAYERS.FX));
  chalk.position.set(x, ground(x, z) + 0.05, z);
  scene.add(chalk);
  W.chalk = mat;
  place("bones", x + 2.6, z + 4.2);
  place("rubble", x - 13, z - 2, 1.2); place("rubble", x + 12, z + 9, 0.4);
  place("deadtree", x - 15, z + 10); place("deadtree", x + 17, z + 14, 1.3);
}
function buildVillage() {
  const { x, z } = SPOT.village;
  W.props.houseA = place("house", x - 16, z - 14, 0, { w: 7, d: 5.5, wall: 0xcfc0a0, roof: 0x6a3a2c, chimney: true });
  place("house", x + 16, z - 15, 0, { w: 6, d: 5, wall: 0xbfb4a0, roof: 0x5a4a6a });
  place("house", x + 18, z + 15, Math.PI, { w: 6.5, d: 5, wall: 0xc4b498, roof: 0x7a4a30, broken: true });
  place("house", x - 18, z + 17, Math.PI, { w: 6, d: 5, wall: 0xc8baa0, roof: 0x6a5a3a, chimney: true });
  place("house", x + 32, z + 2, -Math.PI / 2, { w: 6, d: 5, wall: 0xbcae96, roof: 0x5e3e2e });
  W.props.inn = place("house", x - 30, z, Math.PI / 2, { w: 9, d: 7, h: 4.2, wall: 0xd4c6a8, roof: 0x3e4a60, lit: true, chimney: true, sign: true });
  W.props.smithy = place("smithy", x - 29, z - 17, Math.PI / 2);
  place("well", x - 5, z + 1);
  // WP-22 lane 2 (D-09): the gallows turns to face the road; the square is the stage between them, the swing (the
  // children's game) faces it from across the road on the same line
  W.props.gallows = place("gallows", x + 9, z + 6, -Math.PI / 2);
  W.props.swing = place("swing", x - 11, z + 6, Math.PI / 2);
  place("cart", x + 7, z - 7, 0.4); place("barrel", x - 23, z + 6); place("barrel", x - 24, z + 7.2); place("crate", x - 22.5, z - 6);
  place("crate", x + 13, z - 9); place("barrel", x + 22, z + 9); place("deadtree", x + 10, z + 26); place("deadtree", x - 26, z + 26, 2);
  place("bush", x + 25, z - 6); place("bush", x - 8, z - 18);
}
function buildCross() {
  const { x, z } = SPOT.cross;
  W.props.sign = place("signpost", x + 3, z + 2, 0.3);
  place("rock", x - 5, z - 4, 0, { s: 0.8 });
  W.props.forestLog = place("forestgate", SPOT.forestGate.x, SPOT.forestGate.z, -0.93);
  W.props.tombRubble = place("rubble", 80.6, 67, Math.PI / 2); // chokes the head of the tomb stairwell
}
// ================= the collapsed cathedral (dungeon 1) =================
// The old monastery church: a Romanesque-Gothic nave with its roof fallen in. The colliders follow the
// same plan as before (courtyard = west end of the nave, arrow hall = the crossing whose floor fell into
// the crypt, the small room = choir screen, the knight's hall = the choir, with an apse to the south).
const STONE = 0x9a9387, STONE_D = 0x7a7469, TILE = 0x4e4540;
function archPath(u, w, y0, y1, pointed) {
  const p = new THREE.Path();
  p.moveTo(u - w / 2, y0); p.lineTo(u + w / 2, y0); p.lineTo(u + w / 2, y1);
  if (pointed) { p.quadraticCurveTo(u + w / 2, y1 + w * 0.55, u, y1 + w * 0.9); p.quadraticCurveTo(u - w / 2, y1 + w * 0.55, u - w / 2, y1); }
  else p.absarc(u, y1, w / 2, 0, Math.PI, false);
  p.lineTo(u - w / 2, y0);
  return p;
}
// a wall from (x0,z0) to (x1,z1) with a broken jagged top and real window holes.
// o: { h, th, broken, win (spacing), lancets [u], ww, sill, spring, gable, rose {u,y,r}, portal {u,w,h}, cut [[u0,u1,k]], out [nx,nz], col, seed }
function cathWall(x0, z0, x1, z1, o = {}) {
  const th = o.th || 1, h = o.h || 10;
  const axis = x0 === x1 || z0 === z1;
  const L = Math.hypot(x1 - x0, z1 - z0) + (axis ? th : 0.15);
  const r = rng(o.seed ?? (Math.abs(Math.round(x0 * 7 + z0 * 13)) + 1));
  const n = Math.max(2, Math.round(L / 1.6)), tops = [];
  for (let i = 0; i <= n; i++) {
    const u = (L * i) / n;
    let t = h + (o.gable ? o.gable * (1 - Math.abs(u - L / 2) / (L / 2)) : 0);
    t *= 1 - (o.broken || 0) * clamp(0.5 + 0.5 * Math.sin(i * 0.9 + (o.seed || x0 * 0.37)) + 0.35 * Math.sin(i * 2.3 + z0), 0, 1);
    if (o.cut) for (const [c0, c1, k] of o.cut) if (u >= c0 && u <= c1) t *= k;
    tops.push([u, Math.max(1.4, t - r() * 0.8)]);
  }
  const topAt = (u0, u1) => { let m = 1e9; for (const [u, t] of tops) if (u > u0 - 1.7 && u < u1 + 1.7) m = Math.min(m, t); return m; };
  const sh = new THREE.Shape();
  sh.moveTo(0, -1.5); sh.lineTo(L, -1.5);
  for (let i = tops.length - 1; i >= 0; i--) sh.lineTo(tops[i][0], tops[i][1]);
  sh.lineTo(0, -1.5);
  const ww = o.ww || 1.3, sill = o.sill ?? 3.4, spring = o.spring ?? Math.max(sill + 2.2, h * 0.58);
  const wins = [];
  const us = o.lancets ? o.lancets : [];
  if (o.win) for (let u = (L % o.win) / 2 + o.win / 2; u < L - 1.2; u += o.win) us.push(u);
  for (const u of us) if (topAt(u - ww, u + ww) > spring + ww + 0.7) { sh.holes.push(archPath(u, ww, sill, spring, true)); wins.push(u); }
  if (o.portal) sh.holes.push(archPath(o.portal.u, o.portal.w, -1.0, o.portal.h, false));
  if (o.rose) { const c = new THREE.Path(); c.absarc(o.rose.u, o.rose.y, o.rose.r, 0, Math.PI * 2, true); sh.holes.push(c); }
  const geo = new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: false, curveSegments: 7 });
  geo.translate(-L / 2, 0, -th / 2);
  const g = new THREE.Group();
  const mat = toon(o.color || STONE), dark = toon(STONE_D);
  const wall = new THREE.Mesh(geo, mat); wall.castShadow = true; wall.receiveShadow = true; g.add(wall);
  const add = (geom, m, x, y, z) => { const k = new THREE.Mesh(geom, m); k.position.set(x, y, z); k.castShadow = true; k.receiveShadow = true; g.add(k); return k; };
  // plinth and a string course under the windows
  add(new THREE.BoxGeometry(L, 0.8, th + 0.4), dark, 0, 0.1, 0);
  if (topAt(0, L) > sill) add(new THREE.BoxGeometry(L - 0.4, 0.22, th + 0.3), dark, 0, sill - 0.35, 0);
  // a mullion in each lancet
  for (const u of wins) add(new THREE.BoxGeometry(0.14, spring - sill + ww * 0.5, th * 0.5), dark, u - L / 2, (sill + spring + ww * 0.5) / 2, 0);
  // the rose window: an outer ring, petals and spokes, two of them broken away
  if (o.rose) {
    const { u, y, r: rr } = o.rose, cx = u - L / 2;
    for (const s of [-1, 1]) {
      add(new THREE.TorusGeometry(rr, 0.24, 6, 32), dark, cx, y, s * th * 0.3);
      add(new THREE.TorusGeometry(rr * 0.3, 0.16, 6, 16), dark, cx, y, s * th * 0.3);
    }
    for (let i = 0; i < 10; i++) {
      if (i === 3 || i === 4) continue;
      const a = (i / 10) * Math.PI * 2;
      const sp = add(new THREE.BoxGeometry(0.16, rr * 0.7, 0.3), dark, cx + Math.cos(a) * rr * 0.65, y + Math.sin(a) * rr * 0.65, 0);
      sp.rotation.z = a - Math.PI / 2;
      const pe = add(new THREE.TorusGeometry(rr * 0.17, 0.08, 4, 12), dark, cx + Math.cos(a + 0.31) * rr * 0.66, y + Math.sin(a + 0.31) * rr * 0.66, 0);
      pe.scale.z = 2;
    }
  }
  // a round archivolt over the portal
  if (o.portal) for (let k = 0; k < 3; k++) for (const s of [-1, 1]) add(new THREE.TorusGeometry(o.portal.w / 2 + 0.25 + k * 0.38, 0.18, 5, 18, Math.PI), dark, o.portal.u - L / 2, o.portal.h, s * (th / 2 + 0.05 + k * 0.12));
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, rot = Math.atan2(-(z1 - z0), x1 - x0);
  // buttresses on the outer face, between the windows
  if (o.out) {
    const side = Math.sign(o.out[0] * Math.sin(rot) + o.out[1] * Math.cos(rot)) || 1;
    const bu = wins.length > 1 ? wins.slice(0, -1).map((u, i) => (u + wins[i + 1]) / 2) : [L * 0.2, L * 0.8];
    for (const u of bu) {
      const bh = Math.min(topAt(u, u) - 0.5, h * 0.72);
      if (bh < 2) continue;
      add(new THREE.BoxGeometry(0.95, bh, 1.3), mat, u - L / 2, bh / 2 - 0.5, side * (th / 2 + 0.6));
      add(new THREE.BoxGeometry(0.75, bh * 0.35, 0.8), mat, u - L / 2, bh - 0.5 + bh * 0.17, side * (th / 2 + 0.4));
      const wx = cx + (u - L / 2) * Math.cos(rot) + side * (th / 2 + 0.6) * Math.sin(rot), wz = cz - (u - L / 2) * Math.sin(rot) + side * (th / 2 + 0.6) * Math.cos(rot);
      if (o.col !== false) addCircle(wx, wz, 0.75);
    }
  }
  g.position.set(cx, ground(cx, cz), cz);
  g.rotation.y = rot;
  scene.add(g);
  if (o.col === false) return g;
  if (axis) addBox(cx, cz, (Math.abs(x1 - x0) + th) / 2, (Math.abs(z1 - z0) + th) / 2, h, true);
  else { const steps = Math.ceil(L / 0.9); for (let i = 0; i <= steps; i++) { const t = i / steps; addCircle(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, th * 0.75); } }
  return g;
}
// an archway over a doorway gap: a short wall piece with a round arch through it, no collider
const archway = (x0, z0, x1, z1, h = 9.5, out) => { const L = Math.hypot(x1 - x0, z1 - z0) + 1; return cathWall(x0, z0, x1, z1, { h, col: false, portal: { u: L / 2, w: L - 1.3, h: 4.8 }, out }); };
// a clustered pier; returns the height of its top
function pier(x, z, h, o = {}) {
  const g = new THREE.Group(), m = toon(STONE), d = toon(STONE_D);
  const add = (geo, mm, px, py, pz) => { const k = new THREE.Mesh(geo, mm); k.position.set(px, py, pz); k.castShadow = true; k.receiveShadow = true; g.add(k); return k; };
  add(new THREE.BoxGeometry(1.55, 0.8, 1.55), d, 0, 0.3, 0);
  add(new THREE.CylinderGeometry(0.5, 0.56, h, 10), m, 0, 0.7 + h / 2, 0);
  for (const [sx, sz] of [[0.52, 0], [-0.52, 0], [0, 0.52], [0, -0.52]]) add(new THREE.CylinderGeometry(0.16, 0.17, h, 6), m, sx, 0.7 + h / 2, sz);
  let top = 0.7 + h;
  if (!o.broken) { add(new THREE.CylinderGeometry(0.85, 0.58, 0.65, 8), d, 0, top + 0.32, 0); add(new THREE.BoxGeometry(1.75, 0.32, 1.75), d, 0, top + 0.8, 0); top += 0.96; }
  else { const c = add(new THREE.CylinderGeometry(0.35, 0.56, 0.9, 7), m, 0.1, top + 0.3, 0); c.rotation.set(0.35, 0.4, 0.25); }
  g.position.set(x, ground(x, z), z);
  scene.add(g);
  if (o.col !== false) addCircle(x, z, 0.85);
  return top;
}
// a rib or arch springing from (ax,az) to (bx,bz) at height y; frac < 1 leaves it broken off
function rib(ax, az, bx, bz, y, frac = 1, from = 0) {
  const L = Math.hypot(bx - ax, bz - az);
  const m = new THREE.Mesh(new THREE.TorusGeometry(L / 2, 0.3, 5, 16, Math.PI * frac), toon(STONE_D));
  const cx = (ax + bx) / 2, cz = (az + bz) / 2;
  m.position.set(cx, ground(cx, cz) + y, cz);
  m.rotation.y = Math.atan2(-(bz - az), bx - ax) + (from ? Math.PI : 0);
  m.scale.y = 1.2;
  m.castShadow = true;
  scene.add(m);
}
// a toppled column: drums lying in a line
function fallenColumn(x, z, ang, len) {
  const g = new THREE.Group(), m = toon(STONE);
  const n = Math.max(2, Math.round(len / 1.55));
  for (let i = 0; i < n; i++) {
    const d = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 1.45, 10), m);
    d.rotation.set(0.05 * Math.sin(i * 3), 0, Math.PI / 2 + 0.06 * Math.cos(i * 2));
    d.position.set(i * 1.55 + 0.12 * Math.sin(i * 5), 0.5, 0.18 * Math.sin(i * 2.7));
    d.castShadow = d.receiveShadow = true; g.add(d);
  }
  const cap = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 1.6), toon(STONE_D)); cap.position.set(n * 1.55 + 0.2, 0.42, 0.2); cap.rotation.set(0.3, 0.5, 0.15); cap.castShadow = true; g.add(cap);
  g.position.set(x, ground(x, z), z);
  g.rotation.y = ang;
  scene.add(g);
  for (let i = 0; i <= n; i++) addCircle(x + Math.cos(ang) * i * 1.55, z - Math.sin(ang) * i * 1.55, 0.6);
}
// loose broken stone, no collision
function debris(x, z, rad, n, seed = 1) {
  const r = rng(seed), m = toon(STONE_D), m2 = toon(STONE);
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * rad, s = 0.2 + r() * 0.55;
    const k = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), i % 3 ? m : m2);
    const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    k.position.set(px, ground(px, pz) + s * 0.4, pz);
    k.rotation.set(r() * 3, r() * 3, r() * 3);
    k.scale.y = 0.7;
    k.castShadow = true; scene.add(k);
  }
}
// cracked flagstones on the nave floor
function flags(x0, z0, x1, z1, n, seed) {
  const r = rng(seed), m = toon(0x8a8478), m2 = toon(0x7a766c);
  for (let i = 0; i < n; i++) {
    const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0), w = 1.1 + r() * 1.2, d = 1.1 + r() * 1.2;
    const k = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, d), i % 2 ? m : m2);
    k.position.set(x, ground(x, z) + 0.03, z);
    k.rotation.set((r() - 0.5) * 0.06, r() * 0.3, (r() - 0.5) * 0.06);
    k.receiveShadow = true; scene.add(k);
  }
}
// the half-fallen bell tower by the north-east corner, its bell lying in the grass
function bellTower(x, z) {
  const s = 3.5, o = { th: 1.2, col: false, ww: 1.5 };
  cathWall(x - s, z - s, x + s, z - s, { ...o, h: 22, sill: 15.5, spring: 18, lancets: [4.1], seed: 11 });
  cathWall(x + s, z - s, x + s, z + s, { ...o, h: 19, sill: 13, spring: 15.4, lancets: [4.1], seed: 12, broken: 0.15 });
  cathWall(x - s, z + s, x + s, z + s, { ...o, h: 12, broken: 0.5, seed: 13 });
  cathWall(x - s, z - s, x - s, z + s, { ...o, h: 21, sill: 14.5, spring: 17, lancets: [4.1], seed: 14, cut: [[6.6, 9, 0.6]] });
  addBox(x, z, s + 0.6, s + 0.6, 20, true);
  const pts = [[0, 0], [0.95, 0], [1.0, 0.16], [0.8, 0.55], [0.6, 1.25], [0.55, 1.5], [0.25, 1.62], [0, 1.62]].map(([a, b]) => new THREE.Vector2(a, b));
  const bell = new THREE.Mesh(new THREE.LatheGeometry(pts, 14), toon(0x6e5a32, { side: THREE.DoubleSide }));
  const bx = x + 5.2, bz = z - 6.5;
  bell.position.set(bx, ground(bx, bz) + 0.85, bz);
  bell.rotation.set(0.25, 0.8, 1.35);
  bell.castShadow = true; scene.add(bell);
  addCircle(bx, bz, 1.0);
  debris(x + 4, z - 3, 3.5, 16, 5);
  // a broken beam that held the bell
  const beam = new THREE.Mesh(new THREE.BoxGeometry(6, 0.4, 0.4), toon(0x4a3626)); beam.position.set(bx - 1.5, ground(bx, bz) + 0.4, bz + 1.6); beam.rotation.set(0, 0.6, 0.12); beam.castShadow = true; scene.add(beam);
}
function buildMonastery() {
  // ---- the west end of the nave (was the courtyard) ----
  // the facade to the north: a gable, a rose window, and a portal choked with fallen masonry
  cathWall(-130, -40, -90, -40, { h: 13, gable: 7, th: 1.4, rose: { u: 20.7, y: 12.6, r: 3.4 }, portal: { u: 20.7, w: 5, h: 4.6 }, lancets: [8, 33.4], ww: 1.5, sill: 4, spring: 9, cut: [[34, 42, 0.62]], out: [0, -1], seed: 3 });
  debris(-110, -39.2, 2.4, 18, 2); debris(-110, -42, 2, 10, 13);
  cathWall(-130, -70, -130, -40, { h: 12, broken: 0.35, win: 4.6, out: [-1, 0], seed: 4 });
  cathWall(-90, -70, -90, -58, { h: 12, broken: 0.3, win: 4.6, out: [1, 0], seed: 5 });
  cathWall(-90, -52, -90, -40, { h: 12, broken: 0.25, win: 4.6, out: [1, 0], seed: 6 });
  archway(-90, -58, -90, -52, 11); // the side portal the road leads to
  cathWall(-130, -70, -113, -70, { h: 10, broken: 0.3, win: 5, seed: 7 }); cathWall(-107, -70, -90, -70, { h: 10, broken: 0.25, win: 5, seed: 8 });
  archway(-113, -70, -107, -70, 10.5);
  // two rows of piers down the nave, with a gap at the crossing of the side portal; some stand, some are stumps
  const rowW = [[-44.5, 9], [-49.5, 3.6, true], [-61, 9], [-66, 9]], rowE = [[-44.5, 9], [-49.5, 9], [-61, 3.2, true], [-66, 9]];
  const tw = rowW.map(([z, h, b]) => pier(-123, z, h, { broken: b })), te = rowE.map(([z, h, b]) => pier(-97, z, h, { broken: b }));
  rib(-123, -61, -123, -66, tw[2]); rib(-97, -44.5, -97, -49.5, te[0]);
  rib(-123, -44.5, -123, -49.5, tw[0], 0.45);
  // aisle vaults: ribs from the piers to the outer walls, the roof that is left leaning on them
  rib(-130.5, -61, -123, -61, tw[2]); rib(-130.5, -66, -123, -66, tw[3]); rib(-97, -44.5, -89.5, -44.5, te[0]); rib(-97, -66, -89.5, -66, te[3], 0.55, 1);
  const roof = (x, z, w, d, y, rz, rx = 0) => { const k = new THREE.Mesh(new THREE.BoxGeometry(w, 0.35, d), toon(TILE)); k.position.set(x, ground(x, z) + y, z); k.rotation.set(rx, 0.02, rz); k.castShadow = true; k.receiveShadow = true; scene.add(k); };
  roof(-126.7, -63.5, 8.6, 6.2, 12.2, 0.3);
  roof(-93.4, -46.8, 8, 4.2, 12.0, -0.32, 0.12);
  // the nave roof is gone: its timbers and vault lie on the floor
  fallenColumn(-118, -44.5, 0.25, 6);
  fallenColumn(-102.5, -46, -2.6, 5);
  debris(-127, -43, 2.6, 16, 3); debris(-93, -68, 2.2, 12, 4); debris(-103, -66.5, 1.6, 8, 6); debris(-122, -52, 1.4, 7, 7);
  const beam = (x, z, ry, rz) => { const k = new THREE.Mesh(new THREE.BoxGeometry(7, 0.45, 0.45), toon(0x4a3626)); k.position.set(x, ground(x, z) + 0.9, z); k.rotation.set(0, ry, rz); k.castShadow = true; scene.add(k); };
  beam(-116, -64, 0.7, 0.22); beam(-104, -42.5, -0.3, 0.12);
  flags(-128, -68, -92, -42, 42, 9);
  place("rubble", -96, -64);
  bellTower(-83, -33);
  // ---- the crossing: its floor fell into the crypt (the arrow hall), piers rise out of the dark ----
  cathWall(-126, -94, -126, -70, { h: 12, broken: 0.3, win: 4.6, out: [-1, 0], seed: 15 });
  cathWall(-94, -94, -94, -70, { h: 12, broken: 0.35, win: 4.6, out: [1, 0], seed: 16 });
  cathWall(-126, -94, -113, -94, { h: 9, broken: 0.25, seed: 17 }); cathWall(-107, -94, -94, -94, { h: 9, broken: 0.3, seed: 18 });
  archway(-113, -94, -107, -94, 9);
  const ph = [[-73, 9], [-78.5, 3.5, true], [-84, 9], [-89.5, 5, true]];
  const pw = ph.map(([z, h, b]) => pier(-124.9, z, h, { broken: b, col: false })), pe = ph.map(([z, h, b], i) => pier(-95.1, z, i === 1 ? 9 : h, { broken: i !== 1 && b, col: false }));
  rib(-95.1, -73, -95.1, -78.5, pe[0]); rib(-124.9, -84, -124.9, -78.5, pw[2], 0.5);
  buildArrowHall();
  // ---- the choir screen (small room) ----
  cathWall(-122, -110, -113, -110, { h: 9, broken: 0.2, seed: 19 }); cathWall(-107, -110, -98, -110, { h: 9, broken: 0.3, seed: 20 });
  archway(-113, -110, -107, -110, 9);
  cathWall(-122, -110, -122, -94, { h: 9, broken: 0.25, seed: 21 }); cathWall(-98, -110, -98, -94, { h: 9, broken: 0.2, seed: 22 });
  cathWall(-128, -110, -122, -110, { h: 11, broken: 0.3, seed: 23 }); cathWall(-98, -110, -92, -110, { h: 11, broken: 0.3, seed: 24 });
  floorRect(-122, -110, -98, -94, 0x6e6b66);
  // ---- the choir (the knight's hall) and the apse ----
  cathWall(-128, -140, -128, -110, { h: 14, broken: 0.3, win: 4.8, out: [-1, 0], seed: 25 });
  cathWall(-92, -140, -92, -110, { h: 14, broken: 0.4, win: 4.8, out: [1, 0], seed: 26 });
  cathWall(-128, -140, -119, -140, { h: 13, broken: 0.2, seed: 27 }); cathWall(-101, -140, -92, -140, { h: 13, broken: 0.25, seed: 28 });
  const AX = -110, AZ = -140, AR = 9, apse = [];
  for (let k = 0; k <= 5; k++) { const a = Math.PI + (k * Math.PI) / 5; apse.push([AX + Math.cos(a) * AR, AZ + Math.sin(a) * AR]); }
  for (let k = 0; k < 5; k++) {
    const [ax, az] = apse[k], [bx, bz] = apse[k + 1];
    const mx = (ax + bx) / 2 - AX, mz = (az + bz) / 2 - AZ, ml = Math.hypot(mx, mz);
    cathWall(ax, az, bx, bz, { h: k === 3 ? 8 : 14, broken: k === 3 ? 0.3 : 0.12, lancets: [2.9], ww: 1.5, sill: 3.2, spring: 9.5, out: [mx / ml, mz / ml], th: 1.1, seed: 30 + k });
  }
  // what is left of the apse vault: ribs climbing to a keystone, two of them fallen
  for (let k = 1; k < 5; k++) {
    if (k === 3) continue;
    const [ax, az] = apse[k];
    const m = new THREE.Mesh(new THREE.TorusGeometry(AR, 0.3, 5, 12, Math.PI / 2), toon(STONE_D));
    m.position.set(AX, ground(AX, AZ) + 13.2, AZ);
    m.rotation.y = Math.atan2(-(az - AZ), ax - AX);
    m.scale.y = 0.55;
    m.castShadow = true; scene.add(m);
  }
  const apseFloor = new THREE.Mesh(new THREE.CircleGeometry(AR + 0.4, 10, Math.PI, Math.PI), toon(0x7a776f));
  apseFloor.rotation.x = -Math.PI / 2; apseFloor.rotation.z = Math.PI;
  apseFloor.position.set(AX, ground(AX, AZ) + 0.05, AZ); apseFloor.receiveShadow = true; scene.add(apseFloor);
  floorRect(-128, -140, -92, -110, 0x7a776f);
  const top = [[-122, -118, 10], [-98, -118, 10], [-122, -132, 10], [-98, -132, 5, true]].map(([x, z, h, b]) => pier(x, z, h, { broken: b }));
  rib(-122, -118, -122, -132, top[0]); rib(-128.5, -118, -122, -118, top[0]); rib(-98, -118, -91.5, -118, top[1]);
  rib(-122, -118, -98, -118, top[0], 0.3); rib(-122, -118, -98, -118, top[1], 0.22, 1); // the great transverse arch, broken in the middle
  W.props.angel = place("angel", AX, -146.5);
  const dais = new THREE.Mesh(new THREE.BoxGeometry(5, 0.5, 3), toon(STONE_D)); dais.position.set(AX, ground(AX, -146.5) + 0.2, -146.5); dais.receiveShadow = true; scene.add(dais);
  place("altar", -110, -132.5);
  place("brazier", -116, -134); place("brazier", -104, -134);
  place("brazier", -121, -96);
  debris(-125, -137, 2.6, 14, 8); debris(-95, -113, 2, 9, 10); debris(-104, -145, 2.2, 10, 12);
  place("bones", -104, -60); place("bones", -119, -82);
  for (const [gx, gz] of [[-120, -100], [-120, -104], [-120, -108]]) place("grave", gx, gz, Math.PI / 2);
  place("barrel", -100, -97); place("crate", -100.5, -108);
}
function buildForestPlace() {
  place("kiln", 90, -93); place("kiln", 101, -104); place("kiln", 117, -137); place("kiln", 136, -118);
  W.props.hut = place("hut", 131, -137, 0);
  place("crate", 135, -133); place("barrel", 127, -135.5);
  // the white wolf's den: a ring of mossy standing stones, old bones
  for (let i = 0; i < 7; i++) { const a = 0.4 + i * 0.83, x = WOLF_DEN.x + Math.cos(a) * 8.2, z = WOLF_DEN.z + Math.sin(a) * 8.2; if (Math.abs(a - 1.82) < 0.4) continue; place("menhir", x, z, Math.atan2(WOLF_DEN.x - x, WOLF_DEN.z - z), { h: 2.6 + (i % 3) * 0.6 }); }
  place("bones", WOLF_DEN.x - 2, WOLF_DEN.z + 1.5); place("bones", WOLF_DEN.x + 3, WOLF_DEN.z - 2.5); place("bones", WOLF_DEN.x + 1, WOLF_DEN.z + 4);
}
// ================= the buried tomb (dungeon 3) =================
// The whole crypt lies TOMB_D under the field. From above there is only a low ring of old field stones
// and a stairwell going down on the west side; inside, a rock ceiling hides the sky.
function solidBox(x0, x1, y0, y1, z0, z1, mat, cast = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat);
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  m.castShadow = cast; m.receiveShadow = true;
  scene.add(m);
  return m;
}
// the field over the crypt: a patch coloured like the terrain around it, with rock underneath
function lidPatch(x0, x1, z0, z1) {
  const S = tombSurface(), w = x1 - x0, d = z1 - z0;
  const geo = new THREE.PlaneGeometry(w, d, Math.round(w / 2), Math.round(d / 2));
  geo.rotateX(-Math.PI / 2);
  geo.translate((x0 + x1) / 2, S + 0.03, (z0 + z1) / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) { terrainColor(pos.getX(i), pos.getZ(i), S, c); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const top = new THREE.Mesh(geo, toon(0xffffff, { vc: true }));
  top.receiveShadow = true; top.castShadow = true;
  scene.add(top);
  solidBox(x0, x1, S - 0.72, S + 0.01, z0, z1, toon(0x2a2622));
}
function buildTomb() {
  const S = tombSurface(), F = S - TOMB_D, wc = 0x55504a, h = TOMB_D - 0.6;
  // the crypt walls reach the rock ceiling
  wallSeg(100, 55, 100, 64, h, 1, wc, false); wallSeg(100, 70, 100, 110, h, 1, wc, false);
  wallSeg(100, 55, 150, 55, h, 1, wc, false); wallSeg(150, 55, 150, 110, h, 1, wc, false); wallSeg(100, 110, 150, 110, h, 1, wc, false);
  wallSeg(100, 80, 130, 80, h, 1, wc, false);
  wallSeg(130, 55, 130, 64, h, 1, wc, false); wallSeg(130, 70, 130, 90, h, 1, wc, false); wallSeg(130, 96, 130, 110, h, 1, wc, false);
  wallSeg(130, 80, 137, 80, h, 1, wc, false); wallSeg(143, 80, 150, 80, h, 1, wc, false);
  floorRect(100, 55, 150, 110, 0x4e4a44);
  // lintels over the doorways, so each room reads as a carved chamber
  const dark = toon(0x48433d);
  solidBox(99.5, 100.5, F + 4.2, S, 64, 70, dark); solidBox(129.5, 130.5, F + 4.2, S, 64, 70, dark); solidBox(129.5, 130.5, F + 4.2, S, 90, 96, dark);
  solidBox(137, 143, F + 5, S, 79.5, 80.5, dark);
  // the ceiling: rock under the field, with carved ribs, dripping stone and roots
  lidPatch(97, 153, 53, 113);
  const rib = toon(0x3e3a35);
  for (const x of [106, 112, 118, 124]) { solidBox(x - 0.4, x + 0.4, S - 1.5, S - 0.6, 55, 80, rib); solidBox(x - 0.4, x + 0.4, S - 1.5, S - 0.6, 80, 110, rib); }
  for (const z of [62, 72, 88, 96, 104]) solidBox(130, 150, S - 1.5, S - 0.6, z - 0.4, z + 0.4, rib);
  const r = rng(77), drip = toon(0x3a3631), root = toon(0x4a3a2a);
  const dg = new THREE.ConeGeometry(0.22, 1, 5); dg.rotateX(Math.PI); dg.translate(0, -0.5, 0);
  const dm = new THREE.InstancedMesh(dg, drip, 90), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
  for (let i = 0; i < 90; i++) { const x = 101 + r() * 48, z = 56 + r() * 53, l = 0.5 + r() * 1.6, w = 0.6 + r() * 0.9; m4.compose(pv.set(x, S - 0.7, z), q, sv.set(w, l, w)); dm.setMatrixAt(i, m4); }
  dm.castShadow = false; scene.add(dm);
  const rg = new THREE.CylinderGeometry(0.03, 0.05, 1, 4); rg.translate(0, -0.5, 0);
  const rm = new THREE.InstancedMesh(rg, root, 40);
  for (let i = 0; i < 40; i++) { const x = 101 + r() * 48, z = 56 + r() * 53, l = 1 + r() * 2.4; q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.4, 0, (r() - 0.5) * 0.4)); m4.compose(pv.set(x, S - 0.7, z), q, sv.set(1, l, 1)); rm.setMatrixAt(i, m4); }
  scene.add(rm);
  q.identity();
  // ---- the stairwell: a stone-lined cut in the field going down to the crypt door ----
  const st = STAIR, kerb = toon(0x6a645a), stepM = toon(0x6e685e);
  for (const [z0, z1] of [[61.5, st.z0], [st.z1, 72.5]]) {
    solidBox(st.x0, st.x1, F - 1, S + 0.25, z0, z1, kerb);
    const b = addBox((st.x0 + st.x1) / 2, (z0 + z1) / 2, (st.x1 - st.x0) / 2, (z1 - z0) / 2, 1, true);
    b.y0 = F - 1; b.y1 = S + 0.25;
  }
  solidBox(st.x0, st.top, S - 0.6, S + 0.05, st.z0, st.z1, stepM);
  for (let i = 0; i < st.bot - st.top; i++) {
    const t = S - (TOMB_D * (i + 0.6)) / (st.bot - st.top);
    solidBox(st.top + i, st.top + i + 1, F - 0.6, t, st.z0, st.z1, stepM);
  }
  solidBox(st.bot, 100.6, F - 0.6, F + 0.05, st.z0, st.z1, stepM);
  // the covered end: a rock lid and a round-arched mouth cut into it
  lidPatch(st.roof, 98, 61, 73);
  const mouth = new THREE.Shape();
  mouth.moveTo(-5.5, -TOMB_D - 0.6); mouth.lineTo(5.5, -TOMB_D - 0.6); mouth.lineTo(5.5, 0.5); mouth.lineTo(-5.5, 0.5); mouth.lineTo(-5.5, -TOMB_D - 0.6);
  mouth.holes.push(archPath(0, 4, -TOMB_D - 0.4, -3.4, false));
  const mg = new THREE.ExtrudeGeometry(mouth, { depth: 1, bevelEnabled: false, curveSegments: 8 });
  const mm = new THREE.Mesh(mg, toon(0x5e584f));
  mm.rotation.y = Math.PI / 2; mm.position.set(st.roof - 0.5, S, (st.z0 + st.z1) / 2); mm.castShadow = true; scene.add(mm);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.28, 5, 16, Math.PI), toon(0x7a7468));
  ring.rotation.y = Math.PI / 2; ring.position.set(st.roof - 0.55, S - 3.4, (st.z0 + st.z1) / 2); scene.add(ring);
  // two weathered posts at the head of the stairs, and the low ring of field stones over the buried walls
  for (const z of [60.6, 73.4]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 2.2, 5), toon(0x6a665e)); p.position.set(79.6, S + 1.0, z); p.rotation.z = (z - 67) * 0.01; p.castShadow = true; scene.add(p); addCircle(79.6, z, 0.45); }
  const fs = toon(0x6c675e);
  const ringStones = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 1.1); for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, s = 0.35 + r() * 0.35; const k = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), fs); k.position.set(x + (r() - 0.5) * 0.4, S + s * 0.5, z + (r() - 0.5) * 0.4); k.rotation.set(r() * 3, r() * 3, r() * 3); k.castShadow = true; scene.add(k); } };
  ringStones(100, 55, 150, 55); ringStones(150, 55, 150, 110); ringStones(100, 110, 150, 110); ringStones(100, 55, 100, 61.4); ringStones(100, 72.6, 100, 110);
  // a few old markers and a dead tree on the mound: nothing that looks like a building
  for (const [x, z, ry] of [[112, 70, 0.3], [121, 92, -0.2], [138, 63, 0.5], [143, 98, 0.1], [108, 101, -0.4]]) {
    const k = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.0, 0.22), toon(0x7a766c)); k.position.set(x, S + 0.4, z); k.rotation.set(0.15, ry, (r() - 0.5) * 0.4); k.castShadow = true; scene.add(k);
  }
  const tree = PROPS.deadtree(); tree.obj.position.set(127, S, 83); scene.add(tree.obj);
  // ---- the rooms, as before, lit by braziers and wall torches ----
  W.props.door = place("door", 140, 80, 0);
  for (const [bx, bz] of [[104, 58], [126, 58], [104, 77], [126, 77], [146, 77], [104, 84], [126, 84], [104, 106], [126, 106], [146, 106]]) place("brazier", bx, bz);
  for (const [tx, tz, rot] of [[100.6, 59, Math.PI / 2], [100.6, 75, Math.PI / 2], [129.4, 59, -Math.PI / 2], [129.4, 75, -Math.PI / 2], [149.4, 86, -Math.PI / 2], [130.6, 104, Math.PI / 2], [149.4, 104, -Math.PI / 2], [115, 109.4, Math.PI], [86, st.z0 + 0.1, 0], [94, st.z1 - 0.1, Math.PI]]) place("torch", tx, tz, rot);
  place("sarcophagus", 112, 75, Math.PI / 2); place("sarcophagus", 134, 104, 0); place("bones", 118, 62); place("bones", 145, 100);
  W.props.ritual = place("ritual", 115, 95);
  for (const [px, pz] of [[105, 86], [125, 86], [105, 104], [125, 104]]) place("pillar", px, pz, 0, { h: 7.6 });
  W.props.pedestals = [0, 1, 2, 3].map((i) => place("pedestal", 144, 59 + i * 5.5));
}
// --------- the river ---------
// A strip of slow dark water laid along the river line, a little below the banks, with
// lighter streaks drifting downstream and pale foam where it meets the mud.
function buildRiver() {
  const rows = [];
  for (let i = 0; i < RIVER.length - 1; i++) {
    const [ax, az] = RIVER[i], [bx, bz] = RIVER[i + 1];
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / 1.5));
    for (let k = 0; k < n + (i === RIVER.length - 2 ? 1 : 0); k++) rows.push([ax + (bx - ax) * (k / n), az + (bz - az) * (k / n)]);
  }
  const HW = 5.2, CROSS = 7;
  const pos = [], uv = [], idx = [];
  let s = 0;
  rows.forEach(([x, z], i) => {
    const [px, pz] = rows[Math.max(0, i - 1)], [nx, nz] = rows[Math.min(rows.length - 1, i + 1)];
    let tx = nx - px, tz = nz - pz; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    if (i > 0) s += Math.hypot(x - rows[i - 1][0], z - rows[i - 1][1]);
    for (let j = 0; j < CROSS; j++) {
      const v = j / (CROSS - 1), o = (v - 0.5) * 2 * HW;
      const vx = x - tz * o, vz = z + tx * o;
      pos.push(vx, waterY(vx, vz), vz);
      uv.push(s, v);
    }
    if (i > 0) for (let j = 0; j < CROSS - 1; j++) {
      const a = (i - 1) * CROSS + j, b = a + 1, c = i * CROSS + j, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = toon(0x3c4a56, { unique: true, emissive: 0x16222e, ei: 0.45, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = grassU.time;
    sh.vertexShader = "uniform float uTime;\nvarying vec2 vRv;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vRv = uv;
      transformed.y += sin(uTime * 1.3 + uv.x * 0.7 + uv.y * 5.0) * 0.035;`);
    sh.fragmentShader = "uniform float uTime;\nvarying vec2 vRv;\n" + sh.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      float fl = sin(vRv.x * 0.55 - uTime * 2.2 + sin(vRv.y * 11.0 + vRv.x * 0.13) * 1.6) * sin(vRv.y * 7.0 + vRv.x * 0.21 - uTime * 0.7);
      diffuseColor.rgb += vec3(0.09, 0.11, 0.12) * smoothstep(0.55, 0.85, fl);
      float foam = smoothstep(0.36, 0.43, abs(vRv.y - 0.5)) * (0.6 + 0.4 * sin(vRv.x * 1.7 - uTime * 1.5));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.64, 0.6), foam * 0.4);`);
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  scene.add(mesh);
  W.river = mesh;
  // stepping stones in the ford, and reeds along the banks near the road
  const stone = toon(0x7c786f), sg = new THREE.IcosahedronGeometry(0.5, 0);
  for (const [x, z, sc] of [[-1.4, 83.2, 1.1], [1.1, 84.4, 0.9], [-0.9, 85.8, 1.0], [1.3, 87.1, 1.15], [-1.1, 88.5, 0.95], [2.2, 82.4, 0.7], [-2.3, 89.6, 0.8]]) {
    const m = new THREE.Mesh(sg, stone);
    m.scale.set(sc * 1.3, sc * 0.35, sc);
    m.rotation.y = x * 3.1 + z;
    m.position.set(x, waterY(x, z) - 0.05, z);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
  }
  const reedM = toon(0x6a7a3e), reedTop = toon(0x5a4630), rg = new THREE.CylinderGeometry(0.025, 0.04, 1.6, 4), hg = new THREE.CylinderGeometry(0.06, 0.06, 0.28, 5);
  const r = rng(31);
  for (const [cx, cz] of [[-7, 81.6], [-12, 90.6], [8, 81.4], [12, 90.4], [-20, 82], [24, 82.6], [-28, 91.6], [17, 91]]) {
    for (let k = 0; k < 7; k++) {
      const x = cx + (r() - 0.5) * 2.2, z = cz + (r() - 0.5) * 1.2, h = 0.7 + r() * 0.6;
      const g = new THREE.Group();
      const st = new THREE.Mesh(rg, reedM); st.position.y = 0.8; g.add(st);
      const hd = new THREE.Mesh(hg, reedTop); hd.position.y = 1.55; g.add(hd);
      g.scale.setScalar(h);
      g.rotation.set((r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.3);
      g.position.set(x, Math.min(ground(x, z), waterY(x, z)) - 0.05, z);
      scene.add(g);
    }
  }
}
function buildHerbs() {
  const spots = [[12, 72], [-14, 78], [20, -4], [-30, -22], [-118, -105], [66, -66], [74, -57], [146, 104], [50, 28], [-60, 8], [32, -62], [-8, 96], [120, -118]];
  spots.forEach(([x, z], i) => {
    const p = place("herb", x, z);
    W.herbs.push({ i, x, z, obj: p.obj, mats: p.obj.userData.mats, wither: 0, taken: false });
  });
}

export function buildWorld(sc, muralTex) {
  scene = sc;
  buildTerrain();
  buildSky();
  buildLights();
  buildGrass();
  buildForest();
  buildRuins();
  buildVillage();
  buildCross();
  buildMonastery();
  buildForestPlace();
  buildTomb();
  buildHerbs();
  buildRiver();
  buildPrints();
  W.props.mural = place("mural", 149.4, 67.5, -Math.PI / 2, muralTex);
  for (const [x, z] of [[70, -63]]) W.props.campF = place("campfire", x, z);
  W.props.campM = place("campfire", -104, -103);
  W.props.campT = place("campfire", 134.5, 58.5); // in the mural room, before the witch
  buildShafts();
  buildFireFx();
}

// restore withering for a fresh run
export function resetWorld() {
  const g = W.grass;
  if (g) {
    if (!g.base) g.base = g.im.instanceColor.array.slice();
    g.im.instanceColor.array.set(g.base);
    g.im.instanceColor.needsUpdate = true;
  }
  const col = W.terrain.geometry.attributes.color;
  col.array.set(W.terrainBase);
  col.needsUpdate = true;
}

// ================= the arrow hall =================
// A 32x24 hall south of the monastery courtyard: a black pit crossed by a 4-wide walkway that bends five times.
// Each 2x2 cell is walkway ('.') or pit (' '). Row 0 is the courtyard side (z -70), column 0 the west wall (x -126).
// The launchers hide in the pit at the end of each straight stretch: [x, z, dir x, dir z, wake distance].
export const HALL = {
  x0: -126, z0: -70,
  map: [
    "       ..       ",
    "       ......   ",
    "       ......   ",
    "           ..   ",
    "           ..   ",
    "  ...........   ",
    "  ...........   ",
    "  ..            ",
    "  ..            ",
    "  .......       ",
    "  .......       ",
    "       ..       ",
  ],
  // kind: "volley" rakes the whole width, "single" looses one aimed arrow
  launchers: [[-97, -74, -1, 0, 14, "volley"], [-102, -87, 0, 1, 12, "single"], [-120, -93, 0, 1, 12, "volley"]],
  // a plate of holes on the long westward stretch that spits arrows straight up on a beat: x0, z0, x1, z1
  plates: [[-114, -84, -110, -80]],
  // the giant arrow, fired out of the pit across the last stretch: x, z, dir x, dir z
  giant: [-113, -87, 0, -1],
};
function buildArrowHall() {
  const cells = [];
  HALL.map.forEach((row, r) => row.split("").forEach((c, k) => cells.push({ walk: c === ".", x: HALL.x0 + k * 2 + 1, z: HALL.z0 - r * 2 - 1 })));
  const walk = cells.filter((c) => c.walk), pit = cells.filter((c) => !c.walk);
  // the walkway: stone blocks rising out of the dark, their tops just above the old floor
  const wm = new THREE.InstancedMesh(new THREE.BoxGeometry(2, 6, 2), toon(0x77746e), walk.length);
  const m4 = new THREE.Matrix4(), col = new THREE.Color();
  walk.forEach((c, i) => {
    m4.makeTranslation(c.x, ground(c.x, c.z) + 0.08 - 3, c.z); wm.setMatrixAt(i, m4);
    col.setHex(0x77746e).multiplyScalar(0.88 + ((i * 37) % 11) / 60); wm.setColorAt(i, col);
  });
  wm.receiveShadow = true;
  scene.add(wm);
  // the pit: a black void over the ground, and a low invisible kerb so nobody walks into it
  const pm = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.02, 2.02).rotateX(-Math.PI / 2), basic(0x020101), pit.length);
  pit.forEach((c, i) => {
    m4.makeTranslation(c.x, ground(c.x, c.z) + 0.04, c.z); pm.setMatrixAt(i, m4);
    const b = addBox(c.x, c.z, 1, 1, 0.3, false); b.pit = true;
  });
  scene.add(pm);
}
