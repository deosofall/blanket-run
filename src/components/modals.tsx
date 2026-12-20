import { motion } from 'framer-motion';
import { Check, HandHeart, MapPin, PackagePlus, Send, Truck } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Bundle, Claim, Condition, Fit, ItemKind, NeedStatus, ShelterNeed, Urgency } from '../../shared/domain';
import { CONDITION_LABEL, bundleMatchesNeed, distanceKm, isActiveClaim, isDispatchable, kindLabel, rankNeedsForBundle, remainingOf } from '../../shared/domain';
import { FIT_LABEL, KIND_LABEL, URGENCY_LABEL, indexSnapshot, newRequestId } from '../lib/format';
import { go } from '../lib/router';
import { useSmartWarmth } from '../lib/smart';
import { useApp } from '../state/AppContext';
import { DonationBox, DeliveryVan, ShelterHouse } from './illustrations';
import { Button } from './motion';
import { Callout, Field, KindToken, Modal, NeedBar, PriorityBadge } from './ui';

const URGENCIES: Urgency[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

function Choice({ selected, onSelect, children }: { selected: boolean; onSelect: () => void; children: React.ReactNode }) {
  return (
    <motion.label
      whileHover={{ y: -2 }}
      className={`flex cursor-pointer items-center gap-4 rounded-3xl border-2 p-4 transition-colors ${selected ? 'border-terracotta bg-peach-soft/60' : 'border-line bg-white hover:border-peach'}`}
    >
      <input type="radio" className="sr-only" checked={selected} onChange={onSelect} />
      <span className={`grid size-6 shrink-0 place-items-center rounded-full border-2 ${selected ? 'border-terracotta-600 bg-terracotta-600' : 'border-earth-faint'}`}>
        {selected && <Check className="size-3.5 text-white" strokeWidth={4} />}
      </span>
      {children}
    </motion.label>
  );
}

// ---------------------------------------------------------------------------
// Claim a pickup → choose which shelter request it goes to
// ---------------------------------------------------------------------------

export function ClaimModal({ bundle, onClose }: { bundle: Bundle; onClose: () => void }) {
  const { snapshot, api, actor, run, celebrate } = useApp();
  const idx = indexSnapshot(snapshot);
  const point = idx.points.get(bundle.collectionPointId);
  const matches = useMemo(() => (point ? rankNeedsForBundle(bundle, point, snapshot.needs, snapshot.shelters) : []), [bundle, point, snapshot.needs, snapshot.shelters]);
  // A pickup opportunity created by an administrator is preselected.
  const [needId, setNeedId] = useState((bundle.allocatedNeedId && matches.find((m) => m.need.id === bundle.allocatedNeedId)?.need.id) || matches[0]?.need.id || '');
  // One id per modal: a double-click sends the same requestId, so it can only claim once.
  const [requestId] = useState(newRequestId);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    const r = await run('Pickup claimed', () => api.claimBundle(actor, { bundleId: bundle.id, needId, requestId }), { quiet: true, toastOnFail: true });
    setBusy(false);
    if (r.ok) {
      const m = matches.find((x) => x.need.id === needId);
      onClose();
      celebrate({ title: 'Pickup claimed!', message: `${bundle.label} is yours. ${point?.name} is expecting you, and ${m?.shelter.name ?? 'the shelter'} knows it's coming.` });
      go(`pickups/${bundle.id}`);
    } else if (r.code === 'BUNDLE_TAKEN') onClose();
  }

  return (
    <Modal
      title={`Claim ${bundle.label}`}
      subtitle={`${kindLabel(bundle.kind, bundle.fit, bundle.quantity)} · ${CONDITION_LABEL[bundle.condition].toLowerCase()} · at ${point?.name ?? 'collection point'}`}
      onClose={onClose}
      art={<DonationBox width={64} open item={bundle.kind} />}
    >
      {matches.length === 0 ? (
        <Callout>No shelter needs {kindLabel(bundle.kind, bundle.fit)} right now. This bundle stays in stock until a request comes in.</Callout>
      ) : (
        <>
          <p className="mb-3 text-sm text-earth-soft">Where should it go? Shelters are ranked by urgency, how much of this bundle they can use, and distance.</p>
          <div className="grid gap-3">
            {matches.slice(0, 5).map((m, i) => (
              <Choice key={m.need.id} selected={needId === m.need.id} onSelect={() => setNeedId(m.need.id)}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-display font-bold">
                    {m.shelter.name}
                    {m.need.id === bundle.allocatedNeedId ? (
                      <span className="chip bg-mustard text-earth">Approved by {bundle.allocatedByName}</span>
                    ) : (
                      i === 0 && <span className="chip bg-forest text-[#fff9f2]">Best match</span>
                    )}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-earth-soft">
                    <PriorityBadge urgency={m.need.urgency} />
                    <span>needs {m.remaining} more</span>
                    <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{m.distanceKm.toFixed(1)} km</span>
                  </div>
                  {m.need.note && <div className="mt-1.5 text-sm italic text-earth-soft">“{m.need.note}”</div>}
                </div>
                <div className="text-right">
                  <div className="font-display text-2xl font-extrabold text-terracotta-700">{Math.min(bundle.quantity, m.remaining)}</div>
                  <div className="text-xs text-earth-soft">count here</div>
                </div>
              </Choice>
            ))}
          </div>
        </>
      )}
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <Button variant="ghost" onClick={onClose}>Not now</Button>
        <Button variant="primary" icon={<HandHeart className="size-4" />} disabled={!needId || busy} onClick={confirm}>
          {busy ? 'Claiming…' : 'Claim a Pickup'}
        </Button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// From a shelter request → pick a bundle to send
// ---------------------------------------------------------------------------

export function FindBundleModal({ need, onClose }: { need: ShelterNeed; onClose: () => void }) {
  const { snapshot, api, actor, run, celebrate } = useApp();
  const idx = indexSnapshot(snapshot);
  const shelter = idx.shelters.get(need.shelterId);
  const live = idx.needs.get(need.id) ?? need;
  const remaining = remainingOf(live);
  const options = snapshot.bundles
    .filter((b) => isDispatchable(b) && bundleMatchesNeed(b, live))
    .map((b) => {
      const p = idx.points.get(b.collectionPointId);
      return { b, p, km: p && shelter ? distanceKm(p, shelter) : 0 };
    })
    .sort((x, y) => x.km - y.km);
  const [requestIds] = useState(() => new Map<string, string>());
  const [busyId, setBusyId] = useState<string | null>(null);

  async function claim(bundle: Bundle) {
    if (!requestIds.has(bundle.id)) requestIds.set(bundle.id, newRequestId());
    setBusyId(bundle.id);
    const r = await run('Pickup claimed', () => api.claimBundle(actor, { bundleId: bundle.id, needId: live.id, requestId: requestIds.get(bundle.id) }), { quiet: true, toastOnFail: true });
    setBusyId(null);
    if (r.ok) {
      onClose();
      celebrate({ title: 'On its way soon!', message: `You claimed ${bundle.label} for ${shelter?.name}. Thank you for bringing a little warmth tonight.` });
      go(`pickups/${bundle.id}`);
    }
  }

  return (
    <Modal title={`Send supplies to ${shelter?.name ?? 'this shelter'}`} subtitle={`${Math.max(0, remaining)} more ${kindLabel(live.kind, live.fit)} needed`} onClose={onClose} art={<ShelterHouse width={64} />}>
      <NeedBar requested={live.requested} fulfilled={live.fulfilled} pledged={live.pledged} className="mb-5" />
      {options.length === 0 ? (
        <Callout>No matching bundles are in stock right now. As soon as a collection point logs some, they will show up here.</Callout>
      ) : (
        <div className="grid gap-3">
          {options.map(({ b, p, km }) => (
            <div key={b.id} className="flex items-center gap-4 rounded-3xl border border-line bg-white p-4">
              <KindToken kind={b.kind} size={48} />
              <div className="min-w-0 flex-1">
                <div className="font-display font-bold">{b.label} · {kindLabel(b.kind, b.fit, b.quantity)}</div>
                <div className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-earth-soft">
                  <span>{p?.name}</span>
                  <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{km.toFixed(1)} km away</span>
                </div>
              </div>
              <Button size="sm" variant="primary" disabled={busyId !== null || remaining <= 0} onClick={() => claim(b)}>
                {busyId === b.id ? 'Claiming…' : 'Claim'}
              </Button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Reroute after a mid-route change
// ---------------------------------------------------------------------------

export function RerouteModal({ claim, onClose, propose = false }: { claim: Claim; onClose: () => void; propose?: boolean }) {
  const { snapshot, api, actor, run } = useApp();
  const smart = useSmartWarmth();
  const idx = indexSnapshot(snapshot);
  const bundle = idx.bundles.get(claim.bundleId);
  const point = idx.points.get(claim.collectionPointId);
  const current = idx.shelters.get(claim.shelterId);
  const profile = snapshot.profiles.find((p) => p.id === claim.volunteerId);
  // Rescue ranking: Warmth Priority first, then distance. A critical shelter beats a closer quiet one.
  const options = (bundle && point ? rankNeedsForBundle({ ...bundle, quantity: claim.quantity }, point, snapshot.needs, snapshot.shelters, claim.needId) : [])
    .map((m) => {
      const priority = smart.scoreOf.get(m.shelter.id)?.score ?? 0;
      const extraKm = current ? distanceKm(current, m.shelter) : m.distanceKm;
      return { ...m, priority, extraKm, rank: priority * 0.7 + (Math.min(claim.quantity, m.remaining) / claim.quantity) * 20 - extraKm * 1.2 };
    })
    .sort((a, b) => b.rank - a.rank);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const tooHeavy = !!profile && claim.quantity > profile.capacity;
  return (
    <Modal
      title={propose ? `Propose a new destination for ${claim.volunteerName}` : 'Reroute this bundle'}
      subtitle={propose ? 'They decide: nothing moves until the volunteer approves' : "Shelters that still need what you're carrying, most urgent first"}
      onClose={onClose}
      art={<DeliveryVan width={72} moving />}
    >
      {tooHeavy && <div className="mb-3"><Callout tone="warn">{claim.volunteerName}'s profile says they carry up to {profile!.capacity} pieces; this bundle has {claim.quantity}.</Callout></div>}
      {propose && (
        <Field label="Note for the volunteer" hint="Optional" className="mb-4">
          {(p) => <input {...p} className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={160} placeholder="e.g. Pushta got a truckload from the Red Cross" />}
        </Field>
      )}
      {options.length === 0 ? (
        <Callout>No other shelter needs this right now. The volunteer can deliver anyway or return it to stock.</Callout>
      ) : (
        <div className="grid gap-3">
          {options.map((m, i) => (
            <div key={m.need.id} className="flex items-center gap-4 rounded-3xl border border-line bg-white p-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 font-display font-bold">
                  {m.shelter.name}
                  {i === 0 && <span className="chip bg-forest text-[#fff9f2]">Recommended</span>}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-earth-soft">
                  <PriorityBadge urgency={m.need.urgency} />
                  <span>Warmth Priority {Math.round(m.priority)}</span>
                  <span>needs {m.remaining} more</span>
                  <span>{m.extraKm.toFixed(1)} km from the current destination</span>
                </div>
              </div>
              <Button
                size="sm"
                variant="primary"
                icon={<Truck className="size-4" />}
                wiggle="nudge"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  const r = propose
                    ? await run('Reroute proposed', () => api.op('proposeReroute', actor, { claimId: claim.id, needId: m.need.id, note }))
                    : await run('Rerouted', () => api.rerouteClaim(actor, { claimId: claim.id, newNeedId: m.need.id }));
                  setBusy(false);
                  if (r.ok) onClose();
                }}
              >
                {propose ? 'Propose' : 'Go here'}
              </Button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Mark as delivered (how many pieces were actually handed over)
// ---------------------------------------------------------------------------

export function DeliverModal({ claim, onClose }: { claim: Claim; onClose: () => void }) {
  const { snapshot, api, actor, run, celebrate } = useApp();
  const shelter = snapshot.shelters.find((s) => s.id === claim.shelterId);
  const [qty, setQty] = useState(String(claim.quantity));
  const [busy, setBusy] = useState(false);
  const n = Number(qty);
  const error = qty.trim() === '' || !Number.isInteger(n) ? 'Enter a whole number.' : n < 0 ? 'Cannot be negative.' : n > claim.quantity ? `This bundle only has ${claim.quantity} pieces.` : null;

  async function save() {
    if (error) return;
    setBusy(true);
    const r = await run('Delivered', () => api.confirmDelivery(actor, { claimId: claim.id, deliveredQuantity: n }), { quiet: true, toastOnFail: true });
    setBusy(false);
    if (r.ok) {
      onClose();
      celebrate({ title: 'Delivered with love', message: `${n} pieces are keeping people at ${shelter?.name ?? 'the shelter'} warm tonight. Stock and the request are already updated.` });
    }
  }

  return (
    <Modal title="Mark as delivered" subtitle={`Handing over at ${shelter?.name ?? 'the shelter'}`} onClose={onClose} art={<ShelterHouse width={64} />}>
      <Field label="Pieces handed over" error={error} hint={`Usually all ${claim.quantity}. Fewer is fine if the shelter asked for less.`}>
        {(p) => <input {...p} className="input" type="number" inputMode="numeric" min={0} max={claim.quantity} value={qty} onChange={(e) => setQty(e.target.value)} />}
      </Field>
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="ghost" onClick={onClose}>Back</Button>
        <Button variant="forest" icon={<Check className="size-4" />} disabled={busy || !!error} onClick={save}>
          {busy ? 'Saving…' : 'Mark as Delivered'}
        </Button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Administrator: edit a request (optimistic locking with `revision`)
// ---------------------------------------------------------------------------

export function NeedEditor({ need, onClose }: { need: ShelterNeed; onClose: () => void }) {
  const { snapshot, api, actor, run } = useApp();
  const shelter = snapshot.shelters.find((s) => s.id === need.shelterId);
  const [base, setBase] = useState(need);
  const [requested, setRequested] = useState(String(need.requested));
  const [urgency, setUrgency] = useState<Urgency>(need.urgency);
  const [cancelled, setCancelled] = useState(need.status === 'CANCELLED');
  const [note, setNote] = useState(need.note ?? '');
  const [stale, setStale] = useState<ShelterNeed | null>(null);
  const [busy, setBusy] = useState(false);

  const live = snapshot.needs.find((n) => n.id === need.id) ?? need;
  const inFlight = snapshot.claims.filter((c) => c.needId === need.id && isActiveClaim(c));
  const req = Number(requested);
  const error = !cancelled && (!Number.isInteger(req) || req < 0) ? 'Enter a whole number, 0 or more.' : null;
  const overBy = cancelled ? live.pledged : live.pledged + live.fulfilled - req;

  async function save() {
    if (error) return;
    setBusy(true);
    const status: NeedStatus | null = cancelled ? 'CANCELLED' : base.status === 'CANCELLED' ? 'OPEN' : null;
    const r = await run('Request updated', () => api.updateNeed(actor, { needId: need.id, expectedRevision: base.revision ?? 0, requested: req, urgency, status, note }));
    setBusy(false);
    if (r.ok) return onClose();
    if (r.code === 'STALE_NEED') {
      const latest = (r.data as { need?: ShelterNeed } | undefined)?.need;
      if (latest) {
        setStale(latest);
        setBase(latest);
      }
    }
  }

  return (
    <Modal title="Update shelter request" subtitle={`${shelter?.name} · ${kindLabel(need.kind, need.fit)}`} onClose={onClose}>
      {stale && (
        <div className="mb-4">
          <Callout tone="warn">
            <strong>{stale.updatedByName ?? 'Someone'} changed this request while you were editing.</strong> Their version: {stale.requested} requested, {URGENCY_LABEL[stale.urgency].toLowerCase()} priority. Your changes are kept below; save again to apply them on top.
          </Callout>
        </div>
      )}
      <NeedBar requested={live.requested} fulfilled={live.fulfilled} pledged={live.pledged} className="mb-5" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Total requested" error={error}>
          {(p) => <input {...p} className="input" type="number" min={0} value={requested} onChange={(e) => setRequested(e.target.value)} disabled={cancelled} />}
        </Field>
        <Field label="Priority">
          {(p) => (
            <select {...p} className="input" value={urgency} onChange={(e) => setUrgency(e.target.value as Urgency)}>
              {URGENCIES.map((u) => <option key={u} value={u}>{URGENCY_LABEL[u]}</option>)}
            </select>
          )}
        </Field>
        <Field label="Note for volunteers" className="sm:col-span-2">
          {(p) => <input {...p} className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Men's sizes L–XL, deliver to the back gate" maxLength={160} />}
        </Field>
        <label className="flex items-center gap-3 text-sm font-semibold sm:col-span-2">
          <input type="checkbox" className="size-5 accent-terracotta-600" checked={cancelled} onChange={(e) => setCancelled(e.target.checked)} />
          Cancel this request (the shelter no longer needs it)
        </label>
      </div>
      {overBy > 0 && inFlight.length > 0 && (
        <div className="mt-4">
          <Callout tone="warn">
            {overBy} more than needed would already be on the way. The {inFlight.length > 1 ? 'newest volunteers' : 'volunteer'} carrying it will get an alert straight away, with a suggested shelter to reroute to.
          </Callout>
        </div>
      )}
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="ghost" onClick={onClose}>Close</Button>
        <Button variant="primary" icon={<Check className="size-4" />} disabled={busy || !!error} onClick={save}>
          {busy ? 'Saving…' : stale ? 'Save on top of latest' : 'Save changes'}
        </Button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Administrator: post a new request
// ---------------------------------------------------------------------------

export function CreateNeedModal({ shelterId, onClose }: { shelterId?: string; onClose: () => void }) {
  const { snapshot, api, actor, run } = useApp();
  const [form, setForm] = useState({ shelterId: shelterId ?? snapshot.shelters[0]?.id ?? '', kind: 'BLANKET' as ItemKind, fit: 'ADULT' as Fit, requested: '10', urgency: 'HIGH' as Urgency, note: '' });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const qty = Number(form.requested);
  const errors = {
    shelterId: form.shelterId ? null : 'Pick a shelter.',
    requested: !Number.isInteger(qty) || qty < 1 ? 'Ask for at least 1.' : qty > 2000 ? 'That is more than any shelter here can store.' : null,
  };
  const invalid = Object.values(errors).some(Boolean);

  async function save() {
    setTouched(true);
    if (invalid) return;
    setBusy(true);
    const r = await run('Request posted', () => api.createNeed(actor, { ...form, requested: qty }));
    setBusy(false);
    if (r.ok) onClose();
  }

  return (
    <Modal title="Post a shelter request" subtitle="Volunteers see it the moment you save" onClose={onClose} art={<ShelterHouse width={64} />}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Shelter" error={touched ? errors.shelterId : null} className="sm:col-span-2">
          {(p) => (
            <select {...p} className="input" value={form.shelterId} onChange={(e) => set('shelterId', e.target.value)}>
              {snapshot.shelters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
        </Field>
        <Field label="Item">
          {(p) => (
            <select {...p} className="input" value={form.kind} onChange={(e) => set('kind', e.target.value as ItemKind)}>
              {(['BLANKET', 'JACKET'] as ItemKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          )}
        </Field>
        <Field label="Size">
          {(p) => (
            <select {...p} className="input" value={form.fit} onChange={(e) => set('fit', e.target.value as Fit)}>
              {(['ADULT', 'CHILD', 'ANY'] as Fit[]).map((k) => <option key={k} value={k}>{FIT_LABEL[k]}</option>)}
            </select>
          )}
        </Field>
        <Field label="How many" error={touched || form.requested !== '10' ? errors.requested : null}>
          {(p) => <input {...p} className="input" type="number" min={1} value={form.requested} onChange={(e) => set('requested', e.target.value)} />}
        </Field>
        <Field label="Priority">
          {(p) => (
            <select {...p} className="input" value={form.urgency} onChange={(e) => set('urgency', e.target.value as Urgency)}>
              {URGENCIES.map((u) => <option key={u} value={u}>{URGENCY_LABEL[u]}</option>)}
            </select>
          )}
        </Field>
        <Field label="Note" hint="Optional: sizes, gate, timing" className="sm:col-span-2">
          {(p) => <input {...p} className="input" value={form.note} onChange={(e) => set('note', e.target.value)} maxLength={160} />}
        </Field>
      </div>
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={<Send className="size-4" />} wiggle="nudge" disabled={busy || (touched && invalid)} onClick={save}>
          {busy ? 'Posting…' : 'Post request'}
        </Button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Collection point manager: log a donated bundle into inventory
// ---------------------------------------------------------------------------

export function AddBundleModal({ collectionPointId, onClose }: { collectionPointId?: string; onClose: () => void }) {
  const { snapshot, api, actor, run } = useApp();
  const [form, setForm] = useState({
    collectionPointId: collectionPointId ?? snapshot.collectionPoints[0]?.id ?? '',
    kind: 'BLANKET' as ItemKind,
    fit: 'ADULT' as Fit,
    quantity: '10',
    condition: 'NEW' as Condition,
    label: '',
    notes: '',
    sizes: '',
  });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const qty = Number(form.quantity);
  const errors = {
    quantity: !Number.isInteger(qty) || qty < 1 ? 'A bundle holds at least 1 piece.' : qty > 60 ? 'Split it: one bundle should be something a volunteer can carry (60 max).' : null,
    label: form.label && !/^[A-Za-z0-9-]{2,12}$/.test(form.label) ? '2–12 letters, numbers or dashes.' : null,
  };
  const invalid = Object.values(errors).some(Boolean);

  async function save() {
    setTouched(true);
    if (invalid) return;
    setBusy(true);
    const r = await run('Donation logged', () => api.addBundle(actor, { ...form, quantity: qty, label: form.label.toUpperCase() }));
    setBusy(false);
    if (r.ok) onClose();
  }

  return (
    <Modal title="Donate Supplies" subtitle="Log one sealed bag or box a volunteer can carry" onClose={onClose} art={<DonationBox width={64} open item={form.kind} />}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Collection point" className="sm:col-span-2">
          {(p) => (
            <select {...p} className="input" value={form.collectionPointId} onChange={(e) => set('collectionPointId', e.target.value)}>
              {snapshot.collectionPoints.map((cp) => <option key={cp.id} value={cp.id}>{cp.name}</option>)}
            </select>
          )}
        </Field>
        <Field label="Item">
          {(p) => (
            <select {...p} className="input" value={form.kind} onChange={(e) => set('kind', e.target.value as ItemKind)}>
              {(['BLANKET', 'JACKET'] as ItemKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          )}
        </Field>
        <Field label="Size">
          {(p) => (
            <select {...p} className="input" value={form.fit} onChange={(e) => set('fit', e.target.value as Fit)}>
              {(['ADULT', 'CHILD'] as Fit[]).map((k) => <option key={k} value={k}>{FIT_LABEL[k]}</option>)}
            </select>
          )}
        </Field>
        <Field label="Pieces in bundle" error={touched || form.quantity !== '10' ? errors.quantity : null}>
          {(p) => <input {...p} className="input" type="number" min={1} max={60} value={form.quantity} onChange={(e) => set('quantity', e.target.value)} />}
        </Field>
        <Field label="Condition">
          {(p) => (
            <select {...p} className="input" value={form.condition} onChange={(e) => set('condition', e.target.value as Condition)}>
              {(Object.keys(CONDITION_LABEL) as Condition[]).map((c) => <option key={c} value={c}>{CONDITION_LABEL[c]}</option>)}
            </select>
          )}
        </Field>
        <Field label="Bag label" error={errors.label} hint="Leave blank to auto-number">
          {(p) => <input {...p} className="input uppercase" value={form.label} onChange={(e) => set('label', e.target.value)} placeholder="BL-7F2A" />}
        </Field>
        <Field label="Notes" hint="Optional">
          {(p) => <input {...p} className="input" value={form.notes} onChange={(e) => set('notes', e.target.value)} maxLength={120} />}
        </Field>
        {form.kind === 'JACKET' && (
          <Field label="Size breakdown" hint='Optional, e.g. "S:2 M:4 L:4"' className="sm:col-span-2">
            {(p) => <input {...p} className="input" value={form.sizes} onChange={(e) => set('sizes', e.target.value)} maxLength={60} />}
          </Field>
        )}
        {(form.condition === 'DAMAGED' || form.condition === 'NEEDS_CLEANING') && (
          <div className="sm:col-span-2">
            <Callout tone="warn">This bundle will be stored and tracked, but it cannot be dispatched until a manager marks it New or Gently used.</Callout>
          </div>
        )}
      </div>
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={<PackagePlus className="size-4" />} disabled={busy || (touched && invalid)} onClick={save}>
          {busy ? 'Saving…' : 'Add to inventory'}
        </Button>
      </div>
    </Modal>
  );
}
