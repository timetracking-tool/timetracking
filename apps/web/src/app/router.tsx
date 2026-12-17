import { Center, Loader, useMantineColorScheme } from '@mantine/core';
import { useEffect } from 'react';
import { createBrowserRouter, Navigate, Outlet, useLocation } from 'react-router-dom';
import { AdminHomePage } from '@/features/admin/AdminHomePage';
import { ExpenseCategoriesPage } from '@/features/admin/ExpenseCategoriesPage';
import { ProjectEditorPage } from '@/features/admin/ProjectEditorPage';
import { ProjectsPage } from '@/features/admin/ProjectsPage';
import { UserEditorPage } from '@/features/admin/UserEditorPage';
import { UsersPage } from '@/features/admin/UsersPage';
import { WorkItemsPage } from '@/features/admin/WorkItemsPage';
import { InboxPage } from '@/features/approvals/InboxPage';
import { ReviewExpensePage } from '@/features/approvals/ReviewExpensePage';
import { ReviewTimesheetPage } from '@/features/approvals/ReviewTimesheetPage';
import { SignInPage } from '@/features/auth/SignInPage';
import { ForbiddenPage, NotFoundPage, RouteErrorPage } from '@/features/errors/ErrorPages';
import { ExpenseEditorPage } from '@/features/expenses/ExpenseEditorPage';
import { ExpensesPage } from '@/features/expenses/ExpensesPage';
import { NewExpensePage } from '@/features/expenses/NewExpensePage';
import { AttentionPage } from '@/features/home/AttentionPage';
import { HomePage } from '@/features/home/HomePage';
import { MorePage } from '@/features/profile/MorePage';
import { ProfilePage } from '@/features/profile/ProfilePage';
import { MyHoursPage } from '@/features/reports/MyHoursPage';
import { StatusEditorPage } from '@/features/status-reports/StatusEditorPage';
import { StatusListPage } from '@/features/status-reports/StatusListPage';
import { ChooseProjectsPage } from '@/features/time/pages/ChooseProjectsPage';
import { DetailPage } from '@/features/time/pages/DetailPage';
import { HistoryPage } from '@/features/time/pages/HistoryPage';
import { MultiEntryPage } from '@/features/time/pages/MultiEntryPage';
import { SubmitPage } from '@/features/time/pages/SubmitPage';
import { TimeLanding, WeekPage } from '@/features/time/pages/WeekPage';
import { useCan, useSession } from '@/lib/session';
import { AppLayout } from './shell/AppLayout';

/** Signed in and /me loaded; otherwise to sign-in, remembering where we were going. */
function RequireAuth() {
  const { signedIn, me, loading } = useSession();
  const location = useLocation();
  const { setColorScheme } = useMantineColorScheme();
  const theme = me?.preferences.theme;
  const density = me?.preferences.density;
  useEffect(() => {
    if (theme) setColorScheme(theme);
  }, [theme, setColorScheme]);
  // global.css reads this attribute (NF-20).
  useEffect(() => {
    document.documentElement.dataset.density = density ?? 'comfortable';
  }, [density]);

  if (loading)
    return (
      <Center mih="100dvh">
        <Loader />
      </Center>
    );
  if (!signedIn || !me) return <Navigate to="/signin" replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}

function RequireAdmin() {
  return useCan('admin') ? <Outlet /> : <ForbiddenPage />;
}

function RequireApprover() {
  return useCan('approver') ? <Outlet /> : <ForbiddenPage />;
}

/** "/" honours the landing preference. */
function Landing() {
  const { me } = useSession();
  return me?.preferences.landing === 'time' ? <Navigate to="/time" replace /> : <HomePage />;
}

export const router = createBrowserRouter([
  { path: '/signin', element: <SignInPage />, errorElement: <RouteErrorPage /> },
  {
    element: <RequireAuth />,
    errorElement: <RouteErrorPage />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <Landing /> },
          { path: 'home', element: <HomePage /> },
          { path: 'attention', element: <AttentionPage /> },
          { path: 'time', element: <TimeLanding /> },
          { path: 'time/history', element: <HistoryPage /> },
          { path: 'time/:weekStart', element: <WeekPage /> },
          { path: 'time/:weekStart/submit', element: <SubmitPage /> },
          { path: 'time/:weekStart/projects', element: <ChooseProjectsPage /> },
          { path: 'time/:weekStart/entry', element: <MultiEntryPage /> },
          { path: 'time/:weekStart/:projectId', element: <DetailPage /> },
          { path: 'expenses', element: <ExpensesPage /> },
          { path: 'expenses/new', element: <NewExpensePage /> },
          { path: 'expenses/:id', element: <ExpenseEditorPage /> },
          {
            path: 'approvals',
            element: <RequireApprover />,
            children: [
              { index: true, element: <InboxPage /> },
              { path: 'timesheets/:id', element: <ReviewTimesheetPage /> },
              { path: 'expenses/:id', element: <ReviewExpensePage /> },
            ],
          },
          { path: 'status', element: <StatusListPage /> },
          { path: 'status/:projectId/:weekStart', element: <StatusEditorPage /> },
          { path: 'reports/my-hours', element: <MyHoursPage /> },
          { path: 'profile', element: <ProfilePage /> },
          { path: 'more', element: <MorePage /> },
          {
            path: 'admin',
            element: <RequireAdmin />,
            children: [
              { index: true, element: <AdminHomePage /> },
              { path: 'users', element: <UsersPage /> },
              { path: 'users/new', element: <UserEditorPage /> },
              { path: 'users/:id/:tab?', element: <UserEditorPage /> },
              { path: 'projects', element: <ProjectsPage /> },
              { path: 'projects/new', element: <ProjectEditorPage /> },
              { path: 'projects/:id/:tab?', element: <ProjectEditorPage /> },
              { path: 'expense-categories', element: <ExpenseCategoriesPage /> },
              { path: 'work-items', element: <WorkItemsPage /> },
            ],
          },
          { path: '403', element: <ForbiddenPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
