// AU-5 story voices (D-46 English only, D-127 4, D-181 1): the Korean line on screen -> its English voice file (assets/voice/story_*.mp3).
// A line plays when it is shown (say / cut / choose prompt), the previous one stops when the next line comes or the box closes.
// Level: the event's Soot speech path (file x VOICE_GAIN 1.3 x EV_TRIM_VOX 0.25 on the voice bus) so both sit within +-1 LU (D-181 1).
import { audio, duckForVoice } from "./engine.js";

const GAIN = 1.3 * 0.25;
const MAP = {
  "나그네: …대마왕이…": "story_wanderer_demonking",
  "우두머리: …왔구나. 재의 제단에서 함께 깨어난 자여.": "story_leader_arrived",
  "우두머리: 조금만, 조금만 더 있으면 의식이 끝난다.": "story_leader_almost",
  "우두머리: 너를 들일 수는 없다!": "story_leader_cannot",
  "우두머리: 나는 대천사께서 보낸 사자다.": "story_leader_envoy",
  "우두머리: 그분을 다시 깨우러 이 땅에 내려왔지.": "story_leader_wakehim",
  "우두머리: 재의 제단에서 너와 함께 눈을 떴을 때… 알았다.": "story_leader_knew",
  "우두머리: 대마왕은… 너다.": "story_leader_isyou",
  "우두머리: 네가 칼을 휘두를 때마다 세상이 시들었다. 보았을 테지.": "story_leader_withered",
  "우두머리: 네 손의 그 검… 재의 제단에 꽂혀 너를 기다리던 그것.": "story_leader_sword",
  "우두머리: 옛날, 너와 함께 세상을 멸망시킨 마검이다.": "story_leader_ruin",
  "우두머리: 네가 잊어도 검은 잊지 않았다. 그래서 다시 네 손에 돌아온 것이다.": "story_leader_remembers",
  "우두머리: 교단원들은 너를 막으려 했던 것뿐이다.": "story_leader_cult",
  "우두머리: 강물에 휩쓸리던 자를 외면했지. 그게 네 본성이다.": "story_leader_river_left",
  "우두머리: 어부를 건져 냈다지. …마왕도 손을 뻗을 줄은 아는군.": "story_leader_river_saved",
  "우두머리: 나를 살려 두면, 의식을 마칠 수 있다.": "story_leader_spare",
  "우두머리: 그분이 깨어나… 너를 봉인할 것이다.": "story_leader_seal",
  "우두머리: …선택해라, 재의 제단에서 일어난 자여.": "story_leader_choose",
  "짐승지기: 이 아이는 아무 죄도 없어…": "story_owner_innocent",
  "짐승지기: …고마워. 고마워…": "story_owner_thanks",
  "짐승지기: 이 아이가 처음으로 겁에 질려 울었던 날… 네가 재의 제단에서 깨어난 날이었어.": "story_owner_dayyouwoke",
  "마녀: …우두머리님께는… 가지 마라. 그분만은… 부탁이다…": "story_witch_dontgo",
  "마녀: 우두머리님은 너를 죽이려는 게 아니다. 잠재우려는 거다. 그 차이를 알아 둬라.": "story_witch_sleep",
  "교단원: 우리 교단은 그 검을 '시드는 칼'이라 부른다. 그것이 지나간 자리엔 풀 한 포기 안 남지.": "story_cult_withering",
  "교단원: 재의 제단에서 일어난 자여. 너는… 아직 아무것도 모르는구나.": "story_cult_knownothing",
  "대장장이: 망치를 대면 쇠는 울리는 법인데, 이놈은… 숨을 쉬어.": "story_smith_breathes",
  "대장장이: 우리 할아비가 그랬소. 옛날 세상을 끝장낸 놈은 검은 검 한 자루를 들고 다녔다고.": "story_smith_grandfather",
  "촌장: …그대가 다녀간 뒤로 밭이 말라 가오.": "story_chief_fields",
  "촌장: 우연이겠지요. 암, 우연이고말고.": "story_chief_coincidence",
  "계집아이: …괴물이 지나간 자리는 꽃이 다 시든대.": "story_girl_flowers",
  "사내아이: 이제 구세주 놀이 안 해. 괴물 놀이 해.": "story_boy_monster",
  // spared cultists' echo (content.js SPARED_ECHO, said by the leader; only when that one was spared)
  "우두머리: 네가 살려 보낸 습격자가 피를 토하며 여기까지 와서 전했다. 네가 오고 있다고.": "story_echo_raider",
  "우두머리: 문지기 기사는 끝내 수도원 문을 지켰다. …너를 지나 보낸 걸 후회하면서.": "story_echo_gate",
  "우두머리: 짐승지기는 곰을 데리고 숲 깊이 숨었다. 네가 지나간 길을 피해서.": "story_echo_owner",
  "우두머리: 무덤의 마녀는 내게 말했다. 네 눈이 아직 사람의 눈이라고.": "story_echo_guard",
  // the five lines recorded after the first table (D-127 / AU-5 r2 final)
  "나그네: 대마왕이 깨어난다…!": "story_wanderer_awakens",
  "짐승지기: 그만…! 이 아이만은… 제발.": "story_owner_please",
  "문지기 기사: …그분이 말씀하신 자가…": "story_gate_wasyou",
  "우두머리: …역시, 너였구나.": "story_leader_wasyou",
  "잿더미 아래에서 작은 싹이 돋았다.": "story_endc_sprout",
};
// lines that the previous file already speaks (one recording covers two boxes): they keep it playing
const CONT = new Set(["문지기 기사: …너였나."]);
const buf = {};
let loading = null, cur = null;
function load() {
  if (loading || !audio.ctx) return loading;
  const ctx = audio.ctx;
  loading = Promise.all([...new Set(Object.values(MAP))].map(async (n) => {
    try { const r = await fetch(`assets/voice/${n}.mp3`); if (r.ok) buf[n] = await ctx.decodeAudioData(await r.arrayBuffer()); } catch { /* missing file: the line stays silent */ }
  }));
  return loading;
}
export function stopStoryVoice(fade = 0.08) {
  if (!cur || !audio.ctx) { cur = null; return; }
  const t = audio.ctx.currentTime, g = cur.g.gain;
  try { g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + fade); cur.s.stop(t + fade + 0.05); } catch { /* ended */ }
  cur = null;
}
// called with every line shown (null when the box closes)
export function storyVoice(line) {
  if (line && CONT.has(line)) return !!cur;
  stopStoryVoice();
  const n = line && MAP[line];
  if (!n || !audio.ctx) return false;
  load();
  const b = buf[n];
  if (!b) return false; // first lines of a session may still be decoding: they stay silent rather than start late
  const ctx = audio.ctx, s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = b; g.gain.value = GAIN; s.connect(g); g.connect(audio.voxGain || audio.sfxGain); s.start();
  cur = { s, g, n };
  s.onended = () => { if (cur && cur.s === s) cur = null; };
  duckForVoice(b.duration);
  const L = window.__sndLog; if (L) L.push({ t: +ctx.currentTime.toFixed(3), real: +(performance.now() / 1000).toFixed(3), name: n, bus: "vox", vol: GAIN, rate: 1, pan: 0 });
  return true;
}
export const preloadStoryVoice = load;
window.__storyVoice = { MAP, get cur() { return cur && cur.n; } };
