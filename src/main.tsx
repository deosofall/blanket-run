import { StrictMode, useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Actor } from '../shared/domain';
import { createDemoApi } from './api/demoApi';
import { App } from './App';
import { amplifyOutputs, forceDemo } from './config';
import { loadPersona, savePersona } from './personas';
import { AppProvider } from './state/AppContext';
import './styles.css';

/**
 * Two ways to run:
 *  - amplify_outputs.json present (after `npx ampx sandbox` or an Amplify Hosting deploy)
 *    → Cloud mode: Cognito sign-in, AppSync, Lambda, DynamoDB.
 *  - otherwise, or with ?demo in the URL → Demo Mode, entirely in the browser.
 */
async function boot() {
  const root = createRoot(document.getElementById('root')!);

  if (amplifyOutputs && !forceDemo) {
    const { mountCloud } = await import('./cloudRoot');
    mountCloud(root, amplifyOutputs);
    return;
  }

  root.render(
    <StrictMode>
      <DemoRoot />
    </StrictMode>,
  );
}

function DemoRoot() {
  const api = useMemo(() => createDemoApi(), []);
  const [actor, setActor] = useState<Actor>(loadPersona);
  const switchPersona = useCallback((a: Actor) => {
    savePersona(a);
    setActor(a);
  }, []);
  useEffect(() => {
    document.title = `Blanket Run · ${actor.name}`;
  }, [actor]);
  return (
    <AppProvider api={api} actor={actor} canCoordinate={actor.isCoordinator} switchPersona={switchPersona}>
      <App />
    </AppProvider>
  );
}

void boot();
