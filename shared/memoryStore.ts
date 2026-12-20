/**
 * In-memory implementation of {@link Store} that behaves like DynamoDB where it
 * matters for correctness:
 *
 *  - reads are async and return copies (so two "volunteers" can both read the
 *    same AVAILABLE bundle before either writes — a real race),
 *  - `transact` checks every condition first and only then applies every
 *    write, so it is all-or-nothing,
 *  - a failed transaction throws TransactionCancelled with per-item reasons,
 *  - a repeated ClientRequestToken is a no-op.
 *
 * Used by Demo Mode in the browser and by the unit tests.
 */
import { type QuerySpec, type Store, type TableName, type TxItem, TransactionCancelled, conditionHolds } from './store';

type Row = Record<string, unknown> & { id: string };
export type MemoryDump = Partial<Record<TableName, Row[]>>;

const INDEXES: Record<QuerySpec['index'], { table: TableName; sort?: string }> = {
  byNeed: { table: 'Claim', sort: 'createdAt' },
  byStatusExpiry: { table: 'Claim', sort: 'expiresAt' },
  byFeed: { table: 'Activity', sort: 'createdAt' },
  byBundle: { table: 'BundleEvent', sort: 'createdAt' },
};

export interface MemoryStoreOptions {
  /** Artificial latency per read in ms (makes races observable in demos/tests). */
  readDelayMs?: number;
}

export class MemoryStore implements Store {
  private tables = new Map<TableName, Map<string, Row>>();
  private tokens = new Set<string>();
  private listeners = new Set<() => void>();
  constructor(private opts: MemoryStoreOptions = {}) {}

  private table(name: TableName): Map<string, Row> {
    let t = this.tables.get(name);
    if (!t) {
      t = new Map();
      this.tables.set(name, t);
    }
    return t;
  }

  private async latency() {
    const ms = this.opts.readDelayMs ?? 0;
    await new Promise((r) => setTimeout(r, ms));
  }

  async get<T>(table: TableName, id: string): Promise<T | undefined> {
    await this.latency();
    const row = this.table(table).get(id);
    return row ? (structuredClone(row) as T) : undefined;
  }

  async scan<T>(table: TableName): Promise<T[]> {
    await this.latency();
    return [...this.table(table).values()].map((r) => structuredClone(r) as T);
  }

  async query<T>(table: TableName, spec: QuerySpec): Promise<T[]> {
    await this.latency();
    const idx = INDEXES[spec.index];
    const [pkAttr, pkVal] = spec.key;
    let rows = [...this.table(table).values()].filter((r) => r[pkAttr] === pkVal);
    if (spec.sortLessThan) {
      const [attr, bound] = spec.sortLessThan;
      rows = rows.filter((r) => String(r[attr] ?? '') < bound);
    }
    if (idx.sort) {
      const s = idx.sort;
      rows.sort((a, b) => String(a[s] ?? '').localeCompare(String(b[s] ?? '')));
      if (spec.descending) rows.reverse();
    }
    if (spec.limit) rows = rows.slice(0, spec.limit);
    return rows.map((r) => structuredClone(r) as T);
  }

  async transact(items: TxItem[], token?: string): Promise<void> {
    if (items.length > 100) throw new Error('A transaction can contain at most 100 items');
    if (token && this.tokens.has(token)) return; // idempotent replay

    // Phase 1: check every condition against current state. No awaits here → atomic.
    const reasons = items.map((it) => {
      const current = this.table(it.table).get(it.type === 'put' ? it.item.id : it.id);
      // Like dynamoStore, updates never create items: the target must already exist.
      if (it.type === 'update' && !current) return 'ConditionalCheckFailed';
      return conditionHolds(current, it.condition) ? 'None' : 'ConditionalCheckFailed';
    });
    if (reasons.some((r) => r !== 'None')) throw new TransactionCancelled(reasons);

    // Phase 2: apply every write.
    for (const it of items) {
      const t = this.table(it.table);
      if (it.type === 'put') {
        t.set(it.item.id, structuredClone(it.item));
        continue;
      }
      const row: Row = structuredClone(t.get(it.id) ?? { id: it.id });
      for (const [k, v] of Object.entries(it.set ?? {})) {
        if (v === null || v === undefined) delete row[k];
        else row[k] = v;
      }
      for (const [k, n] of Object.entries(it.increment ?? {})) {
        row[k] = (Number(row[k]) || 0) + n;
      }
      t.set(it.id, row);
    }
    if (token) this.tokens.add(token);
    this.emit();
  }

  async remove(table: TableName, id: string): Promise<void> {
    this.table(table).delete(id);
    this.emit();
  }

  // ---- persistence helpers for Demo Mode -------------------------------

  dump(): MemoryDump {
    const out: MemoryDump = {};
    for (const [name, rows] of this.tables) out[name] = [...rows.values()];
    return structuredClone(out);
  }

  load(dump: MemoryDump) {
    this.tables.clear();
    for (const [name, rows] of Object.entries(dump) as [TableName, Row[]][]) {
      const t = this.table(name);
      for (const r of rows ?? []) t.set(r.id, r);
    }
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    for (const fn of this.listeners) fn();
  }
}
