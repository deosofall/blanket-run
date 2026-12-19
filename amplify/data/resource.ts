import { type ClientSchema, a, defineData } from '@aws-amplify/backend';
import { stockOps } from '../functions/stock-ops/resource';

/**
 * Blanket Run data model (AWS AppSync GraphQL API + one DynamoDB table per model).
 *
 * READS go straight through AppSync to DynamoDB (generated list/get resolvers).
 * WRITES that touch stock all go through the `stock-ops` Lambda as custom
 * mutations, because they need multi-item DynamoDB transactions with
 * conditions — that is how double-claims are made impossible.
 *
 * Every custom mutation returns `OpResult`, and the `onStockChanged`
 * subscription fires for all of them, so every open screen updates live.
 */

const ItemKind = a.enum(['BLANKET', 'JACKET']);
const Fit = a.enum(['ADULT', 'CHILD', 'ANY']);
const Urgency = a.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
const NeedStatus = a.enum(['OPEN', 'FILLED', 'CANCELLED']);

const schema = a.schema({
  ItemKind,
  Fit,
  Urgency,
  NeedStatus,
  BundleStatus: a.enum(['AVAILABLE', 'CLAIMED', 'IN_TRANSIT', 'DELIVERED']),
  ClaimStatus: a.enum(['CLAIMED', 'PICKED_UP', 'DELIVERED', 'RELEASED', 'EXPIRED']),
  ClaimAlert: a.enum(['NEED_REDUCED', 'NEED_CANCELLED']),
  BundleCondition: a.enum(['NEW', 'GOOD', 'WORN']),
  Severity: a.enum(['INFO', 'SUCCESS', 'WARNING', 'CONFLICT']),

  // ---------------------------------------------------------------- models
  CollectionPoint: a
    .model({
      name: a.string().required(),
      address: a.string().required(),
      neighborhood: a.string(),
      lat: a.float().required(),
      lng: a.float().required(),
      hours: a.string(),
      contact: a.string(),
      version: a.integer().required(),
    })
    .authorization((allow) => [allow.authenticated().to(['read'])]),

  Shelter: a
    .model({
      name: a.string().required(),
      address: a.string().required(),
      lat: a.float().required(),
      lng: a.float().required(),
      contact: a.string(),
      beds: a.integer(),
      version: a.integer().required(),
    })
    .authorization((allow) => [allow.authenticated().to(['read'])]),

  Bundle: a
    .model({
      collectionPointId: a.id().required(),
      label: a.string().required(),
      kind: a.ref('ItemKind').required(),
      fit: a.ref('Fit').required(),
      quantity: a.integer().required(),
      condition: a.ref('BundleCondition').required(),
      notes: a.string(),
      status: a.ref('BundleStatus').required(),
      activeClaimId: a.id(),
      claimedByName: a.string(),
      version: a.integer().required(),
    })
    .authorization((allow) => [allow.authenticated().to(['read'])]),

  ShelterNeed: a
    .model({
      shelterId: a.id().required(),
      kind: a.ref('ItemKind').required(),
      fit: a.ref('Fit').required(),
      requested: a.integer().required(),
      pledged: a.integer().required(),
      fulfilled: a.integer().required(),
      urgency: a.ref('Urgency').required(),
      status: a.ref('NeedStatus').required(),
      note: a.string(),
      updatedByName: a.string(),
      revision: a.integer().required(),
      version: a.integer().required(),
    })
    .authorization((allow) => [allow.authenticated().to(['read'])]),

  Claim: a
    .model({
      bundleId: a.id().required(),
      needId: a.id().required(),
      shelterId: a.id().required(),
      collectionPointId: a.id().required(),
      volunteerId: a.string().required(),
      volunteerName: a.string().required(),
      quantity: a.integer().required(),
      pledged: a.integer().required(),
      status: a.ref('ClaimStatus').required(),
      alert: a.ref('ClaimAlert'),
      alertMessage: a.string(),
      suggestedNeedId: a.id(),
      expiresAt: a.datetime().required(),
      pickedUpAt: a.datetime(),
      deliveredAt: a.datetime(),
      deliveredQuantity: a.integer(),
      version: a.integer().required(),
    })
    .secondaryIndexes((index) => [
      index('needId').name('byNeed'),
      // Lets the sweeper find "CLAIMED and expiresAt < now" with one Query.
      index('status').sortKeys(['expiresAt']).name('byStatusExpiry'),
    ])
    .authorization((allow) => [allow.authenticated().to(['read'])]),

  Activity: a
    .model({
      feed: a.string().required(),
      type: a.string().required(),
      message: a.string().required(),
      actorName: a.string().required(),
      severity: a.ref('Severity').required(),
      refId: a.string(),
      createdAt: a.datetime().required(),
    })
    .secondaryIndexes((index) => [index('feed').sortKeys(['createdAt']).name('byFeed').queryField('listActivityByFeed')])
    .authorization((allow) => [allow.authenticated().to(['read'])]),

  // ---------------------------------------------------------- custom ops
  OpResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    operation: a.string().required(),
    entityId: a.string(),
    actorName: a.string(),
    data: a.json(),
    at: a.string().required(),
  }),

  claimBundle: a
    .mutation()
    .arguments({ bundleId: a.id().required(), needId: a.id().required(), requestId: a.string(), actorName: a.string() })
    .returns(a.ref('OpResult'))
    .handler(a.handler.function(stockOps))
    .authorization((allow) => [allow.authenticated()]),

  releaseClaim: a
    .mutation()
    .arguments({ claimId: a.id().required(), reason: a.string(), actorName: a.string() })
    .returns(a.ref('OpResult'))
    .handler(a.handler.function(stockOps))
    .authorization((allow) => [allow.authenticated()]),

  markPickedUp: a
    .mutation()
    .arguments({ claimId: a.id().required(), actorName: a.string() })
    .returns(a.ref('OpResult'))
    .handler(a.handler.function(stockOps))
    .authorization((allow) => [allow.authenticated()]),

  confirmDelivery: a
    .mutation()
    .arguments({ claimId: a.id().required(), deliveredQuantity: a.integer(), actorName: a.string() })
    .returns(a.ref('OpResult'))
    .handler(a.handler.function(stockOps))
    .authorization((allow) => [allow.authenticated()]),

  rerouteClaim: a
    .mutation()
    .arguments({ claimId: a.id().required(), newNeedId: a.id().required(), actorName: a.string() })
    .returns(a.ref('OpResult'))
    .handler(a.handler.function(stockOps))
    .authorization((allow) => [allow.authenticated()]),

  acknowledgeAlert: a
    .mutation()
    .arguments({ claimId: a.id().required(), actorName: a.string() })
    .returns(a.ref('OpResult'))
    .handler(a.handler.function(stockOps))
    .authorization((allow) => [allow.authenticated()]),

  updateNeed: a
    .mutation()
    .arguments({
      needId: a.id().required(),
      expectedRevision: a.integer().required(),
      requested: a.integer(),
      urgency: a.string(),
      status: a.string(),
      note: a.string(),
      actorName: a.string(),
    })
    .returns(a.ref('OpResult'))
    .handler(a.handler.function(stockOps))
    .authorization((allow) => [allow.authenticated()]),

  createNeed: a
    .mutation()
    .arguments({
      shelterId: a.id().required(),
      kind: a.string().required(),
      fit: a.string().required(),
      requested: a.integer().required(),
      urgency: a.string().required(),
      note: a.string(),
      actorName: a.string(),
    })
    .returns(a.ref('OpResult'))
    .handler(a.handler.function(stockOps))
    .authorization((allow) => [allow.authenticated()]),

  addBundle: a
    .mutation()
    .arguments({
      collectionPointId: a.id().required(),
      kind: a.string().required(),
      fit: a.string().required(),
      quantity: a.integer().required(),
      condition: a.string().required(),
      label: a.string(),
      notes: a.string(),
      actorName: a.string(),
    })
    .returns(a.ref('OpResult'))
    .handler(a.handler.function(stockOps))
    .authorization((allow) => [allow.authenticated()]),

  seedDemoData: a
    .mutation()
    .arguments({ reset: a.boolean(), actorName: a.string() })
    .returns(a.ref('OpResult'))
    .handler(a.handler.function(stockOps))
    .authorization((allow) => [allow.authenticated()]),

  // Real-time fan-out: fires after ANY of the mutations above.
  onStockChanged: a
    .subscription()
    .for([
      a.ref('claimBundle'),
      a.ref('releaseClaim'),
      a.ref('markPickedUp'),
      a.ref('confirmDelivery'),
      a.ref('rerouteClaim'),
      a.ref('acknowledgeAlert'),
      a.ref('updateNeed'),
      a.ref('createNeed'),
      a.ref('addBundle'),
      a.ref('seedDemoData'),
    ])
    .handler(a.handler.custom({ entry: './onStockChanged.js' }))
    .authorization((allow) => [allow.authenticated()]),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'userPool',
  },
});
