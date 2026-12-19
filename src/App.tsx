import { useEffect, useState, type ReactNode } from 'react';
import { isActiveClaim } from '../shared/domain';
import { IconFlask, IconHome, IconBox, IconMap, IconRefresh, IconRoute, IconSnow, IconUser } from './components/Icons';
import { Toasts } from './components/ui';
import { DEMO_PERSONAS } from './personas';
import { useApp } from './state/AppContext';
import { Dashboard } from './views/Dashboard';
import { MyRunsView } from './views/MyRunsView';
import { RaceLabView } from './views/RaceLabView';
import { SheltersView } from './views/SheltersView';
import { StockView } from './views/StockView';

const VIEWS = ['board', 'stock', 'shelters', 'runs', 'lab'] as const;
type View = (typeof VIEWS)[number];

function viewFromHash(): View {
  const h = window.location.hash.replace(/^#\/?/, '') as View;
  return VIEWS.includes(h) ? h : 'board';
}

export function App() {
  const { snapshot, actor, api, lastSync, refresh, loading, switchPersona, signOut, run, canCoordinate } = useApp();
  const [view, setView] = useState<View>(viewFromHash);

  useEffect(() => {
    const onHash = () => {
      setView(viewFromHash());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const go = (v: string) => {
    window.location.hash = `/${v}`;
    window.scrollTo({ top: 0 });
  };

  const myActive = snapshot.claims.filter((c) => c.volunteerId === actor.id && isActiveClaim(c));
  const myAlerts = myActive.filter((c) => c.alert).length;

  const nav: { id: View; label: string; icon: ReactNode; badge?: number; alert?: boolean }[] = [
    { id: 'board', label: 'Live board', icon: <IconMap /> },
    { id: 'stock', label: 'Collection points', icon: <IconBox /> },
    { id: 'shelters', label: 'Shelters', icon: <IconHome /> },
    { id: 'runs', label: 'My runs', icon: <IconRoute />, badge: myActive.length || undefined, alert: myAlerts > 0 },
    { id: 'lab', label: 'Race lab', icon: <IconFlask /> },
  ];

  async function resetDemo() {
    if (!confirm('Reset the demo city? Every bundle, request and pickup goes back to the starting data.')) return;
    await run('Demo reset', () => api.seedDemoData({ id: 'system', name: actor.name, isCoordinator: true }, { reset: true }));
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark"><IconSnow size={20} /></span>
          <div>
            <strong>Blanket Run</strong>
            <span>warmth, delivered</span>
          </div>
        </div>
        <nav>
          {nav.map((n) => (
            <a key={n.id} href={`#/${n.id}`} className={`nav-item ${view === n.id ? 'active' : ''}`}>
              {n.icon}
              <span>{n.label}</span>
              {n.badge !== undefined && <span className={`nav-badge ${n.alert ? 'alert' : ''}`}>{n.badge}</span>}
            </a>
          ))}
        </nav>
        <div className="mode-card">
          {api.mode === 'demo' ? (
            <>
              <span className="mode-pill demo">Demo mode</span>
              <p>Runs the same stock logic as the AWS Lambda, inside your browser. Open a second tab as another volunteer to see live sync.</p>
              <button className="btn btn-ghost btn-sm" onClick={resetDemo}>Reset demo data</button>
            </>
          ) : (
            <>
              <span className="mode-pill cloud">Live on AWS</span>
              <p>Amplify · AppSync · Lambda · DynamoDB</p>
              {snapshot.collectionPoints.length === 0 && canCoordinate && (
                <button className="btn btn-primary btn-sm" onClick={() => run('Demo city loaded', () => api.seedDemoData(actor, {}))}>Load demo city</button>
              )}
            </>
          )}
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="sync muted small">
            <span className="live-dot">live</span>
            <span className="sync-time">{lastSync ? `synced ${lastSync.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : 'connecting…'}</span>
            <button className="icon-btn" onClick={() => void refresh()} aria-label="Refresh"><IconRefresh size={15} /></button>
          </div>
          <div className="who">
            <IconUser size={16} />
            {switchPersona ? (
              <select
                value={actor.id}
                onChange={(e) => {
                  const p = DEMO_PERSONAS.find((x) => x.id === e.target.value);
                  if (p) switchPersona(p);
                }}
                aria-label="Act as"
              >
                {DEMO_PERSONAS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.isCoordinator ? 'coordinator' : 'volunteer'}
                  </option>
                ))}
              </select>
            ) : (
              <span>
                <strong>{actor.name}</strong> <span className="muted small">{actor.isCoordinator ? 'coordinator' : 'volunteer'}</span>
              </span>
            )}
            {signOut && <button className="btn btn-ghost btn-sm" onClick={signOut}>Sign out</button>}
          </div>
        </header>

        {myAlerts > 0 && view !== 'runs' && (
          <button className="global-alert" onClick={() => go('runs')}>
            A shelter changed its request while you're carrying a bundle for it. Tap to choose: reroute, deliver anyway or return to stock →
          </button>
        )}

        <main className="content">
          {loading ? (
            <div className="loading"><span className="spinner" /> Loading the latest stock…</div>
          ) : (
            <>
              {view === 'board' && <Dashboard go={go} />}
              {view === 'stock' && <StockView />}
              {view === 'shelters' && <SheltersView />}
              {view === 'runs' && <MyRunsView go={go} />}
              {view === 'lab' && <RaceLabView go={go} />}
            </>
          )}
        </main>

        <nav className="bottom-nav">
          {nav.map((n) => (
            <a key={n.id} href={`#/${n.id}`} className={view === n.id ? 'active' : ''}>
              {n.icon}
              <span>{n.label.split(' ')[0]}</span>
              {n.badge !== undefined && <i className={n.alert ? 'alert' : ''}>{n.badge}</i>}
            </a>
          ))}
        </nav>
      </div>
      <Toasts />
    </div>
  );
}
