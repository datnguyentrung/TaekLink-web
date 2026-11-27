import type { RouteObject } from 'react-router-dom';
import { ROUTES } from '@/constants/route.constants';
import { AuthLayout } from '@/layouts/AuthLayout';
import ContextSelectPage from '@/pages/auth/ContextSelectPage';
import LoginPage from '@/pages/auth/LoginPage';
import { GuestChatPage } from '@/pages/chat/ChatPage';

export const publicRoutes: RouteObject[] = [
  {
    path: '/:tenantId',
    element: <GuestChatPage />,
  },
  {
    path: '/:tenantId/c/:sessionId',
    element: <GuestChatPage />,
  },
  {
    element: <AuthLayout />,
    children: [
      {
        path: ROUTES.LOGIN,
        element: <LoginPage />,
      },
      {
        path: ROUTES.CONTEXT_SELECT,
        element: <ContextSelectPage />,
      },
    ],
  },
];
