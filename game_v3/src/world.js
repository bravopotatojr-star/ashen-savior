// Rooms, props, tiles, collision and room rendering.
import { N, T, IMG, toScreen, hash2, GRAY } from "./engine.js";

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
  pedestal: { fw: 1, fh: 1 }, arrowtrap: { fw: 1, fh: 1, noblock: true }, menhir: { fw: 1, fh: 1 }, reeds: { fw: 1, fh: 1 },
  rock: { fw: 1, fh: 1 }, haechi: { fw: 1, fh: 1 }, gwana: { fw: 2, fh: 2, anchor: "front" }, torchstand: { fw: 1, fh: 1 },
  herb: { fw: 1, fh: 1, noblock: true }, scroll: { fw: 1, fh: 1, noblock: true },
  bones: { fw: 1, fh: 1, noblock: true }, shield: { fw: 1, fh: 1, noblock: true },
};

const FULL = Array(N).fill(".".repeat(N));

// ----- room definitions -----
// map chars: '.' floor, ',' second floor, 'x' blocked, ' ' void
// exits: edge -> { to, span:[a,b] }   edges: ne (y=0), nw (x=0), se (x=N), sw (y=N)
export const ROOMS = {
  // ---- the start: a ritual ring of standing stones in an ash field ----
  v0: {
    name: "재의 제단", area: "village", floor: "dirt", floor2: "slab", bgm: "title", dark: 0.3, circle: [5, 5.5],
    map: [
      "..........", "..........", "....,,....", "...,,,,...", "..,,,,,,..",
      "..,,,,,,..", "..,,,,,,..", "...,,,,...", "....,,....", "..........",
    ],
    exits: { ne: { to: "p0" } },
    props: [["menhir", 2, 1], ["menhir", 7, 1], ["menhir", 0, 4], ["menhir", 9, 4], ["menhir", 1, 8], ["menhir", 8, 8],
      ["altar", 4, 5], ["brazier", 2, 6], ["brazier", 7, 6], ["bones", 6, 8], ["rubble", 4, 9]],
    lights: [[2.5, 6.5, 50], [7.5, 6.5, 50]],
  },
  p0: {
    name: "잿빛 들판", area: "village", floor: "grass", floor2: "dirt", bgm: "title",
    map: [
      "....,,....", "....,,....", "...,,,....", "...,,.....", "...,,,....",
      "....,,,...", ".....,,...", "....,,,...", "....,,....", "....,,....",
    ],
    exits: { sw: { to: "v0" }, ne: { to: "w0" } },
    props: [["tree_dead", 1, 1], ["tree_dead", 8, 3], ["rubble", 7, 7], ["grave", 1, 6], ["bush", 2, 3], ["bush", 8, 8], ["herb", 7, 1], ["bones", 2, 8]],
  },
  // ---- the river: someone is drowning ----
  w0: {
    name: "강가", area: "river", floor: "grass", floor2: "dirt", bgm: "forest",
    map: [
      "www,......", "www,......", "ww,,......", "ww,.......", "www,......",
      "www,......", "ww,,......", "ww,.......", "www,......", "www,......",
    ],
    exits: { sw: { to: "p0" }, ne: { to: "w1" }, se: { to: "w0", lost: true, lostEdge: "sw" } },
    props: [["reeds", 3, 0], ["reeds", 3, 8], ["tree_dead", 8, 1], ["bush", 7, 8], ["rubble", 8, 6], ["herb", 6, 2]],
  },
  w1: {
    name: "갈대밭", area: "river", floor: "grass", floor2: "dirt", bgm: "forest",
    map: [
      "ww,.......", "ww,.......", "www,......", "www,......", "ww,,......",
      "ww,.......", "ww,.......", "www,......", "www,......", "ww,.......",
    ],
    exits: { sw: { to: "w0" }, ne: { to: "v1" }, se: { to: "w0", lost: true, lostEdge: "sw" } },
    // WP-14 leftover (MS-11): reeds only along the water edge; the overturned cart with its spilled load is the
    // one cluster on dry ground
    props: [["reeds", 3, 1], ["reeds", 2, 5], ["reeds", 3, 8], ["bush", 9, 3], ["cart", 6, 4], ["crate", 8, 5], ["barrel", 6, 6], ["rubble", 7, 7]],
  },
  v1: {
    name: "마을 광장", area: "village", floor: "dirt", floor2: "cobble", bgm: "village",
    map: [
      "..........", "..........", "...,,,,...", "..,,,,,,..", "..,,,,,,..",
      "..,,,,,,..", "...,,,,...", "..........", ".,,.......", "..........",
    ],
    exits: { sw: { to: "w1" }, nw: { to: "v2" }, ne: { to: "v3" } },
    // WP-14 (D-09): the square is a stage built round the gallows on the screen's centre line; the houses frame it
    // left and right, the villagers stand facing it, the children's play ring (the old cart, a chalk ring of
    // cobbles) sits on the far side, looking back at it
    props: [["house_a", 0, 0], ["house_b", 7, 0], ["gallows", 4, 3], ["barrel", 3, 0], ["crate", 6, 0], ["cart", 0, 7],
      ["bush", 9, 9], ["rubble", 8, 7]],
  },
  v2: {
    name: "여관 거리", area: "village", floor: "dirt", floor2: "cobble", bgm: "village",
    map: [
      "..........", "..........", "..........", "..........", ",,,,,,,,,,",
      ",,,,,,,,,,", "..........", "..........", "..........", "..........",
    ],
    exits: { se: { to: "v1" } },
    props: [["inn", 0, 0], ["smithy", 6, 0], ["barrel", 4, 0], ["crate", 9, 3], ["house_b", 1, 7], ["tree_dead", 7, 8], ["bush", 9, 7]],
  },
  v3: {
    name: "갈림길", area: "village", floor: "grass", floor2: "dirt", bgm: "village",
    map: [
      "....,,....", "....,,....", "....,,....", "....,,....", ",,,,,,,,,,",
      ",,,,,,,,,,", "....,,....", "....,,....", "....,,....", "....,,....",
    ],
    exits: { sw: { to: "v1" }, nw: { to: "m0" }, ne: { to: "f0" }, se: { to: "ts" } },
    props: [["signpost", 6, 3], ["tree_dead", 1, 1], ["tree_dead", 8, 1], ["rock", 1, 8], ["bush", 8, 8],
      ["bush", 2, 2], ["rubble", 7, 7], ["grave", 2, 7], ["herb", 3, 8]],
  },
  // ---- dungeon 1: abandoned monastery ----
  m0: {
    name: "버려진 수도원", area: "mon", floor: "slab", wall: "wall_stone", walls: true, dark: 0.45, bgm: "dungeon",
    map: FULL, exits: { se: { to: "v3" }, nw: { to: "m1" } },
    props: [["pillar", 2, 2], ["pillar", 2, 7], ["pillar", 7, 2], ["pillar", 7, 7], ["altar", 4, 1], ["bones", 5, 6], ["brazier", 1, 3]],
    lights: [[1.5, 3.5, 50]],
  },
  // a narrow stone walkway winding over a dark pit; hidden launchers rise out of the pit at the end of
  // every straight stretch and rake it with arrows, so the shield is the only way across
  m1: {
    name: "화살 회랑", area: "mon", floor: "slab", wall: "wall_stone", dark: 0.4, bgm: "dungeon",
    map: [
      "          ", " .....    ", " .....    ", " .. ..    ", "... .. ...",
      "... .. ...", "    .. .. ", "    ..... ", "    ..... ", "          ",
    ],
    exits: { se: { to: "m0" }, nw: { to: "m2" } },
    props: [["bones", 8, 8], ["bones", 2, 1]],
    // launchers in the pit: x, y (centre), shooting direction, how far down its lane it wakes, kind
    // ("volley" rakes the whole width, "single" looses one aimed arrow)
    launchers: [[6.5, 5, 1, 0, 2.6, "volley"], [8, 9.5, 0, -1, 3.4, "single"], [5, 0.5, 0, 1, 9, "volley"]],
    // a plate of holes that spits arrows straight up on a beat: x0, y0, x1, y1
    floorTraps: [[5, 7, 7, 9]],
    // the giant arrow, fired from the pit across the last stretch: x, y, dir x, dir y
    giant: [3.5, 3.5, -1, 0],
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
    // WP-14: the angel stands on the centre line (x 4.5 = centred on the seam), the knight kneels under it
    props: [["angel", 4.5, 1], ["pillar", 2, 2], ["pillar", 7, 2], ["pillar", 2, 6], ["pillar", 7, 6], ["brazier", 1, 1], ["brazier", 8, 1]],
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
      ",,,....,,,", ",,......,,", ",........,", "..........", "..........",
      "..........", "..........", ",........,", ",,......,,", ",,,....,,,",
    ],
    // a narrow path slips away behind the hut, deeper into the woods (the white wolf's den)
    exits: { sw: { to: "f3" }, ne: { to: "f5" } },
    // WP-14: the hut sits on the centre line with a kiln on each side; the path to the den slips round it to the
    // gap behind. The owner keeps his door, the bear lies across the yard in front of him
    props: [["hut", 4, 1], ["kiln", 1, 1], ["kiln", 7, 1], ["pine", 0, 5], ["pine", 9, 5], ["pine", 0, 9], ["pine", 9, 9],
      ["crate", 3, 3], ["barrel", 6, 3], ["bones", 2, 7], ["bones", 7, 7]],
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
  // ---- dungeon 3: old king's tomb, buried whole under the hill; only the stair shows above ground ----
  ts: {
    name: "옛 왕의 무덤 입구", area: "tomb", floor: "grass", floor2: "dirt", bgm: "tomb", dark: 0.3,
    map: [
      "..........", "...xxxx...", "...x..x...", "...x..x...", "...x..x...",
      ",,,,,,....", "....,,....", "..........", "..........", "..........",
    ],
    // the stairway down: x0, y0, x1, y1 of the steps; walking into the dark top goes below
    stair: [4, 2, 6, 5],
    exits: { nw: { to: "v3" } },
    props: [["tree_dead", 1, 1], ["tree_dead", 8, 6], ["bush", 8, 2], ["bush", 1, 8], ["rubble", 7, 8], ["bones", 2, 3], ["herb", 6, 8]],
  },
  t0: {
    name: "지하 묘도", area: "tomb", floor: "crypt", wall: "wall_earth", walls: true, cave: true, dark: 0.62, bgm: "tomb",
    // the stair back up to the surface comes in at the left
    map: FULL, exits: { nw: { to: "ts", pos: { x: 5, y: 5.6 } }, se: { to: "t1" } },
    props: [["rock", 8, 2], ["rock", 2, 8], ["sarcophagus", 3, 7], ["bones", 6, 6], ["bones", 2, 2], ["rubble", 7, 8]],
    deco: [["torch", 2], ["torch", 7], ["roots", 4], ["roots", 9], ["roots", 1]],
    lights: [[2.5, 1.3, 58], [7.5, 1.3, 58], [0.6, 5, 64]], upstair: true,
  },
  t1: {
    name: "벽화의 방", area: "tomb", floor: "crypt", wall: "wall_earth", walls: true, cave: true, dark: 0.6, bgm: "tomb",
    map: FULL, exits: { nw: { to: "t0" }, sw: { to: "t2", gate: "mural" } },
    props: [["pedestal", 2, 2], ["pedestal", 4, 2], ["pedestal", 6, 2], ["pedestal", 8, 2], ["brazier", 1, 6], ["brazier", 8, 6]],
    deco: [["torch", 1], ["torch", 9], ["roots", 3], ["roots", 6]],
    lights: [[1.5, 6.5, 55], [8.5, 6.5, 55], [5.5, 6.2, 85], [1.5, 1.3, 50], [9.5, 1.3, 50]],
  },
  t2: {
    name: "마녀의 묘실", area: "tomb", floor: "crypt", wall: "wall_earth", walls: true, cave: true, dark: 0.6, bgm: "boss",
    map: FULL, exits: { ne: { to: "t1" }, se: { to: "t3" } },
    // WP-14: the sealed coffin on the centre line one row in from the door (so the way in stays open), a grave on
    // each side; the witch waits in front of it. Her torches burn sick green (D-07)
    props: [["campfire", 1, 8], ["sarcophagus", 4, 2], ["grave", 2, 2], ["grave", 7, 2], ["grave", 8, 8], ["rock", 2, 5], ["rock", 7, 5],
      ["bones", 6, 7], ["herb", 3, 8], ["bones", 3, 6]],
    deco: [["torch", 1], ["torch", 8], ["roots", 3], ["roots", 6]],
    lights: [[1.5, 1.3, 55, [150, 230, 100]], [8.5, 1.3, 55, [150, 230, 100]]], fire: [1, 8], boss: "witch",
  },
  // WP-14 (D-08): the mirror of the ash altar (v0): the same ring of stones round the same altar on the same
  // centre line, so the end frames like the start. Pillars stand where the menhirs stood
  t3: {
    name: "의식장", area: "tomb", floor: "tomb", floor2: "slab", wall: "wall_earth", walls: true, cave: true, dark: 0.5, bgm: "boss",
    map: [
      "..........", "..........", "....,,....", "...,,,,...", "..,,,,,,..",
      "..,,,,,,..", "..,,,,,,..", "...,,,,...", "....,,....", "..........",
    ],
    exits: { nw: { to: "t2" } },
    props: [["pillar", 2, 1], ["pillar", 7, 1], ["pillar", 1, 3], ["pillar", 8, 3], ["pillar", 1, 8], ["pillar", 8, 8],
      ["altar", 4, 5], ["brazier", 2, 6], ["brazier", 7, 6]],
    deco: [["roots", 1], ["roots", 4], ["roots", 8]],
    lights: [[2.5, 6.5, 50], [7.5, 6.5, 50]], boss: "leader", ritual: true,
  },
  // ---- after the white wolf: a gate of light to Joseon-era Gwanghwamun ----
  // gate on its stone platform (rows 0-4), the stone terrace (woldae) in front, then the packed-earth avenue
  // of the six ministries with government-office compounds on both sides
  gw: {
    name: "광화문 앞", area: "seoul", floor: "dirt", floor2: "slab", bgm: "village",
    map: [
      "xxxxxxxxxx", "xxxxxxxxxx", "xxxxxxxxxx", "xxxxxxxxxx", "xxxxxxxxxx",
      "..,,,,,,..", "..,,,,,,..", "..........", "..........", "..........",
    ],
    exits: {},
    props: [["haechi", 1, 6], ["haechi", 8, 6, { flip: true }], ["gwana", 0, 8], ["gwana", 8, 8, { flip: true }], ["torchstand", 2, 7], ["torchstand", 7, 7]],
    gate: true,
  },
};
function forestRoom(name, exits, from, to, seed) {
  // pines all around the border, gaps at every exit; a few inner trees
  const props = [];
  const gap = (edge, i) => exits[edge] && i >= 4 && i <= 5;
  for (let i = 0; i < N; i += 1) {
    if (!gap("ne", i) && (i % 2 === 0)) props.push(["pine", i, 0]);
    if (!gap("nw", i) && (i % 2 === 1) && i > 0) props.push(["pine", 0, i]);
    if (!gap("se", i) && (i % 2 === 1) && i < N - 1) props.push(["pine", N - 1, i]);
    if (!gap("sw", i) && (i % 2 === 0) && i > 0) props.push(["pine", i, N - 1]);
  }
  const inner = [[3, 3], [6, 6], [3, 6], [6, 3], [2, 5], [7, 4]];
  for (let k = 0; k < 2; k++) {
    const p = inner[(seed + k * 3) % inner.length];
    props.push([k ? "bush" : "tree_dead", p[0], p[1]]);
  }
  return {
    name, area: "forest", floor: "forest", floor2: "grass", bgm: "forest", dark: 0.3,
    map: FULL.map((r, j) => r.split("").map((c, i) => (hash2(i + seed, j) % 7 === 0 ? "," : ".")).join("")),
    exits, props, maze: { from, to },
  };
}

// edge geometry
export const EDGE = {
  ne: { opp: "sw" }, sw: { opp: "ne" }, nw: { opp: "se" }, se: { opp: "nw" },
};
export const EXIT_SPAN = [4, 6];

// ----- runtime room -----
export function buildRoom(id, state) {
  const def = ROOMS[id];
  const room = { id, def, blocked: [], props: [], walls: [], withered: state.withered[id] || (state.withered[id] = {}) };
  for (let j = 0; j < N; j++) {
    room.blocked.push([]);
    for (let i = 0; i < N; i++) {
      const c = def.map[j][i];
      room.blocked[j].push(c === "x" || c === " " || c === "w");
    }
  }
  if (def.walls) {
    for (let k = 0; k < N; k++) {
      // back edges: y=0 row (ne) and x=0 column (nw); leave exit gaps
      const neGap = def.exits.ne && k >= EXIT_SPAN[0] && k < EXIT_SPAN[1];
      const nwGap = def.exits.nw && k >= EXIT_SPAN[0] && k < EXIT_SPAN[1];
      if (!neGap) { room.walls.push({ x: k, y: 0 }); room.blocked[0][k] = true; }
      if (!nwGap && k > 0) { room.walls.push({ x: 0, y: k }); room.blocked[k][0] = true; }
    }
  }
  for (const [kind, x, y, opt] of def.props) {
    const pd = PROPDEF[kind] || { fw: 1, fh: 1 };
    const p = { kind, x, y, fw: pd.fw, fh: pd.fh, anchor: pd.anchor || "center", dy: pd.dy || 0, noblock: pd.noblock, ...(opt || {}) };
    if (kind === "herb") {
      const key = `${x},${y}`;
      p.herbKey = key;
      p.taken = !!(state.herbs[id] && state.herbs[id][key]);
      p.wither = 0;
    }
    room.props.push(p);
    if (!p.noblock) {
      // (WP-14: a prop may sit on a half tile to stand on the centre line; it blocks every tile it overlaps)
      for (let j = Math.floor(y); j < Math.ceil(y + p.fh); j++) for (let i = Math.floor(x); i < Math.ceil(x + p.fw); i++) if (j < N && i < N) room.blocked[j][i] = true;
    }
  }
  return room;
}

export function isBlocked(room, wx, wy) {
  const i = Math.floor(wx), j = Math.floor(wy);
  if (i < 0 || j < 0 || i >= N || j >= N) return true;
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
  const ex = room.def.exits;
  const inSpan = (v) => v >= EXIT_SPAN[0] && v <= EXIT_SPAN[1];
  if (ex.ne && y < 0.35 && inSpan(x)) return "ne";
  if (ex.sw && y > N - 0.35 && inSpan(x)) return "sw";
  if (ex.nw && x < 0.35 && inSpan(y)) return "nw";
  if (ex.se && x > N - 0.35 && inSpan(y)) return "se";
  return null;
}

// the edge tiles of exits are not blocked by bounds: allow walking into them
export function exitAllowsMove(room, x, y) {
  const ex = room.def.exits;
  const inSpan = (v) => v >= EXIT_SPAN[0] + 0.25 && v <= EXIT_SPAN[1] - 0.25;
  if (ex.ne && y < 0.5 && inSpan(x)) return true;
  if (ex.sw && y > N - 0.5 && inSpan(x)) return true;
  if (ex.nw && x < 0.5 && inSpan(y)) return true;
  if (ex.se && x > N - 0.5 && inSpan(y)) return true;
  return false;
}

export function arrivalPoint(edge) {
  const mid = (EXIT_SPAN[0] + EXIT_SPAN[1]) / 2;
  switch (edge) {
    case "ne": return { x: mid, y: 0.7 };
    case "sw": return { x: mid, y: N - 0.7 };
    case "nw": return { x: 0.7, y: mid };
    case "se": return { x: N - 0.7, y: mid };
  }
  return { x: 5, y: 5 };
}

// ----- drawing (top-down) -----
const FLOOR_TINT = { crypt: "rgba(14,8,4,0.3)", slab: "rgba(20,24,34,0.42)", tomb: "rgba(26,16,8,0.38)", forest: "rgba(8,14,6,0.25)", cobble: "rgba(16,14,12,0.2)" };
export function drawFloor(g, room, t) {
  const def = room.def;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const c = def.map[j][i];
      const p = toScreen(i, j);
      if (c === " ") {
        // the pit: the stone side of the walkway shows where floor is right above
        if (j > 0 && def.map[j - 1][i] !== " ") { g.fillStyle = "#2a2320"; g.fillRect(p.x, p.y, T, 9); g.fillStyle = "#1a1412"; g.fillRect(p.x, p.y + 9, T, 4); }
        continue;
      }
      if (c === "w") { drawWater(g, p, i, j, def, t); continue; }
      const name = c === "," && def.floor2 ? def.floor2 : def.floor;
      const im = IMG.tile[name];
      // 48px textures cover 2x2 tiles; pick the quadrant by position so it stays seamless
      if (im) g.drawImage(im, (i % 2) * T, (j % 2) * T, T, T, p.x, p.y, T, T);
      if (FLOOR_TINT[name]) { g.fillStyle = FLOOR_TINT[name]; g.fillRect(p.x, p.y, T, T); }
      // bright meadow grass would glow like lit squares under the pines: shade it into the forest floor
      if (name === "grass" && def.area === "forest") { g.fillStyle = "rgba(14,22,10,0.5)"; g.fillRect(p.x, p.y, T, T); }
      if (room.withered[`${i},${j}`]) {
        // withered ground: drained of colour, gone the grey-brown of ash
        g.fillStyle = "rgba(92,80,66,0.55)"; g.fillRect(p.x, p.y, T, T);
        if (hash2(i, j) % 3 === 0) { g.fillStyle = "rgba(40,30,24,0.6)"; g.fillRect(p.x + (hash2(i, j) % 18) + 2, p.y + (hash2(j, i) % 18) + 3, 3, 1); }
      }
    }
  }
  // soft seams where the two floor kinds meet
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (def.map[j][i] !== "," || !def.floor2) continue;
    const p = toScreen(i, j);
    g.fillStyle = "rgba(0,0,0,0.12)";
    if (j > 0 && def.map[j - 1][i] !== ",") g.fillRect(p.x, p.y, T, 1);
    if (i > 0 && def.map[j][i - 1] !== ",") g.fillRect(p.x, p.y, 1, T);
  }
  for (const edge of Object.keys(def.exits)) drawExitMarker(g, edge, t, def.exits[edge], room);
}

function drawExitMarker(g, edge, t, ex, room) {
  const mid = (EXIT_SPAN[0] + EXIT_SPAN[1]) / 2;
  const pos = { ne: [mid, 0.3], sw: [mid, N - 0.3], nw: [0.3, mid], se: [N - 0.3, mid] }[edge];
  const dir = { ne: [0, -1], sw: [0, 1], nw: [-1, 0], se: [1, 0] }[edge];
  const p = toScreen(pos[0], pos[1]);
  const a = 0.3 + 0.2 * Math.sin(t * 3);
  g.fillStyle = ex.gate && !room.openGates ? `rgba(140,60,50,${a})` : `rgba(235,215,175,${a})`;
  for (let k = -3; k <= 3; k++) {
    const off = 3 - Math.abs(k);
    g.fillRect(Math.round(p.x + dir[0] * off - dir[1] * k), Math.round(p.y + dir[1] * off + dir[0] * k), 1, 1);
  }
}

// returns drawables {depth, draw(g)} for walls and props; depth = feet y (top-down)
export function roomDrawables(room, game) {
  const list = [];
  const wallIm = room.def.wall && IMG.tile[room.def.wall];
  for (const w of room.walls) {
    const p = toScreen(w.x, w.y);
    list.push({
      depth: w.y + 0.99, draw: (g) => {
        if (w.y === 0) {
          // the back wall: a brick face with a dark cap
          if (wallIm) g.drawImage(wallIm, (w.x % 2) * T, 0, T, T, p.x, p.y, T, T);
          g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(p.x, p.y + T - 3, T, 3);
          g.fillStyle = "#16110f"; g.fillRect(p.x, p.y, T, 4);
        } else {
          // the side wall seen from above: a dark stone top
          if (wallIm) g.drawImage(wallIm, 0, (w.y % 2) * T, T, T, p.x, p.y, T, T);
          g.fillStyle = "rgba(14,10,9,0.62)"; g.fillRect(p.x, p.y, T, T);
          g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(p.x + T - 3, p.y, 3, T);
        }
      },
    });
  }
  // things on the back wall: torches in iron brackets, roots hanging out of the earth
  for (const [kind, x] of room.def.deco || []) {
    const im = IMG.prop[kind];
    if (!im) continue;
    const p = toScreen(x + 0.5, 0);
    list.push({ depth: 1.0, draw: (g) => g.drawImage(im, Math.round(p.x - im.width / 2), kind === "torch" ? 1 : 0) });
  }
  for (const pr of room.props) {
    if (pr.kind === "herb" && pr.taken) continue;
    if (pr.hidden) continue;
    let im = IMG.prop[pr.kind];
    if (pr.kind === "arrowtrap") {
      const p = toScreen(pr.x + 0.5, 0);
      list.push({ depth: 1, draw: (g) => { g.fillStyle = "#0c0807"; g.fillRect(Math.round(p.x) - 2, p.y + 10, 4, 9); g.fillStyle = "#3a2a22"; g.fillRect(Math.round(p.x) - 3, p.y + 9, 6, 1); } });
      continue;
    }
    if (!im) continue;
    if (pr.kind === "herb" && pr.wither >= 1) im = GRAY.herb;
    if (pr.kind === "smithy" && game && game.state.progress >= 2) im = GRAY.smithy;
    const cx = pr.x + pr.fw / 2;
    const bottom = pr.y + pr.fh;
    const sx = toScreen(cx, 0).x;
    // big props stand on the bottom edge of their footprint; small ones a little above it
    const sy = toScreen(0, pr.anchor === "front" ? bottom : bottom - 0.2).y + (pr.anchor === "front" ? 2 : 0);
    let depth = bottom - (pr.anchor === "front" ? 0.05 : 0.2);
    if (["herb", "scroll", "bones", "shield"].includes(pr.kind)) depth -= 0.6;
    const x0 = Math.round(sx - im.width / 2), y0 = Math.round(sy - im.height);
    list.push({ depth, draw: (g) => { g.fillStyle = "rgba(8,5,4,0.3)"; g.beginPath(); g.ellipse(Math.round(sx), sy - 1, im.width * 0.42, 3, 0, 0, Math.PI * 2); g.fill(); if (pr.flip) { g.save(); g.translate(x0 + im.width, y0); g.scale(-1, 1); g.drawImage(im, 0, 0); g.restore(); } else g.drawImage(im, x0, y0); } });
  }
  return list;
}

// running water: the texture slides downstream, with a dark lip where it meets the bank
let waterPat = null;
function drawWater(g, p, i, j, def, t) {
  const im = IMG.tile.water;
  if (!im) return;
  if (!waterPat) waterPat = g.createPattern(im, "repeat");
  const off = Math.floor(t * 14) % 48;
  g.save();
  g.translate(0, off);
  g.fillStyle = waterPat;
  g.fillRect(p.x, p.y - off, T, T);
  g.restore();
  g.fillStyle = "rgba(10,18,26,0.25)"; g.fillRect(p.x, p.y, T, T);
  const land = (a, b) => a >= 0 && b >= 0 && a < N && b < N && def.map[b][a] !== "w";
  g.fillStyle = "rgba(4,8,10,0.55)";
  if (land(i + 1, j)) g.fillRect(p.x + T - 2, p.y, 2, T);
  if (land(i - 1, j)) g.fillRect(p.x, p.y, 2, T);
  g.fillStyle = "rgba(200,220,220,0.35)";
  if (land(i + 1, j) && Math.sin(t * 3 + j) > 0.2) g.fillRect(p.x + T - 4, p.y + ((j * 7 + Math.floor(t * 6)) % 20), 1, 3);
}
