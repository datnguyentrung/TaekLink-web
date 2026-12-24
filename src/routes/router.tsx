import { createBrowserRouter } from 'react-router-dom';
import { privateRoutes } from './private.routes';
import { publicRoutes } from './public.routes';
import { RouteFallback } from './RouteFallback';

export const appRouter = createBrowserRouter([
  { HydrateFallback: RouteFallback, children: [...privateRoutes, ...publicRoutes] },
]);
