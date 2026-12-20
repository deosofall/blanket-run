import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { stats } from '../lib/derive';
import { go } from '../lib/router';
import type { SmartWarmth } from '../lib/smart';
import { useApp } from '../state/AppContext';
import { PassportBook, RadarDish, RescueRing, WarmthThermometer } from './illustrations';
import { CountUp, Reveal } from './motion';

type Status = 'calm' | 'watch' | 'act';
const STATUS: Record<Status, { label: string; dot: string; chip: string }> = {
  calm: { label: 'All calm', dot: 'bg-forest', chip: 'bg-forest-soft text-forest' },
  watch: { label: 'Worth a look', dot: 'bg-mustard', chip: 'bg-mustard-soft text-earth' },
  act: { label: 'Needs action', dot: 'bg-terracotta-600 animate-pulse-ring', chip: 'bg-peach-soft text-terracotta-800' },
};

function ModuleCard(props: {
  title: string;
  description: string;
  art: ReactNode;
  tint: string;
  status: Status;
  stats: { label: string; value: number | string }[];
  cta: string;
  to: string;
  delay?: number;
}) {
  const st = STATUS[props.status];
  return (
    <Reveal delay={props.delay}>
      <motion.article whileHover={{ y: -6 }} transition={{ type: 'spring', stiffness: 300, damping: 20 }} className="card group flex h-full flex-col overflow-hidden hover:shadow-[var(--shadow-lift)]">
        <div className={`relative flex items-center justify-between gap-4 px-6 pb-4 pt-6 ${props.tint}`}>
          <div>
            <span className={`chip ${st.chip}`}>
              <span className={`size-2 rounded-full ${st.dot}`} />
              {st.label}
            </span>
            <h3 className="mt-3 text-xl font-extrabold leading-tight">{props.title}</h3>
          </div>
          <motion.div className="shrink-0" whileHover={{ rotate: -6, scale: 1.06 }}>
            {props.art}
          </motion.div>
        </div>
        <div className="flex flex-1 flex-col p-6 pt-4">
          <p className="text-sm text-earth-soft">{props.description}</p>
          <dl className="mt-4 grid grid-cols-2 gap-2">
            {props.stats.map((s) => (
              <div key={s.label} className="rounded-2xl bg-cream px-3 py-2.5">
                <dd className="font-display text-2xl font-extrabold">{typeof s.value === 'number' ? <CountUp value={s.value} /> : s.value}</dd>
                <dt className="text-xs text-earth-soft">{s.label}</dt>
              </div>
            ))}
          </dl>
          <button onClick={() => go(props.to)} className="mt-5 inline-flex items-center gap-2 self-start rounded-full font-display text-sm font-bold text-terracotta-700 hover:underline">
            {props.cta} <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
          </button>
        </div>
      </motion.article>
    </Reveal>
  );
}

export function SmartOpsCards({ smart }: { smart: SmartWarmth }) {
  const { intel, radar, rescue, passports } = smart;
  const critical = intel.priorities.filter((p) => p.level === 'CRITICAL').length;
  const high = intel.priorities.filter((p) => p.level === 'HIGH').length;
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <ModuleCard
        title="Warmth Intelligence Engine"
        description="Ranks every shelter with an explainable 0–100 Warmth Priority Score from shortage, stock left, weather, urgency and how fresh the data is."
        art={<WarmthThermometer width={92} />}
        tint="bg-peach-soft/60"
        status={critical ? 'act' : high || intel.silentNeeds.length ? 'watch' : 'calm'}
        stats={[
          { label: 'Critical shelters', value: critical },
          { label: 'Predicted shortages', value: intel.predictions.length },
          { label: 'Top priority score', value: intel.priorities[0]?.score ?? 0 },
          { label: 'Silent needs to verify', value: intel.silentNeeds.length },
        ]}
        cta="See priorities and recommended actions"
        to="intelligence"
      />
      <ModuleCard
        title="Donation Rescue Network"
        description="When a shelter's needs change mid-route, finds a better destination and asks the volunteer first. Rescue Relay hands deliveries between volunteers."
        art={<RescueRing width={92} />}
        tint="bg-mustard-soft/60"
        status={rescue.attention.length || rescue.handovers.length ? 'act' : 'calm'}
        stats={[
          { label: 'Active rescue operations', value: rescue.attention.length },
          { label: 'Pending approvals', value: rescue.proposals.length },
          { label: 'Delivery handovers', value: rescue.handovers.length },
          { label: 'Rescued deliveries', value: rescue.rescued.length },
        ]}
        cta="Open the Donation Rescue Center"
        to="rescue"
        delay={0.06}
      />
      <ModuleCard
        title="Digital Blanket Passport"
        description="Every bundle has a QR code and a full, append-only history from donation to delivery. Damaged items are tracked but never dispatched."
        art={<PassportBook width={92} />}
        tint="bg-forest-soft/70"
        status={passports.unsuitable ? 'watch' : 'calm'}
        stats={[
          { label: 'Registered bundles', value: passports.total },
          { label: 'In storage', value: passports.storage },
          { label: 'In transit', value: passports.assigned + passports.transit },
          { label: 'Delivered', value: passports.delivered },
        ]}
        cta="Scan or browse passports"
        to="passports"
        delay={0.12}
      />
      <ModuleCard
        title="Warmth Recovery Radar"
        description="Spots usable donations that have sat unclaimed too long and matches them with shelters that need them, with a reason for every match."
        art={<RadarDish width={92} />}
        tint="bg-cream"
        status={radar.idle.length ? 'act' : radar.recommendations.length ? 'watch' : 'calm'}
        stats={[
          { label: 'Idle donations', value: radar.idle.length },
          { label: 'Idle pieces', value: radar.idleUnits },
          { label: 'Recommended pickups', value: radar.recommendations.length },
          { label: 'Idle stock matched', value: `${Math.round(radar.utilizationGain * 100)}%` },
        ]}
        cta="Review matches"
        to="radar"
        delay={0.18}
      />
    </div>
  );
}

export function OverviewStats() {
  const { snapshot } = useApp();
  const s = stats(snapshot);
  const items = [
    { label: 'Blankets available', value: s.blanketsAvailable },
    { label: 'Jackets available', value: s.jacketsAvailable },
    { label: 'Active collection points', value: s.activePoints },
    { label: 'Registered shelters', value: s.registeredShelters },
    { label: 'Active volunteers', value: s.activeVolunteers },
    { label: 'Pending pickups', value: s.pendingPickups },
    { label: 'Completed deliveries', value: s.completedDeliveries },
    { label: 'Critical shelter requests', value: s.criticalRequests },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {items.map((x, i) => (
        <Reveal key={x.label} delay={i * 0.03}>
          <div className={`rounded-[1.4rem] border border-line p-4 ${x.label.startsWith('Critical') && x.value ? 'bg-peach-soft' : 'bg-white'}`}>
            <dd className="font-display text-3xl font-extrabold"><CountUp value={x.value} /></dd>
            <dt className="text-xs font-semibold text-earth-soft">{x.label}</dt>
          </div>
        </Reveal>
      ))}
    </dl>
  );
}

/** Small badge that keeps seeded data honest. */
export function DemoDataBadge() {
  const { snapshot } = useApp();
  const demo = snapshot.bundles.some((b) => b.isDemo) || snapshot.claims.some((c) => c.isDemo);
  if (!demo) return null;
  return (
    <span className="chip bg-mustard-soft text-earth" title="Seeded sample data for development and demos. Not real-world results.">
      Includes demonstration data
    </span>
  );
}
