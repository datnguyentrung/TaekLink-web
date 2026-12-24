import type { ReactNode } from 'react';
import type { RouteObject } from 'react-router-dom';
import { ROUTES } from '@/constants/route.constants';
import { MainLayout } from '@/layouts/MainLayout';
import ChatPage from '@/pages/chat/ChatPage';
import GamePage from '@/pages/game/GamePage';
import NotFoundPage from '@/pages/errors/NotFoundPage';
import { AuthGuard } from './guards/AuthGuard';
import { TenantPathGate } from './guards/TenantPathGate';
import { lazyPage } from './lazyPage';

const loadGenerativeUiPlaygroundPage = () => import('@/pages/chat/GenerativeUiPlaygroundPage').then((m) => m.default);
const loadKnowledgeCatalogPage = () => import('@/pages/knowledge/KnowledgeCatalogPage').then((m) => m.default);
const loadKnowledgeFormPage = () => import('@/pages/knowledge/KnowledgeFormPage').then((m) => m.default);
const loadKnowledgeWorkbenchPage = () => import('@/pages/knowledge/KnowledgeWorkbenchPage').then((m) => m.default);
const loadUserManagementPage = () => import('@/pages/users/UserManagementPage').then((m) => m.default);
const loadSparringLobby = () => import('@/features/sparring/components/SparringLobby').then((m) => m.SparringLobby);
const loadSparringRoom = () => import('@/features/sparring/components/SparringRoom').then((m) => m.SparringRoom);
const loadPracticeLobby = () => import('@/features/sparring-practice/components/PracticeLobby').then((m) => m.PracticeLobby);
const loadPracticeRoom = () => import('@/features/sparring-practice/components/PracticeRoom').then((m) => m.PracticeRoom);

const requireAuth = (page: ReactNode) => <AuthGuard requireAuth>{page}</AuthGuard>;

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
    lazy: lazyPage(loadSparringLobby, requireAuth),
  },
  {
    path: '/tkd/practice',
    lazy: lazyPage(loadPracticeLobby, requireAuth),
  },
  {
    path: '/tkd/practice/:roomCode',
    lazy: lazyPage(loadPracticeRoom, requireAuth),
  },
  {
    path: '/tkd/:roomCode',
    lazy: lazyPage(loadSparringRoom, requireAuth),
  },
  {
    path: '/practice',
    lazy: lazyPage(loadPracticeLobby, requireAuth),
  },
  {
    path: '/practice/:roomCode',
    lazy: lazyPage(loadPracticeRoom, requireAuth),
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
            lazy: lazyPage(loadGenerativeUiPlaygroundPage, requireAuth),
          },
          {
            path: 'knowledge',
            lazy: lazyPage(loadKnowledgeCatalogPage, requireAuth),
          },
          {
            path: 'knowledge/forms/:formType',
            lazy: lazyPage(loadKnowledgeFormPage, requireAuth),
          },
          {
            path: 'knowledge/workbench',
            lazy: lazyPage(loadKnowledgeWorkbenchPage, requireAuth),
          },
          {
            path: 'users',
            lazy: lazyPage(loadUserManagementPage, requireAuth),
          },
          {
            path: 'users/deletion-requests',
            lazy: lazyPage(loadUserManagementPage, requireAuth),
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
