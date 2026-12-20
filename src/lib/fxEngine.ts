// @ts-nocheck
// Partículas, rayos y grietas de las intros de entreno y de los ascensos de rango
// (rediseño de Claude Design). Lienzo 2D de 390×844 que se escala a la pantalla.
// Portado tal cual del HTML de diseño; solo se cambia cómo se exporta.
  var RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var rnd = function (a, b) { return a + Math.random() * (b - a); };
  function bolt(x1, y1, x2, y2, d, out) { if (d <= 0) { out.push([x1, y1, x2, y2]); return; } var mx = (x1 + x2) / 2 + rnd(-1, 1) * Math.hypot(x2 - x1, y2 - y1) * .18, my = (y1 + y2) / 2 + rnd(-1, 1) * 12; bolt(x1, y1, mx, my, d - 1, out); bolt(mx, my, x2, y2, d - 1, out); if (d > 2 && Math.random() < .3) { var a = Math.atan2(y2 - y1, x2 - x1) + rnd(-.9, .9), l = Math.hypot(x2 - x1, y2 - y1) * .5; bolt(mx, my, mx + Math.cos(a) * l, my + Math.sin(a) * l, d - 2, out); } }
  function crack(x, y, a, len, d, out) { if (d <= 0 || len < 6) return; var nx = x + Math.cos(a) * len, ny = y + Math.sin(a) * len; out.push([x, y, nx, ny, d]); crack(nx, ny, a + rnd(-.5, .5), len * rnd(.7, .9), d - 1, out); if (Math.random() < .45) crack(nx, ny, a + rnd(-1.2, 1.2), len * .6, d - 2, out); }

  /* Motor común: partículas, rayos y grietas sobre un lienzo de 390×844 */
  function engine(host, cv, script, dur) {
    var c = cv.getContext('2d'), W = 390, H = 844; cv.width = W * 2; cv.height = H * 2; c.setTransform(2, 0, 0, 2, 0, 0);
    cancelAnimationFrame(host._raf);
    var P = [], bolts = [], cracks = [], fired = {}, t0 = performance.now();
    var api = {
      W: W, H: H, c: c, P: P, bolts: bolts, cracks: cracks, host: host,
      once: function (k, t, f) { if (!fired[k] && t >= 0) { fired[k] = 1; f(); } },
      burst: function (x, y, n, col, sp, up, life, size) { for (var i = 0; i < n; i++) { var a = up ? rnd(-Math.PI * .95, -Math.PI * .05) : rnd(0, Math.PI * 2), v = rnd(sp * .3, sp); P.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: life * rnd(.6, 1), m: life, s: rnd(size * .5, size), col: col, g: up ? .05 : .02 }); } },
      bolt: function (x1, y1, x2, y2, t, col) { var o = []; bolt(x1, y1, x2, y2, 6, o); bolts.push({ seg: o, t: t, col: col || '200,235,255' }); },
      shake: function () { host.classList.remove('shake'); void host.offsetWidth; host.classList.add('shake'); }
    };
    function frame(now) {
      var t = (now - t0) / 1000; c.clearRect(0, 0, W, H);
      script(api, t, now);
      bolts.forEach(function (b) { var age = t - b.t; if (age < 0 || age > .35) return; var a = 1 - age / .35; c.save(); c.lineCap = 'round'; c.shadowColor = 'rgba(120,200,255,1)'; c.shadowBlur = 18; c.strokeStyle = 'rgba(' + b.col + ',' + a + ')'; c.lineWidth = 3; c.beginPath(); b.seg.forEach(function (s) { c.moveTo(s[0], s[1]); c.lineTo(s[2], s[3]); }); c.stroke(); c.strokeStyle = 'rgba(255,255,255,' + a + ')'; c.lineWidth = 1.2; c.stroke(); c.restore(); });
      for (var i = P.length - 1; i >= 0; i--) { var p = P[i]; p.l -= 1 / 60; if (p.l <= 0 || p.y > H + 30 || p.y < -40) { P.splice(i, 1); continue; } p.vy += p.g * 3; p.x += p.vx; p.y += p.vy; if (!p.rain) { p.vx *= .985; if (p.g) p.vy *= .985; }
        var al = Math.max(0, Math.min(1, p.l / p.m * 1.4)) * (p.tw ? (.5 + .5 * Math.sin(now / 90 + i)) : 1);
        if (p.rain) { c.strokeStyle = 'rgba(' + p.col + ',' + (al * .35) + ')'; c.lineWidth = 1; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - 2, p.y - 14); c.stroke(); }
        else { c.fillStyle = 'rgba(' + p.col + ',' + al + ')'; c.shadowColor = 'rgba(' + p.col + ',1)'; c.shadowBlur = 8; c.beginPath(); c.arc(p.x, p.y, p.s, 0, 7); c.fill(); c.shadowBlur = 0; } }
      if (t < dur) host._raf = requestAnimationFrame(frame); else c.clearRect(0, 0, W, H);
    }
    if (!RM) host._raf = requestAnimationFrame(frame);
  }
  function lavaCracks(api, g, alpha) { var c = api.c; c.save(); c.globalAlpha = alpha; c.lineCap = 'round'; c.shadowColor = 'rgba(255,120,30,1)'; c.shadowBlur = 14;
    api.cracks.forEach(function (s) { var k = Math.min(1, Math.max(0, (g * 8 - (8 - s[4])))); if (k <= 0) return; c.strokeStyle = 'rgba(255,' + (120 + s[4] * 15) + ',40,.9)'; c.lineWidth = s[4] * .7; c.beginPath(); c.moveTo(s[0], s[1]); c.lineTo(s[0] + (s[2] - s[0]) * k, s[1] + (s[3] - s[1]) * k); c.stroke(); }); c.restore(); }

  /* ---------- Ascensos ---------- */
  var D0 = { espartano: 1.9, heroe: 2.0, semidios: 2.3, titan: 2.4, olimpico: 2.5 };
  var ASC = {
    espartano: function (a, t) { a.once('imp', t - .53, function () { a.shake(); a.burst(195, 500, 70, '205,160,90', 6, true, 1.4, 4); a.burst(195, 505, 40, '255,220,140', 9, false, .6, 2.2); }); },
    heroe: function (a, t) { if (t > .7 && Math.random() < (t < 3 ? .9 : .35)) a.P.push({ x: rnd(20, a.W - 20), y: a.H + 10, vx: rnd(-.3, .3), vy: rnd(-1.6, -.7), l: rnd(3, 6), m: 6, s: rnd(1.2, 3), col: Math.random() < .5 ? '255,90,40' : '255,180,80', g: 0 }); },
    semidios: function (a, t) { [.32, .86, 1.45].forEach(function (tt, i) { a.once('b' + i, t - tt, function () { var x = i === 2 ? 195 : rnd(60, 330); a.bolt(x + rnd(-60, 60), -10, x, i === 2 ? 110 : rnd(380, 620), tt); }); });
      if (Math.random() < .8) for (var k = 0; k < 3; k++) a.P.push({ x: rnd(0, a.W), y: -10, vx: -1.5, vy: rnd(11, 15), l: .8, m: .8, s: 1, col: '170,215,255', g: 0, rain: 1 });
      a.once('sp', t - 1.47, function () { a.burst(195, 110, 60, '160,220,255', 7, false, .9, 2.4); }); },
    titan: function (a, t) { if (!a.cracks.length) for (var k = 0; k < 7; k++) crack(195 + rnd(-40, 40), a.H - 60, -Math.PI / 2 + rnd(-1.1, 1.1), rnd(60, 110), 7, a.cracks);
      lavaCracks(a, Math.min(1, t / 1.4), t < 2.1 ? 1 : Math.max(0, 1 - (t - 2.1) / 1.1));
      a.once('er', t - 1.4, function () { a.host.classList.remove('rumble'); a.shake(); a.burst(195, a.H - 40, 140, '255,140,40', 13, true, 2.2, 4); a.burst(195, a.H - 40, 60, '255,220,120', 9, true, 1.6, 2.5); });
      if (t > 1.4 && Math.random() < .6) a.P.push({ x: rnd(40, a.W - 40), y: a.H, vx: rnd(-.4, .4), vy: rnd(-3, -1.2), l: rnd(2, 4), m: 4, s: rnd(1, 2.6), col: '255,150,50', g: 0 }); },
    olimpico: function (a, t) { a.once('gb', t - 2.05, function () { a.burst(195, 330, 160, '255,212,92', 10, false, 2.4, 3.2); a.burst(195, 330, 80, '255,245,210', 7, false, 1.8, 2); });
      if (t > .3 && Math.random() < .5) a.P.push({ x: rnd(0, a.W), y: -6, vx: rnd(-.3, .3), vy: rnd(.6, 1.6), l: rnd(4, 7), m: 7, s: rnd(1, 2.4), col: '255,225,140', g: 0, tw: 1 }); }
  };
  function runAsc(el) { var r = el.dataset.r; el.classList.remove('play', 'shake', 'rumble'); void el.offsetWidth; el.style.setProperty('--d0', D0[r] + 's'); el.classList.add('play'); if (r === 'titan') el.classList.add('rumble'); engine(el, el.querySelector('.asc-cv'), ASC[r], 9); }

  /* ---------- Intro de entreno por rango ---------- */
  var HITS = [.88, 1.58, 2.28];
  var RI = {
    mortal: function (a, t) { HITS.forEach(function (h, i) { a.once('h' + i, t - h, function () { a.burst(195, 422, 46, '255,70,50', 9, false, .8, 2.6); }); });
      a.once('f', t - 2.92, function () { a.burst(195, 422, 120, '255,60,40', 13, false, 1.2, 3); a.burst(195, 422, 60, '255,230,220', 9, false, .9, 2); }); },
    espartano: function (a, t) { a.once('imp', t - .74, function () { a.burst(195, 540, 80, '205,160,90', 6, true, 1.5, 4); a.burst(195, 540, 40, '255,220,140', 9, false, .6, 2.2); });
      HITS.slice(1).forEach(function (h, i) { a.once('h' + i, t - h, function () { a.burst(195, 422, 30, '255,210,130', 6, false, .7, 2.2); }); });
      a.once('clash', t - 3.22, function () { a.burst(195, 272, 90, '255,215,140', 11, false, 1, 2.6); a.burst(195, 272, 30, '255,255,240', 7, false, .6, 1.6); }); },
    heroe: function (a, t) { if (t > .5 && Math.random() < .85) a.P.push({ x: rnd(10, a.W - 10), y: a.H + 10, vx: rnd(-.4, .4), vy: rnd(-2.2, -.8), l: rnd(3, 6), m: 6, s: rnd(1.2, 3), col: Math.random() < .5 ? '255,90,40' : '255,190,90', g: 0 });
      a.once('f', t - 2.92, function () { a.burst(195, 380, 120, '255,200,110', 11, false, 1.4, 3); a.burst(195, 380, 50, '255,90,60', 8, false, 1, 2.4); }); },
    semidios: function (a, t) { [.74, 1.44, 2.14].forEach(function (tt, i) { a.once('b' + i, t - tt, function () { var x = rnd(120, 270); a.bolt(x + rnd(-80, 80), -10, 195 + rnd(-30, 30), 400, tt); a.burst(195, 410, 30, '160,220,255', 7, false, .6, 2); }); });
      a.once('B', t - 2.85, function () { a.bolt(60, -10, 195, 380, 2.85); a.bolt(330, -10, 195, 380, 2.87); a.bolt(195, -10, 195, 360, 2.9); a.burst(195, 380, 120, '160,220,255', 11, false, 1.1, 2.6); });
      if (t > .3 && Math.random() < .85) for (var k = 0; k < 3; k++) a.P.push({ x: rnd(0, a.W + 60), y: -10, vx: -1.5, vy: rnd(11, 15), l: .8, m: .8, s: 1, col: '170,215,255', g: 0, rain: 1 }); },
    titan: function (a, t) { if (!a.cracks.length) for (var k = 0; k < 9; k++) crack(195 + rnd(-70, 70), a.H - 30, -Math.PI / 2 + rnd(-1.2, 1.2), rnd(60, 120), 7, a.cracks);
      lavaCracks(a, Math.min(1, t / 2.6), t < 3.4 ? 1 : Math.max(0, 1 - (t - 3.4) / 1));
      HITS.forEach(function (h, i) { a.once('h' + i, t - h, function () { a.burst(195, 430, 36, '255,160,60', 8, false, .7, 2.4); }); });
      a.once('er', t - 2.92, function () { a.burst(195, a.H - 30, 170, '255,140,40', 14, true, 2.2, 4); a.burst(195, a.H - 30, 70, '255,220,120', 10, true, 1.6, 2.5); });
      if (t > 2.9 && Math.random() < .7) a.P.push({ x: rnd(30, a.W - 30), y: a.H, vx: rnd(-.4, .4), vy: rnd(-3.4, -1.2), l: rnd(2, 4), m: 4, s: rnd(1, 2.6), col: '255,150,50', g: 0 }); },
    olimpico: function (a, t) { if (t > .2 && Math.random() < .6) a.P.push({ x: rnd(0, a.W), y: -6, vx: rnd(-.3, .3), vy: rnd(.6, 1.8), l: rnd(4, 7), m: 7, s: rnd(1, 2.4), col: '255,225,140', g: 0, tw: 1 });
      HITS.forEach(function (h, i) { a.once('h' + i, t - h, function () { a.burst(195, 422, 40, '255,212,92', 8, false, .8, 2.4); }); });
      a.once('f', t - 2.92, function () { a.burst(195, 400, 180, '255,212,92', 11, false, 2.2, 3.2); a.burst(195, 400, 80, '255,245,210', 8, false, 1.6, 2); }); }
  };
  function runRI(el) { var r = el.dataset.r; el.classList.remove('play'); void el.offsetWidth; el.classList.add('play'); engine(el, el.querySelector('.ri-cv'), RI[r], 5.2); }


/** Reproduce la intro de entreno: el elemento debe ser .ri[data-r] con un .ri-cv dentro. */
export function playIntro(el: HTMLElement) { runRI(el) }
/** Reproduce un ascenso: el elemento debe ser .asc[data-r] con un .asc-cv dentro. */
export function playAscenso(el: HTMLElement) { runAsc(el) }
/** Para la animación de partículas de un elemento. */
export function stopFx(el: HTMLElement) { cancelAnimationFrame(el._raf) }
