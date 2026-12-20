import { useMemo } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import type { Snapshot, Urgency } from '../../shared/domain';
import { URGENCY_WEIGHT, isActiveClaim, kindLabel, remainingOf } from '../../shared/domain';
import { indexSnapshot } from '../lib/format';

const URGENCY_COLOR: Record<Urgency, string> = {
  LOW: '#8a7566',
  MEDIUM: '#b8892f',
  HIGH: '#d97745',
  CRITICAL: '#9c4b22',
};

function pointIcon(units: number) {
  return L.divIcon({
    className: 'map-pin',
    html: `<div class="pin pin-point"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7 12 3l9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7"/></svg><b>${units}</b></div>`,
    iconSize: [54, 30],
    iconAnchor: [27, 15],
  });
}

function shelterIcon(color: string, remaining: number, alert: boolean) {
  return L.divIcon({
    className: 'map-pin',
    html: `<div class="pin pin-shelter ${alert ? 'pin-alert' : ''}" style="--c:${color}"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/></svg><b>${remaining > 0 ? remaining : '✓'}</b></div>`,
    iconSize: [54, 30],
    iconAnchor: [27, 15],
  });
}

export interface MapLink {
  from: { lat: number; lng: number };
  to: { lat: number; lng: number };
  label: string;
}

export default function MapView({ snapshot, height = 420, focusClaimIds, legend = true, links = [] }: { snapshot: Snapshot; height?: number; focusClaimIds?: string[]; legend?: boolean; links?: MapLink[] }) {
  const idx = useMemo(() => indexSnapshot(snapshot), [snapshot]);

  const center = useMemo<[number, number]>(() => {
    const pts = [...snapshot.collectionPoints, ...snapshot.shelters];
    if (!pts.length) return [28.62, 77.2];
    return [pts.reduce((s, p) => s + p.lat, 0) / pts.length, pts.reduce((s, p) => s + p.lng, 0) / pts.length];
  }, [snapshot.collectionPoints, snapshot.shelters]);

  const activeClaims = snapshot.claims.filter(isActiveClaim).filter((c) => !focusClaimIds || focusClaimIds.includes(c.id));

  return (
    <div className="relative overflow-hidden rounded-[1.5rem]" style={{ height }}>
      <MapContainer center={center} zoom={11} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {activeClaims.map((c) => {
          const from = idx.points.get(c.collectionPointId);
          const to = idx.shelters.get(c.shelterId);
          if (!from || !to) return null;
          const color = c.alert ? '#9c4b22' : c.status === 'PICKED_UP' ? '#315b4c' : '#d6a84b';
          const bundle = idx.bundles.get(c.bundleId);
          return (
            <Polyline
              key={c.id}
              positions={[[from.lat, from.lng], [to.lat, to.lng]]}
              pathOptions={{ color, weight: c.status === 'PICKED_UP' ? 4 : 3, dashArray: c.status === 'CLAIMED' ? '6 8' : undefined, opacity: 0.85 }}
            >
              <Tooltip sticky>
                {c.volunteerName}: {bundle ? kindLabel(bundle.kind, bundle.fit, bundle.quantity) : 'bundle'} → {to.name}
                {c.alert ? ' (needs attention)' : ''}
              </Tooltip>
            </Polyline>
          );
        })}

        {links.map((l, i) => (
          <Polyline key={`link-${i}`} positions={[[l.from.lat, l.from.lng], [l.to.lat, l.to.lng]]} pathOptions={{ color: '#d6a84b', weight: 4, dashArray: '2 10', lineCap: 'round', opacity: 0.95 }}>
            <Tooltip sticky>{l.label}</Tooltip>
          </Polyline>
        ))}

        {snapshot.collectionPoints.map((p) => {
          const stock = snapshot.bundles.filter((b) => b.collectionPointId === p.id && b.status === 'AVAILABLE');
          const blankets = stock.filter((b) => b.kind === 'BLANKET').reduce((s, b) => s + b.quantity, 0);
          const jackets = stock.filter((b) => b.kind === 'JACKET').reduce((s, b) => s + b.quantity, 0);
          return (
            <Marker key={p.id} position={[p.lat, p.lng]} icon={pointIcon(blankets + jackets)}>
              <Popup>
                <strong>{p.name}</strong>
                <div style={{ color: '#6f5a4d', marginBottom: 4 }}>Collection point · {p.hours}</div>
                <div >{blankets} blankets · {jackets} jackets available</div>
                <div style={{ color: '#6f5a4d' }}>{stock.length} bundles ready for pickup</div>
              </Popup>
            </Marker>
          );
        })}

        {snapshot.shelters.map((s) => {
          const needs = snapshot.needs.filter((n) => n.shelterId === s.id && n.status === 'OPEN');
          const remaining = needs.reduce((sum, n) => sum + Math.max(0, remainingOf(n)), 0);
          const top = needs.filter((n) => remainingOf(n) > 0).sort((a, b) => URGENCY_WEIGHT[b.urgency] - URGENCY_WEIGHT[a.urgency])[0];
          const alert = snapshot.claims.some((c) => c.shelterId === s.id && c.alert && isActiveClaim(c));
          return (
            <Marker key={s.id} position={[s.lat, s.lng]} icon={shelterIcon(top ? URGENCY_COLOR[top.urgency] : '#315b4c', remaining, alert)}>
              <Popup>
                <strong>{s.name}</strong>
                <div style={{ color: '#6f5a4d', marginBottom: 4 }}>Shelter · {s.beds} beds</div>
                {needs.length === 0 && <div >No open requests</div>}
                {needs.map((n) => (
                  <div key={n.id} >
                    {kindLabel(n.kind, n.fit)}: {n.fulfilled}/{n.requested} delivered, {n.pledged} on the way{' '}
                    <span style={{ color: URGENCY_COLOR[n.urgency], fontWeight: 600 }}>· {n.urgency.toLowerCase()}</span>
                  </div>
                ))}
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>
      {legend && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex flex-wrap gap-x-4 gap-y-1 rounded-2xl bg-ivory/90 px-3 py-2 text-[11.5px] font-semibold text-earth shadow-[var(--shadow-soft)] backdrop-blur">
          <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-forest" />Collection point</span>
          <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-terracotta" />Shelter (units needed)</span>
          <span className="flex items-center gap-1.5"><i className="h-0.5 w-4 border-t-2 border-dashed border-mustard" />Claimed</span>
          <span className="flex items-center gap-1.5"><i className="h-1 w-4 rounded bg-forest" />On the way</span>
          {links.length > 0 && <span className="flex items-center gap-1.5"><i className="h-0.5 w-4 border-t-2 border-dotted border-mustard" />Recommended match</span>}
        </div>
      )}
    </div>
  );
}
