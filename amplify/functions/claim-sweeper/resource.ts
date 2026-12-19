import { defineFunction } from '@aws-amplify/backend';

/**
 * Runs on an EventBridge schedule. Any pickup that was CLAIMED but never picked
 * up within CLAIM_HOLD_MINUTES is released, so forgotten claims cannot lock stock.
 */
export const claimSweeper = defineFunction({
  name: 'claim-sweeper',
  entry: './handler.ts',
  resourceGroupName: 'data',
  schedule: 'every 5m',
  timeoutSeconds: 60,
  runtime: 20,
});
