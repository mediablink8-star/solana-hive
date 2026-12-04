'use client';

import React, { useEffect, useRef } from 'react';

interface Spider {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  phase: number;
  scale: number;
  tint: string;
  trail: Array<{ x: number; y: number }>;
}

/**
 * Lightweight cyber-neon crawling spiders overlay for the AI trading terminal.
 * Non-interactive (pointer-events: none) and respects prefers-reduced-motion.
 */
export function CrawlingSpidersOverlay() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mediaQuery.matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    const tints = ['#00e5ff', '#b87dff', '#00ff88'];
    const spiders: Spider[] = Array.from({ length: 4 }, (_, i) => {
      const angle = (Math.PI * 2 * i) / 4 + Math.random() * 0.6;
      const speed = 0.45 + Math.random() * 0.35;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        angle,
        phase: Math.random() * Math.PI * 2,
        scale: 0.72 + Math.random() * 0.28,
        tint: tints[i % tints.length],
        trail: [],
      };
    });

    let rafId = 0;
    let tick = 0;

    const drawSpider = (s: Spider) => {
      // Silk filament trail
      if (s.trail.length > 1) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(s.trail[0].x, s.trail[0].y);
        for (let i = 1; i < s.trail.length; i++) {
          ctx.lineTo(s.trail[i].x, s.trail[i].y);
        }
        ctx.strokeStyle = s.tint;
        ctx.globalAlpha = 0.14;
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle + Math.PI / 2);
      ctx.scale(s.scale, s.scale);
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = s.tint;
      ctx.fillStyle = '#070b14';
      ctx.lineWidth = 1.15;
      ctx.shadowColor = s.tint;
      ctx.shadowBlur = 8;

      // 8 articulated legs (4 per side) with walking gait
      for (const side of [-1, 1]) {
        for (let leg = 0; leg < 4; leg++) {
          const swing = Math.sin(s.phase + leg * 1.45 + (side === 1 ? 0 : Math.PI)) * 3.2;
          const baseY = -4 + leg * 3.2;
          const kneeX = side * (9 + (leg === 1 || leg === 2 ? 3 : 0));
          const kneeY = baseY - 3 + swing * 0.5;
          const footX = side * (15 + (leg === 1 || leg === 2 ? 3 : 0));
          const footY = baseY + 3 + swing;

          ctx.beginPath();
          ctx.moveTo(side * 2.5, baseY);
          ctx.lineTo(kneeX, kneeY);
          ctx.lineTo(footX, footY);
          ctx.stroke();
        }
      }

      // Abdomen & cephalothorax
      ctx.beginPath();
      ctx.ellipse(0, 5.5, 4.2, 5.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(0, -3.2, 3.1, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Glowing node core
      ctx.fillStyle = s.tint;
      ctx.beginPath();
      ctx.arc(0, 5.2, 1.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    };

    const frame = () => {
      tick += 1;
      ctx.clearRect(0, 0, width, height);

      for (const s of spiders) {
        // Gentle organic steering
        if (tick % 45 === 0) {
          const turn = (Math.random() - 0.5) * 0.6;
          const speed = Math.hypot(s.vx, s.vy);
          const nextAngle = Math.atan2(s.vy, s.vx) + turn;
          s.vx = Math.cos(nextAngle) * speed;
          s.vy = Math.sin(nextAngle) * speed;
        }

        s.x += s.vx;
        s.y += s.vy;
        s.phase += 0.18;

        // Soft wrap/bounce at viewport edges
        if (s.x < 16) { s.x = 16; s.vx = Math.abs(s.vx); }
        if (s.x > width - 16) { s.x = width - 16; s.vx = -Math.abs(s.vx); }
        if (s.y < 16) { s.y = 16; s.vy = Math.abs(s.vy); }
        if (s.y > height - 16) { s.y = height - 16; s.vy = -Math.abs(s.vy); }

        s.angle = Math.atan2(s.vy, s.vx);

        if (tick % 4 === 0) {
          s.trail.push({ x: s.x, y: s.y });
          if (s.trail.length > 22) s.trail.shift();
        }

        drawSpider(s);
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-20"
    />
  );
}
