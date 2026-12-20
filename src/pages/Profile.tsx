import { LocateFixed, Save } from 'lucide-react';
import { useState } from 'react';
import type { Availability } from '../../shared/domain';
import { roleOf } from '../../shared/domain';
import { Volunteer } from '../components/illustrations';
import { Button } from '../components/motion';
import { ROLE_LABEL } from '../components/Nav';
import { Avatar, Field, PageHeader, SectionTitle } from '../components/ui';
import { useApp } from '../state/AppContext';

/** A volunteer's own profile: availability, carrying capacity, and (only if they choose) location. */
export default function Profile() {
  const { snapshot, actor, api, run } = useApp();
  const existing = snapshot.profiles.find((p) => p.id === actor.id);
  const [availability, setAvailability] = useState<Availability>(existing?.availability ?? 'AVAILABLE');
  const [capacity, setCapacity] = useState(String(existing?.capacity ?? 20));
  const [area, setArea] = useState(existing?.area ?? '');
  const [share, setShare] = useState(!!existing?.shareLocation);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(existing?.lat != null && existing?.lng != null ? { lat: existing.lat, lng: existing.lng } : null);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const capErr = capacity.trim() && Number.isInteger(Number(capacity)) && Number(capacity) >= 1 && Number(capacity) <= 500 ? null : 'Between 1 and 500 pieces.';
  const mine = snapshot.claims.filter((c) => c.volunteerId === actor.id);
  const active = mine.filter((c) => c.status === 'CLAIMED' || c.status === 'PICKED_UP');
  const delivered = mine.filter((c) => c.status === 'DELIVERED');

  const locate = () => {
    setLocError(null);
    if (!navigator.geolocation) return setLocError('Your browser cannot share location.');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocating(false);
      },
      () => {
        setLocError('Location permission was not granted. That is fine: pickups are still suggested by area.');
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 10_000 },
    );
  };

  const save = async () => {
    if (capErr) return;
    setBusy(true);
    await run('Profile saved', () =>
      api.op('upsertProfile', actor, { availability, capacity: Number(capacity), area, shareLocation: share && !!coords, lat: share ? coords?.lat ?? null : null, lng: share ? coords?.lng ?? null : null }),
    );
    setBusy(false);
  };

  return (
    <div className="mx-auto max-w-5xl px-5">
      <PageHeader eyebrow="My profile" title={actor.name} subtitle={`${ROLE_LABEL[roleOf(actor)]} · ${active.length} active pickup${active.length === 1 ? '' : 's'} · ${delivered.length} completed deliver${delivered.length === 1 ? 'y' : 'ies'}`} art={<Volunteer width={90} />} />
      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <section className="card p-6">
          <SectionTitle title="Availability and capacity" subtitle="Used for handover requests and to warn before you claim more than you can carry" />
          <div role="radiogroup" aria-label="Availability" className="grid grid-cols-3 gap-2">
            {(['AVAILABLE', 'BUSY', 'OFF_DUTY'] as Availability[]).map((a) => (
              <button key={a} role="radio" aria-checked={availability === a} onClick={() => setAvailability(a)} className={`rounded-2xl border-2 px-3 py-3 font-display text-sm font-bold transition-colors ${availability === a ? 'border-terracotta bg-peach-soft' : 'border-line bg-white hover:border-peach'}`}>
                {a === 'AVAILABLE' ? 'Available' : a === 'BUSY' ? 'Busy' : 'Off duty'}
              </button>
            ))}
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Max pieces per run" error={capErr} hint="Scooter ~20, car ~40, van 60+">{(p) => <input {...p} className="input" inputMode="numeric" value={capacity} onChange={(e) => setCapacity(e.target.value)} />}</Field>
            <Field label="Usual area" hint="Optional">{(p) => <input {...p} className="input" value={area} onChange={(e) => setArea(e.target.value)} maxLength={60} />}</Field>
          </div>
          <div className="mt-5 rounded-2xl bg-cream p-4">
            <label className="flex items-start gap-3 text-sm font-semibold">
              <input type="checkbox" className="mt-0.5 size-5 accent-terracotta-600" checked={share} onChange={(e) => setShare(e.target.checked)} />
              <span>
                Share my approximate location for handover matching
                <span className="block font-normal text-earth-soft">Voluntary. Rounded to about 100 m, used only to find nearby handovers, and deleted when you turn this off.</span>
              </span>
            </label>
            {share && (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <Button size="sm" variant="secondary" icon={<LocateFixed className="size-4" />} disabled={locating} onClick={locate}>{locating ? 'Locating…' : coords ? 'Update location' : 'Use my location'}</Button>
                {coords && <span className="text-xs text-earth-soft">Saved as {coords.lat.toFixed(3)}, {coords.lng.toFixed(3)}</span>}
              </div>
            )}
            {locError && <p className="mt-2 text-sm text-terracotta-700">{locError}</p>}
          </div>
          <Button className="mt-6" variant="primary" icon={<Save className="size-4" />} disabled={busy || !!capErr} onClick={save}>{busy ? 'Saving…' : 'Save profile'}</Button>
        </section>
        <section className="card p-6">
          <SectionTitle title="My deliveries" />
          <ul className="grid gap-2 text-sm">
            {mine.length === 0 && <li className="text-earth-soft">No pickups yet.</li>}
            {mine.slice(0, 10).map((c) => {
              const b = snapshot.bundles.find((x) => x.id === c.bundleId);
              const s = snapshot.shelters.find((x) => x.id === c.shelterId);
              return (
                <li key={c.id}>
                  <a href={`#/pickups/${c.bundleId}`} className="flex items-center gap-3 rounded-xl bg-cream px-3 py-2 hover:bg-peach-soft">
                    <Avatar name={s?.name ?? '?'} size={28} />
                    <span className="min-w-0 flex-1 truncate">{b?.label} → {s?.name}</span>
                    <span className="shrink-0 text-xs text-earth-soft">{c.status.toLowerCase().replace('_', ' ')}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
