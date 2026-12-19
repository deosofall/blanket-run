import type { Actor } from '../shared/domain';

/** Demo Mode identities. Each browser tab remembers its own, so two tabs can be two volunteers. */
export const DEMO_PERSONAS: Actor[] = [
  { id: 'demo-priya', name: 'Priya', isCoordinator: false },
  { id: 'demo-sam', name: 'Sam', isCoordinator: false },
  { id: 'demo-rahul', name: 'Rahul', isCoordinator: false },
  { id: 'demo-asha', name: 'Asha', isCoordinator: true },
];

const KEY = 'blanketrun:persona';

export function loadPersona(): Actor {
  const id = sessionStorage.getItem(KEY);
  const found = DEMO_PERSONAS.find((p) => p.id === id);
  if (found) return found;
  // Different default per tab makes the "open a second tab" demo work out of the box.
  const taken = Number(localStorage.getItem(`${KEY}:counter`) ?? '0');
  localStorage.setItem(`${KEY}:counter`, String(taken + 1));
  const pick = DEMO_PERSONAS[taken % 2 === 0 ? 3 : 0];
  sessionStorage.setItem(KEY, pick.id);
  return pick;
}

export function savePersona(a: Actor) {
  sessionStorage.setItem(KEY, a.id);
}
