import { useMemo, useState } from 'react';
import type { Bundle, Condition, Fit, ItemKind, NeedStatus, ShelterNeed, Urgency } from '../../shared/domain';
import { bundleMatchesNeed, distanceKm, isActiveClaim, kindLabel, rankNeedsForBundle, remainingOf } from '../../shared/domain';
import { FIT_LABEL, KIND_LABEL, URGENCY_LABEL, indexSnapshot, newRequestId } from '../lib/format';
import { useApp } from '../state/AppContext';
import { IconAlert, IconPin, KindIcon } from './Icons';
import { Modal, NeedProgress, UrgencyBadge } from './ui';

const URGENCIES: Urgency[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

// ---------------------------------------------------------------------------
// Claim a bundle → pick the shelter request it goes to
// ---------------------------------------------------------------------------

export function ClaimModal({ bundle, onClose }: { bundle: Bundle; onClose: () => void }) {
  const { snapshot, api, actor, run } = useApp();
  const idx = indexSnapshot(snapshot);
  const point = idx.points.get(bundle.collectionPointId);
  const matches = useMemo(
    () => (point ? rankNeedsForBundle(bundle, point, snapshot.needs, snapshot.shelters) : []),
    [bundle, point, snapshot.needs, snapshot.shelters],
  );
  const [needId, setNeedId] = useState(matches[0]?.need.id ?? '');
  // One id per modal: a double-click sends the same requestId, so it can only claim once.
  const [requestId] = useState(newRequestId);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    const r = await run('Pickup claimed', () => api.claimBundle(actor, { bundleId: bundle.id, needId, requestId }));
    setBusy(false);
    if (r.ok || r.code === 'BUNDLE_TAKEN') onClose();
  }

  return (
    <Modal title={`Claim ${bundle.label}`} subtitle={`${kindLabel(bundle.kind, bundle.fit, bundle.quantity)} · ${bundle.condition.toLowerCase()} · at ${point?.name ?? 'collection point'}`} onClose={onClose}>
      {matches.length === 0 ? (
        <div className="callout callout-info">No shelter currently needs {kindLabel(bundle.kind, bundle.fit)}. It stays in stock until a request comes in.</div>
      ) : (
        <>
          <p className="muted small">Ranked by urgency, how much of this bundle is useful there, and distance.</p>
          <div className="choice-list">
            {matches.map((m, i) => (
              <label key={m.need.id} className={`choice ${needId === m.need.id ? 'selected' : ''}`}>
                <input type="radio" name="need" value={m.need.id} checked={needId === m.need.id} onChange={() => setNeedId(m.need.id)} />
                <div className="choice-main">
                  <div className="choice-title">
                    {m.shelter.name} {i === 0 && <span className="badge badge-best">Best match</span>}
                  </div>
                  <div className="choice-meta">
                    <UrgencyBadge urgency={m.need.urgency} />
                    <span>needs {m.remaining} more {kindLabel(m.need.kind, m.need.fit)}</span>
                    <span><IconPin size={13} /> {m.distanceKm.toFixed(1)} km</span>
                  </div>
                  {m.need.note && <div className="choice-note">“{m.need.note}”</div>}
                </div>
                <div className="choice-side">
                  <strong>{Math.min(bundle.quantity, m.remaining)}</strong>
                  <span className="muted small">count here</span>
                </div>
              </label>
            ))}
          </div>
        </>
      )}
      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={!needId || busy} onClick={confirm}>
          {busy ? 'Claiming…' : 'Claim pickup'}
        </button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// From a shelter request → pick a bundle
// ---------------------------------------------------------------------------

export function FindBundleModal({ need, onClose }: { need: ShelterNeed; onClose: () => void }) {
  const { snapshot, api, actor, run } = useApp();
  const idx = indexSnapshot(snapshot);
  const shelter = idx.shelters.get(need.shelterId);
  const remaining = remainingOf(need);
  const options = snapshot.bundles
    .filter((b) => b.status === 'AVAILABLE' && bundleMatchesNeed(b, need))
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
    const r = await run('Pickup claimed', () => api.claimBundle(actor, { bundleId: bundle.id, needId: need.id, requestId: requestIds.get(bundle.id) }));
    setBusyId(null);
    if (r.ok) onClose();
  }

  return (
    <Modal title={`Fill ${shelter?.name ?? 'request'}`} subtitle={`${remaining > 0 ? remaining : 0} more ${kindLabel(need.kind, need.fit)} needed`} onClose={onClose}>
      <NeedProgress need={need} />
      {options.length === 0 ? (
        <div className="callout callout-info">No matching bundles in stock right now.</div>
      ) : (
        <div className="choice-list">
          {options.map(({ b, p, km }) => (
            <div key={b.id} className="choice">
              <span className={`kind-chip kind-${b.kind.toLowerCase()}`}><KindIcon kind={b.kind} size={16} /></span>
              <div className="choice-main">
                <div className="choice-title">{b.label} · {kindLabel(b.kind, b.fit, b.quantity)}</div>
                <div className="choice-meta">
                  <span>{p?.name}</span>
                  <span><IconPin size={13} /> {km.toFixed(1)} km away</span>
                  <span className="muted">{b.condition.toLowerCase()}</span>
                </div>
              </div>
              <button className="btn btn-primary btn-sm" disabled={busyId !== null || remaining <= 0} onClick={() => claim(b)}>
                {busyId === b.id ? 'Claiming…' : 'Claim'}
              </button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Coordinator: edit a request (optimistic locking with `revision`)
// ---------------------------------------------------------------------------

export function NeedEditor({ need, onClose }: { need: ShelterNeed; onClose: () => void }) {
  const { snapshot, api, actor, run } = useApp();
  const shelter = snapshot.shelters.find((s) => s.id === need.shelterId);
  const [base, setBase] = useState(need); // the version the coordinator is editing against
  const [requested, setRequested] = useState(need.requested);
  const [urgency, setUrgency] = useState<Urgency>(need.urgency);
  const [cancelled, setCancelled] = useState(need.status === 'CANCELLED');
  const [note, setNote] = useState(need.note ?? '');
  const [stale, setStale] = useState<ShelterNeed | null>(null);
  const [busy, setBusy] = useState(false);

  const live = snapshot.needs.find((n) => n.id === need.id) ?? need;
  const inFlight = snapshot.claims.filter((c) => c.needId === need.id && isActiveClaim(c));
  const overBy = cancelled ? live.pledged : live.pledged + live.fulfilled - requested;

  async function save() {
    setBusy(true);
    const status: NeedStatus | null = cancelled ? 'CANCELLED' : base.status === 'CANCELLED' ? 'OPEN' : null;
    const r = await run('Request updated', () =>
      api.updateNeed(actor, { needId: need.id, expectedRevision: base.revision ?? 0, requested, urgency, status, note }),
    );
    setBusy(false);
    if (r.ok) return onClose();
    if (r.code === 'STALE_NEED') {
      const latest = (r.data as { need?: ShelterNeed } | undefined)?.need;
      if (latest) {
        setStale(latest);
        setBase(latest); // next save is against the latest revision, with the editor's values kept
      }
    }
  }

  return (
    <Modal title="Update shelter request" subtitle={`${shelter?.name} · ${kindLabel(need.kind, need.fit)}`} onClose={onClose}>
      {stale && (
        <div className="callout callout-warn">
          <IconAlert size={16} />
          <div>
            <strong>{stale.updatedByName ?? 'Someone'} changed this request while you were editing.</strong>
            <div>
              Their version: {stale.requested} requested · {URGENCY_LABEL[stale.urgency].toLowerCase()} urgency · {stale.status.toLowerCase()}. Your changes are kept below. Save again to
              apply them on top.
            </div>
          </div>
        </div>
      )}
      <NeedProgress need={live} />
      <div className="form-grid">
        <label>
          Total requested
          <input type="number" min={0} value={requested} onChange={(e) => setRequested(Number(e.target.value))} disabled={cancelled} />
        </label>
        <label>
          Urgency
          <select value={urgency} onChange={(e) => setUrgency(e.target.value as Urgency)}>
            {URGENCIES.map((u) => (
              <option key={u} value={u}>{URGENCY_LABEL[u]}</option>
            ))}
          </select>
        </label>
        <label className="span-2">
          Note for volunteers
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Men's sizes L–XL, deliver to the back gate" />
        </label>
        <label className="check span-2">
          <input type="checkbox" checked={cancelled} onChange={(e) => setCancelled(e.target.checked)} /> Cancel this request (the shelter no longer needs it)
        </label>
      </div>
      {overBy > 0 && inFlight.length > 0 && (
        <div className="callout callout-warn">
          <IconAlert size={16} />
          <div>
            {overBy} more than needed would already be on the way. The {inFlight.length > 1 ? 'newest volunteers' : 'volunteer'} carrying it will get an alert straight away, with a
            suggested shelter to reroute to.
          </div>
        </div>
      )}
      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={onClose}>Close</button>
        <button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : stale ? 'Save on top of latest' : 'Save changes'}</button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Coordinator: post a new request / log a donation
// ---------------------------------------------------------------------------

export function CreateNeedModal({ shelterId, onClose }: { shelterId?: string; onClose: () => void }) {
  const { snapshot, api, actor, run } = useApp();
  const [form, setForm] = useState({ shelterId: shelterId ?? snapshot.shelters[0]?.id ?? '', kind: 'BLANKET' as ItemKind, fit: 'ADULT' as Fit, requested: 10, urgency: 'HIGH' as Urgency, note: '' });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    setBusy(true);
    const r = await run('Request posted', () => api.createNeed(actor, form));
    setBusy(false);
    if (r.ok) onClose();
  }

  return (
    <Modal title="Post a shelter request" subtitle="Volunteers see it immediately" onClose={onClose}>
      <div className="form-grid">
        <label className="span-2">
          Shelter
          <select value={form.shelterId} onChange={(e) => set('shelterId', e.target.value)}>
            {snapshot.shelters.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
        <label>
          Item
          <select value={form.kind} onChange={(e) => set('kind', e.target.value as ItemKind)}>
            {(['BLANKET', 'JACKET'] as ItemKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </select>
        </label>
        <label>
          Size
          <select value={form.fit} onChange={(e) => set('fit', e.target.value as Fit)}>
            {(['ADULT', 'CHILD', 'ANY'] as Fit[]).map((k) => <option key={k} value={k}>{FIT_LABEL[k]}</option>)}
          </select>
        </label>
        <label>
          How many
          <input type="number" min={1} value={form.requested} onChange={(e) => set('requested', Number(e.target.value))} />
        </label>
        <label>
          Urgency
          <select value={form.urgency} onChange={(e) => set('urgency', e.target.value as Urgency)}>
            {URGENCIES.map((u) => <option key={u} value={u}>{URGENCY_LABEL[u]}</option>)}
          </select>
        </label>
        <label className="span-2">
          Note
          <input value={form.note} onChange={(e) => set('note', e.target.value)} placeholder="Optional" />
        </label>
      </div>
      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={busy || !form.shelterId || form.requested < 1} onClick={save}>{busy ? 'Posting…' : 'Post request'}</button>
      </div>
    </Modal>
  );
}

export function AddBundleModal({ collectionPointId, onClose }: { collectionPointId?: string; onClose: () => void }) {
  const { snapshot, api, actor, run } = useApp();
  const [form, setForm] = useState({
    collectionPointId: collectionPointId ?? snapshot.collectionPoints[0]?.id ?? '',
    kind: 'BLANKET' as ItemKind,
    fit: 'ADULT' as Fit,
    quantity: 10,
    condition: 'GOOD' as Condition,
    label: '',
    notes: '',
  });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    setBusy(true);
    const r = await run('Donation logged', () => api.addBundle(actor, form));
    setBusy(false);
    if (r.ok) onClose();
  }

  return (
    <Modal title="Log a donated bundle" subtitle="One sealed bag or box that a volunteer can carry" onClose={onClose}>
      <div className="form-grid">
        <label className="span-2">
          Collection point
          <select value={form.collectionPointId} onChange={(e) => set('collectionPointId', e.target.value)}>
            {snapshot.collectionPoints.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label>
          Item
          <select value={form.kind} onChange={(e) => set('kind', e.target.value as ItemKind)}>
            {(['BLANKET', 'JACKET'] as ItemKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </select>
        </label>
        <label>
          Size
          <select value={form.fit} onChange={(e) => set('fit', e.target.value as Fit)}>
            {(['ADULT', 'CHILD'] as Fit[]).map((k) => <option key={k} value={k}>{FIT_LABEL[k]}</option>)}
          </select>
        </label>
        <label>
          Pieces in bundle
          <input type="number" min={1} value={form.quantity} onChange={(e) => set('quantity', Number(e.target.value))} />
        </label>
        <label>
          Condition
          <select value={form.condition} onChange={(e) => set('condition', e.target.value as Condition)}>
            <option value="NEW">New</option>
            <option value="GOOD">Good</option>
            <option value="WORN">Worn but usable</option>
          </select>
        </label>
        <label>
          Bag label
          <input value={form.label} onChange={(e) => set('label', e.target.value)} placeholder="Auto, e.g. BL-7F2A" />
        </label>
        <label>
          Notes
          <input value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Optional" />
        </label>
      </div>
      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={busy || form.quantity < 1} onClick={save}>{busy ? 'Saving…' : 'Add to stock'}</button>
      </div>
    </Modal>
  );
}
