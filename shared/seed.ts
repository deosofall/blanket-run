/**
 * Demo city: a winter night in Delhi. Names are illustrative, coordinates approximate.
 * Used by `seedDemoData` (cloud) and by Demo Mode (browser).
 */
import type { Activity, Bundle, Claim, CollectionPoint, Condition, Fit, ItemKind, Shelter, ShelterNeed, Urgency } from './domain';

export interface Seed {
  collectionPoints: CollectionPoint[];
  shelters: Shelter[];
  bundles: Bundle[];
  needs: ShelterNeed[];
  claims: Claim[];
  activity: Activity[];
}

export function buildSeed(now: Date, id: () => string): Seed {
  const t = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60_000).toISOString();
  const base = (minutesAgo: number) => ({ createdAt: t(minutesAgo), updatedAt: t(minutesAgo), version: 1 });

  const points: CollectionPoint[] = [
    { id: id(), name: 'Lajpat Nagar Community Centre', neighborhood: 'Lajpat Nagar', address: 'Central Market Rd, Lajpat Nagar II', lat: 28.5677, lng: 77.2433, hours: '9am – 9pm', contact: 'Meera · 98100 00001', ...base(600) },
    { id: id(), name: 'Karol Bagh Youth Club', neighborhood: 'Karol Bagh', address: 'Ajmal Khan Rd, Karol Bagh', lat: 28.6519, lng: 77.1909, hours: '10am – 8pm', contact: 'Arjun · 98100 00002', ...base(600) },
    { id: id(), name: 'Dwarka Sector 10 RWA Hall', neighborhood: 'Dwarka', address: 'Pocket 2, Sector 10, Dwarka', lat: 28.581, lng: 77.057, hours: '8am – 10pm', contact: 'Farah · 98100 00003', ...base(600) },
    { id: id(), name: 'Mayur Vihar Ph-1 Library', neighborhood: 'Mayur Vihar', address: 'Pocket 4, Mayur Vihar Phase 1', lat: 28.604, lng: 77.294, hours: '9am – 7pm', contact: 'Kabir · 98100 00004', ...base(600) },
    { id: id(), name: 'North Campus Donation Booth', neighborhood: 'Civil Lines', address: 'Chhatra Marg, near Arts Faculty', lat: 28.688, lng: 77.21, hours: '11am – 6pm', contact: 'Student union desk', ...base(600) },
  ];

  const shelters: Shelter[] = [
    { id: id(), name: 'Yamuna Pushta Night Shelter', address: 'Yamuna Pushta, near Old Iron Bridge', lat: 28.656, lng: 77.244, contact: 'Caretaker · 98110 00011', beds: 180, ...base(600) },
    { id: id(), name: 'Sarai Kale Khan Winter Shelter', address: 'Near ISBT Sarai Kale Khan', lat: 28.589, lng: 77.256, contact: 'Caretaker · 98110 00012', beds: 120, ...base(600) },
    { id: id(), name: 'Kashmere Gate Bus Terminal Shelter', address: 'Lothian Rd, Kashmere Gate', lat: 28.6675, lng: 77.228, contact: 'Caretaker · 98110 00013', beds: 90, ...base(600) },
    { id: id(), name: 'Nizamuddin Family Shelter', address: 'Mathura Rd, Nizamuddin East', lat: 28.59, lng: 77.242, contact: 'Caretaker · 98110 00014', beds: 60, ...base(600) },
    { id: id(), name: "Rohini Women & Children's Shelter", address: 'Sector 3, Rohini', lat: 28.7, lng: 77.115, contact: 'Warden · 98110 00015', beds: 45, ...base(600) },
    { id: id(), name: 'Hospital Attendants Shelter, Ansari Nagar', address: 'Ring Rd, Ansari Nagar', lat: 28.5672, lng: 77.21, contact: 'Desk · 98110 00016', beds: 150, ...base(600) },
  ];

  const [lajpat, karol, dwarka, mayur, campus] = points;
  const [pushta, skk, kgate, nizam, rohini, hospital] = shelters;

  let seq = 0;
  const bundle = (cp: CollectionPoint, kind: ItemKind, fit: Fit, quantity: number, condition: Condition, notes?: string): Bundle => {
    seq++;
    const prefix = kind === 'BLANKET' ? 'BL' : 'JK';
    return {
      id: id(),
      collectionPointId: cp.id,
      label: `${prefix}-${String(100 + seq)}`,
      kind,
      fit,
      quantity,
      condition,
      notes: notes ?? null,
      status: 'AVAILABLE',
      activeClaimId: null,
      claimedByName: null,
      ...base(500 - seq * 10),
    };
  };

  const bundles: Bundle[] = [
    bundle(lajpat, 'BLANKET', 'ADULT', 12, 'NEW', 'Fleece, sealed bags'),
    bundle(lajpat, 'BLANKET', 'ADULT', 8, 'GOOD'),
    bundle(lajpat, 'JACKET', 'ADULT', 10, 'GOOD', 'Mostly M and L'),
    bundle(lajpat, 'JACKET', 'CHILD', 6, 'NEW', 'Ages 4–10'),
    bundle(karol, 'BLANKET', 'ADULT', 15, 'GOOD', 'Woollen'),
    bundle(karol, 'JACKET', 'ADULT', 7, 'WORN', 'Washed, usable'),
    bundle(karol, 'JACKET', 'ADULT', 9, 'GOOD'),
    bundle(dwarka, 'BLANKET', 'ADULT', 20, 'NEW', 'Corporate donation'),
    bundle(dwarka, 'BLANKET', 'CHILD', 10, 'NEW', 'Cot-size'),
    bundle(dwarka, 'JACKET', 'CHILD', 8, 'GOOD'),
    bundle(mayur, 'BLANKET', 'ADULT', 6, 'GOOD'),
    bundle(mayur, 'JACKET', 'ADULT', 12, 'NEW', 'Puffer jackets, XL'),
    bundle(mayur, 'BLANKET', 'ADULT', 10, 'WORN'),
    bundle(campus, 'JACKET', 'ADULT', 14, 'GOOD', 'Hostel drive'),
    bundle(campus, 'BLANKET', 'ADULT', 9, 'GOOD', 'Hostel drive'),
    bundle(campus, 'JACKET', 'CHILD', 5, 'GOOD'),
  ];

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

  // ---- Yesterday's runs: requests that were filled and delivered, so the impact numbers start with a story.
  const history: { s: Shelter; cp: CollectionPoint; kind: ItemKind; fit: Fit; qty: number; who: [string, string]; hoursAgo: number }[] = [
    { s: kgate, cp: karol, kind: 'BLANKET', fit: 'ADULT', qty: 12, who: ['demo-priya', 'Priya'], hoursAgo: 26 },
    { s: skk, cp: lajpat, kind: 'JACKET', fit: 'ADULT', qty: 10, who: ['demo-rahul', 'Rahul'], hoursAgo: 23 },
    { s: pushta, cp: campus, kind: 'BLANKET', fit: 'ADULT', qty: 15, who: ['demo-sam', 'Sam'], hoursAgo: 20 },
    { s: nizam, cp: dwarka, kind: 'BLANKET', fit: 'CHILD', qty: 8, who: ['demo-priya', 'Priya'], hoursAgo: 18 },
    { s: hospital, cp: mayur, kind: 'JACKET', fit: 'ADULT', qty: 11, who: ['demo-kabir', 'Kabir'], hoursAgo: 15 },
  ];
  const claims: Claim[] = [];
  for (const h of history) {
    const at = (extraMin: number) => t(h.hoursAgo * 60 - extraMin);
    const filled: ShelterNeed = { ...need(h.s, h.kind, h.fit, h.qty, 'HIGH', 'Filled yesterday', h.hoursAgo * 60 + 120), fulfilled: h.qty, status: 'FILLED' };
    const b: Bundle = { ...bundle(h.cp, h.kind, h.fit, h.qty, 'GOOD'), status: 'DELIVERED', claimedByName: h.who[1], ...base(h.hoursAgo * 60 + 60) };
    const claimId = id();
    b.activeClaimId = claimId;
    b.updatedAt = at(80);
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
      deliveredAt: at(80),
      deliveredQuantity: h.qty,
      createdAt: at(0),
      updatedAt: at(80),
      version: 4,
    });
    bundles.push(b);
    needs.push({ ...filled, updatedAt: at(80) });
  }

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

  return { collectionPoints: points, shelters, bundles, needs, claims, activity };
}
