import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { GroupsProvider, useGroups } from './context/GroupsContext';
import Loader from './components/Loader';
import { DialogProvider } from './components/Dialog';
import Spend from './pages/Spend';
import GroupSettings from './pages/GroupSettings';
import UserSettings from './pages/UserSettings';

// Pages most visits never open load on demand, so the everyday ones start sooner.
const Login = lazy(() => import('./pages/Login'));
const Welcome = lazy(() => import('./pages/Welcome'));
const IncomeSetup = lazy(() => import('./pages/IncomeSetup'));
const CreateGroup = lazy(() => import('./pages/CreateGroup'));
const JoinGroup = lazy(() => import('./pages/JoinGroup'));
const Records = lazy(() => import('./pages/Records'));
import Workspace from './components/Workspace';
import { useFinance } from './lib/hooks';

function Home() {
  const { profile } = useAuth();
  const groups = useGroups();
  if (groups === undefined) return <Loader />;
  if (!groups.length) return <Navigate to="/new" replace state={{ first: true }} />;
  const target = groups.find((g) => g.id === profile.defaultGroupId) || groups[0];
  return <Navigate to={`/g/${target.id}`} replace />;
}

// Income is required (Flex is worked out from it): ask for it before anything else.
function IncomeGate({ children }) {
  const { user } = useAuth();
  const finance = useFinance(user.uid);
  const groups = useGroups();
  if (finance === undefined || groups === undefined) return <Loader />;
  if (!(Number(finance.income?.amount) > 0)) return <IncomeSetup />;
  return children;
}

function Gate() {
  return (
    <Suspense fallback={<Loader />}>
      <GateInner />
    </Suspense>
  );
}

function GateInner() {
  const { user, profile } = useAuth();
  if (user === undefined || (user && !profile)) return <Loader />;
  if (!user) return <Login />;
  if (!profile.name) return <Welcome />;
  return (
    <GroupsProvider>
      <IncomeGate>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/new" element={<CreateGroup />} />
          <Route path="/join" element={<JoinGroup />} />
          <Route path="/join/:code" element={<JoinGroup />} />
          {/* Big screens show these three side by side (Workspace); smaller ones one at a time. */}
          <Route element={<Workspace />}>
            <Route path="/g/:groupId" element={<Spend />} />
            <Route path="/g/:groupId/settings" element={<GroupSettings />} />
            <Route path="/me" element={<UserSettings />} />
          </Route>
          <Route path="/g/:groupId/records" element={<Records />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </IncomeGate>
    </GroupsProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <DialogProvider>
          <Gate />
        </DialogProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
