import { motion } from 'framer-motion';
import { ArrowLeft, Download, Lock, MapPin, PencilLine, Printer, Truck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CONDITION_LABEL, kindLabel } from '../../shared/domain';
import { BundleEditModal } from '../components/adminModals';
import { PassportBook } from '../components/illustrations';
import { Button } from '../components/motion';
import { QrCodeImage } from '../components/qr';
import { ConditionChip, EmptyState, KindToken, ModalSlot } from '../components/ui';
import { indexSnapshot } from '../lib/format';
import { EVENT_LABEL, passportUrl, passportView } from '../lib/passport';
import { go, href } from '../lib/router';
import { useApp } from '../state/AppContext';
import QRCode from 'qrcode';

const DOT: Record<string, string> = {
  REGISTERED: 'bg-mustard',
  VERIFIED: 'bg-forest',
  CONDITION_CHANGED: 'bg-peach',
  PREPARED: 'bg-mustard',
  VOLUNTEER_ASSIGNED: 'bg-terracotta',
  PICKUP_CONFIRMED: 'bg-terracotta',
  IN_TRANSIT: 'bg-terracotta-600',
  DELIVERED: 'bg-forest',
  REROUTE_PROPOSED: 'bg-mustard',
  REROUTED: 'bg-terracotta-700',
  HANDOVER_REQUESTED: 'bg-mustard',
  HANDOVER: 'bg-terracotta-700',
  RELEASED: 'bg-earth-faint',
  EXPIRED: 'bg-earth-faint',
};

export default function Passport({ id }: { id: string }) {
  const { snapshot, actor, loading, canManageStock } = useApp();
  const idx = indexSnapshot(snapshot);
  const bundle = snapshot.bundles.find((b) => b.id === id);
  const view = useMemo(() => (bundle ? passportView(bundle, snapshot.bundleEvents, snapshot.claims, actor) : null), [bundle, snapshot.bundleEvents, snapshot.claims, actor]);
  const [editing, setEditing] = useState(false);

  if (loading) return <div className="mx-auto max-w-5xl px-5"><div className="skeleton h-96" /></div>;
  if (!bundle || !view)
    return (
      <div className="mx-auto max-w-5xl px-5">
        <EmptyState art={<PassportBook width={100} />} title="No passport with that code">
          <a className="font-bold text-terracotta-700 underline" href={href('passports')}>Scan another bundle</a>
        </EmptyState>
      </div>
    );

  const point = idx.points.get(bundle.collectionPointId);
  const claim = view.claim;
  const dest = claim ? idx.shelters.get(claim.shelterId) : bundle.allocatedNeedId ? idx.shelters.get(idx.needs.get(bundle.allocatedNeedId)?.shelterId ?? '') : undefined;
  const location = bundle.status === 'DELIVERED' ? dest?.name : bundle.status === 'IN_TRANSIT' ? 'On the road' : point?.name;
  const status = bundle.status === 'AVAILABLE' ? 'In storage' : bundle.status === 'CLAIMED' ? 'Assigned to a volunteer' : bundle.status === 'IN_TRANSIT' ? 'In transit' : 'Delivered';
  const url = passportUrl(bundle.id);

  const download = async () => {
    const data = await QRCode.toDataURL(url, { margin: 2, width: 600, color: { dark: '#49382F', light: '#FFFFFF' } });
    const a = document.createElement('a');
    a.href = data;
    a.download = `${bundle.label}-passport-qr.png`;
    a.click();
  };

  return (
    <div className="mx-auto max-w-6xl px-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <a href={href('passports')} className="inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-bold text-earth-soft hover:bg-cream hover:text-earth">
          <ArrowLeft className="size-4" /> All passports
        </a>
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" icon={<Truck className="size-4" />} onClick={() => go(`pickups/${bundle.id}`)}>Pickup view</Button>
          {canManageStock && bundle.status === 'AVAILABLE' && <Button size="sm" variant="secondary" icon={<PencilLine className="size-4" />} onClick={() => setEditing(true)}>Verify or update</Button>}
        </div>
      </div>

      <section className="card overflow-hidden">
        <div className="grid gap-6 bg-forest p-6 text-cream sm:p-8 md:grid-cols-[1fr_auto]">
          <div className="flex gap-5">
            <KindToken kind={bundle.kind} size={72} />
            <div>
              <span className="eyebrow !bg-cream/15 !text-cream">Digital Blanket Passport</span>
              <h1 className="mt-3 text-3xl font-extrabold !text-cream">{bundle.label}</h1>
              <p className="mt-1 text-cream/80">{kindLabel(bundle.kind, bundle.fit, bundle.quantity)}{bundle.sizes ? ` · sizes ${bundle.sizes}` : ''}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <ConditionChip condition={bundle.condition} />
                <span className="chip bg-cream/15 text-cream">{status}</span>
                {bundle.isDemo && <span className="chip bg-mustard text-earth">demonstration data</span>}
              </div>
            </div>
          </div>
          <div className="flex flex-col items-center gap-2">
            <QrCodeImage value={url} size={150} label={bundle.label} />
            <div className="flex gap-1 print:hidden">
              <button onClick={download} className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold text-cream hover:bg-cream/10"><Download className="size-3.5" />PNG</button>
              <button onClick={() => window.print()} className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold text-cream hover:bg-cream/10"><Printer className="size-3.5" />Print label</button>
            </div>
          </div>
        </div>

        <dl className="grid gap-4 p-6 text-sm sm:grid-cols-2 sm:p-8 lg:grid-cols-4">
          <div><dt className="text-xs font-bold uppercase tracking-wide text-earth-faint">Origin</dt><dd className="mt-1 font-semibold">{point?.name}</dd><dd className="text-earth-soft">{point?.address}</dd></div>
          <div><dt className="text-xs font-bold uppercase tracking-wide text-earth-faint">Current location</dt><dd className="mt-1 flex items-center gap-1 font-semibold"><MapPin className="size-3.5" />{location ?? '—'}</dd></div>
          <div><dt className="text-xs font-bold uppercase tracking-wide text-earth-faint">Intended destination</dt><dd className="mt-1 font-semibold">{dest?.name ?? 'Not assigned yet'}</dd></div>
          <div>
            <dt className="text-xs font-bold uppercase tracking-wide text-earth-faint">Assigned volunteer</dt>
            <dd className="mt-1 flex items-center gap-1 font-semibold">{!view.authorized && view.volunteer && <Lock className="size-3.5" />}{view.volunteer ?? 'None yet'}</dd>
            {!view.authorized && view.volunteer && <dd className="text-xs text-earth-soft">Names are shown only to staff and the volunteers involved.</dd>}
          </div>
          <div><dt className="text-xs font-bold uppercase tracking-wide text-earth-faint">Condition</dt><dd className="mt-1 font-semibold">{CONDITION_LABEL[bundle.condition]}</dd></div>
          <div><dt className="text-xs font-bold uppercase tracking-wide text-earth-faint">Registered</dt><dd className="mt-1 font-semibold">{new Date(bundle.createdAt).toLocaleString()}</dd></div>
          <div><dt className="text-xs font-bold uppercase tracking-wide text-earth-faint">Pickup ID</dt><dd className="mt-1 font-mono text-xs">{claim?.id.slice(0, 8) ?? '—'}</dd></div>
          <div><dt className="text-xs font-bold uppercase tracking-wide text-earth-faint">Bundle ID</dt><dd className="mt-1 break-all font-mono text-xs">{bundle.id}</dd></div>
        </dl>
      </section>

      <section className="card mt-6 p-6 sm:p-8">
        <h2 className="text-xl font-extrabold">Journey history</h2>
        <p className="text-sm text-earth-soft">Append-only. Every entry has an event ID, time, who, where, and the status before and after.</p>
        <ol className="relative mt-6 grid gap-5 pl-8 before:absolute before:bottom-2 before:left-[11px] before:top-2 before:border-l-2 before:border-dashed before:border-peach">
          {view.timeline.map((e, i) => (
            <motion.li key={e.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }} className="relative">
              <span className={`absolute -left-8 top-1 size-6 rounded-full border-4 border-white shadow ${DOT[e.type] ?? 'bg-earth-faint'}`} />
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-display font-bold">{EVENT_LABEL[e.type]}</h3>
                <time className="text-xs text-earth-faint">{new Date(e.createdAt).toLocaleString()}</time>
              </div>
              <p className="text-sm text-earth-soft">
                {e.actorName} · {e.location}
                {e.prevStatus || e.newStatus ? ` · ${e.prevStatus ?? '—'} → ${e.newStatus ?? '—'}` : ''}
              </p>
              {e.note && <p className="mt-0.5 text-sm text-earth">{e.note}</p>}
              <p className="font-mono text-[10px] text-earth-faint">event {e.id.slice(0, 8)}</p>
            </motion.li>
          ))}
        </ol>
      </section>
      <ModalSlot>{editing && <BundleEditModal bundle={bundle} onClose={() => setEditing(false)} />}</ModalSlot>
    </div>
  );
}
