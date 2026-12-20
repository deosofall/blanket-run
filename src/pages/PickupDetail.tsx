import { motion } from 'framer-motion';
import { ArrowLeft, Check, Clock, HandHeart, Handshake, MapPin, Navigation, Package, Phone, QrCode, Route, Truck, Undo2, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { CONDITION_LABEL, distanceKm, kindLabel, remainingOf, type OpResult } from '../../shared/domain';
import { DeliveryJourney } from '../components/journey';
import { DonationBox } from '../components/illustrations';
import { ClaimModal, DeliverModal, RerouteModal } from '../components/modals';
import { Button } from '../components/motion';
import { Avatar, Callout, EmptyState, Field, KindToken, Modal, ModalSlot, PriorityBadge, Skeleton, StagePill } from '../components/ui';
import { pickupList } from '../lib/derive';
import { countdown, indexSnapshot, timeAgo } from '../lib/format';
import { href } from '../lib/router';
import { useSmartWarmth } from '../lib/smart';
import { useApp } from '../state/AppContext';

const MapView = lazy(() => import('../components/MapView'));

const STEPS = ['Pickup available', 'Volunteer assigned', 'Pickup confirmed', 'In transit', 'Delivered'];

export default function PickupDetail({ id }: { id: string }) {
  const { snapshot, loading, actor, api, run, canCoordinate } = useApp();
  const smart = useSmartWarmth();
  const pickup = useMemo(() => pickupList(snapshot).find((p) => p.id === id), [snapshot, id]);
  const idx = useMemo(() => indexSnapshot(snapshot), [snapshot]);
  const [modal, setModal] = useState<'claim' | 'deliver' | 'reroute' | 'handover' | 'propose' | null>(null);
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
  const active = !!claim && (claim.status === 'CLAIMED' || claim.status === 'PICKED_UP');
  // 0 available · 1 claimed · 2 pickup confirmed · 3 in transit · 4 delivered
  const step = !claim || pickup.stage === 'AVAILABLE' ? 0 : claim.status === 'DELIVERED' ? 4 : claim.status === 'PICKED_UP' ? (claim.inTransitAt ? 3 : 2) : 1;
  const progress = [0, 0.36, 0.44, 0.58, 1][step];
  const suggested = claim?.suggestedNeedId ? idx.needs.get(claim.suggestedNeedId) : undefined;
  const suggestedShelter = suggested ? idx.shelters.get(suggested.shelterId) : undefined;
  const original = claim?.originalShelterId && claim.originalShelterId !== claim.shelterId ? idx.shelters.get(claim.originalShelterId) : undefined;
  const destScore = pickup.shelter ? smart.scoreOf.get(pickup.shelter.id) : undefined;
  const km = pickup.point && pickup.shelter ? distanceKm(pickup.point, pickup.shelter).toFixed(1) : null;

  const act = async (label: string, fn: () => Promise<OpResult>) => {
    setBusy(true);
    await run(label, fn);
    setBusy(false);
  };

  return (
    <div className="mx-auto max-w-6xl px-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <a href={href('pickups')} className="inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-bold text-earth-soft hover:bg-cream hover:text-earth">
          <ArrowLeft className="size-4" /> All pickups
        </a>
        <a href={href(`passport/${bundle.id}`)} className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-bold text-earth shadow-[var(--shadow-soft)] hover:bg-cream">
          <QrCode className="size-4" /> Digital Blanket Passport
        </a>
      </div>

      <section className="card overflow-hidden">
        <div className="flex flex-col gap-5 bg-cream px-6 py-7 sm:flex-row sm:items-center sm:px-8">
          <KindToken kind={bundle.kind} size={72} />
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl font-extrabold">Pickup #{pickup.code}</h1>
              <StagePill stage={pickup.stage} />
              {(claim?.rerouteCount ?? 0) > 0 && <span className="chip bg-forest text-cream">Rescued: rerouted</span>}
              {(claim?.handoverCount ?? 0) > 0 && <span className="chip bg-forest text-cream">Rescue Relay</span>}
            </div>
            <p className="mt-1 text-earth-soft">
              {kindLabel(bundle.kind, bundle.fit, bundle.quantity)} · {CONDITION_LABEL[bundle.condition].toLowerCase()}
              {bundle.sizes ? ` · sizes ${bundle.sizes}` : ''}
              {bundle.notes ? ` · ${bundle.notes}` : ''}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <PriorityBadge urgency={pickup.priority} />
            {destScore && <span className="text-xs font-semibold text-earth-soft">Warmth Priority {destScore.score}/100</span>}
          </div>
        </div>

        <div className="px-4 pt-6 sm:px-8">
          <DeliveryJourney progress={progress} compact />
        </div>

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

      {/* Donation Rescue Network: a change needs the volunteer's decision */}
      {claim?.alert && active && (
        <div className="mt-6 rounded-[1.75rem] border-2 border-mustard bg-mustard-soft/70 p-6">
          <span className="eyebrow !bg-white/70">Donation Rescue Network</span>
          <h2 className="mt-2 text-xl font-extrabold">
            {claim.alert === 'REROUTE_PROPOSED' ? 'An administrator suggests a new destination' : claim.alert === 'NEED_CANCELLED' ? 'The shelter cancelled this request' : 'The shelter needs less now'}
          </h2>
          <p className="mt-1 text-earth">{claim.alertMessage}</p>
          <p className="mt-2 text-sm text-earth-soft">Nothing changes until {mine ? 'you approve' : `${claim.volunteerName} approves`}. The bundle stays reserved meanwhile.</p>
          {canAct && (
            <div className="mt-4 flex flex-wrap gap-2">
              {suggested && suggestedShelter && suggested.status === 'OPEN' && remainingOf(suggested) > 0 && (
                <Button size="sm" variant="primary" icon={<Truck className="size-4" />} wiggle="nudge" disabled={busy} onClick={() => act('Reroute approved', () => api.rerouteClaim(actor, { claimId: claim.id, newNeedId: suggested.id }))}>
                  Approve: go to {suggestedShelter.name}
                </Button>
              )}
              <Button size="sm" variant="secondary" icon={<Route className="size-4" />} disabled={busy} onClick={() => setModal('reroute')}>Choose another shelter</Button>
              {claim.alert !== 'NEED_CANCELLED' && (
                <Button size="sm" variant="ghost" icon={<X className="size-4" />} disabled={busy} onClick={() => act(claim.alert === 'REROUTE_PROPOSED' ? 'Kept your destination' : 'Continuing', () => api.acknowledgeAlert(actor, { claimId: claim.id }))}>
                  {claim.alert === 'REROUTE_PROPOSED' ? 'Decline, keep destination' : 'Deliver anyway'}
                </Button>
              )}
              <Button size="sm" variant="danger" icon={<Undo2 className="size-4" />} disabled={busy} onClick={() => act('Returned to stock', () => api.releaseClaim(actor, { claimId: claim.id, reason: 'shelter request changed' }))}>Return to stock</Button>
            </div>
          )}
        </div>
      )}

      {/* Rescue Relay */}
      {claim?.handoverStatus && active && (
        <div className="mt-6 rounded-[1.75rem] border-2 border-peach bg-peach-soft/70 p-6">
          <span className="eyebrow !bg-white/70">Rescue Relay</span>
          <h2 className="mt-2 text-xl font-extrabold">{claim.handoverStatus === 'REQUESTED' ? `${mine ? 'You' : claim.volunteerName} asked for a handover` : `${claim.handoverToName} will take over`}</h2>
          {claim.handoverNote && <p className="mt-1 italic text-earth">“{claim.handoverNote}”</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            {claim.handoverStatus === 'REQUESTED' && !mine && (
              <Button size="sm" variant="primary" icon={<Handshake className="size-4" />} disabled={busy} onClick={() => act('Handover accepted', () => api.op('acceptHandover', actor, { claimId: claim.id }))}>I'll take it over</Button>
            )}
            {claim.handoverStatus === 'ACCEPTED' && canAct && (
              <Button size="sm" variant="forest" icon={<Check className="size-4" />} disabled={busy} onClick={() => act('Handover confirmed', () => api.op('confirmHandover', actor, { claimId: claim.id }))}>Confirm transfer to {claim.handoverToName}</Button>
            )}
            {(canAct || claim.handoverToId === actor.id) && (
              <Button size="sm" variant="ghost" icon={<X className="size-4" />} disabled={busy} onClick={() => act('Handover cancelled', () => api.op('cancelHandover', actor, { claimId: claim.id }))}>
                {claim.handoverToId === actor.id && !mine ? 'I can no longer take it' : 'Cancel handover'}
              </Button>
            )}
          </div>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1.1fr]">
        <section className="card p-6">
          <h2 className="text-lg font-extrabold">Delivery information</h2>
          <dl className="mt-4 grid gap-5 text-sm">
            <div>
              <dt className="text-xs font-bold uppercase tracking-wide text-earth-faint">Pickup location</dt>
              <dd className="mt-1 font-display text-base font-bold">{pickup.point?.name}</dd>
              <dd className="flex items-center gap-1 text-earth-soft"><MapPin className="size-3.5" />{pickup.point?.address}</dd>
              <dd className="flex items-center gap-1 text-earth-soft"><Clock className="size-3.5" />Open {pickup.point?.hours} · <Phone className="size-3.5" />{pickup.point?.contact}</dd>
            </div>
            <div>
              <dt className="text-xs font-bold uppercase tracking-wide text-earth-faint">{claim ? 'Delivery destination' : bundle.allocatedNeedId ? 'Approved destination' : 'Suggested destination'}</dt>
              {pickup.shelter ? (
                <>
                  <dd className="mt-1 font-display text-base font-bold">{pickup.shelter.name}</dd>
                  <dd className="flex items-center gap-1 text-earth-soft"><MapPin className="size-3.5" />{pickup.shelter.address}</dd>
                  <dd className="flex items-center gap-1 text-earth-soft"><Phone className="size-3.5" />{pickup.shelter.contact}</dd>
                  {km && <dd className="flex items-center gap-1 text-earth-soft"><Navigation className="size-3.5" />Estimated distance {km} km</dd>}
                  {original && <dd className="mt-1 text-xs text-earth-soft">Originally going to {original.name}; rerouted {claim?.rerouteCount}×. The passport keeps both destinations.</dd>}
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
                      {claim.previousVolunteers ? ` · relay from ${claim.previousVolunteers}` : ''}
                    </span>
                  </span>
                </dd>
              </div>
            )}
          </dl>

          <div className="mt-6 flex flex-wrap gap-2 border-t border-line pt-5">
            {pickup.stage === 'AVAILABLE' && (
              <Button variant="primary" icon={<HandHeart className="size-4" />} disabled={!pickup.suggestion} onClick={() => setModal('claim')}>Claim Pickup</Button>
            )}
            {pickup.stage === 'UNSUITABLE' && <Callout tone="warn">This bundle is marked {CONDITION_LABEL[bundle.condition].toLowerCase()} and can't be dispatched.</Callout>}
            {claim?.status === 'CLAIMED' && canAct && !claim.alert && (
              <Button variant="primary" icon={<Package className="size-4" />} disabled={busy} onClick={() => act('Pickup confirmed', () => api.markPickedUp(actor, { claimId: claim.id }))}>Confirm pickup</Button>
            )}
            {claim?.status === 'PICKED_UP' && !claim.inTransitAt && canAct && !claim.alert && (
              <Button variant="primary" icon={<Truck className="size-4" />} wiggle="nudge" disabled={busy} onClick={() => act('In transit', () => api.op('markInTransit', actor, { claimId: claim.id }))}>Start delivery (in transit)</Button>
            )}
            {claim?.status === 'PICKED_UP' && claim.inTransitAt && canAct && !claim.alert && (
              <Button variant="forest" icon={<Check className="size-4" />} disabled={busy} onClick={() => setModal('deliver')}>Mark as Delivered</Button>
            )}
            {active && mine && !claim.handoverStatus && (
              <Button variant="secondary" icon={<Handshake className="size-4" />} disabled={busy} onClick={() => setModal('handover')}>Request handover</Button>
            )}
            {active && canCoordinate && !claim.alert && (
              <Button variant="ghost" icon={<Route className="size-4" />} disabled={busy} onClick={() => setModal('propose')}>Propose reroute</Button>
            )}
            {claim?.status === 'CLAIMED' && canAct && (
              <Button variant="ghost" icon={<Undo2 className="size-4" />} disabled={busy} onClick={() => act('Pickup cancelled', () => api.releaseClaim(actor, { claimId: claim.id, reason: 'changed plans' }))}>Cancel pickup</Button>
            )}
            {claim && !canAct && active && !claim.handoverStatus && <Callout>This pickup belongs to {claim.volunteerName}. Only they or an administrator can update it.</Callout>}
            {pickup.stage === 'DELIVERED' && <Callout tone="ok">Delivered. {claim?.deliveredQuantity ?? bundle.quantity} pieces handed over; the shelter's request and its stock were updated in the same step.</Callout>}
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
        {modal === 'propose' && claim && <RerouteModal key="p" claim={claim} propose onClose={() => setModal(null)} />}
        {modal === 'handover' && claim && <HandoverModal key="h" claimId={claim.id} onClose={() => setModal(null)} />}
      </ModalSlot>
    </div>
  );
}

function HandoverModal({ claimId, onClose }: { claimId: string; onClose: () => void }) {
  const { api, actor, run, snapshot } = useApp();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const available = snapshot.profiles.filter((p) => p.availability === 'AVAILABLE' && p.id !== actor.id);
  return (
    <Modal title="Request a Rescue Relay handover" subtitle="Another volunteer takes over and the delivery continues" onClose={onClose}>
      <Field label="What happened?" hint="Optional. Shown to volunteers who might take over.">
        {(p) => <input {...p} className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. Scooter broke down near Nizamuddin" />}
      </Field>
      <p className="mt-4 text-sm text-earth-soft">
        {available.length ? `${available.length} volunteer${available.length > 1 ? 's are' : ' is'} marked available right now and will be notified.` : 'No volunteer is marked available right now; the request stays open until someone accepts.'} You keep the pickup until you confirm the transfer.
      </p>
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="ghost" onClick={onClose}>Back</Button>
        <Button
          variant="primary"
          icon={<Handshake className="size-4" />}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const r = await run('Handover requested', () => api.op('requestHandover', actor, { claimId, note }));
            setBusy(false);
            if (r.ok) onClose();
          }}
        >
          Request handover
        </Button>
      </div>
    </Modal>
  );
}
