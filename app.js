/* ============================================================
   ArchiZoom — лендинг-карточка
   1) Живой фон: слоистые монохромные «облака» (stratus) на canvas
   2) Кнопка «Скопировать ссылку»
   ============================================================ */

(function initBackground() {
  'use strict';

  const canvas = document.getElementById('bg');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Тона «облаков»: белый, светло-серый, тёмно-серый */
  const TONES = ['255,255,255', '196,196,192', '96,96,92'];
  const SPRITE = 512;

  /* Спрайт: мягкое радиальное пятно, которое потом растягивается/сжимается */
  const sprites = TONES.map(function (rgb) {
    const off = document.createElement('canvas');
    off.width = SPRITE;
    off.height = SPRITE;
    const c = off.getContext('2d');
    const g = c.createRadialGradient(SPRITE / 2, SPRITE / 2, 0, SPRITE / 2, SPRITE / 2, SPRITE / 2);
    g.addColorStop(0, 'rgba(' + rgb + ',0.95)');
    g.addColorStop(0.32, 'rgba(' + rgb + ',0.58)');
    g.addColorStop(0.62, 'rgba(' + rgb + ',0.2)');
    g.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = g;
    c.fillRect(0, 0, SPRITE, SPRITE);
    return off;
  });

  /*
    Слои фона. Координаты и размеры — в долях экрана.
    ax/ay — амплитуда дрейфа, sx/sy — скорость, flat — сплюснутость (слои облаков),
    depth — насколько слой реагирует на курсор.
  */
  const blobs = [
    { tone: 0, x: 0.72, y: 0.20, r: 0.52, flat: 0.50, ax: 0.08, ay: 0.06, sx: 0.000070, sy: 0.000050, ph: 0.4, alpha: 0.80, depth: 34 },
    { tone: 1, x: 0.24, y: 0.34, r: 0.58, flat: 0.46, ax: 0.07, ay: 0.07, sx: 0.000060, sy: 0.000080, ph: 1.9, alpha: 0.85, depth: 26 },
    { tone: 1, x: 0.56, y: 0.82, r: 0.62, flat: 0.42, ax: 0.09, ay: 0.05, sx: 0.000080, sy: 0.000060, ph: 3.1, alpha: 0.78, depth: 20 },
    { tone: 2, x: 0.34, y: 0.70, r: 0.50, flat: 0.55, ax: 0.06, ay: 0.08, sx: 0.000090, sy: 0.000070, ph: 4.4, alpha: 0.70, depth: 14 },
    { tone: 0, x: 0.90, y: 0.60, r: 0.30, flat: 0.60, ax: 0.05, ay: 0.09, sx: 0.000110, sy: 0.000080, ph: 2.5, alpha: 0.42, depth: 44 },
    { tone: 0, x: 0.08, y: 0.84, r: 0.34, flat: 0.52, ax: 0.05, ay: 0.06, sx: 0.000075, sy: 0.000095, ph: 5.2, alpha: 0.40, depth: 40 },
    { tone: 1, x: 0.50, y: 0.46, r: 0.78, flat: 0.86, ax: 0.04, ay: 0.04, sx: 0.000040, sy: 0.000035, ph: 1.0, alpha: 0.24, depth: 10 }
  ];

  let w = 0, h = 0, dpr = 1;
  let px = 0, py = 0, tx = 0, ty = 0; /* курсор: текущий и целевой, от -1 до 1 */

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (reduceMotion) draw(0);
  }

  function draw(t) {
    const span = Math.max(w, h);

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#070707';
    ctx.fillRect(0, 0, w, h);

    ctx.globalCompositeOperation = 'lighter';

    for (let i = 0; i < blobs.length; i++) {
      const b = blobs[i];
      const driftX = Math.sin(t * b.sx + b.ph) * b.ax;
      const driftY = Math.cos(t * b.sy + b.ph * 1.3) * b.ay;

      const x = (b.x + driftX + px * (b.depth / span)) * w;
      const y = (b.y + driftY + py * (b.depth / span)) * h;
      const rx = b.r * span;
      const ry = rx * b.flat * (1 + Math.sin(t * b.sx * 1.7 + b.ph) * 0.08);

      ctx.globalAlpha = b.alpha;
      ctx.drawImage(sprites[b.tone], x - rx, y - ry, rx * 2, ry * 2);
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function loop(t) {
    /* плавно догоняем курсор */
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
  if (reduceMotion) {
    draw(1200);
  } else {
    requestAnimationFrame(loop);
  }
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
