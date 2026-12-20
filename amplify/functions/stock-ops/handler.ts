/**
 * stock-ops Lambda — AppSync resolver for every Blanket Run mutation.
 *
 * AppSync calls this with { fieldName, arguments, identity }. We build an
 * Actor from the Cognito identity, route to the matching shared operation and
 * return its OpResult (AppSync then fans it out on `onStockChanged`).
 */
import type { AppSyncIdentityCognito, AppSyncResolverEvent } from 'aws-lambda';
import { type OperationName, operations } from '../../../shared/ops';
import type { Actor, OpResult } from '../../../shared/domain';
import { DynamoStore } from '../lib/dynamoStore';
import { publishNotice } from '../lib/notify';

const store = new DynamoStore();

type Args = Record<string, unknown> & { actorName?: string | null };

/**
 * Amplify Gen 2's `a.handler.function` sends `{ typeName, fieldName, arguments, identity, ... }`
 * with the field name at the top level; a direct AppSync Lambda resolver nests it under `info`.
 */
type ResolverEvent = AppSyncResolverEvent<Args> & { fieldName?: string };

export const handler = async (event: ResolverEvent) => {
  const field = (event.fieldName ?? event.info?.fieldName) as OperationName;
  const identity = event.identity as AppSyncIdentityCognito | null;
  const groups = identity?.groups ?? [];

  const actor: Actor = {
    id: identity?.sub ?? 'anonymous',
    // Display name comes from the client (preferred_username / email); identity is from the verified token.
    name: (event.arguments.actorName || identity?.username || 'Volunteer').toString().slice(0, 60),
    isCoordinator: groups.includes('coordinators'),
    isManager: groups.includes('managers'),
  };

  const op = operations[field];
  if (!op) {
    return toGraphQL({ ok: false, code: 'UNKNOWN_OPERATION', message: `Unknown operation ${field}`, operation: field, at: new Date().toISOString() });
  }

  const { actorName: _ignored, ...input } = event.arguments;
  try {
    const result = await op({ store, actor, enforceRoles: process.env.ENFORCE_ROLES === 'true', notify: publishNotice }, input);
    console.log(JSON.stringify({ field, actor: actor.id, code: result.code, ok: result.ok }));
    return toGraphQL(result);
  } catch (err) {
    console.error('stock-ops failure', field, err);
    return toGraphQL({ ok: false, code: 'SERVER_ERROR', message: 'Something went wrong on our side. Please retry.', operation: field, at: new Date().toISOString() });
  }
};

/** AWSJSON fields must be sent as JSON strings. */
function toGraphQL(r: OpResult) {
  return { ...r, data: r.data === undefined ? null : JSON.stringify(r.data) };
}
