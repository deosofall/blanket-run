/**
 * AppSync JS resolver for the `onStockChanged` subscription.
 * Subscriptions in AppSync are triggered by the mutations listed in `.for(...)`;
 * this resolver simply passes each mutation's OpResult through to subscribers.
 */
export function request() {
  return {};
}

export const response = (ctx) => {
  return ctx.result;
};
