/**
 * Demo Mode backend: runs the exact same shared operations as the Lambda,
 * against an in-browser store that behaves like DynamoDB.
 *
 * - State is saved in localStorage, so a refresh keeps your data.
 * - Every commit runs under a Web Lock and re-reads the latest saved state
 *   first, so two browser tabs (two volunteers) get the same all-or-nothing
 *   guarantee a DynamoDB transaction gives.
 * - A BroadcastChannel tells other tabs to refresh, like the AppSync subscription.
 */
import type { Activity, Actor, OpResult, Snapshot } from '../../shared/domain';
import { MemoryStore, type MemoryDump } from '../../shared/memoryStore';
import { type OpContext, type OperationName, operations, seedDemoData } from '../../shared/ops';
import type { TxItem } from '../../shared/store';
import type { BlanketApi } from './types';

const STORAGE_KEY = 'blanketrun:demo:v2';
const CHANNEL = 'blanketrun-demo';
const LOCK = 'blanketrun-demo-commit';

class PersistentStore extends MemoryStore {
  private channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL) : null;
  private remoteListeners = new Set<(e?: OpResult) => void>();

  constructor() {
    // A little latency makes the double-claim race visible in the Race Lab.
    super({ readDelayMs: 25 });
    this.reload();
    this.channel?.addEventListener('message', (msg) => {
      this.reload();
      for (const fn of this.remoteListeners) fn(msg.data as OpResult | undefined);
    });
  }

  reload() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) this.load(JSON.parse(raw) as MemoryDump);
    } catch {
      /* ignore corrupt storage */
    }
  }

  save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.dump()));
  }

  broadcast(event?: OpResult) {
    this.channel?.postMessage(event ?? null);
  }

  onRemote(fn: (e?: OpResult) => void) {
    this.remoteListeners.add(fn);
    return () => this.remoteListeners.delete(fn);
  }

  isEmpty() {
    return !(this.dump().CollectionPoint?.length);
  }

  override async transact(items: TxItem[], token?: string): Promise<void> {
    const commit = async () => {
      this.reload(); // check conditions against the newest state from any tab
      await super.transact(items, token);
      this.save();
    };
    if (typeof navigator !== 'undefined' && navigator.locks) {
      await navigator.locks.request(LOCK, commit);
    } else {
      await commit();
    }
  }
}

export function createDemoApi(): BlanketApi {
  const store = new PersistentStore();
  const localListeners = new Set<(e?: OpResult) => void>();

  const ctx = (actor: Actor): OpContext => ({ store, actor, enforceRoles: true });

  async function run(name: OperationName, actor: Actor, input: unknown): Promise<OpResult> {
    const result = await operations[name](ctx(actor), input);
    store.broadcast(result);
    for (const fn of localListeners) fn(result);
    return result;
  }

  // First visit: load the demo city. A separate lock stops two fresh tabs seeding twice.
  const seedIfEmpty = async () => {
    store.reload();
    if (store.isEmpty()) {
      await seedDemoData(ctx({ id: 'system', name: 'Demo setup', isCoordinator: true }), {});
    }
  };
  const ready = typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request('blanketrun-demo-seed', seedIfEmpty) : seedIfEmpty();

  return {
    mode: 'demo',
    async loadSnapshot(): Promise<Snapshot> {
      await ready;
      store.reload();
      const d = store.dump() as Record<string, unknown[] | undefined>;
      const activity = ((d.Activity ?? []) as Activity[]).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 80);
      return {
        collectionPoints: (d.CollectionPoint ?? []) as Snapshot['collectionPoints'],
        shelters: (d.Shelter ?? []) as Snapshot['shelters'],
        bundles: (d.Bundle ?? []) as Snapshot['bundles'],
        needs: (d.ShelterNeed ?? []) as Snapshot['needs'],
        claims: (d.Claim ?? []) as Snapshot['claims'],
        activity,
      };
    },
    subscribe(onChange) {
      localListeners.add(onChange);
      const off = store.onRemote(onChange);
      return () => {
        localListeners.delete(onChange);
        off();
      };
    },
    claimBundle: (a, i) => run('claimBundle', a, i),
    releaseClaim: (a, i) => run('releaseClaim', a, i),
    markPickedUp: (a, i) => run('markPickedUp', a, i),
    confirmDelivery: (a, i) => run('confirmDelivery', a, i),
    rerouteClaim: (a, i) => run('rerouteClaim', a, i),
    acknowledgeAlert: (a, i) => run('acknowledgeAlert', a, i),
    updateNeed: (a, i) => run('updateNeed', a, i),
    createNeed: (a, i) => run('createNeed', a, i),
    addBundle: (a, i) => run('addBundle', a, i),
    seedDemoData: (a, i) => run('seedDemoData', a, i),
  };
}
