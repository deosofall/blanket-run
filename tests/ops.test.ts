import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryStore } from '../shared/memoryStore';
import {
  addBundle,
  claimBundle,
  confirmDelivery,
  expireStaleClaims,
  markPickedUp,
  releaseClaim,
  rerouteClaim,
  seedDemoData,
  updateNeed,
  type OpContext,
} from '../shared/ops';
import type { Actor, Bundle, Claim, ShelterNeed } from '../shared/domain';
import { bundleMatchesNeed, remainingOf } from '../shared/domain';

const priya: Actor = { id: 'u-priya', name: 'Priya', isCoordinator: false };
const sam: Actor = { id: 'u-sam', name: 'Sam', isCoordinator: false };
const coord: Actor = { id: 'u-coord', name: 'Coordinator Asha', isCoordinator: true };
const meera: Actor = { id: 'u-meera', name: 'Meera', isCoordinator: false, isManager: true };

let store: MemoryStore;
const ctx = (actor: Actor, extra: Partial<OpContext> = {}): OpContext => ({ store, actor, enforceRoles: true, ...extra });

async function bundles() {
  return (await store.scan<Bundle>('Bundle')).filter((b) => b.status === 'AVAILABLE');
}
/** Claims made during the test (the seed also contains yesterday's delivered runs). */
async function newClaims() {
  return (await store.scan<Claim>('Claim')).filter((c) => c.status !== 'DELIVERED' || !c.volunteerId.startsWith('demo-'));
}
async function needs() {
  return store.scan<ShelterNeed>('ShelterNeed');
}
async function firstMatch() {
  const bs = await bundles();
  const ns = await needs();
  for (const b of bs) {
    const n = ns.find((x) => bundleMatchesNeed(b, x) && remainingOf(x) >= b.quantity);
    if (n) return { bundle: b, need: n };
  }
  throw new Error('no match in seed');
}

beforeEach(async () => {
  // A small read delay makes both volunteers read before either writes: a genuine race.
  store = new MemoryStore({ readDelayMs: 2 });
  const r = await seedDemoData(ctx(coord), {});
  expect(r.ok).toBe(true);
});

describe('two volunteers claim the same bundle', () => {
  it('exactly one wins, the other gets BUNDLE_TAKEN, and the need is pledged once', async () => {
    const { bundle, need } = await firstMatch();
    const [a, b] = await Promise.all([
      claimBundle(ctx(priya), { bundleId: bundle.id, needId: need.id }),
      claimBundle(ctx(sam), { bundleId: bundle.id, needId: need.id }),
    ]);
    const outcomes = [a, b].map((r) => r.code).sort();
    expect(outcomes).toEqual(['BUNDLE_TAKEN', 'CLAIMED']);

    const freshNeed = (await store.get<ShelterNeed>('ShelterNeed', need.id))!;
    expect(freshNeed.pledged).toBe(bundle.quantity);
    const claims = await newClaims();
    expect(claims).toHaveLength(1);
    const activity = await store.scan<{ type: string }>('Activity');
    expect(activity.some((x) => x.type === 'CONFLICT')).toBe(true);
  });

  it('ten volunteers racing still produce one claim', async () => {
    const { bundle, need } = await firstMatch();
    const crowd = Array.from({ length: 10 }, (_, i) => ({ id: `u${i}`, name: `V${i}`, isCoordinator: false }));
    const results = await Promise.all(crowd.map((a) => claimBundle(ctx(a), { bundleId: bundle.id, needId: need.id })));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect((await newClaims()).length).toBe(1);
  });

  it('a double-tap with the same requestId is idempotent', async () => {
    const { bundle, need } = await firstMatch();
    const requestId = 'req-1';
    const [a, b] = await Promise.all([
      claimBundle(ctx(priya), { bundleId: bundle.id, needId: need.id, requestId }),
      claimBundle(ctx(priya), { bundleId: bundle.id, needId: need.id, requestId }),
    ]);
    expect(a.ok && b.ok).toBe(true);
    expect((await newClaims()).length).toBe(1);
  });

  it('two different bundles racing for the last units of one need never over-pledge', async () => {
    const ns = await needs();
    const bs = await bundles();
    // find a need with at least two matching bundles
    const need = ns.find((n) => bs.filter((b) => bundleMatchesNeed(b, n)).length >= 2)!;
    const [b1, b2] = bs.filter((b) => bundleMatchesNeed(b, need));
    // shrink the request so only one bundle fits fully
    await updateNeed(ctx(coord), { needId: need.id, expectedRevision: 0, requested: b1.quantity });
    await Promise.all([
      claimBundle(ctx(priya), { bundleId: b1.id, needId: need.id }),
      claimBundle(ctx(sam), { bundleId: b2.id, needId: need.id }),
    ]);
    const fresh = (await store.get<ShelterNeed>('ShelterNeed', need.id))!;
    expect(fresh.pledged).toBeLessThanOrEqual(fresh.requested);
  });
});

describe("a shelter's need changes mid-route", () => {
  it('flags the in-flight claim with a reroute suggestion, and reroute moves the pledge', async () => {
    const { bundle, need } = await firstMatch();
    const claim = await claimBundle(ctx(priya), { bundleId: bundle.id, needId: need.id });
    await markPickedUp(ctx(priya), { claimId: claim.entityId! });

    const upd = await updateNeed(ctx(coord), { needId: need.id, expectedRevision: 0, requested: 0 });
    expect(upd.ok).toBe(true);
    const flagged = (await store.get<Claim>('Claim', claim.entityId!))!;
    expect(flagged.alert).toBe('NEED_REDUCED');

    if (flagged.suggestedNeedId) {
      const r = await rerouteClaim(ctx(priya), { claimId: flagged.id, newNeedId: flagged.suggestedNeedId });
      expect(r.ok).toBe(true);
      const oldNeed = (await store.get<ShelterNeed>('ShelterNeed', need.id))!;
      const newNeed = (await store.get<ShelterNeed>('ShelterNeed', flagged.suggestedNeedId))!;
      expect(oldNeed.pledged).toBe(0);
      expect(newNeed.pledged).toBeGreaterThan(0);
    }
  });

  it('two coordinators editing the same need: the second gets STALE_NEED', async () => {
    const { need } = await firstMatch();
    const first = await updateNeed(ctx(coord), { needId: need.id, expectedRevision: 0, requested: need.requested + 5 });
    const second = await updateNeed(ctx({ ...coord, name: 'Coordinator Ravi' }), { needId: need.id, expectedRevision: 0, requested: 1 });
    expect(first.ok).toBe(true);
    expect(second.code).toBe('STALE_NEED');
  });

  it('volunteers cannot edit needs when roles are enforced', async () => {
    const { need } = await firstMatch();
    const r = await updateNeed(ctx(priya), { needId: need.id, expectedRevision: 0, requested: 1 });
    expect(r.code).toBe('FORBIDDEN');
  });
});

describe('lifecycle', () => {
  it('claim → pickup → deliver updates fulfilled and bundle status', async () => {
    const { bundle, need } = await firstMatch();
    const c = await claimBundle(ctx(priya), { bundleId: bundle.id, needId: need.id });
    await markPickedUp(ctx(priya), { claimId: c.entityId! });
    const d = await confirmDelivery(ctx(priya), { claimId: c.entityId! });
    expect(d.ok).toBe(true);
    const n = (await store.get<ShelterNeed>('ShelterNeed', need.id))!;
    expect(n.fulfilled).toBe(bundle.quantity);
    expect(n.pledged).toBe(0);
    expect((await store.get<Bundle>('Bundle', bundle.id))!.status).toBe('DELIVERED');
  });

  it('release returns the bundle and the pledge', async () => {
    const { bundle, need } = await firstMatch();
    const c = await claimBundle(ctx(priya), { bundleId: bundle.id, needId: need.id });
    const blocked = await releaseClaim(ctx(sam), { claimId: c.entityId! });
    expect(blocked.code).toBe('FORBIDDEN');
    const r = await releaseClaim(ctx(priya), { claimId: c.entityId! });
    expect(r.ok).toBe(true);
    expect((await store.get<Bundle>('Bundle', bundle.id))!.status).toBe('AVAILABLE');
    expect((await store.get<ShelterNeed>('ShelterNeed', need.id))!.pledged).toBe(0);
  });

  it('stale holds expire back into stock', async () => {
    const { bundle, need } = await firstMatch();
    await claimBundle(ctx(priya), { bundleId: bundle.id, needId: need.id });
    const later = () => new Date(Date.now() + 3 * 60 * 60_000);
    const { expired } = await expireStaleClaims(ctx({ id: 'system', name: 'Expiry sweeper', isCoordinator: true }, { now: later }));
    expect(expired).toBe(1);
    expect((await store.get<Bundle>('Bundle', bundle.id))!.status).toBe('AVAILABLE');
  });

  it('only managers and administrators can log stock', async () => {
    const [point] = await store.scan<{ id: string }>('CollectionPoint');
    const input = { collectionPointId: point.id, kind: 'BLANKET' as const, fit: 'ADULT' as const, quantity: 8, condition: 'NEW' as const };
    const before = (await bundles()).length;
    expect((await addBundle(ctx(priya), input)).code).toBe('FORBIDDEN');
    expect((await addBundle(ctx(meera), input)).ok).toBe(true);
    expect((await addBundle(ctx(coord), input)).ok).toBe(true);
    expect((await bundles()).length).toBe(before + 2);
  });
});
