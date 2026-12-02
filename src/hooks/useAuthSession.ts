import { useState, useEffect, useCallback } from 'react';
import type { UserProfile } from '../types/study';
import { loadCompiledSession } from '../storage/sessionDb';
import {
  listUserLibraryPdfs,
  savePdfToLibrary,
  type SavedLibraryEntry,
} from '../storage/libraryDb';

export interface OAuthProviderStatus {
  google: boolean;
  github: boolean;
}

export function useAuthSession() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [providers, setProviders] = useState<OAuthProviderStatus>({
    google: false,
    github: false,
  });
  const [libraryEntries, setLibraryEntries] = useState<SavedLibraryEntry[]>([]);

  const syncGuestAndLoadLibrary = useCallback(async (activeUser: UserProfile) => {
    try {
      const guestDoc = await loadCompiledSession();
      const existing = await listUserLibraryPdfs(activeUser.id);
      if (guestDoc && !existing.some((e) => e.doc.id === guestDoc.id)) {
        await savePdfToLibrary(activeUser.id, guestDoc);
        setLibraryEntries(await listUserLibraryPdfs(activeUser.id));
      } else {
        setLibraryEntries(existing);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    let active = true;

    fetch('/api/auth/providers')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: OAuthProviderStatus | null) => {
        if (active && data) setProviders(data);
      })
      .catch(() => {});

    fetch('/api/auth/session')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { user?: UserProfile | null } | null) => {
        if (!active) return;
        if (data?.user) {
          setUser(data.user);
          void syncGuestAndLoadLibrary(data.user);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [syncGuestAndLoadLibrary]);

  const refreshLibrary = useCallback(async () => {
    if (!user) return;
    setLibraryEntries(await listUserLibraryPdfs(user.id));
  }, [user]);

  const signOut = useCallback(async () => {
    setUser(null);
    setLibraryEntries([]);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore network error
    }
  }, []);

  return {
    user,
    providers,
    libraryEntries,
    refreshLibrary,
    signOut,
  };
}
