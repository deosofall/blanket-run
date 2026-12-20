import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, Clock, History, LayoutGrid, Map as MapIcon, MapPin, PackagePlus, PencilLine, Phone, Plus } from 'lucide-react';
import { lazy, Suspense, useMemo, useState } from 'react';
import { CONDITION_LABEL, kindLabel, type Bundle } from '../../shared/domain';
import { DonationBox } from '../components/illustrations';
import { BundleEditModal, PlaceModal } from '../components/adminModals';
import { AddBundleModal, ClaimModal } from '../components/modals';
import { Button, Reveal } from '../components/motion';
import { CardGridSkeleton, ConditionChip, EmptyState, FilterTabs, KindToken, LevelPill, ModalSlot, PageHeader, SearchBox, Skeleton, levelStyle } from '../components/ui';
import { LOW_STOCK_THRESHOLD, pointSummaries, type PointSummary, type StockLevel } from '../lib/derive';
import { timeAgo } from '../lib/format';
import { useApp } from '../state/AppContext';

const MapView = lazy(() => import('../components/MapView'));

export default function CollectionPoints() {
  const { snapshot, loading, canManageStock, canCoordinate } = useApp();
  const [registering, setRegistering] = useState(false);
  const all = useMemo(() => pointSummaries(snapshot), [snapshot]);
  const [q, setQ] = useState('');
  const [level, setLevel] = useState<'ALL' | StockLevel>('ALL');
  const [view, setView] = useState<'grid' | 'map'>('grid');
  const [donateTo, setDonateTo] = useState<string | null>(null);

  const shown = all
    .filter((p) => level === 'ALL' || p.level === level)
    .filter((p) => !q || `${p.point.name} ${p.point.address} ${p.point.neighborhood}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.total - a.total);
  const count = (l: StockLevel) => all.filter((p) => p.level === l).length;

  return (
    <div className="mx-auto max-w-7xl px-5">
      <PageHeader
        eyebrow="Collection points"
        title="Where donations are waiting"
        subtitle={`Every blanket and jacket that has been dropped off and counted. Stock below ${LOW_STOCK_THRESHOLD} pieces is flagged as running low.`}
        art={<DonationBox width={150} open />}
        actions={
          <>
            {canManageStock && <Button variant="primary" icon={<PackagePlus className="size-4" />} onClick={() => setDonateTo('')}>Donate Supplies</Button>}
            {canCoordinate && <Button variant="secondary" icon={<Plus className="size-4" />} onClick={() => setRegistering(true)}>Register collection point</Button>}
          </>
        }
      />

      <div className="mb-6 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <FilterTabs
          label="Stock level"
          value={level}
          onChange={setLevel}
          options={[
            { value: 'ALL', label: 'All', count: all.length },
            { value: 'WELL_STOCKED', label: 'Well stocked', count: count('WELL_STOCKED') },
            { value: 'RUNNING_LOW', label: 'Running low', count: count('RUNNING_LOW') },
            { value: 'EMPTY', label: 'Empty', count: count('EMPTY') },
          ]}
        />
        <div className="flex items-center gap-3">
          <SearchBox value={q} onChange={setQ} placeholder="Search by name or area" />
          <div className="flex rounded-full border border-line bg-white p-1" role="group" aria-label="View">
            {(['grid', 'map'] as const).map((v) => (
              <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={`grid size-10 place-items-center rounded-full transition-colors ${view === v ? 'bg-earth text-cream' : 'text-earth-soft hover:bg-cream'}`} aria-label={v === 'grid' ? 'Cards' : 'Map'}>
                {v === 'grid' ? <LayoutGrid className="size-4" /> : <MapIcon className="size-4" />}
              </button>
            ))}
          </div>
        </div>
      </div>

      {view === 'map' ? (
        <div className="card overflow-hidden p-2">
          <Suspense fallback={<Skeleton className="h-[560px]" />}>
            <MapView snapshot={snapshot} height={560} />
          </Suspense>
        </div>
      ) : loading ? (
        <CardGridSkeleton />
      ) : shown.length === 0 ? (
        <EmptyState art={<DonationBox width={120} />} title="No collection points match">Try another search or stock filter.</EmptyState>
      ) : (
        <div className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((p, i) => (
            <Reveal key={p.point.id} delay={(i % 3) * 0.06}>
              <PointCard summary={p} onDonate={canManageStock ? () => setDonateTo(p.point.id) : undefined} />
            </Reveal>
          ))}
        </div>
      )}

      <ModalSlot>
        {donateTo !== null && <AddBundleModal key="d" collectionPointId={donateTo || undefined} onClose={() => setDonateTo(null)} />}
        {registering && <PlaceModal key="p" kind="point" onClose={() => setRegistering(false)} />}
      </ModalSlot>
    </div>
  );
}

function PointCard({ summary, onDonate }: { summary: PointSummary; onDonate?: () => void }) {
  const { api, actor, run, canManageStock, snapshot } = useApp();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Bundle | null>(null);
  const opStatus = summary.point.status ?? 'OPEN';
  const history = snapshot.bundleEvents.filter((e) => e.collectionPointId === summary.point.id).slice(-6).reverse();
  const [hover, setHover] = useState(false);
  const [claiming, setClaiming] = useState<Bundle | null>(null);
  const { point, blankets, jackets, total, level, available, lastUpdate } = summary;
  const style = levelStyle(level);
  const fill = Math.min(100, (total / 80) * 100);

  return (
    <motion.article
      layout
      onHoverStart={() => setHover(true)}
      onHoverEnd={() => setHover(false)}
      whileHover={{ y: -6 }}
      transition={{ type: 'spring', stiffness: 300, damping: 22 }}
      className={`card overflow-hidden transition-[background-color,box-shadow] duration-300 hover:bg-ivory hover:shadow-[var(--shadow-lift)] ${level === 'EMPTY' ? 'opacity-90' : ''}`}
    >
      <div className={`h-2 ${style.bar}`} aria-hidden />
      <div className="p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="grid size-20 shrink-0 place-items-center rounded-2xl bg-mustard-soft">
            <DonationBox width={66} open={hover || open} item={available[0]?.kind ?? 'BLANKET'} />
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <LevelPill level={level} />
            {opStatus !== 'OPEN' && <span className="chip bg-earth text-cream">{opStatus === 'PAUSED' ? 'Paused' : 'Closed'}</span>}
          </div>
        </div>
        <h3 className="mt-4 text-xl font-extrabold">{point.name}</h3>
        <p className="mt-1 flex items-start gap-1.5 text-sm text-earth-soft"><MapPin className="mt-0.5 size-4 shrink-0" />{point.address}</p>

        <div className="mt-5 grid grid-cols-3 gap-2 text-center">
          <Stat value={blankets} label="Blankets" tint="bg-peach-soft" />
          <Stat value={jackets} label="Jackets" tint="bg-forest-soft" />
          <Stat value={total} label="Total" tint="bg-cream" />
        </div>
        <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-cream" role="img" aria-label={`${total} pieces in stock`}>
          <motion.div className={`h-full rounded-full ${style.bar}`} initial={{ width: 0 }} whileInView={{ width: `${fill}%` }} viewport={{ once: true }} transition={{ duration: 1, ease: 'easeOut' }} />
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
          {(Object.entries(summary.conditions) as [string, number][]).filter(([, n]) => n > 0).map(([c, n]) => (
            <span key={c} className="inline-flex items-center gap-1"><ConditionChip condition={c} /><span className="text-earth-soft">{n}</span></span>
          ))}
          {summary.pendingPickups.length > 0 && <span className="chip bg-peach-soft text-terracotta-800">{summary.pendingPickups.length} pickup{summary.pendingPickups.length > 1 ? 's' : ''} pending</span>}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-earth-soft">
          <span className="inline-flex items-center gap-1"><Clock className="size-3.5" />Updated {timeAgo(lastUpdate)}</span>
          <span>Open {point.hours}</span>
          <span className="inline-flex items-center gap-1"><Phone className="size-3.5" />{point.contact}</span>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setOpen((o) => !o)} aria-expanded={open} iconAfter={<ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} />}>
            {open ? 'Fold away' : `See ${available.length} bundle${available.length === 1 ? '' : 's'}`}
          </Button>
          {onDonate && <Button size="sm" variant="ghost" icon={<PackagePlus className="size-4" />} onClick={onDonate}>Log donation</Button>}
          {canManageStock && (
            <select
              aria-label={`Operating status of ${point.name}`}
              className="input !min-h-0 !w-auto !rounded-full !px-3 !py-1.5 text-sm"
              value={opStatus}
              onChange={(e) => run('Status updated', () => api.op('setPointStatus', actor, { collectionPointId: point.id, status: e.target.value }))}
            >
              <option value="OPEN">Open</option>
              <option value="PAUSED">Paused</option>
              <option value="CLOSED">Closed</option>
            </select>
          )}
        </div>
      </div>

      {/* Blanket unfold: the inventory opens downward like a blanket being shaken out */}
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="inv"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 200, damping: 26 }}
            className="overflow-hidden"
          >
            <motion.ul
              initial={{ scaleY: 0.4, rotateX: -50 }}
              animate={{ scaleY: 1, rotateX: 0 }}
              exit={{ scaleY: 0.5, rotateX: -40 }}
              transition={{ type: 'spring', stiffness: 220, damping: 18 }}
              style={{ transformOrigin: 'top', transformPerspective: 700 }}
              className="knit-bg grid gap-2 border-t border-line p-4"
            >
              {available.length === 0 && <li className="p-3 text-sm text-earth-soft">Nothing in stock right now.</li>}
              {available.map((b, i) => (
                <motion.li key={b.id} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * i }} className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-[var(--shadow-soft)]">
                  <KindToken kind={b.kind} size={40} />
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="font-display font-bold">{b.label}</div>
                    <div className="truncate text-earth-soft">{kindLabel(b.kind, b.fit, b.quantity)} · {CONDITION_LABEL[b.condition].toLowerCase()}{b.notes ? ` · ${b.notes}` : ''}</div>
                  </div>
                  {canManageStock && <button className="grid size-9 place-items-center rounded-full hover:bg-cream" aria-label={`Update ${b.label}`} onClick={() => setEditing(b)}><PencilLine className="size-4" /></button>}
                  <Button size="sm" variant="primary" onClick={() => setClaiming(b)}>Claim</Button>
                </motion.li>
              ))}
              {summary.unsuitable.map((b) => (
                <li key={b.id} className="flex items-center gap-3 rounded-2xl bg-white/70 p-3 opacity-80">
                  <KindToken kind={b.kind} size={40} />
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="font-display font-bold">{b.label}</div>
                    <div className="truncate text-earth-soft">{kindLabel(b.kind, b.fit, b.quantity)}{b.notes ? ` · ${b.notes}` : ''}</div>
                  </div>
                  <ConditionChip condition={b.condition} />
                  {canManageStock && <button className="grid size-9 place-items-center rounded-full hover:bg-cream" aria-label={`Update ${b.label}`} onClick={() => setEditing(b)}><PencilLine className="size-4" /></button>}
                </li>
              ))}
              {history.length > 0 && (
                <li className="mt-1 rounded-2xl bg-white/70 p-3 text-xs text-earth-soft">
                  <div className="mb-1 flex items-center gap-1 font-bold text-earth"><History className="size-3.5" />Inventory history</div>
                  {history.map((e) => (
                    <a key={e.id} href={`#/passport/${e.bundleId}`} className="block py-0.5 hover:underline">{e.bundleLabel}: {e.type.toLowerCase().replace(/_/g, ' ')} · {timeAgo(e.createdAt)}</a>
                  ))}
                </li>
              )}
            </motion.ul>
          </motion.div>
        )}
      </AnimatePresence>
      <ModalSlot>
        {claiming && <ClaimModal key="c" bundle={claiming} onClose={() => setClaiming(null)} />}
        {editing && <BundleEditModal key="e" bundle={editing} onClose={() => setEditing(null)} />}
      </ModalSlot>
    </motion.article>
  );
}

function Stat({ value, label, tint }: { value: number; label: string; tint: string }) {
  return (
    <div className={`rounded-2xl py-2.5 ${tint}`}>
      <div className="font-display text-2xl font-extrabold">{value}</div>
      <div className="text-xs text-earth-soft">{label}</div>
    </div>
  );
}
