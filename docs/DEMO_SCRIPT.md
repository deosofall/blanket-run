# 3-minute demo video script

The rules say the video must **show AWS**, not just mention it, and must stay **under 3:00**. Record against the deployed backend (`npx ampx sandbox` or Amplify Hosting). Use two browser windows side by side, signed in as two different Cognito users (for example *Priya* and *Sam*).

| Time | Show | Say |
|---|---|---|
| 0:00–0:20 | Live board, map | “Winter drives collect thousands of blankets, but coordination happens in WhatsApp. Two volunteers chase the same bag, and shelters get too much or nothing. Blanket Run is a live board for collection points, shelter requests and volunteer pickups.” |
| 0:20–0:50 | Volunteer Pickups → Claim Pickup → ranked shelters → celebration → tracking page | “A volunteer claims a bundle. Shelters are ranked by urgency, usefulness and distance. It shows up instantly on everyone's map.” Point at the second window updating. |
| 0:50–1:25 | **Safety lab #1** in both windows, or both users clicking Claim on the same bundle | “The hard part: two volunteers claim the same bundle at the same moment. One DynamoDB transaction per claim. The bundle only flips if it's still available. Exactly one wins. The other is told who got it, and the shelter's count moves once.” Show the conflict event in the feed. |
| 1:25–1:55 | AWS console: DynamoDB `Bundle`/`ShelterNeed` items; CloudWatch log of `stock-ops` showing `BUNDLE_TAKEN` | “Here's the real data in DynamoDB, and the Lambda logs showing the rejected claim.” |
| 1:55–2:30 | **Safety lab #2**, or Shelters → Update request to a lower number → other window's pickup tracking page shows the alert → Reroute | “Mid-route change: the shelter now needs fewer. In the same transaction, the volunteer on the road gets an alert with a suggested shelter. One tap to reroute, and the pledges move atomically.” |
| 2:30–2:50 | Architecture diagram from the README; Amplify console | “Built on AWS Amplify Gen 2: Cognito sign-in, AppSync with real-time subscriptions, Lambda for transactional writes, DynamoDB, and an EventBridge-scheduled Lambda that returns forgotten holds to stock.” |
| 2:50–3:00 | Live board | “Blanket Run: warmth delivered, and never double-booked.” |

**Tips**
- Click **Load demo city** first so there is data.
- Turn on browser zoom at 90% so both windows fit.
- Upload to YouTube as *Unlisted* and check the link in a signed-out (incognito) window.
