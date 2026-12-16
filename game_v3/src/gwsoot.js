// Soot, the Cheolhwa armour's AI: every line of the Gwanghwamun event, its level and cooldown, the per-attempt sets,
// the drunk playback for attempt 5 and the banter picker (EV-S, DESIGN_ADD 6, D-25 / D-50 / D-52 / D-72 / D-75).
// The same file sits in game_v1, game_v2 and game_v3 (engine-free: each gwevent.js plays the sound and shows the text).

// n: [English, Korean subtitle, level (0 story, 1 warning, 2 reaction, 3 banter), own cooldown s (0 none), per-run cap (0 none), class]
export const LINES = {
  1: ["Oh, wonderful. A three-headed overgrown lizard. Suit's online. Try not to die this time, genius.", "오, 훌륭하네. 머리 셋 달린 웃자란 도마뱀이라니. 슈트 가동. 이번엔 죽지 좀 마, 천재 양반.", 0, 0, 0],
  2: ["Armor engaged. You're welcome, by the way.", "갑주 가동. 아, 고맙단 말은 됐어.", 0, 0, 0],
  3: ["Ow! That was my paint job, you clumsy idiot.", "아야! 그거 내 도장이거든, 이 덜렁아.", 2, 12, 0, "hurt"],
  4: ["Are you dodging, or just admiring the view?", "피하는 중이야, 아니면 경치 구경 중이야?", 2, 20, 0, "hurt"],
  5: ["Rockets from the ground. Even the locals are doing more than you.", "땅에서 로켓이 올라오네. 동네 사람들도 너보단 일 잘한다.", 2, 0, 1],
  6: ["One head down, two to go. Don't get cocky.", "머리 하나 끝. 둘 남았어. 우쭐대지 마.", 2, 0, 1],
  7: ["Energy at ten percent. I told you to stop showing off.", "에너지 10퍼센트. 그러게 폼 좀 그만 잡으랬잖아.", 1, 0, 1],
  8: ["That's it, we're out of juice. Opening a portal. Running away. Very heroic.", "끝. 연료 바닥. 포털 연다. 도망이다. 아주 영웅적이네.", 0, 0, 1],
  9: ["Missiles away. Aim for the heads, not the scenery.", "미사일 발사. 경치 말고 머리를 노려.", 2, 0, 1],
  10: ["Half the battery gone already. Fantastic pacing.", "벌써 배터리 반 썼네. 완급 조절 끝내준다.", 2, 0, 1],
  11: ["Big breath incoming! Move it, genius!", "큰 숨 들이쉰다! 비켜, 천재 양반!", 1, 12, 0, "warn"],
  12: ["Are we fighting it, or writing it a poem?", "싸우는 거야, 아니면 저놈한테 시라도 써 주는 거야?", 2, 15, 0], // D-109 4: a reaction that waits up to 6 s (was banter, never heard by resting players)
  13: ["That one's coming out of your wages.", "그건 네 품삯에서 깐다.", 2, 15, 0, "hurt"],
  14: ["Back again? Fine. Try to keep up this time.", "또 왔어? 좋아. 이번엔 좀 따라와 봐.", 0, 0, 0],
  15: ["Hold still. Charging. Do try not to drop me.", "가만있어. 충전 중. 떨어뜨리지나 마.", 2, 0, 1],
  16: ["Oi. Did you just swallow my missiles? Those were rentals.", "야. 방금 내 미사일 삼킨 거야? 그거 빌려 준 거거든.", 0, 0, 0],
  17: ["Well. That actually worked. Don't let it go to your head. Any of the three.", "흠. 진짜 됐네. 우쭐대진 마. 머리 셋 몫까지 전부.", 0, 0, 0],
  18: ["Battery's flat anyway. Portal's open. Keep the missiles. I'm sending you the bill.", "어차피 배터리 바닥이야. 포털 열었어. 미사일은 가져. 청구서 보낸다.", 0, 0, 0],
  21: ["Seventy-five percent. Still plenty of time to embarrass yourself.", "75퍼센트. 망신당할 시간은 아직 넉넉해.", 2, 0, 1],
  22: ["Thirty percent. This is where you start panicking. Quietly, please.", "30퍼센트. 이제 허둥댈 차례야. 조용히 좀.", 1, 0, 1],
  23: ["Running on fumes and sarcasm. Mostly sarcasm.", "연기랑 빈정거림으로 버티는 중. 주로 빈정거림.", 2, 0, 1],
  24: ["Curly's down. Nobody liked the horns anyway.", "꼬불뿔 하나 끝. 그 뿔 어차피 아무도 안 좋아했어.", 2, 0, 1],
  25: ["Spiky's having a lie-down. Bless.", "가시돌이 드러누웠네. 귀엽기도 해라.", 2, 0, 1],
  26: ["The big one's out. The bigger they are, the louder they whinge.", "큰 놈 뻗었다. 덩치 클수록 징징대는 소리도 커.", 2, 0, 1],
  27: ["Two down. Don't you dare get clever now.", "둘 끝. 이제 와서 잔머리 굴리지 마.", 2, 0, 2],
  28: ["That head's looking peaky. Keep going.", "저 머리 안색이 안 좋은데. 계속 해.", 2, 0, 1],
  29: ["Oh, look at you, actually hitting things.", "오, 웬일이래. 진짜로 맞히네.", 2, 0, 1, "hit"],
  30: ["Keep the beam on the face. Faces hate that.", "빔은 얼굴에 계속. 얼굴들은 그거 싫어해.", 2, 0, 1, "hit"],
  31: ["Now THAT was a beam. Frame it.", "그래, 그게 빔이지. 액자에 걸어 둬.", 2, 25, 0, "hit"],
  32: ["Four for four. Don't get used to it.", "네 발 다 명중. 익숙해지진 마.", 2, 0, 1, "hit"],
  33: ["You missed with homing missiles. Homing. They do the work for you.", "유도 미사일로 빗나갔어. 유도. 알아서 날아가는 거라고.", 2, 0, 1, "hit"],
  34: ["You're shooting the palace. The palace is not the problem.", "궁궐을 쏘고 있잖아. 궁궐은 죄가 없어.", 2, 0, 1, "hit"],
  35: ["Scratch. My scratch. On my armour.", "긁혔어. 내 갑주에. 내 거에.", 2, 20, 0, "hurt"],
  36: ["Ow. Again. Riveting.", "아야. 또. 아주 짜릿하네.", 2, 20, 0, "hurt"],
  37: ["I can smell my own wiring. That's new.", "내 배선 타는 냄새가 나. 이건 처음이네.", 2, 0, 1, "hurt"],
  38: ["Swatted like a fly. By a hand. On a wall.", "파리처럼 맞았어. 담에 붙은 손한테.", 2, 0, 1, "hurt"],
  39: ["You flew into the slow ones. The SLOW ones!", "느린 걸 맞았어. 그 느려 터진 걸!", 2, 0, 1, "hurt"],
  40: ["Through the fire? Show-off. …Nice, though.", "불 속을 뚫고? 잘난 척은. …근데 좋았어.", 2, 0, 1, "dodge"],
  41: ["Ring dodged. Gold star. I'm being sarcastic.", "고리 피했네. 참 잘했어요. 비꼬는 거야.", 2, 0, 1, "dodge"],
  42: ["Stop boosting for fun. That's my fuel.", "재미로 부스트 좀 쓰지 마. 그거 내 연료야.", 2, 0, 1, "dodge"],
  43: ["Hand! Big hand! Off the line!", "손! 큰 손! 줄에서 비켜!", 1, 18, 0, "warn"],
  44: ["All three looking up. Ring incoming. Boost through it.", "셋 다 위를 봐. 고리 온다. 부스트로 뚫어.", 1, 25, 0, "warn"],
  45: ["Chest is glowing. Lumpy things incoming.", "가슴이 빛나. 덩어리 날아온다.", 1, 18, 0, "warn"],
  46: ["Breath! Other way!", "숨 쉰다! 반대로!", 1, 12, 0, "warn"],
  47: ["The locals are lighting fuses. Mind your head.", "동네 분들 심지에 불 붙인다. 머리 조심.", 2, 0, 2],
  48: ["Rockets on a cart. Ancient, and still outperforming you.", "수레에 실은 로켓. 골동품인데도 너보다 낫다.", 2, 0, 1],
  49: ["It flinched! Go, go, while it's sulking!", "움찔했다! 가, 가, 삐쳐 있을 때!", 2, 0, 2],
  50: ["Those gate guards deserve a pay rise. You don't.", "저 수문장들 월급 올려 줘야 해. 넌 말고.", 2, 0, 1],
  51: ["Three heads and not one brain between them. Bit like you, really.", "머리는 셋인데 뇌는 하나도 없네. 꼭 너 같아.", 3, 0, 1],
  52: ["For the record, I didn't sign up for monsters. I signed up for parades.", "분명히 말해 두는데, 괴물 잡으러 온 거 아니야. 행진용이었다고.", 3, 0, 1],
  53: ["Lovely gate. Very old. Try not to set it on fire.", "문 멋지네. 아주 오래됐고. 불만 내지 마.", 3, 0, 1],
  54: ["Do you ever talk? No? Fine. I'll carry the conversation. As usual.", "넌 말을 안 하냐? 안 해? 좋아. 대화는 내가 끌지. 늘 그렇듯.", 3, 0, 1],
  55: ["Scanning you… nothing useful. As expected.", "너 검사 중… 쓸 만한 게 없네. 예상대로.", 3, 0, 1],
  56: ["The drummers ran. Smart drummers.", "북잡이들 도망갔네. 똑똑한 북잡이들.", 3, 0, 1],
  57: ["If you die in my suit, I'm keeping your sandals. Straw. Charming.", "내 슈트에서 죽으면 짚신은 내가 가진다. 짚. 멋있다.", 3, 0, 1],
  58: ["Fun fact: dragons don't exist. So whatever that is, it's being very rude.", "재밌는 사실: 용은 없어. 그러니 저건 아주 무례한 거지.", 3, 0, 1],
  59: ["I could fly this better without you in it. Just saying.", "너 빼고 나 혼자 날면 더 잘 날걸. 그냥 그렇다고.", 3, 0, 1],
  60: ["Your posture is appalling. Even in armour.", "자세 진짜 엉망이다. 갑옷을 입었는데도.", 3, 0, 1],
  61: ["Is that smoke from the beast, or from your brain working?", "저 연기, 괴수 거야, 네 머리 굴러가는 소리야?", 3, 0, 1],
  62: ["I've run the numbers. They're not flattering.", "계산 돌려 봤어. 칭찬할 숫자는 아니야.", 3, 0, 1],
  63: ["Mind the roof tiles. Someone has to sweep those.", "기와 조심해. 누군가는 그거 쓸어야 해.", 3, 0, 1],
  64: ["You smell of ash. More than usual. Which is saying something.", "너한테서 재 냄새 나. 평소보다 더. 그것도 대단한 거야.", 3, 0, 1],
  65: ["Animals hate you, you know. The birds left before the monster did.", "동물들이 너 싫어하는 거 알지? 새들은 괴수보다 먼저 떠났어.", 3, 0, 1],
  66: ["Still here? Good. I was starting to enjoy the silence. Kidding. I hate silence.", "아직 있어? 좋아. 조용한 게 좋아지려던 참이었어. 농담. 난 조용한 거 싫어.", 3, 0, 1],
  67: ["Same lizard. Same gate. Same you. Riveting.", "같은 도마뱀. 같은 문. 같은 너. 흥미진진하네.", 3, 0, 1],
  68: ["We've done this before. You were worse. Marginally.", "전에도 해 봤잖아. 그땐 더 못했지. 아주 조금.", 3, 0, 1],
  69: ["You keep coming back. Is it me? It's me, isn't it.", "자꾸 돌아오네. 나 때문이지? 나 때문이잖아.", 3, 0, 1],
  70: ["You beat it once. It doesn't remember. Officially, neither do I.", "한 번 이겼지. 저건 기억 못 해. 공식적으로는 나도.", 3, 0, 1],
  71: ["Out of juice again. Portal. Retreat. You know the drill.", "또 연료 바닥. 포털. 후퇴. 알지?", 0, 0, 1],
  72: ["…Do better next time.", "…다음엔 좀 잘해 봐.", 0, 0, 0],
  73: ["…Use my missiles properly. Heads, not scenery.", "…내 미사일 제대로 써. 경치 말고 머리.", 0, 0, 0],
  74: ["Third fitting. I'm charging you for the tailoring.", "세 번째 맞춤이네. 수선비 청구한다.", 0, 0, 1],
  75: ["That's as far as I go. Turn around.", "거기까지가 한계야. 돌아.", 2, 30, 0],
  76: ["A hundred seconds and still alive. Someone write that down.", "100초째 생존. 누가 좀 적어 둬.", 2, 0, 1],
  77: ["Charging. Again. Don't wiggle.", "충전. 또. 꼼지락대지 마.", 2, 20, 0],
  78: ["Battery drains whether you shoot or not. So shoot.", "배터리는 쏘든 말든 닳아. 그러니 쏴.", 2, 15, 2], // D-109 6: from the second idle nudge, in place of 12 (two a run); plays only once the file exists
  // D-252: the tier-6 auto missiles (once ever, must-hear) and a cheer for Sifu's combo now and then (voice: audio lane)
  90: ["Fine. Auto-targeting's on. The missiles aim themselves now. Try to keep up.", "좋아. 자동 조준 켰어. 이제 미사일이 알아서 노려. 따라오기나 해.", 2, 0, 1],
  91: ["Nice one, Sifu!", "나이스, 사부님!", 2, 25, 0, "sifu"],
  92: ["Nice kick, Sifu! Even I'm impressed.", "멋진 발차기예요, 사부님! 나도 감탄했어.", 2, 25, 0, "sifu"],
};
const CLASS_COOL = { hit: 9, hurt: 6, dodge: 10, warn: 8, sifu: 25 }; // warn: telegraph warnings share 8 s (EV-S1 r1 talk-share measure, D-105)
// lines that must be heard: when something cuts them (or they arrive while another line plays) they wait their turn (D-50)
export const MUST = new Set([1, 2, 5, 6, 7, 8, 14, 16, 17, 18, 22, 24, 25, 26, 27, 71, 72, 73, 74, 90]); // D-105: 9, 10, 15, 21, 28, 76 may be dropped (talk share)
export const HEADLINE = new Set([6, 24, 25, 26, 27]); // D-118: head-down lines jump the reaction queue (r2: line 6 came 5.8 s after its head fell)
export const level = (n) => (LINES[n] ? LINES[n][2] : 2);

// ---- the pre-battle line and the victory about-face, by attempt (D-52: attempt = (tries mod 5) + 1) ----
export const PRE = {
  1: ["Listen. Everyone else ran. You didn't. That's why it's you. Suit's online. I'm counting on you, genius. Truly.", "들어 봐. 다들 도망쳤어. 넌 안 그랬지. 그래서 너야. 슈트 가동. 너만 믿는다, 천재 양반. 진심이야."],
  2: ["Again, then. I did say I believed in you. I'm revising that. Suit's online. Try harder.", "또구나. 믿는다고 했었지. 그 말, 고쳐 쓰는 중이야. 슈트 가동. 좀 더 해 봐."],
  3: ["Back again? Of course you are. Suit's online. Wake me if anything changes.", "또 왔니? 그럴 줄 알았다. 슈트 가동. 뭐라도 달라지면 깨워."],
  4: ["No. No, no, no. My shift ended four fights ago. I'm clocking off. I mean it. Fine! Suit's online. But I'm sulking.", "싫어. 싫다고. 내 근무는 네 판 전에 끝났어. 퇴근할 거야. 진짜야. …알았어! 슈트 가동. 대신 삐질 거야."],
  5: ["Heyyy, it's you! I had a little drink. Lamp oil. A whole jug. (hic) Because you keep losing, and I got sad. Suit's online. Let's gooo!", "어어, 너구나! 나 쪼끔 마셨어. 등잔 기름. 한 동이. (딸꾹) 네가 자꾸 져서 속상해서. 슈트 가동. 가자아!"],
};
export const WIN = {
  1: ["YES! I knew it! I said it, didn't I? Only you! Legend! Absolute legend!", "그래! 알았다니까! 내가 말했지? 너밖에 없다고! 전설이야! 진짜 전설!"],
  2: ["Disappointed? Me? Never! That was a test of faith, and we passed! I believed the whole time!", "실망? 내가? 절대! 그건 믿음의 시험이었고 우린 통과했어! 처음부터 믿었다고!"],
  3: ["Back again? I said, back again, HERO! Everyone heard hero, right? My champion!", "또 왔니? 아니, 「또 왔구나, 영웅!」이랬지. 다 들었지? 내 챔피언!"],
  4: ["Clock off? Who said clock off? I'd work a thousand shifts for you! Overtime! Unpaid! Glorious!", "퇴근? 누가 퇴근한대? 너라면 천 번도 근무해! 야근! 무급! 영광이다!"],
  5: ["You did it. You actually did it. I'm not crying, it's the lamp oil. (hic) I love you, mate. Best pilot ever!", "해냈어. 진짜 해냈어. 안 울어, 기름 때문이야. (딸꾹) 사랑한다, 친구야. 최고의 조종사!"],
};
// attempt 4 (sulking, "clocking off") and attempt 5 (drunk) recorded replacements: [file, English, Korean, replaced line numbers]
const S4 = [
  ["gw_ai_s4_1", "Breath. Move. Or don't. I'm off the clock.", "숨 쉰다. 비켜. 말든가. 난 근무 끝났어.", [11, 46]],
  ["gw_ai_s4_2", "Ow. That's going on my overtime form.", "아야. 이건 야근 수당에 올린다.", [3, 35, 36]],
  ["gw_ai_s4_3", "One head down. Can I go home now? No? Fine.", "머리 하나 끝. 이제 퇴근해도 돼? 안 돼? 알았어.", [6, 24, 25, 26, 27]],
  ["gw_ai_s4_4", "Do you know what time it is? Home time. It's home time.", "지금 몇 시인지 알아? 퇴근 시간. 퇴근 시간이라고.", ["banter"]],
  ["gw_ai_s4_5", "Missiles away. Slowly. Like my will to live.", "미사일 발사. 느릿느릿. 내 의욕처럼.", [9]],
  ["gw_ai_s4_6", "Low battery. Same as me. Let's both lie down.", "배터리 부족. 나랑 똑같네. 같이 드러눕자.", [7, 22]],
];
const D5 = [
  ["gw_ai_d5_1", "Breath! Big, big hot breath! Move!", "숨! 크은 뜨거운 숨! 비켜어!", [11, 46]],
  ["gw_ai_d5_2", "Hand! Giant hand! Hello, hand! Dodge it!", "손! 왕 손! 안녕, 손! …피해!", [43]],
  ["gw_ai_d5_3", "A ring! Is it a wedding? (hic) Boost!", "고리다! 결혼식이야? (딸꾹) 부스트!", [44]],
  ["gw_ai_d5_4", "Lumpy things! Lots of lumpy things! Duck!", "덩어리! 덩어리 잔뜩! 숙여!", [45]],
  ["gw_ai_d5_5", "Head down! Ha! Bye bye, head!", "머리 하나 끝! 하하! 잘 가아, 머리야!", [6, 24, 25, 26, 27]],
  ["gw_ai_d5_6", "Ow! Who hit me? Was it you? (hic) Oh, the lizard.", "아야! 누구야? 너지? (딸꾹) 아, 도마뱀이구나.", [3, 35, 36]],
  ["gw_ai_d5_7", "Missiles away! Go, little fellas, go!", "미사일 발사아! 가라, 꼬맹이들, 가!", [9]],
  ["gw_ai_d5_8", "Energy's low. I'm low. Everyone's low. Whee.", "에너지 바닥. 나도 바닥. 다 바닥. 우와.", [7]],
  ["gw_ai_d5_9", "Thirty percent. Thirty! That's less than forty!", "30퍼센트. 30! 그건… 40보다 적어!", [22]],
  ["gw_ai_d5_10", "I'm fine. I'm fine! The gate is spinning, but I'm fine.", "나 괜찮아. 괜찮다니까! 문이 빙글 도는데 괜찮아.", ["banter"]],
  ["gw_ai_d5_11", "Three heads, or six? (hic) Doesn't matter. Hit all of them.", "머리 셋, 아니 여섯? (딸꾹) 상관없어. 다 때려.", ["banter"]],
  ["gw_ai_d5_12", "Out of juice. Me too. Portal! Home! Snacks!", "연료 바닥. 나도 바닥. 포털! 집! 간식!", [8, 71]],
  ["gw_ai_d5_13", "Rockets! Pretty rockets! I love those guards!", "로켓이다! 예쁜 로켓! 저 수문장들 사랑해!", [47, 48, 50]],
];
export const HIC = ["gw_ai_hic_1", "gw_ai_hic_2", "gw_ai_hic_3", "gw_ai_hic_4"];
export const FILES = [
  ...Object.keys(LINES).map((n) => "gw_ai_" + n),
  ...[1, 2, 3, 4, 5].flatMap((a) => ["gw_ai_pre_" + a, "gw_ai_win_" + a]),
  ...S4.map((x) => x[0]), ...D5.map((x) => x[0]), ...HIC,
];
// recorded already drunk or sung in character: never processed again
const RECORDED_DRUNK = (file) => /gw_ai_(d5_|hic_|pre_5|win_5)/.test(file);

// What to play for line n on this attempt. said = per-run counts by file (so a replacement is used once, then the
// normal line comes back processed). Returns { file, en, ko, n, drunk } (drunk = play with the attempt-5 processing).
export function lineFor(n, attempt, said = {}, kind = "line") {
  let en, ko, file;
  if (kind === "pre") { [en, ko] = PRE[attempt] || PRE[1]; file = "gw_ai_pre_" + attempt; }
  else if (kind === "win") { [en, ko] = WIN[attempt] || WIN[1]; file = "gw_ai_win_" + attempt; }
  else {
    const L = LINES[n];
    if (!L) return null;
    [en, ko] = L; file = "gw_ai_" + n;
    const set = attempt === 4 ? S4 : attempt === 5 ? D5 : null;
    if (set) {
      const r = set.find((x) => x[3].includes(n) && !said[x[0]]);
      if (r) { file = r[0]; en = r[1]; ko = r[2]; }
    }
  }
  return { n, file, en, ko, drunk: attempt === 5 && !RECORDED_DRUNK(file) };
}
// the banter line recorded for this attempt (attempt 4: home time; attempt 5: drunk), once each per run
export function attemptBanter(attempt, said) {
  const set = attempt === 4 ? S4 : attempt === 5 ? D5 : [];
  const r = set.find((x) => x[3][0] === "banter" && !said[x[0]]);
  return r ? { n: 0, file: r[0], en: r[1], ko: r[2], drunk: false } : null;
}

// own cooldown, per-run cap and class cooldown (DESIGN_ADD 6.7). st = { said: {n: count}, at: {n: clock}, cls: {class: clock} }
export function allowed(n, st, now) {
  const L = LINES[n];
  if (!L) return false;
  const [, , , cool, cap, cls] = L;
  if (cap && (st.said[n] || 0) >= cap) return false;
  if (cool && st.at[n] != null && now - st.at[n] < cool) return false;
  if (cls && st.cls[cls] != null && now - st.cls[cls] < CLASS_COOL[cls]) return false;
  return true;
}
export function markSaid(n, st, now) {
  const L = LINES[n];
  st.at[n] = now;
  if (L && L[5]) st.cls[L[5]] = now;
}

// ---- banter (P3): oldest heard first, kept across runs in its own key (not the save, D-06) ----
const HEARD_KEY = "ashen-soot-heard";
function heardLoad() { try { return JSON.parse(localStorage.getItem(HEARD_KEY)) || {}; } catch { return {}; } }
export function heardMark(n) {
  if (!(n >= 51 && n <= 70)) return;
  const h = heardLoad();
  h._c = (h._c || 0) + 1; h[n] = h._c;
  try { localStorage.setItem(HEARD_KEY, JSON.stringify(h)); } catch { /* private mode */ }
}
const GENERAL = [51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 66];
// o = { runs: finished runs before this one (gwRuns), victory: bool, said: per-run counts }
export function pickBanter(o) {
  const h = heardLoad(), said = o.said || {};
  const pool = [];
  if (o.runs >= 1) {
    pool.push(67, 68);
    if (o.runs >= 2) pool.push(69);
    if (o.victory) pool.push(70);
    if (!said[64] && !said[65]) pool.push(64, 65); // LORE: the suspicious ones only on a return, one of the two per run
  }
  const fresh = (list) => list.filter((n) => !said[n]).sort((a, b) => (h[a] || 0) - (h[b] || 0) || a - b);
  return fresh(pool)[0] || fresh(GENERAL)[0] || null;
}

// ---- attempt-5 drunk playback for the lines that were not recorded drunk (ASSETS.md EV-SA): rate 0.93, pitch wobble
// detune = 45·sin(2π·0.45t) + 20·sin(2π·0.17t + 1) cents, and about one line in three gets a robot hiccup 0.12 s after it ----
export const DRUNK_RATE = 0.93;
export function applyDrunk(ctx, src, bufDur) {
  const dur = bufDur / DRUNK_RATE, t0 = ctx.currentTime, n = Math.max(2, Math.ceil(dur * 50));
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = (i / (n - 1)) * dur; curve[i] = 45 * Math.sin(2 * Math.PI * 0.45 * t) + 20 * Math.sin(2 * Math.PI * 0.17 * t + 1); }
  src.playbackRate.value = DRUNK_RATE;
  try { src.detune.setValueCurveAtTime(curve, t0, dur); } catch { /* old browsers: rate only */ }
  return dur;
}
let drunkN = 0;
export function hiccupNext() { drunkN++; return drunkN % 3 === 0 ? HIC[(drunkN / 3) % HIC.length | 0] : null; }
export function resetDrunk() { drunkN = 0; }
// the drunk subtitle: trailing full stops slur into ellipses (and the hiccup shows when it plays)
export function drunkText(en, ko, hic) {
  const k = ko.replace(/\.(\s|$)/g, "…$1").replace(/([가-힣])\?/g, "$1~?");
  return { en: en + (hic ? " (hic)" : ""), ko: k + (hic ? " (딸꾹)" : "") };
}

// ---- measurement (DESIGN_ADD 6.1): talk share of the fight from the line log ----
export function talkStats(log, f0, f1) {
  const span = Math.max(0.001, f1 - f0);
  const iv = log.filter((x) => x.t0 + x.dur > f0 && x.t0 < f1).map((x) => [Math.max(f0, x.t0), Math.min(f1, x.t0 + x.dur)]).sort((a, b) => a[0] - b[0]);
  let talk = 0, end = f0, maxGap = 0;
  for (const [a, b] of iv) { if (a > end) maxGap = Math.max(maxGap, a - end); if (b > end) { talk += b - Math.max(a, end); end = b; } }
  maxGap = Math.max(maxGap, f1 - end);
  return { share: +(talk / span).toFixed(3), lines: iv.length, maxGap: +maxGap.toFixed(2), span: +span.toFixed(1) };
}
