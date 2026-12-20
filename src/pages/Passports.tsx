import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { CONDITION_LABEL, kindLabel } from '../../shared/domain';
import { PassportBook } from '../components/illustrations';
import { CountUp, Reveal } from '../components/motion';
import { QrScanner } from '../components/qr';
import { ConditionChip, EmptyState, FilterTabs, KindToken, PageHeader, SearchBox, SectionTitle } from '../components/ui';
import { indexSnapshot, timeAgo } from '../lib/format';
import { EVENT_LABEL } from '../lib/passport';
import { go, href } from '../lib/router';
import { useSmartWarmth } from '../lib/smart';
import { useApp } from '../state/AppContext';

type Filter = 'ALL' | 'STORAGE' | 'ASSIGNED' | 'TRANSIT' | 'DELIVERED' | 'UNSUITABLE';

export default function Passports() {
  const { snapshot, pushToast } = useApp();
  const { passports } = useSmartWarmth();
  const idx = indexSnapshot(snapshot);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [q, setQ] = useState('');

  const onScan = useCallback(
    (value: string) => {
      const v = value.toLowerCase();
      const b = snapshot.bundles.find((x) => x.id.toLowerCase() === v || x.label.toLowerCase() === v);
      if (b) go(`passport/${b.id}`);
      else pushToast({ tone: 'warning', title: 'No passport found', message: `Nothing matches “${value}”. Check the label and try again.` });
    },
    [snapshot.bundles, pushToast],
  );

  const bucket = (status: string, condition: string): Filter =>
    status === 'AVAILABLE' ? (condition === 'DAMAGED' || condition === 'NEEDS_CLEANING' ? 'UNSUITABLE' : 'STORAGE') : status === 'CLAIMED' ? 'ASSIGNED' : status === 'IN_TRANSIT' ? 'TRANSIT' : 'DELIVERED';
  const list = useMemo(
    () =>
      snapshot.bundles
        .filter((b) => filter === 'ALL' || bucket(b.status, b.condition) === filter)
        .filter((b) => !q || `${b.label} ${idx.points.get(b.collectionPointId)?.name}`.toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [snapshot.bundles, filter, q, idx.points],
  );
  const recent = [...snapshot.bundleEvents].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8);

  return (
    <div className="mx-auto max-w-7xl px-5">
      <PageHeader
        eyebrow="Digital Blanket Passport"
        title="Every bundle, traceable"
        subtitle="Each donation bundle has a QR code and an append-only history: registered, verified, assigned, collected, in transit, delivered. Damaged items are tracked but never dispatched."
        art={<PassportBook width={140} />}
      />

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          { l: 'Registered bundles', v: passports.total },
          { l: 'In storage', v: passports.storage },
          { l: 'Assigned', v: passports.assigned },
          { l: 'In transit', v: passports.transit },
          { l: 'Delivered', v: passports.delivered },
        ].map((x) => (
          <div key={x.l} className="rounded-[1.4rem] border border-line bg-white p-4">
            <dd className="font-display text-3xl font-extrabold"><CountUp value={x.v} /></dd>
            <dt className="text-xs font-semibold text-earth-soft">{x.l}</dt>
          </div>
        ))}
      </dl>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <section className="card p-6">
          <h2 className="text-lg font-extrabold">Scan a QR label</h2>
          <p className="mb-4 text-sm text-earth-soft">Opens that bundle's passport. Volunteer details stay hidden unless you're authorised.</p>
          <QrScanner onResult={onScan} />
        </section>
        <section className="card p-6">
          <h2 className="text-lg font-extrabold">Latest passport entries</h2>
          <ol className="mt-3 grid gap-1">
            {recent.map((e) => (
              <li key={e.id}>
                <a href={href(`passport/${e.bundleId}`)} className="flex items-start gap-3 rounded-2xl px-3 py-2.5 text-sm hover:bg-cream">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-terracotta" />
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold">{e.bundleLabel}</span> · {EVENT_LABEL[e.type]}
                    <span className="block text-xs text-earth-faint">{e.location} · {timeAgo(e.createdAt)}</span>
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <section className="mt-10">
        <SectionTitle
          title="All passports"
          action={
            <div className="flex flex-col gap-3 xl:flex-row">
              <FilterTabs
                label="Bundle status"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'ALL', label: 'All' },
                  { value: 'STORAGE', label: 'In storage' },
                  { value: 'ASSIGNED', label: 'Assigned' },
                  { value: 'TRANSIT', label: 'In transit' },
                  { value: 'DELIVERED', label: 'Delivered' },
                  { value: 'UNSUITABLE', label: 'Not dispatchable' },
                ]}
              />
              <SearchBox value={q} onChange={setQ} placeholder="Label or collection point" />
            </div>
          }
        />
        {list.length === 0 ? (
          <EmptyState art={<PassportBook width={90} />} title="No bundles here" />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {list.map((b, i) => (
              <Reveal key={b.id} delay={Math.min(i, 9) * 0.03}>
                <motion.a href={href(`passport/${b.id}`)} whileHover={{ y: -4 }} className="card flex items-center gap-3 p-4">
                  <KindToken kind={b.kind} size={46} />
                  <div className="min-w-0 flex-1">
                    <div className="font-display font-bold">{b.label}</div>
                    <div className="truncate text-sm text-earth-soft">{kindLabel(b.kind, b.fit, b.quantity)} · {idx.points.get(b.collectionPointId)?.neighborhood}</div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <ConditionChip condition={b.condition} />
                      <span className="chip bg-cream text-earth-soft">{b.status === 'AVAILABLE' ? 'In storage' : b.status === 'CLAIMED' ? 'Assigned' : b.status === 'IN_TRANSIT' ? 'In transit' : 'Delivered'}</span>
                    </div>
                  </div>
                  <ArrowRight className="size-4 text-earth-faint" aria-label={`Open passport for ${b.label} (${CONDITION_LABEL[b.condition]})`} />
                </motion.a>
              </Reveal>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
