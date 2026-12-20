/**
 * View models derived from the raw snapshot. Pure functions, so every page
 * agrees on what "available", "pending" and "completed" mean.
 */
import type { Bundle, Claim, CollectionPoint, NeedMatch, Shelter, ShelterNeed, Snapshot, Urgency } from '../../shared/domain';
import { URGENCY_WEIGHT, isActiveClaim, isDispatchable, rankNeedsForBundle, remainingOf } from '../../shared/domain';
import { indexSnapshot } from './format';

// ---------------------------------------------------------------------------
// Collection points
// ---------------------------------------------------------------------------

export type StockLevel = 'WELL_STOCKED' | 'RUNNING_LOW' | 'EMPTY';

export interface PointSummary {
  point: CollectionPoint;
  blankets: number;
  jackets: number;
  total: number;
  /** Usable bundles in storage (New / Gently used). */
  available: Bundle[];
  /** In storage but not dispatchable (needs cleaning / damaged). */
  unsuitable: Bundle[];
  conditions: Record<'NEW' | 'GENTLY_USED' | 'NEEDS_CLEANING' | 'DAMAGED', number>;
  pendingPickups: Claim[];
  lastUpdate: string;
  level: StockLevel;
}

export const LOW_STOCK_THRESHOLD = 30;

export function pointSummaries(s: Snapshot): PointSummary[] {
  return s.collectionPoints.map((point) => {
    const here = s.bundles.filter((b) => b.collectionPointId === point.id);
    const available = here.filter(isDispatchable);
    const stored = here.filter((b) => b.status === 'AVAILABLE');
    const conditions = { NEW: 0, GENTLY_USED: 0, NEEDS_CLEANING: 0, DAMAGED: 0 };
    for (const b of stored) conditions[b.condition] = (conditions[b.condition] ?? 0) + b.quantity;
    const blankets = available.filter((b) => b.kind === 'BLANKET').reduce((n, b) => n + b.quantity, 0);
    const jackets = available.filter((b) => b.kind === 'JACKET').reduce((n, b) => n + b.quantity, 0);
    const total = blankets + jackets;
    const lastUpdate = here.reduce((latest, b) => (b.updatedAt > latest ? b.updatedAt : latest), point.updatedAt);
    return {
      point,
      blankets,
      jackets,
      total,
      available: available.sort((a, b) => b.quantity - a.quantity),
      unsuitable: stored.filter((b) => !isDispatchable(b)),
      conditions,
      pendingPickups: s.claims.filter((c) => c.collectionPointId === point.id && c.status === 'CLAIMED'),
      lastUpdate,
      level: total === 0 ? 'EMPTY' : total < LOW_STOCK_THRESHOLD ? 'RUNNING_LOW' : 'WELL_STOCKED',
    };
  });
}

// ---------------------------------------------------------------------------
// Shelters
// ---------------------------------------------------------------------------

export type Fulfilment = 'AWAITING' | 'PARTIAL' | 'ON_THE_WAY' | 'FULFILLED' | 'NO_REQUESTS';

export interface ShelterSummary {
  shelter: Shelter;
  needs: ShelterNeed[]; // open first, most urgent first
  open: ShelterNeed[];
  blanketsRequested: number;
  jacketsRequested: number;
  blanketsStill: number;
  jacketsStill: number;
  requested: number;
  fulfilled: number;
  pledged: number;
  priority: Urgency | null;
  requestDate: string | null;
  status: Fulfilment;
  pct: number;
  hasAlert: boolean;
}

export function shelterSummaries(s: Snapshot): ShelterSummary[] {
  return s.shelters.map((shelter) => {
    const all = s.needs.filter((n) => n.shelterId === shelter.id && n.status !== 'CANCELLED');
    // Today's picture: open requests, plus anything filled in the last 12 hours.
    const recent = all.filter((n) => n.status === 'OPEN' || Date.now() - new Date(n.updatedAt).getTime() < 12 * 3600_000);
    const open = all.filter((n) => n.status === 'OPEN');
    const sum = (rows: ShelterNeed[], f: (n: ShelterNeed) => number) => rows.reduce((t, n) => t + f(n), 0);
    const of = (k: 'BLANKET' | 'JACKET') => open.filter((n) => n.kind === k);
    const stillNeeded = open.filter((n) => remainingOf(n) > 0);
    const priority = stillNeeded.length ? stillNeeded.reduce((top, n) => (URGENCY_WEIGHT[n.urgency] > URGENCY_WEIGHT[top] ? n.urgency : top), stillNeeded[0].urgency) : null;
    const requested = sum(open, (n) => n.requested);
    const fulfilled = sum(open, (n) => Math.min(n.fulfilled, n.requested));
    const pledged = sum(open, (n) => n.pledged);
    const remaining = sum(open, (n) => Math.max(0, remainingOf(n)));
    const status: Fulfilment =
      open.length === 0 ? (recent.length ? 'FULFILLED' : 'NO_REQUESTS') : remaining === 0 ? (pledged > 0 ? 'ON_THE_WAY' : 'FULFILLED') : fulfilled + pledged > 0 ? 'PARTIAL' : 'AWAITING';
    return {
      shelter,
      needs: [...all].sort((a, b) => Number(b.status === 'OPEN') - Number(a.status === 'OPEN') || URGENCY_WEIGHT[b.urgency] - URGENCY_WEIGHT[a.urgency]),
      open,
      blanketsRequested: sum(of('BLANKET'), (n) => n.requested),
      jacketsRequested: sum(of('JACKET'), (n) => n.requested),
      blanketsStill: sum(of('BLANKET'), (n) => Math.max(0, remainingOf(n))),
      jacketsStill: sum(of('JACKET'), (n) => Math.max(0, remainingOf(n))),
      requested,
      fulfilled,
      pledged,
      priority,
      requestDate: open.length ? open.reduce((d, n) => (n.createdAt < d ? n.createdAt : d), open[0].createdAt) : null,
      status,
      pct: requested ? Math.round(((fulfilled + pledged) / requested) * 100) : 100,
      hasAlert: s.claims.some((c) => c.shelterId === shelter.id && c.alert && isActiveClaim(c)),
    };
  });
}

// ---------------------------------------------------------------------------
// Pickups: one per bundle. Available bundles suggest the best destination.
// ---------------------------------------------------------------------------

/** The pickup statuses volunteers and administrators see. */
export type PickupStage = 'AVAILABLE' | 'CLAIMED' | 'PICKUP_CONFIRMED' | 'IN_TRANSIT' | 'DELIVERED' | 'HANDOVER_REQUESTED' | 'UNSUITABLE';

export interface Pickup {
  id: string; // bundle id
  code: string; // bundle label
  bundle: Bundle;
  point?: CollectionPoint;
  claim?: Claim;
  shelter?: Shelter;
  need?: ShelterNeed;
  suggestion?: NeedMatch;
  blankets: number;
  jackets: number;
  priority: Urgency | null;
  stage: PickupStage;
  volunteerName?: string;
  updatedAt: string;
}

export function pickupList(s: Snapshot): Pickup[] {
  const idx = indexSnapshot(s);
  const latestClaimByBundle = new Map<string, Claim>();
  for (const c of s.claims) {
    if (c.status === 'RELEASED' || c.status === 'EXPIRED') continue;
    const prev = latestClaimByBundle.get(c.bundleId);
    if (!prev || c.createdAt > prev.createdAt) latestClaimByBundle.set(c.bundleId, c);
  }
  return s.bundles.map((bundle) => {
    const point = idx.points.get(bundle.collectionPointId);
    const counts = { blankets: bundle.kind === 'BLANKET' ? bundle.quantity : 0, jackets: bundle.kind === 'JACKET' ? bundle.quantity : 0 };
    if (bundle.status === 'AVAILABLE') {
      const ranked = point ? rankNeedsForBundle(bundle, point, s.needs, s.shelters) : [];
      // An administrator's allocation (from the Recovery Radar) wins over the automatic suggestion.
      const suggestion = (bundle.allocatedNeedId && ranked.find((m) => m.need.id === bundle.allocatedNeedId)) || ranked[0];
      return {
        id: bundle.id,
        code: bundle.label,
        bundle,
        point,
        suggestion,
        shelter: suggestion?.shelter,
        need: suggestion?.need,
        ...counts,
        priority: suggestion?.need.urgency ?? null,
        stage: isDispatchable(bundle) ? 'AVAILABLE' : 'UNSUITABLE',
        updatedAt: bundle.updatedAt,
      };
    }
    const claim = (bundle.activeClaimId && idx.claims.get(bundle.activeClaimId)) || latestClaimByBundle.get(bundle.id);
    const need = claim ? idx.needs.get(claim.needId) : undefined;
    const stage: PickupStage = !claim
      ? 'CLAIMED'
      : claim.status === 'DELIVERED'
        ? 'DELIVERED'
        : claim.handoverStatus
          ? 'HANDOVER_REQUESTED'
          : claim.status === 'PICKED_UP'
            ? claim.inTransitAt
              ? 'IN_TRANSIT'
              : 'PICKUP_CONFIRMED'
            : 'CLAIMED';
    return {
      id: bundle.id,
      code: bundle.label,
      bundle,
      point,
      claim,
      shelter: claim ? idx.shelters.get(claim.shelterId) : undefined,
      need,
      blankets: bundle.kind === 'BLANKET' ? (claim?.deliveredQuantity ?? bundle.quantity) : 0,
      jackets: bundle.kind === 'JACKET' ? (claim?.deliveredQuantity ?? bundle.quantity) : 0,
      priority: need?.urgency ?? null,
      stage,
      volunteerName: claim?.volunteerName ?? bundle.claimedByName ?? undefined,
      updatedAt: claim?.updatedAt ?? bundle.updatedAt,
    };
  });
}

// ---------------------------------------------------------------------------
// Headline numbers
// ---------------------------------------------------------------------------

export interface Stats {
  blanketsAvailable: number;
  jacketsAvailable: number;
  activePoints: number;
  pendingRequests: number;
  availablePickups: number;
  completedDeliveries: number;
  activeVolunteers: number;
  piecesDelivered: number;
  sheltersSupported: number;
  inTransit: number;
  registeredShelters: number;
  pendingPickups: number;
  criticalRequests: number;
}

export function stats(s: Snapshot): Stats {
  const available = s.bundles.filter(isDispatchable);
  const delivered = s.claims.filter((c) => c.status === 'DELIVERED');
  return {
    blanketsAvailable: available.filter((b) => b.kind === 'BLANKET').reduce((n, b) => n + b.quantity, 0),
    jacketsAvailable: available.filter((b) => b.kind === 'JACKET').reduce((n, b) => n + b.quantity, 0),
    activePoints: new Set(available.map((b) => b.collectionPointId)).size,
    pendingRequests: s.needs.filter((n) => n.status === 'OPEN' && remainingOf(n) > 0).length,
    availablePickups: available.length,
    completedDeliveries: delivered.length,
    activeVolunteers: new Set(s.claims.filter((c) => c.status !== 'EXPIRED').map((c) => c.volunteerId)).size,
    piecesDelivered: delivered.reduce((n, c) => n + (c.deliveredQuantity ?? c.quantity), 0),
    sheltersSupported: new Set(delivered.map((c) => c.shelterId)).size,
    inTransit: s.claims.filter(isActiveClaim).length,
    registeredShelters: s.shelters.length,
    pendingPickups: s.claims.filter((c) => c.status === 'CLAIMED').length,
    criticalRequests: s.needs.filter((n) => n.status === 'OPEN' && n.urgency === 'CRITICAL' && remainingOf(n) > 0).length,
  };
}
