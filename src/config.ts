/**
 * `amplify_outputs.json` is written by `npx ampx sandbox` (local) or by the Amplify
 * Hosting build. import.meta.glob returns {} when the file does not exist, so the
 * app still builds and runs in Demo Mode without any AWS account.
 */
const found = import.meta.glob('../amplify_outputs.json', { eager: true, import: 'default' }) as Record<string, Record<string, unknown>>;

export const amplifyOutputs: Record<string, unknown> | null = Object.values(found)[0] ?? null;

/** Append ?demo to the URL to force Demo Mode even when a backend exists. */
export const forceDemo = new URLSearchParams(window.location.search).has('demo');

/** Mirror of the stock-ops ENFORCE_ROLES env var, only used to hide/show coordinator tools. */
export const enforceRolesInUi = import.meta.env.VITE_ENFORCE_ROLES === 'true';
