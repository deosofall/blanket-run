import { motion } from 'framer-motion';
import { ArrowRight, CircleCheck, FlaskConical, HeartHandshake, MapPin, PackagePlus, Truck, Warehouse } from 'lucide-react';
import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { roleOf, URGENCY_WEIGHT, isActiveClaim, kindLabel, remainingOf, type Bundle, type ShelterNeed } from '../../shared/domain';
import { DonationBox, FoldedBlanket, HelpingHands, PuffyJacket, ShelterHouse, Volunteer } from '../components/illustrations';
import { AddBundleModal, ClaimModal, CreateNeedModal, FindBundleModal } from '../components/modals';
import { Button, CountUp, Reveal } from '../components/motion';
import { ROLE_LABEL } from '../components/Nav';
import { Callout, EmptyState, KindToken, ModalSlot, NeedBar, PriorityBadge, SectionTitle, Skeleton } from '../components/ui';
import { pickupList, pointSummaries, stats } from '../lib/derive';
import { indexSnapshot, timeAgo } from '../lib/format';
import { go, href } from '../lib/router';
import { useApp } from '../state/AppContext';
import { useSmartWarmth } from '../lib/smart';
import { SmartOpsCards } from '../components/SmartOps';
import { Handshake } from 'lucide-react';

const MapView = lazy(() => import('../components/MapView'));

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function Dashboard() {
  const { snapshot, actor, loading, canCoordinate, canManageStock } = useApp();
  const s = useMemo(() => stats(snapshot), [snapshot]);
  const idx = useMemo(() => indexSnapshot(snapshot), [snapshot]);
  const points = useMemo(() => pointSummaries(snapshot), [snapshot]);
  const available = useMemo(() => pickupList(snapshot).filter((p) => p.stage === 'AVAILABLE' && p.suggestion).sort((a, b) => (b.suggestion?.score ?? 0) - (a.suggestion?.score ?? 0)).slice(0, 4), [snapshot]);
  const urgent = useMemo(
    () => snapshot.needs.filter((n) => n.status === 'OPEN' && remainingOf(n) > 0).sort((a, b) => URGENCY_WEIGHT[b.urgency] - URGENCY_WEIGHT[a.urgency] || remainingOf(b) - remainingOf(a)).slice(0, 4),
    [snapshot],
  );
  const myActive = snapshot.claims.filter((c) => c.volunteerId === actor.id && isActiveClaim(c));
  const myAlerts = myActive.filter((c) => c.alert);
  const maxPoint = Math.max(1, ...points.map((p) => p.total));
  const [claiming, setClaiming] = useState<Bundle | null>(null);
  const [filling, setFilling] = useState<ShelterNeed | null>(null);
  const [donating, setDonating] = useState(false);
  const [posting, setPosting] = useState(false);
  const smart = useSmartWarmth();
  const handoversForMe = smart.rescue.handovers.filter((c) => c.handoverStatus === 'REQUESTED' && c.volunteerId !== actor.id);
  const critical = smart.intel.priorities.filter((p) => p.level === 'CRITICAL' || p.level === 'HIGH').slice(0, 3);
  const myDone = snapshot.claims.filter((c) => c.volunteerId === actor.id && c.status === 'DELIVERED').length;

  const cards: { label: string; value: number; icon: ReactNode; tint: string; note: string }[] = [
    { label: 'Blankets available', value: s.blanketsAvailable, icon: <FoldedBlanket width={40} />, tint: 'bg-peach-soft', note: 'ready at collection points' },
    { label: 'Jackets available', value: s.jacketsAvailable, icon: <PuffyJacket width={32} />, tint: 'bg-forest-soft', note: 'adult and children sizes' },
    { label: 'Active collection points', value: s.activePoints, icon: <Warehouse className="size-7 text-earth" />, tint: 'bg-mustard-soft', note: `of ${snapshot.collectionPoints.length} have stock` },
    { label: 'Pending shelter requests', value: s.pendingRequests, icon: <HeartHandshake className="size-7 text-terracotta-700" />, tint: 'bg-peach-soft', note: 'still need donations' },
    { label: 'Available pickups', value: s.availablePickups, icon: <Truck className="size-7 text-forest" />, tint: 'bg-forest-soft', note: 'bundles waiting for a volunteer' },
    { label: 'Completed deliveries', value: s.completedDeliveries, icon: <CircleCheck className="size-7 text-forest" />, tint: 'bg-cream', note: `${s.piecesDelivered} pieces handed over` },
  ];

  return (
    <div className="mx-auto max-w-7xl px-5">
      {/* Greeting */}
      <section className="relative mb-8 overflow-hidden rounded-[2.25rem] border border-line bg-cream px-6 py-8 sm:px-10">
        <div className="pointer-events-none absolute -right-10 -top-16 size-72 rounded-full bg-peach-soft" aria-hidden />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-center">
          <div className="flex-1">
            <span className="eyebrow">{ROLE_LABEL[roleOf(actor)]} dashboard</span>
            <h1 className="mt-3 text-3xl font-extrabold sm:text-4xl">{greeting()}, {actor.name}</h1>
            <p className="mt-2 max-w-xl text-earth-soft">
              {myActive.length > 0
                ? `You have ${myActive.length} pickup${myActive.length > 1 ? 's' : ''} in progress. Thank you for being out there.`
                : `${s.pendingRequests} shelter requests are open and ${s.availablePickups} bundles are ready to go.`}
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Button variant="primary" icon={<Truck className="size-4" />} wiggle="nudge" onClick={() => go('pickups')}>Claim a Pickup</Button>
              {canManageStock && <Button variant="secondary" icon={<PackagePlus className="size-4" />} onClick={() => setDonating(true)}>Donate Supplies</Button>}
              {canCoordinate && <Button variant="secondary" icon={<HeartHandshake className="size-4" />} onClick={() => setPosting(true)}>Post a request</Button>}
            </div>
          </div>
          <motion.div className="hidden md:block" animate={{ y: [0, -6, 0] }} transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}>
            <Volunteer width={110} />
          </motion.div>
        </div>
      </section>

      {myAlerts.length > 0 && (
        <div className="mb-6">
          <Callout tone="warn">
            <strong>A shelter changed its request while you were on the way.</strong> {myAlerts[0].alertMessage}{' '}
            <a className="font-bold underline" href={href(`pickups/${myAlerts[0].bundleId}`)}>Sort it out →</a>
          </Callout>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        {cards.map((c, i) => (
          <Reveal key={c.label} delay={i * 0.05}>
            <motion.div whileHover={{ y: -5 }} transition={{ type: 'spring', stiffness: 320, damping: 18 }} className="card group h-full p-5">
              <motion.div className={`grid size-14 place-items-center rounded-2xl ${c.tint}`} whileHover={{ rotate: [0, -8, 6, 0] }}>
                {c.icon}
              </motion.div>
              <div className="mt-4 font-display text-4xl font-extrabold">{loading ? <Skeleton className="h-10 w-16" /> : <CountUp value={c.value} />}</div>
              <div className="mt-1 font-display text-sm font-bold">{c.label}</div>
              <div className="text-xs text-earth-soft">{c.note}</div>
            </motion.div>
          </Reveal>
        ))}
      </div>

      {/* Volunteer action strip */}
      <section className="mt-10 grid gap-5 lg:grid-cols-3">
        <div className="card p-5">
          <h2 className="font-extrabold">My pickups</h2>
          <p className="mt-1 text-sm text-earth-soft">{myActive.length} active · {myDone} completed</p>
          <ul className="mt-3 grid gap-2 text-sm">
            {myActive.length === 0 && <li className="text-earth-soft">Nothing in progress. <a className="font-bold text-terracotta-700 underline" href={href('pickups')}>Find a pickup</a></li>}
            {myActive.map((c) => (
              <li key={c.id}>
                <a href={href(`pickups/${c.bundleId}`)} className="flex justify-between gap-2 rounded-xl bg-cream px-3 py-2 hover:bg-peach-soft">
                  <span className="truncate">{idx.bundles.get(c.bundleId)?.label} → {idx.shelters.get(c.shelterId)?.name}</span>
                  <span className="shrink-0 text-xs text-earth-soft">{c.status === 'CLAIMED' ? 'to collect' : c.inTransitAt ? 'in transit' : 'collected'}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
        <div className="card p-5">
          <h2 className="flex items-center gap-2 font-extrabold"><Handshake className="size-5 text-terracotta-700" />Handover requests</h2>
          <p className="mt-1 text-sm text-earth-soft">Volunteers who need someone to take over</p>
          <ul className="mt-3 grid gap-2 text-sm">
            {handoversForMe.length === 0 && <li className="text-earth-soft">None right now.</li>}
            {handoversForMe.map((c) => (
              <li key={c.id}>
                <a href={href(`pickups/${c.bundleId}`)} className="flex justify-between gap-2 rounded-xl bg-peach-soft px-3 py-2">
                  <span className="truncate">{c.volunteerName}: {idx.bundles.get(c.bundleId)?.label}</span>
                  <span className="shrink-0 text-xs font-bold text-terracotta-700">Help →</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
        <div className="card p-5">
          <h2 className="font-extrabold">Critical delivery opportunities</h2>
          <p className="mt-1 text-sm text-earth-soft">Highest Warmth Priority right now</p>
          <ul className="mt-3 grid gap-2 text-sm">
            {critical.map((p) => (
              <li key={p.shelter.id}>
                <a href={href('intelligence')} className="flex justify-between gap-2 rounded-xl bg-cream px-3 py-2 hover:bg-peach-soft">
                  <span className="truncate">{p.shelter.name}</span>
                  <span className="shrink-0 font-display font-extrabold text-terracotta-700">{p.score}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Smart Warmth Operations */}
      <section className="mt-10">
        <SectionTitle title="Smart Warmth Operations" subtitle="Four modules, one live picture" action={<a href={href('ops')} className="text-sm font-bold text-terracotta-700 hover:underline">Open Smart Ops →</a>} />
        <SmartOpsCards smart={smart} />
      </section>

      <div className="mt-10 grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        {/* Urgent requirements */}
        <section>
          <SectionTitle title="Urgent shelter requirements" subtitle="Most urgent first" action={<a href={href('shelters')} className="text-sm font-bold text-terracotta-700 hover:underline">All requests →</a>} />
          {urgent.length === 0 ? (
            <EmptyState art={<ShelterHouse width={110} />} title="Every request is covered">Nothing urgent right now. Lovely.</EmptyState>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {urgent.map((n) => {
                const shelter = idx.shelters.get(n.shelterId);
                return (
                  <motion.article key={n.id} whileHover={{ y: -4 }} className={`card p-5 ${n.urgency === 'CRITICAL' ? 'border-terracotta/60 bg-[#fffaf6]' : ''}`}>
                    <div className="flex items-start justify-between gap-2">
                      <KindToken kind={n.kind} />
                      <PriorityBadge urgency={n.urgency} />
                    </div>
                    <h3 className="mt-3 font-extrabold">{shelter?.name}</h3>
                    <p className="text-sm text-earth-soft">needs {remainingOf(n)} more {kindLabel(n.kind, n.fit)}</p>
                    {n.note && <p className="mt-1 text-sm italic text-earth-soft">“{n.note}”</p>}
                    <NeedBar requested={n.requested} fulfilled={n.fulfilled} pledged={n.pledged} className="mt-3" />
                    <Button size="sm" variant="primary" className="mt-4 w-full" icon={<HeartHandshake className="size-4" />} onClick={() => setFilling(n)}>Send supplies</Button>
                  </motion.article>
                );
              })}
            </div>
          )}
        </section>

        {/* Activity */}
        <section>
          <SectionTitle title="Recent activity" subtitle="Live from every volunteer" />
          <div className="card p-3">
            {snapshot.activity.length === 0 ? (
              <p className="p-4 text-sm text-earth-soft">Nothing yet.</p>
            ) : (
              <ol className="relative">
                {snapshot.activity.slice(0, 9).map((a, i) => (
                  <motion.li key={a.id} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.03 }} className="flex gap-3 rounded-2xl px-3 py-2.5 hover:bg-cream">
                    <span className={`mt-1 grid size-7 shrink-0 place-items-center rounded-full text-[11px] font-extrabold ${a.severity === 'SUCCESS' ? 'bg-forest-soft text-forest' : a.severity === 'CONFLICT' ? 'bg-peach text-terracotta-800' : a.severity === 'WARNING' ? 'bg-mustard-soft text-earth' : 'bg-cream text-earth-soft'}`}>
                      {a.actorName.slice(0, 1)}
                    </span>
                    <div className="min-w-0 text-sm">
                      <p className="text-earth">{a.message}</p>
                      <p className="text-xs text-earth-faint">{timeAgo(a.createdAt)}</p>
                    </div>
                  </motion.li>
                ))}
              </ol>
            )}
          </div>
        </section>
      </div>

      <div className="mt-10 grid gap-8 lg:grid-cols-2">
        {/* Available pickups */}
        <section>
          <SectionTitle title="Available volunteer pickups" subtitle="Best matches right now" action={<a href={href('pickups')} className="text-sm font-bold text-terracotta-700 hover:underline">All pickups →</a>} />
          {available.length === 0 ? (
            <EmptyState art={<DonationBox width={110} />} title="No pickups right now">New bundles appear here the moment they are logged.</EmptyState>
          ) : (
            <ul className="grid gap-3">
              {available.map((p) => (
                <motion.li key={p.id} whileHover={{ x: 4 }} className="card flex items-center gap-4 p-4">
                  <KindToken kind={p.bundle.kind} size={48} />
                  <div className="min-w-0 flex-1">
                    <div className="font-display font-bold">{p.code} · {kindLabel(p.bundle.kind, p.bundle.fit, p.bundle.quantity)}</div>
                    <div className="truncate text-sm text-earth-soft"><MapPin className="mr-1 inline size-3.5" />{p.point?.neighborhood} → {p.shelter?.name}</div>
                  </div>
                  <PriorityBadge urgency={p.priority} />
                  <Button size="sm" variant="primary" onClick={() => setClaiming(p.bundle)}>Claim</Button>
                </motion.li>
              ))}
            </ul>
          )}
        </section>

        {/* Inventory overview */}
        <section>
          <SectionTitle title="Collection point inventory" subtitle="Pieces ready for pickup" action={<a href={href('points')} className="text-sm font-bold text-terracotta-700 hover:underline">All points →</a>} />
          <div className="card p-5">
            <ul className="grid gap-4">
              {points.map((p) => (
                <li key={p.point.id}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-semibold">{p.point.name}</span>
                    <span className="shrink-0 text-earth-soft"><strong className="text-earth">{p.blankets}</strong> blankets · <strong className="text-earth">{p.jackets}</strong> jackets</span>
                  </div>
                  <div className="mt-1.5 flex h-3 overflow-hidden rounded-full bg-cream">
                    <motion.div className="h-full bg-terracotta" initial={{ width: 0 }} whileInView={{ width: `${(p.blankets / maxPoint) * 100}%` }} viewport={{ once: true }} transition={{ duration: 0.9 }} />
                    <motion.div className="h-full bg-forest" initial={{ width: 0 }} whileInView={{ width: `${(p.jackets / maxPoint) * 100}%` }} viewport={{ once: true }} transition={{ duration: 0.9, delay: 0.1 }} />
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex gap-4 text-xs text-earth-soft">
              <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-terracotta" />Blankets</span>
              <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-forest" />Jackets</span>
            </div>
          </div>
        </section>
      </div>

      {/* Map + lab */}
      <section className="mt-10 grid gap-8 lg:grid-cols-[1.6fr_1fr]">
        <div className="card overflow-hidden p-2">
          <Suspense fallback={<Skeleton className="h-[380px]" />}>
            <MapView snapshot={snapshot} height={380} />
          </Suspense>
        </div>
        <div className="card flex flex-col justify-between bg-mustard-soft/50 p-7">
          <div>
            <HelpingHands width={110} />
            <h2 className="mt-4 text-2xl font-extrabold">Never double-booked</h2>
            <p className="mt-2 text-earth-soft">Watch two volunteers grab the same bundle at the same instant, and a shelter change its request mid-route. Stock stays exact.</p>
          </div>
          <Button variant="secondary" className="mt-6 self-start" icon={<FlaskConical className="size-4" />} iconAfter={<ArrowRight className="size-4" />} onClick={() => go('lab')}>Open the safety lab</Button>
        </div>
      </section>

      <ModalSlot>
        {claiming && <ClaimModal key="c" bundle={claiming} onClose={() => setClaiming(null)} />}
        {filling && <FindBundleModal key="f" need={filling} onClose={() => setFilling(null)} />}
        {donating && <AddBundleModal key="d" onClose={() => setDonating(false)} />}
        {posting && <CreateNeedModal key="p" onClose={() => setPosting(false)} />}
      </ModalSlot>
    </div>
  );
}
