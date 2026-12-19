import { useState } from 'react';
import type { Bundle, ItemKind } from '../../shared/domain';
import { kindLabel } from '../../shared/domain';
import { IconBox, IconClock, IconPin, IconPlus, KindIcon } from '../components/Icons';
import { AddBundleModal, ClaimModal } from '../components/modals';
import { BundleStatusBadge, Empty, SectionHead } from '../components/ui';
import { useApp } from '../state/AppContext';

type KindFilter = 'ALL' | ItemKind;

export function StockView() {
  const { snapshot, actor, canCoordinate } = useApp();
  const [kind, setKind] = useState<KindFilter>('ALL');
  const [onlyAvailable, setOnlyAvailable] = useState(true);
  const [claiming, setClaiming] = useState<Bundle | null>(null);
  const [adding, setAdding] = useState<string | null | undefined>(undefined);

  const visible = (b: Bundle) => (kind === 'ALL' || b.kind === kind) && (!onlyAvailable || b.status === 'AVAILABLE' || b.claimedByName === actor.name);

  return (
    <div className="view">
      <SectionHead
        title="Collection points"
        subtitle="Donated bundles waiting for a volunteer. Claiming one reserves it for you instantly; nobody else can take it."
        actions={
          canCoordinate && (
            <button className="btn btn-primary" onClick={() => setAdding(null)}>
              <IconPlus size={16} /> Log donation
            </button>
          )
        }
      />

      <div className="filters">
        <div className="segmented" role="tablist">
          {(['ALL', 'BLANKET', 'JACKET'] as KindFilter[]).map((k) => (
            <button key={k} className={kind === k ? 'active' : ''} onClick={() => setKind(k)}>
              {k === 'ALL' ? 'Everything' : k === 'BLANKET' ? 'Blankets' : 'Jackets'}
            </button>
          ))}
        </div>
        <label className="toggle">
          <input type="checkbox" checked={onlyAvailable} onChange={(e) => setOnlyAvailable(e.target.checked)} /> Only show what's available
        </label>
      </div>

      {snapshot.collectionPoints.length === 0 && <Empty icon={<IconBox size={28} />} title="No collection points yet" />}

      <div className="point-grid">
        {snapshot.collectionPoints.map((p) => {
          const all = snapshot.bundles.filter((b) => b.collectionPointId === p.id);
          const rows = all.filter(visible).sort((a, b) => Number(b.status === 'AVAILABLE') - Number(a.status === 'AVAILABLE') || b.quantity - a.quantity);
          const avail = all.filter((b) => b.status === 'AVAILABLE');
          const units = (k: ItemKind) => avail.filter((b) => b.kind === k).reduce((s, b) => s + b.quantity, 0);
          return (
            <section key={p.id} className="card point-card">
              <header className="point-head">
                <div>
                  <h2>{p.name}</h2>
                  <div className="muted small point-meta">
                    <span><IconPin size={13} /> {p.address}</span>
                    <span><IconClock size={13} /> {p.hours}</span>
                  </div>
                </div>
                <div className="point-stock">
                  <span className="stock-pill kind-blanket"><KindIcon kind="BLANKET" size={14} /> {units('BLANKET')}</span>
                  <span className="stock-pill kind-jacket"><KindIcon kind="JACKET" size={14} /> {units('JACKET')}</span>
                </div>
              </header>
              {rows.length === 0 ? (
                <p className="muted small pad">Nothing matching here right now.</p>
              ) : (
                <ul className="bundle-list">
                  {rows.map((b) => (
                    <li key={b.id} className={`bundle-row status-${b.status.toLowerCase()}`}>
                      <span className={`kind-chip kind-${b.kind.toLowerCase()}`}><KindIcon kind={b.kind} size={16} /></span>
                      <div className="bundle-main">
                        <div className="bundle-title">
                          <strong>{b.label}</strong> · {kindLabel(b.kind, b.fit, b.quantity)}
                        </div>
                        <div className="muted small">
                          {b.condition.toLowerCase()}
                          {b.notes ? ` · ${b.notes}` : ''}
                          {b.claimedByName && b.status !== 'AVAILABLE' ? ` · ${b.claimedByName === actor.name ? 'you' : b.claimedByName}` : ''}
                        </div>
                      </div>
                      {b.status === 'AVAILABLE' ? (
                        <button className="btn btn-primary btn-sm" onClick={() => setClaiming(b)}>Claim</button>
                      ) : (
                        <BundleStatusBadge status={b.status} />
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {canCoordinate && (
                <button className="btn btn-link small" onClick={() => setAdding(p.id)}>
                  <IconPlus size={14} /> Log a bundle here
                </button>
              )}
            </section>
          );
        })}
      </div>

      {claiming && <ClaimModal bundle={claiming} onClose={() => setClaiming(null)} />}
      {adding !== undefined && <AddBundleModal collectionPointId={adding ?? undefined} onClose={() => setAdding(undefined)} />}
    </div>
  );
}
