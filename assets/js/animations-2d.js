/* =========================================================
   2D ANIMATIONS ENGINE — LOADER RADAR + HERO PARTICLES & TRACES
   ========================================================= */

(function () {
  'use strict';

  function initLoader2D() {
    const canvas = document.getElementById('loader-2d-canvas');
    if (!canvas) return null;
    const ctx = canvas.getContext('2d');
    let animId = null;
    let active = true;
    let angle = 0;

    const nodes = Array.from({ length: 34 }, () => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.0007,
      vy: (Math.random() - 0.5) * 0.0007,
      r: Math.random() * 2 + 1,
      alpha: Math.random() * 0.6 + 0.25,
    }));

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function draw() {
      if (!active) return;
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      // Subtle circuit grid
      ctx.strokeStyle = 'rgba(255, 176, 32, 0.045)';
      ctx.lineWidth = 1;
      const step = 54;
      for (let x = 0; x < w; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Radar sweep centered behind emblem
      const cx = w / 2;
      const cy = h / 2 - 44;
      const radius = Math.min(w, h) * 0.34;
      angle += 0.025;

      const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, radius);
      grad.addColorStop(0, 'rgba(255, 176, 32, 0.16)');
      grad.addColorStop(0.6, 'rgba(255, 145, 0, 0.05)');
      grad.addColorStop(1, 'rgba(255, 145, 0, 0)');

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, angle, angle + 0.65);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();

      // Floating amber nodes
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < 0 || n.x > 1) n.vx *= -1;
        if (n.y < 0 || n.y > 1) n.vy *= -1;

        const px = n.x * w;
        const py = n.y * h;
        ctx.beginPath();
        ctx.arc(px, py, n.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 185, 50, ${n.alpha})`;
        ctx.fill();
      }

      animId = requestAnimationFrame(draw);
    }

    resize();
    window.addEventListener('resize', resize);
    draw();

    return {
      stop() {
        active = false;
        if (animId) cancelAnimationFrame(animId);
        window.removeEventListener('resize', resize);
      },
      restart() {
        if (active) return;
        active = true;
        resize();
        window.addEventListener('resize', resize);
        draw();
      },
    };
  }

  function initHero2D() {
    const canvas = document.getElementById('hero-2d-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let w = 0;
    let h = 0;
    const mouse = { x: 0.5, y: 0.5 };

    const particles = Array.from({ length: 48 }, () => ({
      x: Math.random(),
      y: Math.random(),
      size: Math.random() * 2.2 + 0.8,
      speedY: -(Math.random() * 0.0005 + 0.00018),
      driftX: (Math.random() - 0.5) * 0.00025,
      alpha: Math.random() * 0.55 + 0.2,
      pulse: Math.random() * Math.PI * 2,
    }));

    // Traveling energy packets along hero circuit accents
    const pulses = [
      { progress: 0, speed: 0.006, side: 'left' },
      { progress: 0.5, speed: 0.005, side: 'right' },
    ];

    function resize() {
      const rect = canvas.parentElement.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width;
      h = rect.height;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    window.addEventListener('mousemove', (e) => {
      mouse.x = e.clientX / window.innerWidth;
      mouse.y = e.clientY / window.innerHeight;
    });

    function drawPulseDot(x, y, glowRadius) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, glowRadius);
      g.addColorStop(0, 'rgba(255, 240, 180, 0.95)');
      g.addColorStop(0.35, 'rgba(255, 176, 32, 0.7)');
      g.addColorStop(1, 'rgba(255, 140, 0, 0)');
      ctx.beginPath();
      ctx.arc(x, y, glowRadius, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
    }

    function animate() {
      ctx.clearRect(0, 0, w, h);

      // Subtle rising golden security embers / data particles
      const pxOffset = (mouse.x - 0.5) * 18;
      const pyOffset = (mouse.y - 0.5) * 12;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.y += p.speedY;
        p.x += p.driftX;
        p.pulse += 0.04;

        if (p.y < -0.02) {
          p.y = 1.02;
          p.x = Math.random();
        }
        if (p.x < 0) p.x = 1;
        if (p.x > 1) p.x = 0;

        const x = p.x * w + pxOffset * p.size * 0.4;
        const y = p.y * h + pyOffset * p.size * 0.4;
        const a = p.alpha * (0.6 + 0.4 * Math.sin(p.pulse));

        ctx.beginPath();
        ctx.arc(x, y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 184, 48, ${a})`;
        ctx.fill();
      }

      // Draw animated trace pulses in hero corners
      pulses.forEach((pulse) => {
        pulse.progress = (pulse.progress + pulse.speed) % 1;
        if (pulse.side === 'left') {
          const x = pulse.progress * Math.min(260, w * 0.25);
          const y = x < 140 ? 55 : x < 170 ? 55 + (x - 140) : 85;
          drawPulseDot(x, (y / 620) * h, 9);
        } else {
          const startX = w;
          const endX = Math.max(w - 360, w * 0.72);
          const x = startX - pulse.progress * (startX - endX);
          const y = h * 0.88;
          drawPulseDot(x, y, 10);
        }
      });

      requestAnimationFrame(animate);
    }

    resize();
    window.addEventListener('resize', resize);
    animate();
  }

  window.HSS2D = {
    loaderCtrl: initLoader2D(),
    initHero2D,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHero2D);
  } else {
    initHero2D();
  }
})();
