/**
 * Blanket Run — stock operations.
 *
 * THE HARD PART, solved here:
 *
 * 1. Two volunteers claim the same bundle.
 *    Every claim is ONE DynamoDB transaction that (a) flips the bundle from
 *    AVAILABLE to CLAIMED only if it is still AVAILABLE, (b) adds the pledge to
 *    the shelter need only if the need has not changed since we read it, and
 *    (c) creates the claim record. Either all three happen or none do, so a
 *    bundle can never be double-booked and a need can never be over-pledged.
 *    The loser gets a friendly BUNDLE_TAKEN answer naming who got there first,
 *    and the "conflict prevented" event is written to the live activity feed.
 *
 * 2. A shelter's needs change mid-route.
 *    `updateNeed` recomputes how much is already on the way. If the shelter now
 *    needs less than is pledged, the newest in-flight claims are flagged with an
 *    alert and a suggested alternative shelter, in the same transaction as the
 *    need edit. The volunteer then chooses: reroute, deliver anyway, or release
 *    the bundle back to stock. Coordinators editing the same need at the same
 *    time are protected by a `revision` check (optimistic locking).
 *
 * Counters that only move up/down (e.g. releasing a pledge) use atomic
 * increments. Writes that depend on a value we read (e.g. "pledge
 * min(bundle, remaining)") use a version check and retry on contention.
 */

import {
  type Activity,
  type ActivitySeverity,
  type Actor,
  type Bundle,
  type Claim,
  type ClaimStatus,
  type CollectionPoint,
  type Condition,
  type Fit,
  type ItemKind,
  type NeedStatus,
  type OpResult,
  type Shelter,
  type ShelterNeed,
  type Urgency,
  ACTIVE_CLAIM_STATUSES,
  CLAIM_HOLD_MINUTES,
  bundleMatchesNeed,
  isActiveClaim,
  kindLabel,
  pickClaimsToFlag,
  rankNeedsForBundle,
  remainingOf,
} from './domain';
import { type PutItem, type Store, type TxItem, type UpdateItem, TransactionCancelled } from './store';
import { buildSeed } from './seed';

export interface OpContext {
  store: Store;
  actor: Actor;
  /** When true, coordinator-only operations require actor.isCoordinator. */
  enforceRoles?: boolean;
  now?: () => Date;
  newId?: () => string;
}

const MAX_ATTEMPTS = 4;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function nowIso(ctx: OpContext): string {
  return (ctx.now?.() ?? new Date()).toISOString();
}

function newId(ctx: OpContext): string {
  return ctx.newId?.() ?? crypto.randomUUID();
}

function result(
  ctx: OpContext,
  operation: string,
  ok: boolean,
  code: string,
  message: string,
  entityId?: string | null,
  data?: unknown,
): OpResult {
  return { ok, code, message, operation, entityId: entityId ?? null, actorName: ctx.actor.name, data, at: nowIso(ctx) };
}

function activity(
  ctx: OpContext,
  type: string,
  severity: ActivitySeverity,
  message: string,
  refId?: string | null,
): PutItem {
  const at = nowIso(ctx);
  const item: Activity = {
    id: newId(ctx),
    feed: 'ALL',
    type,
    severity,
    message,
    actorName: ctx.actor.name,
    refId: refId ?? null,
    createdAt: at,
    updatedAt: at,
  };
  return { type: 'put', table: 'Activity', item: item as unknown as PutItem['item'] };
}

/** Standard bookkeeping for every update: bump version, stamp updatedAt. */
function update(
  ctx: OpContext,
  table: UpdateItem['table'],
  id: string,
  set: Record<string, unknown>,
  opts: { increment?: Record<string, number>; condition?: UpdateItem['condition'] } = {},
): UpdateItem {
  return {
    type: 'update',
    table,
    id,
    set: { ...set, updatedAt: nowIso(ctx) },
    increment: { version: 1, ...(opts.increment ?? {}) },
    condition: opts.condition,
  };
}

async function logOnly(ctx: OpContext, type: string, severity: ActivitySeverity, message: string, refId?: string) {
  try {
    await ctx.store.transact([activity(ctx, type, severity, message, refId)]);
  } catch {
    /* the feed is best-effort; never fail an operation because logging failed */
  }
}

function requireCoordinator(ctx: OpContext, operation: string): OpResult | null {
  if (ctx.enforceRoles && !ctx.actor.isCoordinator) {
    return result(ctx, operation, false, 'FORBIDDEN', 'Only coordinators can do this. Ask an admin to add you to the "coordinators" group.');
  }
  return null;
}

function requireStockManager(ctx: OpContext, operation: string): OpResult | null {
  if (ctx.enforceRoles && !ctx.actor.isCoordinator && !ctx.actor.isManager) {
    return result(ctx, operation, false, 'FORBIDDEN', 'Only collection point managers and administrators can log stock.');
  }
  return null;
}

/** A pickup can be changed by the volunteer who holds it, or by a coordinator. Always enforced. */
function canActOnClaim(ctx: OpContext, claim: Claim): boolean {
  return claim.volunteerId === ctx.actor.id || ctx.actor.isCoordinator;
}

async function shelterName(ctx: OpContext, shelterId: string): Promise<string> {
  const s = await ctx.store.get<Shelter>('Shelter', shelterId);
  return s?.name ?? 'the shelter';
}

// ---------------------------------------------------------------------------
// claimBundle — the race-safe claim
// ---------------------------------------------------------------------------

export interface ClaimBundleInput {
  bundleId: string;
  needId: string;
  /** Client-generated UUID. Becomes the claim id, making double-taps harmless. */
  requestId?: string | null;
}

export async function claimBundle(ctx: OpContext, input: ClaimBundleInput): Promise<OpResult> {
  const op = 'claimBundle';
  const claimId = input.requestId || newId(ctx);

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    // Idempotency: the same request arriving twice returns the first answer.
    const existing = await ctx.store.get<Claim>('Claim', claimId);
    if (existing) {
      if (existing.volunteerId === ctx.actor.id && existing.bundleId === input.bundleId) {
        return result(ctx, op, true, 'CLAIMED', 'You already hold this pickup.', claimId, { claim: existing });
      }
      return result(ctx, op, false, 'DUPLICATE_REQUEST', 'This request id was already used.', claimId);
    }

    const [bundle, need] = await Promise.all([
      ctx.store.get<Bundle>('Bundle', input.bundleId),
      ctx.store.get<ShelterNeed>('ShelterNeed', input.needId),
    ]);
    if (!bundle) return result(ctx, op, false, 'NOT_FOUND', 'That bundle no longer exists.', input.bundleId);
    if (bundle.status !== 'AVAILABLE') {
      return bundleTaken(ctx, bundle, false);
    }
    if (!need || need.status !== 'OPEN') {
      return result(ctx, op, false, 'NEED_CLOSED', 'That shelter request is no longer open. Pick another shelter.', input.needId, { need });
    }
    if (!bundleMatchesNeed(bundle, need)) {
      return result(ctx, op, false, 'MISMATCH', `This bundle has ${kindLabel(bundle.kind, bundle.fit)}, but the shelter asked for ${kindLabel(need.kind, need.fit)}.`, input.needId);
    }
    const remaining = remainingOf(need);
    if (remaining <= 0) {
      return result(ctx, op, false, 'NEED_FULL', 'Enough is already on the way to that shelter. Pick another one.', input.needId, { need });
    }

    const pledge = Math.min(bundle.quantity, remaining);
    const at = nowIso(ctx);
    const expiresAt = new Date((ctx.now?.() ?? new Date()).getTime() + CLAIM_HOLD_MINUTES * 60_000).toISOString();
    const claim: Claim = {
      id: claimId,
      bundleId: bundle.id,
      needId: need.id,
      shelterId: need.shelterId,
      collectionPointId: bundle.collectionPointId,
      volunteerId: ctx.actor.id,
      volunteerName: ctx.actor.name,
      quantity: bundle.quantity,
      pledged: pledge,
      status: 'CLAIMED',
      alert: null,
      alertMessage: null,
      suggestedNeedId: null,
      expiresAt,
      pickedUpAt: null,
      deliveredAt: null,
      createdAt: at,
      updatedAt: at,
      version: 1,
    };
    const sName = await shelterName(ctx, need.shelterId);

    const tx: TxItem[] = [
      // [0] the bundle must still be AVAILABLE and unchanged since we read it
      update(ctx, 'Bundle', bundle.id, { status: 'CLAIMED', activeClaimId: claimId, claimedByName: ctx.actor.name }, {
        condition: { equals: { status: 'AVAILABLE', version: bundle.version } },
      }),
      // [1] the need must be unchanged since we computed `pledge` from it
      update(ctx, 'ShelterNeed', need.id, {}, {
        increment: { pledged: pledge },
        condition: { equals: { status: 'OPEN', version: need.version } },
      }),
      // [2] the claim id must be new
      { type: 'put', table: 'Claim', item: claim as unknown as PutItem['item'], condition: { exists: false } },
      activity(ctx, 'CLAIM', 'SUCCESS', `${ctx.actor.name} claimed ${bundle.label} (${kindLabel(bundle.kind, bundle.fit, bundle.quantity)}) for ${sName}.`, claimId),
    ];

    try {
      await ctx.store.transact(tx, attempt === 0 ? claimId : undefined);
      return result(ctx, op, true, 'CLAIMED', `Pickup claimed. ${pledge} of ${bundle.quantity} count toward ${sName}. Hold expires in ${CLAIM_HOLD_MINUTES} min.`, claimId, { claim });
    } catch (err) {
      if (!(err instanceof TransactionCancelled)) throw err;
      if (err.failedAt(0)) {
        const fresh = await ctx.store.get<Bundle>('Bundle', bundle.id);
        if (fresh && fresh.status === 'AVAILABLE') continue; // changed but still free → retry
        return bundleTaken(ctx, fresh ?? bundle, true);
      }
      // Need changed under us (someone else pledged/edited) or claim id clash → re-read and retry.
      continue;
    }
  }
  return result(ctx, op, false, 'BUSY', 'That shelter request is changing quickly. Please try again.', input.needId);
}

async function bundleTaken(ctx: OpContext, bundle: Bundle, lostRace: boolean): Promise<OpResult> {
  const who = bundle.claimedByName ?? 'another volunteer';
  const what = bundle.status === 'DELIVERED' ? 'already delivered' : `already claimed by ${who}`;
  if (lostRace) {
    await logOnly(ctx, 'CONFLICT', 'CONFLICT', `Double-claim prevented: ${ctx.actor.name} and ${who} both went for ${bundle.label}. ${who} got it first; stock stays accurate.`, bundle.id);
  }
  return result(ctx, 'claimBundle', false, 'BUNDLE_TAKEN', `${bundle.label} was ${what}. Nothing was double-booked. Pick another bundle.`, bundle.id, { bundle });
}

// ---------------------------------------------------------------------------
// releaseClaim — give a bundle back (also used by the expiry sweeper)
// ---------------------------------------------------------------------------

export interface ReleaseClaimInput {
  claimId: string;
  reason?: string | null;
}

export async function releaseClaim(ctx: OpContext, input: ReleaseClaimInput, final: 'RELEASED' | 'EXPIRED' = 'RELEASED'): Promise<OpResult> {
  const op = 'releaseClaim';
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const claim = await ctx.store.get<Claim>('Claim', input.claimId);
    if (!claim) return result(ctx, op, false, 'NOT_FOUND', 'Pickup not found.', input.claimId);
    if (!isActiveClaim(claim)) return result(ctx, op, false, 'ALREADY_CLOSED', `This pickup is already ${claim.status.toLowerCase()}.`, claim.id);
    if (final === 'RELEASED' && !canActOnClaim(ctx, claim)) {
      return result(ctx, op, false, 'FORBIDDEN', `Only ${claim.volunteerName} or a coordinator can release this pickup.`, claim.id);
    }
    const bundle = await ctx.store.get<Bundle>('Bundle', claim.bundleId);
    const label = bundle?.label ?? 'the bundle';
    const why = input.reason ? ` (${input.reason})` : '';
    const msg =
      final === 'EXPIRED'
        ? `${claim.volunteerName}'s hold on ${label} expired after ${CLAIM_HOLD_MINUTES} min, so it is back in stock.`
        : `${ctx.actor.name} released ${label} back to stock${why}.`;

    const tx: TxItem[] = [
      update(ctx, 'Claim', claim.id, { status: final, alert: null, alertMessage: null, suggestedNeedId: null }, {
        condition: { equals: { status: claim.status, version: claim.version } },
      }),
      update(ctx, 'Bundle', claim.bundleId, { status: 'AVAILABLE', activeClaimId: null, claimedByName: null }, {
        condition: { equals: { activeClaimId: claim.id } },
      }),
      update(ctx, 'ShelterNeed', claim.needId, {}, { increment: { pledged: -claim.pledged }, condition: { exists: true } }),
      activity(ctx, final === 'EXPIRED' ? 'EXPIRED' : 'RELEASE', final === 'EXPIRED' ? 'WARNING' : 'INFO', msg, claim.id),
    ];
    try {
      await ctx.store.transact(tx);
      return result(ctx, op, true, final, final === 'EXPIRED' ? 'Hold expired; bundle returned to stock.' : 'Bundle returned to stock.', claim.id);
    } catch (err) {
      if (err instanceof TransactionCancelled) continue;
      throw err;
    }
  }
  return result(ctx, op, false, 'BUSY', 'Could not release right now. Please try again.', input.claimId);
}

// ---------------------------------------------------------------------------
// markPickedUp / confirmDelivery
// ---------------------------------------------------------------------------

export async function markPickedUp(ctx: OpContext, input: { claimId: string }): Promise<OpResult> {
  const op = 'markPickedUp';
  const claim = await ctx.store.get<Claim>('Claim', input.claimId);
  if (!claim) return result(ctx, op, false, 'NOT_FOUND', 'Pickup not found.', input.claimId);
  if (claim.status !== 'CLAIMED') return result(ctx, op, false, 'INVALID_STATE', `This pickup is ${claim.status.toLowerCase()}, not waiting for pickup.`, claim.id);
  if (!canActOnClaim(ctx, claim)) return result(ctx, op, false, 'FORBIDDEN', `This pickup belongs to ${claim.volunteerName}.`, claim.id);
  const bundle = await ctx.store.get<Bundle>('Bundle', claim.bundleId);
  const sName = await shelterName(ctx, claim.shelterId);
  try {
    await ctx.store.transact([
      update(ctx, 'Claim', claim.id, { status: 'PICKED_UP', pickedUpAt: nowIso(ctx) }, { condition: { equals: { status: 'CLAIMED', version: claim.version } } }),
      update(ctx, 'Bundle', claim.bundleId, { status: 'IN_TRANSIT' }, { condition: { equals: { activeClaimId: claim.id } } }),
      activity(ctx, 'PICKUP', 'INFO', `${ctx.actor.name} picked up ${bundle?.label ?? 'a bundle'} and is heading to ${sName}.`, claim.id),
    ]);
    return result(ctx, op, true, 'PICKED_UP', `Picked up. Head to ${sName}.`, claim.id);
  } catch (err) {
    if (err instanceof TransactionCancelled) {
      return result(ctx, op, false, 'CHANGED', 'This pickup changed a moment ago (it may have expired or been released). Refresh and try again.', claim.id);
    }
    throw err;
  }
}

export interface ConfirmDeliveryInput {
  claimId: string;
  deliveredQuantity?: number | null;
}

export async function confirmDelivery(ctx: OpContext, input: ConfirmDeliveryInput): Promise<OpResult> {
  const op = 'confirmDelivery';
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const claim = await ctx.store.get<Claim>('Claim', input.claimId);
    if (!claim) return result(ctx, op, false, 'NOT_FOUND', 'Pickup not found.', input.claimId);
    if (!isActiveClaim(claim)) return result(ctx, op, false, 'ALREADY_CLOSED', `This pickup is already ${claim.status.toLowerCase()}.`, claim.id);
    if (!canActOnClaim(ctx, claim)) return result(ctx, op, false, 'FORBIDDEN', `This pickup belongs to ${claim.volunteerName}.`, claim.id);
    const need = await ctx.store.get<ShelterNeed>('ShelterNeed', claim.needId);
    if (!need) return result(ctx, op, false, 'NOT_FOUND', 'The shelter request was deleted.', claim.needId);

    const delivered = Math.max(0, Math.min(claim.quantity, Math.round(input.deliveredQuantity ?? claim.quantity)));
    const fulfilled = need.fulfilled + delivered;
    const pledged = Math.max(0, need.pledged - claim.pledged);
    const status: NeedStatus = need.status === 'CANCELLED' ? 'CANCELLED' : fulfilled >= need.requested ? 'FILLED' : 'OPEN';
    const bundle = await ctx.store.get<Bundle>('Bundle', claim.bundleId);
    const sName = await shelterName(ctx, claim.shelterId);
    const kind = bundle ? kindLabel(bundle.kind, bundle.fit, delivered) : `${delivered} items`;

    try {
      await ctx.store.transact([
        update(ctx, 'Claim', claim.id, { status: 'DELIVERED', deliveredAt: nowIso(ctx), alert: null, alertMessage: null, deliveredQuantity: delivered }, {
          condition: { equals: { status: claim.status, version: claim.version } },
        }),
        update(ctx, 'Bundle', claim.bundleId, { status: 'DELIVERED' }, { condition: { equals: { activeClaimId: claim.id } } }),
        update(ctx, 'ShelterNeed', need.id, { fulfilled, pledged, status }, { condition: { equals: { version: need.version } } }),
        activity(ctx, 'DELIVERY', 'SUCCESS', `${ctx.actor.name} delivered ${kind} to ${sName}.${status === 'FILLED' ? ' That request is now filled!' : ''}`, claim.id),
      ]);
      return result(ctx, op, true, 'DELIVERED', `Delivered ${kind} to ${sName}. Thank you!`, claim.id);
    } catch (err) {
      if (err instanceof TransactionCancelled) continue;
      throw err;
    }
  }
  return result(ctx, op, false, 'BUSY', 'Could not record the delivery right now. Please try again.', input.claimId);
}

// ---------------------------------------------------------------------------
// Mid-route changes: reroute / acknowledge
// ---------------------------------------------------------------------------

export interface RerouteClaimInput {
  claimId: string;
  newNeedId: string;
}

export async function rerouteClaim(ctx: OpContext, input: RerouteClaimInput): Promise<OpResult> {
  const op = 'rerouteClaim';
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const claim = await ctx.store.get<Claim>('Claim', input.claimId);
    if (!claim) return result(ctx, op, false, 'NOT_FOUND', 'Pickup not found.', input.claimId);
    if (!isActiveClaim(claim)) return result(ctx, op, false, 'ALREADY_CLOSED', `This pickup is already ${claim.status.toLowerCase()}.`, claim.id);
    if (!canActOnClaim(ctx, claim)) return result(ctx, op, false, 'FORBIDDEN', `This pickup belongs to ${claim.volunteerName}.`, claim.id);
    if (claim.needId === input.newNeedId) return result(ctx, op, false, 'SAME_NEED', 'That is the shelter you are already going to.', claim.id);

    const [bundle, target] = await Promise.all([
      ctx.store.get<Bundle>('Bundle', claim.bundleId),
      ctx.store.get<ShelterNeed>('ShelterNeed', input.newNeedId),
    ]);
    if (!bundle) return result(ctx, op, false, 'NOT_FOUND', 'Bundle not found.', claim.bundleId);
    if (!target || target.status !== 'OPEN') return result(ctx, op, false, 'NEED_CLOSED', 'That shelter request is no longer open.', input.newNeedId);
    if (!bundleMatchesNeed(bundle, target)) return result(ctx, op, false, 'MISMATCH', 'That shelter needs a different kind of item.', input.newNeedId);
    const remaining = remainingOf(target);
    if (remaining <= 0) return result(ctx, op, false, 'NEED_FULL', 'That shelter is already covered. Pick another one.', input.newNeedId);

    const newPledge = Math.min(claim.quantity, remaining);
    const [fromName, toName] = await Promise.all([shelterName(ctx, claim.shelterId), shelterName(ctx, target.shelterId)]);
    try {
      await ctx.store.transact([
        update(ctx, 'Claim', claim.id, { needId: target.id, shelterId: target.shelterId, pledged: newPledge, alert: null, alertMessage: null, suggestedNeedId: null }, {
          condition: { equals: { version: claim.version } },
        }),
        update(ctx, 'ShelterNeed', claim.needId, {}, { increment: { pledged: -claim.pledged }, condition: { exists: true } }),
        update(ctx, 'ShelterNeed', target.id, {}, { increment: { pledged: newPledge }, condition: { equals: { status: 'OPEN', version: target.version } } }),
        activity(ctx, 'REROUTE', 'INFO', `${ctx.actor.name} rerouted ${bundle.label} from ${fromName} to ${toName}.`, claim.id),
      ]);
      return result(ctx, op, true, 'REROUTED', `Rerouted to ${toName}. ${newPledge} items count toward their request.`, claim.id);
    } catch (err) {
      if (err instanceof TransactionCancelled) continue;
      throw err;
    }
  }
  return result(ctx, op, false, 'BUSY', 'Could not reroute right now. Please try again.', input.claimId);
}

export async function acknowledgeAlert(ctx: OpContext, input: { claimId: string }): Promise<OpResult> {
  const op = 'acknowledgeAlert';
  const claim = await ctx.store.get<Claim>('Claim', input.claimId);
  if (!claim) return result(ctx, op, false, 'NOT_FOUND', 'Pickup not found.', input.claimId);
  if (!canActOnClaim(ctx, claim)) return result(ctx, op, false, 'FORBIDDEN', `This pickup belongs to ${claim.volunteerName}.`, claim.id);
  if (!claim.alert) return result(ctx, op, true, 'NO_ALERT', 'Nothing to acknowledge.', claim.id);
  const sName = await shelterName(ctx, claim.shelterId);
  try {
    await ctx.store.transact([
      update(ctx, 'Claim', claim.id, { alert: null, alertMessage: null, suggestedNeedId: null }, { condition: { equals: { version: claim.version } } }),
      activity(ctx, 'ACK', 'INFO', `${ctx.actor.name} will deliver to ${sName} anyway (spare stock is welcome).`, claim.id),
    ]);
    return result(ctx, op, true, 'ACKNOWLEDGED', `Okay, continuing to ${sName}.`, claim.id);
  } catch (err) {
    if (err instanceof TransactionCancelled) return result(ctx, op, false, 'CHANGED', 'This pickup changed a moment ago. Refresh and try again.', claim.id);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Coordinator operations
// ---------------------------------------------------------------------------

export interface UpdateNeedInput {
  needId: string;
  /** The `revision` the editor saw. A mismatch means another coordinator edited first. */
  expectedRevision: number;
  requested?: number | null;
  urgency?: Urgency | null;
  status?: NeedStatus | null;
  note?: string | null;
}

export async function updateNeed(ctx: OpContext, input: UpdateNeedInput): Promise<OpResult> {
  const op = 'updateNeed';
  const denied = requireCoordinator(ctx, op);
  if (denied) return denied;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const need = await ctx.store.get<ShelterNeed>('ShelterNeed', input.needId);
    if (!need) return result(ctx, op, false, 'NOT_FOUND', 'Request not found.', input.needId);
    const revision = need.revision ?? 0;
    if (revision !== input.expectedRevision) {
      return result(ctx, op, false, 'STALE_NEED', `${need.updatedByName ?? 'Someone'} changed this request while you were editing. Review the latest numbers and save again.`, need.id, { need });
    }

    const requested = input.requested != null ? Math.max(0, Math.round(input.requested)) : need.requested;
    const urgency = input.urgency ?? need.urgency;
    let status: NeedStatus = input.status ?? need.status;
    if (status !== 'CANCELLED') status = need.fulfilled >= requested ? 'FILLED' : 'OPEN';

    // How much of what is already on the way is no longer wanted?
    const overCommit = status === 'CANCELLED' ? need.pledged : Math.min(need.pledged, need.pledged + need.fulfilled - requested);

    const activeClaims = (await ctx.store.query<Claim>('Claim', { index: 'byNeed', key: ['needId', need.id] })).filter(isActiveClaim);
    const toFlag = pickClaimsToFlag(activeClaims, overCommit);
    const flaggedIds = new Set(toFlag.map((c) => c.id));

    const sName = await shelterName(ctx, need.shelterId);
    const tx: TxItem[] = [
      update(ctx, 'ShelterNeed', need.id, { requested, urgency, status, note: input.note !== undefined ? input.note : need.note ?? null, updatedByName: ctx.actor.name }, {
        increment: { revision: 1 },
        condition: { equals: { version: need.version } },
      }),
    ];

    if (toFlag.length) {
      const [allNeeds, shelters, points] = await Promise.all([
        ctx.store.scan<ShelterNeed>('ShelterNeed'),
        ctx.store.scan<Shelter>('Shelter'),
        ctx.store.scan<CollectionPoint>('CollectionPoint'),
      ]);
      const pointById = new Map(points.map((p) => [p.id, p]));
      for (const c of toFlag) {
        const origin = pointById.get(c.collectionPointId) ?? { lat: 0, lng: 0 };
        const best = rankNeedsForBundle(
          { kind: need.kind, fit: need.fit, quantity: c.quantity } as Bundle,
          origin,
          allNeeds,
          shelters,
          need.id,
        )[0];
        const alert = status === 'CANCELLED' ? 'NEED_CANCELLED' : 'NEED_REDUCED';
        const base =
          status === 'CANCELLED'
            ? `${sName} cancelled this request.`
            : requested <= need.fulfilled
              ? `${sName} no longer needs more ${kindLabel(need.kind, need.fit)}.`
              : `${sName} now needs ${requested} in total and enough is already on the way.`;
        const tip = best ? ` Suggested: ${best.shelter.name} still needs ${best.remaining} (${best.need.urgency.toLowerCase()} urgency).` : ' No other shelter needs this right now — release it back to stock or deliver anyway.';
        tx.push(
          update(ctx, 'Claim', c.id, { alert, alertMessage: base + tip, suggestedNeedId: best?.need.id ?? null }, {
            condition: { oneOf: { status: ACTIVE_CLAIM_STATUSES as unknown[] } },
          }),
        );
      }
    }
    // Requests went back up → clear stale alerts on this need.
    if (overCommit <= 0) {
      for (const c of activeClaims) {
        if (c.alert && !flaggedIds.has(c.id)) {
          tx.push(update(ctx, 'Claim', c.id, { alert: null, alertMessage: null, suggestedNeedId: null }, { condition: { oneOf: { status: ACTIVE_CLAIM_STATUSES as unknown[] } } }));
        }
      }
    }

    const changes: string[] = [];
    if (requested !== need.requested) changes.push(`quantity ${need.requested} → ${requested}`);
    if (urgency !== need.urgency) changes.push(`urgency ${need.urgency.toLowerCase()} → ${urgency.toLowerCase()}`);
    if (status !== need.status) changes.push(`status ${need.status.toLowerCase()} → ${status.toLowerCase()}`);
    const flagNote = toFlag.length ? ` ${toFlag.length} volunteer${toFlag.length > 1 ? 's' : ''} on the way ${toFlag.length > 1 ? 'were' : 'was'} alerted with a reroute suggestion.` : '';
    tx.push(activity(ctx, 'NEED_UPDATE', toFlag.length ? 'WARNING' : 'INFO', `${ctx.actor.name} updated ${sName}'s ${kindLabel(need.kind, need.fit)} request (${changes.join(', ') || 'note'}).${flagNote}`, need.id));

    try {
      await ctx.store.transact(tx);
      return result(ctx, op, true, 'UPDATED', `Request saved.${flagNote}`, need.id, { flaggedClaims: toFlag.map((c) => c.id) });
    } catch (err) {
      if (err instanceof TransactionCancelled) continue; // a volunteer claimed/released meanwhile → recompute
      throw err;
    }
  }
  return result(ctx, op, false, 'BUSY', 'This request is changing quickly. Please try again.', input.needId);
}

export interface CreateNeedInput {
  shelterId: string;
  kind: ItemKind;
  fit: Fit;
  requested: number;
  urgency: Urgency;
  note?: string | null;
}

export async function createNeed(ctx: OpContext, input: CreateNeedInput): Promise<OpResult> {
  const op = 'createNeed';
  const denied = requireCoordinator(ctx, op);
  if (denied) return denied;
  const shelter = await ctx.store.get<Shelter>('Shelter', input.shelterId);
  if (!shelter) return result(ctx, op, false, 'NOT_FOUND', 'Shelter not found.', input.shelterId);
  const requested = Math.max(1, Math.round(input.requested));
  const at = nowIso(ctx);
  const need: ShelterNeed = {
    id: newId(ctx),
    shelterId: shelter.id,
    kind: input.kind,
    fit: input.fit,
    requested,
    pledged: 0,
    fulfilled: 0,
    urgency: input.urgency,
    status: 'OPEN',
    note: input.note ?? null,
    updatedByName: ctx.actor.name,
    createdAt: at,
    updatedAt: at,
    version: 1,
    revision: 0,
  };
  await ctx.store.transact([
    { type: 'put', table: 'ShelterNeed', item: need as unknown as PutItem['item'], condition: { exists: false } },
    activity(ctx, 'NEED_NEW', input.urgency === 'CRITICAL' ? 'WARNING' : 'INFO', `${shelter.name} asked for ${kindLabel(input.kind, input.fit, requested)} (${input.urgency.toLowerCase()} urgency).`, need.id),
  ]);
  return result(ctx, op, true, 'CREATED', 'Request posted. Volunteers can see it now.', need.id, { need });
}

export interface AddBundleInput {
  collectionPointId: string;
  kind: ItemKind;
  fit: Fit;
  quantity: number;
  condition: Condition;
  label?: string | null;
  notes?: string | null;
}

export async function addBundle(ctx: OpContext, input: AddBundleInput): Promise<OpResult> {
  const op = 'addBundle';
  const denied = requireStockManager(ctx, op);
  if (denied) return denied;
  const point = await ctx.store.get<CollectionPoint>('CollectionPoint', input.collectionPointId);
  if (!point) return result(ctx, op, false, 'NOT_FOUND', 'Collection point not found.', input.collectionPointId);
  const quantity = Math.max(1, Math.round(input.quantity));
  const at = nowIso(ctx);
  const id = newId(ctx);
  const label = input.label?.trim() || `${input.kind === 'BLANKET' ? 'BL' : 'JK'}-${id.slice(0, 4).toUpperCase()}`;
  const bundle: Bundle = {
    id,
    collectionPointId: point.id,
    label,
    kind: input.kind,
    fit: input.fit,
    quantity,
    condition: input.condition,
    notes: input.notes ?? null,
    status: 'AVAILABLE',
    activeClaimId: null,
    claimedByName: null,
    createdAt: at,
    updatedAt: at,
    version: 1,
  };
  await ctx.store.transact([
    { type: 'put', table: 'Bundle', item: bundle as unknown as PutItem['item'], condition: { exists: false } },
    activity(ctx, 'INTAKE', 'INFO', `${ctx.actor.name} logged ${label}: ${kindLabel(input.kind, input.fit, quantity)} at ${point.name}.`, id),
  ]);
  return result(ctx, op, true, 'ADDED', `${label} added to ${point.name}.`, id, { bundle });
}

// ---------------------------------------------------------------------------
// Expiry sweeper (scheduled Lambda) and demo seeding
// ---------------------------------------------------------------------------

export async function expireStaleClaims(ctx: OpContext): Promise<{ expired: number }> {
  const now = nowIso(ctx);
  const stale = await ctx.store.query<Claim>('Claim', {
    index: 'byStatusExpiry',
    key: ['status', 'CLAIMED' satisfies ClaimStatus],
    sortLessThan: ['expiresAt', now],
  });
  let expired = 0;
  for (const c of stale) {
    const r = await releaseClaim(ctx, { claimId: c.id }, 'EXPIRED');
    if (r.ok) expired++;
  }
  return { expired };
}

const ALL_TABLES = ['Activity', 'Claim', 'Bundle', 'ShelterNeed', 'Shelter', 'CollectionPoint'] as const;

export async function seedDemoData(ctx: OpContext, input: { reset?: boolean | null }): Promise<OpResult> {
  const op = 'seedDemoData';
  const denied = requireCoordinator(ctx, op);
  if (denied) return denied;

  if (input.reset) {
    for (const table of ALL_TABLES) {
      const rows = await ctx.store.scan<{ id: string }>(table);
      for (const r of rows) await ctx.store.remove(table, r.id);
    }
  } else {
    const existing = await ctx.store.scan('CollectionPoint');
    if (existing.length) return result(ctx, op, false, 'ALREADY_SEEDED', 'Data already exists. Use reset to start over.');
  }

  const seed = buildSeed(ctx.now?.() ?? new Date(), () => newId(ctx));
  const puts: TxItem[] = [];
  const push = (table: PutItem['table'], rows: object[]) =>
    rows.forEach((item) => puts.push({ type: 'put', table, item: item as PutItem['item'] }));
  push('CollectionPoint', seed.collectionPoints);
  push('Shelter', seed.shelters);
  push('Bundle', seed.bundles);
  push('ShelterNeed', seed.needs);
  push('Claim', seed.claims);
  push('Activity', seed.activity);
  for (let i = 0; i < puts.length; i += 25) {
    await ctx.store.transact(puts.slice(i, i + 25));
  }
  await logOnly(ctx, 'SEED', 'INFO', `${ctx.actor.name} loaded the demo city: ${seed.collectionPoints.length} collection points, ${seed.shelters.length} shelters, ${seed.bundles.length} bundles.`);
  return result(ctx, op, true, 'SEEDED', 'Demo data loaded.');
}

// ---------------------------------------------------------------------------
// Router used by the Lambda and the demo API
// ---------------------------------------------------------------------------

export type OperationName =
  | 'claimBundle'
  | 'releaseClaim'
  | 'markPickedUp'
  | 'confirmDelivery'
  | 'rerouteClaim'
  | 'acknowledgeAlert'
  | 'updateNeed'
  | 'createNeed'
  | 'addBundle'
  | 'seedDemoData';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const operations: Record<OperationName, (ctx: OpContext, input: any) => Promise<OpResult>> = {
  claimBundle,
  releaseClaim: (ctx, input: ReleaseClaimInput) => releaseClaim(ctx, input),
  markPickedUp,
  confirmDelivery,
  rerouteClaim,
  acknowledgeAlert,
  updateNeed,
  createNeed,
  addBundle,
  seedDemoData,
};
