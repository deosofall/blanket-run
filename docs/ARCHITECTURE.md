# Blanket Run: architecture deep-dive

This document is for studying how the project works: where each piece lives, what each AWS service does, and exactly how stock stays correct.

## 1. Request flow

```mermaid
sequenceDiagram
  autonumber
  participant P as Priya's phone
  participant S as Sam's phone
  participant A as AWS AppSync
  participant L as Lambda stock-ops
  participant D as DynamoDB

  par same instant
    P->>A: mutation claimBundle(BL-101, need N)
    S->>A: mutation claimBundle(BL-101, need N)
  end
  A->>L: invoke (Priya, Cognito sub)
  A->>L: invoke (Sam, Cognito sub)
  L->>D: GetItem bundle + need (strongly consistent)
  L->>D: GetItem bundle + need (strongly consistent)
  Note over L,D: both read AVAILABLE
  L->>D: TransactWriteItems [bundle if AVAILABLE, need if version=v, claim if new, activity]
  D-->>L: ✅ committed (Priya)
  L->>D: TransactWriteItems (Sam)
  D-->>L: ❌ TransactionCanceled [ConditionalCheckFailed, …]
  L->>D: GetItem bundle → claimedByName = Priya
  L->>D: Put activity "Double-claim prevented"
  L-->>A: OpResult {ok:true, CLAIMED}
  L-->>A: OpResult {ok:false, BUNDLE_TAKEN, "…claimed by Priya"}
  A-->>P: response + onStockChanged to all subscribers
  A-->>S: response + onStockChanged to all subscribers
```

## 2. AWS services and why each is here

| Service | Defined in | Role |
|---|---|---|
| **AWS Amplify Gen 2** | `amplify/` | Infrastructure-as-code in TypeScript (generates CDK/CloudFormation), local sandbox, typed client, hosting and CI/CD (`amplify.yml`). |
| **Amazon Cognito** | `amplify/auth/resource.ts` | Email sign-up/sign-in. Every API call carries a JWT; the Lambda trusts `identity.sub` (never a client-supplied id) for ownership checks. Group `coordinators` for optional role enforcement. |
| **AWS AppSync** | `amplify/data/resource.ts` | GraphQL API. Model `list/get` queries read DynamoDB directly. Custom mutations route to Lambda. `onStockChanged` subscription pushes every mutation's result to every client. |
| **Amazon DynamoDB** | `amplify/data/resource.ts` (models) | One table per model, on-demand billing. Three GSIs: `Claim.byNeed`, `Claim.byStatusExpiry`, `Activity.byFeed`. Transactions + condition expressions provide the concurrency guarantees. |
| **AWS Lambda: `stock-ops`** | `amplify/functions/stock-ops/` | The **only writer** of stock. Runs `shared/ops.ts` against `DynamoStore`. Placed in the `data` resource group to avoid a circular stack dependency (it is both an AppSync resolver and a table reader/writer). |
| **AWS Lambda: `claim-sweeper`** | `amplify/functions/claim-sweeper/` | Runs every 5 minutes via an **Amazon EventBridge** schedule (`schedule: 'every 5m'`). One indexed query finds `status = CLAIMED AND expiresAt < now`, then each claim is released transactionally. |

Model tables are **read-only for clients** (`allow.authenticated().to(['read'])`). Nobody can bypass the Lambda and write stock directly through the auto-generated mutations.

## 3. Data model

```mermaid
erDiagram
  CollectionPoint ||--o{ Bundle : holds
  Shelter ||--o{ ShelterNeed : asks
  Bundle ||--o| Claim : "active claim"
  ShelterNeed ||--o{ Claim : "pledged by"
  Claim }o--|| Shelter : "deliver to"
  Activity }o--|| Claim : "refId (optional)"

  Bundle {
    id label
    enum kind "BLANKET | JACKET"
    enum fit "ADULT | CHILD"
    int quantity
    enum status "AVAILABLE | CLAIMED | IN_TRANSIT | DELIVERED"
    id activeClaimId
    int version
  }
  ShelterNeed {
    enum kind
    enum fit "ADULT | CHILD | ANY"
    int requested
    int pledged "on active claims"
    int fulfilled "delivered"
    enum urgency
    enum status "OPEN | FILLED | CANCELLED"
    int revision "coordinator edits"
    int version "any write"
  }
  Claim {
    id bundleId
    id needId
    string volunteerId "Cognito sub"
    int quantity
    int pledged
    enum status "CLAIMED | PICKED_UP | DELIVERED | RELEASED | EXPIRED"
    enum alert "NEED_REDUCED | NEED_CANCELLED"
    id suggestedNeedId
    datetime expiresAt
  }
```

**Invariant**: for every request, `pledged = Σ claim.pledged over its active claims`, and `remaining = requested − pledged − fulfilled`. `remaining` goes negative only when a shelter reduces a request mid-route; those surplus units are exactly the ones flagged on claims.

### Two version counters on a request, and why

- `version` is bumped by **every** write, including volunteer pledges. Internal optimistic locking uses it: “pledge `min(bundle, remaining)` only if nothing changed since I read `remaining`”.
- `revision` is bumped **only by coordinator edits**. The editor sends the revision they saw. A volunteer claiming in the meantime does **not** cause a false conflict for the coordinator, but another coordinator's edit does.

## 4. Every transaction

| Operation | Items in the single `TransactWriteItems` | Conditions | On failure |
|---|---|---|---|
| `claimBundle` | Bundle update · Need update (`pledged += p`) · Claim put · Activity put | Bundle `status = AVAILABLE AND version = v`; Need `status = OPEN AND version = v`; Claim `attribute_not_exists(id)` | Item 0 failed → re-read; still free → retry, else **BUNDLE_TAKEN** + conflict event. Otherwise retry (≤4). |
| `releaseClaim` / expiry | Claim → RELEASED/EXPIRED · Bundle → AVAILABLE · Need `pledged -= p` · Activity | Claim `status = s AND version = v`; Bundle `activeClaimId = claim.id` | Retry; already closed → ALREADY_CLOSED |
| `markPickedUp` | Claim → PICKED_UP · Bundle → IN_TRANSIT · Activity | Claim `status = CLAIMED AND version = v`; Bundle `activeClaimId = claim.id` | CHANGED (e.g. expired a second earlier) |
| `confirmDelivery` | Claim → DELIVERED · Bundle → DELIVERED · Need (`fulfilled`, `pledged`, `status`) · Activity | Claim version; Bundle owner; Need `version = v` | Retry |
| `rerouteClaim` | Claim (new need, new pledge, clear alert) · Old need `pledged -= p` · New need `pledged += p'` · Activity | Claim version; new Need `status = OPEN AND version = v` | Retry |
| `updateNeed` | Need (requested/urgency/status, `revision += 1`) · N × flagged Claims (alert + suggestion) · Activity | `revision = expected` (checked before), Need `version = v`; each Claim `status IN (CLAIMED, PICKED_UP)` | STALE_NEED if revision moved; otherwise retry |

All updates also require `attribute_exists(id)`, so an update can never create a phantom row. The in-memory store enforces the same rule.

## 5. One rules engine, two stores

```
shared/ops.ts  ──uses──▶  Store interface (shared/store.ts)
                              ▲                     ▲
            amplify/functions/lib/dynamoStore.ts   shared/memoryStore.ts
                (Lambda → DynamoDB)                (browser Demo Mode, tests)
```

`Store` exposes only what DynamoDB can do: `get`, `scan`, `query(index)`, `transact(items, token)`. `TxItem` conditions (`exists`, `equals`, `oneOf`) map 1:1 to `ConditionExpression` syntax. `TransactionCancelled.reasons` mirrors DynamoDB's `CancellationReasons`. That is why the browser demo is a faithful model of the cloud behaviour and not a mock with different rules.

Demo Mode adds cross-tab correctness. Each commit takes a **Web Lock**, re-reads the latest state from `localStorage`, checks conditions, writes, then notifies other tabs over a **BroadcastChannel**. Two tabs behave like two phones hitting DynamoDB.

## 6. Frontend

- `src/main.tsx` picks the mode. `import.meta.glob('../amplify_outputs.json')` lets the build succeed with or without a deployed backend.
- `src/state/AppContext.tsx` holds a full **snapshot** of all six tables, refreshed after each mutation and on every `onStockChanged` event (debounced 250 ms). It polls every 30 s as a safety net for sweeper-initiated changes. The data set for a city drive is small, so this keeps the client simple and always consistent.
- `run(label, fn)` wraps every action. It shows a success toast, a *conflict* toast (purple shield) for expected races, or an error toast, then refreshes.
- `ClaimModal` creates its `requestId` once per open dialog, so double-clicks and network retries are idempotent.
- `NeedEditor` keeps the editor's values when a `STALE_NEED` comes back, shows what the other coordinator changed, and re-bases on the latest revision.

## 7. Tests

`tests/ops.test.ts` runs the real operations against `MemoryStore` with a read delay, so concurrent calls genuinely interleave:

- 2 volunteers → exactly one `CLAIMED`, one `BUNDLE_TAKEN`; need pledged once; conflict event logged
- 10 volunteers racing → still exactly one claim
- same `requestId` twice → one claim (idempotent)
- two bundles racing for the last units → `pledged ≤ requested`
- need reduced mid-route → claim flagged with a suggestion; reroute moves the pledge
- two coordinators → second gets `STALE_NEED`
- volunteer cannot edit needs when roles are enforced; cannot release someone else's claim
- full lifecycle (claim → pickup → deliver) and hold expiry

## 8. Ideas for next steps

- SMS/WhatsApp alerts for mid-route changes (Amazon SNS / End User Messaging)
- Shelter staff self-service accounts that can only edit their own shelter's requests (owner-based auth)
- Route batching: suggest several bundles from one collection point in one trip
- Photo proof of delivery (Amazon S3 via Amplify Storage)
- DynamoDB Streams → analytics on what is needed where, across the season
