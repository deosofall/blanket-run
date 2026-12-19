import { defineBackend } from '@aws-amplify/backend';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { auth } from './auth/resource';
import { data } from './data/resource';
import { stockOps } from './functions/stock-ops/resource';
import { claimSweeper } from './functions/claim-sweeper/resource';

/**
 * Blanket Run backend (AWS Amplify Gen 2):
 *   - Amazon Cognito  → volunteer sign-in (auth)
 *   - AWS AppSync     → GraphQL API + real-time subscriptions (data)
 *   - Amazon DynamoDB → one table per model (data)
 *   - AWS Lambda      → stock-ops (transactional writes) + claim-sweeper (scheduled)
 *   - Amazon EventBridge → runs claim-sweeper every 5 minutes
 */
const backend = defineBackend({ auth, data, stockOps, claimSweeper });

const TABLES = ['CollectionPoint', 'Shelter', 'Bundle', 'ShelterNeed', 'Claim', 'Activity'] as const;

for (const fn of [backend.stockOps, backend.claimSweeper]) {
  for (const model of TABLES) {
    const table = backend.data.resources.tables[model];
    table.grantReadWriteData(fn.resources.lambda);
    // Explicit permission for the secondary indexes (byNeed, byStatusExpiry, byFeed).
    fn.resources.lambda.addToRolePolicy(
      new PolicyStatement({ actions: ['dynamodb:Query'], resources: [`${table.tableArn}/index/*`] }),
    );
    fn.addEnvironment(`TABLE_${model.toUpperCase()}`, table.tableName);
  }
}
