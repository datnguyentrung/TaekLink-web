import type { RouteObject } from 'react-router-dom';
import { ROUTES } from '@/constants/route.constants';
import { MainLayout } from '@/layouts/MainLayout';
import ChatPage from '@/pages/chat/ChatPage';
import GamePage from '@/pages/game/GamePage';
import GenerativeUiPlaygroundPage from '@/pages/chat/GenerativeUiPlaygroundPage';
import NotFoundPage from '@/pages/errors/NotFoundPage';
import KnowledgeCatalogPage from '@/pages/knowledge/KnowledgeCatalogPage';
import KnowledgeFormPage from '@/pages/knowledge/KnowledgeFormPage';
import KnowledgeWorkbenchPage from '@/pages/knowledge/KnowledgeWorkbenchPage';
import UserManagementPage from '@/pages/users/UserManagementPage';
import { SparringLobby } from '@/features/sparring/components/SparringLobby';
import { SparringRoom } from '@/features/sparring/components/SparringRoom';
import { PracticeLobby } from '@/features/sparring-practice/components/PracticeLobby';
import { PracticeRoom } from '@/features/sparring-practice/components/PracticeRoom';
import { AuthGuard } from './guards/AuthGuard';
import { TenantPathGate } from './guards/TenantPathGate';

export const privateRoutes: RouteObject[] = [
  {
    path: `${ROUTES.GAME}/*`,
    element: (
      <AuthGuard requireAuth allowSupabase>
        <GamePage />
      </AuthGuard>
    ),
  },
  {
    path: '/tkd',
    element: (
      <AuthGuard requireAuth>
        <SparringLobby />
      </AuthGuard>
    ),
  },
  {
    path: '/tkd/practice',
    element: (
      <AuthGuard requireAuth>
        <PracticeLobby />
      </AuthGuard>
    ),
  },
  {
    path: '/tkd/practice/:roomCode',
    element: (
      <AuthGuard requireAuth>
        <PracticeRoom />
      </AuthGuard>
    ),
  },
  {
    path: '/tkd/:roomCode',
    element: (
      <AuthGuard requireAuth>
        <SparringRoom />
      </AuthGuard>
    ),
  },
  {
    path: '/practice',
    element: (
      <AuthGuard requireAuth>
        <PracticeLobby />
      </AuthGuard>
    ),
  },
  {
    path: '/practice/:roomCode',
    element: (
      <AuthGuard requireAuth>
        <PracticeRoom />
      </AuthGuard>
    ),
  },
  {
    path: ROUTES.TENANT_ROOT,
    element: <TenantPathGate />,
    children: [
      {
        element: <MainLayout />,
        children: [
          {
            index: true,
            element: <ChatPage />,
          },
          {
            path: 'c/:sessionId',
            element: <ChatPage />,
          },
          {
            path: 'developer/generative-ui',
            element: (
              <AuthGuard requireAuth>
                <GenerativeUiPlaygroundPage />
              </AuthGuard>
            ),
          },
          {
            path: 'knowledge',
            element: (
              <AuthGuard requireAuth>
                <KnowledgeCatalogPage />
              </AuthGuard>
            ),
          },
          {
            path: 'knowledge/forms/:formType',
            element: (
              <AuthGuard requireAuth>
                <KnowledgeFormPage />
              </AuthGuard>
            ),
          },
          {
            path: 'knowledge/workbench',
            element: (
              <AuthGuard requireAuth>
                <KnowledgeWorkbenchPage />
              </AuthGuard>
            ),
          },
          {
            path: 'users',
            element: (
              <AuthGuard requireAuth>
                <UserManagementPage />
              </AuthGuard>
            ),
          },
          {
            path: 'users/deletion-requests',
            element: (
              <AuthGuard requireAuth>
                <UserManagementPage />
              </AuthGuard>
            ),
          },
        ],
      },
    ],
  },
  {
    path: ROUTES.NOT_FOUND,
    element: <NotFoundPage />,
  },
];
