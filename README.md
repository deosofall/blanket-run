# Blanket Run ❄️

**Turn a pile of donated blankets and jackets into useful deliveries, without ever double-booking a bundle.**

Blanket Run is a real-time coordination board for volunteer groups running winter clothing drives. It shows:

- **what each collection point has**: sealed bundles of blankets and jackets, by size and condition
- **what nearby shelters have asked for**: requests with urgency, and how much is delivered, on the way, and still needed
- **which pickups volunteers have claimed**: live on a map, from collection point to shelter

It is built on **AWS Amplify Gen 2, AWS Lambda and Amazon DynamoDB** (plus Cognito, AppSync and EventBridge, which Amplify sets up).

> Built for **Winter Hacks 2026** (WeMakeDevs × AWS Builder Center), project idea *“Blanket Run”*.

---

## The hard part, solved

> *“Keeping stock accurate when two volunteers claim the same bundle or a shelter's needs change mid-route.”*

| Problem | How Blanket Run handles it |
|---|---|
| **Two volunteers tap “Claim” on the same bundle at the same moment** | Every claim is **one DynamoDB `TransactWriteItems`** that (1) flips the bundle `AVAILABLE → CLAIMED` *only if it is still AVAILABLE*, (2) adds the pledge to the shelter request *only if the request has not changed since it was read* (`version` check), and (3) creates the claim. All three succeed or none do. The loser gets a friendly “Priya got there first” answer, and a *double-claim prevented* event appears in everyone's activity feed. |
| **A flaky connection resends the same claim** | The client generates a request id per claim attempt. It becomes the claim's primary key **and** the DynamoDB `ClientRequestToken`, so a retry can never book twice. |
| **Two bundles race for the last few units a shelter needs** | The request's `version` condition makes the second transaction fail. The Lambda re-reads and retries (up to 4 times) and pledges only what is still needed. A request can never be over-pledged. |
| **A shelter's needs change while a volunteer is on the road** | `updateNeed` recomputes what is already on the way. If it now exceeds the request, the newest in-flight pickups are flagged **in the same transaction** with an alert and a suggested alternative shelter, ranked by urgency, usefulness and distance. The volunteer chooses: **reroute**, **deliver anyway**, or **return to stock**. |
| **Two coordinators edit the same request at once** | Each request has a `revision`. An edit made against an old revision is rejected with `STALE_NEED` and the latest values, so nobody silently overwrites anybody. |
| **Someone claims a bundle and never shows up** | A **scheduled Lambda** (EventBridge, every 5 minutes) releases claims not picked up within 90 minutes, back into stock. |
| **Everyone needs to see changes instantly** | Every write is an AppSync mutation, and the **`onStockChanged` subscription** fans the result out to every open screen over WebSockets. |

The rules live in **one place** (`shared/ops.ts`) and run unchanged inside the Lambda (against DynamoDB) and in the browser's Demo Mode (against a DynamoDB-like in-memory store). The **Race lab** screen lets anyone trigger both races live.

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser["React app (Vite) · Amplify Hosting"]
    UI[Live board · Stock · Shelters · My runs · Race lab]
  end

  UI -- "sign in" --> Cognito[(Amazon Cognito<br/>user pool)]
  UI -- "reads: list/get" --> AppSync[AWS AppSync<br/>GraphQL API]
  UI -- "writes: custom mutations" --> AppSync
  AppSync -- "onStockChanged<br/>(WebSocket)" --> UI

  AppSync -- "model resolvers" --> DDB[(Amazon DynamoDB<br/>CollectionPoint · Shelter · Bundle<br/>ShelterNeed · Claim · Activity)]
  AppSync -- "claimBundle, updateNeed, …" --> StockOps[[AWS Lambda<br/>stock-ops]]
  StockOps -- "TransactWriteItems<br/>with conditions" --> DDB

  EB[Amazon EventBridge<br/>every 5 min] --> Sweeper[[AWS Lambda<br/>claim-sweeper]]
  Sweeper -- "query byStatusExpiry,<br/>release stale holds" --> DDB
```

More detail, including every transaction and its conditions: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Run it in 1 minute (no AWS account needed)

```bash
npm install
npm run dev
```

Open http://localhost:5173. With no backend deployed, the app starts in **Demo Mode**: a demo city (Delhi: 5 collection points, 6 shelters, 16 bundles, 10 requests) loads into your browser, and the same operations code the Lambda runs handles every action.

**Try this:**
1. Open **Race lab** → *Race for BL-101*: two volunteers claim the same bundle in the same instant. One wins, one is told who won, and the request is pledged **once**.
2. Race lab → *Run the scenario*: you pick up a bundle, then the shelter cuts its request. Your pickup is flagged with a reroute suggestion. Open **My runs** to reroute it.
3. Open a **second browser tab**. It becomes a different volunteer (switch persona top-right). Claim something in one tab and watch the other update.

Add `?demo` to the URL to force Demo Mode even after you deploy a backend.

---

## Deploy the real AWS backend

**Prerequisites:** Node.js 20+, an AWS account, and local AWS credentials. Set them up with `aws configure`, or follow the [Amplify Gen 2 account setup](https://docs.amplify.aws/react/start/account-setup/). The IAM user needs the `AmplifyBackendDeployFullAccess` policy.

### Option A: personal cloud sandbox (best for development and the demo video)

```bash
npx ampx sandbox          # deploys Cognito + AppSync + DynamoDB + both Lambdas, writes amplify_outputs.json
npm run dev               # in a second terminal
```

The app detects `amplify_outputs.json` and switches to **Live on AWS** mode:

1. Create an account. Cognito emails you a verification code.
2. Click **Load demo city** in the sidebar. This calls the `seedDemoData` mutation and the Lambda writes the data to DynamoDB.
3. Everything now goes through AppSync → Lambda → DynamoDB. Open the app in two browsers with two accounts to see real-time sync and real conflicts.

Remove it when you're done: `npx ampx sandbox delete`.

### Option B: Amplify Hosting (public URL, CI/CD)

1. Push this repository to GitHub.
2. AWS Console → **AWS Amplify** → *Create new app* → GitHub → pick the repo and branch.
3. Amplify reads [`amplify.yml`](amplify.yml), deploys the backend with `ampx pipeline-deploy`, builds the frontend and serves it on an `*.amplifyapp.com` URL.

### Roles (optional)

By default any signed-in user can post and edit shelter requests, which keeps judging and demos frictionless. To restrict this to coordinators:

1. Set `ENFORCE_ROLES: 'true'` in [`amplify/functions/stock-ops/resource.ts`](amplify/functions/stock-ops/resource.ts), and `VITE_ENFORCE_ROLES=true` for the frontend build.
2. In the Cognito console, add trusted users to the **`coordinators`** group.

Volunteers can always claim, pick up, deliver, reroute and release **their own** pickups. The Lambda checks the Cognito `sub`.

### Cost

Everything used here is serverless and pay-per-request. A hackathon or small volunteer group stays within the AWS Free Tier: DynamoDB on-demand, Lambda, AppSync, Cognito, and EventBridge at 288 invocations a day.

---

## Project structure

```
blanket-run/
├─ amplify/                         ← AWS backend (Amplify Gen 2, TypeScript CDK)
│  ├─ backend.ts                    ← wires auth + data + functions, grants table access
│  ├─ auth/resource.ts              ← Cognito: email sign-in, "coordinators" group
│  ├─ data/resource.ts              ← GraphQL schema: 6 DynamoDB models, 10 custom mutations, 1 subscription
│  ├─ data/onStockChanged.js        ← AppSync JS resolver for the real-time subscription
│  └─ functions/
│     ├─ stock-ops/                 ← Lambda: every write (claim, release, deliver, reroute, update need…)
│     ├─ claim-sweeper/             ← Lambda on an EventBridge schedule: expires stale holds
│     └─ lib/dynamoStore.ts         ← translates the shared Store interface into DynamoDB calls
├─ shared/                          ← framework-free business logic, used by Lambda AND browser
│  ├─ domain.ts                     ← types + pure helpers (matching, ranking, which claims to flag)
│  ├─ ops.ts                        ← ★ the race-safe operations
│  ├─ store.ts                      ← Store interface shaped like DynamoDB (conditions, transactions)
│  ├─ memoryStore.ts                ← in-memory DynamoDB emulator (Demo Mode + tests)
│  └─ seed.ts                       ← demo city
├─ src/                             ← React 19 frontend
│  ├─ main.tsx · cloudRoot.tsx      ← picks Demo Mode or Cloud mode (Cognito Authenticator)
│  ├─ api/cloudApi.ts               ← Amplify Data client: models, mutations, subscription
│  ├─ api/demoApi.ts                ← same API in the browser (localStorage + Web Locks + BroadcastChannel)
│  ├─ state/AppContext.tsx          ← snapshot, live refresh, toasts
│  ├─ views/                        ← Dashboard, StockView, SheltersView, MyRunsView, RaceLabView
│  └─ components/                   ← MapView (Leaflet), modals, feed, UI kit
├─ tests/ops.test.ts                ← concurrency tests (10 volunteers racing, idempotency, mid-route…)
├─ docs/                            ← architecture, hackathon writeup, demo video script
└─ amplify.yml                      ← Amplify Hosting build spec
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the app (Demo Mode, or Cloud mode if `amplify_outputs.json` exists) |
| `npm test` | Run the concurrency and lifecycle tests (Vitest) |
| `npm run build` | Type-check and build for production |
| `npm run sandbox` | Deploy a personal AWS sandbox backend (`npx ampx sandbox`) |
| `npm run sandbox:delete` | Tear the sandbox down |

## Tech

React 19 · TypeScript · Vite · Leaflet + OpenStreetMap · AWS Amplify Gen 2 · AWS AppSync · AWS Lambda (Node 20) · Amazon DynamoDB · Amazon Cognito · Amazon EventBridge · Vitest

## Credits

- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, rendered with [Leaflet](https://leafletjs.com) (BSD-2) and [react-leaflet](https://react-leaflet.js.org) (Hippocratic License 2.1).
- AWS Amplify libraries and UI components (Apache-2.0).
- Demo locations are approximate and the shelter names are illustrative.
- Built with the help of an AI coding assistant (Claude Code). See [docs/WRITEUP.md](docs/WRITEUP.md).
