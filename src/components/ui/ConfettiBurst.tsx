import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';

interface Particle {
  id: number;
  x: number;
  y: number;
  rotate: number;
  color: string;
  size: number;
  delay: number;
  shape: 'circle' | 'rect';
}

const COLORS = ['#FFC20E', '#0A0A0A', '#FFF4CC', '#16A34A', '#FFC20E'];

const PARTICLES: readonly Particle[] = Array.from({ length: 28 }, (_, i) => {
  const angle = (i / 28) * Math.PI * 2;
  const dist = 55 + ((i * 29) % 110);
  return {
    id: i,
    x: Math.cos(angle) * dist,
    y: Math.sin(angle) * dist - 35,
    rotate: (i * 47) % 360,
    color: COLORS[i % COLORS.length],
    size: i % 3 === 0 ? 8 : 6,
    delay: (i % 5) * 0.025,
    shape: i % 2 === 0 ? 'rect' : 'circle',
  };
});

export interface ConfettiBurstProps {
  triggerKey: number;
}

/**
 * Playful celebratory confetti burst when a member completes 100% of their checklist.
 * Automatically respects prefers-reduced-motion.
 */
export function ConfettiBurst({ triggerKey }: ConfettiBurstProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (triggerKey <= 0) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), 1250);
    return () => window.clearTimeout(timer);
  }, [triggerKey]);

  return (
    <AnimatePresence>
      {visible && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden flex items-center justify-center z-20"
        >
          {PARTICLES.map((p) => (
            <motion.span
              key={`${triggerKey}-${p.id}`}
              initial={{ x: 0, y: 0, opacity: 1, scale: 0.4, rotate: 0 }}
              animate={{
                x: p.x,
                y: p.y + 42,
                opacity: 0,
                scale: 1,
                rotate: p.rotate + 180,
              }}
              transition={{
                duration: 1.05,
                delay: p.delay,
                ease: [0.16, 1, 0.3, 1],
              }}
              style={{
                width: p.size,
                height: p.shape === 'rect' ? p.size * 1.45 : p.size,
                backgroundColor: p.color,
              }}
              className={`absolute ${p.shape === 'circle' ? 'rounded-full' : 'rounded-[2px]'}`}
            />
          ))}
        </div>
      )}
    </AnimatePresence>
  );
}
