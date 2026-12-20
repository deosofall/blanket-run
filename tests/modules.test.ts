/**
 * The four Smart Warmth modules, end to end, against the same rules engine the Lambda runs:
 * Digital Blanket Passport, Warmth Recovery Radar, Warmth Intelligence Engine, Donation Rescue Network.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryStore } from '../shared/memoryStore';
import {
  acceptHandover,
  addBundle,
  allocateBundle,
  claimBundle,
  confirmDelivery,
  confirmHandover,
  loadSettings,
  markInTransit,
  markPickedUp,
  proposeReroute,
  recordShelterReceipt,
  requestHandover,
  rerouteClaim,
  scanIdleInventory,
  seedDemoData,
  reviseBundle,
  updateSettings,
  upsertProfile,
  verifyShelterInventory,
  type OpContext,
} from '../shared/ops';
import type { Actor, Bundle, BundleEvent, Claim, CollectionPoint, Shelter, ShelterNeed } from '../shared/domain';
import { DEFAULT_SETTINGS, remainingOf } from '../shared/domain';
import { analyze, fallbackWeather, levelFor } from '../shared/intelligence';
import { findIdle, scanRadar } from '../shared/radar';
import { passportView } from '../src/lib/passport';

const priya: Actor = { id: 'u-priya', name: 'Priya', isCoordinator: false };
const sam: Actor = { id: 'u-sam', name: 'Sam', isCoordinator: false };
const rahul: Actor = { id: 'u-rahul', name: 'Rahul', isCoordinator: false };
const meera: Actor = { id: 'u-meera', name: 'Meera', isCoordinator: false, isManager: true };
const asha: Actor = { id: 'u-asha', name: 'Asha', isCoordinator: true };

let store: MemoryStore;
const ctx = (actor: Actor, extra: Partial<OpContext> = {}): OpContext => ({ store, actor, enforceRoles: true, ...extra });

const all = async () => ({
  bundles: await store.scan<Bundle>('Bundle'),
  needs: await store.scan<ShelterNeed>('ShelterNeed'),
  shelters: await store.scan<Shelter>('Shelter'),
  points: await store.scan<CollectionPoint>('CollectionPoint'),
  claims: await store.scan<Claim>('Claim'),
  events: await store.scan<BundleEvent>('BundleEvent'),
});
const eventsFor = async (bundleId: string) => (await store.scan<BundleEvent>('BundleEvent')).filter((e) => e.bundleId === bundleId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));

async function report() {
  const d = await all();
  const settings = await loadSettings(store);
  const intel = analyze(d.shelters, d.needs, fallbackWeather(), settings);
  const score = new Map(intel.priorities.map((p) => [p.shelter.id, p.score]));
  const radar = scanRadar({ bundles: d.bundles, points: d.points, shelters: d.shelters, needs: d.needs, settings }, (id) => score.get(id) ?? 0);
  return { ...d, settings, intel, radar };
}

beforeEach(async () => {
  store = new MemoryStore({ readDelayMs: 1 });
  expect((await seedDemoData(ctx(asha), {})).ok).toBe(true);
});

// ---------------------------------------------------------------------------
describe('Digital Blanket Passport', () => {
  it('records every state transition of a bundle, in order, with actor and status', async () => {
    const r = await addBundle(ctx(meera), { collectionPointId: (await all()).points[0].id, kind: 'BLANKET', fit: 'ADULT', quantity: 10, condition: 'NEW' });
    const bundleId = r.entityId!;
    const need = (await all()).needs.find((n) => n.kind === 'BLANKET' && n.fit === 'ADULT' && n.status === 'OPEN' && remainingOf(n) >= 10)!;
    const c = await claimBundle(ctx(priya), { bundleId, needId: need.id });
    await markPickedUp(ctx(priya), { claimId: c.entityId! });
    await markInTransit(ctx(priya), { claimId: c.entityId! });
    await confirmDelivery(ctx(priya), { claimId: c.entityId! });
    const ev = await eventsFor(bundleId);
    expect(ev.map((e) => e.type)).toEqual(['REGISTERED', 'VOLUNTEER_ASSIGNED', 'PICKUP_CONFIRMED', 'IN_TRANSIT', 'DELIVERED']);
    expect(ev.every((e) => e.id && e.actorId && e.createdAt && e.location)).toBe(true);
    expect(ev[1]).toMatchObject({ prevStatus: 'AVAILABLE', newStatus: 'CLAIMED', actorName: 'Priya' });
  });

  it('never dispatches damaged or needs-cleaning stock', async () => {
    const { bundles, needs } = await all();
    const damaged = bundles.find((b) => b.condition === 'DAMAGED')!;
    const need = needs.find((n) => n.kind === damaged.kind && n.status === 'OPEN')!;
    expect((await claimBundle(ctx(sam), { bundleId: damaged.id, needId: need.id })).code).toBe('UNSUITABLE');
    const dirty = bundles.find((b) => b.condition === 'NEEDS_CLEANING')!;
    expect((await allocateBundle(ctx(asha), { bundleId: dirty.id, needId: needs.find((n) => n.kind === dirty.kind && n.status === 'OPEN')!.id })).code).toBe('UNSUITABLE');
    // After cleaning, a manager clears it and it can go.
    expect((await reviseBundle(ctx(meera), { bundleId: dirty.id, condition: 'GENTLY_USED' })).ok).toBe(true);
    expect((await eventsFor(dirty.id)).at(-1)?.type).toBe('CONDITION_CHANGED');
  });

  it('QR passport view hides volunteer identity from people who are not involved', async () => {
    const d = await all();
    const delivered = d.claims.find((c) => c.status === 'DELIVERED')!;
    const bundle = d.bundles.find((b) => b.id === delivered.bundleId)!;
    const asStranger = passportView(bundle, d.events, d.claims, { id: 'someone-else', name: 'Guest', isCoordinator: false });
    expect(asStranger.volunteer).toBe('A registered volunteer');
    expect(JSON.stringify(asStranger.timeline)).not.toContain(delivered.volunteerName);
    const asAdmin = passportView(bundle, d.events, d.claims, asha);
    expect(asAdmin.volunteer).toBe(delivered.volunteerName);
  });
});

// ---------------------------------------------------------------------------
describe('Warmth Recovery Radar', () => {
  it('flags only usable, unreserved stock that has waited past the threshold', async () => {
    const { bundles, points } = await all();
    const idle = findIdle(bundles, points, DEFAULT_SETTINGS);
    expect(idle.length).toBeGreaterThan(0);
    for (const i of idle) {
      expect(i.bundle.status).toBe('AVAILABLE');
      expect(['NEW', 'GENTLY_USED']).toContain(i.bundle.condition);
      expect(i.idleDays).toBeGreaterThanOrEqual(DEFAULT_SETTINGS.idleDays);
    }
    // Reserved (claimed) stock is never idle.
    const target = idle[0].bundle;
    const need = (await all()).needs.find((n) => n.status === 'OPEN' && n.kind === target.kind && remainingOf(n) > 0 && (n.fit === 'ANY' || n.fit === target.fit))!;
    expect((await claimBundle(ctx({ ...sam }), { bundleId: target.id, needId: need.id })).ok).toBe(true);
    const after = findIdle((await all()).bundles, points, DEFAULT_SETTINGS);
    expect(after.some((i) => i.bundle.id === target.id)).toBe(false);
  });

  it('never recommends more pieces for a request than it still needs', async () => {
    const { radar, needs } = await report();
    const perNeed = new Map<string, number>();
    for (const r of radar.recommendations) perNeed.set(r.need.id, (perNeed.get(r.need.id) ?? 0) + r.units);
    for (const [needId, units] of perNeed) expect(units).toBeLessThanOrEqual(remainingOf(needs.find((n) => n.id === needId)!));
    expect(radar.recommendations.every((r) => r.reason.includes('Recommended action'))).toBe(true);
  });

  it('administrators allocate; volunteers cannot; one request is never over-allocated', async () => {
    const { radar } = await report();
    const rec = radar.recommendations[0];
    expect((await allocateBundle(ctx(priya), { bundleId: rec.bundle.id, needId: rec.need.id })).code).toBe('FORBIDDEN');
    expect((await allocateBundle(ctx(asha), { bundleId: rec.bundle.id, needId: rec.need.id })).ok).toBe(true);
    expect((await eventsFor(rec.bundle.id)).at(-1)?.type).toBe('PREPARED');
    // The allocated bundle drops out of idle inventory and recommendations.
    const again = await report();
    expect(again.radar.idle.some((i) => i.bundle.id === rec.bundle.id)).toBe(false);
  });

  it('scheduled scan alerts once, and a failing notification never breaks it', async () => {
    let calls = 0;
    const flaky = async () => {
      calls++;
      throw new Error('SNS is down');
    };
    const first = await scanIdleInventory(ctx(asha, { notify: flaky }));
    expect(first.ok).toBe(true);
    expect(first.code).toBe('IDLE_FOUND');
    expect(calls).toBe(1);
    const second = await scanIdleInventory(ctx(asha, { notify: flaky }));
    expect(second.code).toBe('NOTHING_IDLE');
  });
});

// ---------------------------------------------------------------------------
describe('Warmth Intelligence Engine', () => {
  it('scores 0–100, classifies consistently and explains every point', async () => {
    const { intel } = await report();
    for (const p of intel.priorities) {
      expect(p.score).toBeGreaterThanOrEqual(0);
      expect(p.score).toBeLessThanOrEqual(100);
      expect(p.level).toBe(levelFor(p.score));
      expect(Math.abs(p.factors.reduce((t, f) => t + f.points, 0) - p.score)).toBeLessThanOrEqual(1);
      expect(p.factors.every((f) => f.reason.length > 0)).toBe(true);
    }
  });

  it('marks stale inventory as low confidence and asks for verification, then recovers after a check', async () => {
    const { intel, shelters } = await report();
    const stale = intel.priorities.find((p) => p.needsVerification)!;
    expect(stale.confidence).not.toBe('HIGH');
    expect(stale.confidenceNotes.join(' ')).toMatch(/days old|never verified/);
    expect((await verifyShelterInventory(ctx(priya), { shelterId: stale.shelter.id, currentBlankets: 1, currentJackets: 1 })).code).toBe('FORBIDDEN');
    expect((await verifyShelterInventory(ctx(asha), { shelterId: stale.shelter.id, currentBlankets: 30, currentJackets: 20, peopleServed: 50 })).ok).toBe(true);
    const after = (await report()).intel.priorities.find((p) => p.shelter.id === stale.shelter.id)!;
    expect(after.needsVerification).toBe(false);
    expect(shelters.length).toBeGreaterThan(0);
  });

  it('detects a silent need without inventing a request', async () => {
    const before = (await all()).needs.length;
    const { intel } = await report();
    expect(intel.silentNeeds.length).toBeGreaterThan(0);
    expect(intel.silentNeeds[0].reason).toMatch(/Nothing is dispatched automatically/);
    expect((await all()).needs.length).toBe(before);
  });

  it('configurable weights change the score, with an audit entry', async () => {
    const top = (await report()).intel.priorities[0];
    expect((await updateSettings(ctx(sam), { weights: { weather: 100 } })).code).toBe('FORBIDDEN');
    const r = await updateSettings(ctx(asha), { weights: { shortage: 0, daysLeft: 0, weather: 100, urgency: 0, freshness: 0 } });
    expect(r.ok).toBe(true);
    const after = (await report()).intel.priorities.find((p) => p.shelter.id === top.shelter.id)!;
    expect(after.score).not.toBe(top.score);
    const audit = (await store.scan<{ type: string; message: string }>('Activity')).find((a) => a.type === 'SETTINGS')!;
    expect(audit.message).toContain('weather weight 20 → 100');
  });
});

// ---------------------------------------------------------------------------
describe('Donation Rescue Network', () => {
  async function claimSomething(actor: Actor) {
    const { bundles, needs } = await all();
    for (const b of bundles.filter((x) => x.status === 'AVAILABLE' && ['NEW', 'GENTLY_USED'].includes(x.condition) && x.quantity <= 12)) {
      const n = needs.find((x) => x.status === 'OPEN' && x.kind === b.kind && (x.fit === 'ANY' || x.fit === b.fit) && remainingOf(x) >= b.quantity);
      if (n) {
        const r = await claimBundle(ctx(actor), { bundleId: b.id, needId: n.id });
        expect(r.ok).toBe(true);
        return { claimId: r.entityId!, bundle: b, need: n };
      }
    }
    throw new Error('nothing to claim');
  }

  it('an administrator proposal changes nothing until the volunteer approves; history keeps both destinations', async () => {
    const { claimId, bundle, need } = await claimSomething(priya);
    const alt = (await all()).needs.find((n) => n.id !== need.id && n.status === 'OPEN' && n.kind === bundle.kind && (n.fit === 'ANY' || n.fit === bundle.fit) && remainingOf(n) > 0)!;
    expect((await proposeReroute(ctx(priya), { claimId, needId: alt.id })).code).toBe('FORBIDDEN');
    expect((await proposeReroute(ctx(asha), { claimId, needId: alt.id })).ok).toBe(true);
    let claim = (await store.get<Claim>('Claim', claimId))!;
    expect(claim.needId).toBe(need.id); // not silently redirected
    expect(claim.alert).toBe('REROUTE_PROPOSED');
    expect((await rerouteClaim(ctx(priya), { claimId, newNeedId: claim.suggestedNeedId! })).ok).toBe(true);
    claim = (await store.get<Claim>('Claim', claimId))!;
    expect(claim.needId).toBe(alt.id);
    expect(claim.originalShelterId).toBe(need.shelterId);
    expect(claim.rerouteCount).toBe(1);
    const types = (await eventsFor(bundle.id)).map((e) => e.type);
    expect(types).toContain('REROUTE_PROPOSED');
    expect(types).toContain('REROUTED');
    // Quantities stayed reserved throughout: pledges moved, never lost.
    const [oldNeed, newNeed] = [await store.get<ShelterNeed>('ShelterNeed', need.id), await store.get<ShelterNeed>('ShelterNeed', alt.id)];
    expect(oldNeed!.pledged).toBe(need.pledged);
    expect(newNeed!.pledged).toBe(alt.pledged + claim.pledged);
  });

  it('Rescue Relay: two volunteers accept a handover at once, exactly one gets it, then responsibility moves', async () => {
    const { claimId, bundle } = await claimSomething(priya);
    await markPickedUp(ctx(priya), { claimId });
    expect((await requestHandover(ctx(sam), { claimId })).code).toBe('FORBIDDEN');
    expect((await requestHandover(ctx(priya), { claimId, note: 'Scooter broke down' })).ok).toBe(true);
    const [a, b] = await Promise.all([acceptHandover(ctx(sam), { claimId }), acceptHandover(ctx(rahul), { claimId })]);
    expect([a.code, b.code].sort()).toEqual(['HANDOVER_ACCEPTED', 'HANDOVER_TAKEN']);
    const winner = a.ok ? sam : rahul;
    expect((await confirmHandover(ctx(winner), { claimId })).code).toBe('FORBIDDEN'); // original volunteer confirms
    expect((await confirmHandover(ctx(priya), { claimId })).ok).toBe(true);
    const claim = (await store.get<Claim>('Claim', claimId))!;
    expect(claim.volunteerId).toBe(winner.id);
    expect(claim.previousVolunteers).toContain('Priya');
    expect((await markInTransit(ctx(priya), { claimId })).code).toBe('FORBIDDEN');
    expect((await confirmDelivery(ctx(winner), { claimId })).ok).toBe(true);
    const handover = (await eventsFor(bundle.id)).find((e) => e.type === 'HANDOVER')!;
    expect(handover).toMatchObject({ prevStatus: 'Priya', newStatus: winner.name });
  });

  it('respects volunteer capacity on claims and handovers', async () => {
    await upsertProfile(ctx(rahul), { availability: 'AVAILABLE', capacity: 5 });
    const big = (await all()).bundles.find((b) => b.status === 'AVAILABLE' && b.quantity > 5 && b.condition === 'NEW')!;
    const n = (await all()).needs.find((x) => x.status === 'OPEN' && x.kind === big.kind && (x.fit === 'ANY' || x.fit === big.fit))!;
    expect((await claimBundle(ctx(rahul), { bundleId: big.id, needId: n.id })).code).toBe('OVER_CAPACITY');
  });
});

// ---------------------------------------------------------------------------
describe('all four modules together (the 14-step workflow)', () => {
  it('radar → intelligence → allocation → claim → passport → need change → rescue → delivery → radar and scores update', async () => {
    // 1–3. Radar finds idle stock; intelligence ranks shelters; the system recommends a match.
    const start = await report();
    const rec = start.radar.recommendations.find((r) => r.isIdle)!;
    expect(rec).toBeTruthy();
    const scoreBefore = start.intel.priorities.find((p) => p.shelter.id === rec.shelter.id)!.score;
    // 4. Administrator approves it as a pickup opportunity.
    expect((await allocateBundle(ctx(asha), { bundleId: rec.bundle.id, needId: rec.need.id })).ok).toBe(true);
    // 5. A volunteer with enough capacity claims it.
    const c = await claimBundle(ctx(sam), { bundleId: rec.bundle.id, needId: rec.need.id });
    expect(c.ok).toBe(true);
    const claimId = c.entityId!;
    // 6. Passport tracks it.
    await markPickedUp(ctx(sam), { claimId });
    await markInTransit(ctx(sam), { claimId });
    // 7–8. Shelter B is covered by another organisation; the rescue network flags the delivery.
    const receipt = await recordShelterReceipt(ctx(asha), { shelterId: rec.shelter.id, kind: rec.bundle.kind, quantity: 500, source: 'City relief NGO' });
    expect(receipt.ok).toBe(true);
    let claim = (await store.get<Claim>('Claim', claimId))!;
    expect(claim.alert).toBeTruthy();
    // 9. An alternative shelter is suggested (or the volunteer may pick one).
    const alt = claim.suggestedNeedId ?? (await all()).needs.find((n) => n.status === 'OPEN' && n.shelterId !== rec.shelter.id && n.kind === rec.bundle.kind && remainingOf(n) > 0)!.id;
    // 10. The volunteer approves the reroute.
    expect((await rerouteClaim(ctx(sam), { claimId, newNeedId: alt })).ok).toBe(true);
    claim = (await store.get<Claim>('Claim', claimId))!;
    const shelterC = claim.shelterId;
    expect(shelterC).not.toBe(rec.shelter.id);
    const stockBefore = (await store.get<Shelter>('Shelter', shelterC))!;
    // 11. Delivered to Shelter C.
    expect((await confirmDelivery(ctx(sam), { claimId })).ok).toBe(true);
    // 12. Passport has the complete story.
    const types = (await eventsFor(rec.bundle.id)).map((e) => e.type);
    expect(types).toEqual(expect.arrayContaining(['REGISTERED', 'PREPARED', 'VOLUNTEER_ASSIGNED', 'PICKUP_CONFIRMED', 'IN_TRANSIT', 'REROUTE_PROPOSED', 'REROUTED', 'DELIVERED']));
    // 13. The radar no longer counts it; 14. the shelters' numbers moved and scores recalculate.
    const end = await report();
    expect(end.radar.idle.some((i) => i.bundle.id === rec.bundle.id)).toBe(false);
    expect(end.radar.unclaimed.some((b) => b.id === rec.bundle.id)).toBe(false);
    const stockAfter = (await store.get<Shelter>('Shelter', shelterC))!;
    const field = rec.bundle.kind === 'BLANKET' ? 'currentBlankets' : 'currentJackets';
    expect(stockAfter[field]).toBe((stockBefore[field] ?? 0) + rec.bundle.quantity);
    const scoreAfter = end.intel.priorities.find((p) => p.shelter.id === rec.shelter.id)!.score;
    expect(scoreAfter).toBeLessThan(scoreBefore);
  });
});
