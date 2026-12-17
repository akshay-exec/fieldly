import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};

/**
 * Returns `server` during SSR/initial hydration and `client` once hydrated
 * on the browser, avoiding hydration mismatches without calling setState in an effect.
 */
export function useClientOnlyValue<S, C>(server: S, client: C): S | C {
  const isClient = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  return isClient ? client : server;
}
