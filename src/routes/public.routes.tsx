import { Navigate, type RouteObject } from 'react-router-dom';
import { ROUTES } from '@/constants/route.constants';
import { AuthLayout } from '@/layouts/AuthLayout';
import { SupportLayout } from '@/features/support/components/SupportLayout/SupportLayout';
import SupportHubPage from '@/features/support/pages/SupportHubPage/SupportHubPage';
import SpriteSheetStudioPage from '@/features/support/tools/sprite-sheet-studio/pages/SpriteSheetStudioPage';
import PoomsaePage from '@/features/support/tools/poomsae/pages/PoomsaePage';
import PoomsaeRulesPage from '@/features/support/tools/poomsae/pages/PoomsaeRulesPage';
import PoomsaeLevelsPage from '@/features/support/tools/poomsae/pages/PoomsaeLevelsPage';
import ContextSelectPage from '@/pages/auth/ContextSelectPage';
import LoginPage from '@/pages/auth/LoginPage';
import NotFoundPage from '@/pages/errors/NotFoundPage';
import AuthCallbackPage from '@/pages/auth/AuthCallbackPage';

export const publicRoutes: RouteObject[] = [
  ...(import.meta.env.DEV ? [{
    path: ROUTES.SUPPORT_MOTION_LAB,
    lazy: async () => ({ Component: (await import('@/features/motion-assessment/MotionLab')).default }),
  }] : []),
  {
    path: ROUTES.ROOT,
    element: <Navigate to={ROUTES.SUPPORT} replace />,
  },
  // Always registered so '/privacy' is never read as a tenant path.
  __PRIVACY_VISIBLE__
    ? {
        path: ROUTES.PRIVACY,
        lazy: async () => ({
          Component: (await import('@/features/legal/pages/PrivacyPolicyPage/PrivacyPolicyPage')).default,
        }),
      }
    : { path: ROUTES.PRIVACY, element: <NotFoundPage /> },
  {
    element: <SupportLayout />,
    children: [
      {
        path: ROUTES.SUPPORT,
        element: <SupportHubPage />,
      },
      {
        path: ROUTES.SUPPORT_SPRITE_SHEET_STUDIO,
        element: <SpriteSheetStudioPage />,
      },
      {
        path: ROUTES.SUPPORT_POOMSAE,
        element: <PoomsaePage />,
      },
      {
        path: ROUTES.SUPPORT_POOMSAE_LIMITS,
        element: <PoomsaeRulesPage />,
      },
      {
        path: ROUTES.SUPPORT_POOMSAE_LEVELS,
        element: <PoomsaeLevelsPage />,
      },
    ],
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
