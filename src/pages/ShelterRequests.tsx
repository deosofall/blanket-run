import { AnimatePresence, motion } from 'framer-motion';
import { BedDouble, Calendar, ChevronDown, ClipboardCheck, HeartHandshake, MapPin, PackageCheck, Pencil, Phone, Plus, TriangleExclamationPoint } from 'lucide-react';
import { useMemo, useState } from 'react';
import { URGENCY_WEIGHT, kindLabel, remainingOf, type ShelterNeed, type Urgency } from '../../shared/domain';
import { ShelterHouse } from '../components/illustrations';
import { PlaceModal, ReceiptModal, VerifyShelterModal } from '../components/adminModals';
import { CreateNeedModal, FindBundleModal, NeedEditor } from '../components/modals';
import { useSmartWarmth } from '../lib/smart';
import { LEVEL_STYLE } from './Intelligence';
import { Button, Reveal } from '../components/motion';
import { CardGridSkeleton, EmptyState, FilterTabs, FulfilPill, KindToken, ModalSlot, NeedBar, PageHeader, PriorityBadge, SearchBox } from '../components/ui';
import { shelterSummaries, type ShelterSummary } from '../lib/derive';
import { timeAgo } from '../lib/format';
import { useApp } from '../state/AppContext';

type Filter = 'ALL' | 'URGENT' | 'OPEN' | 'DONE';

export default function ShelterRequests() {
  const { snapshot, loading, canCoordinate } = useApp();
  const all = useMemo(() => shelterSummaries(snapshot), [snapshot]);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [kind, setKind] = useState<'ANY' | 'BLANKET' | 'JACKET'>('ANY');
  const [q, setQ] = useState('');
  const [posting, setPosting] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);

  const isUrgent = (s: ShelterSummary) => s.priority === 'CRITICAL' || s.priority === 'HIGH';
  const isOpen = (s: ShelterSummary) => s.status === 'AWAITING' || s.status === 'PARTIAL';
  const shown = all
    .filter((s) => (filter === 'URGENT' ? isUrgent(s) : filter === 'OPEN' ? isOpen(s) : filter === 'DONE' ? !isOpen(s) : true))
    .filter((s) => kind === 'ANY' || (kind === 'BLANKET' ? s.blanketsStill > 0 : s.jacketsStill > 0))
    .filter((s) => !q || `${s.shelter.name} ${s.shelter.address}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (b.priority ? URGENCY_WEIGHT[b.priority] : 0) - (a.priority ? URGENCY_WEIGHT[a.priority] : 0) || b.requested - a.requested);

  return (
    <div className="mx-auto max-w-7xl px-5">
      <PageHeader
        eyebrow="Shelter requests"
        title="Who needs a little extra warmth"
        subtitle="What each shelter has asked for, how much is already on the way, and what is still missing. Urgent requests are marked in terracotta."
        art={<ShelterHouse width={150} />}
        actions={
          canCoordinate && (
            <>
              <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setPosting('')}>Post a request</Button>
              <Button variant="secondary" icon={<Plus className="size-4" />} onClick={() => setRegistering(true)}>Register shelter</Button>
            </>
          )
        }
      />

      <div className="mb-6 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <FilterTabs
          label="Request status"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'ALL', label: 'All shelters', count: all.length },
            { value: 'URGENT', label: 'Urgent', count: all.filter(isUrgent).length },
            { value: 'OPEN', label: 'Still needed', count: all.filter(isOpen).length },
            { value: 'DONE', label: 'Covered', count: all.filter((s) => !isOpen(s)).length },
          ]}
        />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="sr-only" htmlFor="kind-filter">Item</label>
          <select id="kind-filter" className="input !w-auto !rounded-full !bg-white" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="ANY">Blankets and jackets</option>
            <option value="BLANKET">Needs blankets</option>
            <option value="JACKET">Needs jackets</option>
          </select>
          <SearchBox value={q} onChange={setQ} placeholder="Search shelters" />
        </div>
      </div>

      {loading ? (
        <CardGridSkeleton />
      ) : shown.length === 0 ? (
        <EmptyState art={<ShelterHouse width={120} />} title="No shelters match">Try another filter.</EmptyState>
      ) : (
        <div className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((s, i) => (
            <Reveal key={s.shelter.id} delay={(i % 3) * 0.06}>
              <ShelterCard summary={s} onPost={canCoordinate ? () => setPosting(s.shelter.id) : undefined} />
            </Reveal>
          ))}
        </div>
      )}
      <ModalSlot>
        {posting !== null && <CreateNeedModal key="n" shelterId={posting || undefined} onClose={() => setPosting(null)} />}
        {registering && <PlaceModal key="s" kind="shelter" onClose={() => setRegistering(false)} />}
      </ModalSlot>
    </div>
  );
}

const ACCENT: Record<Urgency, string> = { CRITICAL: 'bg-terracotta-600', HIGH: 'bg-terracotta', MEDIUM: 'bg-mustard', LOW: 'bg-earth-faint' };

function ShelterCard({ summary, onPost }: { summary: ShelterSummary; onPost?: () => void }) {
  const { canCoordinate } = useApp();
  const { scoreOf } = useSmartWarmth();
  const score = scoreOf.get(summary.shelter.id);
  const [verifying, setVerifying] = useState(false);
  const [receipt, setReceipt] = useState(false);
  const [open, setOpen] = useState(summary.priority === 'CRITICAL');
  const [filling, setFilling] = useState<ShelterNeed | null>(null);
  const [editing, setEditing] = useState<ShelterNeed | null>(null);
  const { shelter, priority } = summary;
  const critical = priority === 'CRITICAL';

  return (
    <motion.article
      layout
      whileHover={{ y: -6 }}
      transition={{ type: 'spring', stiffness: 300, damping: 22 }}
      className={`card overflow-hidden hover:shadow-[var(--shadow-lift)] ${critical ? 'border-2 border-terracotta/70 bg-[#fffaf6]' : ''}`}
    >
      <div className={`h-2 ${priority ? ACCENT[priority] : 'bg-forest'}`} aria-hidden />
      <div className="p-6">
        <div className="flex items-start justify-between gap-3">
          <motion.div className={`relative grid size-20 shrink-0 place-items-center rounded-2xl ${critical ? 'bg-peach' : 'bg-peach-soft'}`} whileHover={{ rotate: -5, scale: 1.05 }}>
            <ShelterHouse width={62} />
            {summary.hasAlert && <span className="absolute -right-1 -top-1 grid size-6 place-items-center rounded-full bg-mustard text-earth" title="A volunteer was rerouted"><TriangleExclamationPoint className="size-3.5" /></span>}
          </motion.div>
          <div className="flex flex-col items-end gap-1.5">
            <PriorityBadge urgency={priority} />
            <FulfilPill status={summary.status} />
            {score && (
              <a href="#/intelligence" className={`chip ${LEVEL_STYLE[score.level].chip}`} title="Warmth Priority Score: open the Intelligence Engine for the explanation">
                Warmth {score.score}/100{score.needsVerification ? ' · verify' : ''}
              </a>
            )}
          </div>
        </div>
        <h3 className="mt-4 text-xl font-extrabold">{shelter.name}</h3>
        <p className="mt-1 flex items-start gap-1.5 text-sm text-earth-soft"><MapPin className="mt-0.5 size-4 shrink-0" />{shelter.address}</p>

        <div className="mt-5 grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-peach-soft p-3">
            <div className="text-xs text-earth-soft">Blankets requested</div>
            <div className="font-display text-2xl font-extrabold">{summary.blanketsRequested}</div>
            <div className="text-xs text-earth-soft">{summary.blanketsStill} still needed</div>
          </div>
          <div className="rounded-2xl bg-forest-soft p-3">
            <div className="text-xs text-earth-soft">Jackets requested</div>
            <div className="font-display text-2xl font-extrabold">{summary.jacketsRequested}</div>
            <div className="text-xs text-earth-soft">{summary.jacketsStill} still needed</div>
          </div>
        </div>

        <div className="mt-4">
          <div className="mb-1.5 flex justify-between text-xs font-semibold text-earth-soft">
            <span>{summary.fulfilled} delivered · {summary.pledged} on the way</span>
            <span>{Math.min(100, summary.pct)}% covered</span>
          </div>
          <NeedBar requested={summary.requested} fulfilled={summary.fulfilled} pledged={summary.pledged} />
        </div>

        <p className="mt-3 text-xs text-earth-soft">
          On hand: <strong className="text-earth">{shelter.currentBlankets ?? '?'}</strong> blankets · <strong className="text-earth">{shelter.currentJackets ?? '?'}</strong> jackets
          {shelter.inventoryVerifiedAt ? ` (verified ${timeAgo(shelter.inventoryVerifiedAt)})` : ' (never verified)'}
        </p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-earth-soft">
          {summary.requestDate && <span className="inline-flex items-center gap-1"><Calendar className="size-3.5" />Requested {timeAgo(summary.requestDate)}</span>}
          <span className="inline-flex items-center gap-1"><BedDouble className="size-3.5" />{shelter.beds} beds</span>
          <span className="inline-flex items-center gap-1"><Phone className="size-3.5" />{shelter.contact}</span>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setOpen((o) => !o)} aria-expanded={open} iconAfter={<ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} />}>
            {open ? 'Hide requests' : `${summary.open.length} open request${summary.open.length === 1 ? '' : 's'}`}
          </Button>
          {onPost && <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={onPost}>New request</Button>}
          {canCoordinate && <Button size="sm" variant="ghost" icon={<ClipboardCheck className="size-4" />} onClick={() => setVerifying(true)}>Verify stock</Button>}
          {canCoordinate && <Button size="sm" variant="ghost" icon={<PackageCheck className="size-4" />} onClick={() => setReceipt(true)}>Received elsewhere</Button>}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.ul
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 200, damping: 26 }}
            className="knit-bg grid gap-2 overflow-hidden border-t border-line px-4"
          >
            <li className="h-2" aria-hidden />
            {summary.needs.length === 0 && <li className="p-3 text-sm text-earth-soft">No requests yet.</li>}
            {summary.needs.map((n) => {
              const left = remainingOf(n);
              const done = n.status !== 'OPEN';
              return (
                <li key={n.id} className={`rounded-2xl bg-white p-3 shadow-[var(--shadow-soft)] ${done ? 'opacity-70' : ''}`}>
                  <div className="flex items-center gap-3">
                    <KindToken kind={n.kind} size={38} />
                    <div className="min-w-0 flex-1 text-sm">
                      <div className="font-display font-bold">{n.requested} {kindLabel(n.kind, n.fit)}</div>
                      <div className="text-earth-soft">{done ? (n.status === 'FILLED' ? 'Filled' : 'Cancelled') : left > 0 ? `${left} still needed` : 'Covered, deliveries on the way'}</div>
                    </div>
                    {!done && <PriorityBadge urgency={n.urgency} />}
                  </div>
                  {n.note && <p className="mt-2 text-sm italic text-earth-soft">“{n.note}”</p>}
                  {!done && <NeedBar requested={n.requested} fulfilled={n.fulfilled} pledged={n.pledged} className="mt-2.5 !h-2" />}
                  {!done && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {left > 0 && <Button size="sm" variant="primary" icon={<HeartHandshake className="size-4" />} onClick={() => setFilling(n)}>Send supplies</Button>}
                      {canCoordinate && <Button size="sm" variant="ghost" icon={<Pencil className="size-4" />} onClick={() => setEditing(n)}>Update</Button>}
                    </div>
                  )}
                </li>
              );
            })}
            <li className="h-2" aria-hidden />
          </motion.ul>
        )}
      </AnimatePresence>
      <ModalSlot>
        {filling && <FindBundleModal key="f" need={filling} onClose={() => setFilling(null)} />}
        {editing && <NeedEditor key="e" need={editing} onClose={() => setEditing(null)} />}
        {verifying && <VerifyShelterModal key="v" shelter={shelter} onClose={() => setVerifying(false)} />}
        {receipt && <ReceiptModal key="r" shelter={shelter} onClose={() => setReceipt(false)} />}
      </ModalSlot>
    </motion.article>
  );
}
