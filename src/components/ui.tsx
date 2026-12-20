import { AnimatePresence, motion } from 'framer-motion';
import { CircleCheck as CheckCircle2, CircleX as XCircle, Info, Search, TriangleExclamationPoint as AlertTriangle, X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { ItemKind, Urgency } from '../../shared/domain';
import type { Fulfilment, PickupStage, StockLevel } from '../lib/derive';
import { useApp } from '../state/AppContext';
import { FoldedBlanket, PuffyJacket } from './illustrations';

// ---------------------------------------------------------------------------
// Badges
// ---------------------------------------------------------------------------

const PRIORITY: Record<Urgency, { label: string; cls: string }> = {
  CRITICAL: { label: 'Critical', cls: 'bg-terracotta-600 text-[#fff9f2] animate-pulse-ring' },
  HIGH: { label: 'High', cls: 'bg-peach text-terracotta-800' },
  MEDIUM: { label: 'Medium', cls: 'bg-mustard-soft text-earth' },
  LOW: { label: 'Low', cls: 'bg-cream text-earth-soft' },
};

export function PriorityBadge({ urgency }: { urgency: Urgency | null }) {
  if (!urgency) return <span className="chip bg-forest-soft text-forest">No open need</span>;
  const p = PRIORITY[urgency];
  return (
    <span className={`chip ${p.cls}`}>
      <span className="size-1.5 rounded-full bg-current opacity-80" />
      {p.label} priority
    </span>
  );
}

const STAGE: Record<PickupStage, { label: string; cls: string }> = {
  AVAILABLE: { label: 'Available', cls: 'bg-mustard-soft text-earth' },
  CLAIMED: { label: 'Claimed', cls: 'bg-peach-soft text-terracotta-800' },
  PICKUP_CONFIRMED: { label: 'Pickup confirmed', cls: 'bg-[#e9e1f0] text-[#4a3a5e]' },
  IN_TRANSIT: { label: 'In transit', cls: 'bg-[#dfe9f0] text-[#2c4a5e]' },
  DELIVERED: { label: 'Delivered', cls: 'bg-forest-soft text-forest' },
  HANDOVER_REQUESTED: { label: 'Handover requested', cls: 'bg-mustard text-earth' },
  UNSUITABLE: { label: 'Not dispatchable', cls: 'bg-cream text-earth-soft line-through' },
};

export function StagePill({ stage }: { stage: PickupStage }) {
  const s = STAGE[stage];
  return <span className={`chip ${s.cls}`}>{s.label}</span>;
}

const LEVEL: Record<StockLevel, { label: string; cls: string; bar: string }> = {
  WELL_STOCKED: { label: 'Well stocked', cls: 'bg-forest-soft text-forest', bar: 'bg-forest' },
  RUNNING_LOW: { label: 'Running low', cls: 'bg-mustard-soft text-earth', bar: 'bg-mustard' },
  EMPTY: { label: 'Empty', cls: 'bg-peach-soft text-terracotta-800', bar: 'bg-terracotta' },
};
export const levelStyle = (l: StockLevel) => LEVEL[l];

export function LevelPill({ level }: { level: StockLevel }) {
  return <span className={`chip ${LEVEL[level].cls}`}>{LEVEL[level].label}</span>;
}

const FULFIL: Record<Fulfilment, { label: string; cls: string }> = {
  AWAITING: { label: 'Awaiting donations', cls: 'bg-peach-soft text-terracotta-800' },
  PARTIAL: { label: 'Partly covered', cls: 'bg-mustard-soft text-earth' },
  ON_THE_WAY: { label: 'Fully covered, on the way', cls: 'bg-[#dfe9f0] text-[#2c4a5e]' },
  FULFILLED: { label: 'Fulfilled', cls: 'bg-forest-soft text-forest' },
  NO_REQUESTS: { label: 'No open requests', cls: 'bg-cream text-earth-soft' },
};

export function FulfilPill({ status }: { status: Fulfilment }) {
  return <span className={`chip ${FULFIL[status].cls}`}>{FULFIL[status].label}</span>;
}

const CONDITION_STYLE: Record<string, string> = {
  NEW: 'bg-forest-soft text-forest',
  GENTLY_USED: 'bg-mustard-soft text-earth',
  NEEDS_CLEANING: 'bg-[#e6eef3] text-[#2c4a5e]',
  DAMAGED: 'bg-peach text-terracotta-800',
};
export function ConditionChip({ condition }: { condition: string }) {
  const label = { NEW: 'New', GENTLY_USED: 'Gently used', NEEDS_CLEANING: 'Needs cleaning', DAMAGED: 'Damaged / unsuitable' }[condition] ?? condition;
  return <span className={`chip ${CONDITION_STYLE[condition] ?? 'bg-cream'}`}>{label}</span>;
}

export function KindToken({ kind, size = 40 }: { kind: ItemKind; size?: number }) {
  return (
    <span className={`inline-grid shrink-0 place-items-center rounded-2xl ${kind === 'BLANKET' ? 'bg-peach-soft' : 'bg-forest-soft'}`} style={{ width: size, height: size }}>
      {kind === 'BLANKET' ? <FoldedBlanket width={size * 0.72} /> : <PuffyJacket width={size * 0.62} />}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Avatar: warm initials, colour picked from the name
// ---------------------------------------------------------------------------

const AVATAR_BG = ['#D97745', '#315B4C', '#D6A84B', '#B65A2C', '#6F5A4D'];
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const hue = [...name].reduce((h, c) => h + c.charCodeAt(0), 0) % AVATAR_BG.length;
  const initials = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return (
    <span
      className="inline-grid shrink-0 place-items-center rounded-full border-2 border-white font-display font-bold text-[#fff9f2] shadow-[0_2px_6px_rgb(73_56_47/0.2)]"
      style={{ width: size, height: size, background: AVATAR_BG[hue], fontSize: size * 0.38 }}
      aria-hidden
    >
      {initials}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Page header with an optional illustration
// ---------------------------------------------------------------------------

export function PageHeader({ eyebrow, title, subtitle, actions, art }: { eyebrow?: string; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; art?: ReactNode }) {
  return (
    <header className="relative mb-8 flex flex-col gap-6 overflow-hidden rounded-[2.25rem] border border-line bg-cream px-6 py-8 sm:px-10 md:flex-row md:items-center">
      <div className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-peach-soft" aria-hidden />
      <div className="pointer-events-none absolute -bottom-24 right-40 size-44 rounded-full bg-mustard-soft/70" aria-hidden />
      <div className="relative flex-1">
        {eyebrow && <span className="eyebrow mb-3">{eyebrow}</span>}
        <h1 className="text-3xl font-extrabold sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-[15.5px] leading-relaxed text-earth-soft">{subtitle}</p>}
        {actions && <div className="mt-5 flex flex-wrap gap-3">{actions}</div>}
      </div>
      {art && <div className="relative hidden shrink-0 md:block">{art}</div>}
    </header>
  );
}

export function SectionTitle({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-xl font-extrabold">{title}</h2>
        {subtitle && <p className="mt-0.5 text-sm text-earth-soft">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Filter tabs with a sliding pill
// ---------------------------------------------------------------------------

export function FilterTabs<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number }[]; label: string }) {
  const id = useId();
  return (
    <div role="tablist" aria-label={label} className="inline-flex max-w-full gap-1 self-start overflow-x-auto rounded-full [scrollbar-width:none] border border-line bg-white p-1.5 shadow-[var(--shadow-soft)]">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={`relative shrink-0 whitespace-nowrap rounded-full px-4 py-2 font-display text-sm font-bold transition-colors ${active ? 'text-[#fff9f2]' : 'text-earth-soft hover:text-earth'}`}
          >
            {active && <motion.span layoutId={`tab-${id}`} className="absolute inset-0 rounded-full bg-earth" transition={{ type: 'spring', stiffness: 380, damping: 30 }} />}
            <span className="relative">
              {o.label}
              {o.count !== undefined && <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[11px] ${active ? 'bg-white/20' : 'bg-cream'}`}>{o.count}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="relative block w-full sm:w-72">
      <span className="sr-only">{placeholder}</span>
      <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-earth-faint" />
      <input className="input !rounded-full !bg-white pl-10" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} type="search" />
    </label>
  );
}

// ---------------------------------------------------------------------------
// Progress bar (delivered | on the way | still needed)
// ---------------------------------------------------------------------------

export function NeedBar({ requested, fulfilled, pledged, className = '' }: { requested: number; fulfilled: number; pledged: number; className?: string }) {
  const total = Math.max(requested, fulfilled + pledged, 1);
  return (
    <div className={`flex h-3 w-full overflow-hidden rounded-full bg-cream ${className}`} role="img" aria-label={`${fulfilled} delivered, ${pledged} on the way, of ${requested} requested`}>
      <motion.div className="h-full bg-forest" initial={{ width: 0 }} whileInView={{ width: `${(fulfilled / total) * 100}%` }} viewport={{ once: true }} transition={{ duration: 0.9, ease: 'easeOut' }} />
      <motion.div
        className="h-full bg-mustard"
        style={{ backgroundImage: 'repeating-linear-gradient(45deg, rgb(255 255 255 / 0.35) 0 4px, transparent 4px 8px)' }}
        initial={{ width: 0 }}
        whileInView={{ width: `${(pledged / total) * 100}%` }}
        viewport={{ once: true }}
        transition={{ duration: 0.9, delay: 0.15, ease: 'easeOut' }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Empty state with an illustration
// ---------------------------------------------------------------------------

export function EmptyState({ art, title, children }: { art: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-[2rem] border-2 border-dashed border-line bg-white/70 px-6 py-12 text-center">
      <motion.div initial={{ scale: 0.8, rotate: -6, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 200, damping: 14 }}>
        {art}
      </motion.div>
      <h3 className="mt-4 text-lg font-extrabold">{title}</h3>
      {children && <div className="mt-1 max-w-md text-sm text-earth-soft">{children}</div>}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden />;
}

export function CardGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="h-56 !rounded-[1.75rem]" />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Modal: unfolds like a blanket (scaleY from the top, then settles)
// ---------------------------------------------------------------------------

export function Modal({ title, subtitle, onClose, children, wide, art }: { title: string; subtitle?: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean; art?: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [onClose]);

  // Portal to <body> so a transformed (hovering) card can never trap the fixed overlay.
  return createPortal(
    <motion.div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="absolute inset-0 bg-earth/40 backdrop-blur-[3px]" onClick={onClose} aria-hidden />
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`relative max-h-[92vh] w-full overflow-y-auto rounded-t-[2rem] border border-line bg-ivory p-6 shadow-[var(--shadow-lift)] outline-none sm:rounded-[2rem] sm:p-8 ${wide ? 'sm:max-w-3xl' : 'sm:max-w-xl'}`}
        style={{ transformOrigin: 'top center' }}
        initial={{ scaleY: 0.55, scaleX: 0.92, opacity: 0, y: -20 }}
        animate={{ scaleY: 1, scaleX: 1, opacity: 1, y: 0 }}
        exit={{ scaleY: 0.7, opacity: 0, y: 20 }}
        transition={{ type: 'spring', stiffness: 260, damping: 24 }}
      >
        <div className="mb-5 flex items-start gap-4">
          {art}
          <div className="flex-1">
            <h2 id={titleId} className="text-2xl font-extrabold">{title}</h2>
            {subtitle && <p className="mt-1 text-sm text-earth-soft">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="grid size-10 place-items-center rounded-full bg-cream text-earth transition hover:rotate-90 hover:bg-peach-soft" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        {children}
      </motion.div>
    </motion.div>,
    document.body,
  );
}

/** Wrap conditionally rendered modals so they animate out. */
export function ModalSlot({ children }: { children: ReactNode }) {
  return <AnimatePresence>{children}</AnimatePresence>;
}

// ---------------------------------------------------------------------------
// Form field with validation message
// ---------------------------------------------------------------------------

export function Field({ label, error, hint, children, className = '' }: { label: string; error?: string | null; hint?: string; children: (props: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => ReactNode; className?: string }) {
  const id = useId();
  const msgId = `${id}-msg`;
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': !!error, 'aria-describedby': error || hint ? msgId : undefined })}
      <AnimatePresence initial={false}>
        {error ? (
          <motion.span key="e" id={msgId} role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="text-[13px] font-medium text-terracotta-700">
            {error}
          </motion.span>
        ) : hint ? (
          <span id={msgId} className="text-[13px] font-normal text-earth-soft">{hint}</span>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export function Callout({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'ok'; children: ReactNode }) {
  const cls = tone === 'warn' ? 'bg-peach-soft border-peach text-terracotta-800' : tone === 'ok' ? 'bg-forest-soft border-forest/20 text-forest' : 'bg-mustard-soft/60 border-mustard/30 text-earth';
  const Icon = tone === 'warn' ? AlertTriangle : tone === 'ok' ? CheckCircle2 : Info;
  return (
    <div className={`flex gap-3 rounded-2xl border px-4 py-3 text-sm ${cls}`}>
      <Icon className="mt-0.5 size-4 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------

export function Toasts() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="pointer-events-none fixed bottom-24 right-4 z-[60] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-3 md:bottom-6" aria-live="polite">
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const Icon = t.tone === 'success' ? CheckCircle2 : t.tone === 'warning' ? AlertTriangle : t.tone === 'error' ? XCircle : Info;
          const ring = t.tone === 'success' ? 'text-forest bg-forest-soft' : t.tone === 'warning' ? 'text-terracotta-700 bg-peach-soft' : t.tone === 'error' ? 'text-terracotta-800 bg-peach' : 'text-earth bg-mustard-soft';
          return (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, x: 60, scale: 0.9 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 60, scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 360, damping: 26 }}
              className="pointer-events-auto flex gap-3 rounded-3xl border border-line bg-white p-4 shadow-[var(--shadow-lift)]"
              role={t.tone === 'error' ? 'alert' : 'status'}
            >
              <span className={`grid size-9 shrink-0 place-items-center rounded-full ${ring}`}>
                <Icon className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-display font-bold">{t.title}</div>
                <div className="text-sm text-earth-soft">{t.message}</div>
              </div>
              <button onClick={() => dismissToast(t.id)} className="self-start rounded-full p-1 text-earth-faint hover:bg-cream hover:text-earth" aria-label="Dismiss">
                <X className="size-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
