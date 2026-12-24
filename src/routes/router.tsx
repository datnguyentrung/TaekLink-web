import { createBrowserRouter } from 'react-router-dom';
import { privateRoutes } from './private.routes';
import { publicRoutes } from './public.routes';
import { RouteError } from './RouteError';
import { RouteFallback } from './RouteFallback';

export const appRouter = createBrowserRouter([
  { HydrateFallback: RouteFallback, ErrorBoundary: RouteError, children: [...privateRoutes, ...publicRoutes] },
]);
