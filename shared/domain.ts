/**
 * Blanket Run — domain model.
 *
 * Everything in /shared is plain TypeScript with no AWS or browser dependency.
 * The exact same code runs:
 *   - inside the `stock-ops` Lambda (against DynamoDB), and
 *   - inside the browser in Demo Mode (against an in-memory store).
 * That way the rules that keep stock accurate are written once.
 */

export type ItemKind = 'BLANKET' | 'JACKET';
export type Fit = 'ADULT' | 'CHILD' | 'ANY';
/** Suitability classes. Only NEW and GENTLY_USED may be dispatched. */
export type Condition = 'NEW' | 'GENTLY_USED' | 'NEEDS_CLEANING' | 'DAMAGED';
export const DISPATCHABLE_CONDITIONS: Condition[] = ['NEW', 'GENTLY_USED'];
export const CONDITION_LABEL: Record<Condition, string> = {
  NEW: 'New',
  GENTLY_USED: 'Gently used',
  NEEDS_CLEANING: 'Needs cleaning',
  DAMAGED: 'Damaged / unsuitable',
};
export type PointStatus = 'OPEN' | 'PAUSED' | 'CLOSED';
export type Availability = 'AVAILABLE' | 'BUSY' | 'OFF_DUTY';
export type HandoverStatus = 'REQUESTED' | 'ACCEPTED';
export type Urgency = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type BundleStatus = 'AVAILABLE' | 'CLAIMED' | 'IN_TRANSIT' | 'DELIVERED';
export type NeedStatus = 'OPEN' | 'FILLED' | 'CANCELLED';
export type ClaimStatus = 'CLAIMED' | 'PICKED_UP' | 'DELIVERED' | 'RELEASED' | 'EXPIRED';
export type ClaimAlert = 'NEED_REDUCED' | 'NEED_CANCELLED' | 'REROUTE_PROPOSED';
export type ActivitySeverity = 'INFO' | 'SUCCESS' | 'WARNING' | 'CONFLICT';

/** Fields every stored record carries. `version` powers optimistic locking. */
export interface BaseRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  /** Seeded demonstration data, never counted as a verified real-world result. */
  isDemo?: boolean | null;
}

export interface CollectionPoint extends BaseRecord {
  name: string;
  address: string;
  neighborhood: string;
  lat: number;
  lng: number;
  hours: string;
  contact: string;
  status?: PointStatus | null;
}

export interface Shelter extends BaseRecord {
  name: string;
  address: string;
  lat: number;
  lng: number;
  contact: string;
  beds: number;
  /** What the shelter has on hand, as last verified. Delivered bundles add to it. */
  currentBlankets?: number | null;
  currentJackets?: number | null;
  /** Historical consumption, pieces per week. */
  weeklyBlanketUse?: number | null;
  weeklyJacketUse?: number | null;
  peopleServed?: number | null;
  peopleVerified?: boolean | null;
  inventoryVerifiedAt?: string | null;
  inventoryVerifiedByName?: string | null;
}

/** A physical, sealed bag/box of donations sitting at a collection point. Claimed as a whole. */
export interface Bundle extends BaseRecord {
  collectionPointId: string;
  label: string;
  kind: ItemKind;
  fit: Fit;
  quantity: number;
  condition: Condition;
  notes?: string | null;
  status: BundleStatus;
  activeClaimId?: string | null;
  claimedByName?: string | null;
  /** Jacket size breakdown, e.g. "S:2 M:4 L:4". */
  sizes?: string | null;
  /** Set when an administrator turns a recommendation into a pickup opportunity. */
  allocatedNeedId?: string | null;
  allocatedByName?: string | null;
  allocatedAt?: string | null;
  /** Last time the radar alerted administrators about this bundle being idle. */
  idleAlertedAt?: string | null;
}

/** What a shelter asked for. `pledged` = in-flight on active claims, `fulfilled` = delivered. */
export interface ShelterNeed extends BaseRecord {
  shelterId: string;
  kind: ItemKind;
  fit: Fit;
  requested: number;
  pledged: number;
  fulfilled: number;
  urgency: Urgency;
  status: NeedStatus;
  note?: string | null;
  updatedByName?: string | null;
  /** Bumped only by coordinator edits; used to detect two coordinators editing at once. */
  revision: number;
}

/** A volunteer's promise to move one bundle to one need. */
export interface Claim extends BaseRecord {
  bundleId: string;
  needId: string;
  shelterId: string;
  collectionPointId: string;
  volunteerId: string;
  volunteerName: string;
  quantity: number;
  pledged: number;
  status: ClaimStatus;
  alert?: ClaimAlert | null;
  alertMessage?: string | null;
  suggestedNeedId?: string | null;
  expiresAt: string;
  pickedUpAt?: string | null;
  deliveredAt?: string | null;
  deliveredQuantity?: number | null;
  inTransitAt?: string | null;
  /** Where the volunteer was first sent; kept forever, even after reroutes. */
  originalShelterId?: string | null;
  rerouteCount?: number | null;
  handoverStatus?: HandoverStatus | null;
  handoverNote?: string | null;
  handoverRequestedAt?: string | null;
  handoverToId?: string | null;
  handoverToName?: string | null;
  handoverCount?: number | null;
  /** Volunteers who carried this pickup before the current one (handover relay). */
  previousVolunteers?: string | null;
}

/** One entry in a bundle's Digital Blanket Passport. Append-only. */
export type BundleEventType =
  | 'REGISTERED'
  | 'VERIFIED'
  | 'CONDITION_CHANGED'
  | 'PREPARED'
  | 'VOLUNTEER_ASSIGNED'
  | 'PICKUP_CONFIRMED'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'REROUTE_PROPOSED'
  | 'REROUTED'
  | 'HANDOVER_REQUESTED'
  | 'HANDOVER'
  | 'RELEASED'
  | 'EXPIRED';

export interface BundleEvent {
  id: string;
  bundleId: string;
  bundleLabel: string;
  collectionPointId: string;
  claimId?: string | null;
  type: BundleEventType;
  actorId: string;
  actorName: string;
  location: string;
  prevStatus?: string | null;
  newStatus?: string | null;
  note?: string | null;
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean | null;
}

/** A volunteer's own profile. Location is stored only if they choose to share it. */
export interface VolunteerProfile extends BaseRecord {
  name: string;
  availability: Availability;
  /** Most pieces they can carry in one run. */
  capacity: number;
  area?: string | null;
  shareLocation?: boolean | null;
  lat?: number | null;
  lng?: number | null;
}

export interface ScoringWeights {
  shortage: number;
  daysLeft: number;
  weather: number;
  urgency: number;
  freshness: number;
}

/** Administrator-configurable thresholds for the intelligence engine and the radar. */
export interface Settings {
  id: 'global';
  weights: ScoringWeights;
  /** Usable stock unclaimed for this many days is "idle". */
  idleDays: number;
  /** Ignore idle bundles smaller than this. */
  idleMinUnits: number;
  /** Shelter inventory older than this is treated as unverified. */
  staleDays: number;
  /** A collection point above this many usable pieces has excess stock. */
  excessUnits: number;
  updatedByName?: string | null;
  updatedAt: string;
  version: number;
}

export const DEFAULT_SETTINGS: Settings = {
  id: 'global',
  weights: { shortage: 35, daysLeft: 25, weather: 20, urgency: 15, freshness: 5 },
  idleDays: 3,
  idleMinUnits: 5,
  staleDays: 4,
  excessUnits: 45,
  updatedAt: new Date(0).toISOString(),
  version: 0,
};

export interface Activity {
  id: string;
  feed: 'ALL';
  type: string;
  message: string;
  actorName: string;
  severity: ActivitySeverity;
  refId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Snapshot {
  collectionPoints: CollectionPoint[];
  shelters: Shelter[];
  bundles: Bundle[];
  needs: ShelterNeed[];
  claims: Claim[];
  activity: Activity[];
  bundleEvents: BundleEvent[];
  profiles: VolunteerProfile[];
  settings: Settings;
}

/** Who is calling. Built from the Cognito identity in the cloud, from the persona picker in demo mode. */
export interface Actor {
  id: string;
  name: string;
  /** Administrator (Cognito group "coordinators"): manages shelter requests and every pickup. */
  isCoordinator: boolean;
  /** Collection Point Manager (Cognito group "managers"): logs donated stock into inventory. */
  isManager?: boolean;
}

export type Role = 'ADMIN' | 'MANAGER' | 'VOLUNTEER';

export function roleOf(a: Pick<Actor, 'isCoordinator' | 'isManager'>): Role {
  return a.isCoordinator ? 'ADMIN' : a.isManager ? 'MANAGER' : 'VOLUNTEER';
}

/** Every mutation returns this shape. It is also the payload of the real-time `onStockChanged` subscription. */
export interface OpResult {
  ok: boolean;
  /** Machine readable outcome, e.g. CLAIMED, BUNDLE_TAKEN, STALE_NEED. */
  code: string;
  message: string;
  operation: string;
  entityId?: string | null;
  actorName?: string | null;
  /** Extra JSON payload (e.g. the latest server copy of a record after a conflict). */
  data?: unknown;
  at: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** A claim that is never picked up is returned to stock after this long. */
export const CLAIM_HOLD_MINUTES = 90;

export const URGENCY_WEIGHT: Record<Urgency, number> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 5,
};

export const ACTIVE_CLAIM_STATUSES: ClaimStatus[] = ['CLAIMED', 'PICKED_UP'];

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

/** Units a need still has room for. Can be negative when a shelter reduces a request mid-route. */
export function remainingOf(need: Pick<ShelterNeed, 'requested' | 'pledged' | 'fulfilled'>): number {
  return need.requested - need.pledged - need.fulfilled;
}

export function isActiveClaim(c: Pick<Claim, 'status'>): boolean {
  return ACTIVE_CLAIM_STATUSES.includes(c.status);
}

/** Never dispatch damaged items or items waiting to be cleaned. */
export function isDispatchable(b: Pick<Bundle, 'status' | 'condition'>): boolean {
  return b.status === 'AVAILABLE' && DISPATCHABLE_CONDITIONS.includes(b.condition);
}

/** Does this bundle satisfy this need? A need with fit ANY accepts adult and child items. */
export function bundleMatchesNeed(b: Pick<Bundle, 'kind' | 'fit'>, n: Pick<ShelterNeed, 'kind' | 'fit'>): boolean {
  if (b.kind !== n.kind) return false;
  return n.fit === 'ANY' || b.fit === 'ANY' || b.fit === n.fit;
}

/** Great-circle distance in km. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export interface NeedMatch {
  need: ShelterNeed;
  shelter: Shelter;
  remaining: number;
  distanceKm: number;
  score: number;
}

/**
 * Rank open needs for a bundle: urgency first, then how much of the bundle is
 * actually useful there, then distance from the collection point.
 */
export function rankNeedsForBundle(
  bundle: Bundle,
  origin: { lat: number; lng: number },
  needs: ShelterNeed[],
  shelters: Shelter[],
  excludeNeedId?: string,
): NeedMatch[] {
  const shelterById = new Map(shelters.map((s) => [s.id, s]));
  const matches: NeedMatch[] = [];
  for (const need of needs) {
    if (need.id === excludeNeedId) continue;
    if (need.status !== 'OPEN') continue;
    if (!DISPATCHABLE_CONDITIONS.includes(bundle.condition ?? 'NEW')) continue;
    if (!bundleMatchesNeed(bundle, need)) continue;
    const remaining = remainingOf(need);
    if (remaining <= 0) continue;
    const shelter = shelterById.get(need.shelterId);
    if (!shelter) continue;
    const km = distanceKm(origin, shelter);
    const usefulShare = Math.min(bundle.quantity, remaining) / bundle.quantity; // 0..1
    const score = URGENCY_WEIGHT[need.urgency] * 10 + usefulShare * 6 - km * 0.8;
    matches.push({ need, shelter, remaining, distanceKm: km, score });
  }
  return matches.sort((a, b) => b.score - a.score);
}

/**
 * When a need shrinks below what is already on the way, decide which active
 * claims to flag. Newest claims are flagged first (they are least likely to be
 * mid-route), and claims not yet picked up before ones already in a car.
 */
export function pickClaimsToFlag(activeClaims: Claim[], overCommit: number): Claim[] {
  if (overCommit <= 0) return [];
  const ordered = [...activeClaims].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'CLAIMED' ? -1 : 1;
    return b.createdAt.localeCompare(a.createdAt);
  });
  const flagged: Claim[] = [];
  let covered = 0;
  for (const c of ordered) {
    if (covered >= overCommit) break;
    flagged.push(c);
    covered += c.pledged;
  }
  return flagged;
}

export function kindLabel(kind: ItemKind, fit: Fit, qty?: number): string {
  const noun = kind === 'BLANKET' ? 'blanket' : 'jacket';
  const fitWord = fit === 'ANY' ? '' : fit === 'CHILD' ? "children's " : 'adult ';
  if (qty === undefined) return `${fitWord}${noun}s`;
  return `${qty} ${fitWord}${noun}${qty === 1 ? '' : 's'}`;
}
