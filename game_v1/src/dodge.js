// Webtoon-style dodging: every roll leaves ink afterimages and a small sound-word ("휙");
// a roll that slips through an enemy blow at the last instant is a PERFECT DODGE:
// time slows, manga focus lines close in around the hero, a big brush-lettered "회피!" slams onto the screen.
import { sfx } from "./engine.js";

const WORDS = ["휙", "슥", "휘릭"];
const texts = []; // { wx, wy, word, big, t0, dur, rot, dx }
let perfect = null; // { t0, wx, wy }

const now = () => performance.now() / 1000;

export function onRoll(game) {
  const p = game.player;
  p.perfected = false;
  p.ghosts = [];
  texts.push({ wx: p.x, wy: p.y, word: WORDS[(Math.random() * WORDS.length) | 0], big: false, t0: now(), dur: 0.45, rot: (Math.random() - 0.5) * 0.4, dx: (Math.random() - 0.5) * 10 });
  if (texts.length > 6) texts.shift();
}

// called by hurtPlayer when a rolling hero's i-frames swallow a blow
export function perfectDodge(game) {
  const p = game.player;
  if (p.perfected || game.scripting > 0) return;
  p.perfected = true;
  p.iframes = Math.max(p.iframes, 0.45);
  game.slowT = 0.3; // real seconds of slow motion (main.js tick)
  perfect = { t0: now(), wx: p.x, wy: p.y };
  texts.push({ wx: p.x, wy: p.y, word: "회피!", big: true, t0: now(), dur: 0.65, rot: -0.12, dx: 0 });
  sfx("swing", 0.9, 1.7);
  setTimeout(() => sfx("ui", 0.6, 1.4), 60);
}

// ---------- drawing (screen space, after the world is composed) ----------
// view(wx, wy) -> {x, y} logical screen position of a world point
export function drawDodge(g, W, H, view) {
  const t = now();
  if (perfect) {
    const k = (t - perfect.t0) / 0.5;
    if (k >= 1) perfect = null;
    else drawFocusLines(g, W, H, view(perfect.wx, perfect.wy), k);
  }
  for (let i = texts.length - 1; i >= 0; i--) {
    const s = texts[i], k = (t - s.t0) / s.dur;
    if (k >= 1) { texts.splice(i, 1); continue; }
    drawWord(g, s, view(s.wx, s.wy), k);
  }
}

// manga focus lines: thin black wedges from the screen edge toward the hero, a white flash ring, a panel border
function drawFocusLines(g, W, H, c, k) {
  const a = k < 0.12 ? k / 0.12 : 1 - Math.max(0, (k - 0.55) / 0.45);
  g.save();
  // the panel goes pale for an instant
  if (k < 0.15) { g.fillStyle = `rgba(235,245,255,${0.35 * (1 - k / 0.15)})`; g.fillRect(0, 0, W, H); }
  const R = Math.hypot(W, H);
  const inner = 70 + 30 * (1 - a);
  g.fillStyle = `rgba(8,8,12,${0.85 * a})`;
  // seeded by index so the lines don't crawl from frame to frame (jitter a little for life)
  for (let i = 0; i < 64; i++) {
    const ang = (i / 64) * Math.PI * 2 + ((i * 7919) % 13) * 0.01 + Math.sin(k * 30 + i) * 0.004;
    const w = 0.006 + ((i * 104729) % 7) * 0.0025;
    const r0 = inner + ((i * 31) % 5) * 14;
    g.beginPath();
    g.moveTo(c.x + Math.cos(ang) * r0, c.y + Math.sin(ang) * r0);
    g.lineTo(c.x + Math.cos(ang - w) * R, c.y + Math.sin(ang - w) * R);
    g.lineTo(c.x + Math.cos(ang + w) * R, c.y + Math.sin(ang + w) * R);
    g.closePath(); g.fill();
  }
  // a bold ink panel frame
  g.strokeStyle = `rgba(10,10,14,${a})`;
  g.lineWidth = 6;
  g.strokeRect(3, 3, W - 6, H - 6);
  g.restore();
}

function drawWord(g, s, c, k) {
  const pop = s.big ? (k < 0.12 ? 1.8 - (k / 0.12) * 0.8 : 1) : (k < 0.15 ? 0.6 + (k / 0.15) * 0.4 : 1);
  const a = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
  const size = (s.big ? 34 : 13) * pop;
  const x = c.x + s.dx + (s.big ? 0 : 14), y = c.y - (s.big ? 62 : 34) - k * (s.big ? 6 : 12);
  g.save();
  g.translate(x, y);
  g.rotate(s.rot);
  g.globalAlpha = a;
  g.font = `900 ${size}px "Black Han Sans","Noto Sans KR","Malgun Gothic",sans-serif`;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.lineJoin = "round";
  if (s.big) {
    // a slanted speed smear behind the word, then a thick black outline and a white face with a cyan edge
    g.fillStyle = "rgba(255,255,255,0.9)";
    g.beginPath(); g.moveTo(-size * 1.9, -size * 0.15); g.lineTo(size * 1.6, -size * 0.32); g.lineTo(size * 1.7, size * 0.18); g.lineTo(-size * 1.8, size * 0.3); g.closePath(); g.fill();
    g.lineWidth = size * 0.28; g.strokeStyle = "#0a0a10"; g.strokeText(s.word, 0, 0);
    g.lineWidth = size * 0.1; g.strokeStyle = "#7fd8ff"; g.strokeText(s.word, 0, 0);
    g.fillStyle = "#ffffff"; g.fillText(s.word, 0, 0);
  } else {
    g.lineWidth = 3.5; g.strokeStyle = "rgba(10,10,14,0.9)"; g.strokeText(s.word, 0, 0);
    g.fillStyle = "#f4f1e8"; g.fillText(s.word, 0, 0);
  }
  g.restore();
}
