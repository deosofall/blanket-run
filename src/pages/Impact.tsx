import { motion } from 'framer-motion';
import { useMemo, useState } from 'react';
import type { Claim } from '../../shared/domain';
import { HelpingHands } from '../components/illustrations';
import { CountUp, Reveal } from '../components/motion';
import { Callout, FilterTabs, PageHeader, SectionTitle } from '../components/ui';
import { useSmartWarmth } from '../lib/smart';
import { useApp } from '../state/AppContext';

type Scope = 'recorded' | 'demo' | 'all';
const DAY = 86_400_000;

export default function Impact() {
  const { snapshot } = useApp();
  const { radar } = useSmartWarmth();
  const hasDemo = snapshot.claims.some((c) => c.isDemo);
  const [scope, setScope] = useState<Scope>(hasDemo ? 'all' : 'recorded');

  const m = useMemo(() => {
    const bundleById = new Map(snapshot.bundles.map((b) => [b.id, b]));
    const delivered = snapshot.claims.filter((c) => c.status === 'DELIVERED').filter((c) => (scope === 'all' ? true : scope === 'demo' ? !!c.isDemo : !c.isDemo));
    const qty = (c: Claim) => c.deliveredQuantity ?? c.quantity;
    const of = (kind: string) => delivered.filter((c) => bundleById.get(c.bundleId)?.kind === kind).reduce((t, c) => t + qty(c), 0);
    const durations = delivered
      .map((c) => {
        const b = bundleById.get(c.bundleId);
        return b && c.deliveredAt ? new Date(c.deliveredAt).getTime() - new Date(b.createdAt).getTime() : null;
      })
      .filter((d): d is number => d !== null && d >= 0);
    const avgHours = durations.length ? durations.reduce((t, d) => t + d, 0) / durations.length / 3_600_000 : null;
    const wasIdle = delivered.filter((c) => {
      const b = bundleById.get(c.bundleId);
      return b && new Date(c.createdAt).getTime() - new Date(b.createdAt).getTime() >= snapshot.settings.idleDays * DAY;
    });
    const rescued = delivered.filter((c) => (c.rerouteCount ?? 0) > 0 || (c.handoverCount ?? 0) > 0);
    const volunteers = new Map<string, number>();
    for (const c of delivered) volunteers.set(c.volunteerName, (volunteers.get(c.volunteerName) ?? 0) + 1);
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(Date.now() - (6 - i) * DAY);
      const key = d.toISOString().slice(0, 10);
      return { label: i === 6 ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'short' }), pieces: delivered.filter((c) => c.deliveredAt?.slice(0, 10) === key).reduce((t, c) => t + qty(c), 0) };
    });
    return {
      blankets: of('BLANKET'),
      jackets: of('JACKET'),
      shelters: new Set(delivered.map((c) => c.shelterId)).size,
      deliveries: delivered.length,
      avgHours,
      idleRescued: wasIdle.length,
      idleRescuedPieces: wasIdle.reduce((t, c) => t + qty(c), 0),
      rescued: rescued.length,
      volunteers: [...volunteers.entries()].sort((a, b) => b[1] - a[1]),
      days,
    };
  }, [snapshot, scope]);
  const maxDay = Math.max(1, ...m.days.map((d) => d.pieces));

  return (
    <div className="mx-auto max-w-7xl px-5">
      <PageHeader
        eyebrow="Impact"
        title="What the warmth added up to"
        subtitle="Every number is computed from delivery records in the database. Demonstration data is labelled and can be separated from results recorded through real use."
        art={<HelpingHands width={150} />}
        actions={
          hasDemo && (
            <FilterTabs
              label="Data scope"
              value={scope}
              onChange={setScope}
              options={[
                { value: 'all', label: 'Everything' },
                { value: 'recorded', label: 'Recorded in this system' },
                { value: 'demo', label: 'Demonstration only' },
              ]}
            />
          )
        }
      />
      {hasDemo && scope !== 'recorded' && (
        <div className="mb-6">
          <Callout>This view includes seeded demonstration deliveries. They show how the platform works; they are not real-world results.</Callout>
        </div>
      )}

      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { l: 'Blankets delivered', v: m.blankets },
          { l: 'Jackets delivered', v: m.jackets },
          { l: 'Shelters supported', v: m.shelters },
          { l: 'Completed deliveries', v: m.deliveries },
          { l: 'Hours, donation → delivery (avg)', v: m.avgHours === null ? null : Math.round(m.avgHours) },
          { l: 'Idle donations put to use', v: m.idleRescued },
          { l: 'Successful rescue operations', v: m.rescued },
          { l: 'Volunteers who delivered', v: m.volunteers.length },
        ].map((x, i) => (
          <Reveal key={x.l} delay={i * 0.04}>
            <div className="card p-5">
              <dd className="font-display text-4xl font-extrabold text-terracotta-700">{x.v === null ? '—' : <CountUp value={x.v} />}</dd>
              <dt className="mt-1 text-sm font-semibold text-earth-soft">{x.l}</dt>
            </div>
          </Reveal>
        ))}
      </dl>

      <div className="mt-10 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="card p-6">
          <SectionTitle title="Pieces delivered, last 7 days" />
          <div className="flex h-48 items-end gap-3" role="img" aria-label={m.days.map((d) => `${d.label}: ${d.pieces}`).join(', ')}>
            {m.days.map((d) => (
              <div key={d.label} className="flex flex-1 flex-col items-center gap-2">
                <span className="text-xs font-bold">{d.pieces || ''}</span>
                <motion.div className="w-full rounded-t-xl bg-terracotta" initial={{ height: 0 }} whileInView={{ height: `${(d.pieces / maxDay) * 140}px` }} viewport={{ once: true }} transition={{ duration: 0.8 }} style={{ minHeight: d.pieces ? 6 : 2, opacity: d.pieces ? 1 : 0.25 }} />
                <span className="text-xs text-earth-soft">{d.label}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="card p-6">
          <SectionTitle title="Volunteer participation" />
          <ul className="grid gap-2">
            {m.volunteers.length === 0 && <li className="text-sm text-earth-soft">No deliveries in this view yet.</li>}
            {m.volunteers.map(([name, n]) => (
              <li key={name} className="flex items-center justify-between rounded-xl bg-cream px-3 py-2 text-sm">
                <span className="font-semibold">{name}</span>
                <span>{n} deliver{n === 1 ? 'y' : 'ies'}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="mt-6 card p-6">
        <SectionTitle title="Idle inventory reduction" subtitle="From the Warmth Recovery Radar" />
        <p className="text-sm text-earth-soft">
          {m.idleRescuedPieces} pieces that had waited {snapshot.settings.idleDays}+ days were delivered. Right now {radar.idleUnits} pieces are idle, and the radar's current matches would put {Math.round(radar.utilizationGain * 100)}% of them to use.
        </p>
      </section>
    </div>
  );
}
