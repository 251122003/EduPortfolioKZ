import type { RouteObject } from 'react-router-dom';
import { Layout } from './ui/components/Layout';
import { FooterContainer } from './ui/containers/FooterContainer';
import { HeaderContainer } from './ui/containers/HeaderContainer';
import { RequireAuth } from './ui/containers/RequireAuth';
import { RequireRole } from './ui/containers/RequireRole';
import { AdminPage } from './ui/pages/AdminPage';
import { HomePage } from './ui/pages/HomePage';
import { LoginPage } from './ui/pages/LoginPage';
import { NotFoundPage } from './ui/pages/NotFoundPage';
import { OrganizationPage } from './ui/pages/OrganizationPage';
import { PrivacyPage } from './ui/pages/PrivacyPage';
import { ProfilePage } from './ui/pages/ProfilePage';
import { PublicOrganizationPage } from './ui/pages/PublicOrganizationPage';
import { RegisterOrganizationPage } from './ui/pages/RegisterOrganizationPage';
import { RegisterOtpPage } from './ui/pages/RegisterOtpPage';
import { RegisterPage } from './ui/pages/RegisterPage';
import { VerifyPage } from './ui/pages/VerifyPage';

export const routes: RouteObject[] = [
  {
    element: <Layout header={<HeaderContainer />} footer={<FooterContainer />} />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/register', element: <RegisterPage /> },
      { path: '/register/otp', element: <RegisterOtpPage /> },
      { path: '/register/organization', element: <RegisterOrganizationPage /> },
      { path: '/login', element: <LoginPage /> },
      { path: '/v/:token', element: <VerifyPage /> },
      { path: '/organizations/:id', element: <PublicOrganizationPage /> },
      { path: '/privacy', element: <PrivacyPage /> },
      {
        element: <RequireAuth />,
        children: [
          { path: '/me', element: <ProfilePage /> },
          {
            element: <RequireRole role="organization" />,
            children: [{ path: '/org', element: <OrganizationPage /> }],
          },
          {
            element: <RequireRole role="admin" />,
            children: [{ path: '/admin', element: <AdminPage /> }],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
