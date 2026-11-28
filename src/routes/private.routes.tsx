import type { RouteObject } from 'react-router-dom';
import { ROUTES } from '@/constants/route.constants';
import { MainLayout } from '@/layouts/MainLayout';
import ChatPage from '@/pages/chat/ChatPage';
import NotFoundPage from '@/pages/errors/NotFoundPage';
import KnowledgeCatalogPage from '@/pages/knowledge/KnowledgeCatalogPage';
import KnowledgeFormPage from '@/pages/knowledge/KnowledgeFormPage';
import KnowledgeWorkbenchPage from '@/pages/knowledge/KnowledgeWorkbenchPage';
import { AuthGuard } from './guards/AuthGuard';

export const privateRoutes: RouteObject[] = [
  {
    element: (
      <AuthGuard requireAuth allowSupabase>
        <MainLayout />
      </AuthGuard>
    ),
    children: [
      {
        path: ROUTES.CHAT,
        element: <ChatPage />,
      },
    ],
  },
  {
    element: (
      <AuthGuard requireAuth>
        <MainLayout />
      </AuthGuard>
    ),
    children: [
      {
        path: ROUTES.KNOWLEDGE_CATALOG,
        element: <KnowledgeCatalogPage />,
      },
      {
        path: ROUTES.KNOWLEDGE_FORM,
        element: <KnowledgeFormPage />,
      },
      {
        path: ROUTES.KNOWLEDGE_WORKBENCH,
        element: <KnowledgeWorkbenchPage />,
      },
      {
        path: ROUTES.NOT_FOUND,
        element: <NotFoundPage />,
      },
    ],
  },
];
