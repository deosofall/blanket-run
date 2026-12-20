/**
 * Amazon SNS delivery for operation alerts. Best-effort by design: the shared
 * operations call this through ctx.notify inside a try/catch, so a failed
 * notification never undoes or blocks a stock change.
 */
import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import type { Notice } from '../../../shared/ops';

const sns = new SNSClient({});

export async function publishNotice(n: Notice): Promise<void> {
  const TopicArn = process.env.ALERTS_TOPIC_ARN;
  if (!TopicArn) return;
  await sns.send(
    new PublishCommand({
      TopicArn,
      Subject: `Blanket Run: ${n.subject}`.slice(0, 99),
      Message: n.message,
      MessageAttributes: {
        audience: { DataType: 'String', StringValue: n.audience },
        kind: { DataType: 'String', StringValue: n.kind },
      },
    }),
  );
}
