(() => {
  // 如果当前页面嵌在主页壳容器中且父窗口已开启樱花特效，则不重复创建画布
  try {
    if (window.parent && window.parent !== window && window.parent.__SAKURA_ACTIVE__) {
      return;
    }
  } catch {
    // 忽略跨域检测异常
  }

  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return;
  }

  window.__SAKURA_ACTIVE__ = true;

  const canvas = document.createElement('canvas');
  canvas.id = 'sakuraCanvas';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'fixed',
    inset: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
    zIndex: '35',
  });
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let dpr = 1;
  let petals = [];
  let rafId = null;
  let lastTime = 0;

  const PETAL_COLORS = [
    ['#fff0f5', '#ffb7c5'],
    ['#ffe4ec', '#ff9eb5'],
    ['#fff5f8', '#ffc4d4'],
  ];

  function randomRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function createPetal(initialSpread = false) {
    const size = randomRange(8, 16);
    const palette = PETAL_COLORS[Math.floor(Math.random() * PETAL_COLORS.length)];
    return {
      x: randomRange(-width * 0.15, width * 1.1),
      y: initialSpread ? randomRange(-height * 0.1, height) : randomRange(-60, -10),
      size,
      speedY: randomRange(28, 62),
      speedX: randomRange(10, 32),
      swayAmp: randomRange(14, 38),
      swaySpeed: randomRange(0.7, 1.7),
      swayPhase: randomRange(0, Math.PI * 2),
      angle: randomRange(0, Math.PI * 2),
      spinSpeed: randomRange(-1.2, 1.2),
      flipPhase: randomRange(0, Math.PI * 2),
      flipSpeed: randomRange(1.2, 2.6),
      opacity: randomRange(0.45, 0.85),
      colorLight: palette[0],
      colorDark: palette[1],
    };
  }

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const targetCount = width < 640 ? 16 : 28;
    if (petals.length < targetCount) {
      while (petals.length < targetCount) {
        petals.push(createPetal(true));
      }
    } else if (petals.length > targetCount) {
      petals.length = targetCount;
    }
  }

  function drawPetal(p) {
    const s = p.size;
    const flipScale = 0.45 + 0.55 * Math.abs(Math.cos(p.flipPhase));

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.scale(1, flipScale);
    ctx.globalAlpha = p.opacity;

    const grad = ctx.createLinearGradient(0, -s, 0, s);
    grad.addColorStop(0, p.colorLight);
    grad.addColorStop(1, p.colorDark);
    ctx.fillStyle = grad;

    // 樱花花瓣轮廓（带顶部微缺口）
    ctx.beginPath();
    ctx.moveTo(0, s * 0.72);
    ctx.bezierCurveTo(s * 0.68, s * 0.42, s * 0.72, -s * 0.42, s * 0.2, -s * 0.72);
    ctx.lineTo(0, -s * 0.48);
    ctx.lineTo(-s * 0.2, -s * 0.72);
    ctx.bezierCurveTo(-s * 0.72, -s * 0.42, -s * 0.68, s * 0.42, 0, s * 0.72);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function tick(now) {
    if (!lastTime) lastTime = now;
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    ctx.clearRect(0, 0, width, height);

    for (let i = 0; i < petals.length; i++) {
      const p = petals[i];
      p.swayPhase += p.swaySpeed * dt;
      p.flipPhase += p.flipSpeed * dt;
      p.angle += p.spinSpeed * dt;

      p.y += p.speedY * dt;
      p.x += (p.speedX + Math.sin(p.swayPhase) * p.swayAmp) * dt;

      drawPetal(p);

      if (p.y > height + 30 || p.x > width + 50 || p.x < -width * 0.25) {
        petals[i] = createPetal(false);
      }
    }

    rafId = requestAnimationFrame(tick);
  }

  function start() {
    if (rafId !== null) return;
    lastTime = 0;
    rafId = requestAnimationFrame(tick);
  }

  function stop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stop();
    } else {
      start();
    }
  });

  resize();
  start();
})();
