import { StrictMode, useEffect, useMemo, useState } from 'react';
import type { Root } from 'react-dom/client';
import { Amplify } from 'aws-amplify';
import { fetchAuthSession, fetchUserAttributes, getCurrentUser } from 'aws-amplify/auth';
import { Authenticator, ThemeProvider, type Theme } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';
import type { Actor } from '../shared/domain';
import { createCloudApi } from './api/cloudApi';
import { App } from './App';
import { FoldedBlanket } from './components/illustrations';
import { enforceRolesInUi } from './config';
import { AppProvider } from './state/AppContext';

const theme: Theme = {
  name: 'blanket-run',
  tokens: {
    colors: {
      brand: {
        primary: {
          10: '#fbe8da',
          80: '#b65a2c',
          90: '#9c4b22',
          100: '#7e3c1b',
        },
      },
    },
    radii: { small: '12px', medium: '16px', large: '24px' },
    fonts: { default: { variable: { value: 'Inter, sans-serif' }, static: { value: 'Inter, sans-serif' } } },
  },
};

export function mountCloud(root: Root, outputs: Record<string, unknown>) {
  Amplify.configure(outputs);
  root.render(
    <StrictMode>
      <ThemeProvider theme={theme}>
        <div className="flex min-h-screen items-center justify-center bg-ivory px-4 py-10">
          <Authenticator
            signUpAttributes={['preferred_username']}
            formFields={{ signUp: { preferred_username: { label: 'Name volunteers will see', placeholder: 'e.g. Priya', isRequired: true, order: 1 } } }}
            components={{
              Header: () => (
                <div className="mb-6 flex flex-col items-center text-center">
                  <span className="grid size-16 place-items-center rounded-3xl bg-peach-soft"><FoldedBlanket width={46} /></span>
                  <h1 className="mt-4 font-display text-3xl font-extrabold text-earth">Blanket<span className="text-terracotta">Run</span></h1>
                  <p className="mt-2 max-w-sm text-earth-soft">A little warmth goes a long way. Sign in to see donations, shelter requests and pickups.</p>
                </div>
              ),
            }}
          >
            {({ signOut }) => <CloudApp signOut={() => signOut?.()} />}
          </Authenticator>
        </div>
      </ThemeProvider>
    </StrictMode>,
  );
}

function CloudApp({ signOut }: { signOut: () => void }) {
  const api = useMemo(() => createCloudApi(), []);
  const [actor, setActor] = useState<Actor | null>(null);

  useEffect(() => {
    (async () => {
      const [user, attrs, session] = await Promise.all([getCurrentUser(), fetchUserAttributes(), fetchAuthSession()]);
      const groups = (session.tokens?.accessToken.payload['cognito:groups'] as string[] | undefined) ?? [];
      setActor({
        id: user.userId, // Cognito sub — the same id the Lambda sees in event.identity.sub
        name: attrs.preferred_username || attrs.email?.split('@')[0] || user.username,
        isCoordinator: groups.includes('coordinators'),
        isManager: groups.includes('managers'),
      });
    })();
  }, []);

  if (!actor) {
    return (
      <div className="grid min-h-screen place-items-center bg-ivory font-display font-bold text-earth">Signing you in…</div>
    );
  }
  return (
    <AppProvider api={api} actor={actor} canCoordinate={actor.isCoordinator || !enforceRolesInUi} signOut={signOut}>
      <App />
    </AppProvider>
  );
}
