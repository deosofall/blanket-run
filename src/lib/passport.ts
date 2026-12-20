/**
 * What a Digital Blanket Passport shows, and to whom.
 *
 * Anyone signed in who scans a bundle's QR code sees its contents, origin,
 * status, destination and history. Volunteer names are shown only to
 * administrators, collection point managers and the volunteers who carried
 * that bundle; everyone else sees "a volunteer".
 */
import type { Actor, Bundle, BundleEvent, Claim } from '../../shared/domain';

export interface PassportView {
  authorized: boolean;
  volunteer: string | null;
  claim?: Claim;
  timeline: BundleEvent[];
}

export function passportView(bundle: Bundle, events: BundleEvent[], claims: Claim[], viewer: Actor): PassportView {
  const mine = claims.filter((c) => c.bundleId === bundle.id);
  const current = mine.find((c) => c.id === bundle.activeClaimId) ?? mine.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const names = new Set<string>();
  const ids = new Set<string>();
  for (const c of mine) {
    names.add(c.volunteerName);
    ids.add(c.volunteerId);
    if (c.handoverToName) names.add(c.handoverToName);
    if (c.handoverToId) ids.add(c.handoverToId);
    for (const p of (c.previousVolunteers ?? '').split(',')) if (p.trim()) names.add(p.trim());
  }
  const authorized = viewer.isCoordinator || !!viewer.isManager || ids.has(viewer.id) || names.has(viewer.name);
  const timeline = events.filter((e) => e.bundleId === bundle.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (authorized) return { authorized, volunteer: current?.volunteerName ?? null, claim: current, timeline };

  const hide = (s?: string | null) => {
    if (!s) return s ?? null;
    let out = s;
    for (const n of names) out = out.split(n).join('a volunteer');
    return out;
  };
  return {
    authorized,
    volunteer: current ? 'A registered volunteer' : null,
    claim: current,
    timeline: timeline.map((e) => ({ ...e, actorName: names.has(e.actorName) ? 'A volunteer' : e.actorName, actorId: names.has(e.actorName) ? 'hidden' : e.actorId, prevStatus: hide(e.prevStatus), newStatus: hide(e.newStatus), note: hide(e.note) })),
  };
}

export const EVENT_LABEL: Record<BundleEvent['type'], string> = {
  REGISTERED: 'Donation registered',
  VERIFIED: 'Inventory verified',
  CONDITION_CHANGED: 'Condition updated',
  PREPARED: 'Bundle prepared for a shelter',
  VOLUNTEER_ASSIGNED: 'Volunteer assigned',
  PICKUP_CONFIRMED: 'Pickup confirmed',
  IN_TRANSIT: 'Delivery in transit',
  DELIVERED: 'Delivery completed',
  REROUTE_PROPOSED: 'Reroute proposed',
  REROUTED: 'Rerouted',
  HANDOVER_REQUESTED: 'Handover requested',
  HANDOVER: 'Handover performed',
  RELEASED: 'Returned to stock',
  EXPIRED: 'Hold expired, back in stock',
};

/** Deep link a QR code opens. Inside the app it requires sign-in (Cognito) in the cloud. */
export function passportUrl(bundleId: string): string {
  const loc = (globalThis as unknown as { location?: { origin: string; pathname: string } }).location;
  const base = loc ? `${loc.origin}${loc.pathname}` : '';
  return `${base}#/passport/${bundleId}`;
}
