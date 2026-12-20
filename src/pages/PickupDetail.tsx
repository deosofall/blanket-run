import { motion } from 'framer-motion';
import { ArrowLeft, Check, Clock, HandHeart, MapPin, Package, Phone, Route, Truck, Undo2 } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { kindLabel, type OpResult } from '../../shared/domain';
import { DeliveryJourney } from '../components/journey';
import { DonationBox } from '../components/illustrations';
import { ClaimModal, DeliverModal, RerouteModal } from '../components/modals';
import { Button } from '../components/motion';
import { Avatar, Callout, EmptyState, KindToken, ModalSlot, PriorityBadge, Skeleton, StagePill } from '../components/ui';
import { pickupList } from '../lib/derive';
import { countdown, indexSnapshot, timeAgo } from '../lib/format';
import { href } from '../lib/router';
import { useApp } from '../state/AppContext';

const MapView = lazy(() => import('../components/MapView'));

const STEPS = ['Pickup available', 'Volunteer assigned', 'Donations collected', 'On the way', 'Successfully delivered'];

export default function PickupDetail({ id }: { id: string }) {
  const { snapshot, loading, actor, api, run, canCoordinate } = useApp();
  const pickup = useMemo(() => pickupList(snapshot).find((p) => p.id === id), [snapshot, id]);
  const idx = useMemo(() => indexSnapshot(snapshot), [snapshot]);
  const [modal, setModal] = useState<'claim' | 'deliver' | 'reroute' | null>(null);
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 20_000);
    return () => window.clearInterval(t);
  }, []);

  if (loading) return <div className="mx-auto max-w-5xl px-5"><Skeleton className="h-96 !rounded-[2rem]" /></div>;
  if (!pickup)
    return (
      <div className="mx-auto max-w-5xl px-5">
        <EmptyState art={<DonationBox width={120} />} title="We couldn't find that pickup">
          It may have been removed. <a className="font-bold text-terracotta-700 underline" href={href('pickups')}>Back to pickups</a>
        </EmptyState>
      </div>
    );

  const { claim, bundle } = pickup;
  const mine = claim?.volunteerId === actor.id;
  const canAct = !!claim && (mine || canCoordinate);
  // 0 available · 1 assigned · 2 collected · 3 on the way · 4 delivered
  const step = pickup.stage === 'AVAILABLE' ? 0 : pickup.stage === 'ASSIGNED' ? 1 : pickup.stage === 'ON_THE_WAY' ? 3 : 4;
  const progress = [0, 0.36, 0.44, 0.58, 1][step];
  const suggested = claim?.suggestedNeedId ? idx.needs.get(claim.suggestedNeedId) : undefined;
  const suggestedShelter = suggested ? idx.shelters.get(suggested.shelterId) : undefined;

  const act = async (label: string, fn: () => Promise<OpResult>) => {
    setBusy(true);
    await run(label, fn);
    setBusy(false);
  };

  return (
    <div className="mx-auto max-w-6xl px-5">
      <a href={href('pickups')} className="mb-4 inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-bold text-earth-soft hover:bg-cream hover:text-earth">
        <ArrowLeft className="size-4" /> All pickups
      </a>

      <section className="card overflow-hidden">
        <div className="flex flex-col gap-5 bg-cream px-6 py-7 sm:flex-row sm:items-center sm:px-8">
          <KindToken kind={bundle.kind} size={72} />
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl font-extrabold">Pickup #{pickup.code}</h1>
              <StagePill stage={pickup.stage} />
            </div>
            <p className="mt-1 text-earth-soft">{kindLabel(bundle.kind, bundle.fit, bundle.quantity)} · {bundle.condition.toLowerCase()}{bundle.notes ? ` · ${bundle.notes}` : ''}</p>
          </div>
          <PriorityBadge urgency={pickup.priority} />
        </div>

        {/* Journey */}
        <div className="px-4 pt-6 sm:px-8">
          <DeliveryJourney progress={progress} compact />
        </div>

        {/* Progress tracker */}
        <ol className="grid gap-3 px-6 pb-8 pt-4 sm:grid-cols-5 sm:px-8" aria-label="Delivery progress">
          {STEPS.map((label, i) => {
            const done = i < step || step === 4;
            const current = i === step && step !== 4;
            return (
              <li key={label} className="flex items-center gap-3 sm:flex-col sm:text-center" aria-current={current ? 'step' : undefined}>
                <motion.span
                  className={`grid size-11 shrink-0 place-items-center rounded-full border-2 font-display font-extrabold ${done ? 'border-forest bg-forest text-cream' : current ? 'border-terracotta-600 bg-peach-soft text-terracotta-700' : 'border-line bg-white text-earth-faint'}`}
                  initial={false}
                  animate={current ? { scale: [1, 1.1, 1] } : { scale: 1 }}
                  transition={current ? { duration: 1.6, repeat: Infinity } : undefined}
                >
                  {done ? <Check className="size-5" strokeWidth={3} /> : i + 1}
                </motion.span>
                <span className={`text-sm font-semibold ${done || current ? 'text-earth' : 'text-earth-faint'}`}>{label}</span>
              </li>
            );
          })}
        </ol>
      </section>

      {claim?.alert && pickup.stage !== 'DELIVERED' && (
        <div className="mt-6 rounded-[1.75rem] border-2 border-mustard bg-mustard-soft/70 p-6">
          <h2 className="text-xl font-extrabold">{claim.alert === 'NEED_CANCELLED' ? 'The shelter cancelled this request' : 'The shelter needs less now'}</h2>
          <p className="mt-1 text-earth">{claim.alertMessage}</p>
          {canAct && (
            <div className="mt-4 flex flex-wrap gap-2">
              {suggested && suggestedShelter && suggested.status === 'OPEN' && (
                <Button size="sm" variant="primary" icon={<Truck className="size-4" />} wiggle="nudge" disabled={busy} onClick={() => act('Rerouted', () => api.rerouteClaim(actor, { claimId: claim.id, newNeedId: suggested.id }))}>
                  Reroute to {suggestedShelter.name}
                </Button>
              )}
              <Button size="sm" variant="secondary" icon={<Route className="size-4" />} disabled={busy} onClick={() => setModal('reroute')}>Choose another shelter</Button>
              {claim.alert === 'NEED_REDUCED' && <Button size="sm" variant="ghost" disabled={busy} onClick={() => act('Continuing', () => api.acknowledgeAlert(actor, { claimId: claim.id }))}>Deliver anyway</Button>}
              <Button size="sm" variant="danger" icon={<Undo2 className="size-4" />} disabled={busy} onClick={() => act('Returned to stock', () => api.releaseClaim(actor, { claimId: claim.id, reason: 'shelter request changed' }))}>Return to stock</Button>
            </div>
          )}
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1.1fr]">
        <section className="card p-6">
          <h2 className="text-lg font-extrabold">Route</h2>
          <dl className="mt-4 grid gap-5 text-sm">
            <div>
              <dt className="text-xs font-bold uppercase tracking-wide text-earth-faint">Pickup location</dt>
              <dd className="mt-1 font-display text-base font-bold">{pickup.point?.name}</dd>
              <dd className="flex items-center gap-1 text-earth-soft"><MapPin className="size-3.5" />{pickup.point?.address}</dd>
              <dd className="flex items-center gap-1 text-earth-soft"><Clock className="size-3.5" />Open {pickup.point?.hours} · <Phone className="size-3.5" />{pickup.point?.contact}</dd>
            </div>
            <div>
              <dt className="text-xs font-bold uppercase tracking-wide text-earth-faint">{claim ? 'Delivery destination' : 'Suggested destination'}</dt>
              {pickup.shelter ? (
                <>
                  <dd className="mt-1 font-display text-base font-bold">{pickup.shelter.name}</dd>
                  <dd className="flex items-center gap-1 text-earth-soft"><MapPin className="size-3.5" />{pickup.shelter.address}</dd>
                  <dd className="flex items-center gap-1 text-earth-soft"><Phone className="size-3.5" />{pickup.shelter.contact}</dd>
                </>
              ) : (
                <dd className="mt-1 text-earth-soft">No shelter needs this right now.</dd>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-peach-soft p-3"><dt className="text-xs text-earth-soft">Blankets</dt><dd className="font-display text-2xl font-extrabold">{pickup.blankets}</dd></div>
              <div className="rounded-2xl bg-forest-soft p-3"><dt className="text-xs text-earth-soft">Jackets</dt><dd className="font-display text-2xl font-extrabold">{pickup.jackets}</dd></div>
            </div>
            {claim && (
              <div>
                <dt className="text-xs font-bold uppercase tracking-wide text-earth-faint">Volunteer</dt>
                <dd className="mt-1.5 flex items-center gap-3">
                  <Avatar name={claim.volunteerName} size={36} />
                  <span>
                    <span className="block font-semibold">{mine ? `${claim.volunteerName} (you)` : claim.volunteerName}</span>
                    <span className="block text-xs text-earth-soft">
                      claimed {timeAgo(claim.createdAt)}
                      {claim.pickedUpAt ? ` · picked up ${timeAgo(claim.pickedUpAt)}` : ''}
                      {claim.deliveredAt ? ` · delivered ${timeAgo(claim.deliveredAt)}` : ''}
                    </span>
                  </span>
                </dd>
              </div>
            )}
          </dl>

          {/* Actions */}
          <div className="mt-6 flex flex-wrap gap-2 border-t border-line pt-5">
            {pickup.stage === 'AVAILABLE' && (
              <Button variant="primary" icon={<HandHeart className="size-4" />} disabled={!pickup.suggestion} onClick={() => setModal('claim')}>Claim Pickup</Button>
            )}
            {claim?.status === 'CLAIMED' && canAct && (
              <>
                <Button variant="primary" icon={<Package className="size-4" />} disabled={busy} onClick={() => act('Donations collected', () => api.markPickedUp(actor, { claimId: claim.id }))}>I've collected it</Button>
                <Button variant="ghost" icon={<Undo2 className="size-4" />} disabled={busy} onClick={() => act('Released', () => api.releaseClaim(actor, { claimId: claim.id, reason: 'changed plans' }))}>Release</Button>
              </>
            )}
            {claim?.status === 'PICKED_UP' && canAct && !claim.alert && (
              <Button variant="forest" icon={<Check className="size-4" />} disabled={busy} onClick={() => setModal('deliver')}>Mark as Delivered</Button>
            )}
            {claim && !canAct && pickup.stage !== 'DELIVERED' && <Callout>This pickup belongs to {claim.volunteerName}. Only they or an administrator can update it.</Callout>}
            {pickup.stage === 'DELIVERED' && <Callout tone="ok">Delivered. {claim?.deliveredQuantity ?? bundle.quantity} pieces handed over, and the shelter's request was updated in the same step.</Callout>}
          </div>
          {claim?.status === 'CLAIMED' && (
            <p className="mt-3 flex items-center gap-1.5 text-xs text-earth-soft"><Clock className="size-3.5" />Held for you: {countdown(claim.expiresAt)}. Unclaimed holds go back to stock automatically.</p>
          )}
        </section>

        <section className="card overflow-hidden p-2">
          <Suspense fallback={<Skeleton className="h-[420px]" />}>
            <MapView snapshot={snapshot} height={440} focusClaimIds={claim ? [claim.id] : []} />
          </Suspense>
        </section>
      </div>

      <ModalSlot>
        {modal === 'claim' && <ClaimModal key="c" bundle={bundle} onClose={() => setModal(null)} />}
        {modal === 'deliver' && claim && <DeliverModal key="d" claim={claim} onClose={() => setModal(null)} />}
        {modal === 'reroute' && claim && <RerouteModal key="r" claim={claim} onClose={() => setModal(null)} />}
      </ModalSlot>
    </div>
  );
}
