/**
 * DynamoDB implementation of the shared `Store` interface.
 * Translates WriteCondition / UpdateItem objects into ConditionExpressions,
 * UpdateExpressions and a single TransactWriteItems call.
 */
import { DynamoDBClient, TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
  type TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';
import {
  type QuerySpec,
  type Store,
  type TableName,
  type TxItem,
  type WriteCondition,
  TransactionCancelled,
} from '../../../shared/store';

type TxEntry = NonNullable<TransactWriteCommandInput['TransactItems']>[number];

const ENV_KEYS: Record<TableName, string> = {
  CollectionPoint: 'TABLE_COLLECTIONPOINT',
  Shelter: 'TABLE_SHELTER',
  Bundle: 'TABLE_BUNDLE',
  ShelterNeed: 'TABLE_SHELTERNEED',
  Claim: 'TABLE_CLAIM',
  Activity: 'TABLE_ACTIVITY',
  BundleEvent: 'TABLE_BUNDLEEVENT',
  VolunteerProfile: 'TABLE_VOLUNTEERPROFILE',
  Setting: 'TABLE_SETTING',
};

const doc = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true, convertClassInstanceToMap: true },
});

function tableName(t: TableName): string {
  const name = process.env[ENV_KEYS[t]];
  if (!name) throw new Error(`Missing env ${ENV_KEYS[t]} for table ${t}`);
  return name;
}

/** Builds expression fragments with unique placeholder names. */
class Expr {
  names: Record<string, string> = {};
  values: Record<string, unknown> = {};
  private n = 0;
  name(attr: string): string {
    const key = `#${attr.replace(/[^A-Za-z0-9_]/g, '_')}`;
    this.names[key] = attr;
    return key;
  }
  value(v: unknown): string {
    const key = `:v${this.n++}`;
    this.values[key] = v;
    return key;
  }
  condition(cond: WriteCondition | undefined, mustExist: boolean): string | undefined {
    const parts: string[] = [];
    if (mustExist || cond?.exists === true) parts.push(`attribute_exists(${this.name('id')})`);
    if (cond?.exists === false) parts.push(`attribute_not_exists(${this.name('id')})`);
    for (const [k, v] of Object.entries(cond?.equals ?? {})) {
      const nk = this.name(k);
      parts.push(v === null || v === undefined ? `(attribute_not_exists(${nk}) OR ${nk} = ${this.value(null)})` : `${nk} = ${this.value(v)}`);
    }
    for (const [k, vs] of Object.entries(cond?.oneOf ?? {})) {
      parts.push(`${this.name(k)} IN (${vs.map((v) => this.value(v)).join(', ')})`);
    }
    return parts.length ? parts.join(' AND ') : undefined;
  }
  attach<T extends object>(target: T): T {
    if (Object.keys(this.names).length) Object.assign(target, { ExpressionAttributeNames: this.names });
    if (Object.keys(this.values).length) Object.assign(target, { ExpressionAttributeValues: this.values });
    return target;
  }
}

function toTxEntry(item: TxItem): TxEntry {
  const e = new Expr();
  if (item.type === 'put') {
    const Put = {
      TableName: tableName(item.table),
      // __typename keeps rows identical to ones AppSync would have written.
      Item: { ...item.item, __typename: item.table },
      ConditionExpression: e.condition(item.condition, false),
    };
    return { Put: e.attach(Put) };
  }

  const sets: string[] = [];
  const removes: string[] = [];
  for (const [k, v] of Object.entries(item.set ?? {})) {
    if (v === null || v === undefined) removes.push(e.name(k));
    else sets.push(`${e.name(k)} = ${e.value(v)}`);
  }
  for (const [k, n] of Object.entries(item.increment ?? {})) {
    const nk = e.name(k);
    sets.push(`${nk} = if_not_exists(${nk}, ${e.value(0)}) + ${e.value(n)}`);
  }
  const UpdateExpression = [sets.length ? `SET ${sets.join(', ')}` : '', removes.length ? `REMOVE ${removes.join(', ')}` : '']
    .filter(Boolean)
    .join(' ');
  const Update = {
    TableName: tableName(item.table),
    Key: { id: item.id },
    UpdateExpression,
    // Updates never create items: the row must exist.
    ConditionExpression: e.condition(item.condition, true),
  };
  return { Update: e.attach(Update) };
}

export class DynamoStore implements Store {
  async get<T>(table: TableName, id: string): Promise<T | undefined> {
    // Strongly consistent: we decide based on what we read, so it must be the latest.
    const out = await doc.send(new GetCommand({ TableName: tableName(table), Key: { id }, ConsistentRead: true }));
    return out.Item as T | undefined;
  }

  async scan<T>(table: TableName): Promise<T[]> {
    const rows: T[] = [];
    let ExclusiveStartKey: Record<string, unknown> | undefined;
    do {
      const out = await doc.send(new ScanCommand({ TableName: tableName(table), ExclusiveStartKey, ConsistentRead: true }));
      rows.push(...((out.Items ?? []) as T[]));
      ExclusiveStartKey = out.LastEvaluatedKey;
    } while (ExclusiveStartKey);
    return rows;
  }

  async query<T>(table: TableName, spec: QuerySpec): Promise<T[]> {
    const e = new Expr();
    let KeyConditionExpression = `${e.name(spec.key[0])} = ${e.value(spec.key[1])}`;
    if (spec.sortLessThan) KeyConditionExpression += ` AND ${e.name(spec.sortLessThan[0])} < ${e.value(spec.sortLessThan[1])}`;
    const rows: T[] = [];
    let ExclusiveStartKey: Record<string, unknown> | undefined;
    do {
      const out = await doc.send(
        new QueryCommand(
          e.attach({
            TableName: tableName(table),
            IndexName: spec.index,
            KeyConditionExpression,
            ScanIndexForward: !spec.descending,
            Limit: spec.limit,
            ExclusiveStartKey,
          }),
        ),
      );
      rows.push(...((out.Items ?? []) as T[]));
      ExclusiveStartKey = spec.limit && rows.length >= spec.limit ? undefined : out.LastEvaluatedKey;
    } while (ExclusiveStartKey);
    return rows;
  }

  async transact(items: TxItem[], token?: string): Promise<void> {
    try {
      await doc.send(
        new TransactWriteCommand({
          TransactItems: items.map(toTxEntry),
          ClientRequestToken: token ? token.slice(0, 36) : undefined,
        }),
      );
    } catch (err) {
      if (err instanceof TransactionCanceledException || (err as { name?: string })?.name === 'TransactionCanceledException') {
        const reasons = ((err as TransactionCanceledException).CancellationReasons ?? []).map((r) => r.Code ?? 'None');
        throw new TransactionCancelled(reasons);
      }
      throw err;
    }
  }

  async remove(table: TableName, id: string): Promise<void> {
    await doc.send(new DeleteCommand({ TableName: tableName(table), Key: { id } }));
  }
}
