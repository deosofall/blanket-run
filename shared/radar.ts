/**
 * WARMTH RECOVERY RADAR
 *
 * Finds usable donations that are sitting still while shelters nearby need
 * them, and proposes a match for each one with a plain-English reason.
 *
 *  - Idle = dispatchable (New / Gently used), AVAILABLE, not already allocated,
 *    and unclaimed for at least `settings.idleDays`. Reserved, damaged,
 *    needs-cleaning or allocated stock is never idle.
 *  - Matching uses the Warmth Intelligence priority of each shelter, how much
 *    of the bundle is useful there, and distance. Each recommendation reserves
 *    "room" in the target request so two bundles are never recommended for the
 *    same last few pieces.
 *
 * Pure functions: shared by the browser, the Lambda and the scheduled sweeper.
 */
import type { Bundle, CollectionPoint, Settings, Shelter, ShelterNeed } from './domain';
import { bundleMatchesNeed, distanceKm, isDispatchable, kindLabel, remainingOf } from './domain';

const DAY = 86_400_000;

export interface IdleBundle {
  bundle: Bundle;
  point: CollectionPoint;
  idleDays: number;
}

export interface Recommendation {
  bundle: Bundle;
  point: CollectionPoint;
  need: ShelterNeed;
  shelter: Shelter;
  units: number; // pieces that would count toward the request
  km: number;
  idleDays: number;
  isIdle: boolean;
  priorityScore: number;
  score: number;
  reason: string;
}

export interface ExcessPoint {
  point: CollectionPoint;
  usable: number;
  over: number;
}

export interface RadarReport {
  idle: IdleBundle[];
  unclaimed: Bundle[];
  excess: ExcessPoint[];
  recommendations: Recommendation[];
  idleUnits: number;
  matchedIdleUnits: number;
  usableUnits: number;
  /** Share of idle pieces the recommendations would put to use (0..1). */
  utilizationGain: number;
}

export function ageDays(iso: string, now: Date): number {
  return Math.max(0, (now.getTime() - new Date(iso).getTime()) / DAY);
}

export function findIdle(bundles: Bundle[], points: CollectionPoint[], settings: Settings, now = new Date()): IdleBundle[] {
  const pointById = new Map(points.map((p) => [p.id, p]));
  return bundles
    .filter((b) => isDispatchable(b) && !b.allocatedNeedId && b.quantity >= settings.idleMinUnits)
    .map((b) => ({ bundle: b, point: pointById.get(b.collectionPointId)!, idleDays: ageDays(b.createdAt, now) }))
    .filter((x) => x.point && x.idleDays >= settings.idleDays)
    .sort((a, b) => b.idleDays * b.bundle.quantity - a.idleDays * a.bundle.quantity);
}

/**
 * @param priorityOf Warmth Priority Score (0..100) per shelter id. Pass urgency-based
 *                   scores when the full intelligence report is not available.
 */
export function scanRadar(
  input: { bundles: Bundle[]; points: CollectionPoint[]; shelters: Shelter[]; needs: ShelterNeed[]; settings: Settings },
  priorityOf: (shelterId: string) => number,
  now = new Date(),
): RadarReport {
  const { bundles, points, shelters, needs, settings } = input;
  const pointById = new Map(points.map((p) => [p.id, p]));
  const shelterById = new Map(shelters.map((s) => [s.id, s]));
  const idle = findIdle(bundles, points, settings, now);
  const idleIds = new Set(idle.map((i) => i.bundle.id));
  const unclaimed = bundles.filter((b) => isDispatchable(b) && !b.allocatedNeedId);

  // Room left in each open request, minus bundles an administrator already allocated to it.
  const room = new Map<string, number>();
  for (const n of needs) if (n.status === 'OPEN') room.set(n.id, Math.max(0, remainingOf(n)));
  for (const b of bundles) {
    if (b.status === 'AVAILABLE' && b.allocatedNeedId && room.has(b.allocatedNeedId)) {
      room.set(b.allocatedNeedId, Math.max(0, room.get(b.allocatedNeedId)! - b.quantity));
    }
  }

  // Idle stock first (it has waited longest), then everything else that is unclaimed.
  const queue = [...idle.map((i) => i.bundle), ...unclaimed.filter((b) => !idleIds.has(b.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt))];
  const recommendations: Recommendation[] = [];
  for (const bundle of queue) {
    const point = pointById.get(bundle.collectionPointId);
    if (!point) continue;
    let best: Recommendation | null = null;
    for (const need of needs) {
      const left = room.get(need.id) ?? 0;
      if (left <= 0 || !bundleMatchesNeed(bundle, need)) continue;
      const shelter = shelterById.get(need.shelterId);
      if (!shelter) continue;
      const km = distanceKm(point, shelter);
      const units = Math.min(bundle.quantity, left);
      const priority = priorityOf(shelter.id);
      // Priority dominates; usefulness and distance break ties. A critical shelter beats a closer low one.
      const score = priority * 0.6 + (units / bundle.quantity) * 25 - km * 1.1;
      if (!best || score > best.score) {
        const days = ageDays(bundle.createdAt, now);
        best = { bundle, point, need, shelter, units, km, idleDays: days, isIdle: idleIds.has(bundle.id), priorityScore: priority, score, reason: '' };
      }
    }
    if (!best) continue;
    room.set(best.need.id, (room.get(best.need.id) ?? 0) - best.units);
    const days = Math.floor(best.idleDays);
    best.reason = `${kindLabel(bundle.kind, bundle.fit, bundle.quantity)} ${best.isIdle ? `have remained available at ${point.name} for ${days} day${days === 1 ? '' : 's'}` : `are waiting at ${point.name}`}. ${best.shelter.name} is ${best.km.toFixed(1)} km away, needs ${remainingOf(best.need)} more and has a Warmth Priority of ${Math.round(best.priorityScore)}. Recommended action: create a pickup opportunity.`;
    recommendations.push(best);
  }

  const usableByPoint = new Map<string, number>();
  for (const b of unclaimed) usableByPoint.set(b.collectionPointId, (usableByPoint.get(b.collectionPointId) ?? 0) + b.quantity);
  const excess = points
    .map((p) => ({ point: p, usable: usableByPoint.get(p.id) ?? 0, over: (usableByPoint.get(p.id) ?? 0) - settings.excessUnits }))
    .filter((x) => x.over > 0)
    .sort((a, b) => b.over - a.over);

  const idleUnits = idle.reduce((t, i) => t + i.bundle.quantity, 0);
  const matchedIdleUnits = recommendations.filter((r) => r.isIdle).reduce((t, r) => t + r.units, 0);
  return {
    idle,
    unclaimed,
    excess,
    recommendations,
    idleUnits,
    matchedIdleUnits,
    usableUnits: unclaimed.reduce((t, b) => t + b.quantity, 0),
    utilizationGain: idleUnits ? matchedIdleUnits / idleUnits : 0,
  };
}
