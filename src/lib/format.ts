import type { BundleStatus, ClaimStatus, Fit, ItemKind, Snapshot, Urgency } from '../../shared/domain';

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(iso).toLocaleDateString();
}

export function countdown(iso: string, now = Date.now()): string {
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return 'expiring…';
  const m = Math.floor(ms / 60000);
  if (m >= 60) return `${Math.floor(m / 60)}h ${m % 60}m left`;
  return `${m} min left`;
}

export const KIND_LABEL: Record<ItemKind, string> = { BLANKET: 'Blankets', JACKET: 'Jackets' };
export const FIT_LABEL: Record<Fit, string> = { ADULT: 'Adult', CHILD: 'Children', ANY: 'Any size' };
export const URGENCY_LABEL: Record<Urgency, string> = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High', CRITICAL: 'Critical' };

export const BUNDLE_STATUS_LABEL: Record<BundleStatus, string> = {
  AVAILABLE: 'Available',
  CLAIMED: 'Claimed',
  IN_TRANSIT: 'On the way',
  DELIVERED: 'Delivered',
};

export const CLAIM_STATUS_LABEL: Record<ClaimStatus, string> = {
  CLAIMED: 'Waiting for pickup',
  PICKED_UP: 'On the way',
  DELIVERED: 'Delivered',
  RELEASED: 'Released',
  EXPIRED: 'Expired',
};

export function byId<T extends { id: string }>(rows: T[]): Map<string, T> {
  return new Map(rows.map((r) => [r.id, r]));
}

export function indexSnapshot(s: Snapshot) {
  return {
    points: byId(s.collectionPoints),
    shelters: byId(s.shelters),
    bundles: byId(s.bundles),
    needs: byId(s.needs),
    claims: byId(s.claims),
  };
}

export function isToday(iso?: string | null) {
  if (!iso) return false;
  const d = new Date(iso);
  const n = new Date();
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
}

export function newRequestId(): string {
  return crypto.randomUUID();
}
