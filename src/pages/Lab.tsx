import { motion } from 'framer-motion';
import { ArrowRight, Check, FlaskConical, ShieldCheck, TriangleExclamationPoint, Undo2 } from 'lucide-react';
import { useState } from 'react';
import type { Actor, Bundle, OpResult, ShelterNeed } from '../../shared/domain';
import { bundleMatchesNeed, kindLabel, remainingOf } from '../../shared/domain';
import { HelpingHands } from '../components/illustrations';
import { Button, Reveal } from '../components/motion';
import { Avatar, PageHeader } from '../components/ui';
import { indexSnapshot, newRequestId } from '../lib/format';
import { go } from '../lib/router';
import { useApp } from '../state/AppContext';
import { useSmartWarmth } from '../lib/smart';
import { Sparkles } from 'lucide-react';

interface Lane {
  who: string;
  sentAt: number;
  ms?: number;
  result?: OpResult;
}
interface LogLine {
  at: number;
  tone: 'info' | 'ok' | 'warn';
  text: string;
}

/** A live, honest demo of the two hard problems, run against whichever backend is active. */
export default function Lab() {
  const { snapshot, api, actor, run, refresh, canCoordinate } = useApp();
  const [lanes, setLanes] = useState<Lane[] | null>(null);
  const [raceInfo, setRaceInfo] = useState<{ bundle: Bundle; need: ShelterNeed; before: number; after?: number; claims?: number } | null>(null);
  const [racing, setRacing] = useState(false);
  const [log, setLog] = useState<LogLine[]>([]);
  const [routing, setRouting] = useState(false);

  const cloud = api.mode === 'cloud';
  const racers: Actor[] = cloud
    ? [{ ...actor, name: `${actor.name} (phone A)` }, { ...actor, name: `${actor.name} (phone B)` }]
    : [{ id: 'demo-priya', name: 'Priya', isCoordinator: false }, { id: 'demo-sam', name: 'Sam', isCoordinator: false }];

  function pickPair(): { bundle: Bundle; need: ShelterNeed } | null {
    for (const b of snapshot.bundles.filter((x) => x.status === 'AVAILABLE')) {
      const n = snapshot.needs.find((x) => x.status === 'OPEN' && bundleMatchesNeed(b, x) && remainingOf(x) > 0);
      if (n) return { bundle: b, need: n };
    }
    return null;
  }

  async function doubleClaim() {
    const pair = pickPair();
    if (!pair) return;
    setRacing(true);
    setRaceInfo({ ...pair, before: pair.need.pledged });
    const t0 = performance.now();
    setLanes(racers.map((r) => ({ who: r.name, sentAt: 0 })));
    // Fire both requests in the same tick: a true race against the backend.
    const results = await Promise.all(
      racers.map(async (r, i) => {
        const started = performance.now();
        const result = await api.claimBundle(r, { bundleId: pair.bundle.id, needId: pair.need.id, requestId: newRequestId() });
        const lane: Lane = { who: r.name, sentAt: Math.round(started - t0), ms: Math.round(performance.now() - started), result };
        setLanes((ls) => (ls ? ls.map((l, j) => (j === i ? lane : l)) : ls));
        return lane;
      }),
    );
    await refresh();
    const fresh = await api.loadSnapshot();
    const need = fresh.needs.find((n) => n.id === pair.need.id);
    const claims = fresh.claims.filter((c) => c.bundleId === pair.bundle.id && (c.status === 'CLAIMED' || c.status === 'PICKED_UP')).length;
    setRaceInfo({ ...pair, before: pair.need.pledged, after: need?.pledged, claims });
    setLanes(results);
    setRacing(false);
  }

  async function releaseWinner() {
    const winner = lanes?.find((l) => l.result?.ok);
    if (!winner?.result?.entityId) return;
    const who = racers.find((r) => r.name === winner.who) ?? actor;
    await run('Test claim released', () => api.releaseClaim(who, { claimId: winner.result!.entityId!, reason: 'safety lab cleanup' }));
    setLanes(null);
    setRaceInfo(null);
  }

  async function midRoute() {
    const pair = pickPair();
    if (!pair) return;
    setRouting(true);
    const t0 = performance.now();
    const lines: LogLine[] = [];
    const say = (tone: LogLine['tone'], text: string) => {
      lines.push({ at: Math.round(performance.now() - t0), tone, text });
      setLog([...lines]);
    };
    const coord: Actor = cloud ? actor : { id: 'demo-asha', name: 'Asha (administrator)', isCoordinator: true };
    const shelter = indexSnapshot(snapshot).shelters.get(pair.need.shelterId)?.name ?? 'the shelter';

    say('info', `You claim ${pair.bundle.label} (${kindLabel(pair.bundle.kind, pair.bundle.fit, pair.bundle.quantity)}) for ${shelter}.`);
    const c = await api.claimBundle(actor, { bundleId: pair.bundle.id, needId: pair.need.id, requestId: newRequestId() });
    if (!c.ok) {
      say('warn', c.message);
      return setRouting(false);
    }
    say('ok', c.message);
    const p = await api.markPickedUp(actor, { claimId: c.entityId! });
    say(p.ok ? 'ok' : 'warn', p.ok ? 'You collect it and start driving to the shelter.' : p.message);

    const latest = (await api.loadSnapshot()).needs.find((n) => n.id === pair.need.id)!;
    say('info', `${coord.name} gets a call: ${shelter} received a big walk-in donation and ${latest.fulfilled ? `now needs only the ${latest.fulfilled} already delivered` : 'no longer needs any'}. They update the request.`);
    const u = await api.updateNeed(coord, { needId: latest.id, expectedRevision: latest.revision ?? 0, requested: latest.fulfilled });
    say(u.ok ? 'ok' : 'warn', u.message);

    const after = await api.loadSnapshot();
    const claim = after.claims.find((x) => x.id === c.entityId);
    if (claim?.alert) say('warn', `Your phone shows the alert straight away: “${claim.alertMessage}”`);
    await refresh();
    setRouting(false);
    setLastBundle(pair.bundle.id);
  }
  const [lastBundle, setLastBundle] = useState<string | null>(null);
  const smart = useSmartWarmth();
  const [story, setStory] = useState<LogLine[]>([]);
  const [storyRunning, setStoryRunning] = useState(false);
  const [storyBundle, setStoryBundle] = useState<string | null>(null);

  /** The 14-step workflow from the brief, run live: all four modules, one consistent record. */
  async function fullStory() {
    setStoryRunning(true);
    setStory([]);
    const lines: LogLine[] = [];
    const t0 = performance.now();
    const say = (tone: LogLine['tone'], text: string) => {
      lines.push({ at: Math.round(performance.now() - t0), tone, text });
      setStory([...lines]);
    };
    const admin: Actor = cloud ? actor : { id: 'demo-asha', name: 'Asha (administrator)', isCoordinator: true };
    const vol: Actor = cloud ? actor : { id: 'demo-sam', name: 'Sam', isCoordinator: false };
    const rec = smart.radar.recommendations.find((r) => r.isIdle) ?? smart.radar.recommendations[0];
    if (!rec) {
      say('warn', 'The radar has no match right now. Reset the demo city from the avatar menu and try again.');
      return setStoryRunning(false);
    }
    const before = smart.scoreOf.get(rec.shelter.id)?.score ?? 0;
    say('info', `① Recovery Radar: ${rec.bundle.label} (${kindLabel(rec.bundle.kind, rec.bundle.fit, rec.bundle.quantity)}) ${rec.isIdle ? `has waited ${Math.floor(rec.idleDays)} days` : 'is unclaimed'} at ${rec.point.name}.`);
    say('info', `② Intelligence: ${rec.shelter.name} has a Warmth Priority of ${before}. ③ Recommended match: ${rec.units} pieces, ${rec.km.toFixed(1)} km.`);
    const a = await api.op('allocateBundle', admin, { bundleId: rec.bundle.id, needId: rec.need.id });
    say(a.ok ? 'ok' : 'warn', `④ ${admin.name}: ${a.message}`);
    if (!a.ok) return setStoryRunning(false);
    const c = await api.claimBundle(vol, { bundleId: rec.bundle.id, needId: rec.need.id, requestId: newRequestId() });
    say(c.ok ? 'ok' : 'warn', `⑤ ${vol.name}: ${c.message}`);
    if (!c.ok) return setStoryRunning(false);
    const claimId = c.entityId!;
    await api.markPickedUp(vol, { claimId });
    await api.op('markInTransit', vol, { claimId });
    say('ok', '⑥ Passport: volunteer assigned → pickup confirmed → in transit, each with time, actor and place.');
    const need = (await api.loadSnapshot()).needs.find((n) => n.id === rec.need.id)!;
    const r = await api.op('recordShelterReceipt', admin, { shelterId: rec.shelter.id, kind: rec.bundle.kind, quantity: Math.max(1, need.requested - need.fulfilled), source: 'another NGO' });
    say(r.ok ? 'warn' : 'warn', `⑦ ${rec.shelter.name} receives enough from another NGO. ⑧ Rescue Network: ${r.message}`);
    let snap = await api.loadSnapshot();
    let claim = snap.claims.find((x) => x.id === claimId)!;
    const alt = claim.suggestedNeedId ?? snap.needs.find((n) => n.status === 'OPEN' && n.shelterId !== rec.shelter.id && n.kind === rec.bundle.kind && (n.fit === 'ANY' || n.fit === rec.bundle.fit) && n.requested - n.pledged - n.fulfilled > 0)?.id;
    const altName = snap.shelters.find((sh) => sh.id === snap.needs.find((n) => n.id === alt)?.shelterId)?.name;
    if (!alt) {
      say('warn', 'No other shelter needs this right now; the volunteer would deliver anyway or return it to stock.');
      return setStoryRunning(false);
    }
    say('info', `⑨ Suggested alternative: ${altName}. Nothing moves until ${vol.name} approves.`);
    const rr = await api.rerouteClaim(vol, { claimId, newNeedId: alt });
    say(rr.ok ? 'ok' : 'warn', `⑩ ${vol.name} approves: ${rr.message}`);
    const d = await api.confirmDelivery(vol, { claimId });
    say(d.ok ? 'ok' : 'warn', `⑪ ${d.message}`);
    snap = await api.loadSnapshot();
    claim = snap.claims.find((x) => x.id === claimId)!;
    const events = snap.bundleEvents.filter((e) => e.bundleId === rec.bundle.id).length;
    say('ok', `⑫ Passport now holds ${events} entries, with both destinations (${rec.shelter.name} → ${altName}).`);
    const stillIdle = snap.bundles.find((b) => b.id === rec.bundle.id)?.status === 'AVAILABLE';
    say('ok', `⑬ Radar: ${rec.bundle.label} ${stillIdle ? 'is still listed' : 'is no longer idle stock'}. ⑭ Intelligence: ${rec.shelter.name} is recalculated from its new stock (open the Intelligence page).`);
    await refresh();
    setStoryBundle(rec.bundle.id);
    setStoryRunning(false);
  }

  const pair = pickPair();
  const winner = lanes?.find((l) => l.result?.ok);

  return (
    <div className="mx-auto max-w-6xl px-5">
      <PageHeader
        eyebrow="Safety lab"
        title="Watch the stock stay honest"
        subtitle={
          <>
            Live proof of the two hard problems, run against the{' '}
            <strong className="text-earth">{cloud ? 'real AWS backend (AppSync → Lambda → DynamoDB transactions)' : 'same rules code the AWS Lambda runs, here in Demo Mode'}</strong>.
          </>
        }
        art={<HelpingHands width={170} />}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-6 sm:p-8">
          <div className="flex gap-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-forest-soft text-forest"><ShieldCheck className="size-6" /></span>
            <div>
              <h2 className="text-xl font-extrabold">1 · Two volunteers claim the same bundle</h2>
              <p className="mt-1 text-sm text-earth-soft">Both requests leave in the same instant. A conditional transaction lets exactly one through.</p>
            </div>
          </div>
          <Button className="mt-5" variant="primary" icon={<FlaskConical className="size-4" />} disabled={racing || !pair} onClick={doubleClaim}>
            {racing ? 'Racing…' : pair ? `Race for ${pair.bundle.label}` : 'No claimable bundle'}
          </Button>

          {lanes && (
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {lanes.map((l) => {
                const won = l.result?.ok;
                return (
                  <motion.div
                    key={l.who}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0, scale: l.result ? [1, 1.04, 1] : 1 }}
                    className={`rounded-[1.4rem] border-2 p-4 ${!l.result ? 'border-line bg-cream' : won ? 'border-forest bg-forest-soft' : 'border-peach bg-peach-soft'}`}
                  >
                    <div className="flex items-center gap-2 font-display font-bold"><Avatar name={l.who} size={28} />{l.who}</div>
                    <div className={`mt-2 flex items-center gap-1.5 font-display text-lg font-extrabold ${won ? 'text-forest' : 'text-terracotta-700'}`}>
                      {!l.result ? 'sending…' : won ? <><Check className="size-5" />{l.result.code}</> : <><ShieldCheck className="size-5" />{l.result.code}</>}
                    </div>
                    {l.result && <p className="mt-1 text-sm text-earth">{l.result.message}</p>}
                    {l.ms !== undefined && <p className="mt-2 text-xs text-earth-soft">sent at +{l.sentAt} ms · answered in {l.ms} ms</p>}
                  </motion.div>
                );
              })}
            </div>
          )}

          {raceInfo?.after !== undefined && (
            <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl bg-cream p-3"><dt className="text-xs text-earth-soft">Active claims</dt><dd className="font-display text-2xl font-extrabold">{raceInfo.claims}</dd></div>
              <div className="rounded-2xl bg-cream p-3"><dt className="text-xs text-earth-soft">Pledged</dt><dd className="font-display text-2xl font-extrabold">{raceInfo.before} → {raceInfo.after}</dd></div>
              <div className="rounded-2xl bg-cream p-3"><dt className="text-xs text-earth-soft">Bundle size</dt><dd className="font-display text-2xl font-extrabold">{raceInfo.bundle.quantity}</dd></div>
            </dl>
          )}
          {winner && <Button className="mt-4" size="sm" variant="ghost" icon={<Undo2 className="size-4" />} onClick={releaseWinner}>Put the bundle back</Button>}
        </section>

        <section className="card p-6 sm:p-8">
          <div className="flex gap-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-mustard-soft text-earth"><TriangleExclamationPoint className="size-6" /></span>
            <div>
              <h2 className="text-xl font-extrabold">2 · A shelter's needs change mid-route</h2>
              <p className="mt-1 text-sm text-earth-soft">You claim and collect a bundle. Then the shelter says it needs less. You're alerted with a reroute suggestion, in the same transaction.</p>
            </div>
          </div>
          <Button className="mt-5" variant="primary" icon={<FlaskConical className="size-4" />} disabled={routing || !pair || (cloud && !canCoordinate)} onClick={midRoute}>
            {routing ? 'Running…' : 'Run the scenario'}
          </Button>
          {log.length > 0 && (
            <ol className="mt-6 grid gap-2">
              {log.map((l, i) => (
                <motion.li
                  key={i}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  className={`flex gap-3 rounded-2xl px-4 py-3 text-sm ${l.tone === 'ok' ? 'bg-forest-soft' : l.tone === 'warn' ? 'bg-mustard-soft' : 'bg-cream'}`}
                >
                  <span className="shrink-0 font-mono text-xs text-earth-soft">+{l.at}ms</span>
                  <span>{l.text}</span>
                </motion.li>
              ))}
            </ol>
          )}
          {lastBundle && !routing && (
            <Button className="mt-4" size="sm" variant="secondary" iconAfter={<ArrowRight className="size-4" />} onClick={() => go(`pickups/${lastBundle}`)}>Resolve it on the pickup</Button>
          )}
        </section>
      </div>

      <section className="card mt-6 p-6 sm:p-8">
        <div className="flex gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-peach-soft text-terracotta-700"><Sparkles className="size-6" /></span>
          <div>
            <h2 className="text-xl font-extrabold">3 · All four modules, one story (14 steps)</h2>
            <p className="mt-1 text-sm text-earth-soft">Radar finds idle stock → Intelligence picks the shelter → admin approves → volunteer claims → passport tracks → the shelter gets covered elsewhere → rescue suggests another → volunteer approves → delivered → every module updates.</p>
          </div>
        </div>
        <Button className="mt-5" variant="primary" icon={<FlaskConical className="size-4" />} disabled={storyRunning || (cloud && !canCoordinate)} onClick={fullStory}>
          {storyRunning ? 'Running…' : 'Run the full workflow'}
        </Button>
        {story.length > 0 && (
          <ol className="mt-6 grid gap-2">
            {story.map((l, i) => (
              <motion.li key={i} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className={`flex gap-3 rounded-2xl px-4 py-3 text-sm ${l.tone === 'ok' ? 'bg-forest-soft' : l.tone === 'warn' ? 'bg-mustard-soft' : 'bg-cream'}`}>
                <span className="shrink-0 font-mono text-xs text-earth-soft">+{l.at}ms</span>
                <span>{l.text}</span>
              </motion.li>
            ))}
          </ol>
        )}
        {storyBundle && !storyRunning && (
          <Button className="mt-4" size="sm" variant="secondary" iconAfter={<ArrowRight className="size-4" />} onClick={() => go(`passport/${storyBundle}`)}>Open the bundle's passport</Button>
        )}
      </section>

      <Reveal className="mt-8">
        <section className="card p-6 sm:p-8">
          <h2 className="text-2xl font-extrabold">How stock stays accurate</h2>
          <div className="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[
              ['One transaction per claim', 'claimBundle writes the bundle, the shelter request and the claim in a single DynamoDB TransactWriteItems. The bundle only changes if it is still AVAILABLE; the request only if its version has not moved.'],
              ['Friendly losers', 'When the condition fails, the Lambda reads the bundle again, tells the second volunteer who got it, and logs "double-claim prevented" to everyone\'s feed.'],
              ['Safe double-taps', 'Each claim carries a client-generated request id that becomes the claim id and the DynamoDB ClientRequestToken, so a retry cannot book twice.'],
              ['Mid-route changes', 'updateNeed recalculates what is on the way. If it now exceeds the request, the newest claims get an alert and a suggested shelter. Two admins editing at once are caught by a revision check.'],
              ['No forgotten holds', 'A scheduled Lambda (EventBridge, every 5 min) returns claims that were never collected within 90 minutes to stock.'],
              ['Live everywhere', 'Every change is published on the AppSync subscription onStockChanged, so all open screens refresh within a second.'],
            ].map(([t, d]) => (
              <div key={t}>
                <h3 className="font-extrabold">{t}</h3>
                <p className="mt-1 text-sm leading-relaxed text-earth-soft">{d}</p>
              </div>
            ))}
          </div>
        </section>
      </Reveal>
    </div>
  );
}
