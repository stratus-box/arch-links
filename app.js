/* ============================================================
   ArchiZoom — лендинг-карточка
   1) Живой фон: размытый ночной город — силуэты домов с окнами
      в три плана и смазанные огни проезжающих машин (canvas)
   2) Звук города: аудиофайл audio/city.mp3, бесшовная петля через
      Web Audio; по умолчанию включён (стартует с первым действием)
   3) Кнопка «Скопировать ссылку»
   ============================================================ */

(function initBackground() {
  'use strict';

  const canvas = document.getElementById('bg');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const supportsFilter = typeof ctx.filter === 'string';

  /* Детерминированный генератор — город одинаковый при каждой загрузке */
  let seed = 20261227;
  function rnd() {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function between(a, b) { return a + (b - a) * rnd(); }
  function mod(a, n) { return ((a % n) + n) % n; }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }

  /*
    Планы города: дальний — светлее и размытее (дымка), ближний — темнее и крупнее.
    Размеры домов, окон и промежутков — в долях span (max(ширина, высота экрана)),
    высота — в долях высоты экрана. speed — сдвиг «камеры» в долях ширины за мс.
  */
  const LAYER_DEFS = [
    {
      maxH: 0.29, minH: 0.10, minW: 0.022, maxW: 0.050,
      gapChance: 0, minGap: 0, maxGap: 0,
      body: '#2c2c2c', roof: '#373737',
      win: ['rgba(215,215,215,0.78)', 'rgba(160,160,160,0.55)', 'rgba(245,245,245,0.85)'],
      lit: 0.22, step: 0.0125, blur: 9, speed: 0.0000022, par: 12
    },
    {
      maxH: 0.40, minH: 0.15, minW: 0.028, maxW: 0.062,
      gapChance: 0.30, minGap: 0.012, maxGap: 0.034,
      body: '#151515', roof: '#1d1d1d',
      win: ['rgba(232,232,232,0.82)', 'rgba(165,165,165,0.55)', 'rgba(255,255,255,0.9)'],
      lit: 0.18, step: 0.016, blur: 5.5, speed: 0.0000046, par: 22
    },
    {
      maxH: 0.60, minH: 0.20, minW: 0.038, maxW: 0.085,
      gapChance: 0.45, minGap: 0.018, maxGap: 0.050,
      body: '#0a0a0a', roof: '#101010',
      win: ['rgba(250,250,250,0.92)', 'rgba(195,195,195,0.65)', 'rgba(255,255,255,0.95)'],
      lit: 0.14, step: 0.021, blur: 4, speed: 0.0000086, par: 36
    }
  ];

  let layers = [];        /* готовые размытые полотна планов */
  let streakSprite = null;
  let headSprite = null;
  let cars = [];
  let skyGrad = null, glowGrad = null;
  let w = 0, h = 0, dpr = 1;
  let px = 0, py = 0, tx = 0, ty = 0;

  /* Мягкие спрайты: вытянутая полоса-след фар и круглая «фара» */
  function makeStreak() {
    const SW = 256, SH = 64;
    const off = document.createElement('canvas');
    off.width = SW;
    off.height = SH;
    const c = off.getContext('2d');
    c.translate(SW / 2, SH / 2);
    c.scale(1, SH / SW);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, SW / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.8)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.5)');
    g.addColorStop(0.72, 'rgba(255,255,255,0.2)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, SW / 2, 0, Math.PI * 2);
    c.fill();
    return off;
  }

  function makeHead(rgb) {
    const S = 128;
    const off = document.createElement('canvas');
    off.width = off.height = S;
    const c = off.getContext('2d');
    const hh = S / 2;
    const g = c.createRadialGradient(hh, hh, 0, hh, hh, hh);
    g.addColorStop(0, 'rgba(' + rgb + ',0.95)');
    g.addColorStop(0.3, 'rgba(' + rgb + ',0.55)');
    g.addColorStop(0.62, 'rgba(' + rgb + ',0.18)');
    g.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = g;
    c.fillRect(0, 0, S, S);
    return off;
  }

  /* Готовим один план: рисуем дома с окнами в тайл, затем размываем всё полотно */
  function buildLayer(def, span) {
    const blurPx = Math.max(2, def.blur * Math.min(1.3, Math.max(0.7, span / 1100)));
    const padX = Math.ceil(blurPx * 3);      /* запас под размытие по бокам */
    const padB = Math.ceil(blurPx * 3);      /* и снизу */
    const tileW = Math.max(1, Math.round(w));
    const cw = tileW + padX * 2;
    const ch = Math.round(h) + padB;

    const sharp = document.createElement('canvas');
    sharp.width = cw;
    sharp.height = ch;
    const c = sharp.getContext('2d');

    /* Дома и промежутки, ровно заполняющие ширину тайла */
    const items = [];
    let total = 0;
    let guard = 0;
    while (total < tileW && guard < 400) {
      guard++;
      const bw = between(def.minW, def.maxW) * span;
      items.push({ w: bw, gap: false });
      total += bw;
      if (def.gapChance && rnd() < def.gapChance) {
        const gw = between(def.minGap, def.maxGap) * span;
        items.push({ w: gw, gap: true });
        total += gw;
      }
    }
    const k = tileW / total;

    let x = 0;
    const step = def.step * span;
    const ww = step * 0.5, wh = step * 0.55;

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const bw = it.w * k;
      if (it.gap) { x += bw; continue; }

      const bh = between(def.minH, def.maxH) * h;
      const top = ch - bh;
      const seedBefore = seed;
      const seedAfter = (function () {
        /* один проход, чтобы узнать состояние генератора после дома */
        const keep = seedBefore;
        drawBuilding(c, keep, 0, bw, bh, top, step, ww, wh, def);
        const after = seed;
        seed = keep;
        return after;
      })();

      /* три копии (слева, в центре, справа) — чтобы размытие на стыке тайла было бесшовным */
      for (let rep = -1; rep <= 1; rep++) {
        seed = seedBefore;
        drawBuilding(c, seed, x + rep * tileW, bw, bh, top, step, ww, wh, def);
      }
      seed = seedAfter;
      x += bw;
    }

    /* Размытие всего плана */
    const out = document.createElement('canvas');
    out.width = cw;
    out.height = ch;
    const oc = out.getContext('2d');
    if (supportsFilter) {
      oc.filter = 'blur(' + blurPx.toFixed(1) + 'px)';
      oc.drawImage(sharp, 0, 0);
      oc.filter = 'none';
    } else {
      /* запасной вариант для старых браузеров: уменьшить и растянуть обратно */
      const f = Math.max(2, Math.min(10, Math.round(blurPx * 0.7)));
      const sw = Math.max(1, Math.round(cw / f)), sh = Math.max(1, Math.round(ch / f));
      const small = document.createElement('canvas');
      small.width = sw;
      small.height = sh;
      small.getContext('2d').drawImage(sharp, 0, 0, sw, sh);
      oc.imageSmoothingEnabled = true;
      oc.imageSmoothingQuality = 'high';
      oc.drawImage(small, 0, 0, cw, ch);
    }

    return { canvas: out, padX: padX, tileW: tileW, speed: def.speed, par: def.par };
  }

  /* Рисуем один дом (тело, крышу, окна). Одинаковые rnd() внутри повторов дают одинаковый узор окон */
  function drawBuilding(c, _s, x, bw, bh, top, step, ww, wh, def) {
    const ch = c.canvas.height;
    c.fillStyle = def.body;
    c.fillRect(x, top, bw, ch - top);

    /* надстройка на крыше */
    if (rnd() < 0.34) {
      const rw = bw * between(0.34, 0.6);
      const rh = between(0.025, 0.075) * h;
      c.fillStyle = def.roof;
      c.fillRect(x + (bw - rw) / 2, top - rh, rw, rh + 1);
    }
    /* антенна или шпиль */
    if (rnd() < 0.20) {
      const ah = between(0.035, 0.10) * h;
      const ax = x + bw * between(0.25, 0.75);
      c.fillStyle = def.roof;
      c.fillRect(ax, top - ah, Math.max(2, bw * 0.03), ah + 1);
    }

    /* окна */
    const cols = Math.floor((bw - step * 0.9) / step);
    const rows = Math.floor((bh - step * 1.2) / step);
    if (cols < 1 || rows < 1) return;
    const offX = x + (bw - cols * step) / 2 + (step - ww) / 2;
    const offY = top + step * 0.8;
    for (let r = 0; r < rows; r++) {
      for (let cc = 0; cc < cols; cc++) {
        if (rnd() < def.lit) {
          c.fillStyle = def.win[(rnd() * def.win.length) | 0];
          c.fillRect(offX + cc * step, offY + r * step, ww, wh);
        }
      }
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const span = Math.max(w, h);

    seed = 20261227;
    layers = LAYER_DEFS.map(function (def) { return buildLayer(def, span); });

    if (!streakSprite) {
      streakSprite = makeStreak();
      headSprite = makeHead('255,255,255');
    }

    /* Огни машин на переднем плане: те же параметры, что дают предсказуемую картинку */
    seed = 777001;
    cars = [];
    for (let i = 0; i < 6; i++) {
      cars.push({
        offset: rnd() * 1.6,
        y: between(0.80, 0.93),
        dir: i % 2 === 0 ? 1 : -1,
        v: between(0.00010, 0.00017),
        len: between(0.18, 0.34),
        w: between(0.013, 0.024),
        alpha: between(0.30, 0.52),
        depth: between(0.6, 1)
      });
    }

    /* Небо: тёмный верх и светящаяся дымка над крышами */
    skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, '#030303');
    skyGrad.addColorStop(0.34, '#090909');
    skyGrad.addColorStop(0.58, '#1e1e1e');
    skyGrad.addColorStop(0.72, '#141414');
    skyGrad.addColorStop(1, '#050505');

    glowGrad = ctx.createRadialGradient(w * 0.5, h * 0.64, 0, w * 0.5, h * 0.64, Math.max(w, h) * 0.62);
    glowGrad.addColorStop(0, 'rgba(255,255,255,0.17)');
    glowGrad.addColorStop(0.5, 'rgba(255,255,255,0.06)');
    glowGrad.addColorStop(1, 'rgba(255,255,255,0)');

    if (reduceMotion) draw(0);
  }

  function drawCars(t) {
    const span = Math.max(w, h);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      let pos = mod(c.offset + c.v * t, 1.6) - 0.3;
      const fade = clamp01((pos + 0.15) / 0.2) * clamp01((1.15 - pos) / 0.2);
      if (fade <= 0) continue;

      const lenPx = c.len * w;
      const wPx = c.w * span;
      const cx = pos * w + px * c.depth * 30;
      const cy = (c.y + Math.sin(t * 0.0004 + i * 1.7) * 0.004) * h;

      ctx.globalAlpha = c.alpha * fade;
      ctx.drawImage(streakSprite, cx - lenPx / 2, cy - wPx * 1.6, lenPx, wPx * 3.2);

      const hx = cx + c.dir * lenPx * 0.32;
      const hr = wPx * 1.0;
      ctx.globalAlpha = Math.min(1, c.alpha * fade * 1.1);
      ctx.drawImage(headSprite, hx - hr, cy - hr, hr * 2, hr * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function draw(t) {
    /* Небо и дымка */
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = glowGrad;
    ctx.fillRect(0, 0, w, h);

    /* Планы города от дальнего к ближнему */
    for (let i = 0; i < layers.length; i++) {
      const L = layers[i];
      const s = mod(L.speed * t, L.tileW);
      const par = px * L.par;
      for (let x = s - L.tileW; x < w + L.tileW; x += L.tileW) {
        ctx.drawImage(L.canvas, Math.round(x - L.padX + par), 0);
      }
    }

    /* Огни машин — перед городом, на ближней дороге */
    drawCars(t);
  }

  function loop(t) {
    px += (tx - px) * 0.045;
    py += (ty - py) * 0.045;
    draw(t);
    requestAnimationFrame(loop);
  }

  window.addEventListener('pointermove', function (e) {
    tx = (e.clientX / w) * 2 - 1;
    ty = (e.clientY / h) * 2 - 1;
  }, { passive: true });

  window.addEventListener('pointerleave', function () {
    tx = 0;
    ty = 0;
  });

  window.addEventListener('resize', resize);

  resize();
  if (!reduceMotion) requestAnimationFrame(loop);
})();

/* ============================================================
   Звук города: audio/city.mp3, бесшовная петля через Web Audio.
   По умолчанию включён; браузеры не дают звучать до первого
   действия пользователя, поэтому стартуем с первого клика/касания.
   ============================================================ */
(function initCitySound() {
  'use strict';

  const btn = document.getElementById('soundBtn');
  const audioEl = document.getElementById('cityAudio');
  if (!btn || !audioEl) return;

  const label = btn.querySelector('.sound-label');
  const STORE_KEY = 'archizoom-city-sound';
  const TEXT_OFF = 'звук города';
  const TEXT_ON = 'звук включён';
  const VOLUME = 0.95;
  const FADE_IN = 1.2;

  /* На iPhone звук из Web Audio глушится переключателем «без звука», если не включить режим playback */
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
  } catch (err) { /* старый браузер — ничего */ }

  const AC = window.AudioContext || window.webkitAudioContext;

  let ac = null;
  let master = null;
  let buffer = null;
  let source = null;
  let loading = false;
  let loaded = false;
  let failed = false;
  let on = false;       /* хочет ли пользователь слышать звук */
  let audible = false;  /* звучит ли он прямо сейчас */
  let armed = false;
  let sleepTimer = 0;

  function setUi() {
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.classList.toggle('is-on', on);
    label.textContent = on ? TEXT_ON : TEXT_OFF;
    btn.title = on ? 'Выключить звук города' : 'Включить звук города';
  }

  function ensureContext() {
    if (ac || !AC) return;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = 0;
    master.connect(ac.destination);
    ac.addEventListener('statechange', function () {
      if (ac.state !== 'running') return;
      if (on && buffer) {
        if (!source) startBuffer();
        if (audible) disarm();
      }
    });
  }

  function loadBuffer() {
    if (loaded || loading || !ac) return;
    loading = true;
    fetch(audioEl.getAttribute('src'))
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.arrayBuffer(); })
      .then(function (data) { return ac.decodeAudioData(data); })
      .then(function (buf) {
        buffer = buf;
        loaded = true;
        loading = false;
        if (on) {
          if (ac.state === 'running') startBuffer();
          else arm(); /* файл готов, но контекст ещё спит — ждём действие пользователя */
        }
      })
      .catch(function () {
        loading = false;
        failed = true;
        if (on) startElement();
      });
  }

  /* Бесшовная зацикленная петля с плавным появлением */
  function startBuffer() {
    if (!buffer || !ac || source) return;
    source = ac.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(master);
    const now = ac.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), now);
    master.gain.linearRampToValueAtTime(VOLUME, now + FADE_IN);
    source.start(now);
    audible = true;
  }

  function stopBuffer() {
    if (!ac) return;
    const now = ac.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(0.0001, now + 0.5);
    const old = source;
    source = null;
    audible = false;
    if (old) {
      window.setTimeout(function () {
        try { old.stop(); } catch (err) { /* уже остановлен */ }
        old.disconnect();
      }, 650);
    }
  }

  /* Запасной вариант, если Web Audio недоступен или файл не декодировался */
  function startElement() {
    if (!audioEl.paused) return;
    audioEl.loop = true;
    audioEl.volume = 1;
    const p = audioEl.play();
    if (p && p.then) {
      p.then(function () { audible = true; if (armed) disarm(); })
       .catch(function () { arm(); });
    } else {
      audible = !audioEl.paused;
      if (!audible) arm();
    }
  }

  function stopElement() {
    try { audioEl.pause(); } catch (err) { /* ничего */ }
    audible = false;
  }

  /* Запуск звука, когда пользователь этого хочет */
  function start() {
    if (!on || audible) return;
    if (!AC || failed) { startElement(); return; }
    ensureContext();
    if (!loaded) loadBuffer();
    if (ac.state === 'running') {
      if (buffer) startBuffer();
    } else {
      const p = ac.resume();
      if (p && p.catch) p.catch(function () { /* ждём жест пользователя */ });
      arm();
    }
  }

  function stop() {
    window.clearTimeout(sleepTimer);
    stopBuffer();
    stopElement();
  }

  /* Ожидание первого действия пользователя (клик, касание, клавиша, прокрутка) */
  const GESTURES = ['pointerdown', 'pointerup', 'mousedown', 'touchstart', 'touchend', 'click', 'keydown', 'wheel', 'scroll'];

  function arm() {
    if (armed) return;
    armed = true;
    GESTURES.forEach(function (ev) {
      window.addEventListener(ev, onGesture, { capture: true, passive: true });
    });
  }

  function disarm() {
    armed = false;
    GESTURES.forEach(function (ev) {
      window.removeEventListener(ev, onGesture, true);
    });
  }

  function onGesture() {
    if (!on) { disarm(); return; }
    if (!AC || failed) {
      startElement();
      if (audible) disarm();
      return;
    }
    ensureContext();
    if (!loaded && !loading) loadBuffer();

    /* Важно для iOS/Android: запуск источника и resume() — синхронно внутри обработчика касания */
    if (buffer) startBuffer();
    const p = ac.resume();
    if (p && p.then) {
      p.then(function () {
        if (on && ac.state === 'running' && buffer) {
          if (!source) startBuffer();
        }
        if (audible && ac.state === 'running') disarm();
      }).catch(function () { /* попробуем на следующем жесте */ });
    }
    if (buffer && ac.state === 'running') disarm();
  }

  function toggle() {
    on = !on;
    if (on) start(); else stop();
    setUi();
    try { localStorage.setItem(STORE_KEY, on ? '1' : '0'); } catch (err) { /* приватный режим */ }
  }

  btn.addEventListener('click', toggle);

  /* По умолчанию звук включён; выключенным он остаётся, только если пользователь сам его выключил */
  let stored = null;
  try { stored = localStorage.getItem(STORE_KEY); } catch (err) { stored = null; }
  on = stored !== '0';

  setUi();
  if (on) start(); /* попытка автозапуска; если браузер запретит — стартует с первого действия */
})();

/* ---------- Кнопка «Скопировать ссылку» ---------- */
(function initCopy() {
  'use strict';

  const btn = document.getElementById('copyBtn');
  const label = document.getElementById('copyLabel');
  if (!btn || !label) return;

  const idle = 'Скопировать ссылку';
  const done = 'Ссылка скопирована';
  let timer = 0;

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  function showResult(ok) {
    label.textContent = ok ? done : 'Не удалось — скопируй из адресной строки';
    btn.classList.toggle('done', ok);
    window.clearTimeout(timer);
    timer = window.setTimeout(function () {
      label.textContent = idle;
      btn.classList.remove('done');
    }, 2200);
  }

  btn.addEventListener('click', function () {
    const url = window.location.href;
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(url).then(
        function () { showResult(true); },
        function () { showResult(fallbackCopy(url)); }
      );
    } else {
      showResult(fallbackCopy(url));
    }
  });
})();
