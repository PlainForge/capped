import { useEffect, useMemo } from 'react';
import { Outlet, useLocation, useMatch } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useGroups } from '../context/GroupsContext';
import { PaneContext, useWide } from '../lib/pane';
import Spend from '../pages/Spend';
import GroupSettings from '../pages/GroupSettings';
import UserSettings from '../pages/UserSettings';
import Loader from './Loader';

const LAST_GROUP = 'capped-last-group';

// The Spending page, Group settings and Profile. On phones and small windows each is its own page
// (the route's element). On big screens all three show at once, side by side, for the group in the
// address (or, on /me, the last group you had open), and the address only says which group.
export default function Workspace() {
  const wide = useWide();
  const groups = useGroups();
  const { profile } = useAuth();
  const { state } = useLocation();
  const routeGroup = useMatch('/g/:groupId/*')?.params.groupId;

  const groupId = useMemo(() => {
    if (routeGroup) return routeGroup;
    const from = state?.from?.match(/^\/g\/([^/]+)/)?.[1];
    const ids = (groups || []).map((g) => g.id);
    return [from, localStorage.getItem(LAST_GROUP), profile?.defaultGroupId, ids[0]].find((id) => id && ids.includes(id));
  }, [routeGroup, state?.from, groups, profile?.defaultGroupId]);

  useEffect(() => {
    if (routeGroup) localStorage.setItem(LAST_GROUP, routeGroup);
  }, [routeGroup]);

  const pane = useMemo(() => (groupId ? { groupId } : null), [groupId]);

  if (!wide) return <Outlet />;
  if (groups === undefined) return <Loader />;
  if (!pane) return <Outlet />; // no groups yet: the page itself says what to do

  return (
    <PaneContext.Provider value={pane}>
      <div className="panes">
        <div className="pane pane-profile">
          <UserSettings />
        </div>
        <div className="pane pane-spend">
          <Spend />
        </div>
        <div className="pane pane-group">
          <GroupSettings key={groupId} />
        </div>
      </div>
    </PaneContext.Provider>
  );
}
