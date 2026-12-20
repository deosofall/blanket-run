import { defineBackend } from '@aws-amplify/backend';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { Topic } from 'aws-cdk-lib/aws-sns';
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
 *   - Amazon EventBridge → runs claim-sweeper every 5 minutes (expiry + Warmth Recovery Radar)
 *   - Amazon SNS      → "BlanketRunAlerts" topic for critical requests, reroutes, handovers, idle stock
 */
const backend = defineBackend({ auth, data, stockOps, claimSweeper });

const TABLES = ['CollectionPoint', 'Shelter', 'Bundle', 'ShelterNeed', 'Claim', 'Activity', 'BundleEvent', 'VolunteerProfile', 'Setting'] as const;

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

// Amazon SNS: one alerts topic. Subscribe coordinators' emails or phones in the SNS console
// (or add an EmailSubscription here). Each message carries an `audience` attribute
// (ADMINS / VOLUNTEERS) so subscriptions can filter.
const alertsStack = backend.createStack('alerts');
const alertsTopic = new Topic(alertsStack, 'BlanketRunAlerts', { displayName: 'Blanket Run alerts' });
for (const fn of [backend.stockOps, backend.claimSweeper]) {
  alertsTopic.grantPublish(fn.resources.lambda);
  fn.addEnvironment('ALERTS_TOPIC_ARN', alertsTopic.topicArn);
}
backend.addOutput({ custom: { alertsTopicArn: alertsTopic.topicArn } });
