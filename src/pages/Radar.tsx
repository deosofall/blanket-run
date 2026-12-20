import { motion } from 'framer-motion';
import { Clock, HandHeart, PackagePlus, Radar as RadarIcon, Settings2, Undo2, Warehouse } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import type { Bundle } from '../../shared/domain';
import { kindLabel } from '../../shared/domain';
import { RadarDish } from '../components/illustrations';
import { ClaimModal } from '../components/modals';
import { Button, CountUp, Reveal } from '../components/motion';
import { Callout, EmptyState, KindToken, ModalSlot, PageHeader, SectionTitle, Skeleton } from '../components/ui';
import { indexSnapshot } from '../lib/format';
import { go } from '../lib/router';
import { useSmartWarmth } from '../lib/smart';
import { useApp } from '../state/AppContext';

const MapView = lazy(() => import('../components/MapView'));

export default function Radar() {
  const { snapshot, api, actor, run, canCoordinate } = useApp();
  const { radar } = useSmartWarmth();
  const idx = indexSnapshot(snapshot);
  const [busy, setBusy] = useState<string | null>(null);
  const [claiming, setClaiming] = useState<Bundle | null>(null);
  const settings = snapshot.settings;
  const allocated = snapshot.bundles.filter((b) => b.status === 'AVAILABLE' && b.allocatedNeedId);
  const links = radar.recommendations.slice(0, 12).map((r) => ({ from: r.point, to: r.shelter, label: `${r.bundle.label}: ${r.units} → ${r.shelter.name}` }));

  const allocate = async (bundleId: string, needId: string | null) => {
    setBusy(bundleId);
    await run(needId ? 'Pickup opportunity created' : 'Opportunity withdrawn', () => api.op('allocateBundle', actor, { bundleId, needId }));
    setBusy(null);
  };

  return (
    <div className="mx-auto max-w-7xl px-5">
      <PageHeader
        eyebrow="Warmth Recovery Radar"
        title="No blanket forgotten"
        subtitle={`Usable donations unclaimed for ${settings.idleDays}+ days are flagged and matched with shelters that need them. Reserved, damaged or already-allocated stock is never counted as idle.`}
        art={<RadarDish width={140} />}
        actions={
          canCoordinate && (
            <>
              <Button variant="secondary" icon={<RadarIcon className="size-4" />} onClick={() => run('Radar scan', () => api.op('scanIdleInventory', actor, {}))}>Run scan and alert admins</Button>
              <Button variant="ghost" icon={<Settings2 className="size-4" />} onClick={() => go('settings')}>Thresholds</Button>
            </>
          )
        }
      />

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          { l: 'Idle donations', v: radar.idle.length },
          { l: 'Idle pieces', v: radar.idleUnits },
          { l: 'Unclaimed usable pieces', v: radar.usableUnits },
          { l: 'Recommended pickups', v: radar.recommendations.length },
        ].map((x) => (
          <div key={x.l} className="rounded-[1.4rem] border border-line bg-white p-4">
            <dd className="font-display text-3xl font-extrabold"><CountUp value={x.v} /></dd>
            <dt className="text-xs font-semibold text-earth-soft">{x.l}</dt>
          </div>
        ))}
        <div className="col-span-2 rounded-[1.4rem] bg-forest p-4 text-cream md:col-span-1">
          <dd className="font-display text-3xl font-extrabold text-mustard">+{Math.round(radar.utilizationGain * 100)}%</dd>
          <dt className="text-xs font-semibold text-cream/80">of idle stock would be put to use by these matches</dt>
        </div>
      </dl>

      <section className="mt-8 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="card overflow-hidden p-2">
          <Suspense fallback={<Skeleton className="h-[460px]" />}>
            <MapView snapshot={snapshot} height={460} focusClaimIds={[]} links={links} />
          </Suspense>
        </div>
        <div className="grid content-start gap-4">
          <div className="card p-5">
            <h2 className="flex items-center gap-2 font-extrabold"><Clock className="size-5 text-terracotta-700" />Long-idle inventory</h2>
            <ul className="mt-3 grid gap-2 text-sm">
              {radar.idle.length === 0 && <li className="text-earth-soft">Nothing has been waiting too long. Lovely.</li>}
              {radar.idle.map((i) => (
                <li key={i.bundle.id} className="flex items-center justify-between gap-2 rounded-xl bg-cream px-3 py-2">
                  <span><a className="font-semibold hover:underline" href={`#/passport/${i.bundle.id}`}>{i.bundle.label}</a> · {kindLabel(i.bundle.kind, i.bundle.fit, i.bundle.quantity)}</span>
                  <span className="shrink-0 text-earth-soft">{Math.floor(i.idleDays)}d at {i.point.neighborhood}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="card p-5">
            <h2 className="flex items-center gap-2 font-extrabold"><Warehouse className="size-5 text-forest" />Excess at collection points</h2>
            <ul className="mt-3 grid gap-2 text-sm">
              {radar.excess.length === 0 && <li className="text-earth-soft">No point is above {settings.excessUnits} usable pieces.</li>}
              {radar.excess.map((x) => (
                <li key={x.point.id} className="flex justify-between gap-2 rounded-xl bg-mustard-soft px-3 py-2">
                  <span className="font-semibold">{x.point.name}</span>
                  <span className="shrink-0">{x.usable} pcs (+{x.over})</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="mt-10">
        <SectionTitle title="Potential donation matches" subtitle="Ranked by Warmth Priority, usefulness and distance. Every match explains itself." />
        {radar.recommendations.length === 0 ? (
          <EmptyState art={<RadarDish width={100} sweep={false} />} title="No matches right now">Every usable bundle is either reserved or no shelter needs it yet.</EmptyState>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {radar.recommendations.map((r, i) => (
              <Reveal key={r.bundle.id} delay={Math.min(i, 6) * 0.04}>
                <motion.article whileHover={{ y: -4 }} className={`card h-full p-5 ${r.isIdle ? 'border-mustard' : ''}`}>
                  <div className="flex items-start gap-3">
                    <KindToken kind={r.bundle.kind} size={46} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-extrabold">{r.bundle.label} → {r.shelter.name}</h3>
                        {r.isIdle && <span className="chip bg-mustard text-earth">idle {Math.floor(r.idleDays)}d</span>}
                      </div>
                      <p className="mt-1 text-sm text-earth-soft">{r.reason}</p>
                      <p className="mt-2 text-xs text-earth-faint">{r.units} of {r.bundle.quantity} pieces count toward the request · {r.km.toFixed(1)} km · priority {Math.round(r.priorityScore)}</p>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {canCoordinate ? (
                      <Button size="sm" variant="primary" icon={<PackagePlus className="size-4" />} disabled={busy === r.bundle.id} onClick={() => allocate(r.bundle.id, r.need.id)}>Create pickup opportunity</Button>
                    ) : (
                      <Button size="sm" variant="primary" icon={<HandHeart className="size-4" />} onClick={() => setClaiming(r.bundle)}>Claim this pickup</Button>
                    )}
                    <a href={`#/passport/${r.bundle.id}`} className="btn btn-sm btn-ghost">Passport</a>
                  </div>
                </motion.article>
              </Reveal>
            ))}
          </div>
        )}
      </section>

      <section className="mt-10">
        <SectionTitle title="Approved pickup opportunities" subtitle="Allocated by an administrator; volunteers see them first, with the destination preselected" />
        {allocated.length === 0 ? (
          <Callout>None yet. {canCoordinate ? 'Create one from a match above.' : 'An administrator creates them from the matches above.'}</Callout>
        ) : (
          <div className="card divide-y divide-line">
            {allocated.map((b) => {
              const need = idx.needs.get(b.allocatedNeedId!);
              const shelter = need ? idx.shelters.get(need.shelterId) : undefined;
              return (
                <div key={b.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
                  <KindToken kind={b.kind} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{b.label} · {kindLabel(b.kind, b.fit, b.quantity)} → {shelter?.name}</div>
                    <div className="text-earth-soft">from {idx.points.get(b.collectionPointId)?.name} · approved by {b.allocatedByName}</div>
                  </div>
                  <Button size="sm" variant="primary" icon={<HandHeart className="size-4" />} onClick={() => setClaiming(b)}>Claim</Button>
                  {canCoordinate && <Button size="sm" variant="ghost" icon={<Undo2 className="size-4" />} disabled={busy === b.id} onClick={() => allocate(b.id, null)}>Withdraw</Button>}
                </div>
              );
            })}
          </div>
        )}
      </section>
      <ModalSlot>{claiming && <ClaimModal bundle={claiming} onClose={() => setClaiming(null)} />}</ModalSlot>
    </div>
  );
}
