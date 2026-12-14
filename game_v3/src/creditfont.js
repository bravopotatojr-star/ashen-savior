// D-226 end-credits lettering, drawn once into a 320-px-wide canvas (1 canvas px = 1 game px), shown at the whole-number game
// scale with pixelated sampling - no blurry runtime scaling.
//  - pixel text: an original pixel font made for this game (cap height 7, descenders 2; Latin, digits, ö · © & and the
//    11 Hangul syllables the credits use, 10x11). Proportional, or monospace (6 px cells) so dotted leaders line up.
//  - headings: Kaushan Script (SIL OFL 1.1, assets/fonts/), rasterised once at a whole pixel size and cut to 1-bit.

// rows top -> bottom from the cap line ('#' = ink). Lowercase rows include the two empty rows above the x-height;
// rows past 7 hang below the baseline.
const L = {
  A: ".###. #...# #...# ##### #...# #...# #...#", B: "####. #...# #...# ####. #...# #...# ####.",
  C: ".###. #...# #.... #.... #.... #...# .###.", D: "####. #...# #...# #...# #...# #...# ####.",
  E: "##### #.... #.... ####. #.... #.... #####", F: "##### #.... #.... ####. #.... #.... #....",
  G: ".###. #...# #.... #.### #...# #...# .####", H: "#...# #...# #...# ##### #...# #...# #...#",
  I: "### .#. .#. .#. .#. .#. ###", J: "..### ...#. ...#. ...#. ...#. #..#. .##..",
  K: "#...# #..#. #.#.. ##... #.#.. #..#. #...#", L: "#.... #.... #.... #.... #.... #.... #####",
  M: "#...# ##.## #.#.# #.#.# #...# #...# #...#", N: "#...# ##..# #.#.# #..## #...# #...# #...#",
  O: ".###. #...# #...# #...# #...# #...# .###.", P: "####. #...# #...# ####. #.... #.... #....",
  Q: ".###. #...# #...# #...# #.#.# #..#. .##.#", R: "####. #...# #...# ####. #.#.. #..#. #...#",
  S: ".#### #.... #.... .###. ....# ....# ####.", T: "##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..",
  U: "#...# #...# #...# #...# #...# #...# .###.", V: "#...# #...# #...# #...# #...# .#.#. ..#..",
  W: "#...# #...# #...# #.#.# #.#.# ##.## #...#", X: "#...# #...# .#.#. ..#.. .#.#. #...# #...#",
  Y: "#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..", Z: "##### ....# ...#. ..#.. .#... #.... #####",
  a: ".... .... .##. ...# .### #..# .###", b: "#... #... ###. #..# #..# #..# ###.",
  c: ".... .... .### #... #... #... .###", d: "...# ...# .### #..# #..# #..# .###",
  e: ".... .... .##. #..# #### #... .###", f: ".## #.. ### #.. #.. #.. #..",
  g: ".... .... .### #..# #..# #..# .### ...# ###.", h: "#... #... ###. #..# #..# #..# #..#",
  i: "# . # # # # #", j: ".# .. .# .# .# .# .# .# #.",
  k: "#... #... #..# #.#. ##.. #.#. #..#", l: "#. #. #. #. #. #. .#",
  m: "..... ..... ####. #.#.# #.#.# #.#.# #.#.#", n: ".... .... ###. #..# #..# #..# #..#",
  o: ".... .... .##. #..# #..# #..# .##.", p: ".... .... ###. #..# #..# #..# ###. #... #...",
  q: ".... .... .### #..# #..# #..# .### ...# ...#", r: ".... .... #.## ##.. #... #... #...",
  s: ".... .... .### #... .##. ...# ###.", t: ".#. .#. ### .#. .#. .#. ..#",
  u: ".... .... #..# #..# #..# #..# .###", v: "..... ..... #...# #...# .#.#. .#.#. ..#..",
  w: "..... ..... #...# #...# #.#.# #.#.# .#.#.", x: ".... .... #..# #..# .##. #..# #..#",
  y: ".... .... #..# #..# #..# #..# .### ...# ###.", z: ".... .... #### ...# .##. #... ####",
  "ö": "#..# .... .##. #..# #..# #..# .##.",
  "è": "#... .#.. .##. #..# #### #... .###",
  0: ".##. #..# #.## ##.# #..# #..# .##.", 1: ".#. ##. .#. .#. .#. .#. ###",
  2: ".##. #..# ...# ..#. .#.. #... ####", 3: "###. ...# ...# .##. ...# ...# ###.",
  4: "..#. .##. #.#. #.#. #### ..#. ..#.", 5: "#### #... ###. ...# ...# #..# .##.",
  6: ".##. #... #... ###. #..# #..# .##.", 7: "#### ...# ..#. ..#. .#.. .#.. .#..",
  8: ".##. #..# #..# .##. #..# #..# .##.", 9: ".##. #..# #..# .### ...# ...# .##.",
  ".": ". . . . . . #", ",": ". . . . . . # #", "'": "# #", ":": ". . # . . # .", "-": "... ... ... ###",
  "·": ". . . #", "(": ".# #. #. #. #. #. .#", ")": "#. .# .# .# .# .# #.", "/": "..# ..# .#. .#. .#. #.. #..",
  "&": ".##.. #..#. .##.. .#... #.#.# #..#. .##.#",
  "©": ".#####. #.....# #.###.# #.#...# #.###.# #.....# .#####.",
};
// Hangul 10x11: rows start 2 above the cap line and end 2 below the baseline (sits on the same line as Latin)
const HG = {
  "재": "......#.#. ......#.#. #####.#.#. ..#...#.#. ..#...###. .#.#..#.#. .#.#..#.#. #...#.#.#. ......#.#. ......#.#. ......#.#.",
  "의": "........#. ..###...#. .#...#..#. .#...#..#. .#...#..#. ..###...#. ........#. ######..#. ........#. ........#. ........#.",
  "구": ".......... #########. ........#. ........#. ........#. .......... ########## ....#..... ....#..... ....#..... ....#.....",
  "원": "........#. ..###...#. .#...#..#. ..###...#. ........#. ######..#. ...#..###. ...#....#. .#........ .#........ .#######..",
  "자": "......#... ......#... #####.#... ..#...#... ..#...###. .#.#..#... .#.#..#... #...#.#... ......#... ......#... ......#...",
  "감": "......#... #####.#... ....#.#... ....#.###. ...#..#... ..#...#... .......... .#######.. .#.....#.. .#.....#.. .#######..",
  "사": "......#... ......#... ..#...#... ..#...#... ..#...###. .#.#..#... .#.#..#... #...#.#... ......#... ......#... ......#...",
  "합": "..#...#... #####.#... .###..#... #...#.###. .###..#... ......#... .......... .#.....#.. .#######.. .#.....#.. .#######..",
  "니": "........#. ........#. .#......#. .#......#. .#......#. .#......#. .#......#. .######.#. ........#. ........#. ........#.",
  "다": "......#... ......#... #####.#... #.....#... #.....###. #.....#... #.....#... #####.#... ......#... ......#... ......#...",
  // D-227 「눌러서 시작」
  "눌": ".#........ .#........ .#######.. .......... ########## ....#..... .#######.. .......#.. .#######.. .#........ .#######..",
  "러": "........#. ........#. #####...#. ....#...#. #####.###. #.......#. #####...#. ........#. ........#. ........#. ........#.",
  "서": "........#. ........#. ..#.....#. ..#.....#. ..#...###. .#.#....#. .#.#....#. #...#...#. ........#. ........#. ........#.",
  "시": "........#. ........#. ..#.....#. ..#.....#. ..#.....#. .#.#....#. .#.#....#. #...#...#. ........#. ........#. ........#.",
  "작": "......#... #####.#... ..#...###. .#.#..#... #...#.#... ......#... .......... ########.. .......#.. .......#.. .......#..",
};
HG["숯"] = ".....#.... ...##.##.. .##....##. ########## ....#..... ....#..... .......... ....#..... .########. ...##.##.. .##....##.";
const GL = {}, HO = {};
for (const [k, v] of Object.entries(L)) GL[k] = v.split(" ");
for (const [k, v] of Object.entries(HG)) { GL[k] = v.split(" "); HO[k] = -2; }
const MONO = 6, SPACE = 3;

const gw = (ch) => (ch === " " ? SPACE : (GL[ch] || GL["?"] || ["###"])[0].length);
const hangul = (ch) => HO[ch] != null;
// advance: proportional = glyph width + 1 (Hangul + 1 too); monospace = 6 px cells (Hangul takes two cells)
export function textWidth(s, mono = false) {
  let w = 0;
  for (const ch of s) w += mono ? (hangul(ch) ? MONO * 2 : MONO) : gw(ch) + 1;
  return Math.max(0, w - (mono ? 0 : 1));
}
// line metrics in px relative to the cap line: Hangul reaches 2 above and 4 below
export function lineBox(s) {
  let top = 0, bot = 7;
  for (const ch of s) { if (hangul(ch)) { top = Math.min(top, -2); bot = Math.max(bot, 9); } else if (GL[ch] && GL[ch].length > 7) bot = Math.max(bot, 9); }
  return { top, bot };
}
// draw s with its cap line at y; per-character colour via colAt(i) (string or function)
export function drawText(g, s, x, y, col, mono = false, scale = 1) {
  let i = 0;
  for (const ch of s) {
    const c = typeof col === "function" ? col(i) : col;
    const rows = ch === " " ? null : GL[ch];
    const cw = ch === " " ? SPACE : gw(ch);
    const cell = mono ? (hangul(ch) ? MONO * 2 : MONO) : cw + 1;
    if (rows) {
      const ox = mono ? Math.floor((cell - 1 - cw) / 2) : 0, oy = HO[ch] || 0;
      g.fillStyle = c;
      for (let r = 0; r < rows.length; r++) for (let q = 0; q < rows[r].length; q++)
        if (rows[r][q] === "#") g.fillRect(x + (ox + q) * scale, y + (oy + r) * scale, scale, scale);
    }
    x += cell * scale; i++;
  }
}

// ---- headings: Kaushan Script, rasterised once and cut to 1 bit ----
const FONT_URL = "assets/fonts/KaushanScript-Regular.ttf";
let headFont = null;
export function loadHeadingFont() {
  if (!headFont) {
    headFont = (async () => {
      try { const f = new FontFace("CreditsKaushan", `url(${FONT_URL})`); await f.load(); document.fonts.add(f); return true; }
      catch { return false; }
    })();
  }
  return headFont;
}
// returns a canvas holding the heading in col (1-bit alpha), or null if the font is missing
export function headingBitmap(text, px, col, thr = 120) {
  const c = document.createElement("canvas"), g = c.getContext("2d");
  g.font = `${px}px CreditsKaushan`;
  const w = Math.ceil(g.measureText(text).width) + 6, h = Math.ceil(px * 1.6);
  c.width = w; c.height = h;
  g.font = `${px}px CreditsKaushan`; g.textBaseline = "alphabetic"; g.fillStyle = "#fff";
  g.fillText(text, 3, Math.round(px * 1.05));
  const im = g.getImageData(0, 0, w, h), d = im.data;
  const rgb = [1, 3, 5].map((k) => parseInt(col.slice(k, k + 2), 16));
  let minY = h, maxY = -1, minX = w, maxX = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (y * w + x) * 4, on = d[p + 3] >= thr;
    d[p] = rgb[0]; d[p + 1] = rgb[1]; d[p + 2] = rgb[2]; d[p + 3] = on ? 255 : 0;
    if (on) { if (y < minY) minY = y; if (y > maxY) maxY = y; if (x < minX) minX = x; if (x > maxX) maxX = x; }
  }
  if (maxY < 0) return null;
  g.putImageData(im, 0, 0);
  const o = document.createElement("canvas");
  o.width = maxX - minX + 1; o.height = maxY - minY + 1;
  o.getContext("2d").drawImage(c, -minX, -minY);
  return o;
}
