import { ArrowRight, Check, Handshake, LifeBuoy, Route, Truck, X } from 'lucide-react';
import { useState } from 'react';
import type { Claim, OpResult } from '../../shared/domain';
import { kindLabel } from '../../shared/domain';
import { RescueRing } from '../components/illustrations';
import { RerouteModal } from '../components/modals';
import { Button, CountUp, Reveal } from '../components/motion';
import { Avatar, EmptyState, ModalSlot, PageHeader, SectionTitle } from '../components/ui';
import { indexSnapshot, timeAgo } from '../lib/format';
import { go } from '../lib/router';
import { useSmartWarmth } from '../lib/smart';
import { useApp } from '../state/AppContext';

export default function Rescue() {
  const { snapshot, actor, api, run, canCoordinate } = useApp();
  const { rescue, scoreOf } = useSmartWarmth();
  const idx = indexSnapshot(snapshot);
  const [proposeFor, setProposeFor] = useState<Claim | null>(null);
  const [rerouteFor, setRerouteFor] = useState<Claim | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const me = snapshot.profiles.find((p) => p.id === actor.id);

  const act = async (id: string, label: string, fn: () => Promise<OpResult>) => {
    setBusy(id);
    await run(label, fn);
    setBusy(null);
  };
  const label = (c: Claim) => {
    const b = idx.bundles.get(c.bundleId);
    return b ? `${b.label} · ${kindLabel(b.kind, b.fit, c.quantity)}` : 'Pickup';
  };
  const shelterOf = (id?: string | null) => (id ? idx.shelters.get(id)?.name : undefined);

  // Active deliveries an administrator could proactively re-target (no pending alert yet).
  const reroutable = rescue.active.filter((c) => !c.alert && !c.handoverStatus);

  return (
    <div className="mx-auto max-w-7xl px-5">
      <PageHeader
        eyebrow="Donation Rescue Network"
        title="Donation Rescue Center"
        subtitle="When plans change, donations still arrive somewhere useful. Reroutes always wait for the volunteer's approval, quantities stay reserved, and every destination is kept in the bundle's history."
        art={<RescueRing width={140} />}
      />

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          { l: 'Need attention', v: rescue.attention.length },
          { l: 'Pending approvals', v: rescue.proposals.length },
          { l: 'Active handovers', v: rescue.handovers.length },
          { l: 'Rescued deliveries', v: rescue.rescued.length },
          { l: 'Pieces rescued', v: rescue.rescuedUnits },
        ].map((x) => (
          <div key={x.l} className="rounded-[1.4rem] border border-line bg-white p-4">
            <dd className="font-display text-3xl font-extrabold"><CountUp value={x.v} /></dd>
            <dt className="text-xs font-semibold text-earth-soft">{x.l}</dt>
          </div>
        ))}
      </dl>

      <section className="mt-10">
        <SectionTitle title="Deliveries requiring attention" subtitle="A shelter's needs changed, or an administrator proposed a better destination" />
        {rescue.attention.length === 0 ? (
          <EmptyState art={<RescueRing width={90} />} title="Every delivery is on track">When a shelter's request changes mid-route, it shows up here instantly.</EmptyState>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {rescue.attention.map((c) => {
              const mine = c.volunteerId === actor.id;
              const suggested = c.suggestedNeedId ? idx.needs.get(c.suggestedNeedId) : undefined;
              const to = suggested ? idx.shelters.get(suggested.shelterId) : undefined;
              return (
                <Reveal key={c.id}>
                  <article className="card h-full border-mustard p-5">
                    <div className="flex items-center gap-3">
                      <Avatar name={c.volunteerName} size={36} />
                      <div className="min-w-0 flex-1">
                        <div className="font-display font-bold">{label(c)}</div>
                        <div className="text-xs text-earth-soft">{c.volunteerName} · {c.status === 'PICKED_UP' ? 'on the road' : 'not picked up yet'}</div>
                      </div>
                      <span className={`chip ${c.alert === 'REROUTE_PROPOSED' ? 'bg-mustard text-earth' : 'bg-peach text-terracotta-800'}`}>{c.alert === 'REROUTE_PROPOSED' ? 'Proposal' : 'Need changed'}</span>
                    </div>
                    <p className="mt-3 text-sm text-earth">{c.alertMessage}</p>
                    <div className="mt-3 flex items-center gap-2 text-sm">
                      <span className="rounded-full bg-cream px-3 py-1">{shelterOf(c.shelterId)}</span>
                      {to && (
                        <>
                          <ArrowRight className="size-4 text-terracotta" />
                          <span className="rounded-full bg-forest-soft px-3 py-1 text-forest">{to.name} · priority {scoreOf.get(to.id)?.score ?? '–'}</span>
                        </>
                      )}
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {mine && suggested && (
                        <Button size="sm" variant="primary" icon={<Check className="size-4" />} disabled={busy === c.id} onClick={() => act(c.id, 'Reroute approved', () => api.rerouteClaim(actor, { claimId: c.id, newNeedId: suggested.id }))}>Approve</Button>
                      )}
                      {mine && <Button size="sm" variant="secondary" icon={<Route className="size-4" />} onClick={() => setRerouteFor(c)}>Choose another</Button>}
                      {mine && c.alert !== 'NEED_CANCELLED' && (
                        <Button size="sm" variant="ghost" icon={<X className="size-4" />} disabled={busy === c.id} onClick={() => act(c.id, 'Kept destination', () => api.acknowledgeAlert(actor, { claimId: c.id }))}>Decline</Button>
                      )}
                      {!mine && canCoordinate && suggested && (
                        <Button size="sm" variant="secondary" icon={<Truck className="size-4" />} disabled={busy === c.id} onClick={() => act(c.id, 'Administrator override', () => api.rerouteClaim(actor, { claimId: c.id, newNeedId: suggested.id }))}>Override: reroute now</Button>
                      )}
                      {!mine && !canCoordinate && <span className="text-xs text-earth-soft">Waiting for {c.volunteerName} to decide.</span>}
                      <Button size="sm" variant="ghost" iconAfter={<ArrowRight className="size-4" />} onClick={() => go(`pickups/${c.bundleId}`)}>Details</Button>
                    </div>
                  </article>
                </Reveal>
              );
            })}
          </div>
        )}
      </section>

      <section className="mt-10">
        <SectionTitle title="Rescue Relay handovers" subtitle="A volunteer can't finish; another one takes over and the delivery continues" />
        {rescue.handovers.length === 0 ? (
          <p className="rounded-[1.6rem] border-2 border-dashed border-line p-6 text-sm text-earth-soft">No handovers right now.</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {rescue.handovers.map((c) => {
              const mine = c.volunteerId === actor.id;
              const tooBig = me && c.quantity > me.capacity;
              return (
                <article key={c.id} className="card p-5">
                  <div className="flex items-center gap-3">
                    <Handshake className="size-6 text-terracotta-700" />
                    <div className="flex-1">
                      <div className="font-display font-bold">{label(c)}</div>
                      <div className="text-xs text-earth-soft">from {c.volunteerName} · requested {c.handoverRequestedAt ? timeAgo(c.handoverRequestedAt) : ''} · to {shelterOf(c.shelterId)}</div>
                    </div>
                    <span className="chip bg-mustard-soft text-earth">{c.handoverStatus === 'REQUESTED' ? 'Looking for a volunteer' : `${c.handoverToName} accepted`}</span>
                  </div>
                  {c.handoverNote && <p className="mt-2 text-sm italic text-earth-soft">“{c.handoverNote}”</p>}
                  <div className="mt-4 flex flex-wrap gap-2">
                    {c.handoverStatus === 'REQUESTED' && !mine && (
                      <Button size="sm" variant="primary" icon={<Handshake className="size-4" />} disabled={busy === c.id || !!tooBig} onClick={() => act(c.id, 'Handover accepted', () => api.op('acceptHandover', actor, { claimId: c.id }))}>
                        {tooBig ? `Over your ${me!.capacity}-piece capacity` : "I'll take it over"}
                      </Button>
                    )}
                    {c.handoverStatus === 'ACCEPTED' && (mine || canCoordinate) && (
                      <Button size="sm" variant="forest" icon={<Check className="size-4" />} disabled={busy === c.id} onClick={() => act(c.id, 'Handover confirmed', () => api.op('confirmHandover', actor, { claimId: c.id }))}>Confirm transfer</Button>
                    )}
                    <Button size="sm" variant="ghost" iconAfter={<ArrowRight className="size-4" />} onClick={() => go(`pickups/${c.bundleId}`)}>Details</Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {canCoordinate && (
        <section className="mt-10">
          <SectionTitle title="Propose a reroute (administrator)" subtitle="Active deliveries. The volunteer gets the proposal and decides." />
          <div className="card divide-y divide-line">
            {reroutable.length === 0 && <p className="p-5 text-sm text-earth-soft">No active deliveries.</p>}
            {reroutable.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
                <Avatar name={c.volunteerName} size={30} />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{label(c)}</div>
                  <div className="text-earth-soft">{c.volunteerName} → {shelterOf(c.shelterId)}</div>
                </div>
                <Button size="sm" variant="secondary" icon={<Route className="size-4" />} onClick={() => setProposeFor(c)}>Propose reroute</Button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mt-10">
        <SectionTitle title="Successfully rescued deliveries" subtitle="Delivered after a reroute or a handover. Original and final destinations are both kept." />
        <div className="card divide-y divide-line">
          {rescue.rescued.length === 0 && <p className="p-5 text-sm text-earth-soft">None yet.</p>}
          {rescue.rescued.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
              <LifeBuoy className="size-5 text-forest" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{label(c)}</div>
                <div className="text-earth-soft">
                  {c.originalShelterId && c.originalShelterId !== c.shelterId ? `${shelterOf(c.originalShelterId)} → ${shelterOf(c.shelterId)}` : shelterOf(c.shelterId)}
                  {c.previousVolunteers ? ` · relay ${c.previousVolunteers} → ${c.volunteerName}` : ` · ${c.volunteerName}`}
                  {c.deliveredAt ? ` · ${timeAgo(c.deliveredAt)}` : ''}
                </div>
              </div>
              {c.isDemo && <span className="chip bg-mustard-soft text-earth">demo data</span>}
              <a href={`#/passport/${c.bundleId}`} className="font-bold text-terracotta-700 hover:underline">Passport</a>
            </div>
          ))}
        </div>
      </section>

      <ModalSlot>
        {proposeFor && <RerouteModal key="p" claim={proposeFor} propose onClose={() => setProposeFor(null)} />}
        {rerouteFor && <RerouteModal key="r" claim={rerouteFor} onClose={() => setRerouteFor(null)} />}
      </ModalSlot>
    </div>
  );
}
