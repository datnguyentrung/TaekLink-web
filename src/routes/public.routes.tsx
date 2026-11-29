import type { RouteObject } from 'react-router-dom';
import { ROUTES } from '@/constants/route.constants';
import { AuthLayout } from '@/layouts/AuthLayout';
import ContextSelectPage from '@/pages/auth/ContextSelectPage';
import LoginPage from '@/pages/auth/LoginPage';
import AuthCallbackPage from '@/pages/auth/AuthCallbackPage';
import { RootRedirect } from './guards/TenantPathGate';

export const publicRoutes: RouteObject[] = [
  {
    path: ROUTES.ROOT,
    element: <RootRedirect />,
  },
  {
    element: <AuthLayout />,
    children: [
      {
        path: ROUTES.LOGIN,
        element: <LoginPage />,
      },
      {
        path: ROUTES.AUTH_CALLBACK,
        element: <AuthCallbackPage />,
      },
      {
        path: ROUTES.CONTEXT_SELECT,
        element: <ContextSelectPage />,
      },
    ],
  },
];
