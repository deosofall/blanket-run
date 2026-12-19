import { useState } from 'react';
import type { ShelterNeed } from '../../shared/domain';
import { URGENCY_WEIGHT, isActiveClaim, kindLabel, remainingOf } from '../../shared/domain';
import { ActivityFeed } from '../components/ActivityFeed';
import { IconBlanket, IconHome, IconJacket, IconRoute, IconShield, IconCheck } from '../components/Icons';
import { MapView } from '../components/MapView';
import { FindBundleModal } from '../components/modals';
import { NeedProgress, SectionHead, UrgencyBadge } from '../components/ui';
import { indexSnapshot, isToday } from '../lib/format';
import { useApp } from '../state/AppContext';

export function Dashboard({ go }: { go: (view: string) => void }) {
  const { snapshot } = useApp();
  const idx = indexSnapshot(snapshot);
  const [fill, setFill] = useState<ShelterNeed | null>(null);

  const available = snapshot.bundles.filter((b) => b.status === 'AVAILABLE');
  const blankets = available.filter((b) => b.kind === 'BLANKET').reduce((s, b) => s + b.quantity, 0);
  const jackets = available.filter((b) => b.kind === 'JACKET').reduce((s, b) => s + b.quantity, 0);
  const openNeeds = snapshot.needs.filter((n) => n.status === 'OPEN' && remainingOf(n) > 0);
  const stillNeeded = openNeeds.reduce((s, n) => s + remainingOf(n), 0);
  const active = snapshot.claims.filter(isActiveClaim);
  const alerts = active.filter((c) => c.alert).length;
  const deliveredToday = snapshot.claims.filter((c) => c.status === 'DELIVERED' && isToday(c.deliveredAt)).reduce((s, c) => s + (c.deliveredQuantity ?? c.quantity), 0);
  const conflicts = snapshot.activity.filter((a) => a.severity === 'CONFLICT' && isToday(a.createdAt)).length;

  const urgent = [...openNeeds].sort((a, b) => URGENCY_WEIGHT[b.urgency] - URGENCY_WEIGHT[a.urgency] || remainingOf(b) - remainingOf(a)).slice(0, 6);

  const tiles = [
    { label: 'Blankets in stock', value: blankets, icon: <IconBlanket />, tone: 'amber', to: 'stock' },
    { label: 'Jackets in stock', value: jackets, icon: <IconJacket />, tone: 'indigo', to: 'stock' },
    { label: 'Still needed at shelters', value: stillNeeded, icon: <IconHome />, tone: 'rose', to: 'shelters', sub: `${openNeeds.length} open requests` },
    { label: 'Pickups in progress', value: active.length, icon: <IconRoute />, tone: 'blue', to: 'runs', sub: alerts ? `${alerts} need attention` : 'all on track' },
    { label: 'Delivered today', value: deliveredToday, icon: <IconCheck />, tone: 'green', to: 'shelters', sub: 'pieces handed over' },
    { label: 'Double-claims prevented', value: conflicts, icon: <IconShield />, tone: 'slate', to: 'lab', sub: 'today' },
  ];

  return (
    <div className="view">
      <SectionHead title="Live board" subtitle="Everything that is in stock, asked for, and on the move right now. Updates live for every volunteer." />

      <div className="tiles">
        {tiles.map((t) => (
          <button key={t.label} className={`tile tone-${t.tone}`} onClick={() => go(t.to)}>
            <span className="tile-icon">{t.icon}</span>
            <span className="tile-value">{t.value}</span>
            <span className="tile-label">{t.label}</span>
            {t.sub && <span className={`tile-sub ${t.label.startsWith('Pickups') && alerts ? 'warn' : ''}`}>{t.sub}</span>}
          </button>
        ))}
      </div>

      <div className="grid-main">
        <section className="card card-flush">
          <MapView snapshot={snapshot} height={440} />
        </section>
        <section className="card feed-card">
          <header className="card-head">
            <h2>Activity</h2>
            <span className="live-dot">live</span>
          </header>
          <ActivityFeed items={snapshot.activity} limit={25} />
        </section>
      </div>

      <section className="card">
        <header className="card-head">
          <h2>Most urgent requests</h2>
          <button className="btn btn-link" onClick={() => go('shelters')}>All shelters →</button>
        </header>
        {urgent.length === 0 ? (
          <p className="muted pad">Every request is covered. 🎉</p>
        ) : (
          <div className="urgent-list">
            {urgent.map((n) => (
              <div key={n.id} className="urgent-row">
                <div className="urgent-main">
                  <div className="urgent-title">
                    <UrgencyBadge urgency={n.urgency} />
                    <strong>{idx.shelters.get(n.shelterId)?.name}</strong>
                  </div>
                  <div className="muted small">{kindLabel(n.kind, n.fit, n.requested)} requested{n.note ? ` · ${n.note}` : ''}</div>
                  <NeedProgress need={n} compact />
                </div>
                <div className="urgent-side">
                  <span className="big-num">{remainingOf(n)}</span>
                  <span className="muted small">to go</span>
                </div>
                <button className="btn btn-primary btn-sm" onClick={() => setFill(n)}>Find a bundle</button>
              </div>
            ))}
          </div>
        )}
      </section>
      {fill && <FindBundleModal need={fill} onClose={() => setFill(null)} />}
    </div>
  );
}
