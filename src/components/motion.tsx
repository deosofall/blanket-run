/**
 * Motion primitives: Warmth Trail, snow drift, floating winter objects,
 * count-up numbers, spring buttons and scroll reveals.
 * All of them back off when the user prefers reduced motion.
 */
import { animate, motion, useInView, useReducedMotion, type HTMLMotionProps } from 'framer-motion';
import { forwardRef, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Mitten, Scarf, Snowflake, WoollySock, FoldedBlanket } from './illustrations';

// ---------------------------------------------------------------------------
// Warmth Trail: a soft warm light that eases after the cursor and reveals a
// knitted texture underneath. Decorative only: pointer-events none, z-0.
// ---------------------------------------------------------------------------

const TOUCH_QUERY = '(hover: none), (pointer: coarse)';

export function WarmthTrail() {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [touch, setTouch] = useState(() => window.matchMedia(TOUCH_QUERY).matches);

  // Follow the device: a laptop with a touchscreen or a resized devtools window can switch.
  useEffect(() => {
    const mq = window.matchMedia(TOUCH_QUERY);
    const on = () => setTouch(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || touch) return;
    let tx = window.innerWidth / 2;
    let ty = window.innerHeight / 3;
    let x = tx;
    let y = ty;
    let raf = 0;
    let idle: number | undefined;

    const loop = () => {
      // Ease towards the pointer instead of snapping to it.
      const k = reduced ? 1 : 0.12;
      x += (tx - x) * k;
      y += (ty - y) * k;
      el.style.setProperty('--x', `${x.toFixed(1)}px`);
      el.style.setProperty('--y', `${y.toFixed(1)}px`);
      if (Math.abs(tx - x) > 0.3 || Math.abs(ty - y) > 0.3) raf = requestAnimationFrame(loop);
      else raf = 0; // stop the loop when the light has arrived: no idle animation cost
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(loop);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      tx = e.clientX;
      ty = e.clientY;
      el.style.setProperty('--a', '1');
      window.clearTimeout(idle);
      // When the cursor rests, the light softens a little.
      idle = window.setTimeout(() => el.style.setProperty('--a', '0.65'), 1600);
      kick();
    };
    const onLeave = () => el.style.setProperty('--a', '0');
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    window.addEventListener('blur', onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(idle);
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('blur', onLeave);
    };
  }, [touch, reduced]);

  return (
    <div ref={ref} className={`warmth-trail ${touch ? 'ambient' : ''}`} aria-hidden>
      <div className="glow" />
      <div className="texture" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Snow drift: a handful of tiny, low-opacity flakes in one section.
// ---------------------------------------------------------------------------

export function SnowDrift({ count = 14, fall = 520, className = '' }: { count?: number; fall?: number; className?: string }) {
  const reduced = useReducedMotion();
  const flakes = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        left: (i * 97) % 100,
        size: 6 + ((i * 37) % 9),
        delay: -((i * 1.7) % 14),
        dur: 12 + ((i * 3) % 10),
        dx: ((i % 2 ? 1 : -1) * (20 + ((i * 13) % 40))) + 'px',
        o: 0.25 + ((i * 7) % 4) / 10,
      })),
    [count],
  );
  if (reduced) return null;
  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden>
      {flakes.map((f, i) => (
        <span
          key={i}
          className="absolute top-0 text-white"
          style={{
            left: `${f.left}%`,
            width: f.size,
            height: f.size,
            animation: `drift ${f.dur}s linear ${f.delay}s infinite`,
            ['--dx' as string]: f.dx,
            ['--o' as string]: f.o,
            ['--fall' as string]: `${fall}px`,
          }}
        >
          <Snowflake width={f.size} height={f.size} stroke="#ffffff" strokeWidth={3} />
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Floating winter objects (scarves, mittens, socks, flakes) for a section.
// ---------------------------------------------------------------------------

const FLOATERS = [Mitten, Snowflake, Scarf, WoollySock, FoldedBlanket];

export function Floaties({ items }: { items: { x: string; y: string; size: number; kind: number; r?: number; delay?: number }[] }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {items.map((it, i) => {
        const Cmp = FLOATERS[it.kind % FLOATERS.length];
        return (
          <span
            key={i}
            className="absolute opacity-70"
            style={{ left: it.x, top: it.y, animation: `float ${7 + (i % 3) * 1.5}s ease-in-out ${it.delay ?? i * -1.3}s infinite`, ['--r' as string]: `${it.r ?? 0}deg` }}
          >
            <Cmp width={it.size} height={it.size} />
          </span>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Count-up number: animates once when it scrolls into view.
// ---------------------------------------------------------------------------

export function CountUp({ value, duration = 1.4, className }: { value: number; duration?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: '-40px' });
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(0);
  const started = useRef(false);
  const last = useRef(0);

  useEffect(() => {
    if (!inView) return;
    if (reduced) {
      setShown(value);
      return;
    }
    // First reveal counts up from zero; later data changes glide from the previous value.
    const from = started.current ? last.current : 0;
    started.current = true;
    const controls = animate(from, value, {
      duration: from === 0 ? duration : 0.6,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => {
        last.current = v;
        setShown(Math.round(v));
      },
    });
    return () => controls.stop();
  }, [inView, value, duration, reduced]);

  return (
    <span ref={ref} className={className}>
      {shown.toLocaleString()}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Spring button: lifts on hover, squashes on press, icon wiggles.
// ---------------------------------------------------------------------------

type Variant = 'primary' | 'secondary' | 'forest' | 'ghost' | 'danger';

export const Button = forwardRef<
  HTMLButtonElement,
  Omit<HTMLMotionProps<'button'>, 'children'> & {
    variant?: Variant;
    size?: 'sm' | 'md' | 'lg';
    icon?: ReactNode;
    iconAfter?: ReactNode;
    wiggle?: 'rotate' | 'nudge' | 'bounce';
    children?: ReactNode;
  }
>(function Button({ variant = 'primary', size = 'md', icon, iconAfter, wiggle = 'rotate', className = '', children, disabled, ...rest }, ref) {
  const iconVariants = {
    rest: { rotate: 0, x: 0, y: 0 },
    hover:
      wiggle === 'rotate'
        ? { rotate: [0, -14, 10, -6, 0], transition: { duration: 0.6 } }
        : wiggle === 'nudge'
          ? { x: [0, 4, 0], transition: { duration: 0.5, repeat: Infinity, repeatDelay: 0.3 } }
          : { y: [0, -4, 0], transition: { duration: 0.45 } },
  };
  const plain = variant === 'ghost' || variant === 'danger';
  const buttonVariants = {
    rest: { y: 0, scale: 1 },
    hover: plain ? { scale: 1.02 } : { y: -3, scale: 1.03 },
    tap: { y: plain ? 0 : 2, scale: 0.95 },
  };
  return (
    <motion.button
      ref={ref}
      type="button"
      className={`btn btn-${variant} ${size === 'sm' ? 'btn-sm' : size === 'lg' ? 'btn-lg' : ''} ${className}`}
      variants={buttonVariants}
      initial="rest"
      animate="rest"
      whileHover={disabled ? undefined : 'hover'}
      whileTap={disabled ? undefined : 'tap'}
      transition={{ type: 'spring', stiffness: 420, damping: 15 }}
      disabled={disabled}
      {...rest}
    >
      {icon && (
        <motion.span className="inline-flex" variants={iconVariants}>
          {icon}
        </motion.span>
      )}
      {children}
      {iconAfter && (
        <motion.span className="inline-flex" variants={iconVariants}>
          {iconAfter}
        </motion.span>
      )}
    </motion.button>
  );
});

// ---------------------------------------------------------------------------
// Reveal: fade-and-rise when a block first scrolls into view.
// ---------------------------------------------------------------------------

export function Reveal({ children, delay = 0, className, y = 24 }: { children: ReactNode; delay?: number; className?: string; y?: number }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.6, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}
