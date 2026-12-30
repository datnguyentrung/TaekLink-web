import { Navigate, type RouteObject } from 'react-router-dom';
import { ROUTES } from '@/constants/route.constants';
import { AuthLayout } from '@/layouts/AuthLayout';
import { SupportLayout } from '@/features/support/components/SupportLayout/SupportLayout';
import SupportHubPage from '@/features/support/pages/SupportHubPage/SupportHubPage';
import ContextSelectPage from '@/pages/auth/ContextSelectPage';
import LoginPage from '@/pages/auth/LoginPage';
import NotFoundPage from '@/pages/errors/NotFoundPage';
import AuthCallbackPage from '@/pages/auth/AuthCallbackPage';
import { lazyPage } from './lazyPage';

export const publicRoutes: RouteObject[] = [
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
        path: ROUTES.SUPPORT_MOTION_LAB,
        lazy: lazyPage(() => import('@/features/motion-assessment/MotionLab').then((m) => m.default)),
      },
      {
        path: ROUTES.SUPPORT_MOTION_REPLAY,
        lazy: lazyPage(() => import('@/features/support/tools/motion-replay/pages/MotionReplayPage').then((m) => m.default)),
      },
      {
        path: ROUTES.SUPPORT_SPRITE_SHEET_STUDIO,
        lazy: lazyPage(() => import('@/features/support/tools/sprite-sheet-studio/pages/SpriteSheetStudioPage').then((m) => m.default)),
      },
      {
        path: ROUTES.SUPPORT_POOMSAE,
        lazy: lazyPage(() => import('@/features/support/tools/poomsae/pages/PoomsaePage').then((m) => m.default)),
      },
      {
        path: ROUTES.SUPPORT_POOMSAE_LIMITS,
        lazy: lazyPage(() => import('@/features/support/tools/poomsae/pages/PoomsaeRulesPage').then((m) => m.default)),
      },
      {
        path: ROUTES.SUPPORT_POOMSAE_LEVELS,
        lazy: lazyPage(() => import('@/features/support/tools/poomsae/pages/PoomsaeLevelsPage').then((m) => m.default)),
      },
      {
        path: ROUTES.SUPPORT_POOMSAE_TEMPLATES,
        lazy: lazyPage(() => import('@/features/support/tools/poomsae-templates/pages/PoomsaeTemplatesPage').then((m) => m.default)),
      },
      {
        path: ROUTES.SUPPORT_DATASET_VAULT,
        lazy: lazyPage(() => import('@/features/support/tools/dataset-vault/pages/DatasetVaultPage').then((m) => m.default)),
      },
      {
        path: ROUTES.TAKE_A_PHOTO,
        lazy: lazyPage(() => import('@/features/support/tools/photo-lab/pages/PhotoLabPage').then((m) => m.default)),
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
