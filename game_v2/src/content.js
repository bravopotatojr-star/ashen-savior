// Story content on the open map: who stands where, what they say, encounters, puzzles and endings.
import { THREE, R, sfx, playBgm, input, smooth, distToPath, basic, LAYERS } from "./core.js";
import { W, COL, SPOT, HALL, HUT, WOLF_PATH, WOLF_DEN, TRAIL, FALSE_TRAILS, ARENAS, FORD, PLAZA, ground, waterY, areaAt, witherAt, place, addBox } from "./world.js";
import { makeEnemy, makeNpc, makeRig, removeRig, shoot, popClone } from "./actors.js";
import { PROPS } from "./models.js";
import * as CM from "./cheolmissile.js"; // the summon hint tail (DESIGN_ADD 5.5)

const CULTISTS = ["raider", "gate", "owner", "guard"];
export const anySpared = (st) => CULTISTS.some((k) => ["spared", "freed", "captured"].includes(st.cult[k]));
const KNEEL_LINE = {
  raider: ["교단원: 크윽… 재의 제단에서… 일어난 자를…", "교단원: …믿지… 마라…"],
  gate: ["문지기 기사: …그분이 말씀하신 자가…", "문지기 기사: …너였나."],
  owner: ["짐승지기: 그만…! 이 아이만은… 제발.", "짐승지기: 이 아이는 아무 죄도 없어…"],
  guard: ["무덤의 마녀: 크흐… 이 늙은 뼈도… 여기까지인가.", "무덤의 마녀: …우두머리님께는… 가지 마라. 그 아이는… 마지막 빛이란다…"],
};
const STICK = { gs: "커다란 막대기", mace: "울퉁불퉁한 몽둥이" };
const FATE_ASK = {
  raider: "교단원이 무릎을 꿇고 고개를 떨군다. …어떻게 할까?",
  gate: "문지기 기사가 무릎을 꿇었다. 더는 싸울 뜻이 없다. …어떻게 할까?",
  owner: "짐승지기가 쓰러진 곰 곁에 무릎을 꿇고 떨고 있다. …어떻게 할까?",
  guard: "무덤의 마녀가 지팡이를 놓치고 무릎을 꿇었다. 해골들이 재가 되어 무너진다. …어떻게 할까?",
};
// sparing pays in truth rather than strength: each one left alive lets slip a piece of it
const SPARE_LINE = {
  raider: ["검을 거두었다.", "교단원: …왜 살려 주지? 그 검을 든 자가…", "교단원: 우리 교단은 그 검을 '시드는 칼'이라 부른다. 그것이 지나간 자리엔 풀 한 포기 안 남지."],
  gate: ["검을 거두었다.", "문지기 기사: …어리석군. 그래도… 고맙다.", "문지기 기사: 그 칼날의 붉은 금… 나는 전에 본 적이 있다. 수도원 벽화 속, 뿔 달린 자의 손에서."],
  owner: ["검을 거두었다.", "짐승지기: …고마워. 고마워…", "짐승지기: 이 아이가 처음으로 겁에 질려 울었던 날… 네가 재의 제단에서 깨어난 날이었어."],
  guard: ["검을 거두었다.", "무덤의 마녀: …살려 두겠다고? 흐흐… 별난 괴물이로구나.", "무덤의 마녀: 이 늙은 눈엔 보인단다. 네 그림자에 앉아 있는 그것이.", "무덤의 마녀: 우두머리님은 너를 죽이려는 게 아니야. 잠재우려는 거지. 그 차이를 알아 둬라."],
};
const SPARED_ECHO = {
  raider: "네가 살려 보낸 습격자가 피를 토하며 여기까지 와서 전했다. 네가 오고 있다고.",
  gate: "문지기 기사는 끝내 수도원 문을 지켰다. …너를 지나 보낸 걸 후회하면서.",
  owner: "짐승지기는 곰을 데리고 숲 깊이 숨었다. 네가 지나간 길을 피해서.",
  guard: "무덤의 마녀가 말하더군. 네 그림자 속에 아직 사람이 남아 있다고.",
};
const MURAL_PIECE = ["검을 든 검은 형상이 걷는다", "그 발밑의 땅이 시든다", "하늘에서 빛이 내려온다", "빛이 검은 형상을 땅 아래로 누른다"];
const spareCount = (st) => CULTISTS.filter((k) => ["spared", "freed", "captured"].includes(st.cult[k])).length;
const killCount = (st) => CULTISTS.filter((k) => ["dead", "hanged"].includes(st.cult[k])).length;
// stuck in the ash just north of the altar slab, on the way out of the stone ring
const SWORD_AT = { x: 1.2, z: 119.6 };
// the fisherman drowning just east of the ford, between the ruins and the village
const FISHER_AT = { x: 5.4, z: 85.6 };
// undecided, and not an old save that is already past the river
const riverPending = (st) => st.river == null && !st.flags.raidSeen && st.cult.raider === null && !st.flags.riverPast;
// the witch's hall (the room past the mural door); a green ward seals the way on to the ritual room until she kneels
const WITCH_ARENA = { x: 140, z: 97, r: 10 };
export const AREA_NAME = { ruins: "재의 제단", village: "잿빛 마을", field: "들판", mon: "무너진 수도원 성당", forest: "숯 굽는 숲", tomb: "땅속 옛 왕의 무덤", plaza: "광화문 앞" };
export const AREA_BGM = { ruins: "village", village: "village", field: "village", mon: "dungeon", forest: "forest", tomb: "tomb", plaza: "title" };

export function controlsHint() {
  // UI-CH D-160 1.4: one line per device, by the last-used device
  const d = input.last;
  return (d === "touch" ? "왼쪽 스틱 이동 · 오른쪽 화면 끌어 시점 · 공격 · 구르기 · 조사 · ◎ 대상 고정 · ≡ 메뉴"
    : d === "pad" ? "왼스틱 이동 · 오른스틱 시점 · A 공격 · B 구르기 · X 조사 · LB/RB 대상 고정 · Start 메뉴"
    : "WASD 이동 · 마우스 시점 · 클릭/J/Space 공격 · 우클릭/K/Shift 구르기 · E 조사 · Q/F/휠클릭 대상 고정 · Esc 메뉴 · M 배경음악") + CM.hintTail(window.__game);
}

// ---------------- roaming enemy groups ----------------
const GROUPS = [
  { id: "m0", area: "mon", c: [-110, -55], list: [["bandit", -106, -50], ["bandit", -115, -60], ["bandit", -103, -62]] },
  { id: "m2", area: "mon", c: [-110, -102], list: [["dog", -118, -98, { cower: true }], ["dog", -101, -106, { cower: true }]] },
  { id: "f0", area: "forest", c: [74, -66], list: [["bandit", 76, -63], ["bandit", 74, -70]] },
  { id: "f1", area: "forest", c: [84, -78], list: [["dog", 84, -77]] },
  // the bandit chief with the double-bladed axe holds this stretch of the trail (an encounter of its own)
  { id: "f2", area: "forest", c: [84, -97], list: [["dog", 86, -103]] },
  { id: "f3", area: "forest", c: [104, -113], list: [["dog", 100, -112], ["bandit", 108, -113]] },
  { id: "t0", area: "tomb", c: [115, 67], list: [["xbow", 123, 60], ["xbow", 124, 74], ["bandit", 112, 66]] },
  // the witch's dead sleep in the mural room floor and climb out when the hero comes near
  { id: "t2", area: "tomb", c: [140, 67], list: [["skeleton", 136, 76.5, { state: "dormant", intangible: true, yaw: Math.PI }], ["skeleton", 147, 57.5, { state: "dormant", intangible: true, look: "skeleton_helm" }]] },
  { id: "r1", area: "field", c: [-48, -32], list: [["bandit", -45, -30], ["bandit", -51, -34]] },
  { id: "r2", area: "field", c: [42, 12], list: [["dog", 40, 10], ["dog", 45, 14]] },
  { id: "r3", area: "field", c: [64, 30], list: [["bandit", 60, 30], ["xbow", 68, 26]] },
  { id: "r4", area: "field", c: [-38, 110], list: [["dog", -36, 108], ["dog", -41, 112]] },
];

// ---------------- setup ----------------
const objs = () => C.objs;
const C = { objs: [], npcs: [], villageBuilt: false, trapT: 0, lostCool: 0, gateMsg: 0, msgCool: 0, inVillage: null };

function obj(x, z, act, o = {}) { const t = { kind: "obj", x, z, r: 2.0, act, label: "조사", ...o }; C.objs.push(t); return t; }
const noteProps = {};
function note(x, z, key, lines) {
  const p = noteProps[key] || (noteProps[key] = place("scroll", x, z, Math.random() * 3));
  return obj(x, z, async (game, o) => { sfx("pickup", 0.7); game.state.notes[key] = true; await game.say(lines); }, { r: 1.8, label: "읽는다", obj: p.obj });
}

export function setup(game) {
  const st = game.state;
  C.objs = [];
  for (const n of C.npcs) removeRig(n);
  C.npcs = [];
  C.villageBuilt = false;
  game.npcs = C.npcs;
  game.objs = C.objs;
  // campfires
  obj(70, -63, campfire, { r: 2.6, label: "쉰다", area: "forest" });
  obj(-104, -103, campfire, { r: 2.6, label: "쉰다", area: "mon" });
  obj(134.5, 58.5, campfire, { r: 2.6, label: "쉰다", area: "tomb" });
  // signpost
  obj(3, -13, (g) => g.say(["이정표가 서 있다.", "북서 — 버려진 수도원", "북동 — 숯 굽는 숲", "동쪽 — 옛 왕의 무덤", "남쪽 — 마을"]), { r: 2.4, label: "읽는다" });
  if (st.loop > 0) obj(-2.2, 124.2, (g) => g.say(["제단 모서리에 손톱으로 긁은 자국이 있다.", `세어 보니… ${st.loop}개.`]), { r: 2.0 });
  // notes
  note(-118, -107, "m2", ["찢어진 쪽지가 떨어져 있다.", "「…대마왕… …깨워야 한다.」", "「서둘러라. 그분께서 길을 아신다.」", "나머지는 찢겨 나가 읽을 수 없다."]);
  note(107, -108.5, "f3", ["나무 둥치에 낡은 쪽지가 못 박혀 있다.", "「숲 깊은 곳, 흰 전설의 늑대가 산다.」", "「숯쟁이 오두막 뒤 좁은 길로는 절대 들어가지 마라.」"]);
  note(128, -131.5, "f4", ["숯쟁이의 수첩이다.", "「그것이 다시 걷는다.」", "「우리는 그것을 막아야 한다.」", "「재의 제단에서 깨어난 자를 따르지 마라. 그자가 지나간 곳은 시든다.」"]);
  note(147, 107.5, "t2", ["봉인된 두루마리다. 글씨가 또렷하다.", "「빛의 수호자를 다시 깨워라.」", "「오직 사자만이 의식을 마칠 수 있다.」", "「사자를 지켜라. 무슨 일이 있어도.」"]);
  // the greatsword in the ash, on the way out of the ruins
  if (!C.sword) C.sword = place("cursedsword", SWORD_AT.x, SWORD_AT.z, 0.5);
  C.sword.obj.visible = !st.weapon;
  if (!st.weapon) obj(SWORD_AT.x, SWORD_AT.z, pickSword, { r: 2.2, label: "뽑는다" });
  // the fisherman drowning by the ford (a save already past the river skips him)
  C.runner = null;
  if (riverPending(st) && game.player && Math.hypot(game.player.x - SPOT.start.x, game.player.z - SPOT.start.z) > 45) st.flags.riverPast = true;
  buildDrowner(riverPending(st));
  if (riverPending(st)) obj(FISHER_AT.x, FISHER_AT.z, rescueFisher, { r: 5.6, label: "손을 뻗는다" });
  // the shield in the arrow corridor
  if (!C.shield) { C.shield = place("bigshield", -110.6, -71.2, -Math.PI / 2); }
  C.shield.obj.visible = true;
  C.shield.obj.position.set(-110.6, ground(-110.6, -71.2), -71.2);
  C.shieldObj = obj(-110.6, -71.2, pickShield, { r: 2.0, label: "든다", shield: true });
  // mural pedestals
  for (let i = 0; i < 4; i++) obj(144, 59 + i * 5.5, (g) => turnPedestal(g, i), { r: 2.2, label: "돌린다", pedestal: i });
  // herbs
  W.herbs.forEach((h) => {
    h.taken = !!st.herbs[h.i]; h.wither = 0; h.obj.visible = !h.taken; tintHerb(h);
    obj(h.x, h.z, (g) => pickHerb(g, h), { r: 1.6, label: "뜯는다", herb: h });
  });
  buildWard();
  // the ring of light on the plaza that leads back to the wolf den
  obj(PLAZA.x, PLAZA.z + 67, (g) => leavePlaza(g), { r: 2.6, label: "돌아간다" });
  // dead messenger (ending A)
  C.groupsLive = {};
  game.encounter = null;
  syncWorld(game, true);
  updateMural(game);
}

function buildVillage(game) {
  const st = game.state;
  for (const n of C.npcs) removeRig(n);
  C.npcs.length = 0;
  const raid = st.cult.raider === null;
  const N = (look, x, z, talk, o = {}) => { const n = makeNpc(look, x, z, { talk, cower: raid, ...o }); C.npcs.push(n); return n; };
  // WP-22 lane 2 (D-09): the villagers stand on the square facing the gallows, the children play by the swing across the road
  N("elder", 3, 46, talkElder, { name: "촌장", yaw: Math.PI / 2 });
  N("villager_f", 4, 42.5, talkVillagerF, { yaw: 0.96 });
  N("villager_m", 4, 49.5, talkVillagerM, { yaw: 2.18 });
  if (st.river === "saved") N("fisher", 1.5, 40.5, talkFisher, { name: "어부", yaw: 0.88 });
  if (st.progress < 2) {
    N("kid_boy", -12.5, 43.5, talkKidBoy, { wander: 1.6 });
    N("kid_girl", -12.5, 48.5, talkKidGirl, { wander: 1.6 });
  }
  if (st.cult.raider === "captured") N("cultist", 6.6, 46, talkPrisoner, { noTurn: true, kneel: true, yaw: -Math.PI / 2, cower: false });
  N("innkeeper", -24.6, 41.5, talkInn, { yaw: Math.PI / 2, cower: false });
  if (st.progress < 2) N("smith", -26.5, 23.5, talkSmith, { yaw: -Math.PI / 2, cower: false });
  N("kid_girl", -21, 46, async (g) => g.say("…!"), { hideTo: { x: -26.3, z: 40 }, cower: false });
  C.coldForge = st.progress >= 2;
  const coals = W.props.smithy.obj.userData.coals;
  if (coals) coals.material.emissiveIntensity = st.progress >= 2 ? 0 : st.progress >= 1 ? 0.35 : 1.0;
  if (st.progress >= 2 && !C.objs.some((o) => o.forge)) obj(-28.2, 21.8, (g) => g.say(["화로가 차갑게 식어 있다.", "대장장이는 보이지 않는다."]), { forge: true, r: 2.4 });
  C.villageBuilt = true;
  C.villageKey = villageKey(st);
}
const villageKey = (st) => `${st.progress}|${st.cult.raider}|${st.lv >= 3}|${st.river}`;

// world props that follow the story state
function syncWorld(game, instant) {
  const st = game.state;
  const setGate = (p, open) => {
    if (!p) return;
    p.obj.visible = !open;
    for (const c of p.colliders) { if (c.on !== undefined) c.on = !open; else c.r = open ? 0 : (c.r0 ??= c.r); }
  };
  // the forest gate: only the door colliders (the first five) close the way; the posts always stand
  const fg = W.props.forestLog, fgOpen = !!st.flags.forestOpen || st.progress >= 2;
  fg.colliders.forEach((c, i) => { c.r0 ??= c.r; if (i < 5) c.r = fgOpen ? 0 : c.r0; });
  fg.obj.userData.open = fgOpen;
  if (instant) { fg.obj.userData.k = fgOpen ? 1 : 0; poseGate(fg.obj); }
  for (const c of W.props.tombRubble.colliders) c.r0 ??= c.r;
  setGate(W.props.tombRubble, st.progress >= 2);
  if (C.ward) { const on = st.cult.guard === null; C.ward.box.on = on; C.ward.mesh.visible = on; }
  const door = W.props.door;
  door.colliders[0].on = !st.flags.mural;
  if (instant) door.obj.position.y = ground(140, 80) - (st.flags.mural ? 5.2 : 0);
}

// ---------------- encounters ----------------
function startEncounter(game, id) {
  const st = game.state;
  const enc = { id, enemies: [], lockMsg: "물러설 수 없다.", lockAll: false };
  const E = (t, x, z, o = {}) => { const e = makeEnemy(t, x, z, { useArena: true, ...o }); game.enemies.push(e); enc.enemies.push(e); return e; };
  if (id === "raid") {
    E("cultist", 2, 38, { cultist: "raider", hp: 6, yaw: Math.PI });
    E("bandit", -6, 44); E("bandit", 10, 36);
    enc.arena = { x: 0, z: 40, r: 30 }; enc.lockAll = true; enc.lockMsg = "마을 사람들을 두고 갈 수는 없다.";
  } else if (id === "gate") {
    E("gateknight", -110, -128, { cultist: "gate", shieldHp: 10, frozen: true, yaw: 0 });
    // two cult spearmen guard their master
    E("spearman", -116, -127, { frozen: true, yaw: 0 }); E("spearman", -104, -127, { frozen: true, yaw: 0 });
    enc.arena = ARENAS.mon;
  } else if (id === "bear") {
    const owner = makeNpc("owner", 129, -131, { owner: true, cower: false, noTalk: true });
    C.npcs.push(owner); enc.owner = owner;
    E("bear", 121, -121, { frozen: true });
    enc.arena = ARENAS.forest;
  } else if (id === "axe") {
    E("axechief", 84, -99, { frozen: true, yaw: Math.PI });
    enc.arena = { x: 84, z: -97, r: 11 }; enc.lockMsg = "도끼 든 사내가 길을 막고 있다.";
  } else if (id === "wolf") {
    E("wolf", WOLF_DEN.x + 1, WOLF_DEN.z - 3, { frozen: true, yaw: Math.PI * 0.9 });
    enc.arena = { x: WOLF_DEN.x, z: WOLF_DEN.z, r: WOLF_DEN.r }; enc.lockMsg = "흰 늑대가 길을 막고 있다.";
  } else if (id === "witch") {
    const w = E("witch", 140, 103, { cultist: "guard", frozen: true, yaw: Math.PI });
    w.force = "summon"; // she opens by raising her dead
    enc.arena = WITCH_ARENA; enc.lockMsg = "연둣빛 저주가 길을 막는다.";
  } else if (id === "leader") {
    E("leader", 115, 91, { frozen: true, yaw: 0 });
    enc.arena = ARENAS.tomb;
  }
  game.encounter = enc;
  if (enc.arena) { COL.arena = enc.arena; game.showArena(enc.arena); }
  return enc;
}
export function endEncounter(game, keepEnemies) {
  const enc = game.encounter;
  if (!enc) return;
  COL.arena = null;
  game.showArena(null);
  if (!keepEnemies) {
    for (const e of enc.enemies) { removeRig(e); e.dead = true; }
    game.enemies = game.enemies.filter((e) => !enc.enemies.includes(e));
    if (enc.owner) { removeRig(enc.owner); C.npcs.splice(C.npcs.indexOf(enc.owner), 1); }
  }
  game.encounter = null;
}
const isActive = (e) => !e.dead && !["kneel", "down", "dying"].includes(e.state);

async function runEncounterIntro(game, id) {
  const boss = () => game.encounter && game.encounter.enemies.find((e) => e.boss);
  if (id === "raid") {
    if (!game.state.flags.raidSeen) {
      game.state.flags.raidSeen = true;
      await game.say(game.state.river === "saved"
        ? ["어부: 저분이오! 강에서 날 건져 준 분이!", "마을 사람: 구세주님이시오? 교단 놈들이 또 왔소! 제발 도와주시오!"]
        : ["마을 사람: 교단이다! 교단 놈들이 또 왔어!", "마을 사람: 거기… 처음 보는 사람! 누군지 몰라도 도와주시오!"]);
    }
  } else if (id === "gate") {
    await game.bossIntro(boss(), "교단의 첫 번째 검");
    await game.say(["문지기 기사: …돌아가라.", "문지기 기사: 이 너머는 그분의 것이다. 너 같은 자가 발 들일 곳이 아니다."]);
    for (const e of game.encounter.enemies) { e.frozen = false; e.provoked = true; }
  } else if (id === "bear") {
    await game.bossIntro(boss(), "짐승지기가 기른 아이");
    await game.say(["짐승지기: …여기까지 왔구나.", "짐승지기: 이 아이는 건드리지 마. 제발, 돌아가."]);
    sfx("bear_bellow", 0.8); // AU-3 (lane 2): the species voice
    game.shake(0.35, 0.4);
    boss().frozen = false;
  } else if (id === "axe") {
    await game.bossIntro(boss(), "숲길을 막아선 도끼");
    await game.say(["양날도끼를 멘 덩치 큰 산적이 길을 막아선다.", "산적 두목: 어이, 거기. 이 숲은 내 사냥터다.", "산적 두목: 지나가고 싶으면… 목을 두고 가라!"]);
    sfx("chief_war_cry", 0.55); // AU-3 (lane 2)
    boss().frozen = false;
  } else if (id === "wolf") {
    await game.bossIntro(boss(), "숲 깊은 곳의 전설");
    await game.say(["좁은 길 끝, 이끼 낀 선돌 사이에 거대한 흰 늑대가 엎드려 있다.", "푸른 눈이 천천히 이쪽을 향한다. …곰과는 비교도 안 되는 기운이다."]);
    const c = await game.choose("흰 늑대와 싸울까?", ["싸운다", "물러난다"]);
    if (c !== 0) {
      await game.say("…아직은 때가 아니다. 조용히 뒷걸음질 쳤다.");
      await game.fade(1, 0.3);
      endEncounter(game, false);
      game.teleport(WOLF_PATH[1][0], WOLF_PATH[1][1], Math.atan2(WOLF_PATH[0][0] - WOLF_PATH[1][0], WOLF_PATH[0][1] - WOLF_PATH[1][1]));
      await game.fade(0, 0.35);
      return;
    }
    sfx("wolf_howl", 0.8); // AU-3 (lane 2)
    game.shake(0.45, 0.5);
    await game.say("흰 늑대: 아우우우우——!");
    boss().frozen = false;
  } else if (id === "witch") {
    await game.bossIntro(boss(), "옛 왕의 무덤을 지키는 자");
    await game.say(["어둠 속에서 쉰 목소리가 노래를 흥얼거린다. 등불 하나가 연둣빛으로 흔들린다.", "무덤의 마녀: 흐흐… 재의 제단에서 걸어 나온 것이 여기까지 기어 왔구나.", "무덤의 마녀: 우두머리님의 의식은 거의 끝났어. 이 늙은 것이 마지막 문지기란다.", "무덤의 마녀: 일어나거라, 옛 왕의 병사들아. 손님이 오셨다!"]);
    sfx("witch_shriek", 0.55); // AU-3 (lane 2)
    boss().frozen = false;
  } else if (id === "leader") {
    await game.bossIntro(boss(), "재의 제단에서 함께 깨어난 자");
    await game.say(["흰 머리의 나그네가 원 한가운데 서 있다. 재의 제단에서 함께 깨어났던 그자다.", "우두머리: …왔구나. 재의 제단에서 함께 깨어난 자여.", "우두머리: 조금만, 조금만 더 있으면 의식이 끝난다.", "우두머리: 너를 들일 수는 없다!"]);
    boss().frozen = false;
  }
  game.updateBgm();
}

// ---------------- per-frame ----------------
export function update(game, dt) {
  const st = game.state, p = game.player, f = st.flags;
  const area = areaAt(p.x, p.z);
  C.msgCool -= dt;
  // empty-handed, the ruins hold you until you take the sword
  if (!st.weapon && !game.scripting) {
    const dx = p.x - SWORD_AT.x, dz = p.z - SWORD_AT.z, d = Math.hypot(dx, dz);
    if (d > 22) {
      p.x = SWORD_AT.x + (dx / d) * 22; p.z = SWORD_AT.z + (dz / d) * 22;
      if (C.msgCool <= 0) { C.msgCool = 3; game.toast("맨손으로 나서기엔… 무언가 두고 가는 것 같다.", 2.5); }
    }
  }
  // the drowning fisherman: he cries out once, and the ford stays behind you until you decide
  if (riverPending(st) && st.weapon && !game.scripting) {
    if (!f.riverSeen && Math.hypot(p.x - FISHER_AT.x, p.z - FISHER_AT.z) < 10) {
      f.riverSeen = true;
      sfx("hurt", 0.4, 1.3);
      game.focus(C.drown);
      game.script(() => game.say(["…사, 살려 줘…!", "강물 한가운데서 누군가 허우적거리고 있다."]));
    } else if (Math.abs(p.x - FORD.x) < 12 && p.z < FORD.z + 0.8 && p.z > FORD.z - 12) {
      p.z = FORD.z + 0.8;
      if (C.msgCool <= 0) { C.msgCool = 3; game.toast("…살려 달라는 소리가 등 뒤에서 들린다.", 2.5); }
    }
  }
  // the rescued fisherman ran ahead: he waits in the village from now on
  if (C.runner && C.runner.hidden) { C.runner = null; buildVillage(game); }
  // village NPCs follow story changes when you come back
  const dv = Math.hypot(p.x - SPOT.village.x, p.z - SPOT.village.z);
  const inV = dv < 70;
  if (inV && (!C.villageBuilt || (C.inVillage === false && C.villageKey !== villageKey(st)))) buildVillage(game);
  C.inVillage = inV;
  // the square withers a little more each time a dungeon falls
  if (inV && (f.villageWither || 0) < st.progress) { f.villageWither = st.progress; game.witherAround(SPOT.village.x, SPOT.village.z, 6 + st.progress * 6); }
  // raider fate
  if (st.cult.raider === "spared" && st.progress >= 1) st.cult.raider = "captured";
  // the prisoner hangs only once you have seen him bound, so the choice to free him is never missed
  if (area === "forest" && st.cult.raider === "captured" && f.capSeen) st.cult.raider = "hanged";
  if (inV && st.cult.raider === "captured" && !f.capSeen && dv < 30 && !game.scripting) {
    f.capSeen = true;
    game.script(() => game.say(["마을 남자: 구세주님! 그때 습격 왔던 교단 놈을 붙잡았소.", "마을 남자: 교수대에 묶어 뒀으니, 다음에 길을 떠나시면 바로 매달 거요."]));
  }
  if (inV && st.cult.raider === "hanged" && !f.hangSeen && dv < 25 && !game.scripting) {
    f.hangSeen = true;
    game.script(() => game.say("교수대의 밧줄이 바람에 흔들린다."));
  }
  // encounters
  if (!game.encounter && !game.scripting) {
    let id = null;
    if (st.cult.raider === null && dv < 32) id = "raid";
    else if (st.cult.gate === null && Math.hypot(p.x - ARENAS.mon.x, p.z - ARENAS.mon.z) < 11) id = "gate";
    else if (st.cult.owner === null && Math.hypot(p.x - ARENAS.forest.x, p.z - ARENAS.forest.z) < 11) id = "bear";
    else if (!f.axeDown && Math.hypot(p.x - 84, p.z + 97) < 8) id = "axe";
    else if (!f.wolfDone && Math.hypot(p.x - WOLF_DEN.x, p.z - WOLF_DEN.z) < 7) id = "wolf";
    else if (st.cult.guard === null && f.mural && Math.hypot(p.x - WITCH_ARENA.x, p.z - WITCH_ARENA.z) < WITCH_ARENA.r) id = "witch";
    else if (!f.t3 && st.progress >= 2 && st.cult.guard !== null && Math.hypot(p.x - ARENAS.tomb.x, p.z - ARENAS.tomb.z) < 11) {
      if (anySpared(st)) id = "leader";
      else { f.t3 = true; game.script(() => endingA(game)); }
    }
    if (id) { startEncounter(game, id); game.script(async () => { try { await runEncounterIntro(game, id); } finally { game.endCine(); game.updateBgm(); } }); }
  }
  const enc = game.encounter;
  if (enc) {
    game.locked = enc.enemies.some((e) => isActive(e) && (enc.lockAll || e.boss || e.cultist));
    if (COL.arena && !game.locked) { COL.arena = null; game.showArena(null); game.updateBgm(); }
    if (COL.arena && p.hitArena && C.msgCool <= 0 && !game.scripting) { C.msgCool = 2.5; game.toast(enc.lockMsg, 1.6); }
    if (!COL.arena && Math.hypot(p.x - (enc.arena ? enc.arena.x : p.x), p.z - (enc.arena ? enc.arena.z : p.z)) > 60) endEncounter(game, false);
    if (enc.id === "bear") bearScript(game, enc);
    // the witch's hall opens onto the ritual room: once she kneels the fight is over here, so the leader can be met next door
    if (enc.id === "witch" && !game.locked && !game.scripting) endEncounter(game, true);
  } else game.locked = false;
  // spare kneeling cultists you walk away from
  for (const e of game.enemies) {
    if (e.state === "kneel" && e.cultist && Math.hypot(p.x - e.x, p.z - e.z) > 34) {
      if (st.cult[e.cultist] === "kneel") st.cult[e.cultist] = "spared";
      e.dead = true; removeRig(e);
      if (st.cult.raider === "spared" && st.progress >= 1) st.cult.raider = "captured";
    }
    if (e.state === "down" && Math.hypot(p.x - e.x, p.z - e.z) > 60) { e.dead = true; removeRig(e); }
  }
  updateGroups(game);
  // gates
  syncWorld(game, false);
  if (!game.scripting && C.msgCool <= 0) {
    const near = (x, z, r) => Math.hypot(p.x - x, p.z - z) < r;
    const atGate = near(SPOT.forestGate.x, SPOT.forestGate.z, 6.5) && !st.flags.forestOpen && st.progress < 2;
    if (atGate && st.flags.forestKey) game.script(() => openForestGate(game));
    else if (atGate) { C.msgCool = 4; game.toast(st.progress < 1 ? "숲으로 가는 나무 문이 굳게 잠겨 있다. 먼저 수도원으로 가야겠다." : "숲으로 가는 나무 문이 굳게 잠겨 있다. 마을 촌장이라면 열쇠를 갖고 있을지도 모른다.", 3); }
    else if (st.progress < 2 && near(SPOT.tombGate.x, SPOT.tombGate.z, 6.5)) { C.msgCool = 4; game.toast("땅속으로 내려가는 돌계단이 무너진 돌더미에 막혀 있다.", 3); }
    else if (!f.mural && near(140, 78.5, 3.2)) { C.msgCool = 4; game.toast("돌문이 굳게 닫혀 있다. 벽화와 관련이 있는 것 같다.", 3); }
  }
  { const go = W.props.forestLog.obj, u = go.userData, want = u.open ? 1 : 0; if ((u.k || 0) !== want) { u.k = want ? Math.min(1, (u.k || 0) + dt * 0.8) : 0; poseGate(go); } }
  if (f.mural) { const d = W.props.door.obj; const target = ground(140, 80) - 5.2; if (d.position.y > target) d.position.y = Math.max(target, d.position.y - dt * 2.2); }
  // arrow hall: launchers rise out of the pit
  if (Math.hypot(p.x + 110, p.z + 82) < 26) updateLaunchers(game, dt);
  if (!f.m1 && Math.hypot(p.x + 110, p.z + 72) < 4 && !game.scripting) {
    f.m1 = true;
    game.script(() => game.say(["끝이 보이지 않는 구덩이 위로 좁은 돌길이 구불구불 이어진다.", "돌길 곳곳에 화살이 박혀 있다… 입구 곁에 커다란 방패가 하나 기대어 있다."]));
  }
  if (!f.f0 && area === "forest" && !game.scripting && (st.flags.forestOpen || st.progress >= 2) && Math.hypot(p.x - SPOT.forestGate.x, p.z - SPOT.forestGate.z) > 5) {
    f.f0 = true;
    game.script(() => game.say(["매캐한 숯 냄새가 숲을 덮고 있다.", "땅바닥에 커다란 짐승의 발자국이 찍혀 있다."]));
  }
  if (!f.t0 && p.x > 84 && p.x < 100 && Math.abs(p.z - 67) < 3 && !game.scripting) {
    f.t0 = true;
    game.script(() => game.say(["돌계단이 땅속 깊이 이어진다. 차가운 바람이 아래에서 올라온다.", "옛 왕의 무덤은… 통째로 땅에 묻혀 있었다."]));
  }
  if (!f.t1 && Math.hypot(p.x - 140, p.z - 67) < 7 && !game.scripting) {
    f.t1 = true;
    game.script(() => game.say(["벽에 커다란 벽화가 걸려 있다. 조각들이 뒤섞여 있다.", "네 개의 받침대를 돌리면 조각을 맞출 수 있을 것 같다."]));
  }
  // the forest leads you astray
  game.fogBoost = 0;
  if (area === "forest" && Math.hypot(p.x - HUT.x, p.z - HUT.z) > 15 && Math.hypot(p.x - 66, p.z + 60) > 9) {
    let dm = distToPath(p.x, p.z, TRAIL);
    for (const t of FALSE_TRAILS) dm = Math.min(dm, distToPath(p.x, p.z, t));
    // the narrow path behind the hut and the wolf's den are not a wrong turn
    dm = Math.min(dm, distToPath(p.x, p.z, WOLF_PATH), Math.max(0, Math.hypot(p.x - WOLF_DEN.x, p.z - WOLF_DEN.z) - WOLF_DEN.r));
    game.fogBoost = smooth(5, 11, dm);
    const deadEnd = FALSE_TRAILS.some((t) => { const e = t[t.length - 1]; return Math.hypot(p.x - e[0], p.z - e[1]) < 3; });
    C.lostCool -= dt;
    if ((dm > 12 || deadEnd) && C.lostCool <= 0 && !game.scripting && !game.encounter) {
      C.lostCool = 3;
      game.script(async () => {
        await game.fade(1, 0.6);
        game.teleport(67, -61, Math.atan2(1, -1));
        await game.fade(0, 0.6);
        await game.say(["…길을 잃었다.", "정신을 차려 보니 숲 어귀로 돌아와 있다."]);
      });
    }
  }
  // herbs wither as you come near
  for (const h of W.herbs) {
    if (h.taken) continue;
    const d = Math.hypot(p.x - h.x, p.z - h.z);
    if (d < 3.8 && h.wither < 1) { h.wither = Math.min(1, h.wither + dt * (3.8 - d) * 0.45); tintHerb(h); }
  }
  // ritual circle glow
  const rm = W.props.ritual.obj.userData.mat;
  const alive = game.enemies.some((e) => e.type === "leader" && isActive(e));
  rm.opacity = (alive ? 0.55 : 0.22) + 0.12 * Math.sin(game.time * 2);
}

function bearScript(game, enc) {
  const bear = enc.enemies.find((e) => e.type === "bear");
  if (bear && bear.state === "flee" && !bear.frozen && (bear.t > 5 || bear.hp <= bear.maxHp - 4)) {
    bear.state = "wait";
    game.script(async () => {
      sfx("whistle");
      game.focus(enc.owner);
      await game.say(["짐승지기: 도망치지 마!", "짐승지기: …미안해. 싸워 줘."]);
      sfx("bear_bellow", 0.8); // AU-3 (lane 2)
      game.shake(0.35, 0.4);
      bear.state = "prowl"; bear.t = 0; bear.cool = 0.8;
    });
  }
  if (enc.owner && !enc.owner.hidden) enc.owner.cower = bear && bear.state !== "down" && bear.state !== "wait" && bear.state !== "flee";
}

function updateGroups(game) {
  const st = game.state, p = game.player;
  for (const g of GROUPS) {
    const d = Math.hypot(p.x - g.c[0], p.z - g.c[1]);
    const live = C.groupsLive[g.id];
    if (!live && d < 55 && !st.cleared[g.id]) {
      const members = [];
      for (const [t, x, z, o] of g.list) {
        if (o && o.need && st.cult[o.need] !== null) continue;
        const e = makeEnemy(t, x, z, o || {});
        e.group = g.id;
        game.enemies.push(e);
        members.push(e);
      }
      C.groupsLive[g.id] = members;
    } else if (live) {
      const plain = live.filter((e) => !e.cultist);
      if (plain.length && plain.every((e) => e.dead || e.state === "dying")) st.cleared[g.id] = true;
      if (!plain.length && live.every((e) => e.dead)) st.cleared[g.id] = true;
      if (d > 85 && live.every((e) => e.dead || e.state === "idle" || e.state === "dormant" || e.returning || e.cower || e.state === "kneel")) {
        for (const e of live) if (!e.dead && e.state !== "kneel") { e.dead = true; removeRig(e); }
        delete C.groupsLive[g.id];
      }
    }
  }
}
export function resetGroups(game) {
  for (const id of Object.keys(C.groupsLive || {})) for (const e of C.groupsLive[id]) { if (!e.dead) { e.dead = true; removeRig(e); } }
  C.groupsLive = {};
}

// ---------------- enemy outcomes ----------------
export function onEnemyDown(game, e) {
  const st = game.state;
  if (e.cultist) {
    e.state = "kneel"; e.t = 0; e.kb = null; e.stun = 0; e.moving = 0;
    st.cult[e.cultist] = "kneel";
    sfx("kneel");
    if (e.cultist === "guard") {
      // the witch kneels: her copies burst and the dead she raised fall back to dust
      e.alpha = 1; e.intangible = false; e.mimic = false;
      game.clearShots();
      for (const o of game.enemies) {
        if (o.type === "witchclone") popClone(game, o);
        else if (o.type === "skeleton" && !o.dead && o.state !== "dying") { o.state = "dying"; o.t = 0; o.intangible = true; }
      }
    }
    if (e.cultist === "gate") {
      st.progress = Math.max(st.progress, 1);
      // the spearmen lose heart when their master kneels
      for (const o of game.enemies) if (o.type === "spearman" && o.state !== "dying" && !o.dead) { o.state = "dying"; o.t = 0; }
      if (st.cult.raider === "spared") { st.cult.raider = "captured"; game.toast("…멀리 마을 쪽이 소란스럽다.", 3); }
    }
    game.updateBgm();
    game.script(async () => { await game.say(KNEEL_LINE[e.cultist]); await decideFate(game, e); if (e.cultist === "gate") await returnToCross(game); if (e.cultist === "guard") await game.say("…의식장으로 가는 길을 막던 연둣빛 장막이 스르르 사그라들었다."); });
    return true;
  }
  if (e.type === "bear") {
    e.state = "down"; e.t = 0; e.intangible = true; e.moving = 0; e.kb = null;
    sfx("bear_moan", 0.6); // AU-3 (lane 2): the bear goes down
    st.progress = Math.max(st.progress, 2);
    const enc = game.encounter;
    const p = game.player;
    const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz) || 1;
    if (enc && enc.owner) { removeRig(enc.owner); C.npcs.splice(C.npcs.indexOf(enc.owner), 1); enc.owner = null; }
    const o = makeEnemy("cultist", e.x + (dx / d) * 1.9, e.z + (dz / d) * 1.9, { look: "owner", cultist: "owner", state: "kneel", hp: 1, yaw: Math.atan2(dx, dz) });
    game.enemies.push(o);
    if (enc) enc.enemies.push(o);
    st.cult.owner = "kneel";
    game.gainExp(8);
    game.updateBgm();
    game.script(async () => {
      sfx("kneel"); await game.say(KNEEL_LINE.owner); await decideFate(game, o);
      // the path behind the hut stays open: the hero may look around before going back
      const c = await game.choose("이제 어떻게 할까?", ["갈림길로 돌아간다", "숲을 더 둘러본다"]);
      if (c === 0) await returnToCross(game);
    });
    return true;
  }
  if (e.type === "witchclone") { popClone(game, e); sfx("bolt", 0.35, 1.6); return true; }
  if (e.type === "axechief") {
    st.flags.axeDown = true;
    game.script(() => game.say(["산적 두목이 도끼를 떨어뜨리고 쓰러졌다.", "산적 두목: 크윽… 이 숲엔… 나보다 무서운 게 있다고…"]));
    return false;
  }
  if (e.type === "wolf") {
    st.flags.wolfDone = true;
    game.script(() => wolfReward(game));
    return false;
  }
  if (e.type === "leader") {
    e.state = "kneel"; e.t = 0; e.alpha = 1; e.intangible = false; e.kb = null;
    st.progress = 3;
    game.clearShots();
    game.script(() => truthScene(game, e));
    return true;
  }
  return false;
}

// ---------------- talk ----------------
async function talkElder(game) {
  const st = game.state;
  if (game.locked) return game.say("촌장: 히익…!");
  if (st.cult.raider === "kneel") return game.say(["촌장: …끝장을 내 주시오.", "촌장: 저놈들은 사람이 아니오. 짐승이오."]);
  if (st.progress === 0) {
    if (st.river === "saved") return game.say(["촌장: 그대가… 어부 녀석을 강에서 건져 냈다는 그 구세주인가.", "촌장: 교단이 대마왕을 깨우려 하오. 놈들 때문에 마을이 이 꼴이 됐지.",
      "촌장: 놈들은 버려진 수도원에서 내려오오. 마을 북쪽 갈림길에서 서쪽 길이오.", "촌장: 부디 우리를 구해 주시오, 구세주여."]);
    return game.say(["촌장: 그대는… 처음 보는 얼굴이구려. 어디서 왔소?", "촌장: …말하기 싫으면 묻지 않겠소. 교단 놈들을 쫓아 준 것만으로도 고마우니.",
      "촌장: 교단이 대마왕을 깨우려 하오. 놈들은 버려진 수도원에서 내려오지. 마을 북쪽 갈림길에서 서쪽 길이오.", "촌장: …부디 우리를 도와주시오, 나그네여."]);
  }
  if (st.progress === 1 && !st.flags.forestKey) {
    await game.say(["촌장: 수도원의 문지기를 쓰러뜨렸다니…! 정말 해내셨구려.", "촌장: …그대에게 부탁이 하나 더 있소.", "촌장: 갈림길 북동쪽, 숯 굽는 숲 말이오. 그 숲은 위험해서 우리가 나무 문을 달아 잠가 두었소.",
      "촌장: 그런데 그 숲 깊은 곳에 교단의 짐승지기가 눌러살고 있소. 짐승들을 부려 마을 가축을 물어 가지.", "촌장: 이번 기회에… 그놈을 죽여 주시오.", "촌장: 이게 숲 문 열쇠요. 부디 조심하시오."]);
    st.flags.forestKey = true;
    sfx("pickup", 0.8);
    game.toast("숲 문 열쇠를 얻었다");
    game.saveGame();
    return game.say("숲은 사람을 홀린다고 했다. 짐승 발자국을 따라가면 길을 잃지 않는다고.");
  }
  if (st.progress === 1) return game.say(["촌장: 숲 문 열쇠는 잘 갖고 계시오?", "촌장: 짐승지기 놈을… 꼭 처치해 주시오.", "촌장: 숲은 사람을 홀리지. 짐승 발자국을 따라가면 길을 잃지 않을 거요."]);
  if (st.progress === 2) return game.say(["촌장: 남은 건 옛 왕의 무덤뿐이오. 갈림길에서 동쪽이지. 우두머리가 거기서 의식을 치른다더군.", "촌장: 무덤은 통째로 땅속에 묻혀 있소. 들판에 뚫린 돌계단으로 내려가야 하오. 무덤을 지키는 늙은 마녀를 조심하시오.", "촌장: …그대가 다녀간 뒤로 밭이 말라 가오.", "촌장: 우연이겠지요. 암, 우연이고말고."]);
  return game.say("촌장: ……");
}
async function talkVillagerF(game) {
  const st = game.state;
  if (game.locked) return game.say("마을 여자: 사, 살려 주세요…!");
  if (st.progress >= 2) return game.say("마을 여자: 가, 가까이 오지 마세요…!");
  if (st.progress === 1) return game.say(["마을 여자: 광장의 풀이 하룻밤 새 누렇게 됐어요.", "마을 여자: 구세주님이 수도원에 다녀오신 그날 밤에요… 우연이겠죠?"]);
  if (st.lv >= 4) return game.say(["마을 여자: 요즘 들어 풀이고 나무고 다 말라 죽어요.", "마을 여자: …역병이 또 도는 걸까요."]);
  if (st.river === "saved") return game.say(["마을 여자: 어부네 아들이 그러는데, 강에서 구세주님이 나타나셨대요!", "마을 여자: 이제 살았어요. 정말이에요."]);
  return game.say(["마을 여자: 교단을 쫓아낸 나그네가 있다더니… 당신이군요.", "마을 여자: 어디서 오셨는지는 몰라도, 고마워요."]);
}
async function talkVillagerM(game) {
  const st = game.state;
  if (game.locked) return game.say("마을 남자: 놈들을 쫓아 주시오!");
  if (st.cult.raider === "kneel") return game.say(["마을 남자: 뭘 망설이시오!", "마을 남자: 숨통을 끊으시오!"]);
  if (st.cult.raider === "captured") return game.say(["마을 남자: 교수대에 묶인 저놈 말이오.", "마을 남자: 해가 뜨면 목을 매달 거요. 속이 다 시원하겠지."]);
  if (st.cult.raider === "freed" && !st.flags.freedTalk) { st.flags.freedTalk = true; return game.say(["마을 남자: …교단 놈을 풀어 줬다고?", "마을 남자: 구세주님 뜻이라면야… 할 말은 없소만."]); }
  if (st.progress === 0) return game.say(["마을 남자: '재의 제단에서 일어난 자를 믿지 마라.'", "마을 남자: 요즘 다들 그 소리요. 교단 우두머리 얘기라지. 그놈도 재의 제단에서 나왔다더군."]);
  if (spareCount(st) >= 2 && !st.flags.mercyTalk) { st.flags.mercyTalk = true; return game.say(["마을 남자: 구세주님이 교단 놈들을 살려 보냈다는 소문이 돌더군.", "마을 남자: …놈들 편이라도 되는 거요?"]); }
  if (killCount(st) >= 2 && !st.flags.bloodTalk) { st.flags.bloodTalk = true; return game.say(["마을 남자: 교단 놈들이 하나씩 죽어 나간다지! 하하!", "마을 남자: …그런데 놈들 시체 곁엔 풀이 다 말라 있었다던데."]); }
  if (st.progress === 1) return game.say("마을 남자: 구세주님 덕에 한시름 놓았소.");
  return game.say(["마을 남자: …그런데 말이오. 그 소문 속 '재의 제단'이, 혹시…", "마을 남자: 아, 아니오. 아무것도."]);
}
async function talkKidBoy(game) {
  const st = game.state;
  if (game.locked) return game.say("사내아이: 엄마아…!");
  if (st.progress === 0 && st.lv < 3) return game.say(["사내아이: 구세주 놀이 하자! 내가 구세주야!", "사내아이: 에잇! 대마왕은 물러가라!"]);
  return game.say(["사내아이: 이제 구세주 놀이 안 해. 괴물 놀이 해.", `사내아이: 봐, 괴물은 이렇게 ${STICK[st.weapon]}를 들고 다닌대.`, "사내아이: 크아앙!"]);
}
async function talkKidGirl(game) {
  const st = game.state;
  if (game.locked) return game.say("계집아이: 무서워…");
  if (st.progress === 0 && st.lv < 3) return game.say("계집아이: 구세주님, 구세주님! 대마왕을 꼭 물리쳐 주세요!");
  return game.say(["계집아이: …괴물이 지나간 자리는 꽃이 다 시든대.", "(아이는 당신의 발밑을 빤히 보고 있다.)"]);
}
async function talkPrisoner(game, n) {
  const st = game.state;
  await game.say(["교수대 아래에 교단원이 묶인 채 무릎 꿇고 있다. 마을 습격 때 살려 두었던 자다.", "교단원: …또 너냐. 비웃으러 왔나."]);
  const c = await game.choose("", ["밧줄을 끊어 준다", "내버려 둔다"]);
  if (c !== 0) return;
  st.cult.raider = "freed";
  n.hidden = true;
  sfx("pickup", 0.6, 0.7);
  await game.say(["교단원: …왜…?", "교단원: 재의 제단에서 일어난 자여. 너는… 아직 아무것도 모르는구나.", "그는 비틀거리며 어둠 속으로 사라졌다."]);
}
async function talkInn(game) {
  const st = game.state;
  await game.say(st.progress >= 1 ? "여관 주인: 어서 오시오. …딸아이가 낯을 가려서, 미안하오." : (st.river === "saved" ? "여관 주인: 어서 오시오, 구세주님. 방은 늘 비어 있소." : "여관 주인: 어서 오시오, 나그네 양반. 방은 늘 비어 있소."));
  const c = await game.choose("여관 주인: 쉬어 가시겠소?", ["쉰다 (회복·기록)", "그만둔다"]);
  if (c !== 0) return;
  await game.fade(1, 0.5);
  st.hp = st.maxHp;
  game.saveGame();
  await game.wait(0.5);
  await game.fade(0, 0.5);
  game.heal(0);
  await game.say("푹 쉬었다. (여기까지 기록했다)");
}
async function talkSmith(game) {
  const st = game.state;
  if (st.progress === 0 && !st.smithGiven[0]) {
    await game.say(["대장장이: 그 검, 잠깐 봐도 되겠소?", "대장장이: …이건… 보통 검이 아니구먼.", "대장장이: 망치를 대면 쇠는 울리는 법인데, 이놈은… 숨을 쉬어.", "대장장이: 날만 세워 드리리다. 값은 됐소. 구세주님한테 돈 받으면 벌 받지."]);
    st.smithGiven[0] = true; st.smith++;
    sfx("clang", 0.7);
    return game.say("무기가 한결 묵직해졌다. (공격력 +1)");
  }
  if (st.progress === 1 && !st.smithGiven[1]) {
    await game.say(["대장장이: 수도원에서 돌아왔구려. 한 번 더 손봐 드리지.", "대장장이: …이상하군. 이 검이 화로 곁에만 오면 불이 죽어.", "대장장이: 우리 할아비가 그랬소. 옛날 세상을 끝장낸 놈은 검은 검 한 자루를 들고 다녔다고.", "대장장이: …허허, 늙은이 농담이오. 잊으시오."]);
    st.smithGiven[1] = true; st.smith++;
    sfx("clang", 0.7, 0.8);
    return game.say("무기가 한결 묵직해졌다. (공격력 +1)");
  }
  if (st.progress === 0) return game.say("대장장이: 그 검… 칼날에 핏줄 같은 게 비치는 건, 내 눈이 늙어서겠지.");
  if (st.progress === 1) return game.say("대장장이: 불이… 영 붙질 않는구먼.");
  return game.say("대장장이: 교단 놈들 혼쭐을 내 주시오.");
}

// ---------------- the river ----------------
// the fisherman bobbing in deep water just east of the ford, arms up
function buildDrowner(show) {
  if (!C.drown) {
    const rig = makeRig("fisher");
    rig.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    R.scene.add(rig.root);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.85, 20), basic(0xdfe4e0, { opacity: 0.45, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.layers.set(LAYERS.FX);
    R.scene.add(ring);
    C.drown = { rig, ring, x: FISHER_AT.x, z: FISHER_AT.z };
  }
  const d = C.drown;
  d.sink = 0; d.sinking = false; d.on = show;
  d.rig.root.visible = d.ring.visible = show;
}
// per-frame, also while dialogue runs
export function animate(game, dt) {
  animateDen(game, dt);
  const d = C.drown;
  if (!d || !d.on) return;
  const t = game.time, h = d.rig, p = game.player;
  if (d.sinking) {
    d.sink += dt * 0.6;
    if (d.sink > 2.2) { d.on = false; h.root.visible = d.ring.visible = false; return; }
  }
  const wy = waterY(d.x, d.z), panic = Math.max(0, 1 - d.sink * 1.4);
  h.root.position.set(d.x, wy - 1.12 - d.sink + Math.sin(t * 3.1) * 0.1 * panic, d.z);
  h.root.rotation.set(Math.sin(t * 2.3) * 0.1, p ? Math.atan2(p.x - d.x, p.z - d.z) : 0, Math.sin(t * 1.7) * 0.12);
  h.armL.rotation.set(-2.7 + Math.sin(t * 7) * 0.45 * panic, 0, 0.45 + Math.sin(t * 5.3) * 0.25 * panic);
  h.armR.rotation.set(-2.7 + Math.sin(t * 7 + 2.1) * 0.45 * panic, 0, -0.45 - Math.sin(t * 4.7 + 1) * 0.25 * panic);
  h.armL.userData.elbow.rotation.x = -0.3 - Math.max(0, Math.sin(t * 7)) * 0.5 * panic;
  h.armR.userData.elbow.rotation.x = -0.3 - Math.max(0, Math.sin(t * 7 + 2.1)) * 0.5 * panic;
  h.head.rotation.x = -0.35;
  h.legL.rotation.x = Math.sin(t * 6) * 0.6; h.legR.rotation.x = -Math.sin(t * 6) * 0.6;
  const s = 1 + Math.sin(t * 6) * 0.15;
  d.ring.position.set(d.x, wy + 0.05, d.z);
  d.ring.scale.set(s, s, 1);
  d.ring.material.opacity = 0.45 * panic;
}
async function rescueFisher(game, o) {
  const st = game.state, p = game.player;
  game.focus(C.drown);
  await game.say("어부: 사, 살려 줘…! 발이… 안 닿아…!");
  const c = await game.choose("물살이 거세다. 손을 뻗으면 닿을 것 같다. …어떻게 할까?", ["손을 뻗는다", "내버려 둔다"]);
  C.objs.splice(C.objs.indexOf(o), 1);
  if (c === 0) {
    st.river = "saved";
    sfx("pickup", 0.6, 0.8);
    await game.say("강가에 엎드려 손을 뻗었다. …붙잡았다!");
    await game.fade(1, 0.35);
    buildDrowner(false);
    // he crawls out beside you, on this side of the ford
    const nx = Math.abs(p.x - FORD.x) < FORD.hw ? p.x + (p.x > FORD.x ? -1.4 : 1.4) : p.x - Math.sign(p.x - FORD.x) * 1.4;
    const nz = p.z + 0.2;
    const n = makeNpc("fisher", nx, nz, { name: "어부", yaw: Math.atan2(p.x - nx, p.z - nz), cower: false });
    C.npcs.push(n);
    game.focus(n);
    await game.wait(0.2);
    await game.fade(0, 0.35);
    await game.say([
      "젖은 몸을 뭍으로 끌어올렸다.",
      "어부: 콜록, 콜록…! 사, 살았다…", "어부: 고맙소, 정말 고맙소. 그물을 걷다가 발을 헛디뎌서…",
      "어부: …그 갑옷, 그 검. 혹시 저 남쪽 선돌 무리 쪽에서 오는 길이오?", "어부: 거긴 밤마다 이상한 불이 켜지던 곳인데… 아, 아니오. 은인한테 무슨 소리를.",
      "어부: 마을을 찾으시오? 이 여울을 건너 길을 따라 북쪽으로 곧장 가시오. 얼마 안 가 바로 우리 마을이오.",
      "어부: 나는 먼저 뛰어가서 사람들한테 알리겠소. 구세주가 나타나셨다고!",
    ]);
    n.hideTo = { x: -1.5, z: 54 };
    n.running = true;
    C.runner = n;
    await game.say("어부는 젖은 몸으로 여울을 건너 북쪽으로 뛰어갔다.");
  } else {
    st.river = "left";
    C.drown.sinking = true;
    await game.say(["…손을 거두었다.", "허우적거리던 손이 하나, 그리고 둘… 물살에 삼켜졌다.", "강물은 아무 일도 없었다는 듯 흘러간다."]);
  }
}
async function talkFisher(game) {
  const st = game.state;
  if (game.locked) return game.say("어부: 으, 은인 양반! 저놈들 좀…!");
  if (st.progress === 0) return game.say(["어부: 은인 양반! 마을 사람들한테 다 말해 뒀소.", "어부: 강에서 날 건져 준 구세주가 오셨다고. 다들 반가워할 거요."]);
  if (st.progress === 1) return game.say(["어부: 요즘 강이 이상하오. 물고기들이 배를 뒤집고 떠오르지 뭐요.", "어부: 은인 양반이 건너온 그 여울부터… 아, 아니오. 별일 아니겠지."]);
  return game.say(["어부: …은인 양반. 그날 당신이 걸어 나온 선돌 무리 말이오.", "어부: 거기서 흰 머리 나그네가 불을 피우는 걸 봤다는 사람이 있소.", "어부: 그래도 나는 믿소. 당신이 날 건져 줬으니까."]);
}

// ---------------- objects ----------------
async function campfire(game, o) {
  const c = await game.choose("모닥불이 타고 있다. 쉬어 갈까?", ["쉰다", "그만둔다"]);
  if (c !== 0) return;
  const st = game.state;
  await game.fade(0.75, 0.4);
  st.hp = st.maxHp;
  game.witherAround(o.x, o.z, 4.2);
  for (const h of W.herbs) if (Math.hypot(h.x - o.x, h.z - o.z) < 6) { h.wither = 1; tintHerb(h); }
  for (const g of GROUPS) if (g.area === o.area) st.cleared[g.id] = false;
  for (const id of Object.keys(C.groupsLive)) {
    const g = GROUPS.find((q) => q.id === id);
    if (g.area !== o.area) continue;
    for (const e of C.groupsLive[id]) if (!e.dead && e.state !== "kneel") { e.dead = true; removeRig(e); }
    delete C.groupsLive[id];
  }
  await game.wait(0.3);
  await game.fade(0, 0.5);
  game.heal(0);
  game.saveGame();
  await game.say(["몸이 가벼워졌다. …불 주위의 풀이 바싹 말라 있다.", "(여기까지 기록했다)"]);
}
async function pickSword(game, o) {
  const st = game.state;
  await game.say(["제단 앞 잿더미에 커다란 검 한 자루가 꽂혀 있다.", "검은 칼날을 따라 붉은 금이 핏줄처럼 뻗어 있다.", "손잡이를 쥐자… 손에 꼭 맞는다. 오래 쥐어 온 것처럼."]);
  st.weapon = "gs";
  game.player.weapon = "gs";
  C.sword.obj.visible = false;
  C.objs.splice(C.objs.indexOf(o), 1);
  sfx("clang", 0.5, 0.6);
  game.shake(0.25, 0.2);
  await game.say(`대검을 손에 넣었다. (${input.last === "touch" ? "공격 버튼" : input.last === "pad" ? "A" : "클릭/J/Space"}: 공격)`); // UI-CH D-160
}
// A beaten cultist kneels and waits for the verdict. Ask outright, so it never
// reads as just another body on the ground.
// a cleared dungeon sends the hero back to the crossroads
async function returnToCross(game) {
  await game.wait(0.7);
  await game.say("…이곳에서 할 일은 끝났다. 갈림길로 돌아간다.");
  sfx("heal", 0.5, 0.7);
  await game.fade(1, 0.35);
  endEncounter(game, true);
  game.lock = null;
  game.clearShots();
  game.teleport(SPOT.cross.x + 2, SPOT.cross.z + 4, Math.PI);
  await game.fade(0, 0.4);
}
async function decideFate(game, e) {
  const st = game.state;
  if (e.dead || st.cult[e.cultist] !== "kneel") return;
  game.focus(e);
  const c = await game.choose(FATE_ASK[e.cultist], ["숨을 끊는다", "살려 둔다"]);
  if (c === 0) { game.finishCultist(e); return; }
  st.cult[e.cultist] = "spared";
  if (e.cultist === "raider" && st.progress >= 1) st.cult.raider = "captured";
  sfx("ui", 0.6, 0.8);
  await game.say(SPARE_LINE[e.cultist]);
}
async function pickShield(game, o) {
  game.player.carrying = o;
  o.hidden = true;
  C.shield.obj.visible = false;
  sfx("clang", 0.4, 0.7);
  if (!game.state.flags.shieldTip) {
    game.state.flags.shieldTip = true;
    await game.say(["커다란 방패를 들었다. 무겁다.", `방패를 든 동안에는 휘두를 수 없다. (${input.last === "touch" ? "조사 버튼으로" : input.last === "pad" ? "X로" : "E로"} 내려놓기)`]); // UI-CH D-160
  }
}
export function dropShield(game) {
  const p = game.player, o = p.carrying;
  o.x = p.x + Math.sin(p.yaw) * 0.9; o.z = p.z + Math.cos(p.yaw) * 0.9;
  o.hidden = false;
  C.shield.obj.visible = true;
  C.shield.obj.position.set(o.x, ground(o.x, o.z), o.z);
  C.shield.obj.rotation.y = p.yaw + Math.PI;
  p.carrying = null;
  sfx("clang", 0.3, 0.7);
}
async function pickHerb(game, h) {
  const st = game.state;
  st.herbs[h.i] = true;
  h.taken = true;
  h.obj.visible = false;
  sfx("pickup", 0.6);
  const dry = h.wither >= 1;
  game.heal(dry ? 1 : 2);
  await game.say(dry ? "다 시든 약초를 뜯었다. …바스러진다." : "약초를 뜯어 씹었다. 쓴맛이 퍼진다.");
}
const LEAF = new THREE.Color(0x5aa04a), LEAF_DRY = new THREE.Color(0x7a6038), FLOWER = new THREE.Color(0xf0e8d0), FLOWER_DRY = new THREE.Color(0x8a7a60);
function tintHerb(h) {
  h.mats[0].color.copy(LEAF).lerp(LEAF_DRY, h.wither);
  h.mats[1].color.copy(FLOWER).lerp(FLOWER_DRY, h.wither);
  h.obj.scale.set(1, 1 - h.wither * 0.45, 1);
}
async function turnPedestal(game, i) {
  const st = game.state;
  if (st.flags.mural) return game.say("벽화는 이미 완성되었다.");
  st.mural[i] = (st.mural[i] + 1) % 4;
  sfx("door", 0.25, 1.8);
  updateMural(game);
  // each panel shows one beat of the old story; turning them is assembling the truth
  game.toast(`${i + 1}번째 조각: ${MURAL_PIECE[st.mural[i]]}`, 2.4);
  if (st.mural.every((v, k) => v === k)) {
    st.flags.mural = true;
    updateMural(game);
    await game.wait(0.4);
    sfx("door", 0.9);
    game.shake(0.25, 0.8);
    await game.say(["벽화가 완성되었다.", "빛을 두른 이가 뿔 달린 검은 형상을 땅 아래로 누르고 있다.", "그 아래 새겨진 글귀 —", "「빛의 수호자가 그것을 봉인한다」", "어딘가에서 돌문이 열리는 소리가 들렸다."]);
  }
}
export function updateMural(game) {
  const st = game.state;
  const strips = W.props.mural.obj.userData.strips;
  strips.forEach((m, i) => { m.material.map.offset.x = st.mural[i] * 0.25; });
  W.props.pedestals.forEach((p, i) => {
    const gem = p.obj.userData.gem;
    gem.rotation.y = st.mural[i] * Math.PI / 2;
    gem.material.emissiveIntensity = st.flags.mural ? 1.2 : 0.4;
  });
}

// ---------------- big scenes ----------------
export async function intro(game) {
  const st = game.state;
  playBgm("title");
  const lines = st.loop === 0
    ? ["…재가 내린다.", "선돌이 둘러선 재의 제단. 나는 이 위에서 눈을 떴다.", "아무것도… 기억나지 않는다.", "곁에 누군가 있었다. 흰 머리의 나그네.",
      "나그네는 나를 보고 얼어붙었다.", "나그네: …대마왕이…", "나그네: 대마왕이 깨어난다…!", "그는 비명을 지르며 잿더미 속으로 달아났다."]
    : ["…또다시, 재가 내린다.", "선돌이 둘러선 재의 제단. 나는 이 위에서 눈을 떴다.", "어쩐지… 처음이 아닌 것 같다.", "나그네: 대마왕이 깨어난다…!", "흰 머리의 나그네가 달아났다."];
  await game.cut("wake", lines);
}
async function truthScene(game, e) {
  playBgm("truth", 2.5);
  game.feathers = { x: e.x, z: e.z };
  game.focus(e);
  await game.say(["우두머리: …역시, 너였구나."]);
  await game.cut("reveal", [
    "우두머리: 나는 대천사께서 보낸 사자다.",
    "우두머리: 그분을 다시 깨우러 이 땅에 내려왔지.",
    "우두머리: 재의 제단에서 너와 함께 눈을 떴을 때… 알았다.",
    "우두머리: 대마왕은… 너다.",
    "우두머리: 네가 칼을 휘두를 때마다 세상이 시들었다. 보았을 테지.",
    "우두머리: 네 손의 그 검… 재의 제단에 꽂혀 너를 기다리던 그것.",
    "우두머리: 옛날, 너와 함께 세상을 멸망시킨 마검이다.",
    "우두머리: 네가 잊어도 검은 잊지 않았다. 그래서 다시 네 손에 돌아온 것이다.",
    "우두머리: 교단원들은 너를 막으려 했던 것뿐이다.",
    ...CULTISTS.filter((k) => ["spared", "freed", "captured"].includes(game.state.cult[k])).map((k) => "우두머리: " + SPARED_ECHO[k]),
    ...(game.state.river === "left" ? ["우두머리: 강물에 휩쓸리던 자를 외면했지. 그게 네 본성이다."] : game.state.river === "saved" ? ["우두머리: 어부를 건져 냈다지. …마왕도 손을 뻗을 줄은 아는군."] : []),
    "우두머리: 나를 살려 두면, 의식을 마칠 수 있다.",
    "우두머리: 그분이 깨어나… 너를 봉인할 것이다.",
  ], true);
  const c = await game.choose("우두머리: …선택해라, 재의 제단에서 일어난 자여.", ["죽인다", "살린다"]);
  game.feathers = null;
  if (c === 0) await endingB(game);
  else await endingC(game);
}
async function endingA(game) {
  const body = makeNpc("leader", 115, 95, { lie: true, noTurn: true, yaw: 0.6 });
  C.npcs.push(body);
  game.focus(body);
  await game.wait(0.6);
  await game.say(["의식장은 고요했다.", "흰 머리의 나그네가 원 한가운데 쓰러져 있다. 재의 제단에서 함께 깨어났던 그자다.", "곁을 지키던 이가 아무도 남지 않아, 의식은 끝나지 못한 듯하다.", "…원이 희미하게 빛나다가, 꺼졌다."]);
  playBgm("end_a", 2);
  await game.cut("end_a", ["멀리서 무언가 무너지는 소리가 들려온다.", "세상은 시들어 가고, 아무도 남지 않았다.", "…너무 늦었다.", "졸음이 밀려온다.", "나는 다시 잠든다."]);
  await game.endCard("결말 A", "너무 늦었다", true);
}
async function endingB(game) {
  await game.fade(1, 0.4);
  sfx("hit");
  sfx("die", 0.9, 0.8);
  await game.wait(1.0);
  playBgm("end_b", 1.5);
  const spared = spareCount(game.state);
  await game.cut("end_b", ["사자의 숨이 멎었다.", "빛은 끝내 깨어나지 못했다.", ...(spared ? ["내가 살려 보냈던 이들도, 잿빛 바람 속에서 하나둘 쓰러졌다."] : []), "하늘이 검게 물들고, 마지막 마을이 잿빛으로 식어 갔다.", "세상은 멸망했다.", "그리고 나는… 비로소 깨어났다."]);
  await game.endCard("결말 B", "멸망");
}
async function endingC(game) {
  playBgm("end_c", 2);
  const st = game.state, after = [];
  if (["spared", "freed"].includes(st.cult.gate)) after.push("문지기 기사는 마을 어귀를 지켰다. 다시는 교단의 문장을 달지 않았다.");
  if (st.cult.owner === "spared") after.push("숲에서는 가끔, 늙은 곰의 울음소리가 들려온다고 한다.");
  if (st.cult.raider === "freed") after.push("풀려난 습격자는 마을의 우물을 다시 팠다.");
  if (st.cult.guard === "spared") after.push("무덤의 마녀는 해골들을 도로 땅에 눕히고, 무덤으로 내려가는 계단을 흙으로 덮었다.");
  await game.cut("end_c", ["사자는 비틀거리며 일어나, 끊긴 노래를 이었다.", "무덤 천장이 갈라지고 빛이 쏟아져 내렸다.", "빛의 수호자가 내려와 내게 손을 얹었다.", "몸이 돌처럼 식어 간다. …이상하게도, 편안했다.", ...after, "잿더미 아래에서 작은 싹이 돋았다."]);
  await game.endCard("결말 C", "봉인");
}
// one line of where to go next, in the elder's voice (pause menu)
export function objective(st) {
  if (!st.weapon) return "제단 앞 잿더미에 무언가 꽂혀 있다.";
  if (st.cult.raider === null && !st.flags.raidSeen) {
    if (st.river === "saved") return "어부: 여울을 건너 길을 따라 북쪽으로 곧장 가시오. 바로 우리 마을이오.";
    if (st.river === "left") return "사람 사는 곳을 찾아야 한다. …길을 물을 사람은 이제 없다.";
    if (!st.flags.riverPast) return "들판 너머에서 물소리가 들린다.";
  }
  if (st.cult.raider === null) return "마을에 비명이 들린다. 광장으로.";
  if (st.progress === 0) return "촌장: 마을 북쪽 갈림길에서 북서쪽, 버려진 수도원이오.";
  if (st.progress === 1 && !st.flags.forestKey) return "마을로 돌아가 촌장에게 수도원 일을 알리자.";
  if (st.progress === 1) return "촌장: 갈림길 북동쪽 숲 문을 열쇠로 열고, 숲의 짐승지기를 처치해 주시오.";
  if (st.progress === 2 && !st.flags.mural) return "촌장: 갈림길에서 동쪽, 들판의 돌계단 아래 묻힌 옛 왕의 무덤이오. 벽화가 길을 막는다던데.";
  if (st.progress === 2 && st.cult.guard === null) return "돌문 너머, 무덤 깊은 곳에서 누군가 노래를 흥얼거린다.";
  return "무덤 가장 깊은 곳으로.";
}

// ---------- the arrow hall ----------
// A winding walkway over a pit, one trap per stretch:
//   volley launchers (two) rise from the pit and rake the whole width; the shield is the answer
//   a single-shot launcher looses one arrow at a time at the hero; sidestep or block it
//   a plate of holes spits arrows straight up on a beat; read the warning and time the crossing
//   the giant arrow sweeps across the last stretch; a red line on the floor warns before each pass
const VOLLEY = [-1.6, -0.8, 0, 0.8, 1.6]; // a 4-wide walkway with no gap a body fits through
const PLATE = { idle: 1.1, warn: 0.75, burst: 0.45 };
const GIANT = { period: 3.2, warn: 1.1, speed: 26, len: 6, half: 1.2, dmg: 3, run: 9 };
let hall = null;
function makeLauncher([x, z, dx, dz, wake, kind]) {
  const g = new THREE.Group();
  const stone = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.4, 1.7), new THREE.MeshToonMaterial({ color: 0x5a544e }));
  stone.position.y = 1.2; g.add(stone);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.3, 1.9), new THREE.MeshToonMaterial({ color: kind === "single" ? 0x6a3a2a : 0x3e3934 }));
  cap.position.y = 2.45; g.add(cap);
  const slitMat = new THREE.MeshBasicMaterial({ color: 0x0c0807 });
  const slit = new THREE.Mesh(new THREE.BoxGeometry(kind === "single" ? 0.4 : 1.2, 0.28, 0.1), slitMat);
  slit.position.set(dx * 0.86, 1.4, dz * 0.86); slit.rotation.y = Math.atan2(dx, dz); g.add(slit);
  const gy = ground(x, z);
  g.position.set(x, gy - 3, z);
  g.visible = false;
  R.scene.add(g);
  return { x, z, dx, dz, wake, kind: kind || "volley", gy, g, slitMat, up: 0, shown: false, cd: 0, flash: 0 };
}
function makePlate([x0, z0, x1, z1]) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, gy = ground(cx, cz) + 0.1;
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 - 0.2, 0.06, z1 - z0 - 0.2), new THREE.MeshToonMaterial({ color: 0x2e2824 }));
  g.add(base);
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x0c0807 });
  const spikeMat = new THREE.MeshToonMaterial({ color: 0x5a3e28 }), tipMat = new THREE.MeshToonMaterial({ color: 0xd8d0c0 });
  const spikes = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const hx = x0 + ((x1 - x0) * (i + 0.5)) / 3 - cx, hz = z0 + ((z1 - z0) * (j + 0.5)) / 3 - cz;
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 10), holeMat);
    hole.position.set(hx, 0.04, hz); g.add(hole);
    for (const [ox, oz] of [[-0.1, 0], [0.1, 0.06], [0, -0.1]]) {
      const s = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.2, 5), spikeMat); shaft.position.y = 0.6; s.add(shaft);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 5), tipMat); tip.position.y = 1.3; s.add(tip);
      s.position.set(hx + ox, -1.4, hz + oz); g.add(s); spikes.push(s);
    }
  }
  g.position.set(cx, gy, cz);
  R.scene.add(g);
  return { x0, z0, x1, z1, g, holeMat, spikes, t: 0, hit: false };
}
function makeGiant([x, z, dx, dz]) {
  const gy = ground(x, z);
  // the warning band across the walkway
  const warn = new THREE.Mesh(new THREE.PlaneGeometry(GIANT.half * 2, GIANT.run).rotateX(-Math.PI / 2), basic(0xc82a1e, { opacity: 0.35, depthWrite: false }));
  warn.rotation.y = Math.atan2(dx, dz);
  warn.position.set(x + (dx * GIANT.run) / 2, gy + 0.2, z + (dz * GIANT.run) / 2);
  warn.visible = false;
  R.scene.add(warn);
  // the arrow itself, built pointing down +z, then turned to its heading
  const a = new THREE.Group();
  const wood = new THREE.MeshToonMaterial({ color: 0x5a3e24 }), iron = new THREE.MeshToonMaterial({ color: 0x9aa0a8 }), red = new THREE.MeshToonMaterial({ color: 0x7a2a20, side: THREE.DoubleSide });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, GIANT.len, 8), wood); shaft.rotation.x = Math.PI / 2; shaft.position.z = -GIANT.len / 2; a.add(shaft);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.4, 8), iron); head.rotation.x = Math.PI / 2; head.position.z = 0.7; a.add(head);
  for (const r of [0, Math.PI / 2]) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.4), red); f.rotation.set(0, Math.PI / 2, r); f.position.z = -GIANT.len + 0.6; a.add(f);
  }
  a.rotation.y = Math.atan2(dx, dz);
  a.visible = false;
  R.scene.add(a);
  return { x, z, dx, dz, gy, warn, a, t: 0, on: false, hit: false, flying: false, pos: 0 };
}
function updateLaunchers(game, dt) {
  if (!hall) hall = { launchers: HALL.launchers.map(makeLauncher), plates: HALL.plates.map(makePlate), giant: makeGiant(HALL.giant) };
  const p = game.player, busy = game.scripting > 0;
  for (const L of hall.launchers) {
    const ox = p.x - L.x, oz = p.z - L.z;
    const along = ox * L.dx + oz * L.dz, side = ox * L.dz - oz * L.dx;
    if (!L.shown && along > 0 && along < L.wake && Math.abs(side) < 2.4) {
      L.shown = true; L.cd = L.kind === "single" ? 0.5 : 0.25; L.g.visible = true;
      sfx("door", 0.55, 0.55); sfx("clang", 0.4, 0.8);
      game.shake(0.25, 0.25);
    }
    if (!L.shown) continue;
    L.up = Math.min(1, L.up + dt / 0.35);
    L.g.position.y = L.gy - 3 + 3 * (1 - (1 - L.up) * (1 - L.up));
    L.flash = Math.max(0, L.flash - dt);
    L.slitMat.color.setHex(L.flash > 0 ? 0xffd9a0 : 0x0c0807);
    if (L.up < 1 || busy) continue;
    L.cd -= dt;
    if (L.cd > 0 || along < -2 || along > 30) continue;
    L.flash = 0.12;
    const px = -L.dz, pz = L.dx;
    const fire = (o, sp) => shoot(game, "arrow", L.x + L.dx * 1.2 + px * o, L.gy + 1.3, L.z + L.dz * 1.2 + pz * o, L.dx * sp, L.dz * sp, 2, 3, { fly: true, pierce: true });
    if (L.kind === "single") {
      L.cd = 1.15;
      fire(Math.max(-1.6, Math.min(1.6, -side)), 11);
      sfx("bolt", 0.3, 1.2);
    } else {
      L.cd = 0.55;
      for (const o of VOLLEY) fire(o, 11);
      sfx("bolt", 0.32, 1.35);
    }
  }
  for (const P of hall.plates) {
    const cyc = PLATE.idle + PLATE.warn + PLATE.burst, prev = P.t;
    P.t = (P.t + dt) % cyc;
    const inWarn = P.t >= PLATE.idle && P.t < PLATE.idle + PLATE.warn, inBurst = P.t >= PLATE.idle + PLATE.warn;
    if (inWarn && prev < PLATE.idle) sfx("door", 0.25, 1.7);
    if (inBurst && prev < PLATE.idle + PLATE.warn) { sfx("bolt", 0.4, 0.9); P.hit = false; }
    P.holeMat.color.setHex(inWarn ? (Math.floor(P.t * 16) % 2 ? 0xffb060 : 0xe06030) : 0x0c0807);
    P.g.position.x = (P.x0 + P.x1) / 2 + (inWarn ? Math.sin(P.t * 70) * 0.03 : 0);
    const k = inBurst ? (P.t - PLATE.idle - PLATE.warn) / PLATE.burst : 0;
    const h = inBurst ? Math.min(1, k * 3) * (k > 0.7 ? (1 - k) / 0.3 : 1) : 0;
    for (const s of P.spikes) s.position.y = -1.4 + h * 1.45;
    const on = p.x > P.x0 - 0.2 && p.x < P.x1 + 0.2 && p.z > P.z0 - 0.2 && p.z < P.z1 + 0.2;
    if (inBurst && on && !P.hit && !busy && game.hurtPlayer(2, { x: p.x, z: p.z + 0.01, pierce: true })) P.hit = true;
  }
  const G = hall.giant;
  const near = Math.hypot(p.x - G.x, p.z - G.z) < 16;
  if (near || G.on) {
    G.t += dt;
    if (!G.on && G.t >= GIANT.period - GIANT.warn) { G.on = true; G.hit = false; sfx("door", 0.5, 0.45); }
    G.warn.visible = G.on;
    G.warn.material.opacity = G.flying ? 0.5 : 0.2 + 0.25 * Math.abs(Math.sin(G.t * 9));
    if (G.t >= GIANT.period) {
      if (!G.flying) { G.flying = true; G.pos = -1; G.a.visible = true; sfx("swing", 0.9, 0.35); sfx("bolt", 0.6, 0.6); game.shake(0.4, 0.3); }
      G.pos += GIANT.speed * dt;
      G.a.position.set(G.x + G.dx * G.pos, G.gy + 1.2, G.z + G.dz * G.pos);
      const ox = p.x - G.x, oz = p.z - G.z;
      const along = ox * G.dx + oz * G.dz, side = Math.abs(ox * G.dz - oz * G.dx);
      if (!G.hit && !busy && side < GIANT.half + 0.3 && along < G.pos && along > G.pos - GIANT.len) {
        if (game.hurtPlayer(GIANT.dmg, { x: p.x - G.dx, z: p.z - G.dz, pierce: true })) { G.hit = true; game.shake(0.6, 0.3); }
      }
      if (G.pos > GIANT.run + GIANT.len + 4) { G.flying = false; G.on = false; G.t = 0; G.a.visible = false; G.warn.visible = false; }
    }
  } else G.t = Math.min(G.t, GIANT.period - GIANT.warn - 0.3);
}

// ---------- the wooden gate on the forest road ----------
function poseGate(obj) {
  const k = obj.userData.k || 0, e = 1 - Math.pow(1 - k, 3);
  const [dl, dr] = obj.userData.doors;
  dl.rotation.y = 1.45 * e; dr.rotation.y = -1.45 * e;
  obj.userData.lock.visible = k <= 0;
}
async function openForestGate(game) {
  const st = game.state;
  await game.say("숲으로 가는 나무 문. 촌장에게 받은 열쇠를 자물쇠에 꽂았다.");
  st.flags.forestOpen = true;
  syncWorld(game, false);
  sfx("door", 0.9);
  game.shake(0.15, 0.2);
  game.toast("숲 문이 열렸다");
  game.saveGame && game.saveGame();
}

// ---------- the white wolf's reward ----------
async function wolfReward(game) {
  const st = game.state;
  await game.wait(0.6);
  await game.say(["흰 늑대가 길게 울부짖더니, 선돌 사이에 쓰러졌다.", "숨이 멎은 자리에 서리처럼 흰 송곳니 하나가 남았다."]);
  sfx("levelup", 0.8);
  // the white fang: the blade bites deeper (+1 damage) and the body holds out longer (+2 max HP)
  st.smith += 1;
  st.maxHp = st.maxHp + 2;
  st.hp = st.maxHp;
  st.flags.wolfFang = true;
  game.toast("백랑의 송곳니를 얻었다 — 공격력 +1, 최대 체력 +2", 4);
  await game.say(["백랑의 송곳니를 얻었다.", "쥐는 순간 손끝까지 차가운 힘이 스며든다. (공격력 +1, 최대 체력 +2)"]);
  game.saveGame && game.saveGame();
}

// ---------- the witch's ward ----------
// a curtain of green light across the doorway to the ritual room; it fades when she kneels (syncWorld)
function buildWard() {
  if (C.ward) return;
  const x = 130, z0 = 90, z1 = 96, y = ground(131, 93);
  const mat = basic(0x9ef06a, { opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(z1 - z0, 4.2), mat);
  mesh.rotation.y = Math.PI / 2;
  mesh.position.set(x, y + 2.1, (z0 + z1) / 2);
  mesh.layers.set(LAYERS.FX);
  R.scene.add(mesh);
  C.ward = { mesh, box: addBox(x, (z0 + z1) / 2, 0.6, (z1 - z0) / 2, 4, false) };
}

// ---------- the white wolf's gift: a way to the plaza before Gwanghwamun ----------
// Once the wolf is dead a light opens in its den; an on-screen button (or E / Enter / pad X) takes the hero
// to a small separate zone far east of the map, and "돌아가기" brings them back to the den.
const PLAZA_IN = { x: PLAZA.x, z: PLAZA.z + 62, yaw: Math.PI }; // at the south end of the plaza, facing the gate
export const DEN_BACK = { x: WOLF_DEN.x, z: WOLF_DEN.z + 3.5, yaw: Math.PI };
export function warpOption(game) {
  const st = game.state, p = game.player;
  if (!st || !p || game.mode !== "play" || game.locked) return null;
  if (p.x > 1500) return { label: "돌아가기", go: leavePlaza };
  if (st.flags.wolfDone && Math.hypot(p.x - WOLF_DEN.x, p.z - WOLF_DEN.z) < WOLF_DEN.r + 3) return { label: "???", go: toPlaza }; // the destination stays a mystery until the hero arrives
  return null;
}
async function toPlaza(game) {
  sfx("heal", 0.7, 0.6);
  game.flashWhite(0.6, 0.6);
  await game.fade(1, 0.6);
  if (game.encounter) endEncounter(game, false);
  game.lock = null;
  game.clearShots();
  game.teleport(PLAZA_IN.x, PLAZA_IN.z, PLAZA_IN.yaw);
  game.cam.pitch = 0.22;
  await game.wait(0.25);
  await game.fade(0, 0.9);
  if (!game.state.flags.plazaSeen) {
    game.state.flags.plazaSeen = true;
    await game.say(["…눈부신 빛이 걷히자, 처음 보는 거대한 돌문이 눈앞에 서 있다.", "둥글게 뚫린 문 셋, 붉은 기둥, 하늘로 휘어 오른 처마… 재도, 시든 풀도 보이지 않는다.", "(광화문 앞이다. '돌아가기'를 누르면 흰 늑대의 굴로 돌아간다.)", "…문 앞에서 사물놀이패가 판을 벌이고 있다. 꽹과리 소리가 하늘을 찢는다."]);
  }
}
async function leavePlaza(game) {
  sfx("heal", 0.6, 0.8);
  await game.fade(1, 0.6);
  game.teleport(DEN_BACK.x, DEN_BACK.z, DEN_BACK.yaw);
  await game.wait(0.2);
  await game.fade(0, 0.7);
  await game.say("…다시 흰 늑대의 굴이다. 이끼 낀 선돌 사이로 바람이 분다.");
}
// a pale shaft of light in the den once the wolf is dead
export function animateDen(game, dt) {
  const st = game.state;
  if (!st) return;
  if (!C.denLight) {
    const g = new THREE.Group();
    const col = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, 9, 20, 1, true), basic(0xe8f4ff, { opacity: 0.18, depthWrite: false, side: THREE.FrontSide })); // front faces only, so standing in it does not wash the screen
    col.position.y = 4.5; g.add(col);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.9, 32), basic(0xcfe8ff, { opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; g.add(ring);
    g.traverse((o) => o.layers.set(LAYERS.FX));
    g.position.set(WOLF_DEN.x, ground(WOLF_DEN.x, WOLF_DEN.z), WOLF_DEN.z);
    R.scene.add(g);
    C.denLight = { g, col, ring };
  }
  const L = C.denLight;
  L.g.visible = !!st.flags.wolfDone;
  if (L.g.visible) { L.col.rotation.y += dt * 0.6; L.col.material.opacity = 0.14 + 0.06 * Math.sin(game.time * 2.2); L.ring.scale.setScalar(1 + 0.08 * Math.sin(game.time * 3)); }
  if (C.ward && C.ward.mesh.visible) C.ward.mesh.material.opacity = 0.22 + 0.1 * Math.sin(game.time * 4);
}
