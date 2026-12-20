import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { Database } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Celebration } from './components/journey';
import { Button, WarmthTrail } from './components/motion';
import { BottomNav, Brand, NAV, TopNav } from './components/Nav';
import { Skeleton, Toasts } from './components/ui';
import { href, useRoute } from './lib/router';
import { useApp } from './state/AppContext';

// Pages are split into their own chunks so the landing page loads light.
const Landing = lazy(() => import('./pages/Landing'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const CollectionPoints = lazy(() => import('./pages/CollectionPoints'));
const ShelterRequests = lazy(() => import('./pages/ShelterRequests'));
const Pickups = lazy(() => import('./pages/Pickups'));
const PickupDetail = lazy(() => import('./pages/PickupDetail'));
const About = lazy(() => import('./pages/About'));
const Join = lazy(() => import('./pages/Join'));
const Lab = lazy(() => import('./pages/Lab'));
const SmartOps = lazy(() => import('./pages/SmartOps'));
const Intelligence = lazy(() => import('./pages/Intelligence'));
const Rescue = lazy(() => import('./pages/Rescue'));
const Passports = lazy(() => import('./pages/Passports'));
const Passport = lazy(() => import('./pages/Passport'));
const Radar = lazy(() => import('./pages/Radar'));
const Impact = lazy(() => import('./pages/Impact'));
const Settings = lazy(() => import('./pages/Settings'));
const Profile = lazy(() => import('./pages/Profile'));

const TITLES: Record<string, string> = {
  home: 'A little warmth goes a long way',
  dashboard: 'Dashboard',
  points: 'Collection Points',
  shelters: 'Shelter Requests',
  pickups: 'Volunteer Pickups',
  about: 'About',
  join: 'Become a Volunteer',
  lab: 'Safety lab',
  ops: 'Smart Warmth Operations',
  intelligence: 'Warmth Intelligence',
  rescue: 'Donation Rescue Center',
  passports: 'Digital Blanket Passports',
  passport: 'Passport',
  radar: 'Warmth Recovery Radar',
  impact: 'Impact',
  settings: 'Settings',
  profile: 'My profile',
};

export function App() {
  const route = useRoute();
  const { actor } = useApp();
  const page = route.page in TITLES ? route.page : 'home';

  useEffect(() => {
    document.title = `${route.param && page === 'pickups' ? 'Pickup' : TITLES[page]} · Blanket Run`;
  }, [page, route.param]);

  return (
    <MotionConfig reducedMotion="user">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-earth focus:px-4 focus:py-2 focus:text-cream">Skip to content</a>
      <WarmthTrail />
      <div className="relative z-10 flex min-h-screen flex-col">
        <TopNav page={page} />
        <SeedBanner />
        <main id="main" className="flex-1 pb-28 pt-8 md:pb-16">
          <AnimatePresence mode="wait">
            <motion.div
              key={`${page}/${route.param ?? ''}/${actor.id}`}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            >
              <Suspense fallback={<PageFallback />}>
                {page === 'home' && <Landing />}
                {page === 'dashboard' && <Dashboard />}
                {page === 'points' && <CollectionPoints />}
                {page === 'shelters' && <ShelterRequests />}
                {page === 'pickups' && (route.param ? <PickupDetail id={route.param} /> : <Pickups />)}
                {page === 'about' && <About />}
                {page === 'join' && <Join />}
                {page === 'lab' && <Lab />}
                {page === 'ops' && <SmartOps />}
                {page === 'intelligence' && <Intelligence />}
                {page === 'rescue' && <Rescue />}
                {page === 'passports' && <Passports />}
                {page === 'passport' && route.param && <Passport id={route.param} />}
                {page === 'radar' && <Radar />}
                {page === 'impact' && <Impact />}
                {page === 'settings' && <Settings />}
                {page === 'profile' && <Profile />}
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </main>
        <Footer />
      </div>
      <BottomNav page={page} />
      <Toasts />
      <Celebration />
    </MotionConfig>
  );
}

function PageFallback() {
  return (
    <div className="mx-auto grid max-w-7xl gap-5 px-5" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-44 !rounded-[2.25rem]" />
      <div className="grid gap-5 md:grid-cols-3">
        <Skeleton className="h-56 !rounded-[1.75rem]" />
        <Skeleton className="h-56 !rounded-[1.75rem]" />
        <Skeleton className="h-56 !rounded-[1.75rem]" />
      </div>
    </div>
  );
}

/** Cloud mode with an empty database: let an administrator load the demo city. */
function SeedBanner() {
  const { api, snapshot, loading, canCoordinate, run, actor } = useApp();
  const [busy, setBusy] = useState(false);
  if (api.mode !== 'cloud' || loading || snapshot.collectionPoints.length > 0) return null;
  return (
    <div className="relative z-30 mx-auto mt-4 flex max-w-7xl flex-wrap items-center gap-4 rounded-[1.6rem] border border-mustard/40 bg-mustard-soft px-5 py-4">
      <Database className="size-5" />
      <p className="flex-1 text-sm">
        Your AWS backend is live and empty. {canCoordinate ? 'Load the demo city to start.' : 'Ask an administrator to load data.'}
      </p>
      {canCoordinate && (
        <Button size="sm" variant="primary" disabled={busy} onClick={async () => { setBusy(true); await run('Demo city loaded', () => api.seedDemoData(actor, {})); setBusy(false); }}>
          {busy ? 'Loading…' : 'Load demo city'}
        </Button>
      )}
    </div>
  );
}

function Footer() {
  const { api, lastSync } = useApp();
  return (
    <footer className="relative mt-auto border-t border-line bg-cream/70">
      <div className="mx-auto grid max-w-7xl gap-8 px-5 py-10 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Brand />
          <p className="mt-3 max-w-sm text-sm text-earth-soft">Turning every donation into a little more warmth.</p>
          <p className="mt-1 max-w-sm text-xs text-earth-faint">No blanket forgotten. No donation wasted. No shelter left unnoticed.</p>
        </div>
        <nav aria-label="Footer">
          <h2 className="font-display text-sm font-extrabold">Explore</h2>
          <ul className="mt-3 grid gap-2 text-sm">
            {NAV.map((n) => (
              <li key={n.page}><a className="text-earth-soft hover:text-terracotta-700" href={href(n.page === 'home' ? '' : n.page)}>{n.label}</a></li>
            ))}
          </ul>
        </nav>
        <div className="text-sm">
          <h2 className="font-display font-extrabold">Status</h2>
          <p className="mt-3 flex items-center gap-2 text-earth-soft">
            <span className={`size-2.5 rounded-full ${api.mode === 'cloud' ? 'bg-forest' : 'bg-mustard'}`} />
            {api.mode === 'cloud' ? 'Live on AWS' : 'Demo Mode (in your browser)'}
          </p>
          {lastSync && <p className="mt-1 text-earth-faint">Synced {lastSync.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</p>}
          <p className="mt-4 text-earth-faint">Built on AWS Amplify, Lambda and DynamoDB for Winter Hacks 2026.</p>
        </div>
      </div>
    </footer>
  );
}
