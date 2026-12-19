# Blanket Run: Winter Hacks 2026 writeup (draft)

> Draft for the submission form. Edit it into your own words, and fill in the bracketed parts.

## The problem

Every winter, student groups, resident associations and gurdwaras collect thousands of blankets and jackets. The bottleneck is not donations. It is **coordination**. Stock is tracked in WhatsApp groups and spreadsheets, so:

- two volunteers drive to the same collection point for the same bag,
- a shelter that needed 40 blankets at 6 pm gets 70 by 10 pm while another gets none,
- and when a shelter calls to say “we're covered now”, the volunteer already in an auto-rickshaw with 12 blankets never hears about it.

**Who it's for:** volunteer coordinators and the volunteers doing pickups during a winter drive, plus shelter caretakers posting what they need. **Why this season:** cold-wave nights are when requests change fastest and mistakes cost the most.

## What we built

**Blanket Run** is a live board with five screens:

1. **Live board**: stock, outstanding needs, pickups in progress, deliveries today and double-claims prevented, on a map with active routes and a live activity feed.
2. **Collection points**: every sealed bundle (kind, size, quantity, condition). *Claim* ranks shelters by urgency, how much of the bundle is useful there, and distance.
3. **Shelters**: each request shows a bar of delivered / on the way / still needed (and red surplus if the shelter cut the request mid-route). Coordinators post and update requests.
4. **My runs**: a volunteer's pickups as claim → picked up → delivered, with a hold timer. When a shelter changes its request mid-route, the card turns red with one-tap **reroute to the suggested shelter**, **deliver anyway**, or **return to stock**.
5. **Race lab**: triggers the two hard problems live against the real backend, so anyone can see the guarantees hold.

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
| **Amazon EventBridge** | 5-minute schedule for the sweeper |

The demo video shows: [the Amplify sandbox deploying / the Amplify console] · [the DynamoDB items changing during a race] · [CloudWatch logs of the stock-ops Lambda] · two browsers with two Cognito accounts racing for one bundle.

## How it was built

- React 19 + TypeScript + Vite frontend, Leaflet/OpenStreetMap map.
- The business rules are written once in `shared/ops.ts` and run in the Lambda and, for offline demos, in the browser against a DynamoDB-like in-memory store.
- Vitest suite with concurrency tests (including 10 volunteers racing for one bundle).

## AI tools used

- **Claude Code** (Anthropic): used to scaffold the project, write code and tests, and draft documentation. [Describe what you changed, reviewed, or wrote yourself.]

## Links

- Repository: [link]
- Demo video (YouTube, < 3 min): [link]
- Live app (optional): [link]
