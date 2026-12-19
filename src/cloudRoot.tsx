import { StrictMode, useEffect, useMemo, useState } from 'react';
import type { Root } from 'react-dom/client';
import { Amplify } from 'aws-amplify';
import { fetchAuthSession, fetchUserAttributes, getCurrentUser } from 'aws-amplify/auth';
import { Authenticator, ThemeProvider, type Theme } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';
import type { Actor } from '../shared/domain';
import { createCloudApi } from './api/cloudApi';
import { App } from './App';
import { IconSnow } from './components/Icons';
import { enforceRolesInUi } from './config';
import { AppProvider } from './state/AppContext';

const theme: Theme = {
  name: 'blanket-run',
  tokens: {
    colors: {
      brand: {
        primary: {
          10: '#fff7ed',
          80: '#ea580c',
          90: '#c2410c',
          100: '#9a3412',
        },
      },
    },
    radii: { small: '8px', medium: '10px', large: '14px' },
  },
};

export function mountCloud(root: Root, outputs: Record<string, unknown>) {
  Amplify.configure(outputs);
  root.render(
    <StrictMode>
      <ThemeProvider theme={theme}>
        <div className="auth-wrap">
          <Authenticator
            signUpAttributes={['preferred_username']}
            formFields={{ signUp: { preferred_username: { label: 'Name volunteers will see', placeholder: 'e.g. Priya', isRequired: true, order: 1 } } }}
            components={{
              Header: () => (
                <div className="auth-brand">
                  <span className="brand-mark"><IconSnow size={22} /></span>
                  <h1>Blanket Run</h1>
                  <p>Turn donated blankets and jackets into deliveries, without double-booking a single bundle.</p>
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
      });
    })();
  }, []);

  if (!actor) {
    return (
      <div className="loading full"><span className="spinner" /> Signing you in…</div>
    );
  }
  return (
    <AppProvider api={api} actor={actor} canCoordinate={actor.isCoordinator || !enforceRolesInUi} signOut={signOut}>
      <App />
    </AppProvider>
  );
}
