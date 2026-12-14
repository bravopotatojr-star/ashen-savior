// Story content: who is in each room, what they say, scripted events and endings.
import { IMG, N, T, toScreen, sfx, playBgm, hash2, input } from "./engine.js";
import { preloadStoryVoice } from "./storyvoice.js";
import { glow } from "./mood.js";
import { ROOMS, canStand } from "./world.js";
import { makeEnemy, drawSprite, puff } from "./actors.js";
import * as GW from "./gwevent.js";
import * as CM from "./cheolmissile.js"; // the summon's hint tail (DESIGN_ADD 5.5)

const TAU = Math.PI * 2;
const CULTISTS = ["raider", "gate", "owner", "guard"]; // "guard" = the crypt witch (key kept for old saves)
export const anySpared = (st) => CULTISTS.some((k) => ["spared", "freed", "captured"].includes(st.cult[k]));

const KNEEL_SPR = { raider: "cultist_kneel", guard: "witch_kneel", gate: "gateknight_kneel", owner: "owner_kneel" };
const KNEEL_LINE = {
  raider: ["교단원: 크윽… 재의 제단에서… 일어난 자를…", "교단원: …믿지… 마라…"],
  gate: ["문지기 기사: …그분이 말씀하신 자가…", "문지기 기사: …너였나."],
  owner: ["짐승지기: 그만…! 이 아이만은… 제발.", "짐승지기: 이 아이는 아무 죄도 없어…"],
  guard: ["마녀: 크흐… 이 몸이… 무릎을 꿇다니…", "마녀: …우두머리님께는… 가지 마라. 그분만은… 부탁이다…"],
};
const STICK = { gs: "커다란 막대기", mace: "울퉁불퉁한 몽둥이" };
const FATE_ASK = {
  raider: "교단원이 무릎을 꿇고 고개를 떨군다. …어떻게 할까?",
  gate: "문지기 기사가 무릎을 꿇었다. 더는 싸울 뜻이 없다. …어떻게 할까?",
  owner: "짐승지기가 쓰러진 곰 곁에 무릎을 꿇고 떨고 있다. …어떻게 할까?",
  guard: "분신들이 연기처럼 흩어지고, 마녀가 무릎을 꿇은 채 눈을 감는다. …어떻게 할까?",
};
// sparing pays in truth rather than strength: each one left alive lets slip a piece of it
const SPARE_LINE = {
  raider: ["검을 거두었다.", "교단원: …왜 살려 주지? 그 검을 든 자가…", "교단원: 우리 교단은 그 검을 '시드는 칼'이라 부른다. 그것이 지나간 자리엔 풀 한 포기 안 남지."],
  gate: ["검을 거두었다.", "문지기 기사: …어리석군. 그래도… 고맙다.", "문지기 기사: 그 칼날의 붉은 금… 나는 전에 본 적이 있다. 수도원 벽화 속, 뿔 달린 자의 손에서."],
  owner: ["검을 거두었다.", "짐승지기: …고마워. 고마워…", "짐승지기: 이 아이가 처음으로 겁에 질려 울었던 날… 네가 재의 제단에서 깨어난 날이었어."],
  guard: ["검을 거두었다.", "마녀: …흐, 흐흐. 재의 제단에서 일어난 자가 마녀를 살려 둔다고?", "마녀: 그럼 하나 가르쳐 주마. 우두머리님은 너를 죽이려는 게 아니다. 잠재우려는 거다. 그 차이를 알아 둬라."],
};
const SPARED_ECHO = {
  raider: "네가 살려 보낸 습격자가 피를 토하며 여기까지 와서 전했다. 네가 오고 있다고.",
  gate: "문지기 기사는 끝내 수도원 문을 지켰다. …너를 지나 보낸 걸 후회하면서.",
  owner: "짐승지기는 곰을 데리고 숲 깊이 숨었다. 네가 지나간 길을 피해서.",
  guard: "무덤의 마녀가 내게 말했다. 네 눈이 아직 사람의 눈이라고.",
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

export function controlsHint() {
  // UI-CH D-160 1.4: one line per device, by the last-used device
  const d = input.last;
  return (d === "touch" ? "왼쪽 스틱 이동 · 탭: 공격 · 꾹: 강공 · 밀기: 구르기 · 조사는 가까이에서 · ≡ 메뉴" // D-237
    : d === "pad" ? "왼스틱/십자키 이동 · A 약공 · Y/RB 강공 · B 구르기 · X 조사 · Start 메뉴"
    : "WASD/방향키 이동 · J/Space/클릭 약공 · I 강공 · K/Shift/우클릭 구르기 · E 조사 · Esc 메뉴 · M 배경음악") + CM.hintTail(window.__game);
}

// ---------- room population ----------
export function populate(game, id) {
  const st = game.state, cleared = !!st.cleared[id];
  const E = (t, x, y, o) => { const e = makeEnemy(t, x, y, o); game.enemies.push(e); return e; };
  const room = game.room;
  switch (id) {
    case "v0":
      if (!st.weapon) game.objs.push(obj(6.8, 3.4, pickSword, { sprite: "sword", r: 1.1 }));
      if (st.loop > 0) game.objs.push(obj(3.2, 7.4, (g) => g.say([`돌바닥에 손톱으로 긁은 자국이 있다.`, `세어 보니… ${st.loop}개.`]), { r: 1.0 }));
      break;
    case "v1": { // WP-14 (D-09): villagers face the gallows, the children play on the far side, the prisoner kneels under the noose
      const raid = st.cult.raider === null;
      if (st.river === "saved") game.npcs.push(npc("fisher", 7.2, 5.4, talkFisher, { cower: raid, flip: false, watch: true }));
      game.npcs.push(npc("elder", 2.6, 5.4, talkElder, { cower: raid, flip: true, watch: true }));
      game.npcs.push(npc("villager_f", 6.6, 6.2, talkVillagerF, { cower: raid, flip: false, watch: true }));
      game.npcs.push(npc("villager_m", 3.5, 6.2, talkVillagerM, { cower: raid, flip: true, watch: true }));
      if (st.progress < 2) {
        game.npcs.push(npc("kid_boy", 1.3, 8.4, talkKidBoy, { wander: 0.6, cower: raid }));
        game.npcs.push(npc("kid_girl", 2.5, 8.6, talkKidGirl, { wander: 0.6, cower: raid }));
      }
      if (st.cult.raider === "captured") game.npcs.push(npc("cultist_kneel", 4.5, 5.5, talkPrisoner, { noTurn: true }));
      if (raid) {
        E("cultist", 5.0, 5.7, { cultist: "raider", hp: 6 });
        E("bandit", 3.6, 6.6);
        E("bandit", 7.6, 3.6);
        E("bandit", 8.5, 2.5); E("bandit", 8.5, 6.5); E("bandit", 7.5, 8.5); // D-212 (x2): the far side, away from the villagers and the exits
        room.lockFight = true; room.lockAll = true;
        room.lockMsg = "마을 사람들을 두고 갈 수는 없다.";
      }
      break;
    }
    case "v2":
      game.npcs.push(npc("innkeeper", 2.2, 3.5, talkInn));
      if (st.progress < 2) game.npcs.push(npc("smith", 7.5, 2.6, talkSmith));
      else game.objs.push(obj(7.5, 2.4, (g) => g.say(["화로가 차갑게 식어 있다.", "대장장이는 보이지 않는다."])));
      game.npcs.push(npc("kid_girl", 4.8, 6.6, async (g) => g.say("…!"), { hideTo: { x: 2.2, y: 3.6 } }));
      break;
    case "p0": if (!cleared) { E("dog", 6.5, 3.0); E("dog", 2.5, 7.5); } break; // D-212 (x2)
    case "w0":
      if (st.river == null) game.objs.push(obj(1.5, 4.9, rescueFisher, { spr: "fisher_drown", r: 2.0, bob: true }));
      break;
    case "v3":
      game.objs.push(obj(6.5, 3.5, (g) => g.say(["이정표가 서 있다.", "← 버려진 수도원", "↑ 숯 굽는 숲", "→ 옛 왕의 무덤"])));
      break;
    case "m0":
      if (!cleared) { E("bandit", 5.2, 4.2); E("bandit", 6.4, 7.1); E("bandit", 3.4, 5.4); E("bandit", 2.5, 8.5); E("bandit", 8.5, 8.5); E("bandit", 8.5, 1.5); } // D-212 (x2): the corners
      break;
    case "m1":
      // the shield leans right by the entrance, before the first launcher wakes
      game.objs.push(obj(9.3, 5.6, pickShield, { sprite: "shield", r: 1.0, shield: true }));
      resetHallTraps(game);
      break;
    case "m2":
      game.objs.push(campfireAt(5.5, 5.5));
      game.objs.push(note(2.6, 7.4, "m2", ["찢어진 쪽지가 떨어져 있다.", "「…대마왕… …깨워야 한다.」", "「서둘러라. 그분께서 길을 아신다.」", "나머지는 찢겨 나가 읽을 수 없다."]));
      if (!cleared) { E("dog", 7.3, 3.3, { cower: true }); E("dog", 7.4, 6.0, { cower: true }); E("dog", 2.5, 2.5, { cower: true }); E("dog", 5.5, 8.5, { cower: true }); } // D-212 (x2)
      break;
    case "m3":
      if (st.cult.gate === null) {
        E("gateknight", 5, 4.2, { cultist: "gate", shieldHp: 10, frozen: true });
        // two cult spearmen guard their master
        E("spearman", 3.5, 4.5, { frozen: true }); E("spearman", 6.5, 4.5, { frozen: true });
        room.lockFight = true; room.lockMsg = "물러설 수 없다.";
      }
      break;
    case "f0":
      game.objs.push(campfireAt(6.5, 6.5));
      if (!cleared) { E("bandit", 5.2, 3.6); E("bandit", 3.6, 5.6); E("bandit", 8.5, 1.5); E("bandit", 1.5, 7.5); } // D-212 (x2)
      break;
    case "f1": if (!cleared) { E("dog", 6.5, 4.5); E("dog", 2.5, 7.5); } break; // D-212 (x2)
    case "f2":
      // the forest mid-boss: the bandit chief with the double-bladed axe holds this clearing until he falls
      if (!st.flags.axeDown) { E("axechief", 5, 4.5, { frozen: true }); room.lockFight = true; room.lockMsg = "도끼 든 사내가 길을 막고 있다."; }
      if (!cleared) { E("dog", 6.5, 5.0); }
      break;
    case "f3":
      game.objs.push(note(6.8, 6.4, "f3", ["나무 둥치에 낡은 쪽지가 못 박혀 있다.", "「숲 깊은 곳, 흰 전설의 늑대가 산다.」", "「숯쟁이 오두막 뒤 좁은 길로는 절대 들어가지 마라.」"]));
      if (!cleared) { E("dog", 5.5, 5.5); E("bandit", 4.0, 3.5); E("dog", 7.5, 2.5); E("bandit", 2.5, 7.5); } // D-212 (x2)
      break;
    case "f5":
      if (!st.flags.wolfDone) { E("wolf", 5, 3.8, { frozen: true }); room.lockFight = true; room.lockMsg = "흰 늑대가 길을 막고 있다."; }
      break;
    case "f4":
      game.objs.push(note(2.6, 2.6, "f4", ["숯쟁이의 수첩이다.", "「그것이 다시 걷는다.」", "「우리는 그것을 막아야 한다.」", "「재의 제단에서 깨어난 자를 따르지 마라. 그자가 지나간 곳은 시든다.」"]));
      if (st.cult.owner === null) {
        game.npcs.push(npc("owner", 5.0, 3.6, null, { owner: true }));
        E("bear", 5, 6.2, { frozen: true });
        room.lockFight = true; room.lockMsg = "물러설 수 없다.";
      }
      break;
    case "t0":
      if (!cleared) { E("xbow", 7.5, 4.6); E("xbow", 6.4, 7.6); E("bandit", 4.6, 4.2); E("xbow", 8.5, 1.5); E("bandit", 2.5, 2.5); E("bandit", 8.5, 8.5); } // D-212 (x2)
      break;
    case "t1":
      for (let i = 0; i < 4; i++) game.objs.push(obj(2.5 + i * 2, 2.5, (g) => turnPedestal(g, i), { r: 1.3, pedestal: i }));
      if (st.flags.mural) room.openGates = true;
      break;
    case "t2":
      game.objs.push(campfireAt(1.5, 8.5));
      game.objs.push(note(6.5, 2.6, "t2", ["봉인된 두루마리다. 글씨가 또렷하다.", "「빛의 수호자를 다시 깨워라.」", "「오직 사자만이 의식을 마칠 수 있다.」", "「사자를 지켜라. 무슨 일이 있어도.」"]));
      // the crypt witch (the save key stays "guard" so older saves keep their verdict)
      if (st.cult.guard === null) {
        E("witch", 5, 3.6, { cultist: "guard", frozen: true });
        room.lockFight = true; room.lockMsg = "마녀의 저주가 출구를 막고 있다.";
      }
      break;
    case "gw":
      // the gate of light back to the wolf's den, the haechi pair and the office walls
      game.objs.push(obj(5, 8.4, portalBack, { r: 1.0, portal: true }));
      for (const x of [1.5, 8.5]) game.objs.push(obj(x, 7.3, (g) => g.say(["돌로 깎은 해치가 높은 받침돌 위에 앉아 있다. 이마에 뿔 하나, 둥글게 말린 갈기.", "불을 막고 옳고 그름을 가린다는 짐승이라던가… 둥근 눈이 이쪽을 노려보는 것 같다."]), { r: 0.9 }));
      GW.populate(game); // hidden event: troupe and state
      for (const x of [0.6, 9.4]) game.objs.push(obj(x, 7.4, (g) => g.say(["흰 회벽 위에 기와를 얹은 담장. 안쪽으로 관아 건물의 지붕이 보인다.", "문은 굳게 닫혀 있다. 안에서 붓 끄는 소리와 낮은 말소리가 들린다."]), { r: 0.8 }));
      break;
    case "t3":
      if (anySpared(st)) {
        E("leader", 5, 3.4, { frozen: true });
        room.lockFight = true; room.lockMsg = "물러설 수 없다.";
      } else {
        game.objs.push(obj(5, 4.4, null, { spr: "messenger_dead" })); // WP-14 (D-08): above the altar, mirroring where the hero woke below it in v0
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
      if ((f.villageWither || 0) < st.progress) { f.villageWither = st.progress; game.witherAround(5, 5, 1.2 + st.progress * 1.1); }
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
      if (st.cult.gate === null) {
        await game.say(["문지기 기사: …돌아가라.", "문지기 기사: 이 너머는 그분의 것이다. 너 같은 자가 발 들일 곳이 아니다."]);
        await game.bossIntro(boss());
        boss().frozen = false;
        for (const e of game.enemies) e.frozen = false;
      }
      break;
    case "f4":
      if (st.cult.owner === null) {
        await game.say(["짐승지기: …여기까지 왔구나.", "짐승지기: 이 아이는 건드리지 마. 제발, 돌아가."]);
        sfx("bear_bellow", 0.8); // AU-3 (lane 2): the species voice
        game.shake(3, 0.4);
        await game.bossIntro(boss());
        boss().frozen = false;
      }
      break;
    case "f2":
      if (!st.flags.axeDown && boss()) {
        await game.say("양날도끼를 멘 덩치 큰 산적이 길을 막아선다.");
        game.speaker = "axechief";
        await game.say(["산적 두목: 어이, 거기. 이 숲은 내 사냥터다.", "산적 두목: 지나가고 싶으면… 목을 두고 가라!"]);
        game.speaker = null;
        sfx("chief_war_cry", 0.55); // AU-3 (lane 2)
        await game.bossIntro(boss());
        boss().frozen = false;
      }
      break;
    case "f5":
      if (!st.flags.wolfDone && boss()) {
        await game.say(["좁은 길 끝, 이끼 낀 선돌 사이에 거대한 흰 늑대가 엎드려 있다.", "푸른 눈이 천천히 이쪽을 향한다. …곰과는 비교도 안 되는 기운이다."]);
        const c = await game.choose("흰 늑대와 싸울까?", ["싸운다", "물러난다"]);
        if (c !== 0) {
          await game.say("…아직은 때가 아니다. 조용히 뒷걸음질 쳤다.");
          await game.goRoom("f4", "ne");
          break;
        }
        sfx("wolf_howl", 0.8); // AU-3 (lane 2)
        game.shake(4, 0.5);
        await game.say("흰 늑대: 아우우우우——!");
        await game.bossIntro(boss());
        boss().frozen = false;
        game.updateBgm();
      }
      break;
    case "ts":
      if (!f.ts) { f.ts = true; await game.say(["바람만 스치는 메마른 언덕. 옛 왕의 무덤이라더니, 땅 위에는 아무것도 없다.", "…아니. 풀숲 한가운데, 돌계단 하나가 어둠 속으로 내려가고 있다.", "무덤은 통째로 땅 아래에 묻혀 있는 모양이다."]); }
      break;
    case "t0":
      if (!f.t0) { f.t0 = true; await game.say(["계단을 한참 내려왔다. 서늘한 흙냄새가 코를 찌른다.", "천장의 흙 사이로 나무뿌리가 늘어져 있고, 벽에 꽂힌 횃불만이 어둠을 밝힌다."]); }
      break;
    case "t2":
      if (st.cult.guard === null && boss()) {
        await game.say(["무덤 가장 깊은 묘실. 관 뚜껑 위에 검은 옷의 여자가 걸터앉아 있다.", "마녀: 흐흐흐… 산 사람 냄새가 이 깊은 땅속까지 내려오다니.",
          "마녀: 이 무덤은 내가 지킨다. 우두머리님의 의식은 아무도 방해하지 못해.", "마녀: 일어나라, 옛 왕의 병사들아. 손님을 맞아야지!"]);
        sfx("witch_shriek", 0.55); // AU-3 (lane 2)
        game.shake(2, 0.4);
        await game.bossIntro(boss());
        boss().frozen = false;
        game.updateBgm();
      }
      break;
    case "gw":
      if (!f.gwSeen) {
        f.gwSeen = true;
        await game.say(["…눈부신 햇살에 눈을 뜰 수가 없다.", "정신을 차려 보니, 넓게 다진 흙길 위에 서 있다. 길 양옆으로 기와 담장을 두른 관아들이 늘어서 있다.",
          "눈앞에는 다듬은 돌을 높이 쌓은 축대. 무지개 모양의 문 셋, 가운데 문이 가장 크다.", "그 위로 붉은 기둥과 단청, 두 겹으로 얹은 검은 기와지붕의 문루. 뒤로는 바위 봉우리가 솟은 산이 내려다본다.",
          "문 앞 돌 월대 양쪽에는 횃불이 타고, 해치 한 쌍이 길을 지킨다.", "…어디선가 들은 이름이 떠오른다. 「광화문」. 궁궐의 정문.",
          "…재도, 시든 풀도 보이지 않는다. 이곳의 바람은 이상하게 따뜻하다."]);
      }
      await GW.onEnter(game); // hidden event: samulnori troupe
      break;
    case "t1":
      if (!f.t1) { f.t1 = true; await game.say(["바닥에 커다란 벽화가 새겨져 있다. 조각들이 뒤섞여 있다.", "네 개의 받침대를 돌리면 조각을 맞출 수 있을 것 같다."]); }
      break;
    case "t3":
      if (anySpared(st)) {
        await game.say(["흰 머리의 나그네가 원 한가운데 서 있다. 재의 제단에서 함께 깨어났던 그자다.", "우두머리: …왔구나. 재의 제단에서 함께 깨어난 자여.", "우두머리: 조금만, 조금만 더 있으면 의식이 끝난다.", "우두머리: 너를 들일 수는 없다!"]);
        await game.bossIntro(boss());
        boss().frozen = false;
      } else {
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
  // the stair into the buried tomb: walking into the dark at the top goes below
  if (id === "ts" && !game.scripting) {
    const s = room.def.stair, p = game.player;
    if (p.x > s[0] && p.x < s[2] && p.y < s[1] + 0.6) game.script(async () => { sfx("door", 0.3, 0.6); await game.goRoom("t0", "nw"); });
  }
  if (id === "v3" && game.state.flags.forestKey && !game.state.flags.forestOpen && !game.scripting && game.player.y < 2 && Math.abs(game.player.x - 5) < 2) game.script(() => openForestGate(game));
  if (id === "f4") {
    const bear = game.enemies.find((e) => e.type === "bear");
    if (bear && bear.state === "flee" && !bear.frozen && (bear.t > 5 || bear.hp <= bear.maxHp - 4)) {
      bear.state = "wait";
      game.script(async () => {
        sfx("whistle");
        await game.say(["짐승지기: 도망치지 마!", "짐승지기: …미안해. 싸워 줘."]);
        sfx("bear_bellow", 0.8); // AU-3 (lane 2)
        game.shake(3, 0.4);
        bear.state = "prowl"; bear.t = 0; bear.cool = 0.8;
      });
    }
  }
}

// ---------- enemy outcomes ----------
export function onEnemyDown(game, e) {
  const st = game.state;
  if (e.type === "witchclone") {
    // only an illusion: it scatters into smoke
    e.state = "dying"; e.t = 0; e.intangible = true;
    puff(game, e.x, e.y);
    sfx("bolt", 0.4, 1.8);
    return true;
  }
  if (e.cultist === "guard") {
    // the witch kneels: her copies scatter, her dead lie back down, her curses fade
    // (gone at once rather than fading: enemies do not update while the verdict is asked)
    for (const o of game.enemies) if ((o.type === "skeleton" || o.type === "witchclone") && !o.dead) { puff(game, o.x, o.y); o.dead = true; }
    game.shots = [];
    game.fx = game.fx.filter((f) => !["hexmark", "gravemark"].includes(f.kind));
    e.alpha = 1; e.intangible = false; e.spots = null; e.flash = 0;
    sfx("die", 0.5, 0.6);
  }
  if (e.cultist) {
    e.state = "kneel"; e.t = 0; e.kb = null; e.stun = 0; e.moving = false;
    e.sprite = KNEEL_SPR[e.cultist];
    st.cult[e.cultist] = "kneel";
    sfx("kneel");
    if (e.cultist === "gate") {
      st.progress = Math.max(st.progress, 1);
      // the spearmen lose heart when their master kneels
      for (const o of game.enemies) if (o.type === "spearman" && o.state !== "dying") { o.state = "dying"; o.t = 0; }
      if (st.cult.raider === "spared") { st.cult.raider = "captured"; game.toast("…멀리 마을 쪽이 소란스럽다.", 3); }
    }
    game.updateBgm();
    game.script(async () => { await game.wait(0.6); game.speaker = e.sprite; await game.say(KNEEL_LINE[e.cultist]); await decideFate(game, e); game.speaker = null; if (e.cultist === "gate") await returnToCross(game); });
    return true;
  }
  if (e.type === "axechief") {
    st.flags.axeDown = true;
    // let the slow-motion fall play out before the last words
    setTimeout(() => game.script(() => game.say(["산적 두목이 도끼를 떨어뜨리고 쓰러졌다.", "산적 두목: 크윽… 이 숲엔… 나보다 무서운 게 있다고…"])), 900);
    return false;
  }
  if (e.type === "wolf") {
    st.flags.wolfDone = true;
    setTimeout(() => game.script(() => wolfReward(game)), 700);
    return false;
  }
  if (e.type === "bear") {
    e.state = "down"; e.t = 0; e.sprite = "bear_down"; e.intangible = true; e.moving = false; e.kb = null;
    sfx("bear_moan", 0.6); // AU-3 (lane 2): the bear goes down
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
      await game.wait(0.6);
      sfx("kneel"); game.speaker = "owner"; await game.say(KNEEL_LINE.owner); await decideFate(game, kneeler); game.speaker = null;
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
  await game.goRoom("v3", null, { x: 5, y: 6.6 });
}
async function decideFate(game, e) {
  const st = game.state;
  if (e.dead || st.cult[e.cultist] !== "kneel") return;
  const c = await game.choose(FATE_ASK[e.cultist], ["숨을 끊는다", "살려 둔다"]);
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
      "촌장: 놈들은 버려진 수도원에서 내려오오. 갈림길에서 왼쪽 길이오.", "촌장: 부디 우리를 구해 주시오, 구세주여."]);
    return game.say(["촌장: 그대는… 처음 보는 얼굴이구려. 어디서 왔소?", "촌장: …말하기 싫으면 묻지 않겠소. 교단 놈들을 쫓아 준 것만으로도 고마우니.",
      "촌장: 교단이 대마왕을 깨우려 하오. 놈들은 버려진 수도원에서 내려오지. 갈림길에서 왼쪽 길이오.", "촌장: …부디 우리를 도와주시오, 나그네여."]);
  }
  if (st.progress === 1 && !st.flags.forestKey) {
    await game.say(["촌장: 수도원의 문지기를 쓰러뜨렸다니…! 정말 해내셨구려.", "촌장: …그대에게 부탁이 하나 더 있소.", "촌장: 갈림길 위쪽, 숯 굽는 숲 말이오. 그 숲은 위험해서 우리가 나무 문을 달아 잠가 두었소.",
      "촌장: 그런데 그 숲 깊은 곳에 교단의 짐승지기가 눌러살고 있소. 짐승들을 부려 마을 가축을 물어 가지.", "촌장: 이번 기회에… 그놈을 죽여 주시오.", "촌장: 이게 숲 문 열쇠요. 부디 조심하시오."]);
    st.flags.forestKey = true;
    sfx("pickup", 0.8);
    game.toast && game.toast("숲 문 열쇠를 얻었다");
    game.saveGame && game.saveGame();
    return game.say("숲은 사람을 홀린다고 했다. 짐승 발자국을 따라가면 길을 잃지 않는다고.");
  }
  if (st.progress === 1) return game.say(["촌장: 숲 문 열쇠는 잘 갖고 계시오?", "촌장: 짐승지기 놈을… 꼭 처치해 주시오.", "촌장: 숲은 사람을 홀리지. 짐승 발자국을 따라가면 길을 잃지 않을 거요."]);
  if (st.progress === 2) return game.say(["촌장: 남은 건 옛 왕의 무덤뿐이오. 우두머리가 거기서 의식을 치른다더군.", "촌장: 무덤은 통째로 땅속에 묻혀 있소. 그 깊은 곳엔 해골을 부리는 마녀가 산다는 소문도 있고.", "촌장: …그대가 다녀간 뒤로 밭이 말라 가오.", "촌장: 우연이겠지요. 암, 우연이고말고."]);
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
  if (game.room.locked) return game.say("적이 눈앞에 있다. 쉴 틈이 없다.");
  const c = await game.choose("모닥불이 타고 있다. 쉬어 갈까?", ["쉰다", "그만둔다"]);
  if (c !== 0) return;
  const st = game.state;
  await game.fade(0.75, 0.4);
  st.hp = st.maxHp;
  game.witherAround(o.x, o.y, 2.6);
  for (const pr of game.room.props) if (pr.kind === "herb" && Math.hypot(pr.x + 0.5 - o.x, pr.y + 0.5 - o.y) < 3.5) pr.wither = 1;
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
  game.speaker = "fisher";
  await game.say(["어부: 사, 살려 줘…! 발이… 안 닿아…!"]);
  game.speaker = null;
  const c = await game.choose("물살이 거세다. 손을 뻗으면 닿을 것 같다. …어떻게 할까?", ["손을 뻗는다", "내버려 둔다"]);
  game.objs = game.objs.filter((x) => x !== o);
  if (c === 0) {
    st.river = "saved";
    sfx("pickup", 0.6, 0.8);
    const p = game.player;
    const n = npc("fisher", Math.max(3.4, p.x), p.y + (p.y < 5 ? 0.9 : -0.9), null);
    game.npcs.push(n);
    await game.say(["강가에 엎드려 손을 뻗었다. …붙잡았다!", "젖은 몸을 뭍으로 끌어올렸다."]);
    game.speaker = "fisher";
    await game.say([
      "어부: 콜록, 콜록…! 사, 살았다…", "어부: 고맙소, 정말 고맙소. 그물을 걷다가 발을 헛디뎌서…",
      "어부: …그 갑옷, 그 검. 혹시 저 아래 선돌 무리 쪽에서 오는 길이오?", "어부: 거긴 밤마다 이상한 불이 켜지던 곳인데… 아, 아니오. 은인한테 무슨 소리를.",
      "어부: 마을을 찾으시오? 이 강을 따라 위로, 위로만 올라가시오. 갈대밭을 지나면 바로 우리 마을이오.",
      "어부: 나는 먼저 뛰어가서 사람들한테 알리겠소. 구세주가 나타나셨다고!",
    ]);
    game.speaker = null;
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
  await Promise.race([preloadStoryVoice(), game.wait(2.5)]); // D-219: the first narrated line must not be lost to decoding (capped wait)
  await game.cut("wake", lines);
}

async function truthScene(game, e) {
  await game.wait(0.7);
  playBgm("truth", 2.5);
  game.feathers = { x: e.x, y: e.y, t: 0 };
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
  if (st.cult.guard === "spared") after.push("무덤의 마녀는 해골들을 흙으로 돌려보내고, 다시는 땅 위로 올라오지 않았다.");
  await game.cut("end_c", ["사자는 비틀거리며 일어나, 끊긴 노래를 이었다.", "무덤 천장이 갈라지고 빛이 쏟아져 내렸다.", "빛의 수호자가 내려와 내게 손을 얹었다.", "몸이 돌처럼 식어 간다. …이상하게도, 편안했다.", ...after, "잿더미 아래에서 작은 싹이 돋았다."]);
  await game.endCard("결말 C", "봉인");
}

// ---------- drawing extras ----------
const ASH = { f2: [0.35, 0.62], f3: [0.45, 0.8] };
const EP = { ne: { x: 5, y: 0.4 }, sw: { x: 5, y: 9.6 }, nw: { x: 0.4, y: 5 }, se: { x: 9.6, y: 5 } };
function buildPrints(room) {
  const m = room.def.maze || (room.id === "f0" ? { from: "sw", to: "ne" } : null);
  if (!m) return [];
  const a = EP[m.from], b = EP[m.to];
  const h = hash2(room.id.charCodeAt(1) * 13, 7);
  const c = { x: 5 + ((h % 5) - 2) * 0.7, y: 5 + (((h >> 3) % 5) - 2) * 0.7 };
  const ash = ASH[room.id];
  const pts = [];
  let prev = null;
  for (let i = 0; i <= 400; i++) {
    const u = i / 400;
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
  if (room.id === "t1") drawFloorMural(g, game, t);
  if (room.def.stair) drawStairDown(g, room);
  if (room.def.upstair) drawUpStair(g);
  if (room.def.cave) drawCaveRim(g, room);
  if (room.def.gate) drawGwanghwamun(g, t);
  if (room.def.circle) drawChalkRing(g, room.def.circle, t);
  if (room.prints === undefined) room.prints = buildPrints(room);
  if (room.ash) {
    const q = toScreen(room.ash.x, room.ash.y);
    for (let k = 0; k < 3; k++) {
      g.fillStyle = `rgba(120,114,108,${0.28 - k * 0.07})`;
      g.beginPath();
      g.ellipse(Math.round(q.x), Math.round(q.y), 22 + k * 8, 18 + k * 6, 0, 0, TAU);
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
    for (const [r, n] of [[2.3, 72], [1.6, 52], [0.6, 20]]) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        const q = toScreen(5 + Math.cos(a) * r, 5 + Math.sin(a) * r);
        g.fillStyle = `rgba(230,200,130,${base + 0.15 * Math.sin(t * 2 + i * 0.5)})`;
        g.fillRect(Math.round(q.x), Math.round(q.y), 1, 1);
      }
    }
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + t * 0.05;
      for (let s = 0; s < 14; s++) {
        const r = 0.6 + (s / 14) * 1.7;
        const q = toScreen(5 + Math.cos(a) * r, 5 + Math.sin(a) * r);
        g.fillStyle = `rgba(230,200,130,${base * 0.6})`;
        g.fillRect(Math.round(q.x), Math.round(q.y), 1, 1);
      }
    }
  }
}

// flame palettes: warm by default; the witch's crypt burns sick green (D-07, WP-14 leftover)
const FLAME_WARM = ["#8c2a14", "#d0601c", "#f0b040", "#fff0b0", "#e07a2a"];
const FLAME_SICK = ["#2a5a1a", "#5a9a2a", "#9ee66a", "#e8ffc0", "#7ac04a"];
function flame(g, x, y, t, k, pal = FLAME_WARM) {
  x = Math.round(x); y = Math.round(y);
  const f = (s) => Math.floor((Math.sin(t * 13 + s + x) + 1) * 1.2);
  g.fillStyle = pal[0]; g.fillRect(x - 3, y - 2, 7, 3);
  g.fillStyle = pal[1]; g.fillRect(x - 2, y - 4 - f(1), 5, 4 + f(1));
  g.fillStyle = pal[2]; g.fillRect(x - 1, y - 5 - f(2), 3, 4);
  g.fillStyle = pal[3]; g.fillRect(x, y - 3 - f(3), 1, 2);
  if (k > 1 && Math.sin(t * 7 + x) > 0.5) { g.fillStyle = pal[4]; g.fillRect(x + f(4) - 1, y - 9 - f(5), 1, 1); }
}

export function extraDrawables(game, t) {
  const list = [];
  if (game.room.id === "m1" && game.launchers) hallDrawables(game, list);
  if (game.room.id === "v3") gateDrawable(game, list);
  if (game.room.id === "f5" && game.state.flags.wolfDone) list.push({ depth: 2.2, draw: (g) => drawLightGate(g, 5, 2.2, t) });
  if (game.room.id === "gw" && !GW.busy()) list.push({ depth: 8.4, draw: (g) => drawLightGate(g, 5, 8.6, t) });
  if (game.room.id === "gw") GW.drawables(game, t, list); // troupe and hwacha carts
  for (const [kind, x] of game.room.def.deco || []) {
    if (kind !== "torch") continue;
    const p = toScreen(x + 0.5, 0);
    list.push({ depth: 1.01, draw: (g) => flame(g, p.x, 8, t, 1, game.room.id === "t2" ? FLAME_SICK : FLAME_WARM) });
  }
  for (const pr of game.room.props) {
    if (pr.kind === "torchstand" && IMG.prop.torchstand) {
      // a live flame over the painted one in the iron basket
      const p = toScreen(pr.x + 0.5, pr.y + 0.8), top = Math.round(p.y - IMG.prop.torchstand.height);
      list.push({ depth: pr.y + 0.81, draw: (g) => flame(g, Math.round(p.x), top + 6, t, 1) });
      continue;
    }
    if (pr.kind === "campfire") {
      const p = toScreen(pr.x + 0.5, pr.y + 0.8);
      list.push({ depth: pr.y + 0.85, draw: (g) => flame(g, p.x, p.y - 5, t, 2) });
    } else if (pr.kind === "brazier") {
      const im = IMG.prop.brazier;
      const p = toScreen(pr.x + 0.5, pr.y + 0.8);
      list.push({ depth: pr.y + 0.85, draw: (g) => flame(g, p.x, p.y - im.height + 6, t, 1) });
    }
  }
  return list;
}

// the mural is laid into the floor of the mural room, big enough to read; each pedestal turns the strip in front of it
let muralC = null;
const MURAL = { x: 116, y: 76, s: 112 };
function drawFloorMural(g, game, t) {
  const st = game.state;
  if (!muralC) {
    muralC = document.createElement("canvas");
    muralC.width = MURAL.s; muralC.height = MURAL.s;
    const mg = muralC.getContext("2d");
    mg.imageSmoothingEnabled = true; mg.imageSmoothingQuality = "high";
    mg.drawImage(IMG.cg.mural, 0, 0, MURAL.s, MURAL.s);
  }
  const { x: X, y: Y, s: S } = MURAL, w = S / 4;
  const solved = st.flags.mural;
  g.fillStyle = "#0e0a08"; g.fillRect(X - 4, Y - 4, S + 8, S + 8);
  g.fillStyle = solved ? `rgba(220,190,110,${0.6 + 0.3 * Math.sin(t * 3)})` : "#5a4636";
  g.fillRect(X - 3, Y - 3, S + 6, 1); g.fillRect(X - 3, Y + S + 2, S + 6, 1);
  g.fillRect(X - 3, Y - 3, 1, S + 6); g.fillRect(X + S + 2, Y - 3, 1, S + 6);
  for (let i = 0; i < 4; i++) g.drawImage(muralC, st.mural[i] * w, 0, w, S, X + i * w, Y, w, S);
  // worn into the stone: slightly darkened so it sits in the floor
  g.fillStyle = "rgba(20,14,10,0.18)"; g.fillRect(X, Y, S, S);
  if (!solved) {
    g.fillStyle = "#0e0a08";
    for (let i = 1; i < 4; i++) g.fillRect(X + i * w - 1, Y, 2, S);
    const p = game.player;
    for (let i = 0; i < 4; i++) {
      if (Math.hypot(p.x - (2.5 + i * 2), p.y - 2.5) < 1.3) {
        g.fillStyle = `rgba(230,200,120,${0.35 + 0.25 * Math.sin(t * 6)})`;
        g.fillRect(X + i * w, Y - 3, w, 2); g.fillRect(X + i * w, Y + S + 1, w, 2);
        g.fillRect(X + i * w, Y, 1, S); g.fillRect(X + (i + 1) * w - 1, Y, 1, S);
      }
    }
  }
}
// underground: specks of dirt sifting down from the roots in the ceiling
export function drawOverlay(g, game, t) {
  if (game.room.id === "gw") GW.drawOverlay(g, game, t);
  if (!game.room.def.cave) return;
  // warm torchlight spilling onto the floor below each bracket
  g.save();
  g.beginPath(); g.rect(toScreen(0, 0).x, 0, N * T, N * T); g.clip();
  for (const [kind, x] of game.room.def.deco || []) {
    if (kind !== "torch") continue;
    const q = toScreen(x + 0.5, 0.6);
    glow(g, q.x, q.y, 46 * (0.94 + 0.06 * Math.sin(t * 9 + x)), game.room.id === "t2" ? [90, 170, 50] : [190, 92, 30], 0.32); // (t2: sick green, D-07)
  }
  g.restore();
  for (let i = 0; i < 9; i++) {
    const x = toScreen(0, 0).x + (hash2(i, 31) % 236) + 2, y = (t * (14 + (i % 4) * 5) + hash2(i, 7) % 240) % 240;
    g.fillStyle = `rgba(150,120,90,${0.25 + 0.25 * (i % 2)})`;
    g.fillRect(Math.round(x), Math.round(y), 1, 1 + (i % 2));
  }
}

// one line of where to go next, in the elder's voice (pause menu)
export function objective(st) {
  if (!st.weapon) return "제단 앞 잿더미에 무언가 꽂혀 있다.";
  if (st.cult.raider === null && !st.flags.raidSeen) {
    if (st.river === "saved") return "어부: 강을 따라 위로, 위로만 올라가시오. 갈대밭을 지나면 마을이오.";
    if (st.river === "left") return "사람 사는 곳을 찾아야 한다. …길을 물을 사람은 이제 없다.";
    return "들판 너머에서 물소리가 들린다.";
  }
  if (st.cult.raider === null) return "마을에 비명이 들린다. 광장으로.";
  if (st.progress === 0) return "촌장: 갈림길에서 왼쪽, 버려진 수도원이오.";
  if (st.progress === 1 && !st.flags.forestKey) return "마을로 돌아가 촌장에게 수도원 일을 알리자.";
  if (st.progress === 1) return "촌장: 갈림길 위쪽 숲 문을 열쇠로 열고, 숲의 짐승지기를 처치해 주시오.";
  if (st.progress === 2 && !st.flags.mural) return "촌장: 갈림길 오른쪽, 옛 왕의 무덤이오. 벽화가 길을 막는다던데.";
  return "무덤 가장 깊은 곳으로.";
}

// the chalk ring of the ritual you woke up in: pale rings and spokes, a faint red pulse
function drawChalkRing(g, c, t) {
  const pulse = 0.5 + 0.5 * Math.sin(t * 1.3);
  for (const [r, n] of [[3.3, 110], [2.7, 90], [1.2, 40]]) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const q = toScreen(c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r);
      g.fillStyle = `rgba(226,218,200,${0.42 + 0.1 * Math.sin(i * 1.7)})`;
      g.fillRect(Math.round(q.x), Math.round(q.y), 2, 1);
    }
  }
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU + 0.2;
    for (let s = 0; s < 18; s++) {
      const r = 1.2 + (s / 18) * 1.5;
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
const VOLLEY = [-0.86, -0.43, 0, 0.43, 0.86];
const PLATE = { idle: 1.1, warn: 0.75, burst: 0.45 };
const GIANT = { period: 3.2, warn: 1.1, speed: 14, len: 2.6, half: 0.55, dmg: 3 };
function resetHallTraps(game) {
  const def = game.room.def;
  game.launchers = (def.launchers || []).map(([x, y, dx, dy, wake, kind], i) => ({ x, y, dx, dy, wake, kind: kind || "volley", i, up: 0, shown: false, cd: 0 }));
  game.plates = (def.floorTraps || []).map(([x0, y0, x1, y1], i) => ({ x0, y0, x1, y1, t: i * 0.6, hit: false }));
  game.giant = def.giant ? { x: def.giant[0], y: def.giant[1], dx: def.giant[2], dy: def.giant[3], t: 0, on: false, hit: false } : null;
}
function updateLaunchers(game, dt) {
  const p = game.player;
  const busy = game.scripting > 0;
  for (const L of game.launchers) {
    const dx = p.x - L.x, dy = p.y - L.y;
    const along = dx * L.dx + dy * L.dy, side = dx * L.dy - dy * L.dx;
    if (!L.shown && along > 0 && along < L.wake && Math.abs(side) < 1.6) {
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
    if (L.cd > 0 || along < -1 || along > 11) continue;
    L.flash = 0.12;
    const px = -L.dy, py = L.dx;
    const fire = (o, sp) => game.shots.push({ kind: "arrow", fly: true, pierce: true, x: L.x + L.dx * 0.7 + px * o, y: L.y + L.dy * 0.7 + py * o, vx: L.dx * sp, vy: L.dy * sp, dmg: 2, life: 2 });
    if (L.kind === "single") {
      L.cd = 1.15;
      fire(Math.max(-0.86, Math.min(0.86, -side)), 6.5);
      sfx("bolt", 0.3, 1.2);
    } else {
      L.cd = 0.55;
      for (const o of VOLLEY) fire(o, 7.5);
      sfx("bolt", 0.32, 1.35);
    }
  }
  for (const P of game.plates) {
    const cyc = PLATE.idle + PLATE.warn + PLATE.burst;
    const prev = P.t;
    P.t = (P.t + dt) % cyc;
    const inWarn = P.t >= PLATE.idle && P.t < PLATE.idle + PLATE.warn;
    const inBurst = P.t >= PLATE.idle + PLATE.warn;
    if (inWarn && prev < PLATE.idle) sfx("door", 0.25, 1.7);
    if (inBurst && prev < PLATE.idle + PLATE.warn) { sfx("bolt", 0.4, 0.9); P.hit = false; }
    const on = p.x > P.x0 - 0.1 && p.x < P.x1 + 0.1 && p.y > P.y0 - 0.1 && p.y < P.y1 + 0.1;
    if (inBurst && on && !P.hit && !busy && game.hurtPlayer(2, { x: p.x, y: p.y + 0.01, pierce: true })) P.hit = true;
  }
  const G = game.giant;
  if (G) {
    const near = Math.hypot(p.x - G.x, p.y - G.y) < 5;
    if (near || G.on) {
      G.t += dt;
      if (!G.on && G.t >= GIANT.period - GIANT.warn) { G.on = true; G.hit = false; sfx("door", 0.5, 0.45); }
      if (G.t >= GIANT.period) {
        if (!G.flying) { G.flying = true; G.pos = -0.8; sfx("swing", 0.9, 0.35); sfx("bolt", 0.6, 0.6); game.shake(2, 0.25); }
        G.pos += GIANT.speed * dt;
        const ox = p.x - G.x, oy = p.y - G.y;
        const along = ox * G.dx + oy * G.dy, side = Math.abs(ox * G.dy - oy * G.dx);
        if (!G.hit && !busy && side < GIANT.half + 0.15 && along < G.pos && along > G.pos - GIANT.len) {
          if (game.hurtPlayer(GIANT.dmg, { x: p.x - G.dx, y: p.y - G.dy, pierce: true })) { G.hit = true; game.shake(4, 0.3); }
        }
        if (G.pos > 5 + GIANT.len) { G.flying = false; G.on = false; G.t = 0; }
      }
    } else G.t = Math.min(G.t, GIANT.period - GIANT.warn - 0.3);
  }
}
function hallDrawables(game, list) {
  for (const L of game.launchers) list.push({ depth: L.y + 0.5, draw: (g) => drawLauncher(g, L) });
  for (const P of game.plates) list.push({ depth: P.y0 - 0.5, draw: (g) => drawPlate(g, P) });
  const G = game.giant;
  if (G && G.on) {
    list.push({ depth: -1, draw: (g) => drawGiantWarn(g, G) });
    if (G.flying) list.push({ depth: G.y + G.dy * G.pos + 0.6, draw: (g) => drawGiant(g, G) });
  }
}
// a squat stone block with a dark firing slit, sliding up out of the pit
function drawLauncher(g, L) {
  if (!L.shown) return;
  const q = toScreen(L.x, L.y);
  const k = L.up, w = 20, h = 22, cx = Math.round(q.x), base = Math.round(q.y + 8);
  const top = base - Math.round(h * k);
  g.save();
  g.beginPath(); g.rect(cx - w, base - h - 4, w * 2, h + 4); g.clip();
  g.fillStyle = "#4a4440"; g.fillRect(cx - w / 2, top, w, h);
  g.fillStyle = "#6a625a"; g.fillRect(cx - w / 2, top, w, 4);
  g.fillStyle = "#2c2724"; g.fillRect(cx - w / 2, top + h - 4, w, 4); g.fillRect(cx + w / 2 - 2, top, 2, h);
  const sx = cx + L.dx * 6, sy = top + 10 + L.dy * 4;
  g.fillStyle = L.flash > 0 ? "#ffd9a0" : "#0c0807";
  if (L.dx) g.fillRect(sx - 2, sy - 1, 4, 3); else g.fillRect(sx - 3, sy - 2, 6, 3);
  g.fillStyle = L.kind === "single" ? "#d0602c" : "#7a2a20"; g.fillRect(cx - 1, top + 5, 2, 2);
  g.restore();
  if (k < 1) {
    g.fillStyle = `rgba(120,105,90,${0.6 * (1 - k)})`;
    for (let i = 0; i < 6; i++) g.fillRect(cx - 12 + i * 5, base - 2 - Math.round(k * 10) - (i % 3) * 3, 2, 2);
  }
}
function drawPlate(g, P) {
  const warn = P.t >= PLATE.idle && P.t < PLATE.idle + PLATE.warn, burst = P.t >= PLATE.idle + PLATE.warn;
  const a = toScreen(P.x0, P.y0), b = toScreen(P.x1, P.y1);
  const x0 = Math.round(a.x) + 2, y0 = Math.round(a.y) + 2, w = Math.round(b.x - a.x) - 4, h = Math.round(b.y - a.y) - 4;
  g.fillStyle = "rgba(30,24,20,0.6)"; g.fillRect(x0, y0, w, h);
  g.fillStyle = warn ? "#e07838" : "#5a4e42";
  g.fillRect(x0, y0, w, 1); g.fillRect(x0, y0 + h - 1, w, 1); g.fillRect(x0, y0, 1, h); g.fillRect(x0 + w - 1, y0, 1, h);
  const jig = warn ? (Math.floor(P.t * 30) % 2) : 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const hx = x0 + Math.round((w * (i + 0.5)) / 3) + jig, hy = y0 + Math.round((h * (j + 0.5)) / 3);
    g.fillStyle = warn ? (Math.floor(P.t * 16) % 2 ? "#ffb060" : "#e06030") : "#0c0807";
    g.fillRect(hx - 2, hy - 1, 4, 3);
    if (burst) {
      const k = (P.t - PLATE.idle - PLATE.warn) / PLATE.burst, len = Math.round(10 * Math.min(1, k * 3) * (k > 0.7 ? (1 - k) / 0.3 : 1));
      g.fillStyle = "#5a3e28"; g.fillRect(hx, hy - len, 1, len);
      g.fillStyle = "#d8d0c0"; g.fillRect(hx - 1, hy - len - 2, 3, 2);
    }
  }
}
function drawGiantWarn(g, G) {
  const L = 5, px = -G.dy, py = G.dx;
  const xs = [G.x + px * GIANT.half, G.x + G.dx * L - px * GIANT.half], ys = [G.y + py * GIANT.half, G.y + G.dy * L - py * GIANT.half];
  const a = toScreen(Math.min(...xs), Math.min(...ys)), b = toScreen(Math.max(...xs), Math.max(...ys));
  g.fillStyle = `rgba(200,40,30,${G.flying ? 0.45 : 0.2 + 0.25 * Math.abs(Math.sin(G.t * 9))})`;
  g.fillRect(Math.round(a.x), Math.round(a.y), Math.round(b.x - a.x), Math.round(b.y - a.y));
}
function drawGiant(g, G) {
  const tip = toScreen(G.x + G.dx * G.pos, G.y + G.dy * G.pos), tail = toScreen(G.x + G.dx * (G.pos - GIANT.len), G.y + G.dy * (G.pos - GIANT.len));
  g.save();
  g.translate(Math.round(tip.x), Math.round(tip.y) - 6);
  g.rotate(Math.atan2(tip.y - tail.y, tip.x - tail.x));
  const len = Math.round(Math.hypot(tip.x - tail.x, tip.y - tail.y));
  g.fillStyle = "rgba(220,210,190,0.3)"; g.fillRect(-len - 22, -5, 18, 1); g.fillRect(-len - 26, 4, 22, 1);
  g.fillStyle = "#3a281a"; g.fillRect(-len, -3, len, 6);
  g.fillStyle = "#7a5636"; g.fillRect(-len, -2, len, 2);
  g.fillStyle = "#9aa0a8"; g.beginPath(); g.moveTo(14, 0); g.lineTo(0, -9); g.lineTo(3, 0); g.lineTo(0, 9); g.closePath(); g.fill();
  g.fillStyle = "#c8ccd2"; g.fillRect(2, -1, 9, 2);
  g.fillStyle = "#7a2a20";
  g.beginPath(); g.moveTo(-len + 10, 0); g.lineTo(-len - 4, -9); g.lineTo(-len - 8, -9); g.lineTo(-len + 2, 0); g.lineTo(-len - 8, 9); g.lineTo(-len - 4, 9); g.closePath(); g.fill();
  g.restore();
}

// ---------- the wooden gate on the forest road (crossroads, top exit) ----------
async function openForestGate(game) {
  const st = game.state;
  st.flags.forestOpen = true;
  await game.say("숲으로 가는 나무 문. 촌장에게 받은 열쇠를 자물쇠에 꽂았다.");
  sfx("door", 0.9);
  game.shake && game.shake(0.15, 0.2);
  game.toast && game.toast("숲 문이 열렸다");
  game.saveGame && game.saveGame();
}
function gateDrawable(game, list) {
  const open = game.state.flags.forestOpen || game.state.progress >= 2;
  const im = IMG.prop[open ? "forestgate_open" : "forestgate"];
  if (!im) return;
  // spans the exit gap (x 4..6) with its posts just outside it, standing on the top edge
  const c = toScreen(5, 1.55);
  list.push({ depth: 1.2, draw: (g) => g.drawImage(im, Math.round(c.x - im.width / 2), Math.round(c.y - im.height + 9)) });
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
  game.toast && game.toast("백랑의 송곳니를 얻었다 — 공격력 +1, 최대 체력 +2", 4);
  await game.say(["백랑의 송곳니를 얻었다.", "쥐는 순간 손끝까지 차가운 힘이 스며든다. (공격력 +1, 최대 체력 +2)"]);
  game.saveGame && game.saveGame();
  sfx("levelup", 0.5, 1.5);
  await game.say(["…선돌 사이의 공기가 일렁인다. 낯선 빛의 문이 열렸다.", "문 너머로 햇살과 커다란 돌문이 언뜻 비친다."]);
  game.toast(() => (input.last === "pad" ? "빛의 문: X" : input.last === "touch" ? "빛의 문: 화면의 「???」 버튼" : "빛의 문: 화면의 「???」 버튼 · Enter"), 4); // UI-CH D-160
}

// ---------- the gate of light: from the wolf's den to the plaza in front of Gwanghwamun and back ----------
// the on-screen button (main.js) shows this label; null hides it
export function warpLabel(game) {
  const id = game.room && game.room.id;
  if (id === "f5" && game.state.flags.wolfDone) return "???"; // the user wants the place unnamed until the hero arrives
  if (id === "gw") return "흰 늑대의 굴로 돌아가기";
  return null;
}
export async function warp(game) {
  const id = game.room.id;
  if (id === "gw") return goBackToDen(game);
  if (id !== "f5" || !game.state.flags.wolfDone) return;
  sfx("levelup", 0.7, 1.3);
  game.whiteFlash(0.9, 1.0);
  await game.wait(0.25);
  await game.goRoom("gw", null, { x: 5, y: 7.2 });
}
async function goBackToDen(game) {
  sfx("levelup", 0.6, 1.1);
  game.whiteFlash(0.7, 0.8);
  await game.wait(0.2);
  await game.goRoom("f5", null, { x: 5, y: 4.4 });
}
async function portalBack(game) {
  const c = await game.choose("빛의 문이 일렁인다. 흰 늑대의 굴로 돌아갈까?", ["돌아간다", "조금 더 머문다"]);
  if (c === 0) await goBackToDen(game);
}
// a shimmering oval of light standing on the floor
function drawLightGate(g, x, y, t) {
  const q = toScreen(x, y), cx = Math.round(q.x), cy = Math.round(q.y);
  for (let i = 0; i < 3; i++) {
    g.fillStyle = `rgba(120,180,255,${0.22 + 0.08 * Math.sin(t * 3 + i)})`;
    g.beginPath(); g.ellipse(cx, cy - 16, 10 - i * 3, 18 - i * 4, 0, 0, TAU); g.fill();
  }
  g.strokeStyle = `rgba(90,160,255,${0.7 + 0.3 * Math.sin(t * 5)})`; g.lineWidth = 2;
  g.beginPath(); g.ellipse(cx + 0.5, cy - 15.5, 10, 18, 0, 0, TAU); g.stroke();
  g.fillStyle = "rgba(110,170,255,0.45)";
  g.beginPath(); g.ellipse(cx, cy + 1, 12, 4, 0, 0, TAU); g.fill();
  for (let k = 0; k < 6; k++) {
    const a = t * 1.6 + k * 1.05, r = 8 + 3 * Math.sin(t * 2 + k);
    g.fillStyle = "#f2fbff"; g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy - 16 + Math.sin(a) * r * 1.7), 1, 1);
  }
}

// ---------- the buried tomb: stair, rock rim, torches, falling dirt ----------
function drawStairDown(g, room) {
  const im = IMG.prop.stairdown, s = room.def.stair;
  if (!im) return;
  const c = toScreen((s[0] + s[2]) / 2, s[3]);
  const x0 = Math.round(c.x - im.width / 2), y0 = Math.round(c.y - im.height + 2);
  g.drawImage(im, x0, y0);
  // the steps sink into blackness toward the top
  const gr = g.createLinearGradient(0, y0 + 8, 0, y0 + im.height * 0.75);
  gr.addColorStop(0, "rgba(4,2,2,0.92)");
  gr.addColorStop(1, "rgba(4,2,2,0)");
  g.fillStyle = gr;
  g.fillRect(x0 + Math.round(im.width * 0.3), y0 + 8, Math.round(im.width * 0.4), Math.round(im.height * 0.7));
}
// the stair back up at the left wall of the first underground room, daylight falling down it
function drawUpStair(g) {
  const a = toScreen(0, 4);
  for (let i = 0; i < 5; i++) {
    const x = Math.round(a.x) + 26 - i * 6, c = 54 + i * 16;
    g.fillStyle = `rgb(${c + 18},${c + 10},${c})`; g.fillRect(x, a.y, 6, 48);
    g.fillStyle = "rgba(0,0,0,0.4)"; g.fillRect(x + 5, a.y, 1, 48);
  }
  const gr = g.createLinearGradient(a.x, 0, a.x + 44, 0);
  gr.addColorStop(0, "rgba(235,220,170,0.4)");
  gr.addColorStop(1, "rgba(235,220,170,0)");
  g.fillStyle = gr; g.fillRect(a.x, a.y, 44, 48);
}
// rough rock bulging in along the right and bottom edges, so the room reads as dug out of the earth
function drawCaveRim(g, room) {
  const ex = room.def.exits;
  for (let k = 0; k < N; k++) {
    for (const side of ["se", "sw"]) {
      if (ex[side] && k >= 4 && k < 6) continue;
      const h = hash2(k * 7 + (side === "se" ? 3 : 11), room.id.charCodeAt(1));
      const dd = 4 + (h % 6), q = side === "se" ? toScreen(N, k) : toScreen(k, N);
      const x = Math.round(q.x), y = Math.round(q.y);
      g.fillStyle = "#140d09";
      if (side === "se") g.fillRect(x - dd, y, dd, T); else g.fillRect(x, y - dd, T, dd);
      g.fillStyle = "#3a2a1e";
      if (side === "se") { g.fillRect(x - dd - 3, y + (h % 9) + 2, 4, 6 + (h % 7)); g.fillRect(x - dd - 1, y + (h % 5) + 12, 2, 4); }
      else { g.fillRect(x + (h % 9) + 2, y - dd - 3, 6 + (h % 7), 4); g.fillRect(x + (h % 5) + 12, y - dd - 1, 4, 2); }
    }
  }
}
function drawGwanghwamun(g, t) {
  const m = IMG.prop.gw_bugaksan, gate = IMG.prop.gwanghwamun;
  if (!m || !gate) return;
  // Bugaksan behind the palace
  g.drawImage(m, toScreen(0, 0).x, 0);
  GW.behindGate(g, null, t); // hidden event: the wyrm and the hands behind the wall
  const c = toScreen(5, 5), gx = Math.round(c.x - gate.width / 2), gy = Math.round(c.y - gate.height + 2);
  // the palace wall (stone below, plaster above, tiled top) runs on past the gate: repeat a slice of it
  const sx = gate.width - 17, sw = 10, wy = gy + 56, wh = gate.height - 61;
  drawWoldae(g);
  g.drawImage(gate, gx, gy);
  // drawn over the picture's own wall ends so no end caps show
  for (let x = gx + 20 - sw; x > toScreen(0, 0).x - sw; x -= sw) g.drawImage(gate, sx, 56, sw, wh, x, wy, sw, wh);
  for (let x = gx + gate.width - 20; x < toScreen(N, 0).x; x += sw) g.drawImage(gate, sx, 56, sw, wh, x, wy, sw, wh);
  GW.overGate(g, null, t); // fingers over the wall tiles
}
// the raised stone terrace (woldae) in front of the gate: slabs, a central royal path, stone railings, steps
function drawWoldae(g) {
  const x0 = toScreen(2, 0).x, x1 = toScreen(8, 0).x, y0 = toScreen(0, 5).y - 2, y1 = toScreen(0, 7).y - 2;
  const cx = toScreen(5, 0).x;
  g.fillStyle = "#958c7c"; g.fillRect(x0, y0, x1 - x0, y1 - y0);
  g.fillStyle = "#877f70";
  for (let y = y0 + 12, r = 0; y < y1 + 12; y += 12, r++) {
    if (y < y1) g.fillRect(x0, y, x1 - x0, 1);
    for (let x = x0 + (r % 2 ? 10 : 0); x < x1; x += 20) g.fillRect(x, y - 12, 1, Math.min(12, y1 - y + 12));
  }
  // the raised central path
  g.fillStyle = "#b3aa98"; g.fillRect(cx - 12, y0, 24, y1 - y0);
  g.fillStyle = "#6e6658"; g.fillRect(cx - 13, y0, 1, y1 - y0); g.fillRect(cx + 12, y0, 1, y1 - y0);
  g.fillStyle = "#9c9382"; for (let y = y0 + 10; y < y1; y += 10) g.fillRect(cx - 12, y, 24, 1);
  // shaded sides and the front face with steps in the middle
  g.fillStyle = "rgba(20,14,10,0.35)"; g.fillRect(x0 - 3, y0, 3, y1 - y0 + 6); g.fillRect(x1, y0, 3, y1 - y0 + 6);
  g.fillStyle = "#635b4e"; g.fillRect(x0, y1, x1 - x0, 6);
  g.fillStyle = "#c2b9a6"; g.fillRect(x0, y1, x1 - x0, 1);
  for (let k = 0; k < 3; k++) { g.fillStyle = k % 2 ? "#a39a88" : "#b8af9c"; g.fillRect(cx - 14, y1 + k * 2, 28, 2); }
  // low stone railings (dolnangan) along the front edge, open at the steps
  for (const [a, b] of [[x0, cx - 16], [cx + 16, x1]]) {
    g.fillStyle = "#3a332b"; g.fillRect(a, y1 - 7, b - a, 4);
    g.fillStyle = "#cfc6b2"; g.fillRect(a, y1 - 6, b - a, 2);
    for (let x = a; x <= b - 3; x += 12) {
      g.fillStyle = "#3a332b"; g.fillRect(x, y1 - 10, 5, 10);
      g.fillStyle = "#d8cfbb"; g.fillRect(x + 1, y1 - 9, 3, 8);
      g.fillStyle = "#a89f8c"; g.fillRect(x + 3, y1 - 8, 1, 7);
    }
  }
}
