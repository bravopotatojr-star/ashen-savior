/* Gamjas studio intro (D-228) — shared, self-contained.
 * Files next to this script: gamjas_intro_atlas.webp, intro_gamjas.mp3, logo_gamjas.mp3
 * API (window.GamjasIntro):
 *   preload(opts)            start loading the atlas early (call on page load)
 *   play(opts) -> Promise    play now. CALL FROM INSIDE A TAP/KEY HANDLER so sound may start.
 *   gate(opts) -> Promise    show "Tap to Start / 눌러서 시작", then play on the first input.
 *   pickMode(opts)           'full' | 'short' | 'reduced' (what play() would do)
 *   active                   true while gate or intro is on screen (inputs are blocked)
 * opts: { base, pixel:{w,h}, muted, volume, mode:'auto'|'full'|'short'|'reduced',
 *         storageKey, revisitDays, zIndex, blockInput, onDone }
 * Timeline is in the spec: test_03/docs/council/wp/D-228/spec.md
 */
(function () {
  'use strict';
  if (window.GamjasIntro) return;
  var SCRIPT_BASE = (function () {
    try { var s = document.currentScript && document.currentScript.src; if (s) return s.slice(0, s.lastIndexOf('/') + 1); } catch (e) {}
    return '';
  })();

  // ---- constants (ms) ----
  var HIT = 2800, FULL_END = 3800, SHORT_END = 1800, SKIP_ARM = 250, SKIP_FADE = 160;
  var FW = 480, FH = 300;                      // atlas frame cell
  var LOGO = { x: 0, y: 1206, w: 1200, h: 553 }; // letters (cream, alpha)
  var POT = { x: 1212, y: 1206, w: 89, h: 72, lx: 786.6, ly: 83.9 }; // potato sprite + its place in logo space
  // frame index in atlas (A = 재의 구원자 V3, P = AMIGOS PARAÍSO)
  // 0 A_key 1 P_title 2 A_monster 3 P_city 4 A_portal 5 P_quetzal 6 A_combat 7 P_map
  // 8 A_reveal 9 P_cipactli 10 A_eyes 11 P_boitata 12 A_endc 13 P_mapinguari 14 A_pose 15 P_street
  // slot: [start, frame, masked]
  var SEQ = [
    [0, 0, 0],                                                       // beat 1: one slow shot
    [400, 1, 0], [600, 2, 0], [800, 3, 0], [1000, 4, 0], [1200, 5, 0], [1400, 6, 0], // 8ths
    [1600, 7, 0], [1700, 8, 0], [1800, 9, 0], [1900, 10, 0], [2000, 11, 0], [2100, 12, 0], [2200, 13, 0], [2300, 14, 0], // 16ths
    [2400, 15, 1], [2500, 0, 1], [2600, 1, 1], [2700, 14, 1]         // inside the letters, zooming out
  ];
  var SPARKS = []; (function () { var r = 7; for (var i = 0; i < 14; i++) { r = (r * 9301 + 49297) % 233280; var a = r / 233280; r = (r * 9301 + 49297) % 233280; var b = r / 233280; SPARKS.push([a, b]); } })();

  var atlas = null, atlasReady = false, atlasWaiters = [];
  function base(o) { return (o && o.base) || SCRIPT_BASE; }
  function preload(o) {
    if (atlas) return;
    atlas = new Image();
    atlas.onload = function () { atlasReady = true; atlasWaiters.splice(0).forEach(function (f) { f(true); }); };
    atlas.onerror = function () { atlasWaiters.splice(0).forEach(function (f) { f(false); }); };
    atlas.src = base(o) + 'gamjas_intro_atlas.webp';
    try { ['intro_gamjas.mp3', 'logo_gamjas.mp3'].forEach(function (f) { var a = new Audio(); a.preload = 'auto'; a.src = base(o) + f; }); } catch (e) {}
  }
  function whenAtlas(ms) {
    return new Promise(function (res) {
      if (atlasReady) return res(true);
      atlasWaiters.push(res); setTimeout(function () { res(atlasReady); }, ms);
    });
  }

  function reducedMotion() { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
  function key(o) { return (o && o.storageKey) || 'gamjas-intro-seen'; }
  function seenRecently(o) {
    try { var v = +localStorage.getItem(key(o)) || 0; var days = (o && o.revisitDays != null) ? o.revisitDays : 7; return v > 0 && (Date.now() - v) < days * 864e5; } catch (e) { return false; }
  }
  function markSeen(o) { try { localStorage.setItem(key(o), String(Date.now())); } catch (e) {} }
  function pickMode(o) {
    var m = (o && o.mode) || 'auto';
    if (m !== 'auto') return m;
    if (reducedMotion()) return 'reduced';
    return seenRecently(o) ? 'short' : 'full';
  }

  // ---- input blocker (window capture; include this script before the game's own scripts) ----
  var blocking = 0, onAnyInput = null, onRelease = null;
  // D-239: only these count as a user activation on Android Chrome (touchstart / touch pointerdown do NOT),
  // so start or retry audio on them. Mouse keeps mousedown (it is an activation for mice).
  var ACT = { keydown: 1, mousedown: 1, pointerup: 1, touchend: 1, click: 1 };
  var EV = ['keydown', 'keyup', 'keypress', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchend', 'touchmove', 'contextmenu', 'wheel'];
  function blocker(e) {
    if (!blocking) return;
    if (e.type === 'keydown' && /^F(5|11|12)$/.test(e.key)) return; // leave reload / fullscreen / devtools
    try { e.stopImmediatePropagation(); if (e.cancelable && e.type !== 'wheel') e.preventDefault(); } catch (x) {}
    if (ACT[e.type]) {
      if (onRelease) { try { onRelease(); } catch (x) {} }
      if (onAnyInput) onAnyInput(e);
    }
  }
  EV.forEach(function (t) { window.addEventListener(t, blocker, { capture: true, passive: false }); });
  function padPressed() {
    try { var ps = navigator.getGamepads ? navigator.getGamepads() : []; for (var i = 0; i < ps.length; i++) { var p = ps[i]; if (!p) continue; for (var j = 0; j < p.buttons.length; j++) if (p.buttons[j] && p.buttons[j].pressed) return true; } } catch (e) {}
    return false;
  }

  // ---- overlay ----
  function makeLayer(o) {
    var d = document.createElement('div');
    d.setAttribute('role', 'img'); d.setAttribute('aria-label', 'Gamjas');
    d.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:' + ((o && o.zIndex) || 2147483000) +
      ';background:#120d0a;display:flex;align-items:center;justify-content:center;touch-action:none;user-select:none;-webkit-user-select:none;cursor:pointer;opacity:1';
    var c = document.createElement('canvas'); c.style.display = 'block';
    d.appendChild(c);
    var hint = document.createElement('div');
    hint.style.cssText = 'position:absolute;right:14px;bottom:10px;font:12px/1.2 system-ui,sans-serif;color:#e8dcc4;opacity:0;transition:opacity .3s;letter-spacing:.08em;pointer-events:none';
    hint.textContent = 'SKIP ▸';
    d.appendChild(hint);
    (document.body || document.documentElement).appendChild(d);
    function fit() {
      var W = innerWidth, H = innerHeight;
      if (o && o.pixel) {
        c.width = o.pixel.w; c.height = o.pixel.h;
        var k = Math.max(1, Math.floor(Math.min(W / o.pixel.w, H / o.pixel.h)));
        c.style.width = (o.pixel.w * k) + 'px'; c.style.height = (o.pixel.h * k) + 'px';
        c.style.imageRendering = 'pixelated';
      } else {
        var dpr = Math.min(2, window.devicePixelRatio || 1);
        c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
        c.style.width = W + 'px'; c.style.height = H + 'px';
      }
    }
    fit(); window.addEventListener('resize', fit);
    return { el: d, cv: c, hint: hint, dispose: function () { window.removeEventListener('resize', fit); if (d.parentNode) d.parentNode.removeChild(d); } };
  }

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function easeOut(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }

  function drawFrame(g, idx, W, H, k, slide, alpha) {
    var sx = (idx % 4) * FW, sy = Math.floor(idx / 4) * FH;
    var s = Math.max(W / FW, H / FH) * k;
    var dw = FW * s, dh = FH * s;
    g.globalAlpha = alpha;
    g.drawImage(atlas, sx, sy, FW, FH, (W - dw) / 2 + slide * W, (H - dh) / 2, dw, dh);
    g.globalAlpha = 1;
  }
  function logoRect(W, H, zoom) {
    var lw = Math.min(W * (W < 400 ? 0.82 : 0.66), H * 1.5) * zoom, lh = lw * LOGO.h / LOGO.w;
    return { x: (W - lw) / 2, y: (H - lh) / 2 - H * 0.02, w: lw, h: lh, s: lw / LOGO.w };
  }
  function drawPotato(g, r, sc) {
    if (sc <= 0) return;
    var pw = POT.w * r.s * sc, ph = POT.h * r.s * sc;
    var cx = r.x + (POT.lx + POT.w / 2) * r.s, cy = r.y + (POT.ly + POT.h / 2) * r.s;
    g.drawImage(atlas, POT.x, POT.y, POT.w, POT.h, cx - pw / 2, cy - ph / 2, pw, ph);
  }
  function glow(g, W, H, r, a) {
    if (a <= 0) return;
    var cx = r.x + r.w / 2, cy = r.y + r.h / 2, rad = Math.max(r.w, r.h) * 0.75;
    var gr = g.createRadialGradient(cx, cy, 0, cx, cy, rad);
    gr.addColorStop(0, 'rgba(255,140,60,' + (0.32 * a) + ')'); gr.addColorStop(1, 'rgba(255,140,60,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  }
  function sparks(g, r, t, px) {
    for (var i = 0; i < SPARKS.length; i++) {
      var a = SPARKS[i], life = 900 + a[1] * 500, tt = t - a[1] * 200;
      if (tt < 0 || tt > life) continue;
      var p = tt / life, x = r.x + r.w * (0.08 + a[0] * 0.84), y = r.y + r.h * 0.85 - p * r.h * (0.6 + a[1]);
      var sz = Math.max(1, Math.round((px ? 1 : 2.5) * (r.s / 0.4)));
      g.fillStyle = 'rgba(255,' + (150 + Math.round(a[0] * 80)) + ',70,' + (1 - p).toFixed(3) + ')';
      g.fillRect(Math.round(x + Math.sin(p * 6 + i) * r.w * 0.01), Math.round(y), sz, sz);
    }
  }
  function vignette(g, W, H) {
    var gr = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    gr.addColorStop(0, 'rgba(18,13,10,0)'); gr.addColorStop(1, 'rgba(18,13,10,0.7)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  }

  var running = null;
  function play(o) {
    o = o || {};
    if (running) return running;
    preload(o);
    var mode = pickMode(o);
    if (mode === 'full') markSeen(o);
    var muted = !!o.muted, vol = o.volume != null ? o.volume : 0.9;
    // start audio synchronously (inside the caller's gesture)
    var aud = null;
    if (!muted) {
      try {
        aud = new Audio(base(o) + (mode === 'full' ? 'intro_gamjas.mp3' : 'logo_gamjas.mp3'));
        aud.preload = 'auto'; aud.volume = vol;
        var pr = aud.play(); if (pr && pr.catch) pr.catch(function () {});
      } catch (e) { aud = null; }
      // D-239: if the browser refused (no activation yet), try again on the next real tap/key
      if (aud) onRelease = function () { if (aud && aud.paused && !aud.ended && aud.currentTime === 0) { var q = aud.play(); if (q && q.catch) q.catch(function () {}); } };
    }
    blocking++;
    var L = makeLayer(o), g = L.cv.getContext('2d');
    var off = document.createElement('canvas'), og = off.getContext('2d');
    var END = mode === 'full' ? FULL_END : SHORT_END;
    window.GamjasIntro.active = true;
    running = new Promise(function (resolve) {
      whenAtlas(2500).then(function (ok) {
        if (!ok) { finish(); return; }
        // picture follows the sound clock (sound started inside the gesture)
        var t0 = performance.now() - (aud && !aud.paused ? Math.min(aud.currentTime * 1000, HIT - 400) : 0), skipAt = -1, raf = 0, done = false;
        function skip() { if (skipAt < 0 && performance.now() - t0 > SKIP_ARM) skipAt = performance.now() - t0; }
        onAnyInput = skip;
        var padWas = padPressed();
        function frame(now) {
          if (done) return;
          raf = requestAnimationFrame(frame);
          var t = now - t0;
          // stay on the sound's clock (re-sync if drift > 40 ms) so cuts land on the beats
          if (aud && skipAt < 0 && !aud.paused && !aud.ended && aud.currentTime > 0 && Math.abs(aud.currentTime * 1000 - t) > 40) { t0 = now - aud.currentTime * 1000; t = now - t0; }
          var pad = padPressed(); if (pad && !padWas) skip(); padWas = pad;
          if (mode === 'full' && t > 600) L.hint.style.opacity = '0.55';
          var W = L.cv.width, H = L.cv.height, px = !!o.pixel;
          if (off.width !== W || off.height !== H) { off.width = W; off.height = H; }
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.imageSmoothingEnabled = true;
          g.fillStyle = '#120d0a'; g.fillRect(0, 0, W, H);
          if (mode === 'full') drawFull(t, W, H, px); else drawLogoOnly(t, W, H, px, mode === 'reduced');
          // fade out (end or skip)
          var fa = 0;
          if (skipAt >= 0) fa = clamp((t - skipAt) / SKIP_FADE, 0, 1);
          else fa = clamp((t - (END - 300)) / 300, 0, 1);
          if (fa > 0) { g.fillStyle = 'rgba(0,0,0,' + fa + ')'; g.fillRect(0, 0, W, H); }
          if (aud && skipAt >= 0) aud.volume = vol * (1 - fa);
          if (fa >= 1 || t > END + 400) { done = true; cancelAnimationFrame(raf); finish(); }
        }
        raf = requestAnimationFrame(frame);
        // safety: if rAF is throttled (hidden tab / background pane) never leave the game blocked
        setTimeout(function () { if (!done) { done = true; cancelAnimationFrame(raf); finish(); } }, END + 1500);
      });
      function drawFull(t, W, H, px) {
        // which slot
        var si = 0; for (var i = 0; i < SEQ.length; i++) if (t >= SEQ[i][0]) si = i;
        var st = SEQ[si][0], nx = si + 1 < SEQ.length ? SEQ[si + 1][0] : 2920, dur = nx - st, lt = t - st;
        var r;
        if (t < 2400) {
          var push = 1 + 0.06 * clamp(lt / dur, 0, 1);
          var slide = (si === 0 ? 0 : (1 - easeOut(lt / 60)) * 0.06) * (si % 2 ? 1 : -1);
          // full-screen cuts stay <= 5 per second; the 16th-note run (10/s) happens in a small
          // centred panel that shrinks toward the logo (photosensitive safety: small area)
          var pk = t < 1600 ? 1 : t < 1700 ? 1 - 0.55 * easeOut((t - 1600) / 100) : 0.45 - 0.07 * ((t - 1700) / 700);
          var pw = Math.round(W * pk), ph = Math.round(t < 1600 ? H : Math.min(H * pk, pw * FH / FW)), ox = Math.round((W - pw) / 2), oy = Math.round((H - ph) / 2);
          if (t >= 1600) glow(g, W, H, { x: ox, y: oy, w: pw, h: ph }, 0.5);
          g.save(); g.beginPath(); g.rect(ox, oy, pw, ph); g.clip(); g.translate(ox, oy);
          drawFrame(g, SEQ[si][1], pw, ph, push, slide, si === 0 ? clamp(t / 200, 0, 1) : 1);
          // short crossfade from the previous shot in the 16th-note run (softens the cut)
          if (si >= 8 && lt < 40) drawFrame(g, SEQ[si - 1][1], pw, ph, 1.06, 0, 1 - lt / 40);
          var tint = (SEQ[si][1] % 2 === 0) ? 'rgba(255,110,40,0.10)' : 'rgba(255,205,90,0.07)';
          g.fillStyle = tint; g.fillRect(0, 0, pw, ph);
          if (t < 1600) vignette(g, W, H);
          g.restore();
          if (t >= 1600) { g.strokeStyle = 'rgba(239,228,204,0.75)'; g.lineWidth = px ? 1 : Math.max(1, Math.round(W / 640)); g.strokeRect(ox + 0.5, oy + 0.5, pw - 1, ph - 1); }
        } else {
          var zoom = 1 + 0.3 * (1 - easeOut((t - 2400) / 400)); // letters stay < ~25% of the screen
          r = logoRect(W, H, zoom);
          var shake = 0;
          if (t >= HIT && t < HIT + 140) shake = (px ? 1 : 3) * (1 - (t - HIT) / 140) * ((Math.floor(t / 30) % 2) ? 1 : -1);
          if (t >= HIT) glow(g, W, H, r, t < HIT + 300 ? 1 : Math.max(0.45, 1 - (t - HIT - 300) / 800));
          g.save(); g.translate(Math.round(shake), 0);
          var flood = t < HIT ? 0 : clamp((t - HIT) / 120, 0, 1);
          if (flood < 1) {
            og.setTransform(1, 0, 0, 1, 0, 0); og.globalCompositeOperation = 'source-over'; og.clearRect(0, 0, W, H);
            var fi = SEQ[Math.min(si, SEQ.length - 1)][1];
            var s = Math.max(r.w / FW, r.h / FH) * 1.1, dw = FW * s, dh = FH * s;
            og.drawImage(atlas, (fi % 4) * FW, Math.floor(fi / 4) * FH, FW, FH, r.x + (r.w - dw) / 2, r.y + (r.h - dh) / 2, dw, dh);
            og.globalCompositeOperation = 'destination-in';
            og.drawImage(atlas, LOGO.x, LOGO.y, LOGO.w, LOGO.h, r.x, r.y, r.w, r.h);
            og.globalCompositeOperation = 'source-over';
            g.drawImage(off, 0, 0);
          }
          if (flood > 0) {
            g.save(); g.beginPath(); g.rect(r.x - 2, r.y - 2, (r.w + 4) * flood, r.h + 4); g.clip();
            g.drawImage(atlas, LOGO.x, LOGO.y, LOGO.w, LOGO.h, r.x, r.y, r.w, r.h);
            g.restore();
          }
          var pt = t - (HIT + 100), psc = pt < 0 ? 0 : pt < 90 ? 1.25 * easeOut(pt / 90) : pt < 180 ? 1.25 - 0.25 * ((pt - 90) / 90) : 1;
          drawPotato(g, r, psc);
          if (t >= HIT) sparks(g, r, t - HIT, px);
          g.restore();
        }
      }
      function drawLogoOnly(t, W, H, px, reduced) {
        var r = logoRect(W, H, 1);
        if (reduced) {
          var a = clamp(t / 300, 0, 1);
          glow(g, W, H, r, 0.5 * a);
          g.globalAlpha = a;
          g.drawImage(atlas, LOGO.x, LOGO.y, LOGO.w, LOGO.h, r.x, r.y, r.w, r.h);
          drawPotato(g, r, 1);
          g.globalAlpha = 1;
          return;
        }
        var flood = clamp(t / 150, 0, 1);
        glow(g, W, H, r, flood);
        g.save(); g.beginPath(); g.rect(r.x - 2, r.y - 2, (r.w + 4) * flood, r.h + 4); g.clip();
        g.drawImage(atlas, LOGO.x, LOGO.y, LOGO.w, LOGO.h, r.x, r.y, r.w, r.h);
        g.restore();
        var pt = t - 200, psc = pt < 0 ? 0 : pt < 90 ? 1.25 * easeOut(pt / 90) : pt < 180 ? 1.25 - 0.25 * ((pt - 90) / 90) : 1;
        drawPotato(g, r, psc);
        sparks(g, r, t - 150, px);
      }
      function finish() {
        onAnyInput = null; onRelease = null;
        if (aud) { try { aud.pause(); } catch (e) {} }
        L.dispose();
        // keep blocking one more frame so the skip tap's mouseup/click never reaches the game
        (function (cb) { setTimeout(cb, 16); })(function () { setTimeout(function () {
          blocking = Math.max(0, blocking - 1); running = null;
          window.GamjasIntro.active = blocking > 0;
          try { if (o.onDone) o.onDone(mode); } catch (e) {}
          resolve(mode);
        }, 60); });
      }
    });
    return running;
  }

  function gate(o) {
    o = o || {};
    preload(o);
    blocking++;
    window.GamjasIntro.active = true;
    return new Promise(function (resolve) {
      var d = document.createElement('div');
      d.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:' + ((o.zIndex || 2147483000) + 1) +
        ';background:#120d0a;color:#efe4cc;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;cursor:pointer;touch-action:none;user-select:none;-webkit-user-select:none;font-family:system-ui,"Malgun Gothic","Apple SD Gothic Neo",sans-serif';
      var a = document.createElement('div'); a.textContent = (o.label && o.label[0]) || 'Tap to Start';
      a.style.cssText = 'font-size:clamp(20px,4.2vw,34px);letter-spacing:.12em;font-weight:600';
      var b = document.createElement('div'); b.textContent = (o.label && o.label[1]) || '눌러서 시작';
      b.style.cssText = 'font-size:clamp(13px,2.4vw,18px);opacity:.7;letter-spacing:.2em';
      d.appendChild(a); d.appendChild(b);
      if (!reducedMotion()) { try { a.animate([{ opacity: 1 }, { opacity: 0.45 }, { opacity: 1 }], { duration: 1600, iterations: Infinity }); } catch (e) {} }
      (document.body || document.documentElement).appendChild(d);
      var gone = false, padWas = true;
      function go() {
        if (gone) return; gone = true; onAnyInput = null;
        if (d.parentNode) d.parentNode.removeChild(d);
        var p = play(o);          // play() adds its own block
        blocking = Math.max(0, blocking - 1);
        p.then(resolve);
      }
      onAnyInput = go;
      (function poll() { if (gone) return; var pd = padPressed(); if (pd && !padWas) go(); padWas = pd; requestAnimationFrame(poll); })();
    });
  }

  window.GamjasIntro = { preload: preload, play: play, gate: gate, pickMode: pickMode, active: false, HIT: HIT, FULL_END: FULL_END, SHORT_END: SHORT_END };
})();
