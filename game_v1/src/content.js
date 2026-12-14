// Story content: who is in each room, what they say, scripted events and endings.
import { IMG, RS, toScreen, sfx, playBgm, hash2, input, duck, audio } from "./engine.js";
import { ROOMS, canStand } from "./world.js";
import { makeEnemy, drawSprite, popClones, drawEnemy, drawPlayer } from "./actors.js";
import * as GW from "./gwevent.js"; // hidden plaza event (Cheolhwa)
import * as CM from "./cheolmissile.js"; // the summon's hint tail (DESIGN_ADD 5.5)
import * as MD from "./mood.js"; // WP-09 lane 2: story-moment camera hold / hard cuts
import { buildRoom } from "./world.js"; // WP-09 lane 2: match cut to the v0 frame

const TAU = Math.PI * 2;
// the mural room's four turning pedestals (world positions on the 30-tile grid)
// WP-08: P2, P1, P1', P2' around the axis (screen left to right, so piece 1 is still the leftmost)
const PEDESTALS = [[11, 18], [8, 14], [14, 8], [18, 11]];
const PEDESTAL_X = (i) => PEDESTALS[i][0], PEDESTAL_Y = (i) => PEDESTALS[i][1];
const CULTISTS = ["raider", "gate", "owner", "guard"];
export const anySpared = (st) => CULTISTS.some((k) => ["spared", "freed", "captured"].includes(st.cult[k]));

const KNEEL_SPR = { raider: "cultist_kneel", guard: "witch_kneel", gate: "gateknight_kneel", owner: "owner_kneel" };
const KNEEL_LINE = {
  raider: ["교단원: 크윽… 재의 제단에서… 일어난 자를…", "교단원: …믿지… 마라…"],
  gate: ["문지기 기사: …그분이 말씀하신 자가…", "문지기 기사: …너였나."],
  owner: ["짐승지기: 그만…! 이 아이만은… 제발.", "짐승지기: 이 아이는 아무 죄도 없어…"],
  guard: ["마녀: 크흐흐… 분신도, 뼈다귀들도… 다 흩어졌구나.", "마녀: …우두머리님께는… 가지 마라. 그분만은… 부탁이다…"],
};
const STICK = { gs: "커다란 막대기", mace: "울퉁불퉁한 몽둥이" };
const FATE_ASK = {
  raider: "교단원이 무릎을 꿇고 고개를 떨군다. …어떻게 할까?",
  gate: "문지기 기사가 무릎을 꿇었다. 더는 싸울 뜻이 없다. …어떻게 할까?",
  owner: "짐승지기가 쓰러진 곰 곁에 무릎을 꿇고 떨고 있다. …어떻게 할까?",
  guard: "마녀가 지팡이를 떨군 채 무릎을 꿇었다. 분신들은 연기처럼 흩어졌다. …어떻게 할까?",
};
// sparing pays in truth rather than strength: each one left alive lets slip a piece of it
const SPARE_LINE = {
  raider: ["검을 거두었다.", "교단원: …왜 살려 주지? 그 검을 든 자가…", "교단원: 우리 교단은 그 검을 '시드는 칼'이라 부른다. 그것이 지나간 자리엔 풀 한 포기 안 남지."],
  gate: ["검을 거두었다.", "문지기 기사: …어리석군. 그래도… 고맙다.", "문지기 기사: 그 칼날의 붉은 금… 나는 전에 본 적이 있다. 수도원 벽화 속, 뿔 달린 자의 손에서."],
  owner: ["검을 거두었다.", "짐승지기: …고마워. 고마워…", "짐승지기: 이 아이가 처음으로 겁에 질려 울었던 날… 네가 재의 제단에서 깨어난 날이었어."],
  guard: ["검을 거두었다.", "마녀: …살려 두겠다고? 크흐… 묘한 놈이로군. 가거라, 나는 말리지 않겠다.", "마녀: 우두머리님은 너를 죽이려는 게 아니다. 잠재우려는 거다. 그 차이를 알아 둬라."],
};
const SPARED_ECHO = {
  raider: "네가 살려 보낸 습격자가 피를 토하며 여기까지 와서 전했다. 네가 오고 있다고.",
  gate: "문지기 기사는 끝내 수도원 문을 지켰다. …너를 지나 보낸 걸 후회하면서.",
  owner: "짐승지기는 곰을 데리고 숲 깊이 숨었다. 네가 지나간 길을 피해서.",
  guard: "무덤의 마녀는 내게 말했다. 네 눈이 아직 사람의 눈이라고.",
};
const MURAL_PIECE = ["검을 든 검은 형상이 걷는다", "그 발밑의 땅이 시든다", "하늘에서 빛이 내려온다", "빛이 검은 형상을 땅 아래로 누른다"];
const spareCount = (st) => CULTISTS.filter((k) => ["spared", "freed", "captured"].includes(st.cult[k])).length;
const killCount = (st) => CULTISTS.filter((k) => ["dead", "hanged"].includes(st.cult[k])).length;

function npc(sprite, x, y, talk, o = {}) {
  return {
    kind: "npc", sprite, x, y, r: 0.22, home: { x, y }, talk, act: talk || null,
    flip: hash2(Math.round(x * 10), Math.round(y * 10)) % 2 === 0, wt: Math.random() * 2, ...o,
  };
}
function obj(x, y, act, o = {}) { return { kind: "obj", x, y, r: 1.2, act, ...o }; }
function note(x, y, key, lines) {
  return obj(x, y, async (game) => { sfx("pickup", 0.7); game.state.notes[key] = true; await game.say(lines); }, { sprite: "scroll", r: 1.0 });
}
const campfireAt = (x, y) => obj(x, y, campfire, { r: 1.35 });

// ---------- WP-09 lane 2: camera language for story moments (shots.md 1.1 E3, 1.2, 4) ----------
// E3: a boss intro starts at whichever comes first — the hero reaches the intro point T (2.5 tiles), the hero's
// first swing, or 2.5 s after entering. Until then everyone stays frozen and the hero moves freely. Then a story
// hard cut: the sound dips first (0.15 s), the camera snaps to the story frame with the letterbox already in.
function introWhen(game, T, body) {
  const room = game.room, t0 = game.time;
  (async () => {
    for (;;) {
      await game.wait(0.05);
      if (game.room !== room || game.mode !== "play") return;
      const p = game.player;
      if (game.scripting || game.dialog || game.menu || game.paused) continue;
      if ((T && Math.hypot(p.x - T[0], p.y - T[1]) < 2.5) || p.state === "attack" || game.time - t0 >= 2.5) break;
    }
    await game.script(async () => {
      const boss = game.enemies.find((e) => e.boss);
      if (audio.musDuck) duck(audio.musDuck, -14, 0.02, 0.15, 0.35, "cut");
      await game.wait(0.15);
      const fr = MD.storyFrame(game.room, boss);
      if (fr && !(T && Math.hypot(game.player.x - T[0], game.player.y - T[1]) < 2.5)) keepHeroInFrame(fr, game.player, boss);
      MD.holdFrame(game, fr, true);
      bossSizeFix(game, boss); // MS-10
      try { await body(); } finally { MD.releaseFrame(game); }
    });
  })();
}
// the hero is not at T: slide the frame's focus toward the hero until the hero sits in the middle 60%
// (x 34..306, y 51..204 of 340x255; the frame centre is toScreen(focus).y - 18)
function keepHeroInFrame(fr, p, boss) {
  const f0 = { x: fr.x, y: fr.y }, z0 = fr.z;
  const at = (q, fx, fy, z, dy) => { const a = toScreen(q.x, q.y), b = toScreen(fx, fy); return [170 + (a.x - b.x) * z, 127.5 + (a.y - dy - (b.y - 18)) * z]; };
  const inBox = ([x, y], m) => x >= 340 * m && x <= 340 * (1 - m) && y >= 24 + 207 * m && y <= 231 - 207 * m;
  // smallest move of the focus toward the hero (then a wider frame) that keeps both the hero (middle 60%) and the boss
  // (inside the letterboxed frame) on screen
  for (let z = z0; z >= 0.749; z -= 0.05) {
    for (let k = 0; k <= 0.6001; k += 0.05) {
      const fx = f0.x + (p.x - f0.x) * k, fy = f0.y + (p.y - f0.y) * k;
      if (inBox(at(p, fx, fy, z, 12), 0.2) && (!boss || inBox(at(boss, fx, fy, z, 20), 0.08))) { fr.x = fx; fr.y = fy; fr.z = +z.toFixed(2); return; }
    }
  }
  fr.x = (p.x + f0.x) / 2; fr.y = (p.y + f0.y) / 2; fr.z = 0.75;
}
// MS-10: drawn height of an actor (union of the image rectangles its draw call lays down), no pixels touched
function drawnHeight(fn) {
  let y0 = Infinity, y1 = -Infinity;
  const spy = new Proxy({}, {
    get: (t, k) => k === "drawImage" ? (im, ...a) => {
      const y = a.length >= 8 ? a[5] : a[1], h = a.length >= 8 ? a[7] : a.length >= 4 ? a[3] : im.height;
      if (h > 0) { y0 = Math.min(y0, y); y1 = Math.max(y1, y + h); }
    } : k === "canvas" ? { width: 1, height: 1 } : () => ({ addColorStop() {} }),
    set: () => true,
  });
  try { fn(spy); } catch (e) { return 0; }
  return y1 > y0 ? y1 - y0 : 0;
}
// the boss reads at least 1.15x the hero in its intro frame (and keeps that size for the fight; body only).
// The leader is exempt: he is the hero's twin in height (D-08, D-139).
function bossSizeFix(game, boss) {
  if (!boss || boss.type === "leader" || boss.introScale) return;
  // WP-06 A (6), code lane 1: the new bear / wolf art is already drawn at boss size; the bear shows off reared up for 0.8 s instead
  if (boss.type === "bear" || boss.type === "wolf") { if (boss.type === "bear") { boss.introPose = "rear1"; boss.introPoseUntil = game.time + 0.8; } return; }
  const bh = drawnHeight((g) => drawEnemy(g, boss, game)), hh = drawnHeight((g) => drawPlayer(g, game));
  if (bh > 8 && hh > 8 && bh < 1.15 * hh) boss.introScale = Math.min(1.35, (1.15 * hh) / bh);
  game.msLog = { boss: boss.type, bossH: Math.round(bh), heroH: Math.round(hh), scale: boss.introScale || 1 };
}
// truth / mural match cut (D-08, D-140): the same frame jumps to the v0 waking frame for a beat and back
async function matchCutV0(game, secs) {
  const keep = { room: game.room, enemies: game.enemies, npcs: game.npcs, objs: game.objs, shots: game.shots, x: game.player.x, y: game.player.y, face: game.player.face, hold: game.camHold, lb: game.lb };
  const back = MD.storyFrame(game.room);
  MD.holdFrame(game, back, true);
  await game.wait(0.25);
  game.room = buildRoom("v0", game.state);
  game.enemies = []; game.npcs = []; game.objs = []; game.shots = [];
  game.player.x = 12.5; game.player.y = 19; game.player.face = { x: 1, y: -1 }; // on slab A, where it woke
  MD.holdFrame(game, MD.storyFrame(game.room), true);
  sfx("door", 0.2, 0.45);
  await game.wait(secs);
  Object.assign(game, { room: keep.room, enemies: keep.enemies, npcs: keep.npcs, objs: keep.objs, shots: keep.shots });
  game.player.x = keep.x; game.player.y = keep.y; game.player.face = keep.face;
  MD.holdFrame(game, back, true);
  await game.wait(0.3);
  if (keep.hold) { game.camHold = keep.hold; keep.hold.snap = true; } else MD.releaseFrame(game);
  game.lb = keep.lb;
}

export function controlsHint() {
  // UI-CH D-160 1.4: one line per device, by the last-used device
  const d = input.last;
  return (d === "touch" ? "왼쪽 스틱 이동 (끝까지 밀면 달리기) · 공격 · 구르기 · 조사 · ≡ 메뉴"
    : d === "pad" ? "왼스틱/십자키 이동 · 스틱 끝까지 달리기 · A 공격 · B 구르기 · X 조사 · Start 메뉴"
    : "WASD/방향키 이동 · Shift 달리기 · J/Space/클릭 공격 · K/우클릭 구르기 · E 조사 · Esc 메뉴 · M 배경음악") + CM.hintTail(window.__game);
}

// ---------- room population ----------
export function populate(game, id) {
  const st = game.state, cleared = !!st.cleared[id];
  const E = (t, x, y, o) => { const e = makeEnemy(t, x, y, o); game.enemies.push(e); return e; };
  const room = game.room;
  switch (id) {
    // all positions are on the 30x30 room grid (the old 10x10 spots times RS = 3)
    case "v0":
      if (!st.weapon) game.objs.push(obj(13.5, 15, pickSword, { sprite: "sword", r: 1.1 }));
      if (st.loop > 0) game.objs.push(obj(12.5, 19, (g) => g.say([`돌바닥에 손톱으로 긁은 자국이 있다.`, `세어 보니… ${st.loop}개.`]), { r: 1.0 }));
      break;
    case "v1": {
      const raid = st.cult.raider === null;
      if (st.river === "saved") game.npcs.push(npc("fisher", 21, 14, talkFisher, { cower: raid }));
      game.npcs.push(npc("elder", 8, 10.5, talkElder, { cower: raid }));
      game.npcs.push(npc("villager_f", 18.5, 12.5, talkVillagerF, { cower: raid }));
      game.npcs.push(npc("villager_m", 11.5, 20, talkVillagerM, { cower: raid }));
      if (st.progress < 2) {
        game.npcs.push(npc("kid_boy", 13.3, 10.7, talkKidBoy, { wander: 1.5, cower: raid }));
        game.npcs.push(npc("kid_girl", 14.7, 11.3, talkKidGirl, { wander: 1.5, cower: raid }));
      }
      if (st.cult.raider === "captured") game.npcs.push(npc("cultist_bound", 22.5, 19.5, talkPrisoner, { noTurn: true })); // WP-05 H7 (7): the captive at the gallows is drawn bound (code lane 1)
      if (raid) {
        E("cultist", 15.0, 14.4, { cultist: "raider", hp: 6 });
        E("bandit", 10.8, 19.8);
        E("bandit", 22.8, 10.8);
        room.lockFight = true; room.lockAll = true;
        room.lockMsg = "마을 사람들을 두고 갈 수는 없다.";
      }
      break;
    }
    case "v2":
      game.npcs.push(npc("innkeeper", 10.5, 8.6, talkInn));
      if (st.progress < 2) game.npcs.push(npc("smith", 22.5, 8.2, talkSmith));
      else game.objs.push(obj(22.5, 7.2, (g) => g.say(["화로가 차갑게 식어 있다.", "대장장이는 보이지 않는다."])));
      game.npcs.push(npc("kid_girl", 14.4, 19.8, async (g) => g.say("…!"), { hideTo: { x: 6.6, y: 10.8 } }));
      break;
    case "w0":
      // out in the current, but within reach of the bank (the river is 9 tiles wide here)
      if (st.river == null) game.objs.push(obj(7.2, 14.7, rescueFisher, { spr: "fisher_drown", r: 2.3, bob: true }));
      break;
    case "v3":
      game.objs.push(obj(19.5, 10.5, (g) => g.say(["이정표가 서 있다.", "왼쪽 위 — 버려진 수도원", "오른쪽 위 — 숯 굽는 숲", "오른쪽 아래 — 옛 왕의 무덤"])));
      break;
    case "m0":
      if (!cleared) { E("bandit", 15.6, 12.6); E("bandit", 19.2, 21.3); E("bandit", 10.2, 16.2); }
      break;
    case "m1":
      // the shield leans by the entrance, just out of the first launcher's lane
      game.objs.push(obj(26.2, 16.6, pickShield, { sprite: "shield", r: 1.0, shield: true }));
      resetHallTraps(game);
      break;
    case "m2":
      game.objs.push(campfireAt(16.5, 16.5));
      game.objs.push(note(15, 19, "m2", ["찢어진 쪽지가 떨어져 있다.", "「…대마왕… …깨워야 한다.」", "「서둘러라. 그분께서 길을 아신다.」", "나머지는 찢겨 나가 읽을 수 없다."]));
      if (!cleared) { E("dog", 21.9, 9.9, { cower: true }); E("dog", 22.2, 18.0, { cower: true }); }
      break;
    case "m3":
      if (st.cult.gate === null) {
        E("gateknight", 11.5, 11.5, { cultist: "gate", shieldHp: 10, frozen: true });
        // two cult spearmen guard their master
        E("spearman", 9.5, 14.5, { frozen: true }); E("spearman", 14.5, 9.5, { frozen: true }); // WP-08: mirror pair on the axis
        room.lockFight = true; room.lockMsg = "물러설 수 없다.";
      }
      break;
    case "f0":
      game.objs.push(campfireAt(19.5, 19.5));
      if (!cleared) { E("bandit", 15.6, 10.8); E("bandit", 10.8, 16.8); }
      break;
    case "f1": if (!cleared) { E("dog", 19.5, 13.5); } break;
    case "f2":
      // the forest mid-boss: the bandit chief with the double-bladed axe holds this clearing until he falls
      if (!st.flags.axeDown) { E("axechief", 15, 13.5, { frozen: true }); room.lockFight = true; room.lockMsg = "도끼 든 사내가 길을 막고 있다."; }
      if (!cleared) { E("dog", 19.5, 15.0); }
      break;
    case "f3":
      game.objs.push(note(20.4, 19.2, "f3", ["나무 둥치에 낡은 쪽지가 못 박혀 있다.", "「숲 깊은 곳, 흰 전설의 늑대가 산다.」", "「숯쟁이 오두막 뒤 좁은 길로는 절대 들어가지 마라.」"]));
      if (!cleared) { E("dog", 16.5, 16.5); E("bandit", 12.0, 10.5); }
      break;
    case "f5":
      if (!st.flags.wolfDone) { E("wolf", 15, 11.5, { frozen: true }); room.lockFight = true; room.lockMsg = "흰 늑대가 길을 막고 있다."; }
      break;
    case "f4":
      game.objs.push(note(7.8, 7.8, "f4", ["숯쟁이의 수첩이다.", "「그것이 다시 걷는다.」", "「우리는 그것을 막아야 한다.」", "「재의 제단에서 깨어난 자를 따르지 마라. 그자가 지나간 곳은 시든다.」"]));
      if (st.cult.owner === null) {
        game.npcs.push(npc("owner", 10, 10, null, { owner: true }));
        E("bear", 13.5, 13.5, { frozen: true });
        room.lockFight = true; room.lockMsg = "물러설 수 없다.";
      }
      break;
    case "ts":
      // the only thing of the tomb above ground: a stairway down into the earth
      game.objs.push(obj(15.0, 15.6, descendTomb, { r: 1.6 }));
      break;
    case "t0":
      game.objs.push(obj(3.4, 14.0, climbTomb, { r: 1.3 }));
      game.objs.push(campfireAt(13.5, 10.5));
      game.objs.push(note(11.5, 12, "t0", ["벽 틈에 도굴꾼의 쪽지가 끼워져 있다.", "「안쪽 묘실엔 마녀가 산다. 놈은 여럿으로 갈라진다.」", "「그림자가 있는 놈이 진짜다. 눈이 붉게 번뜩이는 놈.」", "「…뼈다귀들이 일어나면, 무조건 도망쳐라.」"]));
      if (!cleared) { E("xbow", 22.5, 13.8); E("xbow", 19.2, 22.8); E("skeleton", 17.5, 18.5); E("skeleton", 21.5, 8.5); }
      break;
    case "t1":
      for (let i = 0; i < 4; i++) game.objs.push(obj(PEDESTAL_X(i), PEDESTAL_Y(i), (g) => turnPedestal(g, i), { r: 1.3, pedestal: i }));
      if (st.flags.mural) room.openGates = true;
      break;
    case "t2":
      // the campfire is the witch's: it only welcomes the hero once she is beaten
      if (st.cult.guard !== null) game.objs.push(campfireAt(15, 15));
      game.objs.push(note(19.5, 7.8, "t2", ["봉인된 두루마리다. 글씨가 또렷하다.", "「빛의 수호자를 다시 깨워라.」", "「오직 사자만이 의식을 마칠 수 있다.」", "「사자를 지켜라. 무슨 일이 있어도.」"]));
      if (st.cult.guard === null) {
        E("witch", 11, 11, { cultist: "guard", frozen: true });
        room.lockFight = true; room.lockMsg = "마녀가 길을 막고 있다.";
      }
      break;
    case "t3": {
      // WP-08: one candle burns for each cultist the hero spared (mood.js draws the flame)
      let lit = spareCount(st);
      for (const pr of room.props) if (pr.kind === "ms_candles") pr.lit = lit-- > 0;
    }
      if (anySpared(st)) {
        E("leader", 17.5, 12.5, { frozen: true });
        room.lockFight = true; room.lockMsg = "물러설 수 없다.";
      } else {
        game.objs.push(obj(17.5, 12.5, null, { spr: "messenger_dead" }));
      }
      break;
    case "gw":
      game.objs.push(obj(9.2, 9.2, (g) => g.say(["돌로 쌓은 높은 석축에 무지개문 셋. 가운데 문이 가장 크다.", "그 위로 두 층의 문루가 서 있다. 붉은 기둥, 처마 밑을 덮은 푸른 단청, 회색 기와지붕.", "현판은 어둠에 묻혀 글씨가 보이지 않는다. …문은 굳게 닫혀 있다."]), { r: 2.4 }));
      for (const [x, y] of [[5.5, 12.6], [12.6, 5.5]]) game.objs.push(obj(x, y, (g) => g.say(["돌로 깎은 해치가 대좌 위에 웅크리고 앉아 있다. 머리에 뿔이 하나.", "옳고 그름을 가린다는 짐승. …불을 누른다고도 했던가. 이곳엔 재가 내리지 않는다."]), { r: 1.3 }));
      // two gate guards (sumunjang) flank the woldae steps; their tiles block movement
      for (const [x, y, spr] of [[8.5, 10.6, "sumunjang"], [10.6, 8.5, "sumunjang_r"]]) {
        game.objs.push(obj(x, y, (g) => g.say(["수문장이 창을 세운 채 꼼짝도 하지 않는다.", "수문장: …날이 저물었소. 문은 내일 아침 북이 울려야 열리오.", "수문장: 육조거리 관아들도 이미 문을 닫았소. 갈 길이 있거든 서두르시오."]), { spr, r: 1.2 }));
        game.room.blocked[Math.floor(y)][Math.floor(x)] = true;
      }
      break;
  }
}

// ---------- entering rooms ----------
export async function onEnter(game, id, info) {
  const st = game.state, f = st.flags;
  if (info && info.lost) await game.say(ROOMS[id].area === "river"
    ? ["…강을 따라 한참을 헤맸다.", "정신을 차려 보니 아까 그 강가로 돌아와 있다."]
    : ["…길을 잃었다.", "정신을 차려 보니 숲 어귀로 돌아와 있다."]);
  const boss = () => game.enemies.find((e) => e.boss);
  switch (id) {
    case "v0":
      if (!f.v0) { f.v0 = true; game.toast(controlsHint, 7); } // a function: rebuilt if the device changes while shown
      break;
    case "w0":
      if (st.river == null && !f.riverSeen) { f.riverSeen = true; sfx("hurt", 0.4, 1.3); await game.say(["…사, 살려 줘…!", "강물 한가운데서 누군가 허우적거리고 있다."]); }
      break;
    case "v1":
      // the square withers a little more each time a dungeon falls
      if ((f.villageWither || 0) < st.progress) { f.villageWither = st.progress; game.witherAround(5 * RS, 5 * RS, (1.2 + st.progress * 1.1) * RS); }
      if (st.cult.raider === null) {
        if (!f.raidSeen) {
          f.raidSeen = true;
          await game.say(st.river === "saved"
            ? ["어부: 저분이오! 강에서 날 건져 준 분이!", "마을 사람: 구세주님이시오? 교단 놈들이 또 왔소! 제발 도와주시오!"]
            : ["마을 사람: 교단이다! 교단 놈들이 또 왔어!", "마을 사람: 거기… 처음 보는 사람! 누군지 몰라도 도와주시오!"]);
        }
      } else if (st.cult.raider === "captured" && !f.capSeen) {
        f.capSeen = true;
        await game.say(["마을 남자: 구세주님! 그때 습격 왔던 교단 놈을 붙잡았소.", "마을 남자: 교수대에 묶어 뒀으니, 다음에 길을 떠나시면 바로 매달 거요."]);
      } else if (st.cult.raider === "hanged" && !f.hangSeen) {
        f.hangSeen = true;
        await game.say("교수대의 밧줄이 바람에 흔들린다.");
      }
      break;
    case "f0":
      // the prisoner hangs only once you have seen him bound, so the choice to free him is never missed
      if (st.cult.raider === "captured" && f.capSeen) st.cult.raider = "hanged";
      if (!f.f0) { f.f0 = true; await game.say(["매캐한 숯 냄새가 숲을 덮고 있다.", "땅바닥에 커다란 짐승의 발자국이 찍혀 있다."]); }
      break;
    case "m1":
      if (!f.m1) { f.m1 = true; await game.say(["끝이 보이지 않는 구덩이 위로 좁은 돌길이 구불구불 이어진다.", "돌길 곳곳에 화살이 박혀 있다… 입구에 커다란 방패가 하나 기대어 있다."]); }
      break;
    case "m3":
      if (st.cult.gate === null) introWhen(game, [16, 16], async () => { // WP-09 lane 2: E3 intro at T / first swing / 2.5 s
        await game.bossFocus(boss());
        await game.say(["문지기 기사: …돌아가라.", "문지기 기사: 이 너머는 그분의 것이다. 너 같은 자가 발 들일 곳이 아니다."]);
        await game.bossCard(boss());
        boss().frozen = false;
        for (const e of game.enemies) e.frozen = false;
      });
      break;
    case "f4":
      if (st.cult.owner === null) introWhen(game, [16.5, 16.5], async () => {
        await game.bossFocus(boss());
        await game.say(["짐승지기: …여기까지 왔구나.", "짐승지기: 이 아이는 건드리지 마. 제발, 돌아가."]);
        await game.bossCard(boss());
        sfx("roar");
        game.shake(3, 0.4);
        boss().frozen = false;
      });
      break;
    case "f2":
      if (!st.flags.axeDown && boss()) introWhen(game, null, async () => {
        await game.bossFocus(boss());
        await game.say(["양날도끼를 멘 덩치 큰 산적이 길을 막아선다.", "산적 두목: 어이, 거기. 이 숲은 내 사냥터다.", "산적 두목: 지나가고 싶으면… 목을 두고 가라!"]);
        await game.bossCard(boss());
        sfx("roar", 0.4, 1.3);
        boss().frozen = false;
      });
      break;
    case "f5":
      if (!st.flags.wolfDone && boss()) introWhen(game, null, async () => {
        await game.bossFocus(boss());
        await game.say(["좁은 길 끝, 이끼 낀 선돌 사이에 거대한 흰 늑대가 엎드려 있다.", "푸른 눈이 천천히 이쪽을 향한다. …곰과는 비교도 안 되는 기운이다."]);
        const c = await game.choose("흰 늑대와 싸울까?", ["싸운다", "물러난다"]);
        if (c !== 0) {
          await game.say("…아직은 때가 아니다. 조용히 뒷걸음질 쳤다.");
          MD.releaseFrame(game); game.lb = 0;
          await game.goRoom("f4", "ne");
          return;
        }
        sfx("roar", 0.9, 0.6);
        game.shake(4, 0.5);
        await game.say("흰 늑대: 아우우우우——!");
        await game.bossCard(boss());
        boss().frozen = false;
        game.updateBgm();
      });
      break;
    case "ts":
      if (!f.ts) { f.ts = true; await game.say(["풀이 우거진 언덕에 낡은 무덤 몇 기가 흩어져 있다.", "그 한가운데, 땅속으로 이어지는 돌계단이 시커먼 입을 벌리고 있다.", "옛 왕의 무덤은… 이 아래 묻혀 있는 모양이다."]); }
      break;
    case "t0":
      if (!f.t0) { f.t0 = true; await game.say(["돌계단을 한참 내려왔다. 흙과 바위로 된 벽 사이로 나무뿌리가 천장에서 늘어져 있다.", "몇 개 안 되는 횃불이 어둠을 겨우 밀어내고 있다."]); }
      break;
    case "t2":
      if (st.cult.guard === null && boss()) introWhen(game, [14, 14], async () => {
        await game.bossFocus(boss());
        await game.say(["흙벽에 뿌리가 얽힌 묘실. 보랏빛 도깨비불 사이로 누군가 지팡이를 짚고 서 있다.", "마녀: 크흐흐… 재의 제단에서 일어난 자로구나.", "마녀: 우두머리님께서 의식을 마치실 때까지, 아무도 이 아래로는 못 지나간다.", "마녀: 일어나라, 이 무덤에 잠든 옛 병사들아!"]);
        await game.bossCard(boss());
        sfx("bolt", 0.6, 0.4);
        game.shake(3, 0.4);
        boss().frozen = false;
        game.updateBgm();
      });
      break;
    case "gw":
      GW.onEnterPlaza(game);
      if (!f.gwSeen) { f.gwSeen = true; await game.say(["…눈을 뜨자, 흙을 다져 놓은 넓은 길 한가운데 서 있었다.", "길 양옆으로 기와 얹은 담장과 관아 지붕이 늘어서 있다. 길 끝에는 무지개문 셋을 품은 커다란 궁궐 문.", "그 뒤로 화강암 봉우리가 저녁 하늘에 솟아 있다. …광화문 앞, 육조거리. 어째서인지 그 이름이 떠올랐다.", GW.ARRIVAL_LINE]); }
      break;
    case "t1":
      if (!f.t1) { f.t1 = true; await game.say(["벽에 커다란 벽화가 걸려 있다. 조각들이 뒤섞여 있다.", "네 개의 받침대를 돌리면 조각을 맞출 수 있을 것 같다."]); }
      break;
    case "t3":
      if (anySpared(st)) introWhen(game, null, async () => {
        await game.bossFocus(boss());
        await game.say(["흰 머리의 나그네가 원 한가운데 서 있다. 재의 제단에서 함께 깨어났던 그자다.", "우두머리: …왔구나. 재의 제단에서 함께 깨어난 자여.", "우두머리: 조금만, 조금만 더 있으면 의식이 끝난다.", "우두머리: 너를 들일 수는 없다!"]);
        await game.bossCard(boss());
        boss().frozen = false;
      });
      else {
        await endingA(game);
      }
      break;
  }
}

export function exitBlock(game, id, edge) {
  const st = game.state;
  if (id === "v0" && !st.weapon) return "맨손으로 나서기엔… 무언가 두고 가는 것 같다.";
  if (id === "w0" && st.river == null) return "…살려 달라는 소리가 등 뒤에서 들린다.";
  if (id === "v3" && edge === "ne" && !st.flags.forestOpen && st.progress < 2) return st.flags.forestKey ? null : st.progress < 1 ? "숲으로 가는 나무 문이 굳게 잠겨 있다. 먼저 수도원으로 가야겠다." : "숲으로 가는 나무 문이 굳게 잠겨 있다. …마을 촌장이라면 열쇠를 갖고 있을지도 모른다.";
  if (id === "v3" && edge === "se" && st.progress < 2) return "무덤으로 가는 길은 무너진 돌더미에 막혀 있다.";
  if (id === "t1" && edge === "sw" && !st.flags.mural) return "돌문이 굳게 닫혀 있다. 벽화와 관련이 있는 것 같다.";
  return null;
}

// ---------- per-frame room logic ----------
export function update(game, dt) {
  const room = game.room, id = room.id;
  if (id === "m1" && game.launchers) updateLaunchers(game, dt);
  // the locked forest gate at the crossroads: the elder's key opens it the first time the hero walks up to it
  if (id === "v3" && game.state.flags.forestKey && !game.state.flags.forestOpen && !game.scripting && game.player.y < 4.5 && Math.abs(game.player.x - 15) < 4.5) game.script(() => openForestGate(game));
  if (id === "f4") {
    const bear = game.enemies.find((e) => e.type === "bear");
    if (bear && bear.state === "flee" && !bear.frozen && (bear.t > 5 || bear.hp <= bear.maxHp - 4)) {
      bear.state = "wait";
      game.script(async () => {
        sfx("whistle");
        await game.say(["짐승지기: 도망치지 마!", "짐승지기: …미안해. 싸워 줘."]);
        sfx("roar");
        game.shake(3, 0.4);
        bear.state = "prowl"; bear.t = 0; bear.cool = 0.8;
      });
    }
  }
}

// ---------- enemy outcomes ----------
export function onEnemyDown(game, e) {
  const st = game.state;
  if (e.cultist) {
    e.state = "kneel"; e.t = 0; e.kb = null; e.stun = 0; e.moving = false;
    e.sprite = KNEEL_SPR[e.cultist];
    st.cult[e.cultist] = "kneel";
    sfx("kneel");
    if (e.type === "witch") {
      // the illusions fade, the risen dead fall back to bones, the curses in the air die out
      e.alpha = 1; e.intangible = false; e.invuln = 0;
      popClones(game);
      for (const o of game.enemies) if (o.type === "skeleton" && o.state !== "dying") { o.state = "dying"; o.t = 0; o.intangible = true; }
      game.shots = [];
      game.fx = game.fx.filter((f) => !["hexmark", "gravemark"].includes(f.kind));
      if (!game.objs.some((o) => o.act === campfire)) game.objs.push(campfireAt(15, 15));
    }
    if (e.cultist === "gate") {
      st.progress = Math.max(st.progress, 1);
      // the spearmen lose heart when their master kneels
      for (const o of game.enemies) if (o.type === "spearman" && o.state !== "dying") { o.state = "dying"; o.t = 0; }
      if (st.cult.raider === "spared") { st.cult.raider = "captured"; game.toast("…멀리 마을 쪽이 소란스럽다.", 3); }
    }
    game.updateBgm();
    game.script(async () => { await game.say(KNEEL_LINE[e.cultist]); await decideFate(game, e); if (e.cultist === "gate") await returnToCross(game); });
    return true;
  }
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
  if (e.type === "bear") {
    e.state = "down"; e.t = 0; e.sprite = "bear_down"; e.intangible = true; e.moving = false; e.kb = null;
    sfx("roar", 0.6, 0.7);
    st.progress = Math.max(st.progress, 2);
    const owner = game.npcs.find((n) => n.owner);
    if (owner) owner.hidden = true;
    const p = game.player;
    const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
    let ox = e.x + (dx / d) * 0.95, oy = e.y + (dy / d) * 0.95;
    if (!canStand(game.room, ox, oy, 0.22)) { ox = e.x; oy = e.y + 0.6; }
    const kneeler = makeEnemy("cultist", ox, oy, { cultist: "owner", sprite: "owner_kneel", state: "kneel", hp: 1 });
    game.enemies.push(kneeler);
    st.cult.owner = "kneel";
    game.gainExp(8);
    game.updateBgm();
    game.script(async () => {
      sfx("kneel"); await game.say(KNEEL_LINE.owner); await decideFate(game, kneeler);
      // the path behind the hut stays open: the hero may look around before going back
      const c = await game.choose("이제 어떻게 할까?", ["갈림길로 돌아간다", "숲을 더 둘러본다"]);
      if (c === 0) await returnToCross(game);
    });
    return true;
  }
  if (e.type === "leader") {
    e.state = "kneel"; e.t = 0; e.sprite = "messenger_kneel"; e.alpha = 1; e.intangible = false; e.kb = null;
    st.progress = 3;
    game.shots = [];
    game.script(() => truthScene(game, e));
    return true;
  }
  return false;
}

// A beaten cultist kneels and waits for the verdict. Ask outright, so it never
// reads as just another body on the floor.
// a cleared dungeon sends the hero back to the crossroads
async function returnToCross(game) {
  await game.wait(0.7);
  await game.say("…이곳에서 할 일은 끝났다. 갈림길로 돌아간다.");
  sfx("heal", 0.5, 0.7);
  await game.goRoom("v3", null, { x: 15, y: 16.6 });
}
// WP-09 lane 2 (MS-08, shots 1.2): the verdict is a story hard cut — sound dips first, then a fixed z1.3 frame with
// the kneeling one on the lower-right third point and the hero up-left of them (the high/low diagonal), letterbox
// in at once, the choice inside the bottom band. Near a story axis (within 4 tiles) the frame snaps to the axis.
async function fateFrame(game, e) {
  if (audio.musDuck) duck(audio.musDuck, -14, 0.02, 0.15, 0.35, "cut");
  await game.wait(0.15);
  const p = game.player, z = 1.3;
  // nobody's face hides behind a big body: if the kneeler sits behind the downed bear (or any other big actor),
  // they shuffle round to its front side first
  for (const o of game.enemies) {
    if (o === e || o.dead || !(o.boss || o.type === "bear") || Math.hypot(o.x - e.x, o.y - e.y) > 2) continue;
    if (e.x + e.y > o.x + o.y + 0.9) continue;
    let best = null;
    for (const [ax, ay] of [[1.1, 0.4], [0.4, 1.1], [1.0, 1.0], [1.4, -0.2], [-0.2, 1.4]]) {
      const q = { x: o.x + ax, y: o.y + ay };
      if (canStand(game.room, q.x, q.y, 0.22) && (!best || Math.hypot(q.x - p.x, q.y - p.y) < Math.hypot(best.x - p.x, best.y - p.y))) best = q;
    }
    if (best) { e.x = best.x; e.y = best.y; }
  }
  // hero one step up-left of the kneeler on screen (if he can stand there), facing them
  const clearOf = (q) => canStand(game.room, q.x, q.y, p.r || 0.22) && !game.enemies.some((o) => o !== e && !o.dead && (o.boss || o.type === "bear") && Math.hypot(o.x - q.x, o.y - q.y) < 1.4);
  const want = [[-1.6, -0.3], [-0.3, -1.6], [-1.3, -1.3], [-1.6, 0.6]].map(([a, b]) => ({ x: e.x + a, y: e.y + b })).find(clearOf);
  if (want && Math.hypot(p.x - want.x, p.y - want.y) > 0.4) { p.x = want.x; p.y = want.y; }
  const d = Math.hypot(e.x - p.x, e.y - p.y) || 1; p.face = { x: (e.x - p.x) / d, y: (e.y - p.y) / d };
  // focus so that the kneeler lands on (2/3 W, 2/3 of the usable band 24..231)
  const ks = toScreen(e.x, e.y), sx = 340 * 2 / 3, sy = 24 + 207 * 2 / 3;
  let cx = ks.x - (sx - 170) / z, cy = ks.y - 10 - (sy - 127.5) / z + 18; // screen point the camera centres (before the -18)
  const o = toScreen(0, 0), X = cx - o.x, Y = cy - o.y;
  let fx = (X / 16 + Y / 8) / 2, fy = (Y / 8 - X / 16) / 2;
  const ms = game.room.def.ms;
  if (ms && ms.axis !== null && Math.abs(e.x - e.y - ms.axis) < 4) { const m = (fx + fy) / 2; fx = m + ms.axis / 2; fy = m - ms.axis / 2; }
  MD.holdFrame(game, { x: fx, y: fy, z }, true);
  document.getElementById("dlg").classList.add("fate");
}
function fateDone(game) { document.getElementById("dlg").classList.remove("fate"); MD.releaseFrame(game); game.lb = 0; }
async function decideFate(game, e) {
  const st = game.state;
  if (e.dead || st.cult[e.cultist] !== "kneel") return;
  await fateFrame(game, e);
  let c;
  try { c = await game.choose(FATE_ASK[e.cultist], ["숨을 끊는다", "살려 둔다"]); } finally { fateDone(game); }
  if (c === 0) { game.finishCultist(e); return; }
  st.cult[e.cultist] = "spared";
  if (e.cultist === "raider" && st.progress >= 1) st.cult.raider = "captured";
  sfx("ui", 0.6, 0.8);
  await game.say(SPARE_LINE[e.cultist]);
}

// ---------- talk ----------
async function talkElder(game) {
  const st = game.state;
  if (game.room.locked) return game.say("촌장: 히익…!");
  if (st.cult.raider === "kneel") return game.say(["촌장: …끝장을 내 주시오.", "촌장: 저놈들은 사람이 아니오. 짐승이오."]);
  if (st.progress === 0) {
    if (st.river === "saved") return game.say(["촌장: 그대가… 어부 녀석을 강에서 건져 냈다는 그 구세주인가.", "촌장: 교단이 대마왕을 깨우려 하오. 놈들 때문에 마을이 이 꼴이 됐지.",
      "촌장: 놈들은 버려진 수도원에서 내려오오. 갈림길에서 왼쪽 위 길이오.", "촌장: 부디 우리를 구해 주시오, 구세주여."]);
    return game.say(["촌장: 그대는… 처음 보는 얼굴이구려. 어디서 왔소?", "촌장: …말하기 싫으면 묻지 않겠소. 교단 놈들을 쫓아 준 것만으로도 고마우니.",
      "촌장: 교단이 대마왕을 깨우려 하오. 놈들은 버려진 수도원에서 내려오지. 갈림길에서 왼쪽 위 길이오.", "촌장: …부디 우리를 도와주시오, 나그네여."]);
  }
  if (st.progress === 1 && !st.flags.forestKey) {
    await game.say(["촌장: 수도원의 문지기를 쓰러뜨렸다니…! 정말 해내셨구려.", "촌장: …그대에게 부탁이 하나 더 있소.", "촌장: 갈림길 오른쪽 위, 숯 굽는 숲 말이오. 그 숲은 위험해서 우리가 나무 문을 달아 잠가 두었소.",
      "촌장: 그런데 그 숲 깊은 곳에 교단의 짐승지기가 눌러살고 있소. 짐승들을 부려 마을 가축을 물어 가지.", "촌장: 이번 기회에… 그놈을 죽여 주시오.", "촌장: 이게 숲 문 열쇠요. 부디 조심하시오."]);
    st.flags.forestKey = true;
    sfx("pickup", 0.8);
    game.toast("숲 문 열쇠를 얻었다");
    game.saveGame && game.saveGame();
    return game.say("숲은 사람을 홀린다고 했다. 짐승 발자국을 따라가면 길을 잃지 않는다고.");
  }
  if (st.progress === 1) return game.say(["촌장: 숲 문 열쇠는 잘 갖고 계시오?", "촌장: 짐승지기 놈을… 꼭 처치해 주시오.", "촌장: 숲은 사람을 홀리지. 짐승 발자국을 따라가면 길을 잃지 않을 거요."]);
  if (st.progress === 2) return game.say(["촌장: 남은 건 옛 왕의 무덤뿐이오. 우두머리가 거기서 의식을 치른다더군.", "촌장: …그대가 다녀간 뒤로 밭이 말라 가오.", "촌장: 우연이겠지요. 암, 우연이고말고."]);
  return game.say("촌장: ……");
}
async function talkVillagerF(game) {
  const st = game.state;
  if (game.room.locked) return game.say("마을 여자: 사, 살려 주세요…!");
  if (st.progress >= 2) return game.say("마을 여자: 가, 가까이 오지 마세요…!");
  if (st.progress === 1) return game.say(["마을 여자: 광장의 풀이 하룻밤 새 누렇게 됐어요.", "마을 여자: 구세주님이 수도원에 다녀오신 그날 밤에요… 우연이겠죠?"]);
  if (st.lv >= 4) return game.say(["마을 여자: 요즘 들어 풀이고 나무고 다 말라 죽어요.", "마을 여자: …역병이 또 도는 걸까요."]);
  if (st.river === "saved") return game.say(["마을 여자: 어부네 아들이 그러는데, 강에서 구세주님이 나타나셨대요!", "마을 여자: 이제 살았어요. 정말이에요."]);
  return game.say(["마을 여자: 교단을 쫓아낸 나그네가 있다더니… 당신이군요.", "마을 여자: 어디서 오셨는지는 몰라도, 고마워요."]);
}
async function talkVillagerM(game) {
  const st = game.state;
  if (game.room.locked) return game.say("마을 남자: 놈들을 쫓아 주시오!");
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
  if (game.room.locked) return game.say("사내아이: 엄마아…!");
  if (st.progress === 0 && st.lv < 3) return game.say(["사내아이: 구세주 놀이 하자! 내가 구세주야!", "사내아이: 에잇! 대마왕은 물러가라!"]);
  return game.say(["사내아이: 이제 구세주 놀이 안 해. 괴물 놀이 해.", `사내아이: 봐, 괴물은 이렇게 ${STICK[st.weapon]}를 들고 다닌대.`, "사내아이: 크아앙!"]);
}
async function talkKidGirl(game) {
  const st = game.state;
  if (game.room.locked) return game.say("계집아이: 무서워…");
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

// ---------- objects ----------
async function campfire(game, o) {
  const c = await game.choose("모닥불이 타고 있다. 쉬어 갈까?", ["쉰다", "그만둔다"]);
  if (c !== 0) return;
  const st = game.state;
  await game.fade(0.75, 0.4);
  st.hp = st.maxHp;
  game.witherAround(o.x, o.y, 2.6 * RS);
  for (const pr of game.room.props) if (pr.kind === "herb" && Math.hypot(pr.x + 0.5 - o.x, pr.y + 0.5 - o.y) < 3.5 * RS) pr.wither = 1;
  const area = ROOMS[game.room.id].area;
  for (const rid of Object.keys(ROOMS)) if (ROOMS[rid].area === area && rid !== game.room.id) st.cleared[rid] = false;
  await game.wait(0.3);
  await game.fade(0, 0.5);
  game.heal(0);
  game.saveGame();
  await game.say(["몸이 가벼워졌다. …불 주위의 풀이 바싹 말라 있다.", "(여기까지 기록했다)"]);
}
// ---------- the river ----------
async function rescueFisher(game, o) {
  const st = game.state;
  await game.say(["어부: 사, 살려 줘…! 발이… 안 닿아…!"]);
  const c = await game.choose("물살이 거세다. 손을 뻗으면 닿을 것 같다. …어떻게 할까?", ["손을 뻗는다", "내버려 둔다"]);
  game.objs = game.objs.filter((x) => x !== o);
  if (c === 0) {
    st.river = "saved";
    sfx("pickup", 0.6, 0.8);
    const p = game.player;
    const n = npc("fisher", Math.max(3.4 * RS, p.x), p.y + (p.y < 5 * RS ? 0.9 : -0.9), null);
    game.npcs.push(n);
    await game.say(["강가에 엎드려 손을 뻗었다. …붙잡았다!", "젖은 몸을 뭍으로 끌어올렸다."]);
    await game.say([
      "어부: 콜록, 콜록…! 사, 살았다…", "어부: 고맙소, 정말 고맙소. 그물을 걷다가 발을 헛디뎌서…",
      "어부: …그 갑옷, 그 검. 혹시 저 아래 선돌 무리 쪽에서 오는 길이오?", "어부: 거긴 밤마다 이상한 불이 켜지던 곳인데… 아, 아니오. 은인한테 무슨 소리를.",
      "어부: 마을을 찾으시오? 이 강을 거슬러 오른쪽 위로만 올라가시오. 갈대밭을 지나면 바로 우리 마을이오.",
      "어부: 나는 먼저 뛰어가서 사람들한테 알리겠소. 구세주가 나타나셨다고!",
    ]);
    game.npcs = game.npcs.filter((x) => x !== n);
    await game.say("어부는 젖은 몸으로 강을 거슬러 뛰어갔다.");
  } else {
    st.river = "left";
    await game.say(["…손을 거두었다.", "허우적거리던 손이 하나, 그리고 둘… 물살에 삼켜졌다.", "강물은 아무 일도 없었다는 듯 흘러간다."]);
  }
}
async function talkFisher(game) {
  const st = game.state;
  if (game.room.locked) return game.say("어부: 으, 은인 양반! 저놈들 좀…!");
  if (st.progress === 0) return game.say(["어부: 은인 양반! 마을 사람들한테 다 말해 뒀소.", "어부: 강에서 날 건져 준 구세주가 오셨다고. 다들 반가워할 거요."]);
  if (st.progress === 1) return game.say(["어부: 요즘 강이 이상하오. 물고기들이 배를 뒤집고 떠오르지 뭐요.", "어부: 은인 양반이 지나간 그 강가부터… 아, 아니오. 별일 아니겠지."]);
  return game.say(["어부: …은인 양반. 그날 당신이 걸어 나온 선돌 무리 말이오.", "어부: 거기서 흰 머리 나그네가 불을 피우는 걸 봤다는 사람이 있소.", "어부: 그래도 나는 믿소. 당신이 날 건져 줬으니까."]);
}

async function pickSword(game, o) {
  const st = game.state;
  await game.say(["제단 앞 잿더미에 커다란 검 한 자루가 꽂혀 있다.", "검은 칼날을 따라 붉은 금이 핏줄처럼 뻗어 있다.", "손잡이를 쥐자… 손에 꼭 맞는다. 오래 쥐어 온 것처럼."]);
  st.weapon = "gs";
  game.objs = game.objs.filter((x) => x !== o);
  sfx("clang", 0.5, 0.6);
  game.shake(2, 0.2);
  await game.say(`대검을 손에 넣었다. (${input.last === "touch" ? "공격 버튼" : input.last === "pad" ? "A" : "J/Space/클릭"}: 공격)`); // UI-CH D-160
}
async function pickShield(game, o) {
  game.player.carrying = o;
  o.hidden = true;
  sfx("clang", 0.4, 0.7);
  if (!game.state.flags.shieldTip) {
    game.state.flags.shieldTip = true;
    await game.say(["커다란 방패를 들었다. 무겁다.", `방패를 든 동안에는 휘두를 수 없다. (${input.last === "touch" ? "조사 버튼으로" : input.last === "pad" ? "X로" : "E로"} 내려놓기)`]); // UI-CH D-160
  }
}
async function turnPedestal(game, i) {
  const st = game.state;
  if (st.flags.mural) return game.say("벽화는 이미 완성되었다.");
  st.mural[i] = (st.mural[i] + 1) % 4;
  sfx("door", 0.25, 1.8);
  // each panel shows one beat of the old story; turning them is assembling the truth
  game.toast(`${i + 1}번째 조각: ${MURAL_PIECE[st.mural[i]]}`, 2.4);
  if (st.mural.every((v, k) => v === k)) {
    st.flags.mural = true;
    game.room.openGates = true;
    await game.wait(0.4);
    sfx("door", 0.9);
    game.shake(2, 0.6);
    await matchCutV0(game, 0.4); // WP-09 lane 2: mural whole -> the v0 circle in the same frame for a beat (shots 4)
    await game.say(["벽화가 완성되었다.", "빛을 두른 이가 뿔 달린 검은 형상을 땅 아래로 누르고 있다.", "그 아래 새겨진 글귀 —", "「빛의 수호자가 그것을 봉인한다」", "어딘가에서 돌문이 열리는 소리가 들렸다."]);
  }
}

// ---------- big scenes ----------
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
  game.feathers = { x: e.x, y: e.y, t: 0 };
  await game.say(["우두머리: …역시, 너였구나."]);
  await matchCutV0(game, 0.5); // WP-09 lane 2: truth match cut, t3 frame -> v0 waking frame -> back (D-08, D-140)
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
  ]);
  const c = await game.choose("우두머리: …선택해라, 재의 제단에서 일어난 자여.", ["죽인다", "살린다"]);
  game.feathers = null;
  if (c === 0) await endingB(game);
  else await endingC(game);
}

async function endingA(game) {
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
  if (st.cult.guard === "spared") after.push("무덤의 마녀는 다시는 죽은 자를 깨우지 않았다. 땅속 무덤에는 이제 나무뿌리만 자란다.");
  await game.cut("end_c", ["사자는 비틀거리며 일어나, 끊긴 노래를 이었다.", "무덤 천장이 갈라지고 빛이 쏟아져 내렸다.", "빛의 수호자가 내려와 내게 손을 얹었다.", "몸이 돌처럼 식어 간다. …이상하게도, 편안했다.", ...after, "잿더미 아래에서 작은 싹이 돋았다."]);
  await game.endCard("결말 C", "봉인");
}

// ---------- drawing extras ----------
const ASH = { f2: [0.35, 0.62], f3: [0.45, 0.8] };
const EP = { ne: { x: 5 * RS, y: 0.4 }, sw: { x: 5 * RS, y: 10 * RS - 0.4 }, nw: { x: 0.4, y: 5 * RS }, se: { x: 10 * RS - 0.4, y: 5 * RS } };
function buildPrints(room) {
  const m = room.def.maze || (room.id === "f0" ? { from: "sw", to: "ne" } : null);
  if (!m) return [];
  const a = EP[m.from], b = EP[m.to];
  const h = hash2(room.id.charCodeAt(1) * 13, 7);
  const c = { x: (5 + ((h % 5) - 2) * 0.7) * RS, y: (5 + (((h >> 3) % 5) - 2) * 0.7) * RS };
  const ash = ASH[room.id];
  const pts = [];
  let prev = null;
  // footsteps keep their stride (0.45 tiles); the trail is just longer
  const STEPS = 400 * RS;
  for (let i = 0; i <= STEPS; i++) {
    const u = i / STEPS;
    const x = (1 - u) ** 2 * a.x + 2 * (1 - u) * u * c.x + u * u * b.x;
    const y = (1 - u) ** 2 * a.y + 2 * (1 - u) * u * c.y + u * u * b.y;
    if (prev && Math.hypot(x - prev.x, y - prev.y) < 0.45) continue;
    const tx = prev ? x - prev.x : b.x - a.x, ty = prev ? y - prev.y : b.y - a.y;
    const tl = Math.hypot(tx, ty) || 1;
    const side = pts.length % 2 ? 1 : -1;
    const inAsh = ash && u >= ash[0] && u <= ash[1];
    pts.push({ x: x - (ty / tl) * 0.14 * side, y: y + (tx / tl) * 0.14 * side, a: inAsh ? 0.1 : 0.8, u });
    prev = { x, y };
  }
  room.ash = ash ? (() => {
    const u = (ash[0] + ash[1]) / 2;
    return { x: (1 - u) ** 2 * a.x + 2 * (1 - u) * u * c.x + u * u * b.x, y: (1 - u) ** 2 * a.y + 2 * (1 - u) * u * c.y + u * u * b.y };
  })() : null;
  return pts;
}

export function drawFloorExtras(g, game, t) {
  const room = game.room, p = game.player;
  if (room.def.circle) drawChalkRing(g, room.def.circle, t);
  if (room.prints === undefined) room.prints = buildPrints(room);
  if (room.ash) {
    const q = toScreen(room.ash.x, room.ash.y);
    for (let k = 0; k < 3; k++) {
      g.fillStyle = `rgba(120,114,108,${0.28 - k * 0.07})`;
      g.beginPath();
      g.ellipse(Math.round(q.x), Math.round(q.y), (26 + k * 9) * RS, (13 + k * 4.5) * RS, 0, 0, TAU);
      g.fill();
    }
  }
  for (const pr of room.prints) {
    const x = pr.x, y = pr.y;
    const s = toScreen(x, y);
    const sx = Math.round(s.x), sy = Math.round(s.y);
    g.fillStyle = `rgba(196,184,160,${pr.a * 0.75})`;
    g.fillRect(sx - 1, sy, 3, 2);
    g.fillRect(sx - 2, sy - 1, 1, 1);
    g.fillRect(sx, sy - 2, 1, 1);
    g.fillRect(sx + 2, sy - 1, 1, 1);
  }
  if (room.def.ritual) {
    const alive = game.enemies.some((e) => e.type === "leader");
    const base = alive ? 0.35 : 0.12;
    const C0 = room.n / 2; // the ring sits in the middle of the hall, RS times its old size
    for (const [r, n] of [[2.3 * RS, 72 * RS], [1.6 * RS, 52 * RS], [0.6 * RS, 20 * RS]]) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        const q = toScreen(C0 + Math.cos(a) * r, C0 + Math.sin(a) * r);
        g.fillStyle = `rgba(230,200,130,${base + 0.15 * Math.sin(t * 2 + i * 0.5)})`;
        g.fillRect(Math.round(q.x), Math.round(q.y), 1, 1);
      }
    }
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + t * 0.05;
      for (let s = 0; s < 14 * RS; s++) {
        const r = (0.6 + (s / (14 * RS)) * 1.7) * RS;
        const q = toScreen(C0 + Math.cos(a) * r, C0 + Math.sin(a) * r);
        g.fillStyle = `rgba(230,200,130,${base * 0.6})`;
        g.fillRect(Math.round(q.x), Math.round(q.y), 1, 1);
      }
    }
  }
}

function flame(g, x, y, t, k) {
  x = Math.round(x); y = Math.round(y);
  const f = (s) => Math.floor((Math.sin(t * 13 + s + x) + 1) * 1.2);
  g.fillStyle = "#8c2a14"; g.fillRect(x - 3, y - 2, 7, 3);
  g.fillStyle = "#d0601c"; g.fillRect(x - 2, y - 4 - f(1), 5, 4 + f(1));
  g.fillStyle = "#f0b040"; g.fillRect(x - 1, y - 5 - f(2), 3, 4);
  g.fillStyle = "#fff0b0"; g.fillRect(x, y - 3 - f(3), 1, 2);
  if (k > 1 && Math.sin(t * 7 + x) > 0.5) { g.fillStyle = "#e07a2a"; g.fillRect(x + f(4) - 1, y - 9 - f(5), 1, 1); }
}

export function extraDrawables(game, t) {
  const list = [];
  if (game.room.id === "m1" && game.launchers) hallDrawables(game, list);
  if (game.room.id === "v3") gateDrawable(game, list);
  if (game.room.id === "gw") list.push(...GW.drawables(game, t));
  for (const pr of game.room.props) {
    if (pr.kind === "campfire" && !pr.out) { // (WP-08: the bandits' camp fire in m0 is out)
      const p = toScreen(pr.x + 0.5, pr.y + 0.5);
      list.push({ depth: pr.x + pr.y + 1.05, draw: (g) => flame(g, p.x, p.y - 1, t, 2) });
    } else if (pr.kind === "torch") {
      const im = IMG.prop.torch;
      const p = toScreen(pr.x + 0.5, pr.y + 0.5);
      list.push({ depth: pr.x + pr.y + 1.05, draw: (g) => flame(g, p.x, p.y + 3 - im.height + 5, t, 2) });
    } else if (pr.kind === "torchstand") {
      const im = IMG.prop.torchstand;
      const p = toScreen(pr.x + 0.5, pr.y + 0.5);
      list.push({ depth: pr.x + pr.y + 1.05, draw: (g) => flame(g, p.x, p.y + 3 - im.height + 7, t, 2) });
    } else if (pr.kind === "brazier") {
      const im = IMG.prop.brazier;
      const p = toScreen(pr.x + 0.5, pr.y + 0.5);
      list.push({ depth: pr.x + pr.y + 1.05, draw: (g) => flame(g, p.x, p.y + 3 - im.height + 4, t, 1) });
    }
  }
  return list;
}

let mural64 = null;
export function drawOverlay(g, game, t) {
  if (game.room.id !== "t1" || game.camHold || (game.lbV || 0) > 0.05) return; // (WP-09 lane 2: the panel steps aside while a story frame holds)
  const st = game.state;
  if (!mural64) {
    mural64 = document.createElement("canvas");
    mural64.width = 64; mural64.height = 64;
    const mg = mural64.getContext("2d");
    mg.imageSmoothingEnabled = true; mg.imageSmoothingQuality = "high";
    mg.drawImage(IMG.cg.mural, 0, 0, 64, 64);
  }
  const X = 268, Y = 24, S = 64;
  const solved = st.flags.mural;
  g.fillStyle = "#0e0a08"; g.fillRect(X - 3, Y - 3, S + 6, S + 6);
  g.fillStyle = solved ? `rgba(220,190,110,${0.6 + 0.3 * Math.sin(t * 3)})` : "#5a4636";
  g.fillRect(X - 2, Y - 2, S + 4, 1); g.fillRect(X - 2, Y + S + 1, S + 4, 1);
  g.fillRect(X - 2, Y - 2, 1, S + 4); g.fillRect(X + S + 1, Y - 2, 1, S + 4);
  for (let i = 0; i < 4; i++) g.drawImage(mural64, st.mural[i] * 16, 0, 16, 64, X + i * 16, Y, 16, 64);
  if (!solved) {
    g.fillStyle = "#0e0a08";
    for (let i = 1; i < 4; i++) g.fillRect(X + i * 16, Y, 1, S);
    const p = game.player;
    for (let i = 0; i < 4; i++) {
      if (Math.hypot(p.x - PEDESTAL_X(i), p.y - PEDESTAL_Y(i)) < 1.3) {
        g.fillStyle = `rgba(230,200,120,${0.5 + 0.3 * Math.sin(t * 6)})`;
        g.fillRect(X + i * 16, Y + S + 3, 16, 1);
      }
    }
  }
}

// one line of where to go next, in the elder's voice (pause menu)
export function objective(st) {
  if (!st.weapon) return "제단 앞 잿더미에 무언가 꽂혀 있다.";
  if (st.cult.raider === null && !st.flags.raidSeen) {
    if (st.river === "saved") return "어부: 이 강을 거슬러 오른쪽 위로만 올라가시오. 갈대밭을 지나면 마을이오.";
    if (st.river === "left") return "사람 사는 곳을 찾아야 한다. …길을 물을 사람은 이제 없다.";
    return "들판 너머에서 물소리가 들린다.";
  }
  if (st.cult.raider === null) return "마을에 비명이 들린다. 광장으로.";
  if (st.progress === 0) return "촌장: 갈림길에서 왼쪽 위, 버려진 수도원이오.";
  if (st.progress === 1 && !st.flags.forestKey) return "마을로 돌아가 촌장에게 수도원 일을 알리자.";
  if (st.progress === 1) return "촌장: 갈림길 오른쪽 위 숲 문을 열쇠로 열고, 숲의 짐승지기를 처치해 주시오.";
  if (st.progress === 2 && !st.flags.mural) return "촌장: 갈림길 오른쪽 아래, 옛 왕의 무덤이오. 무덤은 땅속에 묻혀 있고, 언덕 위 돌계단으로만 내려갈 수 있다더군.";
  return "무덤 가장 깊은 곳으로.";
}

// the chalk ring of the ritual you woke up in: pale rings and spokes, a faint red pulse
function drawChalkRing(g, c, t) {
  const pulse = 0.5 + 0.5 * Math.sin(t * 1.3);
  // c is already on the 30-tile grid; the rings are RS times their old radius
  for (const [r, n] of [[3.3 * RS, 110 * RS], [2.7 * RS, 90 * RS], [1.2 * RS, 40 * RS]]) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const q = toScreen(c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r);
      g.fillStyle = `rgba(226,218,200,${0.42 + 0.1 * Math.sin(i * 1.7)})`;
      g.fillRect(Math.round(q.x), Math.round(q.y), 2, 1);
    }
  }
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU + 0.2;
    for (let s = 0; s < 18 * RS; s++) {
      const r = (1.2 + (s / (18 * RS)) * 1.5) * RS;
      const q = toScreen(c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r);
      g.fillStyle = `rgba(170,40,30,${0.18 + 0.2 * pulse})`;
      g.fillRect(Math.round(q.x), Math.round(q.y), 1, 1);
    }
  }
}

// ---------- the arrow hall ----------
// A winding walkway over a pit, one trap per stretch:
//   volley launchers (two) rise from the pit and rake the whole width; the shield is the answer
//   a single-shot launcher looses one arrow at a time at the hero; sidestep or block it
//   a plate of holes spits arrows straight up on a beat; read the warning and time the crossing
//   the giant arrow sweeps across the last stretch; a red line on the floor warns before each pass
const VOLLEY = [-1.3, -0.87, -0.43, 0, 0.43, 0.87, 1.3];
const PLATE = { idle: 1.1, warn: 0.75, burst: 0.45 };
const GIANT = { period: 3.2, warn: 1.1, speed: 22, len: 4.2, half: 0.95, dmg: 3 };
function resetHallTraps(game) {
  const def = game.room.def;
  game.launchers = (def.launchers || []).map((l, i) => ({ ...l, i, up: 0, shown: false, cd: 0 }));
  game.plates = (def.floorTraps || []).map((f, i) => ({ ...f, t: i * 0.6, hit: false }));
  game.giant = def.giant ? { ...def.giant, t: 0, on: false, hit: false } : null;
}
function updateLaunchers(game, dt) {
  const p = game.player;
  const busy = game.scripting > 0;
  for (const L of game.launchers) {
    const dx = p.x - L.x, dy = p.y - L.y;
    const along = dx * L.dx + dy * L.dy, side = dx * L.dy - dy * L.dx;
    if (!L.shown && along > 0 && along < L.wake && Math.abs(side) < 2.6) {
      L.shown = true; L.cd = L.kind === "single" ? 0.5 : 0.25;
      sfx("door", 0.55, 0.55); sfx("clang", 0.4, 0.8);
      game.shake(2, 0.2);
      game.spark(L.x, L.y, 8, "#8a7a68");
    }
    if (!L.shown) continue;
    L.up = Math.min(1, L.up + dt / 0.35);
    L.flash = Math.max(0, (L.flash || 0) - dt);
    if (L.up < 1 || busy) continue;
    L.cd -= dt;
    if (L.cd > 0 || along < -2 || along > 30) continue;
    L.flash = 0.12;
    const px = -L.dy, py = L.dx; // across the lane
    const fire = (o, sp) => game.shots.push({ kind: "arrow", fly: true, pierce: true, x: L.x + L.dx * 1.6 + px * o, y: L.y + L.dy * 1.6 + py * o, vx: L.dx * sp, vy: L.dy * sp, dmg: 2, life: 3.4 });
    if (L.kind === "single") {
      // one arrow down the line the hero is walking on, then a breath to step aside
      L.cd = 1.15;
      fire(Math.max(-1.3, Math.min(1.3, -side)), 9);
      sfx("bolt", 0.3, 1.2);
    } else {
      L.cd = 0.55;
      for (const o of VOLLEY) fire(o, 8.5);
      sfx("bolt", 0.32, 1.35);
    }
  }
  // floor plates: idle, rattle and glow, then arrows burst up through the holes
  for (const P of game.plates) {
    const cyc = PLATE.idle + PLATE.warn + PLATE.burst;
    const prev = P.t;
    P.t = (P.t + dt) % cyc;
    const inWarn = P.t >= PLATE.idle && P.t < PLATE.idle + PLATE.warn;
    const inBurst = P.t >= PLATE.idle + PLATE.warn;
    if (inWarn && prev < PLATE.idle) sfx("door", 0.25, 1.7);
    if (inBurst && prev < PLATE.idle + PLATE.warn) { sfx("bolt", 0.4, 0.9); P.hit = false; }
    const on = p.x > P.x0 - 0.15 && p.x < P.x1 + 0.15 && p.y > P.y0 - 0.15 && p.y < P.y1 + 0.15;
    if (inBurst && on && !P.hit && !busy) {
      // arrows from below: a shield held in front does not help here
      if (game.hurtPlayer(2, { x: p.x, y: p.y + 0.01, pierce: true })) P.hit = true;
    }
  }
  // the giant arrow
  const G = game.giant;
  if (G) {
    const near = Math.hypot(p.x - G.x, p.y - G.y) < 14;
    if (near || G.on) {
      G.t += dt;
      if (!G.on && G.t >= GIANT.period - GIANT.warn) { G.on = true; G.hit = false; sfx("door", 0.5, 0.45); }
      if (G.t >= GIANT.period) {
        if (!G.flying) { G.flying = true; G.pos = -1.5; sfx("swing", 0.9, 0.35); sfx("bolt", 0.6, 0.6); game.shake(2, 0.25); }
        G.pos += GIANT.speed * dt;
        // the shaft covers [pos - len, pos] along its path; its width is the band the floor warned about
        const ox = p.x - G.x, oy = p.y - G.y;
        const along = ox * G.dx + oy * G.dy, side = Math.abs(ox * G.dy - oy * G.dx);
        if (!G.hit && !busy && side < GIANT.half + 0.2 && along < G.pos && along > G.pos - GIANT.len) {
          if (game.hurtPlayer(GIANT.dmg, { x: p.x - G.dx, y: p.y - G.dy, pierce: true })) { G.hit = true; game.shake(4, 0.3); }
        }
        if (G.pos > 16 + GIANT.len) { G.flying = false; G.on = false; G.t = 0; }
      }
    } else G.t = Math.min(G.t, GIANT.period - GIANT.warn - 0.3);
  }
}
function hallDrawables(game, list) {
  for (const L of game.launchers) list.push({ depth: L.x + L.y + 0.5, draw: (g) => drawLauncher(g, L) });
  for (const P of game.plates) list.push({ depth: P.x0 + P.y0 - 0.5, draw: (g) => drawPlate(g, P) });
  const G = game.giant;
  if (G && G.on) {
    list.push({ depth: -1, draw: (g) => drawGiantWarn(g, G) });
    if (G.flying) { const h = G.x + G.dx * G.pos + G.y + G.dy * G.pos; list.push({ depth: h + 0.6, draw: (g) => drawGiant(g, G) }); }
  }
}
function drawLauncher(g, L) {
  const im = IMG.prop.arrowtrap;
  if (!im || !L.shown) return;
  const q = toScreen(L.x, L.y);
  const k = L.up, rise = (1 - k) * (im.height + 6);
  g.save();
  g.beginPath(); g.rect(q.x - 40, q.y - im.height - 30, 80, im.height + 30 + 6); g.clip();
  g.drawImage(im, q.x - im.width / 2, q.y - im.height + 4 + rise);
  if (L.flash > 0) { g.globalAlpha = L.flash / 0.12; g.fillStyle = "#ffd9a0"; g.beginPath(); g.arc(q.x, q.y - im.height * 0.55 + rise, 5, 0, Math.PI * 2); g.fill(); }
  if (L.kind === "single") { g.globalAlpha = 1; g.fillStyle = "#b8482c"; g.beginPath(); g.arc(q.x, q.y - im.height * 0.82 + rise, 1.6, 0, Math.PI * 2); g.fill(); }
  g.restore();
  if (k < 1) {
    g.fillStyle = `rgba(120,105,90,${0.5 * (1 - k)})`;
    for (let i = 0; i < 6; i++) g.fillRect(q.x - 12 + i * 5, q.y - 2 - k * 10 - (i % 3) * 3, 2, 2);
  }
}
const diamond = (g, x0, y0, x1, y1) => {
  const a = toScreen(x0, y0), b = toScreen(x1, y0), c = toScreen(x1, y1), d = toScreen(x0, y1);
  g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.lineTo(d.x, d.y); g.closePath();
};
function drawPlate(g, P) {
  const warn = P.t >= PLATE.idle && P.t < PLATE.idle + PLATE.warn, burst = P.t >= PLATE.idle + PLATE.warn;
  diamond(g, P.x0 + 0.1, P.y0 + 0.1, P.x1 - 0.1, P.y1 - 0.1);
  g.fillStyle = "rgba(30,24,20,0.55)"; g.fill();
  g.strokeStyle = warn ? "rgba(230,120,60,0.9)" : "rgba(90,78,66,0.9)"; g.lineWidth = 0.8; g.stroke();
  const shake = warn ? Math.sin(P.t * 60) * 0.4 : 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const s = toScreen(P.x0 + 0.5 + i, P.y0 + 0.5 + j);
    g.fillStyle = warn ? `rgba(255,${150 + 60 * Math.sin(P.t * 30)},80,0.9)` : "#0c0807";
    g.beginPath(); g.ellipse(s.x + shake, s.y, 3, 1.6, 0, 0, Math.PI * 2); g.fill();
    if (burst) {
      const k = (P.t - PLATE.idle - PLATE.warn) / PLATE.burst, h = 16 * Math.sin(Math.min(1, k * 2.5) * Math.PI / 2) * (1 - Math.max(0, k - 0.7) / 0.3);
      for (const [ox, oy] of [[-2, 0], [0, -1], [2, 0]]) {
        g.fillStyle = "#5a3e28"; g.fillRect(s.x + ox - 0.5, s.y + oy - h, 1, h);
        g.fillStyle = "#d8d0c0"; g.fillRect(s.x + ox - 1, s.y + oy - h - 2, 2, 2);
      }
    }
  }
}
function drawGiantWarn(g, G) {
  const px = -G.dy, py = G.dx, L = 16;
  const a = toScreen(G.x + px * GIANT.half, G.y + py * GIANT.half), b = toScreen(G.x + G.dx * L + px * GIANT.half, G.y + G.dy * L + py * GIANT.half);
  const c = toScreen(G.x + G.dx * L - px * GIANT.half, G.y + G.dy * L - py * GIANT.half), d = toScreen(G.x - px * GIANT.half, G.y - py * GIANT.half);
  const k = G.flying ? 0.5 : 0.25 + 0.25 * Math.abs(Math.sin(G.t * 9));
  g.fillStyle = `rgba(200,40,30,${k})`;
  g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.lineTo(d.x, d.y); g.closePath(); g.fill();
}
function drawGiant(g, G) {
  const tip = toScreen(G.x + G.dx * G.pos, G.y + G.dy * G.pos), tail = toScreen(G.x + G.dx * (G.pos - GIANT.len), G.y + G.dy * (G.pos - GIANT.len));
  const lift = 14, ux = tip.x - tail.x, uy = tip.y - tail.y, l = Math.hypot(ux, uy) || 1, nx = -uy / l, ny = ux / l;
  g.save();
  g.lineCap = "round";
  g.strokeStyle = "#3a281a"; g.lineWidth = 8; g.beginPath(); g.moveTo(tail.x, tail.y - lift); g.lineTo(tip.x, tip.y - lift); g.stroke();
  g.strokeStyle = "#7a5636"; g.lineWidth = 3; g.beginPath(); g.moveTo(tail.x, tail.y - 1 - lift); g.lineTo(tip.x, tip.y - 1 - lift); g.stroke();
  // the iron head
  const hx = tip.x + (ux / l) * 16, hy = tip.y - lift + (uy / l) * 16;
  g.fillStyle = "#9aa0a8"; g.beginPath(); g.moveTo(hx, hy); g.lineTo(tip.x + nx * 11, tip.y - lift + ny * 11); g.lineTo(tip.x - nx * 11, tip.y - lift - ny * 11); g.closePath(); g.fill();
  // fletching
  g.fillStyle = "#7a2a20";
  for (const s of [1, -1]) { g.beginPath(); g.moveTo(tail.x, tail.y - lift); g.lineTo(tail.x - (ux / l) * 12 + nx * 11 * s, tail.y - lift - (uy / l) * 12 + ny * 11 * s); g.lineTo(tail.x + (ux / l) * 10, tail.y - lift + (uy / l) * 10); g.closePath(); g.fill(); }
  // a smear of wind behind it
  g.strokeStyle = "rgba(220,210,190,0.35)"; g.lineWidth = 1;
  for (const s of [-7, 0, 7]) { g.beginPath(); g.moveTo(tail.x - (ux / l) * 18 + nx * s, tail.y - lift - (uy / l) * 18 + ny * s); g.lineTo(tail.x + nx * s, tail.y - lift + ny * s); g.stroke(); }
  g.restore();
}

// ---------- the wooden gate on the forest road (crossroads, north-east exit) ----------
async function openForestGate(game) {
  const st = game.state;
  st.flags.forestOpen = true;
  await game.say("숲으로 가는 나무 문. 촌장에게 받은 열쇠를 자물쇠에 꽂았다.");
  sfx("door", 0.9);
  game.shake(0.15, 0.2);
  game.toast("숲 문이 열렸다");
  game.saveGame && game.saveGame();
}
function gateDrawable(game, list) {
  const open = game.state.flags.forestOpen || game.state.progress >= 2;
  const im = IMG.prop[open ? "forestgate_open" : "forestgate"];
  if (!im) return;
  // spans the exit gap (x 12..18 on the y = 0 edge), drawn a little larger than the art's logical size
  const s = 1.45, w = im.width * s, h = im.height * s;
  const c = toScreen(15, 0.2);
  list.push({ depth: 15.2, draw: (g) => g.drawImage(im, Math.round(c.x - w / 2), Math.round(c.y + h * 0.22 - h), w, h) });
}

// ---------- the white wolf's reward ----------
async function wolfReward(game) {
  const st = game.state;
  await game.wait(0.6);
  await game.say(["흰 늑대가 길게 울부짖더니, 선돌 사이에 쓰러졌다.", "숨이 멎은 자리에 서리처럼 흰 송곳니 하나가 남았다."]);
  sfx("levelup", 0.8);
  // the white fang: the blade bites deeper (+1 damage) and the body holds out longer (+2 max HP)
  st.smith += 1;
  st.maxHp = Math.min(24, st.maxHp + 2);
  st.hp = st.maxHp;
  st.flags.wolfFang = true;
  game.toast("백랑의 송곳니를 얻었다 — 공격력 +1, 최대 체력 +2", 4);
  await game.say(["백랑의 송곳니를 얻었다.", "쥐는 순간 손끝까지 차가운 힘이 스며든다. (공격력 +1, 최대 체력 +2)"]);
  game.saveGame && game.saveGame();
}

// ---------- the buried tomb: down the stairway and back up ----------
async function descendTomb(game) {
  sfx("door", 0.35, 0.6);
  game.player.face = { x: 0, y: 1 };
  await game.goRoom("t0", null, { x: 4.4, y: 14.2 }, { cut: "down" }); // WP-09 lane 2: stairs = hard cut, sound first
}
async function climbTomb(game) {
  sfx("door", 0.35, 0.7);
  game.player.face = { x: 0, y: 1 };
  await game.goRoom("ts", null, { x: 15.0, y: 17.0 }, { cut: "up" });
}

// ---------- the plaza before Gwanghwamun (a reward for beating the white wolf) ----------
// main.js shows this as an on-screen button: mouse/touch, E, pad X or Enter
export function warpButton(game) {
  const id = game.room.id;
  if (id === "f5" && game.state.flags.wolfDone) return { label: "???", act: warpToGate };
  if (id === "gw") return { label: "흰 늑대의 굴로 돌아가기", act: warpToDen };
  return null;
}
async function warpToGate(game) {
  sfx("levelup", 0.6, 1.4);
  game.whiteFlash(0.7, 1.0);
  if (!game.state.flags.gwSeen) await game.say("백랑의 송곳니가 서리처럼 차갑게 빛난다. …눈앞이 하얘졌다.");
  game.player.face = { x: -0.7071, y: -0.7071 };
  await game.goRoom("gw", null, { x: 12, y: 12 }); // near enough that the whole gate shows below the HUD
}
async function warpToDen(game) {
  sfx("levelup", 0.5, 1.2);
  game.whiteFlash(0.6, 0.9);
  game.player.face = { x: -0.7071, y: -0.7071 };
  await game.goRoom("f5", null, { x: 15, y: 20 });
}
// dusk sky and Bugaksan behind the gate (drawn before the floor)
export function drawSky(g, game, t, v) {
  const top = toScreen(0, 0);
  const gr = g.createLinearGradient(0, top.y - 190, 0, top.y + 420);
  gr.addColorStop(0, "#16142a"); gr.addColorStop(0.25, "#3a2e4a"); gr.addColorStop(0.42, "#86586a");
  gr.addColorStop(0.52, "#b47a5c"); gr.addColorStop(0.75, "#1a1210"); gr.addColorStop(1, "#0b0908");
  g.fillStyle = gr;
  g.fillRect(v.x0 - 10, v.y0 - 10, v.x1 - v.x0 + 20, v.y1 - v.y0 + 20);
  const m = IMG.prop.bugaksan;
  if (m) g.drawImage(m, Math.round(top.x - m.width / 2), Math.round(top.y + 64 - m.height));
  GW.drawBehind(g, game, t); // the beast and the hands, behind the gate and walls
}
