/**
 * Demo city: a winter night in Delhi. Names are illustrative, coordinates approximate.
 * Used by `seedDemoData` (cloud) and by Demo Mode (browser).
 *
 * EVERY row created here carries `isDemo: true`, so the impact dashboard can keep
 * demonstration data apart from results recorded by real use.
 */
import type {
  Activity,
  Bundle,
  BundleEvent,
  BundleEventType,
  Claim,
  CollectionPoint,
  Condition,
  Fit,
  ItemKind,
  Settings,
  Shelter,
  ShelterNeed,
  Urgency,
  VolunteerProfile,
} from './domain';
import { DEFAULT_SETTINGS } from './domain';

export interface Seed {
  collectionPoints: CollectionPoint[];
  shelters: Shelter[];
  bundles: Bundle[];
  needs: ShelterNeed[];
  claims: Claim[];
  activity: Activity[];
  events: BundleEvent[];
  profiles: VolunteerProfile[];
  settings: Settings;
}

export function buildSeed(now: Date, id: () => string): Seed {
  const t = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60_000).toISOString();
  const base = (minutesAgo: number) => ({ createdAt: t(minutesAgo), updatedAt: t(minutesAgo), version: 1, isDemo: true });
  const DAY = 24 * 60;

  const points: CollectionPoint[] = [
    { id: id(), name: 'Lajpat Nagar Community Centre', neighborhood: 'Lajpat Nagar', address: 'Central Market Rd, Lajpat Nagar II', lat: 28.5677, lng: 77.2433, hours: '9am – 9pm', contact: 'Meera · 98100 00001', status: 'OPEN', ...base(9 * DAY) },
    { id: id(), name: 'Karol Bagh Youth Club', neighborhood: 'Karol Bagh', address: 'Ajmal Khan Rd, Karol Bagh', lat: 28.6519, lng: 77.1909, hours: '10am – 8pm', contact: 'Arjun · 98100 00002', status: 'OPEN', ...base(9 * DAY) },
    { id: id(), name: 'Dwarka Sector 10 RWA Hall', neighborhood: 'Dwarka', address: 'Pocket 2, Sector 10, Dwarka', lat: 28.581, lng: 77.057, hours: '8am – 10pm', contact: 'Farah · 98100 00003', status: 'OPEN', ...base(9 * DAY) },
    { id: id(), name: 'Mayur Vihar Ph-1 Library', neighborhood: 'Mayur Vihar', address: 'Pocket 4, Mayur Vihar Phase 1', lat: 28.604, lng: 77.294, hours: '9am – 7pm', contact: 'Kabir · 98100 00004', status: 'OPEN', ...base(9 * DAY) },
    { id: id(), name: 'North Campus Donation Booth', neighborhood: 'Civil Lines', address: 'Chhatra Marg, near Arts Faculty', lat: 28.688, lng: 77.21, hours: '11am – 6pm', contact: 'Student union desk', status: 'OPEN', ...base(9 * DAY) },
  ];

  // Shelter stock and weekly consumption, as last verified (some reports are deliberately stale).
  const shelter = (
    name: string,
    address: string,
    lat: number,
    lng: number,
    contact: string,
    beds: number,
    stock: { b: number; j: number; wb: number; wj: number; people: number; verified: boolean; daysAgo: number },
  ): Shelter => ({
    id: id(),
    name,
    address,
    lat,
    lng,
    contact,
    beds,
    currentBlankets: stock.b,
    currentJackets: stock.j,
    weeklyBlanketUse: stock.wb,
    weeklyJacketUse: stock.wj,
    peopleServed: stock.people,
    peopleVerified: stock.verified,
    inventoryVerifiedAt: t(stock.daysAgo * DAY),
    inventoryVerifiedByName: 'Shelter desk',
    ...base(9 * DAY),
  });

  const shelters: Shelter[] = [
    shelter('Yamuna Pushta Night Shelter', 'Yamuna Pushta, near Old Iron Bridge', 28.656, 77.244, 'Caretaker · 98110 00011', 180, { b: 25, j: 30, wb: 70, wj: 25, people: 172, verified: true, daysAgo: 1 }),
    shelter('Sarai Kale Khan Winter Shelter', 'Near ISBT Sarai Kale Khan', 28.589, 77.256, 'Caretaker · 98110 00012', 120, { b: 40, j: 30, wb: 45, wj: 10, people: 110, verified: true, daysAgo: 2 }),
    shelter('Kashmere Gate Bus Terminal Shelter', 'Lothian Rd, Kashmere Gate', 28.6675, 77.228, 'Caretaker · 98110 00013', 90, { b: 30, j: 12, wb: 25, wj: 18, people: 84, verified: false, daysAgo: 6 }),
    shelter('Nizamuddin Family Shelter', 'Mathura Rd, Nizamuddin East', 28.59, 77.242, 'Caretaker · 98110 00014', 60, { b: 10, j: 4, wb: 14, wj: 12, people: 58, verified: true, daysAgo: 1 }),
    shelter("Rohini Women & Children's Shelter", 'Sector 3, Rohini', 28.7, 77.115, 'Warden · 98110 00015', 45, { b: 22, j: 5, wb: 10, wj: 8, people: 41, verified: false, daysAgo: 9 }),
    shelter('Hospital Attendants Shelter, Ansari Nagar', 'Ring Rd, Ansari Nagar', 28.5672, 77.21, 'Desk · 98110 00016', 150, { b: 35, j: 6, wb: 40, wj: 14, people: 140, verified: false, daysAgo: 8 }),
  ];

  const [lajpat, karol, dwarka, mayur, campus] = points;
  const [pushta, skk, kgate, nizam, rohini, hospital] = shelters;

  const events: BundleEvent[] = [];
  const event = (b: Bundle, type: BundleEventType, minutesAgo: number, actorName: string, location: string, prev: string | null, next: string | null, note?: string, claimId?: string) => {
    events.push({
      id: id(),
      bundleId: b.id,
      bundleLabel: b.label,
      collectionPointId: b.collectionPointId,
      claimId: claimId ?? null,
      type,
      actorId: 'demo-seed',
      actorName,
      location,
      prevStatus: prev,
      newStatus: next,
      note: note ?? null,
      createdAt: t(minutesAgo),
      updatedAt: t(minutesAgo),
      isDemo: true,
    });
  };
  const deskName = (cp: CollectionPoint) => cp.contact.split('·')[0].trim();

  let seq = 0;
  const bundle = (cp: CollectionPoint, kind: ItemKind, fit: Fit, quantity: number, condition: Condition, notes?: string, ageMinutes?: number, sizes?: string): Bundle => {
    seq++;
    const prefix = kind === 'BLANKET' ? 'BL' : 'JK';
    const age = ageMinutes ?? 500 - seq * 10;
    const b: Bundle = {
      id: id(),
      collectionPointId: cp.id,
      label: `${prefix}-${String(100 + seq)}`,
      kind,
      fit,
      quantity,
      condition,
      notes: notes ?? null,
      sizes: sizes ?? null,
      status: 'AVAILABLE',
      activeClaimId: null,
      claimedByName: null,
      ...base(age),
    };
    event(b, 'REGISTERED', age, deskName(cp), cp.name, null, 'AVAILABLE', `${quantity} pieces, ${condition.toLowerCase().replace('_', ' ')}`);
    return b;
  };

  const bundles: Bundle[] = [
    bundle(lajpat, 'BLANKET', 'ADULT', 12, 'NEW', 'Fleece, sealed bags'),
    bundle(lajpat, 'BLANKET', 'ADULT', 8, 'GENTLY_USED'),
    bundle(lajpat, 'JACKET', 'ADULT', 10, 'GENTLY_USED', 'Mostly M and L', undefined, 'M:6 L:4'),
    bundle(lajpat, 'JACKET', 'CHILD', 6, 'NEW', 'Ages 4–10', undefined, '4-6y:3 8-10y:3'),
    bundle(karol, 'BLANKET', 'ADULT', 15, 'GENTLY_USED', 'Woollen'),
    bundle(karol, 'JACKET', 'ADULT', 7, 'GENTLY_USED', 'Washed, usable', undefined, 'L:4 XL:3'),
    bundle(karol, 'JACKET', 'ADULT', 9, 'GENTLY_USED', undefined, undefined, 'S:3 M:3 L:3'),
    bundle(dwarka, 'BLANKET', 'ADULT', 20, 'NEW', 'Corporate donation', 6 * DAY),
    bundle(dwarka, 'BLANKET', 'CHILD', 10, 'NEW', 'Cot-size'),
    bundle(dwarka, 'JACKET', 'CHILD', 8, 'GENTLY_USED', undefined, undefined, '6-8y:4 10-12y:4'),
    bundle(mayur, 'BLANKET', 'ADULT', 6, 'GENTLY_USED'),
    bundle(mayur, 'JACKET', 'ADULT', 12, 'NEW', 'Puffer jackets, XL', undefined, 'XL:12'),
    bundle(mayur, 'BLANKET', 'ADULT', 10, 'GENTLY_USED', 'Older but warm', 4 * DAY),
    bundle(campus, 'JACKET', 'ADULT', 14, 'GENTLY_USED', 'Hostel drive', 5 * DAY, 'M:5 L:6 XL:3'),
    bundle(campus, 'BLANKET', 'ADULT', 9, 'GENTLY_USED', 'Hostel drive'),
    bundle(campus, 'JACKET', 'CHILD', 5, 'GENTLY_USED', undefined, undefined, '8-10y:5'),
    // Long-idle stock for the Warmth Recovery Radar, and items that must not be dispatched.
    bundle(dwarka, 'BLANKET', 'ADULT', 40, 'NEW', 'Corporate pallet, 2 cartons', 5 * DAY),
    bundle(karol, 'BLANKET', 'ADULT', 6, 'DAMAGED', 'Smoke damage; set aside', 3 * DAY),
    bundle(mayur, 'JACKET', 'ADULT', 8, 'NEEDS_CLEANING', 'Muddy; at the laundry', 2 * DAY, 'M:4 L:4'),
  ];
  // A few manager checks, so passports show more than one entry.
  for (const b of bundles.slice(0, 4)) event(b, 'VERIFIED', 200, 'Meera', lajpat.name, b.condition, b.condition, 'Count and condition checked');
  event(bundles[17], 'CONDITION_CHANGED', 3 * DAY - 30, 'Arjun', karol.name, 'GENTLY_USED', 'DAMAGED', 'Smoke damage found during sorting');

  const need = (s: Shelter, kind: ItemKind, fit: Fit, requested: number, urgency: Urgency, note: string, minutesAgo: number): ShelterNeed => ({
    id: id(),
    shelterId: s.id,
    kind,
    fit,
    requested,
    pledged: 0,
    fulfilled: 0,
    urgency,
    status: 'OPEN',
    note,
    updatedByName: 'Shelter desk',
    revision: 0,
    ...base(minutesAgo),
  });

  const needs: ShelterNeed[] = [
    need(pushta, 'BLANKET', 'ADULT', 40, 'CRITICAL', 'Temperature forecast 4°C tonight', 120),
    need(pushta, 'JACKET', 'ADULT', 20, 'HIGH', 'Men, sizes L–XL', 115),
    need(skk, 'BLANKET', 'ANY', 25, 'HIGH', 'New arrivals from the bus terminal', 95),
    need(kgate, 'JACKET', 'ADULT', 15, 'MEDIUM', 'Night-shift workers', 80),
    need(kgate, 'BLANKET', 'ADULT', 10, 'MEDIUM', '', 78),
    need(nizam, 'JACKET', 'CHILD', 12, 'CRITICAL', '9 families with small kids', 60),
    need(nizam, 'BLANKET', 'CHILD', 10, 'HIGH', 'Cot-size preferred', 58),
    need(rohini, 'JACKET', 'CHILD', 8, 'HIGH', 'Ages 3–12', 45),
    need(rohini, 'BLANKET', 'ADULT', 15, 'MEDIUM', '', 44),
    need(hospital, 'BLANKET', 'ADULT', 30, 'HIGH', 'Attendants sleeping outdoors', 30),
  ];

  // ---- Yesterday's runs: delivered and filled, so the impact page and passports start with a story.
  const history: { s: Shelter; cp: CollectionPoint; kind: ItemKind; fit: Fit; qty: number; who: [string, string]; hoursAgo: number; rerouted?: Shelter; handoverFrom?: string }[] = [
    { s: kgate, cp: karol, kind: 'BLANKET', fit: 'ADULT', qty: 12, who: ['demo-priya', 'Priya'], hoursAgo: 26 },
    { s: skk, cp: lajpat, kind: 'JACKET', fit: 'ADULT', qty: 10, who: ['demo-rahul', 'Rahul'], hoursAgo: 23, rerouted: kgate },
    { s: pushta, cp: campus, kind: 'BLANKET', fit: 'ADULT', qty: 15, who: ['demo-sam', 'Sam'], hoursAgo: 20, handoverFrom: 'Rahul' },
    { s: nizam, cp: dwarka, kind: 'BLANKET', fit: 'CHILD', qty: 8, who: ['demo-priya', 'Priya'], hoursAgo: 18 },
    { s: hospital, cp: mayur, kind: 'JACKET', fit: 'ADULT', qty: 11, who: ['demo-kabir', 'Kabir'], hoursAgo: 15 },
  ];
  const claims: Claim[] = [];
  for (const h of history) {
    const startMin = h.hoursAgo * 60;
    const at = (extraMin: number) => t(startMin - extraMin);
    const filled: ShelterNeed = { ...need(h.s, h.kind, h.fit, h.qty, 'HIGH', 'Filled yesterday', startMin + 120), fulfilled: h.qty, status: 'FILLED' };
    const b: Bundle = { ...bundle(h.cp, h.kind, h.fit, h.qty, 'GENTLY_USED', undefined, startMin + 60 * 30), status: 'DELIVERED', claimedByName: h.who[1] };
    const claimId = id();
    b.activeClaimId = claimId;
    b.updatedAt = at(80);
    const firstVolunteer = h.handoverFrom ?? h.who[1];
    event(b, 'VOLUNTEER_ASSIGNED', startMin, firstVolunteer, h.cp.name, 'AVAILABLE', 'CLAIMED', `Destination: ${(h.rerouted ?? h.s).name}`, claimId);
    if (h.handoverFrom) event(b, 'HANDOVER', startMin - 15, h.handoverFrom, h.cp.name, h.handoverFrom, h.who[1], `Rescue Relay: ${h.handoverFrom} handed over to ${h.who[1]}`, claimId);
    event(b, 'PICKUP_CONFIRMED', startMin - 30, h.who[1], h.cp.name, 'CLAIMED', 'PICKED_UP', undefined, claimId);
    event(b, 'IN_TRANSIT', startMin - 35, h.who[1], 'On the road', 'PICKED_UP', 'IN_TRANSIT', undefined, claimId);
    if (h.rerouted) event(b, 'REROUTED', startMin - 50, h.who[1], 'On the road', h.rerouted.name, h.s.name, `${h.rerouted.name} was covered by another NGO; approved by the volunteer`, claimId);
    event(b, 'DELIVERED', startMin - 80, h.who[1], h.s.name, 'IN_TRANSIT', 'DELIVERED', `${h.qty} of ${h.qty} pieces handed over`, claimId);
    claims.push({
      id: claimId,
      bundleId: b.id,
      needId: filled.id,
      shelterId: h.s.id,
      collectionPointId: h.cp.id,
      volunteerId: h.who[0],
      volunteerName: h.who[1],
      quantity: h.qty,
      pledged: h.qty,
      status: 'DELIVERED',
      expiresAt: at(-90),
      pickedUpAt: at(30),
      inTransitAt: at(35),
      deliveredAt: at(80),
      deliveredQuantity: h.qty,
      originalShelterId: (h.rerouted ?? h.s).id,
      rerouteCount: h.rerouted ? 1 : 0,
      handoverCount: h.handoverFrom ? 1 : 0,
      previousVolunteers: h.handoverFrom ?? null,
      createdAt: at(0),
      updatedAt: at(80),
      version: 4,
      isDemo: true,
    });
    bundles.push(b);
    needs.push({ ...filled, updatedAt: at(80) });
  }

  const profile = (pid: string, name: string, availability: VolunteerProfile['availability'], capacity: number, area: string): VolunteerProfile => ({
    id: pid,
    name,
    availability,
    capacity,
    area,
    shareLocation: false,
    lat: null,
    lng: null,
    ...base(7 * DAY),
  });
  const profiles: VolunteerProfile[] = [
    profile('demo-priya', 'Priya', 'AVAILABLE', 20, 'Lajpat Nagar'),
    profile('demo-sam', 'Sam', 'AVAILABLE', 60, 'Dwarka'),
    profile('demo-rahul', 'Rahul', 'AVAILABLE', 15, 'North Campus'),
    profile('demo-kabir', 'Kabir', 'BUSY', 30, 'Mayur Vihar'),
  ];

  const act = (minutesAgo: number, type: string, severity: Activity['severity'], actorName: string, message: string): Activity => ({
    id: id(),
    feed: 'ALL',
    type,
    severity,
    actorName,
    message,
    refId: null,
    createdAt: t(minutesAgo),
    updatedAt: t(minutesAgo),
  });

  const activity: Activity[] = [
    act(130, 'INTAKE', 'INFO', 'Meera', 'Lajpat Nagar Community Centre logged 4 new bundles from the evening drive.'),
    act(120, 'NEED_NEW', 'WARNING', 'Shelter desk', `${pushta.name} asked for 40 adult blankets (critical urgency).`),
    act(60, 'NEED_NEW', 'WARNING', 'Shelter desk', `${nizam.name} asked for 12 children's jackets (critical urgency).`),
    act(20, 'INTAKE', 'INFO', 'Student union', 'North Campus Donation Booth logged 3 bundles from the hostel drive.'),
  ];

  return {
    collectionPoints: points,
    shelters,
    bundles,
    needs,
    claims,
    activity,
    events,
    profiles,
    settings: { ...DEFAULT_SETTINGS, updatedAt: now.toISOString(), updatedByName: 'Demo setup', version: 1 },
  };
}
