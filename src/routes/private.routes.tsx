import type { RouteObject } from 'react-router-dom';
import { ROUTES } from '@/constants/route.constants';
import { MainLayout } from '@/layouts/MainLayout';
import ChatPage from '@/pages/chat/ChatPage';
import GenerativeUiPlaygroundPage from '@/pages/chat/GenerativeUiPlaygroundPage';
import NotFoundPage from '@/pages/errors/NotFoundPage';
import KnowledgeCatalogPage from '@/pages/knowledge/KnowledgeCatalogPage';
import KnowledgeFormPage from '@/pages/knowledge/KnowledgeFormPage';
import KnowledgeWorkbenchPage from '@/pages/knowledge/KnowledgeWorkbenchPage';
import { AuthGuard } from './guards/AuthGuard';
import { TenantPathGate } from './guards/TenantPathGate';

export const privateRoutes: RouteObject[] = [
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
        ],
      },
    ],
  },
  {
    path: ROUTES.NOT_FOUND,
    element: <NotFoundPage />,
  },
];
