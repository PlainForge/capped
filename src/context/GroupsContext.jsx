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
    let previous = new Map();
    return onSnapshot(
      q,
      (snap) => {
        // Groups that didn't change keep the same object, so pages built from them don't redo
        // their work (or re-run their effects) when some other group changes.
        const changed = new Set(snap.docChanges().map((c) => c.doc.id));
        const list = snap.docs.map((d) => (!changed.has(d.id) && previous.get(d.id)) || { id: d.id, ...d.data() });
        previous = new Map(list.map((g) => [g.id, g]));
        list.sort((a, b) => (a.createdAt?.toMillis?.() ?? Infinity) - (b.createdAt?.toMillis?.() ?? Infinity));
        setGroups(list);
      },
      () => setGroups([]),
    );
  }, [user]);

  return <GroupsContext.Provider value={groups}>{children}</GroupsContext.Provider>;
}

export const useGroups = () => useContext(GroupsContext);
