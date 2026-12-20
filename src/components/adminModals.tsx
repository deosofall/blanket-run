import { Check, ClipboardCheck, MapPin, PackageCheck, Plus } from 'lucide-react';
import { useState } from 'react';
import type { Bundle, Condition, ItemKind, Shelter } from '../../shared/domain';
import { CONDITION_LABEL, DISPATCHABLE_CONDITIONS } from '../../shared/domain';
import { useApp } from '../state/AppContext';
import { DonationBox, ShelterHouse } from './illustrations';
import { Button } from './motion';
import { Callout, Field, Modal } from './ui';

const whole = (v: string, min = 0, max = 100_000) => {
  const n = Number(v);
  return v.trim() !== '' && Number.isInteger(n) && n >= min && n <= max;
};

// ---------------------------------------------------------------------------
// Verify a shelter's inventory (feeds the Warmth Intelligence Engine)
// ---------------------------------------------------------------------------

export function VerifyShelterModal({ shelter, onClose }: { shelter: Shelter; onClose: () => void }) {
  const { api, actor, run } = useApp();
  const [f, setF] = useState({
    currentBlankets: String(shelter.currentBlankets ?? ''),
    currentJackets: String(shelter.currentJackets ?? ''),
    weeklyBlanketUse: String(shelter.weeklyBlanketUse ?? ''),
    weeklyJacketUse: String(shelter.weeklyJacketUse ?? ''),
    peopleServed: String(shelter.peopleServed ?? ''),
  });
  const [busy, setBusy] = useState(false);
  const err = (k: keyof typeof f, required: boolean) => (!f[k].trim() && !required ? null : whole(f[k]) ? null : 'Enter a whole number, 0 or more.');
  const errors = {
    currentBlankets: err('currentBlankets', true),
    currentJackets: err('currentJackets', true),
    weeklyBlanketUse: err('weeklyBlanketUse', false),
    weeklyJacketUse: err('weeklyJacketUse', false),
    peopleServed: err('peopleServed', false),
  };
  const invalid = Object.values(errors).some(Boolean);
  const opt = (v: string) => (v.trim() ? Number(v) : null);
  const save = async () => {
    if (invalid) return;
    setBusy(true);
    const r = await run('Inventory verified', () =>
      api.op('verifyShelterInventory', actor, {
        shelterId: shelter.id,
        currentBlankets: Number(f.currentBlankets),
        currentJackets: Number(f.currentJackets),
        weeklyBlanketUse: opt(f.weeklyBlanketUse),
        weeklyJacketUse: opt(f.weeklyJacketUse),
        peopleServed: opt(f.peopleServed),
      }),
    );
    setBusy(false);
    if (r.ok) onClose();
  };
  const input = (k: keyof typeof f) => (p: { id: string }) => <input {...p} className="input" inputMode="numeric" value={f[k]} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))} />;
  return (
    <Modal title={`Verify ${shelter.name}`} subtitle="Counts from the shelter's own store room. Verified numbers raise the score's confidence." onClose={onClose} art={<ShelterHouse width={60} />}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Blankets on hand" error={errors.currentBlankets}>{input('currentBlankets')}</Field>
        <Field label="Jackets on hand" error={errors.currentJackets}>{input('currentJackets')}</Field>
        <Field label="Blankets used per week" error={errors.weeklyBlanketUse} hint="From their records">{input('weeklyBlanketUse')}</Field>
        <Field label="Jackets used per week" error={errors.weeklyJacketUse} hint="From their records">{input('weeklyJacketUse')}</Field>
        <Field label="People served (verified headcount)" error={errors.peopleServed} className="sm:col-span-2">{input('peopleServed')}</Field>
      </div>
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={<ClipboardCheck className="size-4" />} disabled={busy || invalid} onClick={save}>{busy ? 'Saving…' : 'Save verified counts'}</Button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Shelter received supplies from elsewhere → requests shrink → rescue kicks in
// ---------------------------------------------------------------------------

export function ReceiptModal({ shelter, onClose }: { shelter: Shelter; onClose: () => void }) {
  const { api, actor, run } = useApp();
  const [kind, setKind] = useState<ItemKind>('BLANKET');
  const [qty, setQty] = useState('20');
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  const error = whole(qty, 1, 10_000) ? null : 'Enter how many pieces arrived (1 or more).';
  return (
    <Modal title="Received from another organisation" subtitle={`${shelter.name} got supplies outside Blanket Run`} onClose={onClose} art={<ShelterHouse width={60} />}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Item">
          {(p) => (
            <select {...p} className="input" value={kind} onChange={(e) => setKind(e.target.value as ItemKind)}>
              <option value="BLANKET">Blankets</option>
              <option value="JACKET">Jackets</option>
            </select>
          )}
        </Field>
        <Field label="How many arrived" error={error}>{(p) => <input {...p} className="input" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />}</Field>
        <Field label="From" hint="Optional, e.g. City relief NGO" className="sm:col-span-2">{(p) => <input {...p} className="input" value={source} onChange={(e) => setSource(e.target.value)} maxLength={80} />}</Field>
      </div>
      <div className="mt-4">
        <Callout>Their stock goes up and their open requests shrink. Any volunteer whose delivery is no longer needed gets a reroute suggestion and decides what to do.</Callout>
      </div>
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button
          variant="primary"
          icon={<PackageCheck className="size-4" />}
          disabled={busy || !!error}
          onClick={async () => {
            setBusy(true);
            const r = await run('Receipt recorded', () => api.op('recordShelterReceipt', actor, { shelterId: shelter.id, kind, quantity: Number(qty), source }));
            setBusy(false);
            if (r.ok) onClose();
          }}
        >
          {busy ? 'Saving…' : 'Record receipt'}
        </Button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Register a shelter / collection point
// ---------------------------------------------------------------------------

export function PlaceModal({ kind, onClose }: { kind: 'shelter' | 'point'; onClose: () => void }) {
  const { api, actor, run } = useApp();
  const [f, setF] = useState({ name: '', address: '', neighborhood: '', lat: '28.61', lng: '77.21', contact: '', beds: '50', hours: '9am – 7pm' });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const lat = Number(f.lat);
  const lng = Number(f.lng);
  const errors = {
    name: f.name.trim().length < 3 ? 'At least 3 characters.' : null,
    address: f.address.trim().length < 5 ? 'Enter a full address.' : null,
    lat: f.lat.trim() && Number.isFinite(lat) && Math.abs(lat) <= 90 ? null : 'Latitude between -90 and 90.',
    lng: f.lng.trim() && Number.isFinite(lng) && Math.abs(lng) <= 180 ? null : 'Longitude between -180 and 180.',
    contact: f.contact.trim().length < 3 ? 'Who should volunteers call?' : null,
    beds: kind === 'shelter' && !whole(f.beds, 0, 5000) ? 'Whole number of beds.' : null,
  };
  const invalid = Object.values(errors).some(Boolean);
  const show = (k: keyof typeof errors) => (touched ? errors[k] : null);
  const save = async () => {
    setTouched(true);
    if (invalid) return;
    setBusy(true);
    const r =
      kind === 'shelter'
        ? await run('Shelter registered', () => api.op('registerShelter', actor, { name: f.name, address: f.address, lat, lng, contact: f.contact, beds: Number(f.beds) }))
        : await run('Collection point registered', () => api.op('registerCollectionPoint', actor, { name: f.name, address: f.address, neighborhood: f.neighborhood, lat, lng, contact: f.contact, hours: f.hours }));
    setBusy(false);
    if (r.ok) onClose();
  };
  return (
    <Modal title={kind === 'shelter' ? 'Register a shelter' : 'Register a collection point'} subtitle="Appears on the map and in matching straight away" onClose={onClose} art={kind === 'shelter' ? <ShelterHouse width={60} /> : <DonationBox width={60} />}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" error={show('name')} className="sm:col-span-2">{(p) => <input {...p} className="input" value={f.name} onChange={set('name')} maxLength={80} />}</Field>
        <Field label="Address" error={show('address')} className="sm:col-span-2">{(p) => <input {...p} className="input" value={f.address} onChange={set('address')} maxLength={120} />}</Field>
        {kind === 'point' && <Field label="Neighbourhood">{(p) => <input {...p} className="input" value={f.neighborhood} onChange={set('neighborhood')} maxLength={40} />}</Field>}
        {kind === 'point' && <Field label="Opening hours">{(p) => <input {...p} className="input" value={f.hours} onChange={set('hours')} maxLength={40} />}</Field>}
        <Field label="Latitude" error={show('lat')}>{(p) => <input {...p} className="input" inputMode="decimal" value={f.lat} onChange={set('lat')} />}</Field>
        <Field label="Longitude" error={show('lng')}>{(p) => <input {...p} className="input" inputMode="decimal" value={f.lng} onChange={set('lng')} />}</Field>
        <Field label="Contact" error={show('contact')}>{(p) => <input {...p} className="input" value={f.contact} onChange={set('contact')} placeholder="Name · phone" maxLength={60} />}</Field>
        {kind === 'shelter' && <Field label="Beds" error={show('beds')}>{(p) => <input {...p} className="input" inputMode="numeric" value={f.beds} onChange={set('beds')} />}</Field>}
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-earth-soft"><MapPin className="size-3.5" />Tip: right-click a place in any map app to copy its coordinates.</p>
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={<Plus className="size-4" />} disabled={busy || (touched && invalid)} onClick={save}>{busy ? 'Saving…' : 'Register'}</Button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Manager: correct a bundle (count, condition, sizes) → passport entry
// ---------------------------------------------------------------------------

export function BundleEditModal({ bundle, onClose }: { bundle: Bundle; onClose: () => void }) {
  const { api, actor, run } = useApp();
  const [qty, setQty] = useState(String(bundle.quantity));
  const [condition, setCondition] = useState<Condition>(bundle.condition);
  const [sizes, setSizes] = useState(bundle.sizes ?? '');
  const [busy, setBusy] = useState(false);
  const error = whole(qty, 1, 200) ? null : 'Between 1 and 200 pieces.';
  return (
    <Modal title={`Update ${bundle.label}`} subtitle="Every change is written to the bundle's passport" onClose={onClose} art={<DonationBox width={60} open item={bundle.kind} />}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Pieces" error={error}>{(p) => <input {...p} className="input" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />}</Field>
        <Field label="Condition">
          {(p) => (
            <select {...p} className="input" value={condition} onChange={(e) => setCondition(e.target.value as Condition)}>
              {(Object.keys(CONDITION_LABEL) as Condition[]).map((c) => <option key={c} value={c}>{CONDITION_LABEL[c]}</option>)}
            </select>
          )}
        </Field>
        {bundle.kind === 'JACKET' && <Field label="Size breakdown" hint='e.g. "S:2 M:4 L:4"' className="sm:col-span-2">{(p) => <input {...p} className="input" value={sizes} onChange={(e) => setSizes(e.target.value)} maxLength={60} />}</Field>}
      </div>
      {!DISPATCHABLE_CONDITIONS.includes(condition) && <div className="mt-4"><Callout tone="warn">This bundle will stay in storage and cannot be dispatched until it is marked New or Gently used.</Callout></div>}
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button
          variant="secondary"
          icon={<Check className="size-4" />}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const r = await run('Bundle verified', () => api.op('reviseBundle', actor, { bundleId: bundle.id }));
            setBusy(false);
            if (r.ok) onClose();
          }}
        >
          Counts are right
        </Button>
        <Button
          variant="primary"
          icon={<ClipboardCheck className="size-4" />}
          disabled={busy || !!error}
          onClick={async () => {
            setBusy(true);
            const r = await run('Bundle updated', () => api.op('reviseBundle', actor, { bundleId: bundle.id, quantity: Number(qty), condition, sizes }));
            setBusy(false);
            if (r.ok) onClose();
          }}
        >
          Save changes
        </Button>
      </div>
    </Modal>
  );
}
