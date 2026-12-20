/**
 * claim-sweeper Lambda — triggered every 5 minutes by Amazon EventBridge.
 *  1. Releases pickups whose hold expired without being picked up.
 *  2. Runs the Warmth Recovery Radar and alerts administrators (SNS) about
 *     donations that have sat unclaimed past the idle threshold.
 */
import type { EventBridgeHandler } from 'aws-lambda';
import { expireStaleClaims, scanIdleInventory } from '../../../shared/ops';
import { publishNotice } from '../lib/notify';
import { DynamoStore } from '../lib/dynamoStore';

const store = new DynamoStore();

export const handler: EventBridgeHandler<'Scheduled Event', null, { expired: number; idleCode: string }> = async () => {
  const ctx = { store, actor: { id: 'system', name: 'Warmth Recovery Radar', isCoordinator: true }, notify: publishNotice };
  const result = await expireStaleClaims({ ...ctx, actor: { ...ctx.actor, name: 'Expiry sweeper' } });
  const radar = await scanIdleInventory(ctx);
  console.log(JSON.stringify({ sweeper: 'claim-sweeper', ...result, radar: radar.code }));
  return { ...result, idleCode: radar.code };
};
