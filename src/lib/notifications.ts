/**
 * In-app notification center. Notifications are DERIVED from live data (so they are
 * never out of sync with the database) and personalised by role. Read state is kept
 * per user in this browser. The same events are also pushed by Amazon SNS in the cloud.
 */
import type { Actor, Snapshot } from '../../shared/domain';
import { isActiveClaim } from '../../shared/domain';
import type { IntelligenceReport } from '../../shared/intelligence';
import type { RadarReport } from '../../shared/radar';

export interface AppNotification {
  id: string;
  at: string;
  title: string;
  body: string;
  link: string;
  tone: 'act' | 'info' | 'good';
}

export function buildNotifications(s: Snapshot, actor: Actor, intel: IntelligenceReport, radar: RadarReport): AppNotification[] {
  const out: AppNotification[] = [];
  const shelterName = (id: string) => s.shelters.find((x) => x.id === id)?.name ?? 'a shelter';
  const label = (bundleId: string) => s.bundles.find((b) => b.id === bundleId)?.label ?? 'a bundle';
  const admin = actor.isCoordinator;
  const me = s.profiles.find((p) => p.id === actor.id);

  for (const c of s.claims) {
    if (!isActiveClaim(c)) continue;
    const mine = c.volunteerId === actor.id;
    if (mine && c.alert) {
      out.push({ id: `alert-${c.id}-${c.updatedAt}`, at: c.updatedAt, title: c.alert === 'REROUTE_PROPOSED' ? 'Reroute suggested: your approval needed' : 'Your delivery may no longer be needed', body: c.alertMessage ?? '', link: `pickups/${c.bundleId}`, tone: 'act' });
    }
    if (mine && c.handoverStatus === 'ACCEPTED') {
      out.push({ id: `ho-acc-${c.id}-${c.updatedAt}`, at: c.updatedAt, title: `${c.handoverToName} can take over ${label(c.bundleId)}`, body: 'Confirm the transfer once you have met.', link: `pickups/${c.bundleId}`, tone: 'act' });
    }
    if (!mine && c.handoverStatus === 'REQUESTED' && (admin || me?.availability !== 'OFF_DUTY')) {
      out.push({ id: `ho-req-${c.id}-${c.handoverRequestedAt}`, at: c.handoverRequestedAt ?? c.updatedAt, title: `Handover needed: ${label(c.bundleId)}`, body: `${c.volunteerName} can't finish the delivery to ${shelterName(c.shelterId)}.${c.handoverNote ? ` “${c.handoverNote}”` : ''}`, link: `pickups/${c.bundleId}`, tone: 'act' });
    }
    if (mine && c.status === 'CLAIMED' && !c.alert) {
      out.push({ id: `claim-${c.id}`, at: c.createdAt, title: `Pickup confirmed: ${label(c.bundleId)}`, body: `Collect it and head to ${shelterName(c.shelterId)}.`, link: `pickups/${c.bundleId}`, tone: 'info' });
    }
  }
  for (const c of s.claims) {
    if (c.status === 'DELIVERED' && c.volunteerId === actor.id && c.deliveredAt && !c.isDemo) {
      out.push({ id: `done-${c.id}`, at: c.deliveredAt, title: `Delivered to ${shelterName(c.shelterId)}`, body: 'Thank you! The shelter’s request and stock are updated.', link: `passport/${c.bundleId}`, tone: 'good' });
    }
  }
  // New pickup opportunities created by administrators.
  for (const b of s.bundles) {
    if (b.status === 'AVAILABLE' && b.allocatedNeedId && b.allocatedAt) {
      const need = s.needs.find((n) => n.id === b.allocatedNeedId);
      out.push({ id: `alloc-${b.id}-${b.allocatedAt}`, at: b.allocatedAt, title: `New pickup opportunity: ${b.label}`, body: `Approved by ${b.allocatedByName} for ${need ? shelterName(need.shelterId) : 'a shelter'}.`, link: `pickups/${b.id}`, tone: 'info' });
    }
  }
  // Critical requests (everyone).
  for (const n of s.needs) {
    if (n.status === 'OPEN' && n.urgency === 'CRITICAL' && n.requested - n.pledged - n.fulfilled > 0) {
      out.push({ id: `crit-${n.id}-${n.revision}`, at: n.updatedAt, title: `Critical request: ${shelterName(n.shelterId)}`, body: `${n.requested - n.pledged - n.fulfilled} more ${n.kind === 'BLANKET' ? 'blankets' : 'jackets'} needed. ${n.note ?? ''}`, link: 'shelters', tone: 'act' });
    }
  }
  if (admin) {
    const day = new Date().toISOString().slice(0, 10);
    if (radar.idle.length) out.push({ id: `idle-${day}-${radar.idle.length}`, at: new Date().toISOString(), title: `${radar.idleUnits} donated pieces are idle`, body: `${radar.idle.length} bundles unclaimed for ${s.settings.idleDays}+ days. The radar has ${radar.recommendations.length} matches ready.`, link: 'radar', tone: 'act' });
    for (const x of radar.excess) out.push({ id: `excess-${x.point.id}-${day}`, at: new Date().toISOString(), title: `Excess stock at ${x.point.name}`, body: `${x.usable} usable pieces waiting (threshold ${s.settings.excessUnits}).`, link: 'radar', tone: 'info' });
    for (const sn of intel.silentNeeds) out.push({ id: `silent-${sn.shelterId}-${sn.kind}-${day}`, at: new Date().toISOString(), title: `Check in with ${shelterName(sn.shelterId)}`, body: sn.reason, link: 'intelligence', tone: 'info' });
    if (intel.weather.coldWave) out.push({ id: `cold-${day}`, at: new Date().toISOString(), title: 'Cold spell ahead', body: `Coldest night ${intel.weather.coldestC}°C. Priorities already account for it.`, link: 'intelligence', tone: 'info' });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30);
}

const KEY = (actorId: string) => `blanketrun:read:${actorId}`;

export function readIds(actorId: string): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY(actorId)) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

export function saveReadIds(actorId: string, ids: Set<string>) {
  localStorage.setItem(KEY(actorId), JSON.stringify([...ids].slice(-300)));
}
