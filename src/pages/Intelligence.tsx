import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, ClipboardCheck, CloudSnow, PackageCheck, Settings2, ShieldQuestion, TrendingDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Shelter } from '../../shared/domain';
import { distanceKm, isDispatchable } from '../../shared/domain';
import type { PriorityLevel, ShelterPriority } from '../../shared/intelligence';
import { ReceiptModal, VerifyShelterModal } from '../components/adminModals';
import { WarmthThermometer } from '../components/illustrations';
import { Button, CountUp, Reveal } from '../components/motion';
import { Callout, EmptyState, FilterTabs, ModalSlot, PageHeader, SectionTitle } from '../components/ui';
import { timeAgo } from '../lib/format';
import { go, href } from '../lib/router';
import { useSmartWarmth } from '../lib/smart';
import { useApp } from '../state/AppContext';

export const LEVEL_STYLE: Record<PriorityLevel, { chip: string; bar: string; ring: string }> = {
  CRITICAL: { chip: 'bg-terracotta-600 text-cream', bar: 'bg-terracotta-600', ring: '#B65A2C' },
  HIGH: { chip: 'bg-peach text-terracotta-800', bar: 'bg-terracotta', ring: '#D97745' },
  MEDIUM: { chip: 'bg-mustard-soft text-earth', bar: 'bg-mustard', ring: '#D6A84B' },
  LOW: { chip: 'bg-forest-soft text-forest', bar: 'bg-forest', ring: '#315B4C' },
};

export function ScoreRing({ score, level, size = 64 }: { score: number; level: PriorityLevel; size?: number }) {
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`Warmth Priority ${score} of 100, ${level.toLowerCase()}`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#F8F1E7" strokeWidth="8" fill="none" />
        <motion.circle cx={size / 2} cy={size / 2} r={r} stroke={LEVEL_STYLE[level].ring} strokeWidth="8" fill="none" strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} whileInView={{ strokeDashoffset: c * (1 - score / 100) }} viewport={{ once: true }} transition={{ duration: 1, ease: 'easeOut' }} />
      </svg>
      <span className="absolute inset-0 grid place-items-center font-display text-lg font-extrabold"><CountUp value={score} /></span>
    </div>
  );
}

const CONF: Record<string, string> = { HIGH: 'bg-forest-soft text-forest', MEDIUM: 'bg-mustard-soft text-earth', LOW: 'bg-peach-soft text-terracotta-800' };

export default function Intelligence() {
  const { snapshot, canCoordinate } = useApp();
  const smart = useSmartWarmth();
  const { intel, radar } = smart;
  const [filter, setFilter] = useState<'ALL' | 'CRITICAL' | 'HIGH' | 'VERIFY'>('ALL');
  const [verify, setVerify] = useState<Shelter | null>(null);
  const [receipt, setReceipt] = useState<Shelter | null>(null);
  const shown = intel.priorities.filter((p) => (filter === 'ALL' ? true : filter === 'VERIFY' ? p.needsVerification : p.level === filter));
  const shelterName = (id: string) => snapshot.shelters.find((s) => s.id === id)?.name ?? 'Shelter';
  const w = snapshot.settings.weights;

  return (
    <div className="mx-auto max-w-7xl px-5">
      <PageHeader
        eyebrow="Warmth Intelligence Engine"
        title="Who needs warmth most, and why"
        subtitle="Each shelter gets an explainable Warmth Priority Score (0–100). It never relies on who asked first, and it says how sure it is."
        art={<WarmthThermometer width={130} />}
        actions={canCoordinate && <Button variant="secondary" icon={<Settings2 className="size-4" />} onClick={() => go('settings')}>Adjust weights</Button>}
      />

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <section className="card p-6">
          <div className="flex items-center gap-3">
            <CloudSnow className="size-6 text-forest" />
            <div>
              <h2 className="text-lg font-extrabold">Weather outlook</h2>
              <p className="text-xs text-earth-soft">{intel.weather.source === 'open-meteo' ? 'Live forecast from Open-Meteo' : 'Typical winter nights; the live forecast could not be reached, so confidence is lower'}</p>
            </div>
            {intel.weather.coldWave && <span className="chip ml-auto bg-terracotta-600 text-cream">Cold spell ahead</span>}
          </div>
          <WeatherStrip days={smart.weather.days} />
          <p className="mt-4 text-xs text-earth-soft">
            Weights: shortage {w.shortage} · days of stock {w.daysLeft} · weather {w.weather} · urgency {w.urgency} · freshness {w.freshness}. Scores: 80+ critical, 60+ high, 35+ medium.
          </p>
        </section>
        <section className="grid grid-cols-2 gap-3">
          {[
            { l: 'Critical shelters', v: intel.priorities.filter((p) => p.level === 'CRITICAL').length, c: 'bg-peach-soft' },
            { l: 'High priority', v: intel.priorities.filter((p) => p.level === 'HIGH').length, c: 'bg-mustard-soft' },
            { l: 'Predicted shortages', v: intel.predictions.length, c: 'bg-white' },
            { l: 'Need verification', v: intel.priorities.filter((p) => p.needsVerification).length, c: 'bg-white' },
          ].map((x) => (
            <div key={x.l} className={`rounded-[1.6rem] border border-line p-5 ${x.c}`}>
              <div className="font-display text-4xl font-extrabold"><CountUp value={x.v} /></div>
              <div className="text-sm font-semibold text-earth-soft">{x.l}</div>
            </div>
          ))}
        </section>
      </div>

      <section className="mt-10">
        <SectionTitle
          title="Shelter priorities"
          subtitle="Open a shelter to see exactly where its score comes from"
          action={
            <FilterTabs
              label="Priority filter"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'ALL', label: 'All', count: intel.priorities.length },
                { value: 'CRITICAL', label: 'Critical', count: intel.priorities.filter((p) => p.level === 'CRITICAL').length },
                { value: 'HIGH', label: 'High', count: intel.priorities.filter((p) => p.level === 'HIGH').length },
                { value: 'VERIFY', label: 'Stale data', count: intel.priorities.filter((p) => p.needsVerification).length },
              ]}
            />
          }
        />
        {shown.length === 0 ? (
          <EmptyState art={<WarmthThermometer width={90} />} title="Nothing in this group">Try another filter.</EmptyState>
        ) : (
          <div className="grid gap-4">
            {shown.map((p, i) => (
              <Reveal key={p.shelter.id} delay={Math.min(i, 6) * 0.04}>
                <PriorityRow p={p} onVerify={canCoordinate ? () => setVerify(p.shelter) : undefined} onReceipt={canCoordinate ? () => setReceipt(p.shelter) : undefined} />
              </Reveal>
            ))}
          </div>
        )}
      </section>

      <div className="mt-10 grid gap-6 lg:grid-cols-2">
        <section>
          <SectionTitle title="Predicted shortages" subtitle="At each shelter's usual consumption rate" />
          <div className="card divide-y divide-line">
            {intel.predictions.length === 0 && <p className="p-5 text-sm text-earth-soft">No shortages predicted this week.</p>}
            {intel.predictions.slice(0, 8).map((p) => (
              <div key={`${p.shelterId}-${p.kind}`} className="flex items-start gap-3 p-4">
                <TrendingDown className={`mt-0.5 size-5 shrink-0 ${p.daysLeft <= 2 ? 'text-terracotta-700' : 'text-mustard'}`} />
                <div className="text-sm">
                  <div className="font-display font-bold">{shelterName(p.shelterId)}: {p.kind === 'BLANKET' ? 'blankets' : 'jackets'} run out in ~{Math.max(0, Math.round(p.daysLeft))} day{Math.round(p.daysLeft) === 1 ? '' : 's'}</div>
                  <div className="text-earth-soft">{p.reason}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
        <section>
          <SectionTitle title="Silent Need Detection" subtitle="No request yet, but the numbers say check in. Nothing is sent automatically." />
          <div className="card divide-y divide-line">
            {intel.silentNeeds.length === 0 && <p className="p-5 text-sm text-earth-soft">No silent needs right now.</p>}
            {intel.silentNeeds.map((s) => {
              const shelter = snapshot.shelters.find((x) => x.id === s.shelterId)!;
              return (
                <div key={`${s.shelterId}-${s.kind}`} className="flex items-start gap-3 p-4">
                  <ShieldQuestion className="mt-0.5 size-5 shrink-0 text-mustard" />
                  <div className="flex-1 text-sm">
                    <div className="font-display font-bold">{shelter.name}: {s.kind === 'BLANKET' ? 'blankets' : 'jackets'}</div>
                    <div className="text-earth-soft">{s.reason}</div>
                  </div>
                  {canCoordinate && <Button size="sm" variant="secondary" icon={<ClipboardCheck className="size-4" />} onClick={() => setVerify(shelter)}>Verify</Button>}
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <section className="mt-10">
        <SectionTitle title="Recommended donation allocations" subtitle="From the Warmth Recovery Radar, ranked by these scores" action={<a href={href('radar')} className="text-sm font-bold text-terracotta-700 hover:underline">Open the radar →</a>} />
        <div className="grid gap-3 md:grid-cols-2">
          {radar.recommendations.slice(0, 4).map((r) => (
            <div key={r.bundle.id} className="card p-4 text-sm">
              <div className="font-display font-bold">{r.bundle.label} → {r.shelter.name}</div>
              <p className="mt-1 text-earth-soft">{r.reason}</p>
            </div>
          ))}
          {radar.recommendations.length === 0 && <p className="text-sm text-earth-soft">No allocations to recommend right now.</p>}
        </div>
      </section>

      <ModalSlot>
        {verify && <VerifyShelterModal key="v" shelter={verify} onClose={() => setVerify(null)} />}
        {receipt && <ReceiptModal key="r" shelter={receipt} onClose={() => setReceipt(null)} />}
      </ModalSlot>
    </div>
  );
}

function WeatherStrip({ days: all }: { days: { date: string; minC: number; maxC: number }[] }) {
  const days = all.slice(0, 5);
  return (
    <ol className="mt-4 grid grid-cols-5 gap-2">
      {days.map((d, i) => (
        <li key={d.date} className={`rounded-2xl p-3 text-center ${d.minC <= 5 ? 'bg-[#e3ecf3]' : 'bg-cream'}`}>
          <div className="text-xs font-semibold text-earth-soft">{i === 0 ? 'Today' : new Date(d.date).toLocaleDateString(undefined, { weekday: 'short' })}</div>
          <div className="mt-1 font-display text-xl font-extrabold">{d.minC}°</div>
          <div className="text-xs text-earth-faint">high {d.maxC}°</div>
        </li>
      ))}
    </ol>
  );
}

function PriorityRow({ p, onVerify, onReceipt }: { p: ShelterPriority; onVerify?: () => void; onReceipt?: () => void }) {
  const { snapshot } = useApp();
  const [open, setOpen] = useState(p.level === 'CRITICAL');
  const style = LEVEL_STYLE[p.level];
  // Recommend collection points that have usable stock of what this shelter is short of.
  const points = useMemo(() => {
    const short = p.kinds.filter((k) => k.unmet > 0 || (k.daysLeft !== null && k.daysLeft < 7)).map((k) => k.kind);
    return snapshot.collectionPoints
      .map((cp) => ({ cp, units: snapshot.bundles.filter((b) => b.collectionPointId === cp.id && isDispatchable(b) && short.includes(b.kind)).reduce((t, b) => t + b.quantity, 0), km: distanceKm(cp, p.shelter) }))
      .filter((x) => x.units > 0)
      .sort((a, b) => a.km - b.km)
      .slice(0, 3);
  }, [p, snapshot]);

  return (
    <article className={`card overflow-hidden ${p.level === 'CRITICAL' ? 'border-terracotta/60' : ''}`}>
      <button className="flex w-full flex-wrap items-center gap-4 p-5 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <ScoreRing score={p.score} level={p.level} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-extrabold">{p.shelter.name}</h3>
            <span className={`chip ${style.chip}`}>{p.level.toLowerCase()}</span>
            <span className={`chip ${CONF[p.confidence]}`}>{p.confidence.toLowerCase()} confidence</span>
            {p.needsVerification && <span className="chip bg-mustard text-earth">Verify inventory</span>}
          </div>
          <p className="mt-1 text-sm text-earth-soft">
            {p.summary} {p.unmetTotal > 0 ? `${p.unmetTotal} pieces still uncovered.` : ''}
          </p>
        </div>
        <ChevronDown className={`size-5 text-earth-soft transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="grid gap-6 border-t border-line bg-ivory p-5 lg:grid-cols-[1.3fr_1fr]">
              <div>
                <h4 className="font-display text-sm font-extrabold">Why {p.score}?</h4>
                <ul className="mt-3 grid gap-3">
                  {p.factors.map((f) => (
                    <li key={f.key}>
                      <div className="flex justify-between gap-3 text-sm">
                        <span className="font-semibold">{f.label} <span className="font-normal text-earth-faint">(weight {f.weight})</span></span>
                        <span className="font-display font-extrabold">+{f.points}</span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-cream">
                        <motion.div className={`h-full ${style.bar}`} initial={{ width: 0 }} animate={{ width: `${f.value * 100}%` }} transition={{ duration: 0.7 }} />
                      </div>
                      <p className="mt-1 text-xs text-earth-soft">{f.reason}</p>
                    </li>
                  ))}
                </ul>
                {p.confidenceNotes.length > 0 && (
                  <div className="mt-4">
                    <Callout tone={p.confidence === 'LOW' ? 'warn' : 'info'}>Confidence is {p.confidence.toLowerCase()}: {p.confidenceNotes.join('; ')}.</Callout>
                  </div>
                )}
              </div>
              <div className="grid content-start gap-4">
                <div className="grid grid-cols-2 gap-2">
                  {p.kinds.map((k) => (
                    <div key={k.kind} className={`rounded-2xl p-3 ${k.kind === 'BLANKET' ? 'bg-peach-soft' : 'bg-forest-soft'}`}>
                      <div className="text-xs font-semibold text-earth-soft">{k.kind === 'BLANKET' ? 'Blankets' : 'Jackets'}</div>
                      <div className="font-display text-xl font-extrabold">{k.stock ?? '?'} <span className="text-xs font-semibold text-earth-soft">on hand (est.)</span></div>
                      <div className="text-xs text-earth-soft">{k.daysLeft !== null ? `~${k.daysLeft} days left` : 'usage unknown'} · {k.unmet} uncovered</div>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-earth-soft">
                  Inventory {p.shelter.inventoryVerifiedAt ? `verified ${timeAgo(p.shelter.inventoryVerifiedAt)} by ${p.shelter.inventoryVerifiedByName ?? 'staff'}` : 'never verified'} · {p.shelter.peopleServed ?? '?'} people{p.shelter.peopleVerified ? ' (verified)' : ' (unverified)'}
                </p>
                <div>
                  <h4 className="font-display text-sm font-extrabold">Suggested collection points</h4>
                  <ul className="mt-2 grid gap-1.5 text-sm">
                    {points.length === 0 && <li className="text-earth-soft">No matching stock right now.</li>}
                    {points.map((x) => (
                      <li key={x.cp.id} className="flex justify-between gap-2 rounded-xl bg-white px-3 py-2">
                        <span>{x.cp.name}</span>
                        <span className="shrink-0 text-earth-soft">{x.units} pcs · {x.km.toFixed(1)} km</span>
                      </li>
                    ))}
                  </ul>
                </div>
                {(onVerify || onReceipt) && (
                  <div className="flex flex-wrap gap-2">
                    {onVerify && <Button size="sm" variant="primary" icon={<ClipboardCheck className="size-4" />} onClick={onVerify}>Verify inventory</Button>}
                    {onReceipt && <Button size="sm" variant="secondary" icon={<PackageCheck className="size-4" />} onClick={onReceipt}>Received elsewhere</Button>}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </article>
  );
}
