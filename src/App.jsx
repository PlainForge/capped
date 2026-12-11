import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { GroupsProvider, useGroups } from './context/GroupsContext';
import Loader from './components/Loader';
import { DialogProvider } from './components/Dialog';
import Login from './pages/Login';
import Welcome from './pages/Welcome';
import CreateGroup from './pages/CreateGroup';
import JoinGroup from './pages/JoinGroup';
import Spend from './pages/Spend';
import GroupSettings from './pages/GroupSettings';
import UserSettings from './pages/UserSettings';
import IncomeSetup from './pages/IncomeSetup';
import Records from './pages/Records';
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
          <Route path="/g/:groupId" element={<Spend />} />
          <Route path="/g/:groupId/settings" element={<GroupSettings />} />
          <Route path="/g/:groupId/records" element={<Records />} />
          <Route path="/me" element={<UserSettings />} />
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
