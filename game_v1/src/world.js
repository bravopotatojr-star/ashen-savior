// Rooms, props, tiles, collision and room rendering.
// Room definitions are written on a 10x10 design grid (N); at load every room is scaled by RS (3)
// into a 30x30 tile room: map chars become 3x3 tile blocks, prop/light/trap positions are mapped,
// and a seeded pass adds floor variety and extra decorative props so the big rooms do not look blown-up.
import { N, RS, ROOM_N, IMG, toScreen, hash2, GRAY, roomSize, roomBounds } from "./engine.js";
import { MS_PLACE } from "./msplace.js"; // WP-08/WP-10 mise-en-scene table (D-184/D-185)
export { roomSize, roomBounds, RS };

// footprint (tiles) and anchor of each prop kind
export const PROPDEF = {
  house_a: { fw: 3, fh: 3, anchor: "front", dy: 4 }, house_b: { fw: 3, fh: 2, anchor: "front", dy: 3 },
  inn: { fw: 3, fh: 3, anchor: "front", dy: 4 }, smithy: { fw: 3, fh: 2, anchor: "front", dy: 3 },
  gallows: { fw: 2, fh: 2, anchor: "front", dy: 2 }, ruinwall: { fw: 2, fh: 2, anchor: "front", dy: 3 },
  hut: { fw: 2, fh: 2, anchor: "front", dy: 3 }, kiln: { fw: 2, fh: 1, anchor: "front", dy: 2 },
  cart: { fw: 2, fh: 1, anchor: "front", dy: 2 }, altar: { fw: 2, fh: 1, anchor: "front", dy: 2 },
  sarcophagus: { fw: 2, fh: 1, anchor: "front", dy: 2 },
  tree_dead: { fw: 1, fh: 1 }, pine: { fw: 1, fh: 1 }, bush: { fw: 1, fh: 1 }, rubble: { fw: 1, fh: 1 },
  grave: { fw: 1, fh: 1 }, barrel: { fw: 1, fh: 1 }, crate: { fw: 1, fh: 1 }, campfire: { fw: 1, fh: 1 },
  pillar: { fw: 1, fh: 1 }, angel: { fw: 1, fh: 1 }, brazier: { fw: 1, fh: 1 }, signpost: { fw: 1, fh: 1 },
  pedestal: { fw: 1, fh: 1 }, arrowtrap: { fw: 1, fh: 1, noblock: true }, reeds: { fw: 1, fh: 1 }, menhir: { fw: 1, fh: 1 },
  herb: { fw: 1, fh: 1, noblock: true }, scroll: { fw: 1, fh: 1, noblock: true },
  bones: { fw: 1, fh: 1, noblock: true }, shield: { fw: 1, fh: 1, noblock: true },
  // the buried tomb: stairways, roots, torches
  stairs_down: { fw: 2, fh: 2, anchor: "front", dy: 5 }, stairs_up: { fw: 2, fh: 2, anchor: "front", dy: 3 },
  roots: { fw: 1, fh: 1 }, roots_hang: { fw: 1, fh: 1, noblock: true }, torch: { fw: 1, fh: 1 },
  // the Joseon avenue before Gwanghwamun (gate + woldae terrace, haechi pair, office compounds, torch stands)
  gwanghwamun: { fw: 8, fh: 8, anchor: "front", dy: 0 }, haetae: { fw: 1, fh: 1 }, haetae_l: { fw: 1, fh: 1 },
  gwana: { fw: 4, fh: 4, anchor: "front", dy: 2 }, gwana_l: { fw: 4, fh: 4, anchor: "front", dy: 2 }, torchstand: { fw: 1, fh: 1 },
};
// WP-08/WP-10: the 66 mise-en-scene props. decal = flat on the floor (drawn under everything, no collision);
// wall = hangs on a back-wall block like roots_hang (no collision)
for (const [k, d] of Object.entries(MS_PLACE.propdef)) {
  PROPDEF[k] = { fw: d.fw, fh: d.fh };
  if (d.noblock || d.decal || d.wall) PROPDEF[k].noblock = true;
  if (d.decal) PROPDEF[k].decal = true;
  if (d.wall) PROPDEF[k].wall = true;
}

const FULL = Array(N).fill(".".repeat(N));

// exits sit in the middle of an edge: [12, 18] on a 30-tile side (the old [4, 6] scaled)
export function exitSpan(n = ROOM_N) { return [n / 2 - RS, n / 2 + RS]; }
export const EXIT_SPAN = exitSpan(ROOM_N);

// ----- room definitions (10x10 design grid; scaled below) -----
// map chars: '.' floor, ',' second floor, 'x' blocked, ' ' void, 'w' water
// exits: edge -> { to, span:[a,b] }   edges: ne (y=0), nw (x=0), se (x=n), sw (y=n)
export const ROOMS = {
  // ---- the start: a ritual ring of standing stones in an ash field ----
  v0: {
    name: "재의 제단", area: "village", floor: "dirt", floor2: "slab", bgm: "title", dark: 0.3, circle: [5, 5.5],
    map: [
      "..........", "..........", "....,,....", "...,,,,...", "..,,,,,,..",
      "..,,,,,,..", "..,,,,,,..", "...,,,,...", "....,,....", "..........",
    ],
    exits: { ne: { to: "w0" } },
    props: [["menhir", 2, 1], ["menhir", 7, 1], ["menhir", 0, 4], ["menhir", 9, 4], ["menhir", 1, 8], ["menhir", 8, 8],
      ["altar", 4, 5], ["brazier", 2, 6], ["brazier", 7, 6], ["bones", 6, 8], ["rubble", 4, 9]],
    lights: [[2.5, 6.5, 50], [7.5, 6.5, 50]],
  },
  // ---- the river between the ruins and the village: someone is drowning ----
  w0: {
    name: "강가", area: "river", floor: "grass", floor2: "dirt", bgm: "forest",
    map: [
      "www,......", "www,......", "ww,,......", "ww,.......", "www,......",
      "www,......", "ww,,......", "ww,.......", "www,......", "www,......",
    ],
    exits: { sw: { to: "v0" }, ne: { to: "w1" }, se: { to: "w0", lost: true, lostEdge: "sw" } },
    props: [["reeds", 3, 0], ["reeds", 3, 8], ["tree_dead", 8, 1], ["bush", 7, 8], ["rubble", 8, 6], ["herb", 6, 2]],
  },
  w1: {
    name: "갈대밭", area: "river", floor: "grass", floor2: "dirt", bgm: "forest",
    map: [
      "ww,.......", "ww,.......", "www,......", "www,......", "ww,,......",
      "ww,.......", "ww,.......", "www,......", "www,......", "ww,.......",
    ],
    exits: { sw: { to: "w0" }, ne: { to: "v1" }, se: { to: "w0", lost: true, lostEdge: "sw" } },
    props: [["reeds", 3, 1], ["reeds", 2, 5], ["reeds", 7, 2], ["reeds", 8, 6], ["reeds", 3, 8], ["reeds", 6, 8], ["bush", 9, 3], ["cart", 6, 4]],
  },
  v1: {
    name: "마을 광장", area: "village", floor: "dirt", floor2: "cobble", bgm: "village",
    map: [
      "..........", "..........", "..........", "...,,,,...", "...,,,,,..",
      "...,,,,,..", "....,,,...", "..........", "..........", "..........",
    ],
    exits: { sw: { to: "w1" }, nw: { to: "v2" }, ne: { to: "v3" } },
    props: [["house_a", 0, 0], ["house_b", 7, 0], ["gallows", 7, 6], ["tree_dead", 0, 9], ["barrel", 6, 0], ["cart", 0, 7]],
  },
  v2: {
    name: "여관 거리", area: "village", floor: "dirt", floor2: "cobble", bgm: "village",
    map: [
      "..........", "..........", "..........", "..........", ",,,,,,,,,,",
      ",,,,,,,,,,", "..........", "..........", "..........", "..........",
    ],
    exits: { se: { to: "v1" } },
    props: [["inn", 0, 0], ["smithy", 6, 0], ["barrel", 4, 0], ["crate", 9, 2], ["house_b", 1, 7], ["tree_dead", 7, 8], ["bush", 9, 7]],
  },
  v3: {
    name: "갈림길", area: "village", floor: "grass", floor2: "dirt", bgm: "village",
    map: [
      "....,,....", "....,,....", "....,,....", "....,,....", ",,,,,,,,,,",
      ",,,,,,,,,,", "....,,....", "....,,....", "....,,....", "....,,....",
    ],
    exits: { sw: { to: "v1" }, nw: { to: "m0" }, ne: { to: "f0" }, se: { to: "ts" } },
    props: [["signpost", 6, 3], ["tree_dead", 1, 1], ["tree_dead", 8, 1], ["tree_dead", 1, 8], ["bush", 8, 8],
      ["bush", 2, 2], ["rubble", 7, 7], ["grave", 2, 7], ["herb", 3, 8]],
  },
  // ---- dungeon 1: abandoned monastery ----
  m0: {
    name: "버려진 수도원", area: "mon", floor: "slab", wall: "wall_stone", walls: true, dark: 0.45, bgm: "dungeon",
    map: FULL, exits: { se: { to: "v3" }, nw: { to: "m1" } },
    props: [["pillar", 2, 2], ["pillar", 2, 7], ["pillar", 7, 2], ["pillar", 7, 7], ["altar", 4, 1], ["bones", 5, 6], ["brazier", 1, 3]],
    lights: [[1.5, 3.5, 50]],
  },
  // a narrow stone walkway that winds over a dark pit; hidden launchers rise out of the pit at the end of
  // every straight stretch and rake it with arrows, so the shield is the only way across
  m1: {
    name: "화살 회랑", area: "mon", floor: "slab", wall: "wall_stone", dark: 0.4, bgm: "dungeon", noDecor: true,
    map: [
      "          ", "   ....   ", "   .  .   ", "   .  .   ", ".. .  ....",
      ".. .   ...", " . .      ", " ...      ", "          ", "          ",
    ],
    exits: { se: { to: "m0" }, nw: { to: "m2" } },
    props: [["bones", 7, 5], ["bones", 3, 6]],
    // launchers in design cells (in the pit) and the way they shoot: [x, y, dx, dy]
    // [x, y, dir x, dir y, wake distance, kind]: "volley" rakes the whole width, "single" looses one aimed arrow
    launchers: [[5, 4, 1, 0, 9, "volley"], [6, 0, 0, 1, 24, "single"], [3, 8, 0, -1, 24, "volley"]],
    // a plate of holes in the walkway (design cell) that spits arrows straight up on a beat
    floorTraps: [[4, 1]],
    // the giant arrow: fired from the pit across the last stretch [x, y, dir x, dir y]
    giant: [2, 6, -1, 0],
  },
  m2: {
    name: "지하 묘실", area: "mon", floor: "slab", wall: "wall_stone", walls: true, dark: 0.55, bgm: "dungeon",
    map: FULL, exits: { se: { to: "m1" }, ne: { to: "m3" } },
    props: [["campfire", 5, 5], ["grave", 1, 2], ["grave", 1, 4], ["grave", 1, 6], ["bones", 7, 7], ["barrel", 8, 1], ["crate", 8, 8], ["herb", 2, 8]],
    fire: [5, 5],
  },
  m3: {
    name: "성당 제단", area: "mon", floor: "slab", wall: "wall_stone", walls: true, dark: 0.4, bgm: "boss",
    map: FULL, exits: { sw: { to: "m2" } },
    props: [["angel", 4, 1], ["pillar", 2, 2], ["pillar", 7, 2], ["pillar", 2, 6], ["pillar", 7, 6], ["brazier", 1, 1], ["brazier", 8, 1]],
    lights: [[1.5, 1.5, 55], [8.5, 1.5, 55]], boss: "gateknight",
  },
  // ---- dungeon 2: charcoal burners' woods ----
  f0: {
    name: "숯 굽는 숲 어귀", area: "forest", floor: "forest", floor2: "grass", bgm: "forest", dark: 0.2,
    map: [
      "..,,,.....", ".,,,,,....", "..,,,.....", "..........", "....,,....",
      "...,,,,...", "....,,,...", "..........", ".....,,...", "..........",
    ],
    exits: { sw: { to: "v3" }, ne: { to: "f1" } },
    props: [["pine", 0, 0], ["pine", 2, 0], ["pine", 8, 0], ["pine", 0, 2], ["pine", 9, 3], ["pine", 0, 8], ["pine", 9, 8],
      ["campfire", 6, 6], ["herb", 2, 6], ["herb", 7, 2], ["bush", 1, 4], ["tree_dead", 8, 6]],
    fire: [6, 6],
  },
  f1: forestRoom("깊은 숲", { sw: { to: "f0" }, ne: { to: "f2" }, nw: { to: "f0", lost: true }, se: { to: "f0", lost: true } }, "sw", "ne", 11),
  f2: forestRoom("깊은 숲", { sw: { to: "f1" }, nw: { to: "f3" }, ne: { to: "f0", lost: true }, se: { to: "f0", lost: true } }, "sw", "nw", 23),
  f3: forestRoom("깊은 숲", { se: { to: "f2" }, ne: { to: "f4" }, nw: { to: "f0", lost: true }, sw: { to: "f0", lost: true } }, "se", "ne", 37),
  f4: {
    name: "숯쟁이의 오두막", area: "forest", floor: "dirt", floor2: "forest", bgm: "boss", dark: 0.25,
    map: [
      ",,,,......", ",,,,......", ",,........", "..........", "..........",
      "..........", "..........", ",.........", ",,........", ",,,.......",
    ],
    // a narrow path slips away behind the hut, deeper into the woods (the white wolf's den)
    exits: { sw: { to: "f3" }, ne: { to: "f5" } },
    props: [["hut", 0, 0], ["kiln", 7, 0], ["kiln", 0, 7], ["pine", 9, 2], ["pine", 9, 9], ["crate", 3, 0], ["bones", 6, 6]],
    boss: "bear",
  },
  f5: {
    name: "흰 늑대의 굴", area: "forest", floor: "forest", floor2: "dirt", bgm: "boss", dark: 0.42,
    map: [
      "..........", "..........", "...,,,,...", "..,,,,,,..", "..,,,,,,..",
      "..,,,,,,..", "...,,,,...", "....,,....", "....,,....", "....,,....",
    ],
    exits: { sw: { to: "f4" } },
    props: [["pine", 0, 0], ["pine", 2, 0], ["pine", 7, 0], ["pine", 9, 1], ["pine", 0, 3], ["pine", 9, 4], ["pine", 0, 7], ["pine", 9, 8],
      ["menhir", 3, 1], ["menhir", 6, 1], ["bones", 3, 6], ["bones", 6, 3], ["tree_dead", 1, 5]],
    boss: "wolf",
  },
  // ---- dungeon 3: the old king's tomb, buried under a grassy rise; only the stairway shows on the surface ----
  ts: {
    name: "옛 왕의 무덤 터", area: "tomb", floor: "grass", floor2: "dirt", bgm: "tomb", dark: 0.3,
    map: [
      "..........", "..........", "..........", "....,,....", ",,,,,,,...",
      ",,,,,,,...", "....,,....", "..........", "..........", "..........",
    ],
    exits: { nw: { to: "v3" } },
    props: [["grave", 2, 1], ["grave", 7, 2], ["grave", 8, 6], ["grave", 2, 7], ["tree_dead", 1, 3], ["tree_dead", 8, 8], ["menhir", 7, 0],
      ["bush", 6, 8], ["rubble", 3, 8], ["bones", 6, 3], ["bush", 9, 3]],
    bigProps: [["stairs_down", 14, 13]],
  },
  // underground: earth and rock walls, roots through the ceiling, torches the only light
  t0: {
    name: "땅속 무덤 입구", area: "tomb", floor: "crypt", floor2: "tomb", wall: "wall_earth", walls: true, dark: 0.72, bgm: "tomb",
    map: [
      "..........", "..........", "....,,....", "...,,,,...", "..,,,,,,..",
      "..,,,,,,,,", "...,,,,...", "..........", "..........", "..........",
    ],
    exits: { se: { to: "t1" } },
    props: [["torch", 2, 2], ["torch", 7, 2], ["torch", 7, 7], ["sarcophagus", 3, 7], ["bones", 6, 6], ["roots", 1, 8], ["roots", 8, 4], ["rubble", 5, 8], ["campfire", 4, 3]],
    bigProps: [["stairs_up", 1, 13], ["roots_hang", 5, 0], ["roots_hang", 22, 0], ["roots_hang", 0, 7], ["roots_hang", 0, 24]],
    lights: [[2.5, 2.5, 52], [7.5, 2.5, 52], [7.5, 7.5, 52], [0.9, 4.6, 46]], fire: [4, 3],
  },
  t1: {
    name: "벽화의 방", area: "tomb", floor: "crypt", floor2: "tomb", wall: "wall_earth", walls: true, dark: 0.68, bgm: "tomb",
    map: FULL, exits: { nw: { to: "t0" }, sw: { to: "t2", gate: "mural" } },
    props: [["pedestal", 2, 2], ["pedestal", 4, 2], ["pedestal", 6, 2], ["pedestal", 8, 2], ["torch", 1, 6], ["torch", 8, 6], ["roots", 1, 8], ["roots", 8, 8], ["bones", 5, 6]],
    bigProps: [["roots_hang", 3, 0], ["roots_hang", 26, 0], ["roots_hang", 0, 5], ["roots_hang", 0, 22]],
    lights: [[1.5, 6.5, 55], [8.5, 6.5, 55], [5, 2.5, 60]],
  },
  t2: {
    name: "마녀의 묘실", area: "tomb", floor: "crypt", floor2: "tomb", wall: "wall_earth", walls: true, dark: 0.56, bgm: "boss",
    map: FULL, exits: { ne: { to: "t1" }, se: { to: "t3" } },
    props: [["campfire", 4, 5], ["sarcophagus", 1, 1], ["bones", 7, 7], ["grave", 8, 2], ["herb", 1, 8], ["torch", 1, 4], ["torch", 8, 4], ["torch", 5, 8],
      ["roots", 8, 8], ["roots", 2, 7], ["bones", 2, 3], ["grave", 7, 1]],
    bigProps: [["roots_hang", 4, 0], ["roots_hang", 24, 0], ["roots_hang", 0, 3], ["roots_hang", 0, 20], ["roots_hang", 0, 27]],
    lights: [[1.5, 4.5, 50], [8.5, 4.5, 50], [5.5, 8.5, 50]],
    fire: [4, 5], boss: "witch",
  },
  t3: {
    name: "의식장", area: "tomb", floor: "crypt", floor2: "tomb", wall: "wall_earth", walls: true, dark: 0.6, bgm: "boss",
    map: FULL, exits: { nw: { to: "t2" } },
    props: [["torch", 2, 2], ["torch", 7, 2], ["torch", 2, 7], ["torch", 7, 7], ["roots", 1, 1], ["roots", 8, 8]],
    bigProps: [["roots_hang", 6, 0], ["roots_hang", 20, 0], ["roots_hang", 0, 8], ["roots_hang", 0, 23]],
    lights: [[2.5, 2.5, 50], [7.5, 2.5, 50], [2.5, 7.5, 50], [7.5, 7.5, 50]], boss: "leader", ritual: true,
  },
  // ---- the hidden reward: Yukjo avenue before Gwanghwamun, Joseon era (reached by a button after the white wolf) ----
  gw: {
    name: "광화문 앞", area: "plaza", floor: "dirt", wall: "wall_gungjang", walls: true, bgm: "village", dark: 0.2,
    sky: true, camTop: 110, camZoom: 1.05, camLift: 88, noDecor: true,
    map: FULL, exits: {},
    props: [],
    bigProps: [["gwanghwamun", 0, 0], ["haetae_l", 5, 12], ["haetae", 12, 5],
      // gwana compounds line both sides of the earthen avenue (the i=j diagonal)
      ["gwana", 13, 2], ["gwana", 20, 9], ["gwana", 26, 15], ["gwana_l", 2, 13], ["gwana_l", 9, 20], ["gwana_l", 15, 26],
      ["torchstand", 9, 14], ["torchstand", 14, 9], ["torchstand", 14, 19], ["torchstand", 19, 14], ["torchstand", 19, 24], ["torchstand", 24, 19],
      ["pine", 1, 21], ["pine", 21, 1], ["pine", 1, 28], ["pine", 28, 1]],
    lights: [[3.17, 4.83, 46], [4.83, 3.17, 46], [4.83, 6.5, 46], [6.5, 4.83, 46], [6.5, 8.17, 46], [8.17, 6.5, 46]],
  },

};
function forestRoom(name, exits, from, to, seed) {
  // pines all around the border (laid out directly on the 30-tile grid), gaps at every exit; a few inner trees
  const n = ROOM_N, big = [], seen = new Set();
  const [s0, s1] = exitSpan(n);
  const gap = (edge, i) => exits[edge] && i >= s0 - 1 && i <= s1;
  const put = (x, y) => { const k = x + "," + y; if (!seen.has(k)) { seen.add(k); big.push(["pine", x, y]); } };
  for (let i = 0; i < n; i += 2) {
    const ja = hash2(i + seed, 3) % 2, jb = hash2(i + seed, 5) % 2, jc = hash2(i + seed, 7) % 2, jd = hash2(i + seed, 9) % 2;
    if (!gap("ne", i)) put(i, ja);
    if (!gap("sw", i)) put(i, n - 1 - jb);
    if (i > 1 && i < n - 2 && !gap("nw", i)) put(jc, i);
    if (i > 1 && i < n - 2 && !gap("se", i)) put(n - 1 - jd, i);
  }
  const props = [];
  const inner = [[3, 3], [6, 6], [3, 6], [6, 3], [2, 5], [7, 4]];
  for (let k = 0; k < 2; k++) {
    const p = inner[(seed + k * 3) % inner.length];
    props.push([k ? "bush" : "tree_dead", p[0], p[1]]);
  }
  return {
    name, area: "forest", floor: "forest", floor2: "grass", bgm: "forest", dark: 0.3,
    map: FULL.map((r, j) => r.split("").map((c, i) => (hash2(i + seed, j) % 7 === 0 ? "," : ".")).join("")),
    exits, props, bigProps: big, maze: { from, to },
  };
}

// ----- scaling the design grid into big rooms -----
// buildings keep their front corner in proportion (people stand in front of them), everything else keeps its centre
const BUILDINGS = new Set(["house_a", "house_b", "inn", "smithy", "hut", "gallows", "kiln"]);
export function scaleTile(v) { return Math.round((v + 0.5) * RS - 0.5); } // a 1x1 prop's tile: 3v+1
function scaleProp([kind, x, y, opt]) {
  const pd = PROPDEF[kind] || { fw: 1, fh: 1 };
  const m = (v, f) => (BUILDINGS.has(kind) ? RS * (v + f) - f : Math.round((v + f / 2) * RS - f / 2));
  const nx = m(x, pd.fw), ny = kind === "arrowtrap" && y === 0 ? 0 : m(y, pd.fh);
  // herbs remember their design-grid spot so picked herbs stay picked across the rescale (and old saves)
  const o = kind === "herb" ? { ...(opt || {}), herbKey: `${x},${y}` } : opt;
  return o ? [kind, nx, ny, o] : [kind, nx, ny];
}
// WP-08/WP-10 (design-grid part): drop the props the table replaces, swap in the worn-path map / floor2
for (const [id, r] of Object.entries(MS_PLACE.rooms)) {
  const def = ROOMS[id];
  if (!def) continue;
  const rm = new Set((r.remove_design || []).map((q) => q.join(",")));
  def.props = def.props.filter((p) => !rm.has([p[0], p[1], p[2]].join(",")));
  if (r.map) def.map = r.map;
  if (r.floor2) def.floor2 = r.floor2;
  const ax = r.axis && /x-y=(-?[\d.]+)/.exec(r.axis);
  def.ms = {
    sprinkle: r.floor2_sprinkle ?? (def.walls || def.area === "forest" ? 0.1 : 0.035),
    mirror: !!r.floor2_sprinkle_mirror, axis: ax ? +ax[1] : null, keep: MS_PLACE.scatter_axis_keep || 11,
    palette: r.decor_palette || null, cap: r.decor_cap_per_kind || 3, frame: r.story_frame || null,
  };
}
for (const def of Object.values(ROOMS)) {
  def.base = def.map.length;
  def.n = def.base * RS;
  def.props = def.props.map(scaleProp).concat(def.bigProps || []);
  if (def.lights) def.lights = def.lights.map(([x, y, r]) => [x * RS, y * RS, r]);
  if (def.fire) def.fire = [scaleTile(def.fire[0]), scaleTile(def.fire[1])];
  if (def.circle) def.circle = [def.circle[0] * RS, def.circle[1] * RS];
  if (def.traps) def.traps = def.traps.map(([x, off]) => [scaleTile(x), off]);
  // launchers sit at the centre of their design cell
  if (def.launchers) def.launchers = def.launchers.map(([x, y, dx, dy, wake, kind]) => ({ x: x * RS + RS / 2, y: y * RS + RS / 2, dx, dy, wake: wake || 24, kind: kind || "volley" }));
  if (def.floorTraps) def.floorTraps = def.floorTraps.map(([x, y]) => ({ x0: x * RS, y0: y * RS, x1: x * RS + RS, y1: y * RS + RS }));
  if (def.giant) { const [x, y, dx, dy] = def.giant; def.giant = { x: x * RS + RS / 2, y: y * RS + RS / 2, dx, dy }; }
  def.center = { x: def.n / 2, y: def.n / 2 };
}
// WP-08/WP-10 (30-tile part): the new props and light pools are already on the big grid (no scaleProp)
for (const [id, r] of Object.entries(MS_PLACE.rooms)) {
  const def = ROOMS[id];
  if (!def) continue;
  for (const a of r.add_bigProps || []) def.props.push(id === "m0" && a.kind === "campfire" ? [a.kind, a.x, a.y, { out: true }] : [a.kind, a.x, a.y]);
  if (r.lights_tiles) def.lights = r.lights_tiles.map((l) => l.slice());
}
// t3 (review_r2 4: "gold line visible in real light"): the ritual circle's gold glow reaches the two gold slabs A'/B'
// (pools sit +1.2 tiles down-axis because a light hole is drawn 20 px above its point)
if (ROOMS.t3) ROOMS.t3.lights = (ROOMS.t3.lights || []).concat([[13.7, 18.7, 40], [18.7, 13.7, 40]]);
// m0: the SE door's pool is a trapezoid (mood.js msGlow), not a round hole in the dark
if (ROOMS.m0 && ROOMS.m0.lights) ROOMS.m0.lights = ROOMS.m0.lights.filter((l) => !(l[0] === 26 && l[1] === 15));
// t2: the witch's fire sits on the axis now (its campfire prop covers tile 14.5..15.5; the dark hole adds +0.5)
if (ROOMS.t2) ROOMS.t2.fire = [14.5, 14.5];

// edge geometry
export const EDGE = {
  ne: { opp: "sw" }, sw: { opp: "ne" }, nw: { opp: "se" }, se: { opp: "nw" },
};

// small deterministic random generator, seeded per room
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function strSeed(s) { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; }
const isFloor = (c) => c === "." || c === ",";

// the WP-08 mock's hash (32-bit integer maths; engine hash2 multiplies in doubles and drifts for big inputs),
// so the floor sprinkle and the scattered decor land exactly where the approved mock put them
export function mhash(x, y) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return Math.abs(h ^ (h >>> 16));
}

// scale the design map into tiles; soften block edges and sprinkle the second floor
function buildTiles(def, rnd) {
  const base = def.base, n = def.n, M = def.map;
  const at = (bi, bj) => (bi >= 0 && bj >= 0 && bi < base && bj < base ? M[bj][bi] : null);
  const ms = def.ms, tiles = [];
  for (let j = 0; j < n; j++) {
    const row = [];
    for (let i = 0; i < n; i++) {
      const bi = Math.floor(i / RS), bj = Math.floor(j / RS), li = i % RS, lj = j % RS;
      let c = M[bj][bi];
      if (ms && ms.mirror && i > j) { row.push(null); continue; } // filled from the mirror tile below
      if (ms && isFloor(c)) {
        // WP-08 r2: no random edge blending (story rooms stay axis-symmetric); floor2 sprinkle by the mock's hash,
        // mirror rooms hash the unordered pair so the pattern is symmetric about x = y
        const h = ms.mirror ? mhash(Math.min(i, j) * 7 + 1, Math.max(i, j) * 13 + 5) : mhash(i * 7 + 1, j * 13 + 5);
        if (c === "." && def.floor2 && h % 1000 < ms.sprinkle * 1000) c = ",";
      } else if (isFloor(c)) {
        // the edge tiles of a block sometimes take the neighbouring block's floor, so patches are not square
        const nb = [];
        if (li === 0) nb.push(at(bi - 1, bj));
        if (li === RS - 1) nb.push(at(bi + 1, bj));
        if (lj === 0) nb.push(at(bi, bj - 1));
        if (lj === RS - 1) nb.push(at(bi, bj + 1));
        for (const c2 of nb) if (c2 && isFloor(c2) && c2 !== c && rnd() < 0.38) { c = c2; break; }
        if (def.floor2) {
          if (c === "." && rnd() < 0.035) c = ",";
          else if (c === "," && rnd() < 0.03) c = ".";
        }
      }
      row.push(c);
    }
    tiles.push(row);
  }
  if (ms && ms.mirror) for (let j = 0; j < n; j++) for (let i = j + 1; i < n; i++) tiles[j][i] = tiles[i][j];
  return tiles;
}

// props that may be scattered to fill a big room (only kinds the room already uses)
const DECOR = ["tree_dead", "pine", "bush", "rubble", "grave", "reeds", "bones", "roots",
  "ms_g_crack", "ms_g_puddle", "ms_g_moss", "ms_g_leaves", "ms_g_ash", "ms_g_stones", "barrel", "crate"];
// WP-08/WP-10: each room scatters from its own palette, at most `cap` of a kind, never in exit lanes, the centre,
// near another prop, or (story rooms) within `keep` of the symmetry axis — the mock's walk, so MS-03 holds in game
function scatterMS(room) {
  const def = room.def, ms = def.ms, n = room.n, pal = ms.palette;
  const mid = n / 2, c = { x: mid, y: mid };
  const ends = { ne: { x: mid, y: 0 }, sw: { x: mid, y: n }, nw: { x: 0, y: mid }, se: { x: n, y: mid } };
  const lanes = Object.keys(def.exits).map((e) => ends[e]);
  const segDist = (px, py, a, b) => {
    const vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy || 1;
    const u = Math.max(0, Math.min(1, ((px - a.x) * vx + (py - a.y) * vy) / l2));
    return Math.hypot(px - a.x - vx * u, py - a.y - vy * u);
  };
  const occ = room.props.map((p) => [p.x + 0.5, p.y + 0.5]), cnt = {};
  for (let k = 0; k < 4000; k++) {
    if (pal.every((q) => (cnt[q] || 0) >= ms.cap)) break;
    const i = (mhash(k, 77 + room.id.length) % 28) + 1, j = (mhash(k, 91) % 28) + 1;
    if (room.blocked[j][i] || !isFloor(room.tiles[j][i])) continue;
    const px = i + 0.5, py = j + 0.5;
    if (lanes.some((e) => segDist(px, py, e, c) < 3.4) || Math.hypot(px - mid, py - mid) < 4.5) continue;
    if (ms.axis !== null && Math.abs(px - py - ms.axis) < ms.keep) continue;
    if (occ.some(([ox, oy]) => Math.hypot(px - ox, py - oy) < 2.5)) continue;
    const kind = pal[mhash(k, 5) % pal.length];
    if ((cnt[kind] || 0) >= ms.cap) continue;
    cnt[kind] = (cnt[kind] || 0) + 1;
    occ.push([px, py]);
    const pd = PROPDEF[kind] || {};
    room.props.push({ kind, x: i, y: j, fw: 1, fh: 1, anchor: "center", dy: 0, noblock: pd.noblock, decal: pd.decal, decor: true });
    if (!pd.noblock) room.blocked[j][i] = true;
  }
}
function scatterDecor(room, rnd) {
  const def = room.def, n = room.n;
  if (def.ms && def.ms.palette) return scatterMS(room);
  if (def.noDecor) return;
  const palette = [...new Set(def.props.map((p) => p[0]).filter((k) => DECOR.includes(k)))];
  if (!palette.length) return;
  // keep-out map: props (with a one-tile margin), the lanes from every exit to the centre, the centre itself
  const busy = [];
  for (let j = 0; j < n; j++) busy.push(new Array(n).fill(false));
  const mark = (x0, y0, x1, y1) => {
    for (let j = Math.max(0, y0); j <= Math.min(n - 1, y1); j++) for (let i = Math.max(0, x0); i <= Math.min(n - 1, x1); i++) busy[j][i] = true;
  };
  for (const p of room.props) mark(p.x - 1, p.y - 1, p.x + p.fw, p.y + p.fh);
  const c = def.center, mid = n / 2;
  const ends = { ne: { x: mid, y: 0 }, sw: { x: mid, y: n }, nw: { x: 0, y: mid }, se: { x: n, y: mid } };
  const lanes = Object.keys(def.exits).map((e) => ends[e]);
  const segDist = (px, py, a, b) => {
    const vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy || 1;
    const u = Math.max(0, Math.min(1, ((px - a.x) * vx + (py - a.y) * vy) / l2));
    return Math.hypot(px - a.x - vx * u, py - a.y - vy * u);
  };
  const keepR = [];
  keepR.push([c.x, c.y, 4.5]);
  if (def.circle) keepR.push([def.circle[0], def.circle[1], 3.3 * RS + 1]);
  if (def.ritual) keepR.push([c.x, c.y, 2.3 * RS + 2]);
  let open = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (!room.blocked[j][i] && isFloor(room.tiles[j][i])) open++;
  const density = def.walls ? 0.012 : def.area === "forest" ? 0.045 : 0.03;
  let want = Math.round(open * density), tries = want * 14;
  while (want > 0 && tries-- > 0) {
    const i = Math.floor(rnd() * n), j = Math.floor(rnd() * n);
    if (busy[j][i] || room.blocked[j][i] || !isFloor(room.tiles[j][i])) continue;
    const px = i + 0.5, py = j + 0.5;
    if (lanes.some((e) => segDist(px, py, e, c) < 3.4)) continue;
    if (keepR.some(([x, y, r]) => Math.hypot(px - x, py - y) < r)) continue;
    const kind = palette[Math.floor(rnd() * palette.length)];
    const pd = PROPDEF[kind];
    const p = { kind, x: i, y: j, fw: 1, fh: 1, anchor: "center", dy: 0, noblock: pd.noblock, decor: true };
    room.props.push(p);
    if (!p.noblock) room.blocked[j][i] = true;
    mark(i - 1, j - 1, i + 1, j + 1);
    want--;
  }
}

// ----- runtime room -----
export function buildRoom(id, state) {
  const def = ROOMS[id];
  const n = def.n;
  const rnd = rng(strSeed(id) ^ 0x9e3779b9);
  const room = { id, def, n, blocked: [], props: [], walls: [], tiles: null, withered: state.withered[id] || (state.withered[id] = {}) };
  room.tiles = buildTiles(def, rnd);
  for (let j = 0; j < n; j++) {
    room.blocked.push([]);
    for (let i = 0; i < n; i++) {
      const c = room.tiles[j][i];
      room.blocked[j].push(c === "x" || c === " " || c === "w");
    }
  }
  if (def.walls) {
    const [s0, s1] = exitSpan(n);
    for (let k = 0; k < n; k++) {
      // back edges: y=0 row (ne) and x=0 column (nw); leave exit gaps
      const neGap = def.exits.ne && k >= s0 && k < s1;
      const nwGap = def.exits.nw && k >= s0 && k < s1;
      if (!neGap) { room.walls.push({ x: k, y: 0 }); room.blocked[0][k] = true; }
      if (!nwGap && k > 0) { room.walls.push({ x: 0, y: k }); room.blocked[k][0] = true; }
    }
  }
  for (const [kind, x, y, opt] of def.props) {
    const pd = PROPDEF[kind] || { fw: 1, fh: 1 };
    const p = { kind, x, y, fw: pd.fw, fh: pd.fh, anchor: pd.anchor || "center", dy: pd.dy || 0, noblock: pd.noblock, decal: pd.decal, wall: pd.wall, ...(opt || {}) };
    if (kind === "herb") {
      const key = p.herbKey || `${x},${y}`;
      p.herbKey = key;
      p.taken = !!(state.herbs[id] && state.herbs[id][key]);
      p.wither = 0;
    }
    room.props.push(p);
    if (!p.noblock) {
      // WP-08 props may sit on half tiles: block the tiles their (floored) footprint starts on
      const x0 = Math.floor(x), y0 = Math.floor(y);
      for (let j = y0; j < y0 + p.fh; j++) for (let i = x0; i < x0 + p.fw; i++) if (j >= 0 && i >= 0 && j < n && i < n) room.blocked[j][i] = true;
    }
  }
  scatterDecor(room, rnd);
  return room;
}

// remove scattered decoration near the given points (NPC/object/enemy spots, hide targets...) so nothing is boxed in
export function clearDecorNear(room, pts, r = 1.8) {
  room.props = room.props.filter((p) => {
    if (!p.decor) return true;
    const cx = p.x + 0.5, cy = p.y + 0.5;
    const hit = pts.some((q) => q && Math.hypot(q.x - cx, q.y - cy) < (q.r || r));
    if (hit && !p.noblock) room.blocked[p.y][p.x] = false;
    return !hit;
  });
}

export function isBlocked(room, wx, wy) {
  const i = Math.floor(wx), j = Math.floor(wy), n = room.n;
  if (i < 0 || j < 0 || i >= n || j >= n) return true;
  return room.blocked[j][i];
}

// circle-ish collision: test the four corners of a small box
export function canStand(room, x, y, r = 0.22) {
  return !(isBlocked(room, x - r, y - r) || isBlocked(room, x + r, y - r) ||
    isBlocked(room, x - r, y + r) || isBlocked(room, x + r, y + r));
}

export function moveWithCollision(room, ent, dx, dy, r = 0.22) {
  if (dx && canStand(room, ent.x + dx, ent.y, r)) ent.x += dx;
  else if (dx) ent.blockedX = true;
  if (dy && canStand(room, ent.x, ent.y + dy, r)) ent.y += dy;
  else if (dy) ent.blockedY = true;
}

// which exit (if any) the point is stepping through
export function exitAt(room, x, y) {
  const ex = room.def.exits, n = room.n, [s0, s1] = exitSpan(n);
  const inSpan = (v) => v >= s0 && v <= s1;
  if (ex.ne && y < 0.35 && inSpan(x)) return "ne";
  if (ex.sw && y > n - 0.35 && inSpan(x)) return "sw";
  if (ex.nw && x < 0.35 && inSpan(y)) return "nw";
  if (ex.se && x > n - 0.35 && inSpan(y)) return "se";
  return null;
}

// the edge tiles of exits are not blocked by bounds: allow walking into them
export function exitAllowsMove(room, x, y) {
  const ex = room.def.exits, n = room.n, [s0, s1] = exitSpan(n);
  const inSpan = (v) => v >= s0 + 0.25 && v <= s1 - 0.25;
  if (ex.ne && y < 0.5 && inSpan(x)) return true;
  if (ex.sw && y > n - 0.5 && inSpan(x)) return true;
  if (ex.nw && x < 0.5 && inSpan(y)) return true;
  if (ex.se && x > n - 0.5 && inSpan(y)) return true;
  return false;
}

// where the hero stands after coming in through an edge (room or room size optional)
export function arrivalPoint(edge, room) {
  const n = typeof room === "number" ? room : roomSize(room);
  const mid = n / 2;
  switch (edge) {
    case "ne": return { x: mid, y: 0.7 };
    case "sw": return { x: mid, y: n - 0.7 };
    case "nw": return { x: 0.7, y: mid };
    case "se": return { x: n - 0.7, y: mid };
  }
  return { x: mid, y: mid };
}

// ----- drawing -----
// view (optional): {x0,y0,x1,y1} in toScreen units; tiles outside it are skipped
export function drawFloor(g, room, t, view) {
  const def = room.def, n = room.n;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const p = toScreen(i, j);
      if (view && (p.x + 16 < view.x0 || p.x - 16 > view.x1 || p.y + 16 < view.y0 || p.y > view.y1)) continue;
      const c = room.tiles[j][i];
      if (c === " ") continue;
      let name = c === "w" ? "water" : c === "," && def.floor2 ? def.floor2 : def.floor;
      if (room.withered[`${i},${j}`] && IMG.tile[name + "_w"]) name += "_w";
      const im = IMG.tile[name];
      if (!im) continue;
      // a tile image is a strip of variants (each twice as wide as tall), drawn into a 32x16 diamond cell
      const nv = Math.max(1, Math.round(im.width / (im.height * 2)));
      const sw = im.width / nv;
      // water shimmers by cycling its variants downstream
      // (WP-08: axis-mirror rooms pick the mirror tile's variant too, so the floor reads symmetric)
      const mi = def.ms && def.ms.mirror ? Math.min(i, j) : i, mj = def.ms && def.ms.mirror ? Math.max(i, j) : j;
      const v = (hash2(mi * 3 + 7, mj * 5 + 11) + (c === "w" ? Math.floor(t * 3 - j * 0.8) + 400 : 0)) % nv;
      g.drawImage(im, v * sw, 0, sw, im.height, p.x - 16, p.y, 32, 16);
      // a walkway over a pit shows its stone sides where the floor ends in front
      const voidR = i + 1 < n && room.tiles[j][i + 1] === " ", voidD = j + 1 < n && room.tiles[j + 1] && room.tiles[j + 1][i] === " ";
      if (voidR || voidD) {
        const D = 14;
        if (voidD) { g.fillStyle = "#2a2320"; g.beginPath(); g.moveTo(p.x - 16, p.y + 8); g.lineTo(p.x, p.y + 16); g.lineTo(p.x, p.y + 16 + D); g.lineTo(p.x - 16, p.y + 8 + D); g.closePath(); g.fill(); }
        if (voidR) { g.fillStyle = "#1b1614"; g.beginPath(); g.moveTo(p.x, p.y + 16); g.lineTo(p.x + 16, p.y + 8); g.lineTo(p.x + 16, p.y + 8 + D); g.lineTo(p.x, p.y + 16 + D); g.closePath(); g.fill(); }
      }
    }
  }
  // diorama slab edges (front sides)
  const a = toScreen(0, n), b = toScreen(n, n), c2 = toScreen(n, 0);
  g.fillStyle = "#1c1512";
  g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(b.x, b.y + 7); g.lineTo(a.x, a.y + 7); g.closePath(); g.fill();
  g.fillStyle = "#120d0b";
  g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(c2.x, c2.y); g.lineTo(c2.x, c2.y + 7); g.lineTo(b.x, b.y + 7); g.closePath(); g.fill();
  // WP-08 t1: once the mural is whole a faint gold line runs along the axis from the tablets to the hero's spot
  if (room.id === "t1" && room.openGates) {
    const a0 = toScreen(5.5, 5.5), a1 = toScreen(13, 13);
    g.save();
    g.strokeStyle = `rgba(201,168,90,${0.18 + 0.05 * Math.sin(t * 2)})`; // #c9a85a, alpha <= 0.25
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(Math.round(a0.x) + 0.5, Math.round(a0.y)); g.lineTo(Math.round(a1.x) + 0.5, Math.round(a1.y)); g.stroke();
    g.restore();
  }
  // exit markers: faint chevrons pointing outwards
  for (const edge of Object.keys(def.exits)) drawExitMarker(g, edge, t, def.exits[edge], room);
}

function drawExitMarker(g, edge, t, ex, room) {
  const n = room.n, mid = n / 2;
  const pos = { ne: [mid, 0.25], sw: [mid, n - 0.25], nw: [0.25, mid], se: [n - 0.25, mid] }[edge];
  const dir = { ne: [0, -1], sw: [0, 1], nw: [-1, 0], se: [1, 0] }[edge];
  const p = toScreen(pos[0], pos[1]);
  const sx = (dir[0] - dir[1]) * 16, sy = (dir[0] + dir[1]) * 8;
  const l = Math.hypot(sx, sy);
  const ux = sx / l, uy = sy / l;
  const a = 0.25 + 0.15 * Math.sin(t * 3);
  g.fillStyle = ex.gate && !room.openGates ? `rgba(120,60,50,${a})` : `rgba(230,210,170,${a})`;
  for (let k = -2; k <= 2; k++) {
    const off = 2 - Math.abs(k);
    g.fillRect(Math.round(p.x + ux * off - uy * k), Math.round(p.y + uy * off + ux * k), 1, 1);
  }
}

// returns drawables {depth, draw(g)} for walls and props; view (optional, toScreen units) culls far ones
export function roomDrawables(room, game, view) {
  const list = [];
  const M = 160; // generous margin: tall props reach well above their anchor
  const off = (x, y) => view && (x < view.x0 - M || x > view.x1 + M || y < view.y0 - 16 || y > view.y1 + M * 1.5);
  const wallIm = room.def.wall && IMG.tile[room.def.wall];
  if (wallIm) {
    // a wall image is a strip of variants, each 32x40 at the base size
    const nv = Math.max(1, Math.round(wallIm.width / (wallIm.height * 0.8)));
    const sw = wallIm.width / nv;
    for (const w of room.walls) {
      const p = toScreen(w.x, w.y);
      if (off(p.x, p.y)) continue;
      const v = hash2(w.x + 3, w.y + 9) % nv;
      list.push({ depth: w.x + w.y + 0.9, draw: (g) => g.drawImage(wallIm, v * sw, 0, sw, wallIm.height, p.x - 16, p.y - 24, 32, 40) });
    }
  }
  for (const pr of room.props) {
    if (pr.kind === "herb" && pr.taken) continue;
    if (pr.hidden) continue;
    let im = IMG.prop[pr.kind];
    if (!im) continue;
    if (pr.kind === "herb" && pr.wither >= 1) im = GRAY.herb;
    if (pr.kind === "smithy" && game && game.state.progress >= 2) im = GRAY.smithy;
    // WP-08 state props: the well runs low as the village withers, the fisher's hat floats only if he was left,
    // the mural tablets light up once the mural is whole
    if (pr.kind === "ms_well" && game && game.state.progress >= 2) im = IMG.prop.ms_well_low || im;
    if (pr.kind === "ms_hat_float" && !(game && game.state.river === "left")) continue;
    if (pr.kind === "ms_mural_off" && room.openGates) im = IMG.prop.ms_mural_on || im;
    const cx = pr.x + pr.fw / 2, cy = pr.y + pr.fh / 2;
    let sx = toScreen(cx, cy).x, sy, depth;
    if (pr.anchor === "front") {
      sy = toScreen(pr.x + pr.fw, pr.y + pr.fh).y + pr.dy;
      depth = pr.x + pr.fw + pr.y + pr.fh - 1.2;
    } else {
      sy = toScreen(cx, cy).y + 3;
      depth = cx + cy;
    }
    if (pr.kind === "arrowtrap") { sy = toScreen(cx, 0.95).y; depth = cx + 1; }
    // roots hanging from the ceiling drape over the face of a back-wall block
    if (pr.kind === "roots_hang" || pr.wall) { sy = toScreen(cx, cy).y + 14; depth = pr.x + pr.y + 0.95; }
    if (pr.decal) depth = -1000; // flat on the floor: under every person and prop
    if (["herb", "scroll", "bones", "shield"].includes(pr.kind)) depth -= 0.4;
    if (off(sx, sy)) continue;
    const x0 = Math.round(sx - im.width / 2), y0 = Math.round(sy - im.height);
    list.push({ depth, draw: (g) => g.drawImage(im, x0, y0) });
  }
  return list;
}
