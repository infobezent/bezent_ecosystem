import { lazy, Suspense, type ComponentType, type ReactElement } from 'react';
import { LoadingState } from '../../design-system/components';

/**
 * Creates a route-level code-split React element from a named module export,
 * wrapped in a Suspense boundary using BEZENT's standard LoadingState.
 */
export function lazyRoute<TModule extends Record<string, unknown>, TKey extends keyof TModule>(
  loader: () => Promise<TModule>,
  exportName: TKey,
  props?: Record<string, unknown>,
): ReactElement {
  const LazyComponent = lazy(async () => {
    const mod = await loader();
    return {
      default: mod[exportName] as ComponentType<Record<string, unknown>>,
    };
  });

  return (
    <Suspense fallback={<LoadingState label="Loading…" fill />}>
      <LazyComponent {...(props ?? {})} />
    </Suspense>
  );
}
