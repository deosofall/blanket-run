import { useState } from 'react';
import type { Actor, Bundle, OpResult, ShelterNeed } from '../../shared/domain';
import { bundleMatchesNeed, kindLabel, remainingOf } from '../../shared/domain';
import { IconAlert, IconCheck, IconFlask, IconShield } from '../components/Icons';
import { SectionHead } from '../components/ui';
import { indexSnapshot, newRequestId } from '../lib/format';
import { useApp } from '../state/AppContext';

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

/**
 * A live, honest demo of the two hard problems, run against whichever backend
 * is active (the real Lambda + DynamoDB in cloud mode).
 */
export function RaceLabView({ go }: { go: (v: string) => void }) {
  const { snapshot, api, actor, run, refresh, canCoordinate } = useApp();
  const [lanes, setLanes] = useState<Lane[] | null>(null);
  const [raceInfo, setRaceInfo] = useState<{ bundle: Bundle; need: ShelterNeed; before: number; after?: number; claims?: number } | null>(null);
  const [racing, setRacing] = useState(false);
  const [log, setLog] = useState<LogLine[]>([]);
  const [routing, setRouting] = useState(false);

  const cloud = api.mode === 'cloud';
  const racers: Actor[] = cloud
    ? [
        { ...actor, name: `${actor.name} (phone A)` },
        { ...actor, name: `${actor.name} (phone B)` },
      ]
    : [
        { id: 'demo-priya', name: 'Priya', isCoordinator: false },
        { id: 'demo-sam', name: 'Sam', isCoordinator: false },
      ];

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
    const initial: Lane[] = racers.map((r) => ({ who: r.name, sentAt: 0 }));
    setLanes(initial);
    // Fire both requests in the same tick — a true race against the backend.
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
    await run('Test claim released', () => api.releaseClaim(who, { claimId: winner.result!.entityId!, reason: 'race lab cleanup' }));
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
    const coord: Actor = cloud ? actor : { id: 'demo-asha', name: 'Asha (coordinator)', isCoordinator: true };
    const idx = indexSnapshot(snapshot);
    const shelter = idx.shelters.get(pair.need.shelterId)?.name ?? 'the shelter';

    say('info', `You claim ${pair.bundle.label} (${kindLabel(pair.bundle.kind, pair.bundle.fit, pair.bundle.quantity)}) for ${shelter}.`);
    const c = await api.claimBundle(actor, { bundleId: pair.bundle.id, needId: pair.need.id, requestId: newRequestId() });
    if (!c.ok) {
      say('warn', c.message);
      return setRouting(false);
    }
    say('ok', c.message);
    const p = await api.markPickedUp(actor, { claimId: c.entityId! });
    say(p.ok ? 'ok' : 'warn', p.ok ? 'You picked it up and are driving to the shelter.' : p.message);

    const latest = (await api.loadSnapshot()).needs.find((n) => n.id === pair.need.id)!;
    say(
      'info',
      `${coord.name} gets a call: ${shelter} received a big walk-in donation and ${latest.fulfilled ? `now needs only the ${latest.fulfilled} already delivered` : 'no longer needs any'}. They update the request.`,
    );
    const u = await api.updateNeed(coord, { needId: latest.id, expectedRevision: latest.revision ?? 0, requested: latest.fulfilled });
    say(u.ok ? 'ok' : 'warn', u.message);

    const after = await api.loadSnapshot();
    const claim = after.claims.find((x) => x.id === c.entityId);
    if (claim?.alert) {
      say('warn', `Your phone shows the alert straight away: “${claim.alertMessage}”`);
    }
    await refresh();
    setRouting(false);
  }

  const pair = pickPair();
  const winner = lanes?.find((l) => l.result?.ok);

  return (
    <div className="view">
      <SectionHead
        title="Race lab"
        subtitle={
          <>
            Live proof of the two hard problems, run against the{' '}
            <strong>{cloud ? 'real AWS backend (AppSync → Lambda → DynamoDB transactions)' : 'same operations code the Lambda runs, in Demo Mode'}</strong>.
          </>
        }
      />

      <div className="lab-grid">
        <section className="card lab-card">
          <header className="lab-head">
            <span className="lab-icon"><IconShield /></span>
            <div>
              <h2>1 · Two volunteers claim the same bundle</h2>
              <p className="muted">Both requests are sent in the same instant. DynamoDB's conditional transaction lets exactly one through.</p>
            </div>
          </header>
          <button className="btn btn-primary" disabled={racing || !pair} onClick={doubleClaim}>
            <IconFlask size={16} /> {racing ? 'Racing…' : pair ? `Race for ${pair.bundle.label}` : 'No claimable bundle'}
          </button>

          {lanes && (
            <div className="lanes">
              {lanes.map((l) => (
                <div key={l.who} className={`lane ${l.result ? (l.result.ok ? 'won' : 'lost') : 'pending'}`}>
                  <div className="lane-who">{l.who}</div>
                  <div className="lane-code">{l.result ? (l.result.ok ? <><IconCheck size={15} /> {l.result.code}</> : <><IconShield size={15} /> {l.result.code}</>) : 'sending…'}</div>
                  {l.result && <div className="lane-msg">{l.result.message}</div>}
                  {l.ms !== undefined && <div className="lane-ms muted small">sent at +{l.sentAt} ms · answered in {l.ms} ms</div>}
                </div>
              ))}
            </div>
          )}

          {raceInfo?.after !== undefined && (
            <div className="proof">
              <div><span className="muted small">Active claims on {raceInfo.bundle.label}</span><strong>{raceInfo.claims}</strong></div>
              <div><span className="muted small">Pledged to request</span><strong>{raceInfo.before} → {raceInfo.after}</strong></div>
              <div><span className="muted small">Bundle size</span><strong>{raceInfo.bundle.quantity}</strong></div>
            </div>
          )}
          {winner && (
            <button className="btn btn-ghost btn-sm" onClick={releaseWinner}>Put the bundle back (clean up)</button>
          )}
        </section>

        <section className="card lab-card">
          <header className="lab-head">
            <span className="lab-icon warn"><IconAlert /></span>
            <div>
              <h2>2 · A shelter's needs change mid-route</h2>
              <p className="muted">You claim and pick up a bundle. Then the shelter says it needs less. The volunteer on the road is alerted with a reroute suggestion, in the same transaction.</p>
            </div>
          </header>
          <button className="btn btn-primary" disabled={routing || !pair || (cloud && !canCoordinate)} onClick={midRoute}>
            <IconFlask size={16} /> {routing ? 'Running…' : 'Run the scenario'}
          </button>
          {log.length > 0 && (
            <ol className="lab-log">
              {log.map((l, i) => (
                <li key={i} className={`log-${l.tone}`}>
                  <span className="muted small">+{l.at} ms</span>
                  <span>{l.text}</span>
                </li>
              ))}
            </ol>
          )}
          {log.length > 0 && !routing && (
            <button className="btn btn-ghost btn-sm" onClick={() => go('runs')}>Resolve it in My runs →</button>
          )}
        </section>
      </div>

      <section className="card explain">
        <h2>How stock stays accurate</h2>
        <div className="explain-grid">
          <div>
            <h3>One transaction per claim</h3>
            <p>
              <code>claimBundle</code> writes the bundle, the shelter request and the claim in a single DynamoDB <code>TransactWriteItems</code>. The bundle update only applies if it is
              still <code>AVAILABLE</code>; the request update only applies if its <code>version</code> hasn't moved. All three succeed or none do.
            </p>
          </div>
          <div>
            <h3>Friendly losers</h3>
            <p>When the condition fails, the Lambda reads the bundle again and tells the second volunteer who got it, and logs a “double-claim prevented” event to everyone's feed.</p>
          </div>
          <div>
            <h3>Safe double-taps</h3>
            <p>Each claim carries a client-generated request id that becomes the claim id and the DynamoDB <code>ClientRequestToken</code>, so a retry on a bad connection can't book twice.</p>
          </div>
          <div>
            <h3>Mid-route changes</h3>
            <p>
              <code>updateNeed</code> recalculates what's on the way. If it now exceeds the request, the newest in-flight claims get an alert and a suggested shelter. Two coordinators
              editing at once are caught by a <code>revision</code> check.
            </p>
          </div>
          <div>
            <h3>No forgotten holds</h3>
            <p>A scheduled Lambda (EventBridge, every 5 min) returns claims that were never picked up within 90 minutes to stock.</p>
          </div>
          <div>
            <h3>Live everywhere</h3>
            <p>Every mutation is published on the AppSync subscription <code>onStockChanged</code>, so all open screens refresh within a second.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
