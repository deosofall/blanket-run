import { defineFunction } from '@aws-amplify/backend';

/**
 * The only writer of stock. Handles every custom mutation in the schema.
 * `resourceGroupName: 'data'` places it in the data stack so it can be both an
 * AppSync resolver AND have read/write access to the model tables without a
 * circular CloudFormation dependency.
 */
export const stockOps = defineFunction({
  name: 'stock-ops',
  entry: './handler.ts',
  resourceGroupName: 'data',
  timeoutSeconds: 20,
  memoryMB: 512,
  runtime: 20,
  environment: {
    // Set to "true" to restrict need edits / demo seeding to the Cognito "coordinators" group.
    ENFORCE_ROLES: 'false',
  },
});
