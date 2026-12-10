import { useEffect, useRef } from 'react';

/** Pislákoló csillagok és néha egy hullócsillag a nyitókép fölött. */
export default function Stars({ count = 140 }) {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    let raf = 0;
    let visible = true;
    let stars = [];
    let shooting = null;
    let nextShot = performance.now() + 2500;

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stars = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h * 0.7,
        r: Math.random() * 1.2 + 0.2,
        a: Math.random() * 0.6 + 0.2,
        s: Math.random() * 1.5 + 0.4,
        p: Math.random() * Math.PI * 2,
      }));
    }

    function frame(t) {
      ctx.clearRect(0, 0, w, h);
      for (const s of stars) {
        const a = still ? s.a : s.a * (0.55 + 0.45 * Math.sin(t / 1000 * s.s + s.p));
        ctx.globalAlpha = a;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!still) {
        if (!shooting && t > nextShot) {
          shooting = { x: Math.random() * w * 0.6 + w * 0.3, y: Math.random() * h * 0.25, life: 0 };
          nextShot = t + 5000 + Math.random() * 6000;
        }
        if (shooting) {
          shooting.life += 1;
          const k = shooting.life / 55;
          const x = shooting.x - k * 360;
          const y = shooting.y + k * 140;
          const g = ctx.createLinearGradient(x, y, x + 120, y - 46);
          g.addColorStop(0, 'rgba(255,255,255,0.9)');
          g.addColorStop(1, 'rgba(190,170,255,0)');
          ctx.globalAlpha = Math.sin(Math.min(k, 1) * Math.PI);
          ctx.strokeStyle = g;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 120, y - 46);
          ctx.stroke();
          if (k >= 1) shooting = null;
        }
      }
      ctx.globalAlpha = 1;
      if (!still && visible) raf = requestAnimationFrame(frame);
    }

    resize();
    raf = requestAnimationFrame(frame);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      cancelAnimationFrame(raf);
      if (visible) raf = requestAnimationFrame(frame);
    });
    io.observe(canvas);
    const onResize = () => {
      resize();
      if (still) frame(0);
    };
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [count]);

  return <canvas ref={ref} className="stars" aria-hidden="true" />;
}
