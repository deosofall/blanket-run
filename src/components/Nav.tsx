import { AnimatePresence, motion } from 'framer-motion';
import { Bell, ChartNoAxesColumn, CheckCheck, ChevronDown, FlaskConical, House, Info, LayoutDashboard, LogOut, Menu, RotateCcw, Settings2, Sparkles, Truck, UserPlus, UserRound, Warehouse, X, HeartHandshake } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { roleOf, type Actor } from '../../shared/domain';
import { timeAgo } from '../lib/format';
import { buildNotifications, readIds, saveReadIds } from '../lib/notifications';
import { useSmartWarmth } from '../lib/smart';
import { go, href } from '../lib/router';
import { allAccounts, DEMO_PERSONAS } from '../personas';
import { useApp } from '../state/AppContext';
import { FoldedBlanket } from './illustrations';
import { Avatar } from './ui';

export const NAV = [
  { page: 'home', label: 'Home', icon: House },
  { page: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { page: 'ops', label: 'Smart Ops', short: 'Smart Ops', icon: Sparkles },
  { page: 'points', label: 'Collection Points', short: 'Points', icon: Warehouse },
  { page: 'shelters', label: 'Shelter Requests', short: 'Shelters', icon: HeartHandshake },
  { page: 'pickups', label: 'Volunteer Pickups', short: 'Pickups', icon: Truck },
  { page: 'about', label: 'About', icon: Info },
];

export const ROLE_LABEL = { ADMIN: 'Administrator', MANAGER: 'Collection Point Manager', VOLUNTEER: 'Volunteer' } as const;

export function Brand({ onDark = false }: { onDark?: boolean }) {
  return (
    <a href={href('')} className="group flex items-center gap-2.5" aria-label="Blanket Run home">
      <motion.span className="grid size-11 place-items-center rounded-2xl bg-peach-soft" whileHover={{ rotate: -8, scale: 1.06 }} transition={{ type: 'spring', stiffness: 400, damping: 12 }}>
        <FoldedBlanket width={32} />
      </motion.span>
      <span className={`font-display text-lg font-extrabold tracking-tight ${onDark ? 'text-cream' : 'text-earth'}`}>
        Blanket<span className="text-terracotta">Run</span>
      </span>
    </a>
  );
}

export function TopNav({ page }: { page: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [page]);
  return (
    <div className="sticky top-0 z-40 px-3 pt-3 sm:px-5">
      <nav className="mx-auto flex max-w-7xl items-center gap-3 rounded-[1.6rem] border border-line bg-ivory/85 px-3 py-2 shadow-[var(--shadow-soft)] backdrop-blur-md sm:px-4" aria-label="Main">
        <Brand />
        <ul className="ml-2 hidden flex-1 items-center justify-center gap-0.5 lg:flex xl:ml-4 xl:gap-1">
          {NAV.map((n) => (
            <li key={n.page}>
              <a
                href={href(n.page === 'home' ? '' : n.page)}
                aria-current={page === n.page ? 'page' : undefined}
                className={`relative block whitespace-nowrap rounded-full px-3 py-2 font-display text-[14px] font-bold transition-colors xl:px-4 ${page === n.page ? 'text-terracotta-700' : 'text-earth-soft hover:text-earth'}`}
              >
                {page === n.page && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-full bg-peach-soft" transition={{ type: 'spring', stiffness: 380, damping: 30 }} />}
                <span className="relative hidden xl:inline">{n.label}</span>
                <span className="relative xl:hidden">{n.short ?? n.label}</span>
              </a>
            </li>
          ))}
        </ul>
        <div className="ml-auto flex items-center gap-2 lg:ml-0">
          <Notifications />
          <ProfileMenu />
          <button className="grid size-11 place-items-center rounded-full border border-line bg-white lg:hidden" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Menu">
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </nav>
      <AnimatePresence>
        {open && (
          <motion.ul
            initial={{ opacity: 0, y: -10, scaleY: 0.9 }}
            animate={{ opacity: 1, y: 0, scaleY: 1 }}
            exit={{ opacity: 0, y: -10 }}
            style={{ transformOrigin: 'top' }}
            className="mx-auto mt-2 grid max-w-7xl gap-1 rounded-[1.6rem] border border-line bg-ivory p-3 shadow-[var(--shadow-lift)] lg:hidden"
          >
            {NAV.map((n) => (
              <li key={n.page}>
                <a href={href(n.page === 'home' ? '' : n.page)} className={`flex items-center gap-3 rounded-2xl px-4 py-3 font-display font-bold ${page === n.page ? 'bg-peach-soft text-terracotta-700' : 'text-earth'}`}>
                  <n.icon className="size-5" /> {n.label}
                </a>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Bottom bar on phones: big, thumb-friendly targets. */
export function BottomNav({ page }: { page: string }) {
  return (
    <nav className="fixed inset-x-3 bottom-3 z-40 rounded-[1.5rem] border border-line bg-ivory/95 p-1.5 shadow-[var(--shadow-lift)] backdrop-blur md:hidden" aria-label="Quick">
      <ul className="grid grid-cols-5">
        {NAV.filter((n) => n.page !== 'home' && n.page !== 'about').map((n) => (
          <li key={n.page}>
            <a href={href(n.page === 'home' ? '' : n.page)} aria-current={page === n.page ? 'page' : undefined} className={`flex flex-col items-center gap-0.5 rounded-2xl py-2 text-[11px] font-bold ${page === n.page ? 'bg-peach-soft text-terracotta-700' : 'text-earth-soft'}`}>
              <n.icon className="size-5" />
              {n.short ?? n.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function useClickAway(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const on = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', on);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', on);
      document.removeEventListener('keydown', key);
    };
  }, [open, close]);
  return ref;
}

function Dropdown({ open, children, className = '' }: { open: boolean; children: ReactNode; className?: string }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: -8, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 400, damping: 28 }}
          style={{ transformOrigin: 'top right' }}
          className={`absolute right-0 top-[calc(100%+10px)] z-50 rounded-[1.5rem] border border-line bg-ivory p-2 shadow-[var(--shadow-lift)] ${className}`}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Notifications() {
  const { snapshot, actor } = useApp();
  const smart = useSmartWarmth();
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState(() => readIds(actor.id));
  useEffect(() => setRead(readIds(actor.id)), [actor.id]);
  const ref = useClickAway(open, () => setOpen(false));
  const items = useMemo(() => buildNotifications(snapshot, actor, smart.intel, smart.radar), [snapshot, actor, smart.intel, smart.radar]);
  const unread = items.filter((n) => !read.has(n.id)).length;
  const mark = (ids: string[]) => {
    const next = new Set(read);
    ids.forEach((i) => next.add(i));
    saveReadIds(actor.id, next);
    setRead(next);
  };

  return (
    <div className="relative" ref={ref}>
      <motion.button
        onClick={() => setOpen((o) => !o)}
        whileHover={{ rotate: [0, -12, 10, -6, 0] }}
        transition={{ duration: 0.5 }}
        className="relative grid size-11 place-items-center rounded-full border border-line bg-white text-earth"
        aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
        aria-expanded={open}
      >
        <Bell className="size-5" />
        {unread > 0 && (
          <motion.span key={unread} initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full border-2 border-white bg-mustard px-1 text-[11px] font-extrabold text-earth">
            {unread > 9 ? '9+' : unread}
          </motion.span>
        )}
      </motion.button>
      <Dropdown open={open} className="w-[min(380px,calc(100vw-2rem))]">
        <div className="flex items-center justify-between px-3 pb-2 pt-2">
          <span className="font-display font-extrabold">Notifications</span>
          {unread > 0 && (
            <button className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-bold text-terracotta-700 hover:bg-cream" onClick={() => mark(items.map((n) => n.id))}>
              <CheckCheck className="size-3.5" /> Mark all read
            </button>
          )}
        </div>
        <ul className="max-h-[26rem] overflow-y-auto">
          {items.map((n) => {
            const isRead = read.has(n.id);
            return (
              <li key={n.id}>
                <a
                  href={href(n.link)}
                  onClick={() => {
                    mark([n.id]);
                    setOpen(false);
                  }}
                  className={`flex gap-3 rounded-2xl px-3 py-2.5 text-sm hover:bg-cream ${isRead ? 'opacity-70' : ''}`}
                >
                  <span className={`mt-1.5 size-2 shrink-0 rounded-full ${isRead ? 'bg-line' : n.tone === 'act' ? 'bg-terracotta' : n.tone === 'good' ? 'bg-forest' : 'bg-mustard'}`} />
                  <span className="min-w-0">
                    <span className={`block ${isRead ? 'font-medium' : 'font-bold'} text-earth`}>{n.title}</span>
                    <span className="line-clamp-2 block text-earth-soft">{n.body}</span>
                    <span className="block text-xs text-earth-faint">{timeAgo(n.at)}</span>
                  </span>
                </a>
              </li>
            );
          })}
          {items.length === 0 && <li className="px-3 py-4 text-sm text-earth-soft">All quiet for now.</li>}
        </ul>
      </Dropdown>
    </div>
  );
}

function ProfileMenu() {
  const { actor, switchPersona, signOut, api, run, canCoordinate } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useClickAway(open, () => setOpen(false));
  const role = roleOf(actor);
  const accounts = useMemo(() => (open ? allAccounts() : []), [open]);

  const pick = (a: Actor) => {
    switchPersona?.(a);
    setOpen(false);
  };

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 rounded-full border border-line bg-white py-1 pl-1 pr-2.5 sm:pr-3" aria-expanded={open} aria-label={`Account: ${actor.name}`}>
        <Avatar name={actor.name} size={36} />
        <span className="hidden text-left leading-tight sm:block lg:hidden xl:block">
          <span className="block font-display text-sm font-bold">{actor.name}</span>
          <span className="block text-[11px] text-earth-soft">{ROLE_LABEL[role]}</span>
        </span>
        <ChevronDown className={`size-4 text-earth-soft transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <Dropdown open={open} className="w-72">
        <div className="flex items-center gap-3 rounded-2xl bg-cream p-3">
          <Avatar name={actor.name} size={44} />
          <div>
            <div className="font-display font-extrabold">{actor.name}</div>
            <div className="text-xs text-earth-soft">{ROLE_LABEL[role]}</div>
          </div>
        </div>
        {switchPersona && (
          <>
            <div className="px-3 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider text-earth-faint">Switch demo account</div>
            <ul>
              {accounts.map((a) => (
                <li key={a.id}>
                  <button onClick={() => pick(a)} className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-sm hover:bg-cream ${a.id === actor.id ? 'bg-peach-soft' : ''}`}>
                    <Avatar name={a.name} size={28} />
                    <span className="flex-1">
                      <span className="block font-semibold">{a.name}</span>
                      <span className="block text-xs text-earth-soft">{ROLE_LABEL[roleOf(a)]}{DEMO_PERSONAS.some((p) => p.id === a.id) ? '' : ' · registered'}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="mt-2 grid gap-1 border-t border-line pt-2">
          <MenuItem icon={<UserRound className="size-4" />} onClick={() => { setOpen(false); go('profile'); }}>My profile and availability</MenuItem>
          <MenuItem icon={<ChartNoAxesColumn className="size-4" />} onClick={() => { setOpen(false); go('impact'); }}>Impact dashboard</MenuItem>
          {canCoordinate && <MenuItem icon={<Settings2 className="size-4" />} onClick={() => { setOpen(false); go('settings'); }}>Settings and audit trail</MenuItem>}
          {switchPersona && (
            <MenuItem icon={<UserPlus className="size-4" />} onClick={() => { setOpen(false); go('join'); }}>Register a new volunteer</MenuItem>
          )}
          <MenuItem icon={<FlaskConical className="size-4" />} onClick={() => { setOpen(false); go('lab'); }}>Safety lab (race demo)</MenuItem>
          {canCoordinate && (
            <MenuItem
              icon={<RotateCcw className="size-4" />}
              onClick={() => {
                setOpen(false);
                void run('Demo city reset', () => api.seedDemoData(actor, { reset: true }));
              }}
            >
              Reset demo data
            </MenuItem>
          )}
          {signOut && <MenuItem icon={<LogOut className="size-4" />} onClick={signOut}>Sign out</MenuItem>}
        </div>
      </Dropdown>
    </div>
  );
}

function MenuItem({ icon, children, onClick }: { icon: ReactNode; children: ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-semibold text-earth hover:bg-cream">
      {icon} {children}
    </button>
  );
}
