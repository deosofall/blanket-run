import { motion } from 'framer-motion';
import { ArrowRight, HandHeart, MapPin, Navigation } from 'lucide-react';
import { useMemo, useState } from 'react';
import { URGENCY_WEIGHT, kindLabel, type Bundle } from '../../shared/domain';
import { DeliveryVan, DonationBox, Volunteer } from '../components/illustrations';
import { ClaimModal } from '../components/modals';
import { Button, Reveal } from '../components/motion';
import { Avatar, CardGridSkeleton, EmptyState, FilterTabs, KindToken, ModalSlot, PageHeader, PriorityBadge, SearchBox, StagePill } from '../components/ui';
import { pickupList, type Pickup } from '../lib/derive';
import { timeAgo } from '../lib/format';
import { go, href } from '../lib/router';
import { useApp } from '../state/AppContext';

type Tab = 'available' | 'mine' | 'progress' | 'handover' | 'completed' | 'cancelled';

export default function Pickups() {
  const { snapshot, loading, actor } = useApp();
  const all = useMemo(() => pickupList(snapshot), [snapshot]);
  const [tab, setTab] = useState<Tab>('available');
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'ANY' | 'BLANKET' | 'JACKET'>('ANY');
  const [claiming, setClaiming] = useState<Bundle | null>(null);

  const inTab: Record<Tab, (p: Pickup) => boolean> = {
    available: (p) => p.stage === 'AVAILABLE',
    mine: (p) => p.claim?.volunteerId === actor.id,
    progress: (p) => p.stage === 'CLAIMED' || p.stage === 'PICKUP_CONFIRMED' || p.stage === 'IN_TRANSIT' || p.stage === 'HANDOVER_REQUESTED',
    handover: (p) => p.stage === 'HANDOVER_REQUESTED',
    completed: (p) => p.stage === 'DELIVERED',
    cancelled: () => false,
  };
  const cancelled = snapshot.claims.filter((c) => c.status === 'RELEASED' || c.status === 'EXPIRED').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const shown = all
    .filter(inTab[tab])
    .filter((p) => kind === 'ANY' || p.bundle.kind === kind)
    .filter((p) => !q || `${p.code} ${p.point?.name} ${p.shelter?.name} ${p.volunteerName ?? ''}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) =>
      tab === 'available'
        ? (b.priority ? URGENCY_WEIGHT[b.priority] : 0) - (a.priority ? URGENCY_WEIGHT[a.priority] : 0) || (b.suggestion?.score ?? -99) - (a.suggestion?.score ?? -99)
        : b.updatedAt.localeCompare(a.updatedAt),
    );

  return (
    <div className="mx-auto max-w-7xl px-5">
      <PageHeader
        eyebrow="Volunteer pickups"
        title="Pick a bundle, warm a night"
        subtitle="Each pickup is one sealed bundle. Claim it and it's yours for 90 minutes; nobody else can take it, even if they tap at the very same moment."
        art={<DeliveryVan width={190} moving />}
      />

      <div className="mb-6 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <FilterTabs
          label="Pickups"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'available', label: 'Available', count: all.filter(inTab.available).length },
            { value: 'mine', label: 'My pickups', count: all.filter(inTab.mine).length },
            { value: 'progress', label: 'In progress', count: all.filter(inTab.progress).length },
            { value: 'handover', label: 'Handover requests', count: all.filter(inTab.handover).length },
            { value: 'completed', label: 'Completed', count: all.filter(inTab.completed).length },
            { value: 'cancelled', label: 'Cancelled', count: cancelled.length },
          ]}
        />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="sr-only" htmlFor="pickup-kind">Item</label>
          <select id="pickup-kind" className="input !w-auto !rounded-full !bg-white" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="ANY">All items</option>
            <option value="BLANKET">Blankets</option>
            <option value="JACKET">Jackets</option>
          </select>
          <SearchBox value={q} onChange={setQ} placeholder="ID, place, shelter or volunteer" />
        </div>
      </div>

      {tab === 'cancelled' ? (
        cancelled.length === 0 ? (
          <EmptyState art={<DonationBox width={110} />} title="No cancelled pickups">Released or expired holds show up here, and their bundles go straight back to stock.</EmptyState>
        ) : (
          <div className="card divide-y divide-line">
            {cancelled.map((c) => {
              const b = snapshot.bundles.find((x) => x.id === c.bundleId);
              return (
                <a key={c.id} href={href(`passport/${c.bundleId}`)} className="flex flex-wrap items-center gap-3 p-4 text-sm hover:bg-cream">
                  <span className="chip bg-cream text-earth-soft">{c.status === 'EXPIRED' ? 'Expired' : 'Cancelled'}</span>
                  <span className="min-w-0 flex-1 font-semibold">#{b?.label} · {c.volunteerName} → {snapshot.shelters.find((x) => x.id === c.shelterId)?.name}</span>
                  <span className="text-earth-faint">{timeAgo(c.updatedAt)} · bundle returned to stock</span>
                </a>
              );
            })}
          </div>
        )
      ) : loading ? (
        <CardGridSkeleton />
      ) : shown.length === 0 ? (
        <EmptyState art={tab === 'mine' ? <Volunteer width={80} /> : <DonationBox width={120} />} title={tab === 'mine' ? "You haven't claimed anything yet" : 'Nothing here right now'}>
          {tab === 'mine' ? (
            <button className="font-bold text-terracotta-700 underline" onClick={() => setTab('available')}>See available pickups</button>
          ) : (
            'New pickups appear the moment a collection point logs a donation.'
          )}
        </EmptyState>
      ) : (
        <div className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((p, i) => (
            <Reveal key={p.id} delay={(i % 3) * 0.05}>
              <PickupCard pickup={p} mine={p.claim?.volunteerId === actor.id} onClaim={() => setClaiming(p.bundle)} />
            </Reveal>
          ))}
        </div>
      )}
      <ModalSlot>{claiming && <ClaimModal bundle={claiming} onClose={() => setClaiming(null)} />}</ModalSlot>
    </div>
  );
}

function PickupCard({ pickup: p, mine, onClaim }: { pickup: Pickup; mine: boolean; onClaim: () => void }) {
  const [hover, setHover] = useState(false);
  const alert = p.claim?.alert && p.stage !== 'DELIVERED';
  return (
    <motion.article
      onHoverStart={() => setHover(true)}
      onHoverEnd={() => setHover(false)}
      whileHover={{ y: -6 }}
      transition={{ type: 'spring', stiffness: 300, damping: 22 }}
      className={`card overflow-hidden hover:shadow-[var(--shadow-lift)] ${alert ? 'border-2 border-mustard' : mine ? 'border-2 border-peach' : ''}`}
    >
      <div className="flex items-center justify-between gap-3 bg-cream px-5 py-3">
        <span className="font-display text-sm font-extrabold tracking-wide">#{p.code}</span>
        <StagePill stage={p.stage} />
      </div>
      <div className="p-5">
        <div className="flex items-center gap-4">
          <div className="grid size-16 shrink-0 place-items-center rounded-2xl bg-mustard-soft">
            {p.stage === 'AVAILABLE' ? <DonationBox width={54} open={hover} item={p.bundle.kind} /> : <KindToken kind={p.bundle.kind} size={56} />}
          </div>
          <div className="min-w-0">
            <div className="font-display text-lg font-extrabold">{kindLabel(p.bundle.kind, p.bundle.fit, p.bundle.quantity)}</div>
            <div className="mt-0.5 flex gap-3 text-sm text-earth-soft">
              <span><strong className="text-earth">{p.blankets}</strong> blankets</span>
              <span><strong className="text-earth">{p.jackets}</strong> jackets</span>
            </div>
          </div>
        </div>

        {/* Route */}
        <ol className="relative mt-5 grid gap-3 pl-6 text-sm before:absolute before:bottom-3 before:left-[7px] before:top-3 before:border-l-2 before:border-dashed before:border-peach">
          <li className="relative">
            <span className="absolute -left-6 top-1 size-4 rounded-full border-[3px] border-white bg-forest shadow" />
            <div className="text-xs font-bold uppercase tracking-wide text-earth-faint">Pickup · collection point</div>
            <div className="font-semibold">{p.point?.name}</div>
            <div className="flex items-center gap-1 text-earth-soft"><MapPin className="size-3.5" />{p.point?.address}</div>
          </li>
          <li className="relative">
            <span className="absolute -left-6 top-1 size-4 rounded-full border-[3px] border-white bg-terracotta shadow" />
            <div className="text-xs font-bold uppercase tracking-wide text-earth-faint">{p.stage === 'AVAILABLE' ? 'Suggested destination' : 'Destination shelter'}</div>
            {p.shelter ? (
              <>
                <div className="font-semibold">{p.shelter.name}</div>
                <div className="flex items-center gap-1 text-earth-soft"><Navigation className="size-3.5" />{p.shelter.address}{p.suggestion ? ` · ${p.suggestion.distanceKm.toFixed(1)} km` : ''}</div>
              </>
            ) : (
              <div className="text-earth-soft">No shelter needs this right now</div>
            )}
          </li>
        </ol>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <PriorityBadge urgency={p.priority} />
          {p.volunteerName && p.stage !== 'AVAILABLE' && (
            <span className="chip bg-cream text-earth">
              <Avatar name={p.volunteerName} size={20} /> {mine ? 'You' : p.volunteerName}
            </span>
          )}
          <span className="text-xs text-earth-faint">{timeAgo(p.updatedAt)}</span>
        </div>
        {alert && <p className="mt-3 rounded-2xl bg-mustard-soft px-3 py-2 text-sm text-earth">{p.claim!.alertMessage}</p>}

        <div className="mt-5 flex gap-2">
          {p.stage === 'AVAILABLE' ? (
            <Button className="flex-1" variant="primary" icon={<HandHeart className="size-4" />} disabled={!p.suggestion} onClick={onClaim}>
              {p.suggestion ? 'Claim Pickup' : 'Waiting for a request'}
            </Button>
          ) : (
            <Button className="flex-1" variant={mine && p.stage !== 'DELIVERED' ? 'primary' : 'secondary'} iconAfter={<ArrowRight className="size-4" />} wiggle="nudge" onClick={() => go(`pickups/${p.id}`)}>
              {mine && p.stage !== 'DELIVERED' ? 'Continue delivery' : 'Track journey'}
            </Button>
          )}
          {p.stage === 'AVAILABLE' && (
            <a href={href(`pickups/${p.id}`)} className="btn btn-ghost btn-sm self-center" aria-label={`Details for ${p.code}`}>Details</a>
          )}
        </div>
      </div>
    </motion.article>
  );
}
