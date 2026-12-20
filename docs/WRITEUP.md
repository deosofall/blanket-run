# Blanket Run: Winter Hacks 2026 writeup (draft)

> Draft for the submission form. Edit it into your own words, and fill in the bracketed parts.

## The problem

Every winter, student groups, resident associations and gurdwaras collect thousands of blankets and jackets. The bottleneck is not donations. It is **coordination**. Stock is tracked in WhatsApp groups and spreadsheets, so:

- two volunteers drive to the same collection point for the same bag,
- a shelter that needed 40 blankets at 6 pm gets 70 by 10 pm while another gets none,
- and when a shelter calls to say “we're covered now”, the volunteer already in an auto-rickshaw with 12 blankets never hears about it.

**Who it's for:** volunteer coordinators and the volunteers doing pickups during a winter drive, plus shelter caretakers posting what they need. **Why this season:** cold-wave nights are when requests change fastest and mistakes cost the most.

## What we built

**Blanket Run** is a warm, illustrated web app (design theme: *Warmth in Motion*) with these pages:

1. **Home**: what the drive is, how it works, live previews of collection points and urgent shelters, an animated delivery journey, and live impact numbers.
2. **Dashboard**: blankets and jackets available, active collection points, pending requests, available pickups and completed deliveries, plus urgent needs, recent activity, an inventory overview and a live map.
3. **Collection points**: each point's blankets, jackets, total, last update and stock level. Cards unfold to show every sealed bundle. Managers log new donations.
4. **Shelter requests**: blankets and jackets requested per shelter, priority, request date and a delivered / on the way / still needed bar. Administrators post and update requests.
5. **Volunteer pickups**: every bundle as a pickup card (ID, route, quantities, priority, status, volunteer), filtered by Available, My pickups, In progress and Completed. *Claim* ranks shelters by urgency, how much of the bundle is useful there, and distance.
6. **Pickup tracking**: a five-step tracker (available → assigned → collected → on the way → delivered) with an animated van on the route. If a shelter changes its request mid-route, the volunteer gets one-tap **reroute to the suggested shelter**, **deliver anyway**, or **return to stock**.
7. **Safety lab**: triggers the two hard problems live against the real backend, so anyone can see the guarantees hold.

Three roles (Volunteer, Collection Point Manager, Administrator) map to Cognito groups and are enforced in the Lambda.

On top of that, four **Smart Warmth** modules work as one system:
- **Warmth Intelligence Engine**: an explainable 0–100 priority score per shelter (shortage, days of stock left, live weather, urgency, data freshness) with a confidence rating, plus Silent Need Detection that asks for verification instead of guessing.
- **Donation Rescue Network**: reroute suggestions the volunteer must approve, admin proposals and overrides, and Rescue Relay handovers between volunteers.
- **Digital Blanket Passport**: a QR code and an append-only history for every bundle, written in the same DynamoDB transaction as each change.
- **Warmth Recovery Radar**: finds donations sitting idle, matches them to shelters with a reason, and alerts admins through Amazon SNS.

### The hard part

- **Same bundle, two volunteers:** each claim is one DynamoDB transaction. The bundle flips only if it is still `AVAILABLE`, the shelter's pledge count moves only if the request is unchanged, and the claim is created, all or nothing. The loser is told who got it. A client request id doubles as the DynamoDB `ClientRequestToken`, so retries can't double-book.
- **Needs change mid-route:** updating a request recalculates what is already on the way and, in the same transaction, flags the newest in-flight pickups with an alert and a ranked alternative shelter. Coordinator edits carry a `revision`, so two coordinators can't overwrite each other.
- **Forgotten claims:** a scheduled Lambda returns 90-minute-old unpicked holds to stock.

## Where AWS fits

| AWS service | What it does in Blanket Run |
|---|---|
| **AWS Amplify (Gen 2)** | Whole backend as TypeScript code, personal cloud sandbox, typed data client, Amplify Hosting CI/CD |
| **AWS Lambda** | `stock-ops`: every stock write as a conditional transaction. `claim-sweeper`: scheduled expiry of stale holds |
| **Amazon DynamoDB** | Six tables, three GSIs, `TransactWriteItems` with condition expressions and idempotency tokens |
| **AWS AppSync** | GraphQL reads, Lambda-backed custom mutations, and the `onStockChanged` real-time subscription |
| **Amazon Cognito** | Volunteer sign-up/sign-in; the verified user id is what the Lambda uses to decide who may change a pickup |
| **Amazon EventBridge** | 5-minute schedule for the sweeper (expired holds + Recovery Radar scan) |
| **Amazon SNS** | Alerts topic for critical requests, reroute proposals, handovers and idle stock |

The demo video shows: [the Amplify sandbox deploying / the Amplify console] · [the DynamoDB items changing during a race] · [CloudWatch logs of the stock-ops Lambda] · two browsers with two Cognito accounts racing for one bundle.

## How it was built

- React 19 + TypeScript + Vite frontend, Leaflet/OpenStreetMap map.
- The business rules are written once in `shared/ops.ts` and run in the Lambda and, for offline demos, in the browser against a DynamoDB-like in-memory store.
- Vitest suite (26 tests) with concurrency tests (including 10 volunteers racing for one bundle and two volunteers accepting the same handover) and the full 14-step workflow.

## AI tools used

- **Claude Code** (Anthropic): used to scaffold the project, write code and tests, and draft documentation. [Describe what you changed, reviewed, or wrote yourself.]

## Links

- Repository: [link]
- Demo video (YouTube, < 3 min): [link]
- Live app (optional): [link]
