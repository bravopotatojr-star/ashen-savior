// AU-5 story voices, V3 core 11 lines + D-219 opening/ending narration (D-127 3) (D-46 English only, D-127 4, D-181 1): the Korean line on screen -> its English voice file (assets/voice/story_*.mp3).
// A line plays when it is shown (say / cut / choose prompt), the previous one stops when the next line comes or the box closes.
// Level: the event's Soot speech path (file x VOICE_GAIN 1.3 x EV_TRIM_VOX 0.25 on the voice bus) so both sit within +-1 LU (D-181 1).
import { audio, duckForVoice } from "./engine.js";

const GAIN = 1.3 * 0.25;
const MAP = {
  "나그네: …대마왕이…": "story_wanderer_demonking",
  "우두머리: 나는 대천사께서 보낸 사자다.": "story_leader_envoy",
  "우두머리: 대마왕은… 너다.": "story_leader_isyou",
  "우두머리: 네가 칼을 휘두를 때마다 세상이 시들었다. 보았을 테지.": "story_leader_withered",
  "우두머리: 옛날, 너와 함께 세상을 멸망시킨 마검이다.": "story_leader_ruin",
  "우두머리: 나를 살려 두면, 의식을 마칠 수 있다.": "story_leader_spare",
  "우두머리: 그분이 깨어나… 너를 봉인할 것이다.": "story_leader_seal",
  "우두머리: …선택해라, 재의 제단에서 일어난 자여.": "story_leader_choose",
  "나그네: 대마왕이 깨어난다…!": "story_wanderer_awakens",
  "우두머리: …역시, 너였구나.": "story_leader_wasyou",
  "잿더미 아래에서 작은 싹이 돋았다.": "story_endc_sprout_n", // D-219: the narrator take; falls back to the AU-5 storyteller file until it exists
  // D-219: opening (first wake + re-wake) and endings A / B / C narration, one narrator voice (wp/D-219/map.tsv)
  "…재가 내린다.": "story_open_ash",
  "선돌이 둘러선 재의 제단. 나는 이 위에서 눈을 떴다.": "story_open_altar",
  "아무것도… 기억나지 않는다.": "story_open_noremember",
  "곁에 누군가 있었다. 흰 머리의 나그네.": "story_open_wanderer",
  "나그네는 나를 보고 얼어붙었다.": "story_open_froze",
  "그는 비명을 지르며 잿더미 속으로 달아났다.": "story_open_fled",
  "…또다시, 재가 내린다.": "story_open_again",
  "어쩐지… 처음이 아닌 것 같다.": "story_open_notfirst",
  "흰 머리의 나그네가 달아났다.": "story_open_ranaway",
  "의식장은 고요했다.": "story_enda_silent",
  "흰 머리의 나그네가 원 한가운데 쓰러져 있다. 재의 제단에서 함께 깨어났던 그자다.": "story_enda_fallen",
  "곁을 지키던 이가 아무도 남지 않아, 의식은 끝나지 못한 듯하다.": "story_enda_unfinished",
  "…원이 희미하게 빛나다가, 꺼졌다.": "story_enda_circle",
  "멀리서 무언가 무너지는 소리가 들려온다.": "story_enda_crumble",
  "세상은 시들어 가고, 아무도 남지 않았다.": "story_enda_noone",
  "…너무 늦었다.": "story_enda_toolate",
  "졸음이 밀려온다.": "story_enda_drowsy",
  "나는 다시 잠든다.": "story_enda_sleep",
  "사자의 숨이 멎었다.": "story_endb_breath",
  "빛은 끝내 깨어나지 못했다.": "story_endb_nolight",
  "내가 살려 보냈던 이들도, 잿빛 바람 속에서 하나둘 쓰러졌다.": "story_endb_spared",
  "하늘이 검게 물들고, 마지막 마을이 잿빛으로 식어 갔다.": "story_endb_lastvillage",
  "세상은 멸망했다.": "story_endb_ended",
  "그리고 나는… 비로소 깨어났다.": "story_endb_awoke",
  "사자는 비틀거리며 일어나, 끊긴 노래를 이었다.": "story_endc_song",
  "무덤 천장이 갈라지고 빛이 쏟아져 내렸다.": "story_endc_light",
  "빛의 수호자가 내려와 내게 손을 얹었다.": "story_endc_guardian",
  "몸이 돌처럼 식어 간다. …이상하게도, 편안했다.": "story_endc_stone",
  "문지기 기사는 마을 어귀를 지켰다. 다시는 교단의 문장을 달지 않았다.": "story_endc_gate",
  "숲에서는 가끔, 늙은 곰의 울음소리가 들려온다고 한다.": "story_endc_bear",
  "풀려난 습격자는 마을의 우물을 다시 팠다.": "story_endc_well",
  "무덤의 마녀는 해골들을 흙으로 돌려보내고, 다시는 땅 위로 올라오지 않았다.": "story_endc_witch",
};
// lines that the previous file already speaks (one recording covers two boxes): they keep it playing
const CONT = new Set(); // V3: the gate line is not voiced
const FALLBACK = { story_endc_sprout_n: "story_endc_sprout" };
const buf = {};
let loading = null, cur = null;
function load() {
  if (loading || !audio.ctx) return loading;
  const ctx = audio.ctx;
  loading = Promise.all([...new Set(Object.values(MAP))].map(async (n) => {
    try {
      let r = await fetch(`assets/voice/${n}.mp3`);
      if (!r.ok && FALLBACK[n]) r = await fetch(`assets/voice/${FALLBACK[n]}.mp3`);
      if (r.ok) buf[n] = await ctx.decodeAudioData(await r.arrayBuffer());
    } catch { /* missing file: the line stays silent */ }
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
  cur = { s, g, n, dur: b.duration, end: ctx.currentTime + b.duration }; // D-241: end time for the auto-advance
  s.onended = () => { if (cur && cur.s === s) cur = null; };
  duckForVoice(b.duration);
  const L = window.__sndLog; if (L) L.push({ t: +ctx.currentTime.toFixed(3), real: +(performance.now() / 1000).toFixed(3), name: n, bus: "vox", vol: GAIN, rate: 1, pan: 0 });
  return true;
}
export const preloadStoryVoice = load;
window.__storyVoice = { MAP, get cur() { return cur && cur.n; } };
// D-241: auto-advance needs to know whether a line has a voice at all, and how long the playing one has left
export const hasStoryVoice = (line) => !!(line && (MAP[line] || CONT.has(line)));
export function storyVoiceLeft() {
  if (!cur || !audio.ctx || !cur.end) return 0;
  return Math.max(0, cur.end - audio.ctx.currentTime);
}
export const storyVoiceDur = () => (cur && cur.dur) || 0;
