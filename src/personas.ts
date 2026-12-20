import type { Actor } from '../shared/domain';

/**
 * Demo Mode accounts. One of each role, plus anyone who registers on the Join page.
 * Each browser tab remembers its own, so two tabs can be two volunteers.
 */
export const DEMO_PERSONAS: (Actor & { blurb: string })[] = [
  { id: 'demo-priya', name: 'Priya', isCoordinator: false, blurb: 'Volunteer with a scooter, evenings in South Delhi' },
  { id: 'demo-sam', name: 'Sam', isCoordinator: false, blurb: 'Volunteer, weekend van driver' },
  { id: 'demo-rahul', name: 'Rahul', isCoordinator: false, blurb: 'Student volunteer, North Campus' },
  { id: 'demo-meera', name: 'Meera', isCoordinator: false, isManager: true, blurb: 'Manages the Lajpat Nagar collection point' },
  { id: 'demo-asha', name: 'Asha', isCoordinator: true, blurb: 'Administrator, talks to every shelter' },
];

export interface RegisteredVolunteer extends Actor {
  email: string;
  phone: string;
  area: string;
  joinedAt: string;
}

const KEY = 'blanketrun:persona';
const REG_KEY = 'blanketrun:volunteers';

export function registeredVolunteers(): RegisteredVolunteer[] {
  try {
    return JSON.parse(localStorage.getItem(REG_KEY) ?? '[]') as RegisteredVolunteer[];
  } catch {
    return [];
  }
}

export function registerVolunteer(input: { name: string; email: string; phone: string; area: string }): RegisteredVolunteer {
  const all = registeredVolunteers();
  const existing = all.find((v) => v.email.toLowerCase() === input.email.toLowerCase());
  if (existing) return existing;
  const v: RegisteredVolunteer = { id: `vol-${crypto.randomUUID().slice(0, 8)}`, isCoordinator: false, joinedAt: new Date().toISOString(), ...input };
  localStorage.setItem(REG_KEY, JSON.stringify([...all, v]));
  return v;
}

export function allAccounts(): Actor[] {
  return [...DEMO_PERSONAS, ...registeredVolunteers()];
}

export function loadPersona(): Actor {
  const id = sessionStorage.getItem(KEY);
  const found = allAccounts().find((p) => p.id === id);
  if (found) return found;
  // Different default per tab makes the "open a second tab" demo work out of the box.
  const taken = Number(localStorage.getItem(`${KEY}:counter`) ?? '0');
  localStorage.setItem(`${KEY}:counter`, String(taken + 1));
  const pick = taken % 2 === 0 ? DEMO_PERSONAS[0] : DEMO_PERSONAS[4];
  sessionStorage.setItem(KEY, pick.id);
  return pick;
}

export function savePersona(a: Actor) {
  sessionStorage.setItem(KEY, a.id);
}
