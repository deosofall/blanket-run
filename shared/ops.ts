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
  type Availability,
  type Bundle,
  type BundleEvent,
  type BundleEventType,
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
  type Settings,
  type Urgency,
  type VolunteerProfile,
  ACTIVE_CLAIM_STATUSES,
  CLAIM_HOLD_MINUTES,
  CONDITION_LABEL,
  DEFAULT_SETTINGS,
  DISPATCHABLE_CONDITIONS,
  URGENCY_WEIGHT,
  bundleMatchesNeed,
  isActiveClaim,
  kindLabel,
  pickClaimsToFlag,
  rankNeedsForBundle,
  remainingOf,
} from './domain';
import { type PutItem, type Store, type TxItem, type UpdateItem, TransactionCancelled } from './store';
import { buildSeed } from './seed';
import { findIdle } from './radar';

/** An outbound alert (Amazon SNS in the cloud). Best-effort: never fails an operation. */
export interface Notice {
  subject: string;
  message: string;
  audience: 'ADMINS' | 'VOLUNTEERS';
  kind: string;
}

export interface OpContext {
  store: Store;
  actor: Actor;
  /** When true, coordinator-only operations require actor.isCoordinator. */
  enforceRoles?: boolean;
  now?: () => Date;
  newId?: () => string;
  /** Delivers alerts (SNS in Lambda). Failures are swallowed and logged. */
  notify?: (n: Notice) => Promise<void>;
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

/** Append one entry to a bundle's Digital Blanket Passport (goes in the same transaction as the change). */
function passport(
  ctx: OpContext,
  bundle: Pick<Bundle, 'id' | 'label' | 'collectionPointId'> & { isDemo?: boolean | null },
  type: BundleEventType,
  opts: { location: string; prev?: string | null; next?: string | null; claimId?: string | null; note?: string | null },
): PutItem {
  const at = nowIso(ctx);
  const ev: BundleEvent = {
    id: newId(ctx),
    bundleId: bundle.id,
    bundleLabel: bundle.label,
    collectionPointId: bundle.collectionPointId,
    claimId: opts.claimId ?? null,
    type,
    actorId: ctx.actor.id,
    actorName: ctx.actor.name,
    location: opts.location,
    prevStatus: opts.prev ?? null,
    newStatus: opts.next ?? null,
    note: opts.note ?? null,
    createdAt: at,
    updatedAt: at,
  };
  return { type: 'put', table: 'BundleEvent', item: ev as unknown as PutItem['item'], condition: { exists: false } };
}

async function safeNotify(ctx: OpContext, n: Notice) {
  if (!ctx.notify) return;
  try {
    await ctx.notify(n);
  } catch (err) {
    console.warn('notification failed (operation still succeeded)', err);
  }
}

async function pointName(ctx: OpContext, id: string): Promise<string> {
  return (await ctx.store.get<CollectionPoint>('CollectionPoint', id))?.name ?? 'the collection point';
}

export async function loadSettings(store: Store): Promise<Settings> {
  const s = await store.get<Settings>('Setting', 'global');
  return s ? { ...DEFAULT_SETTINGS, ...s, weights: { ...DEFAULT_SETTINGS.weights, ...(s.weights ?? {}) } } : DEFAULT_SETTINGS;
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
    if (!DISPATCHABLE_CONDITIONS.includes(bundle.condition)) {
      return result(ctx, op, false, 'UNSUITABLE', `${bundle.label} is marked "${CONDITION_LABEL[bundle.condition] ?? bundle.condition}" and cannot be dispatched until a manager clears it.`, bundle.id);
    }
    const profile = await ctx.store.get<VolunteerProfile>('VolunteerProfile', ctx.actor.id);
    if (profile?.capacity && bundle.quantity > profile.capacity) {
      return result(ctx, op, false, 'OVER_CAPACITY', `${bundle.label} has ${bundle.quantity} pieces, more than the ${profile.capacity} you said you can carry. Update your profile or pick a smaller bundle.`, bundle.id);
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
      originalShelterId: need.shelterId,
      rerouteCount: 0,
      handoverCount: 0,
      createdAt: at,
      updatedAt: at,
      version: 1,
    };
    const [sName, pName] = await Promise.all([shelterName(ctx, need.shelterId), pointName(ctx, bundle.collectionPointId)]);

    const tx: TxItem[] = [
      // [0] the bundle must still be AVAILABLE and unchanged since we read it
      update(ctx, 'Bundle', bundle.id, { status: 'CLAIMED', activeClaimId: claimId, claimedByName: ctx.actor.name, allocatedNeedId: null, allocatedByName: null, allocatedAt: null }, {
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
      passport(ctx, bundle, 'VOLUNTEER_ASSIGNED', { location: pName, prev: 'AVAILABLE', next: 'CLAIMED', claimId, note: `Destination: ${sName}` }),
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
      update(ctx, 'Claim', claim.id, { status: final, alert: null, alertMessage: null, suggestedNeedId: null, handoverStatus: null, handoverToId: null, handoverToName: null }, {
        condition: { equals: { status: claim.status, version: claim.version } },
      }),
      update(ctx, 'Bundle', claim.bundleId, { status: 'AVAILABLE', activeClaimId: null, claimedByName: null }, {
        condition: { equals: { activeClaimId: claim.id } },
      }),
      update(ctx, 'ShelterNeed', claim.needId, {}, { increment: { pledged: -claim.pledged }, condition: { exists: true } }),
      activity(ctx, final === 'EXPIRED' ? 'EXPIRED' : 'RELEASE', final === 'EXPIRED' ? 'WARNING' : 'INFO', msg, claim.id),
    ];
    if (bundle) {
      tx.push(passport(ctx, bundle, final === 'EXPIRED' ? 'EXPIRED' : 'RELEASED', { location: await pointName(ctx, bundle.collectionPointId), prev: claim.status, next: 'AVAILABLE', claimId: claim.id, note: input.reason ?? null }));
    }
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
      ...(bundle ? [passport(ctx, bundle, 'PICKUP_CONFIRMED', { location: await pointName(ctx, bundle.collectionPointId), prev: 'CLAIMED', next: 'PICKED_UP', claimId: claim.id })] : []),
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
    const stockField = need.kind === 'BLANKET' ? 'currentBlankets' : 'currentJackets';

    try {
      await ctx.store.transact([
        update(ctx, 'Claim', claim.id, { status: 'DELIVERED', deliveredAt: nowIso(ctx), alert: null, alertMessage: null, deliveredQuantity: delivered }, {
          condition: { equals: { status: claim.status, version: claim.version } },
        }),
        update(ctx, 'Bundle', claim.bundleId, { status: 'DELIVERED' }, { condition: { equals: { activeClaimId: claim.id } } }),
        update(ctx, 'ShelterNeed', need.id, { fulfilled, pledged, status }, { condition: { equals: { version: need.version } } }),
        // The shelter's own inventory grows by what was handed over (feeds the Warmth Intelligence Engine).
        update(ctx, 'Shelter', claim.shelterId, {}, { increment: { [stockField]: delivered } }),
        activity(ctx, 'DELIVERY', 'SUCCESS', `${ctx.actor.name} delivered ${kind} to ${sName}.${status === 'FILLED' ? ' That request is now filled!' : ''}${claim.rerouteCount || claim.handoverCount ? ' A rescued delivery!' : ''}`, claim.id),
        ...(bundle ? [passport(ctx, bundle, 'DELIVERED', { location: sName, prev: claim.status, next: 'DELIVERED', claimId: claim.id, note: `${delivered} of ${claim.quantity} pieces handed over` })] : []),
      ]);
      await safeNotify(ctx, { kind: 'DELIVERED', audience: 'ADMINS', subject: `Delivered to ${sName}`, message: `${ctx.actor.name} delivered ${kind} to ${sName}.` });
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
    const override = claim.volunteerId !== ctx.actor.id;
    try {
      await ctx.store.transact([
        update(
          ctx,
          'Claim',
          claim.id,
          { needId: target.id, shelterId: target.shelterId, pledged: newPledge, alert: null, alertMessage: null, suggestedNeedId: null, originalShelterId: claim.originalShelterId ?? claim.shelterId },
          { increment: { rerouteCount: 1 }, condition: { equals: { version: claim.version } } },
        ),
        update(ctx, 'ShelterNeed', claim.needId, {}, { increment: { pledged: -claim.pledged }, condition: { exists: true } }),
        update(ctx, 'ShelterNeed', target.id, {}, { increment: { pledged: newPledge }, condition: { equals: { status: 'OPEN', version: target.version } } }),
        activity(ctx, 'REROUTE', 'INFO', `${ctx.actor.name}${override ? ' (administrator override)' : ''} rerouted ${bundle.label} from ${fromName} to ${toName}.`, claim.id),
        passport(ctx, bundle, 'REROUTED', { location: claim.status === 'PICKED_UP' ? 'On the road' : await pointName(ctx, bundle.collectionPointId), prev: fromName, next: toName, claimId: claim.id, note: override ? 'Administrator override' : 'Approved by the volunteer' }),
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
  const bundle = await ctx.store.get<Bundle>('Bundle', claim.bundleId);
  const declined = claim.alert === 'REROUTE_PROPOSED';
  try {
    await ctx.store.transact([
      update(ctx, 'Claim', claim.id, { alert: null, alertMessage: null, suggestedNeedId: null }, { condition: { equals: { version: claim.version } } }),
      activity(ctx, 'ACK', 'INFO', declined ? `${ctx.actor.name} declined the proposed reroute and continues to ${sName}.` : `${ctx.actor.name} will deliver to ${sName} anyway (spare stock is welcome).`, claim.id),
      ...(bundle ? [passport(ctx, bundle, 'REROUTE_PROPOSED', { location: sName, next: 'DECLINED', claimId: claim.id, note: `Volunteer kept the destination ${sName}` })] : []),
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
        const b = await ctx.store.get<Bundle>('Bundle', c.bundleId);
        if (b) tx.push(passport(ctx, b, 'REROUTE_PROPOSED', { location: c.status === 'PICKED_UP' ? 'On the road' : 'At the collection point', prev: sName, next: best?.shelter.name ?? null, claimId: c.id, note: 'Shelter needs changed; waiting for the volunteer to approve' }));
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
      if (toFlag.length) {
        await safeNotify(ctx, { kind: 'REROUTE_SUGGESTED', audience: 'VOLUNTEERS', subject: `${sName} changed its request`, message: `${toFlag.map((c) => c.volunteerName).join(', ')}: your delivery may no longer be needed. Open Blanket Run to approve a reroute.` });
      }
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
  if (input.urgency === 'CRITICAL') {
    await safeNotify(ctx, { kind: 'CRITICAL_REQUEST', audience: 'VOLUNTEERS', subject: `Critical: ${shelter.name}`, message: `${shelter.name} urgently needs ${kindLabel(input.kind, input.fit, requested)}.` });
  }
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
  sizes?: string | null;
}

export async function addBundle(ctx: OpContext, input: AddBundleInput): Promise<OpResult> {
  const op = 'addBundle';
  const denied = requireStockManager(ctx, op);
  if (denied) return denied;
  const point = await ctx.store.get<CollectionPoint>('CollectionPoint', input.collectionPointId);
  if (!point) return result(ctx, op, false, 'NOT_FOUND', 'Collection point not found.', input.collectionPointId);
  if (!CONDITION_LABEL[input.condition]) return result(ctx, op, false, 'INVALID', 'Unknown condition.', null);
  if (!Number.isFinite(input.quantity) || input.quantity < 1 || input.quantity > 200) return result(ctx, op, false, 'INVALID', 'Quantity must be between 1 and 200.', null);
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
    sizes: input.sizes?.trim() || null,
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
    passport(ctx, bundle, 'REGISTERED', { location: point.name, next: 'AVAILABLE', note: `${kindLabel(input.kind, input.fit, quantity)}, ${CONDITION_LABEL[input.condition].toLowerCase()}` }),
  ]);
  return result(ctx, op, true, 'ADDED', `${label} added to ${point.name}.`, id, { bundle });
}

// ===========================================================================
// DIGITAL BLANKET PASSPORT — inventory corrections on a single bundle
// ===========================================================================

export interface ReviseBundleInput {
  bundleId: string;
  quantity?: number | null;
  condition?: Condition | null;
  sizes?: string | null;
  notes?: string | null;
}

export async function reviseBundle(ctx: OpContext, input: ReviseBundleInput): Promise<OpResult> {
  const op = 'reviseBundle';
  const denied = requireStockManager(ctx, op);
  if (denied) return denied;
  const bundle = await ctx.store.get<Bundle>('Bundle', input.bundleId);
  if (!bundle) return result(ctx, op, false, 'NOT_FOUND', 'Bundle not found.', input.bundleId);
  if (bundle.status !== 'AVAILABLE') return result(ctx, op, false, 'INVALID_STATE', `${bundle.label} is ${bundle.status.toLowerCase()} and cannot be edited until it is back in storage.`, bundle.id);
  if (input.condition && !CONDITION_LABEL[input.condition]) return result(ctx, op, false, 'INVALID', 'Unknown condition.', bundle.id);
  if (input.quantity != null && (!Number.isFinite(input.quantity) || input.quantity < 1 || input.quantity > 200)) {
    return result(ctx, op, false, 'INVALID', 'Quantity must be between 1 and 200.', bundle.id);
  }
  const set: Record<string, unknown> = {};
  const changes: string[] = [];
  if (input.quantity != null && Math.round(input.quantity) !== bundle.quantity) {
    set.quantity = Math.round(input.quantity);
    changes.push(`count ${bundle.quantity} → ${set.quantity}`);
  }
  if (input.condition && input.condition !== bundle.condition) {
    set.condition = input.condition;
    changes.push(`condition ${CONDITION_LABEL[bundle.condition]} → ${CONDITION_LABEL[input.condition]}`);
    // Unsuitable stock can no longer be allocated to a shelter.
    if (!DISPATCHABLE_CONDITIONS.includes(input.condition)) Object.assign(set, { allocatedNeedId: null, allocatedByName: null, allocatedAt: null });
  }
  if (input.sizes !== undefined && (input.sizes ?? '') !== (bundle.sizes ?? '')) {
    set.sizes = input.sizes?.trim() || null;
    changes.push('sizes updated');
  }
  if (input.notes !== undefined && (input.notes ?? '') !== (bundle.notes ?? '')) set.notes = input.notes?.trim() || null;
  const pName = await pointName(ctx, bundle.collectionPointId);
  const type: BundleEventType = set.condition ? 'CONDITION_CHANGED' : 'VERIFIED';
  const note = changes.length ? changes.join(', ') : 'Count and condition checked';
  try {
    await ctx.store.transact([
      update(ctx, 'Bundle', bundle.id, set, { condition: { equals: { status: 'AVAILABLE', version: bundle.version } } }),
      passport(ctx, bundle, type, { location: pName, prev: bundle.condition, next: (set.condition as string) ?? bundle.condition, note }),
      activity(ctx, 'INVENTORY', set.condition === 'DAMAGED' ? 'WARNING' : 'INFO', `${ctx.actor.name} ${changes.length ? `updated ${bundle.label} (${note})` : `verified ${bundle.label}`} at ${pName}.`, bundle.id),
    ]);
    return result(ctx, op, true, changes.length ? 'UPDATED' : 'VERIFIED', changes.length ? `${bundle.label} updated: ${note}.` : `${bundle.label} verified.`, bundle.id);
  } catch (err) {
    if (err instanceof TransactionCancelled) return result(ctx, op, false, 'CHANGED', `${bundle.label} changed a moment ago (maybe just claimed). Refresh and try again.`, bundle.id);
    throw err;
  }
}

// ===========================================================================
// WARMTH RECOVERY RADAR — administrator turns a recommendation into a pickup
// ===========================================================================

export async function allocateBundle(ctx: OpContext, input: { bundleId: string; needId?: string | null }): Promise<OpResult> {
  const op = 'allocateBundle';
  const denied = requireCoordinator(ctx, op);
  if (denied) return denied;
  const bundle = await ctx.store.get<Bundle>('Bundle', input.bundleId);
  if (!bundle) return result(ctx, op, false, 'NOT_FOUND', 'Bundle not found.', input.bundleId);
  if (bundle.status !== 'AVAILABLE') return bundleTaken(ctx, bundle, false);
  if (!DISPATCHABLE_CONDITIONS.includes(bundle.condition)) return result(ctx, op, false, 'UNSUITABLE', `${bundle.label} is not suitable for dispatch.`, bundle.id);
  const pName = await pointName(ctx, bundle.collectionPointId);

  if (!input.needId) {
    await ctx.store.transact([
      update(ctx, 'Bundle', bundle.id, { allocatedNeedId: null, allocatedByName: null, allocatedAt: null }, { condition: { equals: { status: 'AVAILABLE', version: bundle.version } } }),
      activity(ctx, 'ALLOCATION', 'INFO', `${ctx.actor.name} withdrew the pickup opportunity for ${bundle.label}.`, bundle.id),
    ]);
    return result(ctx, op, true, 'UNALLOCATED', 'Pickup opportunity withdrawn.', bundle.id);
  }
  const need = await ctx.store.get<ShelterNeed>('ShelterNeed', input.needId);
  if (!need || need.status !== 'OPEN') return result(ctx, op, false, 'NEED_CLOSED', 'That request is no longer open.', input.needId);
  if (!bundleMatchesNeed(bundle, need)) return result(ctx, op, false, 'MISMATCH', 'That shelter needs a different kind of item.', input.needId);
  // Reserved stock cannot be promised twice: count other allocations to the same request.
  const allocatedElsewhere = (await ctx.store.scan<Bundle>('Bundle'))
    .filter((b) => b.id !== bundle.id && b.status === 'AVAILABLE' && b.allocatedNeedId === need.id)
    .reduce((t, b) => t + b.quantity, 0);
  if (remainingOf(need) - allocatedElsewhere <= 0) {
    return result(ctx, op, false, 'NEED_FULL', 'Enough is already allocated or on the way to that request.', need.id);
  }
  const sName = await shelterName(ctx, need.shelterId);
  try {
    await ctx.store.transact([
      update(ctx, 'Bundle', bundle.id, { allocatedNeedId: need.id, allocatedByName: ctx.actor.name, allocatedAt: nowIso(ctx) }, { condition: { equals: { status: 'AVAILABLE', version: bundle.version } } }),
      passport(ctx, bundle, 'PREPARED', { location: pName, prev: 'AVAILABLE', next: 'AVAILABLE', note: `Allocated to ${sName} by ${ctx.actor.name}` }),
      activity(ctx, 'ALLOCATION', 'SUCCESS', `${ctx.actor.name} created a pickup opportunity: ${bundle.label} (${kindLabel(bundle.kind, bundle.fit, bundle.quantity)}) from ${pName} to ${sName}.`, bundle.id),
    ]);
    await safeNotify(ctx, { kind: 'PICKUP_OPPORTUNITY', audience: 'VOLUNTEERS', subject: `New pickup: ${pName} → ${sName}`, message: `${kindLabel(bundle.kind, bundle.fit, bundle.quantity)} are ready to go from ${pName} to ${sName}. Claim it in Blanket Run.` });
    return result(ctx, op, true, 'ALLOCATED', `Pickup opportunity created: ${bundle.label} → ${sName}.`, bundle.id);
  } catch (err) {
    if (err instanceof TransactionCancelled) return result(ctx, op, false, 'CHANGED', `${bundle.label} changed a moment ago. Refresh and try again.`, bundle.id);
    throw err;
  }
}

// ===========================================================================
// Pickup progress: in transit
// ===========================================================================

export async function markInTransit(ctx: OpContext, input: { claimId: string }): Promise<OpResult> {
  const op = 'markInTransit';
  const claim = await ctx.store.get<Claim>('Claim', input.claimId);
  if (!claim) return result(ctx, op, false, 'NOT_FOUND', 'Pickup not found.', input.claimId);
  if (!canActOnClaim(ctx, claim)) return result(ctx, op, false, 'FORBIDDEN', `This pickup belongs to ${claim.volunteerName}.`, claim.id);
  if (claim.status !== 'PICKED_UP') return result(ctx, op, false, 'INVALID_STATE', 'Confirm the pickup first.', claim.id);
  if (claim.inTransitAt) return result(ctx, op, true, 'IN_TRANSIT', 'Already on the way.', claim.id);
  const bundle = await ctx.store.get<Bundle>('Bundle', claim.bundleId);
  const sName = await shelterName(ctx, claim.shelterId);
  try {
    await ctx.store.transact([
      update(ctx, 'Claim', claim.id, { inTransitAt: nowIso(ctx) }, { condition: { equals: { status: 'PICKED_UP', version: claim.version } } }),
      ...(bundle ? [passport(ctx, bundle, 'IN_TRANSIT', { location: 'On the road', prev: 'PICKED_UP', next: 'IN_TRANSIT', claimId: claim.id, note: `Heading to ${sName}` })] : []),
      activity(ctx, 'TRANSIT', 'INFO', `${ctx.actor.name} is on the way to ${sName} with ${bundle?.label ?? 'a bundle'}.`, claim.id),
    ]);
    return result(ctx, op, true, 'IN_TRANSIT', `On the way to ${sName}. Drive safe!`, claim.id);
  } catch (err) {
    if (err instanceof TransactionCancelled) return result(ctx, op, false, 'CHANGED', 'This pickup changed a moment ago. Refresh and try again.', claim.id);
    throw err;
  }
}

// ===========================================================================
// DONATION RESCUE NETWORK — reroute proposals and the handover relay
// ===========================================================================

/** Administrator proposes a new destination. Nothing moves until the volunteer approves. */
export async function proposeReroute(ctx: OpContext, input: { claimId: string; needId: string; note?: string | null }): Promise<OpResult> {
  const op = 'proposeReroute';
  const denied = requireCoordinator(ctx, op);
  if (denied) return denied;
  const claim = await ctx.store.get<Claim>('Claim', input.claimId);
  if (!claim) return result(ctx, op, false, 'NOT_FOUND', 'Pickup not found.', input.claimId);
  if (!isActiveClaim(claim)) return result(ctx, op, false, 'ALREADY_CLOSED', `This pickup is already ${claim.status.toLowerCase()}.`, claim.id);
  if (claim.needId === input.needId) return result(ctx, op, false, 'SAME_NEED', 'That is already the destination.', claim.id);
  const [bundle, target] = await Promise.all([ctx.store.get<Bundle>('Bundle', claim.bundleId), ctx.store.get<ShelterNeed>('ShelterNeed', input.needId)]);
  if (!bundle) return result(ctx, op, false, 'NOT_FOUND', 'Bundle not found.', claim.bundleId);
  if (!target || target.status !== 'OPEN' || remainingOf(target) <= 0) return result(ctx, op, false, 'NEED_CLOSED', 'That request is closed or already covered.', input.needId);
  if (!bundleMatchesNeed(bundle, target)) return result(ctx, op, false, 'MISMATCH', 'That shelter needs a different kind of item.', input.needId);
  const [fromName, toName] = await Promise.all([shelterName(ctx, claim.shelterId), shelterName(ctx, target.shelterId)]);
  const message = `${ctx.actor.name} suggests taking ${bundle.label} to ${toName} instead of ${fromName}: ${toName} still needs ${remainingOf(target)} (${target.urgency.toLowerCase()} urgency).${input.note ? ` Note: ${input.note}` : ''} Approve or keep your current destination.`;
  try {
    await ctx.store.transact([
      update(ctx, 'Claim', claim.id, { alert: 'REROUTE_PROPOSED', alertMessage: message, suggestedNeedId: target.id }, { condition: { equals: { version: claim.version } } }),
      passport(ctx, bundle, 'REROUTE_PROPOSED', { location: claim.status === 'PICKED_UP' ? 'On the road' : await pointName(ctx, bundle.collectionPointId), prev: fromName, next: toName, claimId: claim.id, note: `Proposed by ${ctx.actor.name}; waiting for ${claim.volunteerName}` }),
      activity(ctx, 'REROUTE_PROPOSED', 'WARNING', `${ctx.actor.name} proposed rerouting ${claim.volunteerName}'s ${bundle.label} from ${fromName} to ${toName}. Waiting for approval.`, claim.id),
    ]);
    await safeNotify(ctx, { kind: 'REROUTE_PROPOSED', audience: 'VOLUNTEERS', subject: `Reroute suggested for ${bundle.label}`, message });
    return result(ctx, op, true, 'PROPOSED', `Proposal sent to ${claim.volunteerName}. Nothing changes until they approve.`, claim.id);
  } catch (err) {
    if (err instanceof TransactionCancelled) return result(ctx, op, false, 'CHANGED', 'This pickup changed a moment ago. Refresh and try again.', claim.id);
    throw err;
  }
}

export async function requestHandover(ctx: OpContext, input: { claimId: string; note?: string | null }): Promise<OpResult> {
  const op = 'requestHandover';
  const claim = await ctx.store.get<Claim>('Claim', input.claimId);
  if (!claim) return result(ctx, op, false, 'NOT_FOUND', 'Pickup not found.', input.claimId);
  if (!canActOnClaim(ctx, claim)) return result(ctx, op, false, 'FORBIDDEN', `Only ${claim.volunteerName} can hand this pickup over.`, claim.id);
  if (!isActiveClaim(claim)) return result(ctx, op, false, 'ALREADY_CLOSED', `This pickup is already ${claim.status.toLowerCase()}.`, claim.id);
  if (claim.handoverStatus) return result(ctx, op, false, 'HANDOVER_OPEN', 'A handover is already in progress for this pickup.', claim.id);
  const bundle = await ctx.store.get<Bundle>('Bundle', claim.bundleId);
  const note = input.note?.trim().slice(0, 200) || null;
  try {
    await ctx.store.transact([
      update(ctx, 'Claim', claim.id, { handoverStatus: 'REQUESTED', handoverNote: note, handoverRequestedAt: nowIso(ctx), handoverToId: null, handoverToName: null }, {
        condition: { equals: { version: claim.version, handoverStatus: null } },
      }),
      ...(bundle ? [passport(ctx, bundle, 'HANDOVER_REQUESTED', { location: claim.status === 'PICKED_UP' ? 'On the road' : await pointName(ctx, bundle.collectionPointId), prev: claim.volunteerName, next: 'Looking for a volunteer', claimId: claim.id, note })] : []),
      activity(ctx, 'HANDOVER_REQUESTED', 'WARNING', `${claim.volunteerName} can't finish ${bundle?.label ?? 'a pickup'} and asked for a Rescue Relay handover.${note ? ` “${note}”` : ''}`, claim.id),
    ]);
    await safeNotify(ctx, { kind: 'HANDOVER_REQUESTED', audience: 'VOLUNTEERS', subject: `Handover needed: ${bundle?.label ?? 'a pickup'}`, message: `${claim.volunteerName} needs someone to take over ${bundle ? kindLabel(bundle.kind, bundle.fit, bundle.quantity) : 'a delivery'}. Accept it in Blanket Run.` });
    return result(ctx, op, true, 'HANDOVER_REQUESTED', 'Handover requested. Nearby available volunteers have been notified.', claim.id);
  } catch (err) {
    if (err instanceof TransactionCancelled) return result(ctx, op, false, 'CHANGED', 'This pickup changed a moment ago. Refresh and try again.', claim.id);
    throw err;
  }
}

/** First volunteer to accept wins; a second simultaneous accept is rejected by the condition. */
export async function acceptHandover(ctx: OpContext, input: { claimId: string }): Promise<OpResult> {
  const op = 'acceptHandover';
  const claim = await ctx.store.get<Claim>('Claim', input.claimId);
  if (!claim) return result(ctx, op, false, 'NOT_FOUND', 'Pickup not found.', input.claimId);
  if (claim.volunteerId === ctx.actor.id) return result(ctx, op, false, 'INVALID', 'You already hold this pickup.', claim.id);
  if (!isActiveClaim(claim) || claim.handoverStatus !== 'REQUESTED') {
    return result(ctx, op, false, 'HANDOVER_TAKEN', claim.handoverToName ? `${claim.handoverToName} already accepted this handover.` : 'This handover is no longer open.', claim.id);
  }
  const profile = await ctx.store.get<VolunteerProfile>('VolunteerProfile', ctx.actor.id);
  if (profile?.capacity && claim.quantity > profile.capacity) {
    return result(ctx, op, false, 'OVER_CAPACITY', `This bundle has ${claim.quantity} pieces, more than your capacity of ${profile.capacity}.`, claim.id);
  }
  try {
    await ctx.store.transact([
      update(ctx, 'Claim', claim.id, { handoverStatus: 'ACCEPTED', handoverToId: ctx.actor.id, handoverToName: ctx.actor.name }, {
        condition: { equals: { version: claim.version, handoverStatus: 'REQUESTED' } },
      }),
      activity(ctx, 'HANDOVER_ACCEPTED', 'INFO', `${ctx.actor.name} offered to take over ${claim.volunteerName}'s pickup. Waiting for ${claim.volunteerName} to confirm the transfer.`, claim.id),
    ]);
    return result(ctx, op, true, 'HANDOVER_ACCEPTED', `Thanks! ${claim.volunteerName} will confirm the transfer, then it's yours.`, claim.id);
  } catch (err) {
    if (err instanceof TransactionCancelled) {
      const fresh = await ctx.store.get<Claim>('Claim', claim.id);
      return result(ctx, op, false, 'HANDOVER_TAKEN', fresh?.handoverToName ? `${fresh.handoverToName} accepted this handover first.` : 'This handover changed a moment ago.', claim.id);
    }
    throw err;
  }
}

/** The original volunteer (or an administrator) confirms; the new volunteer becomes responsible. */
export async function confirmHandover(ctx: OpContext, input: { claimId: string }): Promise<OpResult> {
  const op = 'confirmHandover';
  const claim = await ctx.store.get<Claim>('Claim', input.claimId);
  if (!claim) return result(ctx, op, false, 'NOT_FOUND', 'Pickup not found.', input.claimId);
  if (!canActOnClaim(ctx, claim)) return result(ctx, op, false, 'FORBIDDEN', `Only ${claim.volunteerName} or an administrator can confirm this transfer.`, claim.id);
  if (claim.handoverStatus !== 'ACCEPTED' || !claim.handoverToId || !claim.handoverToName) return result(ctx, op, false, 'INVALID_STATE', 'Nobody has accepted this handover yet.', claim.id);
  const bundle = await ctx.store.get<Bundle>('Bundle', claim.bundleId);
  const from = claim.volunteerName;
  const to = claim.handoverToName;
  const previous = [claim.previousVolunteers, from].filter(Boolean).join(', ');
  const set: Record<string, unknown> = {
    volunteerId: claim.handoverToId,
    volunteerName: to,
    handoverStatus: null,
    handoverToId: null,
    handoverToName: null,
    handoverNote: null,
    previousVolunteers: previous,
  };
  // A fresh hold for the new volunteer if it has not been picked up yet.
  if (claim.status === 'CLAIMED') set.expiresAt = new Date((ctx.now?.() ?? new Date()).getTime() + CLAIM_HOLD_MINUTES * 60_000).toISOString();
  try {
    await ctx.store.transact([
      update(ctx, 'Claim', claim.id, set, { increment: { handoverCount: 1 }, condition: { equals: { version: claim.version, handoverStatus: 'ACCEPTED' } } }),
      update(ctx, 'Bundle', claim.bundleId, { claimedByName: to }, { condition: { equals: { activeClaimId: claim.id } } }),
      ...(bundle ? [passport(ctx, bundle, 'HANDOVER', { location: claim.status === 'PICKED_UP' ? 'On the road' : await pointName(ctx, bundle.collectionPointId), prev: from, next: to, claimId: claim.id, note: `Rescue Relay: ${from} handed over to ${to}` })] : []),
      activity(ctx, 'HANDOVER', 'SUCCESS', `Rescue Relay: ${from} handed ${bundle?.label ?? 'a pickup'} over to ${to}. The delivery continues.`, claim.id),
    ]);
    return result(ctx, op, true, 'HANDED_OVER', `${to} is now responsible for this delivery.`, claim.id);
  } catch (err) {
    if (err instanceof TransactionCancelled) return result(ctx, op, false, 'CHANGED', 'This pickup changed a moment ago. Refresh and try again.', claim.id);
    throw err;
  }
}

export async function cancelHandover(ctx: OpContext, input: { claimId: string }): Promise<OpResult> {
  const op = 'cancelHandover';
  const claim = await ctx.store.get<Claim>('Claim', input.claimId);
  if (!claim) return result(ctx, op, false, 'NOT_FOUND', 'Pickup not found.', input.claimId);
  const isAcceptor = claim.handoverToId === ctx.actor.id;
  if (!canActOnClaim(ctx, claim) && !isAcceptor) return result(ctx, op, false, 'FORBIDDEN', 'You are not part of this handover.', claim.id);
  if (!claim.handoverStatus) return result(ctx, op, true, 'NO_HANDOVER', 'No handover in progress.', claim.id);
  // An acceptor who backs out puts the request back up; the owner cancelling ends it.
  const backingOut = isAcceptor && claim.volunteerId !== ctx.actor.id;
  const set = backingOut ? { handoverStatus: 'REQUESTED', handoverToId: null, handoverToName: null } : { handoverStatus: null, handoverToId: null, handoverToName: null, handoverNote: null };
  try {
    await ctx.store.transact([
      update(ctx, 'Claim', claim.id, set, { condition: { equals: { version: claim.version } } }),
      activity(ctx, 'HANDOVER_CANCELLED', 'INFO', backingOut ? `${ctx.actor.name} can no longer take over ${claim.volunteerName}'s pickup; the request is open again.` : `${ctx.actor.name} cancelled the handover request. ${claim.volunteerName} keeps the pickup.`, claim.id),
    ]);
    return result(ctx, op, true, 'HANDOVER_CANCELLED', 'Handover cancelled.', claim.id);
  } catch (err) {
    if (err instanceof TransactionCancelled) return result(ctx, op, false, 'CHANGED', 'This pickup changed a moment ago. Refresh and try again.', claim.id);
    throw err;
  }
}

// ===========================================================================
// Volunteer profile (self-service; location only if the volunteer opts in)
// ===========================================================================

export interface UpsertProfileInput {
  availability: Availability;
  capacity: number;
  area?: string | null;
  shareLocation?: boolean | null;
  lat?: number | null;
  lng?: number | null;
}

export async function upsertProfile(ctx: OpContext, input: UpsertProfileInput): Promise<OpResult> {
  const op = 'upsertProfile';
  if (!['AVAILABLE', 'BUSY', 'OFF_DUTY'].includes(input.availability)) return result(ctx, op, false, 'INVALID', 'Unknown availability.', ctx.actor.id);
  if (!Number.isFinite(input.capacity) || input.capacity < 1 || input.capacity > 500) return result(ctx, op, false, 'INVALID', 'Capacity must be between 1 and 500 pieces.', ctx.actor.id);
  const existing = await ctx.store.get<VolunteerProfile>('VolunteerProfile', ctx.actor.id);
  const share = !!input.shareLocation;
  const coord = (v: number | null | undefined, max: number) => (typeof v === 'number' && Math.abs(v) <= max ? Math.round(v * 1000) / 1000 : null);
  const at = nowIso(ctx);
  const profile: VolunteerProfile = {
    id: ctx.actor.id,
    name: ctx.actor.name,
    availability: input.availability,
    capacity: Math.round(input.capacity),
    area: input.area?.trim().slice(0, 60) || null,
    shareLocation: share,
    // Rounded to ~100 m and dropped entirely when sharing is off.
    lat: share ? coord(input.lat, 90) : null,
    lng: share ? coord(input.lng, 180) : null,
    createdAt: existing?.createdAt ?? at,
    updatedAt: at,
    version: (existing?.version ?? 0) + 1,
  };
  try {
    await ctx.store.transact([
      { type: 'put', table: 'VolunteerProfile', item: profile as unknown as PutItem['item'], condition: existing ? { equals: { version: existing.version } } : { exists: false } },
    ]);
  } catch (err) {
    if (err instanceof TransactionCancelled) return result(ctx, op, false, 'CHANGED', 'Your profile changed in another tab. Reload and try again.', ctx.actor.id);
    throw err;
  }
  return result(ctx, op, true, 'SAVED', 'Profile saved.', ctx.actor.id, { profile });
}

// ===========================================================================
// Shelter and collection point management (administrators)
// ===========================================================================

export interface VerifyShelterInput {
  shelterId: string;
  currentBlankets: number;
  currentJackets: number;
  weeklyBlanketUse?: number | null;
  weeklyJacketUse?: number | null;
  peopleServed?: number | null;
}

export async function verifyShelterInventory(ctx: OpContext, input: VerifyShelterInput): Promise<OpResult> {
  const op = 'verifyShelterInventory';
  const denied = requireCoordinator(ctx, op);
  if (denied) return denied;
  const shelter = await ctx.store.get<Shelter>('Shelter', input.shelterId);
  if (!shelter) return result(ctx, op, false, 'NOT_FOUND', 'Shelter not found.', input.shelterId);
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100_000 ? Math.round(v) : null);
  if (n(input.currentBlankets) === null || n(input.currentJackets) === null) return result(ctx, op, false, 'INVALID', 'Counts must be whole numbers, 0 or more.', shelter.id);
  const set: Record<string, unknown> = {
    currentBlankets: n(input.currentBlankets),
    currentJackets: n(input.currentJackets),
    inventoryVerifiedAt: nowIso(ctx),
    inventoryVerifiedByName: ctx.actor.name,
  };
  if (input.weeklyBlanketUse != null) set.weeklyBlanketUse = n(input.weeklyBlanketUse);
  if (input.weeklyJacketUse != null) set.weeklyJacketUse = n(input.weeklyJacketUse);
  if (input.peopleServed != null) Object.assign(set, { peopleServed: n(input.peopleServed), peopleVerified: true });
  await ctx.store.transact([
    update(ctx, 'Shelter', shelter.id, set, { condition: { exists: true } }),
    activity(ctx, 'SHELTER_VERIFIED', 'INFO', `${ctx.actor.name} verified ${shelter.name}'s stock: ${set.currentBlankets} blankets, ${set.currentJackets} jackets.`, shelter.id),
  ]);
  return result(ctx, op, true, 'VERIFIED', `${shelter.name}'s inventory is verified. Priority scores will recalculate.`, shelter.id);
}

/**
 * A shelter received supplies from somewhere else (another organisation, a walk-in donor).
 * Adds to its stock and shrinks its open requests, which alerts any volunteer whose
 * delivery is no longer needed (the Donation Rescue Network takes over from there).
 */
export async function recordShelterReceipt(ctx: OpContext, input: { shelterId: string; kind: ItemKind; quantity: number; source?: string | null }): Promise<OpResult> {
  const op = 'recordShelterReceipt';
  const denied = requireCoordinator(ctx, op);
  if (denied) return denied;
  const shelter = await ctx.store.get<Shelter>('Shelter', input.shelterId);
  if (!shelter) return result(ctx, op, false, 'NOT_FOUND', 'Shelter not found.', input.shelterId);
  if (input.kind !== 'BLANKET' && input.kind !== 'JACKET') return result(ctx, op, false, 'INVALID', 'Unknown item.', shelter.id);
  if (!Number.isFinite(input.quantity) || input.quantity < 1 || input.quantity > 10_000) return result(ctx, op, false, 'INVALID', 'Quantity must be at least 1.', shelter.id);
  const qty = Math.round(input.quantity);
  const source = input.source?.trim().slice(0, 80) || 'another organisation';
  const field = input.kind === 'BLANKET' ? 'currentBlankets' : 'currentJackets';
  await ctx.store.transact([
    update(ctx, 'Shelter', shelter.id, {}, { increment: { [field]: qty } }),
    activity(ctx, 'SHELTER_RECEIPT', 'INFO', `${shelter.name} received ${qty} ${input.kind === 'BLANKET' ? 'blankets' : 'jackets'} from ${source}.`, shelter.id),
  ]);
  // Shrink open requests of that kind, least urgent first.
  const open = (await ctx.store.scan<ShelterNeed>('ShelterNeed'))
    .filter((n) => n.shelterId === shelter.id && n.kind === input.kind && n.status === 'OPEN')
    .sort((a, b) => URGENCY_WEIGHT[a.urgency] - URGENCY_WEIGHT[b.urgency]);
  let left = qty;
  const flagged: string[] = [];
  for (const need of open) {
    if (left <= 0) break;
    const cut = Math.min(left, need.requested - need.fulfilled);
    if (cut <= 0) continue;
    const r = await updateNeed(ctx, { needId: need.id, expectedRevision: need.revision ?? 0, requested: need.requested - cut, note: `${need.note ? `${need.note} · ` : ''}${cut} received from ${source}` });
    if (r.ok) {
      left -= cut;
      flagged.push(...((r.data as { flaggedClaims?: string[] } | undefined)?.flaggedClaims ?? []));
    }
  }
  const msg = flagged.length
    ? `Recorded. ${flagged.length} deliver${flagged.length > 1 ? 'ies are' : 'y is'} no longer needed there, so the volunteer${flagged.length > 1 ? 's were' : ' was'} sent a reroute suggestion.`
    : 'Recorded. Requests and priorities are updated.';
  return result(ctx, op, true, 'RECORDED', msg, shelter.id, { flaggedClaims: flagged });
}

export interface CreateShelterInput {
  name: string;
  address: string;
  lat: number;
  lng: number;
  contact: string;
  beds: number;
}

export async function registerShelter(ctx: OpContext, input: CreateShelterInput): Promise<OpResult> {
  const op = 'registerShelter';
  const denied = requireCoordinator(ctx, op);
  if (denied) return denied;
  const bad = validatePlace(input);
  if (bad) return result(ctx, op, false, 'INVALID', bad, null);
  const at = nowIso(ctx);
  const shelter: Shelter = {
    id: newId(ctx),
    name: input.name.trim(),
    address: input.address.trim(),
    lat: input.lat,
    lng: input.lng,
    contact: input.contact?.trim() ?? '',
    beds: Math.max(0, Math.round(input.beds || 0)),
    createdAt: at,
    updatedAt: at,
    version: 1,
  };
  await ctx.store.transact([
    { type: 'put', table: 'Shelter', item: shelter as unknown as PutItem['item'], condition: { exists: false } },
    activity(ctx, 'SHELTER_NEW', 'INFO', `${ctx.actor.name} registered a new shelter: ${shelter.name}.`, shelter.id),
  ]);
  return result(ctx, op, true, 'CREATED', `${shelter.name} registered.`, shelter.id, { shelter });
}

export interface CreatePointInput {
  name: string;
  address: string;
  neighborhood?: string | null;
  lat: number;
  lng: number;
  hours?: string | null;
  contact: string;
}

export async function registerCollectionPoint(ctx: OpContext, input: CreatePointInput): Promise<OpResult> {
  const op = 'registerCollectionPoint';
  const denied = requireCoordinator(ctx, op);
  if (denied) return denied;
  const bad = validatePlace(input);
  if (bad) return result(ctx, op, false, 'INVALID', bad, null);
  const at = nowIso(ctx);
  const point: CollectionPoint = {
    id: newId(ctx),
    name: input.name.trim(),
    address: input.address.trim(),
    neighborhood: input.neighborhood?.trim() || input.name.trim(),
    lat: input.lat,
    lng: input.lng,
    hours: input.hours?.trim() || '9am – 7pm',
    contact: input.contact?.trim() ?? '',
    status: 'OPEN',
    createdAt: at,
    updatedAt: at,
    version: 1,
  };
  await ctx.store.transact([
    { type: 'put', table: 'CollectionPoint', item: point as unknown as PutItem['item'], condition: { exists: false } },
    activity(ctx, 'POINT_NEW', 'INFO', `${ctx.actor.name} registered a new collection point: ${point.name}.`, point.id),
  ]);
  return result(ctx, op, true, 'CREATED', `${point.name} registered.`, point.id, { point });
}

function validatePlace(p: { name: string; address: string; lat: number; lng: number }): string | null {
  if (!p.name || p.name.trim().length < 3) return 'Name must be at least 3 characters.';
  if (!p.address || p.address.trim().length < 5) return 'Enter a full address.';
  if (!Number.isFinite(p.lat) || Math.abs(p.lat) > 90 || !Number.isFinite(p.lng) || Math.abs(p.lng) > 180) return 'Coordinates are out of range.';
  return null;
}

export async function setPointStatus(ctx: OpContext, input: { collectionPointId: string; status: CollectionPoint['status'] }): Promise<OpResult> {
  const op = 'setPointStatus';
  const denied = requireStockManager(ctx, op);
  if (denied) return denied;
  if (!['OPEN', 'PAUSED', 'CLOSED'].includes(input.status ?? '')) return result(ctx, op, false, 'INVALID', 'Unknown status.', input.collectionPointId);
  const point = await ctx.store.get<CollectionPoint>('CollectionPoint', input.collectionPointId);
  if (!point) return result(ctx, op, false, 'NOT_FOUND', 'Collection point not found.', input.collectionPointId);
  await ctx.store.transact([
    update(ctx, 'CollectionPoint', point.id, { status: input.status }, { condition: { exists: true } }),
    activity(ctx, 'POINT_STATUS', 'INFO', `${ctx.actor.name} set ${point.name} to ${(input.status ?? 'OPEN').toLowerCase()}.`, point.id),
  ]);
  return result(ctx, op, true, 'UPDATED', `${point.name} is now ${(input.status ?? 'OPEN').toLowerCase()}.`, point.id);
}

// ===========================================================================
// Administrator settings (scoring weights, radar thresholds) with an audit trail
// ===========================================================================

export interface UpdateSettingsInput {
  weights?: Partial<Settings['weights']> | null;
  idleDays?: number | null;
  idleMinUnits?: number | null;
  staleDays?: number | null;
  excessUnits?: number | null;
}

export async function updateSettings(ctx: OpContext, input: UpdateSettingsInput): Promise<OpResult> {
  const op = 'updateSettings';
  const denied = requireCoordinator(ctx, op);
  if (denied) return denied;
  const current = await loadSettings(ctx.store);
  const weights = { ...current.weights };
  for (const [k, v] of Object.entries(input.weights ?? {})) {
    if (!(k in weights)) continue;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100) return result(ctx, op, false, 'INVALID', `Weight "${k}" must be between 0 and 100.`, 'global');
    weights[k as keyof typeof weights] = Math.round(v);
  }
  if (Object.values(weights).reduce((t, v) => t + v, 0) <= 0) return result(ctx, op, false, 'INVALID', 'At least one weight must be above zero.', 'global');
  const num = (v: number | null | undefined, min: number, max: number, fallback: number) => (v == null ? fallback : Number.isFinite(v) && v >= min && v <= max ? Math.round(v) : NaN);
  const next: Settings = {
    ...current,
    weights,
    idleDays: num(input.idleDays, 1, 60, current.idleDays),
    idleMinUnits: num(input.idleMinUnits, 1, 500, current.idleMinUnits),
    staleDays: num(input.staleDays, 1, 60, current.staleDays),
    excessUnits: num(input.excessUnits, 5, 5000, current.excessUnits),
    updatedByName: ctx.actor.name,
    updatedAt: nowIso(ctx),
    version: current.version + 1,
  };
  if ([next.idleDays, next.idleMinUnits, next.staleDays, next.excessUnits].some((v) => Number.isNaN(v))) return result(ctx, op, false, 'INVALID', 'A threshold is out of range.', 'global');
  const diff: string[] = [];
  for (const k of Object.keys(weights) as (keyof typeof weights)[]) if (weights[k] !== current.weights[k]) diff.push(`${k} weight ${current.weights[k]} → ${weights[k]}`);
  for (const k of ['idleDays', 'idleMinUnits', 'staleDays', 'excessUnits'] as const) if (next[k] !== current[k]) diff.push(`${k} ${current[k]} → ${next[k]}`);
  try {
    await ctx.store.transact([
      { type: 'put', table: 'Setting', item: next as unknown as PutItem['item'], condition: current.version > 0 ? { equals: { version: current.version } } : { exists: false } },
      activity(ctx, 'SETTINGS', 'INFO', `${ctx.actor.name} changed settings: ${diff.join(', ') || 'no changes'}.`, 'global'),
    ]);
    return result(ctx, op, true, 'SAVED', 'Settings saved. Scores and the radar use them straight away.', 'global', { settings: next });
  } catch (err) {
    if (err instanceof TransactionCancelled) return result(ctx, op, false, 'STALE_SETTINGS', 'Another administrator changed the settings. Reload and try again.', 'global');
    throw err;
  }
}

// ===========================================================================
// Radar sweep (scheduled, or on demand): alert administrators about idle stock,
// at most once a day per bundle so nobody gets spammed.
// ===========================================================================

export async function scanIdleInventory(ctx: OpContext): Promise<OpResult> {
  const op = 'scanIdleInventory';
  const settings = await loadSettings(ctx.store);
  const [bundles, points] = await Promise.all([ctx.store.scan<Bundle>('Bundle'), ctx.store.scan<CollectionPoint>('CollectionPoint')]);
  const now = ctx.now?.() ?? new Date();
  const fresh = findIdle(bundles, points, settings, now).filter((i) => !i.bundle.idleAlertedAt || now.getTime() - new Date(i.bundle.idleAlertedAt).getTime() > 86_400_000);
  if (!fresh.length) return result(ctx, op, true, 'NOTHING_IDLE', 'No newly idle inventory.', null, { idle: 0 });
  const units = fresh.reduce((t, i) => t + i.bundle.quantity, 0);
  const tx: TxItem[] = fresh.slice(0, 40).map((i) => update(ctx, 'Bundle', i.bundle.id, { idleAlertedAt: now.toISOString() }, { condition: { equals: { status: 'AVAILABLE' } } }));
  tx.push(activity(ctx, 'IDLE_ALERT', 'WARNING', `Warmth Recovery Radar: ${fresh.length} bundle${fresh.length > 1 ? 's' : ''} (${units} pieces) have been unclaimed for ${settings.idleDays}+ days. Review the suggested matches.`, null));
  try {
    await ctx.store.transact(tx);
  } catch (err) {
    if (!(err instanceof TransactionCancelled)) throw err;
    return result(ctx, op, false, 'CHANGED', 'Stock changed during the scan; it will run again shortly.', null);
  }
  await safeNotify(ctx, {
    kind: 'IDLE_INVENTORY',
    audience: 'ADMINS',
    subject: `${units} donated pieces are sitting idle`,
    message: fresh.slice(0, 6).map((i) => `${i.bundle.label} at ${i.point.name}: ${kindLabel(i.bundle.kind, i.bundle.fit, i.bundle.quantity)}, idle ${Math.floor(i.idleDays)} days`).join('\n'),
  });
  return result(ctx, op, true, 'IDLE_FOUND', `${fresh.length} idle bundle(s) flagged for review.`, null, { idle: fresh.length, units });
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

const ALL_TABLES = ['Activity', 'Claim', 'Bundle', 'ShelterNeed', 'Shelter', 'CollectionPoint', 'BundleEvent', 'VolunteerProfile', 'Setting'] as const;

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
  push('BundleEvent', seed.events);
  push('VolunteerProfile', seed.profiles);
  push('Setting', [seed.settings]);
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
  | 'seedDemoData'
  | 'reviseBundle'
  | 'allocateBundle'
  | 'markInTransit'
  | 'proposeReroute'
  | 'requestHandover'
  | 'acceptHandover'
  | 'confirmHandover'
  | 'cancelHandover'
  | 'upsertProfile'
  | 'verifyShelterInventory'
  | 'recordShelterReceipt'
  | 'registerShelter'
  | 'registerCollectionPoint'
  | 'setPointStatus'
  | 'updateSettings'
  | 'scanIdleInventory';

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
  reviseBundle,
  allocateBundle,
  markInTransit,
  proposeReroute,
  requestHandover,
  acceptHandover,
  confirmHandover,
  cancelHandover,
  upsertProfile,
  verifyShelterInventory,
  recordShelterReceipt,
  registerShelter,
  registerCollectionPoint,
  setPointStatus,
  updateSettings,
  scanIdleInventory: (ctx) => scanIdleInventory(ctx),
};
