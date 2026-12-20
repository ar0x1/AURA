(function () {
  'use strict';

  const TWO_PI = Math.PI * 2;

  // ---------------------------------------------------------------------------
  // Aurora dot field.
  //
  // Two layers:
  //   #dotFieldCanvas  – the whole grid, painted once per resize (never per frame)
  //   #dotFieldOverlay – a small square "lens" that follows the pointer and only
  //                      contains the handful of dots that are being displaced.
  //
  // The lens is small on purpose: a full-viewport canvas has to hand a ~1.3M
  // pixel bitmap to the compositor on every frame it changes, which is what made
  // the old implementation crawl. A 440px lens is ~10x cheaper and, because it
  // is moved with a compositor-only transform, pointer movement never repaints
  // the rest of the page.
  // ---------------------------------------------------------------------------

  const props = {
    dotRadius: 1.5,
    dotSpacing: 16,
    gradientFrom: '#A855F7',
    gradientTo: '#B497CF'
  };

  const LENS_RADIUS = 170;         // visual reach of the bulge
  const BULGE = 56;                // max displacement in px
  const LENS_SIZE = Math.round((LENS_RADIUS + BULGE) * 2); // canvas CSS size
  const FRAME_MS = 32;             // ~30fps is plenty for a soft parallax
  const OVERLAY_COLOR = '#AE76E3'; // flat mid-gradient tone (see note below)

  const reduceMotion = typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const INTERACTIVE = !reduceMotion;

  let canvas, overlay, ctx, octx, glowEl;
  let step = props.dotRadius + props.dotSpacing;
  const size = { w: 0, h: 0, dpr: 1, odpr: 1 };
  const pointer = { x: -9999, y: -9999, px: -9999, py: -9999, inside: false, speed: 0 };
  let engagement = 0;
  let glowOpacity = 0;
  let rafId = null;
  let lastFrame = 0;

  const clampDpr = () => Math.min(window.devicePixelRatio || 1, 1.5);

  function initDotField() {
    canvas = document.getElementById('dotFieldCanvas');
    if (!canvas) return;
    glowEl = document.getElementById('dotFieldGlow');
    const container = canvas.parentElement || document.body;

    ctx = canvas.getContext('2d', { alpha: true });

    overlay = document.createElement('canvas');
    overlay.id = 'dotFieldOverlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.cssText = [
      'position:absolute', 'left:0', 'top:0',
      'width:' + LENS_SIZE + 'px', 'height:' + LENS_SIZE + 'px',
      'pointer-events:none', 'z-index:1',
      'transform:translate3d(0,0,0)', 'will-change:transform'
    ].join(';');
    container.appendChild(overlay);
    octx = overlay.getContext('2d', { alpha: true });

    function doResize() {
      const rect = container.getBoundingClientRect();
      const w = rect.width || window.innerWidth;
      const h = rect.height || window.innerHeight;
      const dpr = clampDpr();

      size.w = w;
      size.h = h;
      size.dpr = dpr;
      size.odpr = 1;

      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      overlay.width = LENS_SIZE;
      overlay.height = LENS_SIZE;
      octx.setTransform(1, 0, 0, 1, 0, 0);
      octx.fillStyle = OVERLAY_COLOR;

      renderBase();
      octx.clearRect(0, 0, LENS_SIZE, LENS_SIZE);
    }

    let resizeTimer;
    function resize() {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(doResize, 120);
    }

    const padX = () => (size.w % step) / 2;
    const padY = () => (size.h % step) / 2;

    // Paint the entire grid once. It is a static layer afterwards.
    function renderBase() {
      const { w, h } = size;
      ctx.clearRect(0, 0, w, h);

      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, props.gradientFrom);
      grad.addColorStop(1, props.gradientTo);
      ctx.fillStyle = grad;

      const rad = props.dotRadius / 2;
      const cols = Math.max(1, Math.floor(w / step));
      const rows = Math.max(1, Math.floor(h / step));
      const ox = padX();
      const oy = padY();

      ctx.beginPath();
      for (let row = 0; row < rows; row++) {
        const ay = oy + row * step + step / 2;
        for (let col = 0; col < cols; col++) {
          const ax = ox + col * step + step / 2;
          ctx.moveTo(ax + rad, ay);
          ctx.arc(ax, ay, rad, 0, TWO_PI);
        }
      }
      ctx.fill();
    }

    function onPointerMove(e) {
      if (!INTERACTIVE) return;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.inside = true;
      start();
    }

    function onPointerLeave() {
      pointer.inside = false;
      start();
    }

    function start() {
      if (rafId !== null || !INTERACTIVE) return;
      lastFrame = performance.now();
      rafId = requestAnimationFrame(tick);
    }

    function stop() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    function drawLens(cx, cy) {
      const ox = cx - LENS_SIZE / 2;
      const oy = cy - LENS_SIZE / 2;

      overlay.style.transform = 'translate3d(' + ox.toFixed(1) + 'px,' + oy.toFixed(1) + 'px,0)';
      octx.clearRect(0, 0, LENS_SIZE, LENS_SIZE);

      if (engagement < 0.01) return;

      const rad = props.dotRadius / 2;
      const rSq = LENS_RADIUS * LENS_RADIUS;
      const gx0 = padX();
      const gy0 = padY();

      const c0 = Math.max(0, Math.floor((ox - step - gx0) / step));
      const c1 = Math.ceil((ox + LENS_SIZE + step - gx0) / step);
      const r0 = Math.max(0, Math.floor((oy - step - gy0) / step));
      const r1 = Math.ceil((oy + LENS_SIZE + step - gy0) / step);
      const cols = Math.max(1, Math.floor(size.w / step));
      const rows = Math.max(1, Math.floor(size.h / step));

      octx.beginPath();
      let drawn = 0;

      for (let r = Math.max(0, r0); r <= Math.min(rows - 1, r1); r++) {
        const ay = gy0 + r * step + step / 2;
        const ly = ay - oy;
        const dy = cy - ay;
        for (let c = Math.max(0, c0); c <= Math.min(cols - 1, c1); c++) {
          const ax = gx0 + c * step + step / 2;
          const dx = cx - ax;
          const d2 = dx * dx + dy * dy;
          if (d2 >= rSq) continue;

          const dist = Math.sqrt(d2);
          const falloff = 1 - dist / LENS_RADIUS;
          const push = falloff * falloff * BULGE * engagement;
          const inv = dist > 0.001 ? push / dist : 0;
          octx.moveTo(ax - ox - dx * inv + rad, ly - dy * inv);
          octx.arc(ax - ox - dx * inv, ly - dy * inv, rad, 0, TWO_PI);
          drawn++;
        }
      }

      if (drawn) octx.fill();
    }

    function tick(now) {
      rafId = requestAnimationFrame(tick);

      if (now - lastFrame < FRAME_MS) return;
      const dt = Math.min(now - lastFrame, 64) / 16.67;
      lastFrame = now;

      // Pointer speed (smoothed) drives the bulge strength.
      const dx = pointer.px - pointer.x;
      const dy = pointer.py - pointer.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      pointer.speed += (dist - pointer.speed) * 0.5;
      pointer.px = pointer.x;
      pointer.py = pointer.y;

      // A resting lens (45%) under the cursor that deepens to a full bulge
      // when the pointer moves: reads as responsive without requiring motion.
      const target = pointer.inside ? 0.45 + 0.55 * Math.min(pointer.speed / 4, 1) : 0;
      engagement += (target - engagement) * (0.08 * dt);
      if (engagement < 0.004) engagement = 0;
      if (pointer.speed < 0.01) pointer.speed = 0;

      glowOpacity += ((pointer.inside ? engagement : 0) - glowOpacity) * 0.1;

      if (glowEl) {
        if (pointer.inside) {
          glowEl.style.transform =
            'translate3d(' + (pointer.x - 160).toFixed(1) + 'px,' + (pointer.y - 160).toFixed(1) + 'px,0)';
        }
        glowEl.style.opacity = glowOpacity.toFixed(3);
      }

      drawLens(pointer.x, pointer.y);

      if (engagement === 0 && glowOpacity < 0.01) {
        octx.clearRect(0, 0, LENS_SIZE, LENS_SIZE);
        if (glowEl) glowEl.style.opacity = '0';
        stop();
      }
    }

    doResize();
    window.addEventListener('resize', resize);

    if (INTERACTIVE) {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('pointerdown', onPointerMove, { passive: true });
      document.addEventListener('pointerleave', onPointerLeave, { passive: true });
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stop();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDotField);
  } else {
    initDotField();
  }
})();
