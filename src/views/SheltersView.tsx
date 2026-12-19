import { useState } from 'react';
import type { ShelterNeed } from '../../shared/domain';
import { URGENCY_WEIGHT, isActiveClaim, kindLabel, remainingOf } from '../../shared/domain';
import { IconHome, IconPin, IconPlus, KindIcon } from '../components/Icons';
import { CreateNeedModal, FindBundleModal, NeedEditor } from '../components/modals';
import { Empty, NeedProgress, SectionHead, UrgencyBadge } from '../components/ui';
import { timeAgo } from '../lib/format';
import { useApp } from '../state/AppContext';

export function SheltersView() {
  const { snapshot, canCoordinate } = useApp();
  const [editing, setEditing] = useState<ShelterNeed | null>(null);
  const [filling, setFilling] = useState<ShelterNeed | null>(null);
  const [creating, setCreating] = useState<string | null | undefined>(undefined);
  const [showClosed, setShowClosed] = useState(false);

  // Shelters with the most urgent unmet need first
  const shelterScore = (id: string) =>
    Math.max(0, ...snapshot.needs.filter((n) => n.shelterId === id && n.status === 'OPEN' && remainingOf(n) > 0).map((n) => URGENCY_WEIGHT[n.urgency]));
  const shelters = [...snapshot.shelters].sort((a, b) => shelterScore(b.id) - shelterScore(a.id));

  return (
    <div className="view">
      <SectionHead
        title="Shelters"
        subtitle="What each shelter asked for, what is already on the way, and what has arrived."
        actions={
          <>
            <label className="toggle">
              <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> Show filled & cancelled
            </label>
            {canCoordinate && (
              <button className="btn btn-primary" onClick={() => setCreating(null)}>
                <IconPlus size={16} /> Post request
              </button>
            )}
          </>
        }
      />

      {shelters.length === 0 && <Empty icon={<IconHome size={28} />} title="No shelters yet" />}

      <div className="shelter-grid">
        {shelters.map((s) => {
          const needs = snapshot.needs
            .filter((n) => n.shelterId === s.id && (showClosed || n.status === 'OPEN'))
            .sort((a, b) => URGENCY_WEIGHT[b.urgency] - URGENCY_WEIGHT[a.urgency]);
          const inbound = snapshot.claims.filter((c) => c.shelterId === s.id && isActiveClaim(c));
          return (
            <section key={s.id} className="card shelter-card">
              <header className="point-head">
                <div>
                  <h2>{s.name}</h2>
                  <div className="muted small point-meta">
                    <span><IconPin size={13} /> {s.address}</span>
                    <span>{s.beds} beds</span>
                  </div>
                </div>
                {inbound.length > 0 && <span className="badge badge-blue">{inbound.length} on the way</span>}
              </header>

              {needs.length === 0 && <p className="muted small pad">No open requests.</p>}
              <ul className="need-list">
                {needs.map((n) => {
                  const remaining = remainingOf(n);
                  const flagged = inbound.filter((c) => c.needId === n.id && c.alert).length;
                  return (
                    <li key={n.id} className={`need-row need-${n.status.toLowerCase()}`}>
                      <div className="need-top">
                        <span className={`kind-chip kind-${n.kind.toLowerCase()}`}><KindIcon kind={n.kind} size={16} /></span>
                        <div className="need-title">
                          <strong>{kindLabel(n.kind, n.fit, n.requested)}</strong>
                          <div className="muted small">
                            {n.status !== 'OPEN' ? n.status.toLowerCase() + ' · ' : ''}
                            updated {timeAgo(n.updatedAt)}
                            {n.updatedByName ? ` by ${n.updatedByName}` : ''}
                          </div>
                        </div>
                        <UrgencyBadge urgency={n.urgency} />
                      </div>
                      {n.note && <p className="need-note">“{n.note}”</p>}
                      <NeedProgress need={n} />
                      {flagged > 0 && <div className="mini-alert">{flagged} volunteer{flagged > 1 ? 's were' : ' was'} alerted to reroute</div>}
                      <div className="need-actions">
                        {n.status === 'OPEN' && remaining > 0 && (
                          <button className="btn btn-primary btn-sm" onClick={() => setFilling(n)}>Find a bundle</button>
                        )}
                        {canCoordinate && (
                          <button className="btn btn-ghost btn-sm" onClick={() => setEditing(n)}>Update request</button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
              {canCoordinate && (
                <button className="btn btn-link small" onClick={() => setCreating(s.id)}>
                  <IconPlus size={14} /> New request for this shelter
                </button>
              )}
            </section>
          );
        })}
      </div>

      {editing && <NeedEditor need={editing} onClose={() => setEditing(null)} />}
      {filling && <FindBundleModal need={filling} onClose={() => setFilling(null)} />}
      {creating !== undefined && <CreateNeedModal shelterId={creating ?? undefined} onClose={() => setCreating(undefined)} />}
    </div>
  );
}
