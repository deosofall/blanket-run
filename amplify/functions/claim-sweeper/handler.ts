/**
 * claim-sweeper Lambda — triggered every 5 minutes by Amazon EventBridge.
 * Releases pickups whose hold expired without being picked up.
 */
import type { EventBridgeHandler } from 'aws-lambda';
import { expireStaleClaims } from '../../../shared/ops';
import { DynamoStore } from '../lib/dynamoStore';

const store = new DynamoStore();

export const handler: EventBridgeHandler<'Scheduled Event', null, { expired: number }> = async () => {
  const result = await expireStaleClaims({
    store,
    actor: { id: 'system', name: 'Expiry sweeper', isCoordinator: true },
  });
  console.log(JSON.stringify({ sweeper: 'claim-sweeper', ...result }));
  return result;
};
