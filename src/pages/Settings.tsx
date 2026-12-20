import { History, Save, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import type { ScoringWeights } from '../../shared/domain';
import { DEFAULT_SETTINGS } from '../../shared/domain';
import { WarmthThermometer } from '../components/illustrations';
import { Button } from '../components/motion';
import { Callout, EmptyState, Field, PageHeader, SectionTitle } from '../components/ui';
import { timeAgo } from '../lib/format';
import { useApp } from '../state/AppContext';

const WEIGHT_LABEL: Record<keyof ScoringWeights, string> = {
  shortage: 'Inventory shortage',
  daysLeft: 'Days of stock left',
  weather: 'Weather severity',
  urgency: 'Reported urgency',
  freshness: 'Report freshness',
};

const AUDIT_TYPES = new Set(['SETTINGS', 'SHELTER_VERIFIED', 'SHELTER_RECEIPT', 'SHELTER_NEW', 'POINT_NEW', 'POINT_STATUS', 'ALLOCATION', 'NEED_UPDATE', 'NEED_NEW', 'REROUTE_PROPOSED', 'INVENTORY', 'SEED']);

export default function Settings() {
  const { snapshot, canCoordinate, api, actor, run } = useApp();
  const s = snapshot.settings;
  const [weights, setWeights] = useState<Record<keyof ScoringWeights, string>>(() => Object.fromEntries(Object.entries(s.weights).map(([k, v]) => [k, String(v)])) as Record<keyof ScoringWeights, string>);
  const [th, setTh] = useState({ idleDays: String(s.idleDays), idleMinUnits: String(s.idleMinUnits), staleDays: String(s.staleDays), excessUnits: String(s.excessUnits) });
  const [busy, setBusy] = useState(false);

  if (!canCoordinate)
    return (
      <div className="mx-auto max-w-3xl px-5">
        <EmptyState art={<ShieldAlert className="size-16 text-terracotta" />} title="Administrators only">Scoring weights and thresholds are managed by administrators.</EmptyState>
      </div>
    );

  const num = (v: string, min: number, max: number) => v.trim() !== '' && Number.isInteger(Number(v)) && Number(v) >= min && Number(v) <= max;
  const wErr = (k: keyof ScoringWeights) => (num(weights[k], 0, 100) ? null : '0 to 100');
  const total = Object.values(weights).reduce((t, v) => t + (Number(v) || 0), 0);
  const thErr = {
    idleDays: num(th.idleDays, 1, 60) ? null : '1 to 60 days',
    idleMinUnits: num(th.idleMinUnits, 1, 500) ? null : '1 to 500 pieces',
    staleDays: num(th.staleDays, 1, 60) ? null : '1 to 60 days',
    excessUnits: num(th.excessUnits, 5, 5000) ? null : '5 to 5000 pieces',
  };
  const invalid = (Object.keys(weights) as (keyof ScoringWeights)[]).some((k) => wErr(k)) || Object.values(thErr).some(Boolean) || total <= 0;
  const audit = snapshot.activity.filter((a) => AUDIT_TYPES.has(a.type)).slice(0, 25);

  const save = async () => {
    if (invalid) return;
    setBusy(true);
    await run('Settings saved', () =>
      api.op('updateSettings', actor, {
        weights: Object.fromEntries(Object.entries(weights).map(([k, v]) => [k, Number(v)])),
        idleDays: Number(th.idleDays),
        idleMinUnits: Number(th.idleMinUnits),
        staleDays: Number(th.staleDays),
        excessUnits: Number(th.excessUnits),
      }),
    );
    setBusy(false);
  };

  return (
    <div className="mx-auto max-w-6xl px-5">
      <PageHeader eyebrow="Administrator" title="Settings and audit trail" subtitle={`Last changed ${s.updatedByName ? `by ${s.updatedByName} ` : ''}${timeAgo(s.updatedAt)}. Every change is logged below.`} art={<WarmthThermometer width={110} />} />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-6">
          <SectionTitle title="Warmth Priority weights" subtitle={`Relative importance of each factor (total ${total}; scores are normalised to 0–100)`} />
          <div className="grid gap-4 sm:grid-cols-2">
            {(Object.keys(WEIGHT_LABEL) as (keyof ScoringWeights)[]).map((k) => (
              <Field key={k} label={WEIGHT_LABEL[k]} error={wErr(k)} hint={`Default ${DEFAULT_SETTINGS.weights[k]}`}>
                {(p) => (
                  <div className="flex items-center gap-3">
                    <input type="range" min={0} max={100} value={Number(weights[k]) || 0} onChange={(e) => setWeights((w) => ({ ...w, [k]: e.target.value }))} className="flex-1 accent-terracotta-600" aria-label={WEIGHT_LABEL[k]} />
                    <input {...p} className="input !w-20" inputMode="numeric" value={weights[k]} onChange={(e) => setWeights((w) => ({ ...w, [k]: e.target.value }))} />
                  </div>
                )}
              </Field>
            ))}
          </div>
          {total <= 0 && <div className="mt-3"><Callout tone="warn">At least one weight must be above zero.</Callout></div>}
        </section>
        <section className="card p-6">
          <SectionTitle title="Radar and data thresholds" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Idle after (days)" error={thErr.idleDays} hint="Unclaimed usable stock older than this is idle">{(p) => <input {...p} className="input" inputMode="numeric" value={th.idleDays} onChange={(e) => setTh((x) => ({ ...x, idleDays: e.target.value }))} />}</Field>
            <Field label="Ignore bundles smaller than" error={thErr.idleMinUnits} hint="pieces">{(p) => <input {...p} className="input" inputMode="numeric" value={th.idleMinUnits} onChange={(e) => setTh((x) => ({ ...x, idleMinUnits: e.target.value }))} />}</Field>
            <Field label="Shelter data is stale after (days)" error={thErr.staleDays} hint="Lowers confidence, asks for verification">{(p) => <input {...p} className="input" inputMode="numeric" value={th.staleDays} onChange={(e) => setTh((x) => ({ ...x, staleDays: e.target.value }))} />}</Field>
            <Field label="Excess stock above" error={thErr.excessUnits} hint="usable pieces at one point">{(p) => <input {...p} className="input" inputMode="numeric" value={th.excessUnits} onChange={(e) => setTh((x) => ({ ...x, excessUnits: e.target.value }))} />}</Field>
          </div>
          <Button className="mt-6" variant="primary" icon={<Save className="size-4" />} disabled={busy || invalid} onClick={save}>{busy ? 'Saving…' : 'Save settings'}</Button>
        </section>
      </div>

      <section className="card mt-6 p-6">
        <SectionTitle title="Administrative audit trail" subtitle="Settings, allocations, verifications, request changes and registrations" />
        <ol className="grid gap-1">
          {audit.map((a) => (
            <li key={a.id} className="flex gap-3 rounded-2xl px-3 py-2.5 text-sm hover:bg-cream">
              <History className="mt-0.5 size-4 shrink-0 text-earth-faint" />
              <div className="min-w-0 flex-1">
                <p>{a.message}</p>
                <p className="text-xs text-earth-faint">{a.actorName} · {new Date(a.createdAt).toLocaleString()}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
