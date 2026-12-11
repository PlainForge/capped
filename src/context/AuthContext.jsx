import { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth } from '../firebase';
import { userRef } from '../lib/data';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = loading, null = signed out
  const [profile, setProfile] = useState(undefined);

  useEffect(() => onAuthStateChanged(auth, (u) => setUser(u ?? null)), []);

  useEffect(() => {
    if (!user) {
      setProfile(user === null ? null : undefined);
      return undefined;
    }
    setProfile(undefined);
    const ref = userRef(user.uid);
    return onSnapshot(ref, { includeMetadataChanges: true }, (snap) => {
      if (!snap.exists()) {
        // Only create the profile once the server confirms it's missing, never from an offline cache.
        if (snap.metadata.fromCache) return;
        setDoc(ref, {
          name: '',
          phone: user.phoneNumber || '',
          photoURL: '',
          defaultGroupId: null,
          theme: 'system',
          createdAt: serverTimestamp(),
        });
        return;
      }
      setProfile({ id: snap.id, ...snap.data() });
    });
  }, [user]);

  // Apply the theme from the profile and remember it for the next cold start.
  useEffect(() => {
    const theme = profile?.theme || localStorage.getItem('capped-theme') || 'system';
    if (theme === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    localStorage.setItem('capped-theme', theme);
    // The status bar (home screen app) and browser bars use theme-color: follow the chosen theme,
    // or the device's when it's "Device".
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      const own = meta.getAttribute('media')?.includes('dark') ? '#0d1117' : '#ffffff';
      meta.setAttribute('content', theme === 'dark' ? '#0d1117' : theme === 'light' ? '#ffffff' : own);
    });
  }, [profile?.theme]);

  return <AuthContext.Provider value={{ user, profile }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
