import { useEffect, useState } from 'react';
import type { Claim } from '../../shared/domain';
import { isActiveClaim, kindLabel, rankNeedsForBundle } from '../../shared/domain';
import { IconAlert, IconCheck, IconClock, IconPin, IconRoute, KindIcon } from '../components/Icons';
import { MapView } from '../components/MapView';
import { Modal, ClaimStatusBadge, Empty, SectionHead, UrgencyBadge } from '../components/ui';
import { countdown, indexSnapshot, timeAgo } from '../lib/format';
import { useApp } from '../state/AppContext';

export function MyRunsView({ go }: { go: (v: string) => void }) {
  const { snapshot, actor, canCoordinate } = useApp();
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 20_000);
    return () => window.clearInterval(t);
  }, []);

  const mine = (c: Claim) => scope === 'all' || c.volunteerId === actor.id;
  const active = snapshot.claims.filter((c) => isActiveClaim(c) && mine(c)).sort((a, b) => Number(!!b.alert) - Number(!!a.alert) || a.createdAt.localeCompare(b.createdAt));
  const done = snapshot.claims
    .filter((c) => !isActiveClaim(c) && mine(c))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 12);

  return (
    <div className="view">
      <SectionHead
        title={scope === 'mine' ? 'My runs' : 'All pickups'}
        subtitle="Claimed → picked up → delivered. If a shelter changes its request while you are on the road, you'll see it here immediately."
        actions={
          canCoordinate && (
            <div className="segmented">
              <button className={scope === 'mine' ? 'active' : ''} onClick={() => setScope('mine')}>Mine</button>
              <button className={scope === 'all' ? 'active' : ''} onClick={() => setScope('all')}>Everyone's</button>
            </div>
          )
        }
      />

      {active.length === 0 ? (
        <Empty icon={<IconRoute size={28} />} title="No active pickups">
          Claim a bundle from <button className="btn btn-link inline" onClick={() => go('stock')}>a collection point</button> or help{' '}
          <button className="btn btn-link inline" onClick={() => go('shelters')}>a shelter</button>.
        </Empty>
      ) : (
        <div className="runs-layout">
          <div className="run-list">
            {active.map((c) => (
              <RunCard key={c.id} claim={c} showOwner={scope === 'all'} />
            ))}
          </div>
          <section className="card card-flush runs-map">
            <MapView snapshot={snapshot} height={420} focusClaimIds={active.map((c) => c.id)} />
          </section>
        </div>
      )}

      {done.length > 0 && (
        <section className="card">
          <header className="card-head">
            <h2>Recent</h2>
          </header>
          <ul className="history">
            {done.map((c) => {
              const idx = indexSnapshot(snapshot);
              const b = idx.bundles.get(c.bundleId);
              return (
                <li key={c.id}>
                  <ClaimStatusBadge status={c.status} />
                  <span>
                    {b?.label} · {b ? kindLabel(b.kind, b.fit, c.deliveredQuantity ?? c.quantity) : ''} → {idx.shelters.get(c.shelterId)?.name}
                    {scope === 'all' ? ` · ${c.volunteerName}` : ''}
                  </span>
                  <time className="muted small">{timeAgo(c.updatedAt)}</time>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function RunCard({ claim, showOwner }: { claim: Claim; showOwner: boolean }) {
  const { snapshot, api, actor, run } = useApp();
  const idx = indexSnapshot(snapshot);
  const bundle = idx.bundles.get(claim.bundleId);
  const point = idx.points.get(claim.collectionPointId);
  const shelter = idx.shelters.get(claim.shelterId);
  const need = idx.needs.get(claim.needId);
  const suggested = claim.suggestedNeedId ? idx.needs.get(claim.suggestedNeedId) : undefined;
  const suggestedShelter = suggested ? idx.shelters.get(suggested.shelterId) : undefined;
  const [busy, setBusy] = useState(false);
  const [delivering, setDelivering] = useState(false);
  const [deliveredQty, setDeliveredQty] = useState(claim.quantity);
  const [choosing, setChoosing] = useState(false);

  const act = async (label: string, fn: () => Promise<import('../../shared/domain').OpResult>) => {
    setBusy(true);
    await run(label, fn);
    setBusy(false);
  };

  const step = claim.status === 'CLAIMED' ? 1 : 2;

  return (
    <article className={`card run-card ${claim.alert ? 'run-alert' : ''}`}>
      {claim.alert && (
        <div className="run-alert-banner">
          <IconAlert size={18} />
          <div>
            <strong>{claim.alert === 'NEED_CANCELLED' ? 'Request cancelled mid-route' : 'Shelter needs changed mid-route'}</strong>
            <p>{claim.alertMessage}</p>
            <div className="alert-actions">
              {suggested && suggestedShelter && suggested.status === 'OPEN' && (
                <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => act('Rerouted', () => api.rerouteClaim(actor, { claimId: claim.id, newNeedId: suggested.id }))}>
                  Reroute to {suggestedShelter.name}
                </button>
              )}
              <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setChoosing(true)}>Choose another shelter</button>
              {claim.alert === 'NEED_REDUCED' && (
                <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => act('Continuing', () => api.acknowledgeAlert(actor, { claimId: claim.id }))}>
                  Deliver anyway
                </button>
              )}
              <button className="btn btn-ghost btn-sm danger" disabled={busy} onClick={() => act('Released', () => api.releaseClaim(actor, { claimId: claim.id, reason: 'shelter request changed' }))}>
                Return to stock
              </button>
            </div>
          </div>
        </div>
      )}

      <header className="run-head">
        {bundle && <span className={`kind-chip kind-${bundle.kind.toLowerCase()}`}><KindIcon kind={bundle.kind} size={18} /></span>}
        <div>
          <h3>{bundle ? `${bundle.label} · ${kindLabel(bundle.kind, bundle.fit, bundle.quantity)}` : 'Bundle'}</h3>
          <div className="muted small">
            {showOwner ? `${claim.volunteerName} · ` : ''}claimed {timeAgo(claim.createdAt)} · counts {claim.pledged} toward the request
          </div>
        </div>
        <ClaimStatusBadge status={claim.status} />
      </header>

      <ol className="route">
        <li className={step >= 1 ? 'done' : ''}>
          <span className="route-dot" />
          <div>
            <div className="route-label">Pick up from</div>
            <strong>{point?.name}</strong>
            <div className="muted small"><IconPin size={12} /> {point?.address} · {point?.hours}</div>
          </div>
        </li>
        <li className={step >= 2 ? 'done' : ''}>
          <span className="route-dot" />
          <div>
            <div className="route-label">Deliver to</div>
            <strong>{shelter?.name}</strong> {need?.status === 'OPEN' && <UrgencyBadge urgency={need.urgency} />}
            <div className="muted small"><IconPin size={12} /> {shelter?.address} · {shelter?.contact}</div>
          </div>
        </li>
      </ol>

      <footer className="run-actions">
        {claim.status === 'CLAIMED' && (
          <span className="hold muted small"><IconClock size={13} /> Hold: {countdown(claim.expiresAt)}</span>
        )}
        <div className="spacer" />
        {claim.status === 'CLAIMED' && (
          <>
            <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => act('Released', () => api.releaseClaim(actor, { claimId: claim.id, reason: 'changed plans' }))}>
              Release
            </button>
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => act('Picked up', () => api.markPickedUp(actor, { claimId: claim.id }))}>
              <IconRoute size={15} /> I've picked it up
            </button>
          </>
        )}
        {claim.status === 'PICKED_UP' && !delivering && (
          <button className="btn btn-success btn-sm" disabled={busy} onClick={() => setDelivering(true)}>
            <IconCheck size={15} /> Mark delivered
          </button>
        )}
        {claim.status === 'PICKED_UP' && delivering && (
          <div className="deliver-form">
            <label>
              Pieces handed over
              <input type="number" min={0} max={claim.quantity} value={deliveredQty} onChange={(e) => setDeliveredQty(Number(e.target.value))} />
            </label>
            <button className="btn btn-ghost btn-sm" onClick={() => setDelivering(false)}>Back</button>
            <button className="btn btn-success btn-sm" disabled={busy} onClick={() => act('Delivered', () => api.confirmDelivery(actor, { claimId: claim.id, deliveredQuantity: deliveredQty }))}>
              Confirm delivery
            </button>
          </div>
        )}
      </footer>

      {choosing && bundle && point && (
        <RerouteModal claim={claim} onClose={() => setChoosing(false)} options={rankNeedsForBundle({ ...bundle, quantity: claim.quantity }, point, snapshot.needs, snapshot.shelters, claim.needId)} />
      )}
    </article>
  );
}

function RerouteModal({ claim, options, onClose }: { claim: Claim; options: ReturnType<typeof rankNeedsForBundle>; onClose: () => void }) {
  const { api, actor, run } = useApp();
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Reroute this bundle" subtitle="Shelters that still need what you are carrying" onClose={onClose}>
      {options.length === 0 ? (
        <div className="callout callout-info">No other shelter needs this right now. You can deliver anyway or return it to stock.</div>
      ) : (
        <div className="choice-list">
          {options.map((m) => (
            <div key={m.need.id} className="choice">
              <div className="choice-main">
                <div className="choice-title">{m.shelter.name}</div>
                <div className="choice-meta">
                  <UrgencyBadge urgency={m.need.urgency} />
                  <span>needs {m.remaining} more</span>
                  <span><IconPin size={13} /> {m.distanceKm.toFixed(1)} km from pickup</span>
                </div>
              </div>
              <button
                className="btn btn-primary btn-sm"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  const r = await run('Rerouted', () => api.rerouteClaim(actor, { claimId: claim.id, newNeedId: m.need.id }));
                  setBusy(false);
                  if (r.ok) onClose();
                }}
              >
                Go here
              </button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
