import { createContext, useContext, useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from './AuthContext';

const GroupsContext = createContext(null);

export function GroupsProvider({ children }) {
  const { user } = useAuth();
  const [groups, setGroups] = useState(undefined);

  useEffect(() => {
    if (!user) {
      setGroups(undefined);
      return undefined;
    }
    const q = query(collection(db, 'groups'), where('members', 'array-contains', user.uid));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => (a.createdAt?.toMillis?.() ?? Infinity) - (b.createdAt?.toMillis?.() ?? Infinity));
        setGroups(list);
      },
      () => setGroups([]),
    );
  }, [user]);

  return <GroupsContext.Provider value={groups}>{children}</GroupsContext.Provider>;
}

export const useGroups = () => useContext(GroupsContext);
