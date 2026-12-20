/**
 * A tiny storage abstraction shaped exactly like the parts of DynamoDB that
 * Blanket Run relies on:
 *
 *   - get / scan / query on a secondary index
 *   - TransactWriteItems: up to 100 puts/updates that either ALL succeed or
 *     ALL fail, each guarded by an optional condition.
 *
 * `amplify/functions/stock-ops/dynamoStore.ts` translates these into real
 * DynamoDB calls; `src/api/mock/memoryStore.ts` emulates them in the browser.
 */

export type TableName = 'CollectionPoint' | 'Shelter' | 'Bundle' | 'ShelterNeed' | 'Claim' | 'Activity' | 'BundleEvent' | 'VolunteerProfile' | 'Setting';

/** Named secondary indexes declared in amplify/data/resource.ts. */
export type IndexName = 'byNeed' | 'byStatusExpiry' | 'byFeed' | 'byBundle';

/**
 * A condition that must hold on the CURRENT stored item for a write to apply.
 * Maps 1:1 to a DynamoDB ConditionExpression.
 */
export interface WriteCondition {
  /** true → attribute_exists(id); false → attribute_not_exists(id) */
  exists?: boolean;
  /** attr = value for every entry */
  equals?: Record<string, unknown>;
  /** attr IN (values) for every entry */
  oneOf?: Record<string, unknown[]>;
}

export interface PutItem {
  type: 'put';
  table: TableName;
  item: Record<string, unknown> & { id: string };
  condition?: WriteCondition;
}

export interface UpdateItem {
  type: 'update';
  table: TableName;
  id: string;
  /** Attributes to overwrite. `null` removes the attribute. */
  set?: Record<string, unknown>;
  /** Attributes to atomically add to (negative numbers subtract). */
  increment?: Record<string, number>;
  condition?: WriteCondition;
}

export type TxItem = PutItem | UpdateItem;

export interface QuerySpec {
  index: IndexName;
  /** Partition key attribute and value. */
  key: [string, string];
  /** Optional sort key upper bound (strictly less than). */
  sortLessThan?: [string, string];
  descending?: boolean;
  limit?: number;
}

export interface Store {
  get<T>(table: TableName, id: string): Promise<T | undefined>;
  scan<T>(table: TableName): Promise<T[]>;
  query<T>(table: TableName, spec: QuerySpec): Promise<T[]>;
  /**
   * Atomically apply all items. Throws {@link TransactionCancelled} if any
   * condition fails, in which case NOTHING was written.
   * `token` makes the call idempotent (DynamoDB ClientRequestToken).
   */
  transact(items: TxItem[], token?: string): Promise<void>;
  /** Unconditional delete, used only by the demo reset. */
  remove(table: TableName, id: string): Promise<void>;
}

/** Mirrors DynamoDB's TransactionCanceledException.CancellationReasons. */
export class TransactionCancelled extends Error {
  /** One entry per TxItem, in order: 'None' or 'ConditionalCheckFailed' (or another DynamoDB code). */
  readonly reasons: string[];
  constructor(reasons: string[]) {
    super(`Transaction cancelled: [${reasons.join(', ')}]`);
    this.name = 'TransactionCancelled';
    this.reasons = reasons;
  }
  failedAt(index: number): boolean {
    return this.reasons[index] === 'ConditionalCheckFailed';
  }
}

/** Shared evaluation of a WriteCondition against a stored item (used by the in-memory store and tests). */
export function conditionHolds(current: Record<string, unknown> | undefined, cond?: WriteCondition): boolean {
  if (!cond) return true;
  if (cond.exists === true && !current) return false;
  if (cond.exists === false && current) return false;
  if (cond.equals) {
    for (const [k, v] of Object.entries(cond.equals)) {
      if (!current) return false;
      const actual = current[k] ?? null;
      if (actual !== (v ?? null)) return false;
    }
  }
  if (cond.oneOf) {
    for (const [k, vs] of Object.entries(cond.oneOf)) {
      if (!current || !vs.includes(current[k])) return false;
    }
  }
  return true;
}
