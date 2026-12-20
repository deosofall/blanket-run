import { animate, AnimatePresence, motion, useInView, useReducedMotion } from 'framer-motion';
import { Check, Heart, Sparkles } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useApp } from '../state/AppContext';
import { DeliveryVan, DonationBox, ShelterHouse, Volunteer } from './illustrations';
import { Button } from './motion';

const ROUTE = 'M70 170 C 170 60, 260 60, 330 130 S 470 220, 560 150 S 680 70, 760 120';
const STOPS = [
  { at: 0, label: 'Collection point', sub: 'Bundles wait, sealed and counted' },
  { at: 0.36, label: 'Volunteer pickup', sub: 'One volunteer claims it, nobody else can' },
  { at: 0.7, label: 'Shelter', sub: 'Matched to what was asked for' },
  { at: 1, label: 'Delivered', sub: 'Stock and request update together' },
];

/**
 * A little van drives a curved route: Collection point → Volunteer pickup → Shelter → Delivered.
 * - Without `progress` it loops gently, only while on screen (landing page).
 * - With `progress` (0..1) it drives to that point and parks (pickup tracking).
 */
export function DeliveryJourney({ progress, compact = false }: { progress?: number; compact?: boolean }) {
  const wrap = useRef<HTMLDivElement>(null);
  const path = useRef<SVGPathElement>(null);
  const inView = useInView(wrap, { margin: '-80px' });
  const reduced = useReducedMotion();
  const [pos, setPos] = useState({ x: 70, y: 170, tilt: 0, t: 0 });
  const [stops, setStops] = useState<{ x: number; y: number }[]>([]);
  const current = useRef(0);

  useLayoutEffect(() => {
    const p = path.current;
    if (!p) return;
    const len = p.getTotalLength();
    setStops(STOPS.map((s) => p.getPointAtLength(len * s.at)));
  }, []);

  useEffect(() => {
    const p = path.current;
    if (!p) return;
    const len = p.getTotalLength();
    const place = (t: number) => {
      current.current = t;
      const a = p.getPointAtLength(len * t);
      const b = p.getPointAtLength(Math.min(len, len * t + 2));
      const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      setPos({ x: a.x, y: a.y, tilt: Math.max(-14, Math.min(14, angle)), t });
    };
    if (progress !== undefined) {
      if (reduced) return place(progress);
      const c = animate(current.current, progress, { duration: 1.8, ease: [0.45, 0, 0.2, 1], onUpdate: place });
      return () => c.stop();
    }
    if (!inView || reduced) return place(reduced ? 0.7 : current.current);
    const c = animate(0, 1, { duration: 7, ease: 'easeInOut', repeat: Infinity, repeatDelay: 1.4, onUpdate: place });
    return () => c.stop();
  }, [progress, inView, reduced]);

  const moving = progress === undefined ? inView && !reduced : Math.abs(pos.t - (progress ?? 0)) > 0.01;
  const reached = (i: number) => pos.t >= STOPS[i].at - 0.02;

  return (
    <div ref={wrap} className="relative w-full">
      <svg viewBox="0 0 830 260" className="w-full" role="img" aria-label="Delivery journey: collection point, volunteer pickup, shelter, delivered">
        <path d={ROUTE} stroke="#EADFD1" strokeWidth="18" strokeLinecap="round" fill="none" />
        <path ref={path} d={ROUTE} stroke="#F2C6A8" strokeWidth="18" strokeLinecap="round" fill="none" strokeDasharray="1 0" />
        <motion.path
          d={ROUTE}
          stroke="#D97745"
          strokeWidth="6"
          strokeLinecap="round"
          fill="none"
          style={{ pathLength: pos.t }}
        />
        <path d={ROUTE} stroke="#FFFFFF" strokeWidth="2" strokeDasharray="6 12" fill="none" opacity=".9" />

        {stops.length === 4 && (
          <>
            <DonationBox x={stops[0].x - 46} y={stops[0].y - 112} width="92" height="82" open={reached(0) && pos.t < 0.3} />
            <Volunteer x={stops[1].x - 30} y={stops[1].y - 100} width="60" height="85" jacket="#315B4C" />
            <ShelterHouse x={stops[2].x - 50} y={stops[2].y - 128} width="100" height="94" glow={reached(2)} />
            <g transform={`translate(${stops[3].x - 26}, ${stops[3].y - 118})`}>
              <motion.circle cx="26" cy="26" r="24" fill={reached(3) ? '#315B4C' : '#F8F1E7'} stroke="#49382F" strokeWidth="2.5" animate={{ scale: reached(3) ? [1, 1.15, 1] : 1 }} style={{ transformOrigin: '26px 26px', transformBox: 'view-box' }} />
              <path d="M15 27l7 7 14-15" stroke={reached(3) ? '#F8F1E7' : '#A8968A'} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </g>
            {stops.map((s, i) => (
              <circle key={i} cx={s.x} cy={s.y} r="9" fill={reached(i) ? '#D97745' : '#FFFFFF'} stroke="#49382F" strokeWidth="2.5" />
            ))}
          </>
        )}

        <g transform={`translate(${pos.x - 41}, ${pos.y - 50}) rotate(${pos.tilt} 41 46)`}>
          <DeliveryVan width="82" height="50" moving={moving} />
        </g>
      </svg>
      {!compact && (
        <ol className="mt-2 grid grid-cols-2 gap-4 md:grid-cols-4">
          {STOPS.map((s, i) => (
            <li key={s.label} className="flex gap-3">
              <span className={`grid size-8 shrink-0 place-items-center rounded-full font-display text-sm font-extrabold transition-colors ${reached(i) ? 'bg-terracotta-600 text-[#fff9f2]' : 'bg-cream text-earth-soft'}`}>{i + 1}</span>
              <div>
                <div className="font-display font-bold">{s.label}</div>
                <div className="text-sm text-earth-soft">{s.sub}</div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Success celebration after a pickup is claimed (or delivered)
// ---------------------------------------------------------------------------

export function Celebration() {
  const { celebration, clearCelebration } = useApp();
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!celebration) return;
    const t = window.setTimeout(clearCelebration, 4200);
    return () => window.clearTimeout(t);
  }, [celebration, clearCelebration]);

  return (
    <AnimatePresence>
      {celebration && (
        <motion.div className="fixed inset-0 z-[70] grid place-items-center p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-earth/30 backdrop-blur-[2px]" onClick={clearCelebration} aria-hidden />
          <motion.div
            role="status"
            className="relative w-full max-w-sm overflow-hidden rounded-[2.25rem] border border-line bg-ivory px-8 pb-8 pt-10 text-center shadow-[var(--shadow-lift)]"
            initial={{ scale: 0.7, y: 40 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.9, y: 20, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 18 }}
          >
            {!reduced &&
              Array.from({ length: 14 }, (_, i) => {
                const angle = (i / 14) * Math.PI * 2;
                const Icon = i % 3 === 0 ? Heart : Sparkles;
                return (
                  <motion.span
                    key={i}
                    className={`absolute left-1/2 top-[86px] ${i % 2 ? 'text-terracotta' : 'text-mustard'}`}
                    initial={{ x: 0, y: 0, scale: 0, opacity: 1 }}
                    animate={{ x: Math.cos(angle) * 120, y: Math.sin(angle) * 90, scale: [0, 1.2, 0.8], opacity: [1, 1, 0] }}
                    transition={{ duration: 1.3, delay: 0.25, ease: 'easeOut' }}
                  >
                    <Icon className="size-5" fill="currentColor" />
                  </motion.span>
                );
              })}
            <motion.div
              className="mx-auto grid size-24 place-items-center rounded-full bg-forest shadow-[0_6px_0_#1f3c32]"
              initial={{ scale: 0, rotate: -30 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 12, delay: 0.05 }}
            >
              <svg viewBox="0 0 52 52" className="size-14" fill="none">
                <motion.path d="M13 27l9 9 18-20" stroke="#F8F1E7" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.5, delay: 0.3 }} />
              </svg>
            </motion.div>
            <h2 className="mt-6 text-2xl font-extrabold">{celebration.title}</h2>
            <p className="mt-2 text-earth-soft">{celebration.message}</p>
            <div className="mt-6 flex justify-center">
              <Button variant="primary" icon={<Check className="size-4" />} onClick={clearCelebration}>
                Lovely, thanks
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
