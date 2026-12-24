import type { ComponentType, ReactNode } from 'react';
import type { LazyRouteFunction, RouteObject } from 'react-router-dom';

/** Route `lazy` loader: fetches the page chunk, optionally wrapping the page in a guard. */
export function lazyPage(
  load: () => Promise<ComponentType>,
  wrap: (page: ReactNode) => ReactNode = (page) => page,
): LazyRouteFunction<RouteObject> {
  return async () => {
    const Page = await load();
    return { element: wrap(<Page />) };
  };
}
