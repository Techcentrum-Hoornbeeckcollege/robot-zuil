import { useCallback, useState } from 'react';
import { AdminPanel } from './features/admin/AdminPanel';
import { PinLogin } from './features/admin/PinLogin';
import { useAdminSession } from './features/admin/useAdminSession';
import { HeightSlider } from './features/home/HeightSlider';
import { HomeScreen } from './features/home/HomeScreen';
import { MeetingDirections } from './features/home/MeetingDirections';
import { useHealth } from './hooks/useHealth';
import { useIdleReset } from './hooks/useIdleReset';
import { useKioskConfig } from './hooks/useKioskConfig';
import { useKioskHeartbeat } from './hooks/useKioskHeartbeat';
import { useStatusHub } from './hooks/useStatusHub';
import { holdsVisitorData } from './shell/viewState';
import type { AdminTab, View } from './shell/viewState';

/**
 * One page for the whole kiosk: the greeting screen with today's meetings,
 * directions to a meeting, the PIN login and the admin panel.
 *
 * No router. The kiosk browser runs full-screen without an address bar, back
 * button or swipe gestures (deploy/zuil-kiosk-user.js).
 */
export function App() {
  const { config, reload: reloadConfig } = useKioskConfig();
  const [view, setView] = useState<View>({ kind: 'home' });
  const { session, error, busy, login, logout } = useAdminSession();
  const health = useHealth();

  // Bumped by the hub so the meeting list re-fetches without polling.
  const [cacheNonce, setCacheNonce] = useState(0);
  const onCacheUpdated = useCallback(() => setCacheNonce((n) => n + 1), []);
  const onSettingsUpdated = useCallback(() => {
    reloadConfig();
    setCacheNonce((n) => n + 1);
  }, [reloadConfig]);

  useStatusHub({ onCacheUpdated, onSettingsUpdated });
  useKioskHeartbeat();

  const goHome = useCallback(() => setView({ kind: 'home' }), []);

  useIdleReset(config.idleTimeoutMs, () => {
    if (holdsVisitorData(view)) {
      goHome();
    }
  });

  const openSettings = useCallback(() => {
    setView(session?.authenticated ? { kind: 'admin', tab: 'outlook' } : { kind: 'login' });
  }, [session]);

  const leaveAdmin = useCallback(() => {
    void logout();
    goHome();
  }, [goHome, logout]);

  const setTab = useCallback((tab: AdminTab) => setView({ kind: 'admin', tab }), []);

  switch (view.kind) {
    case 'home':
    case 'meeting':
      // The height slider stays docked on the right of every visitor screen.
      return (
        <main className="visitor">
          <div className="visitor-main">
            {view.kind === 'home' ? (
              <HomeScreen
                refreshNonce={cacheNonce}
                health={health.level}
                onOpenMeeting={(entry) => setView({ kind: 'meeting', entry })}
                onOpenSettings={openSettings}
              />
            ) : (
              <MeetingDirections entry={view.entry} onBack={goHome} />
            )}
          </div>
          <HeightSlider />
        </main>
      );

    case 'login':
      return (
        <PinLogin
          error={error}
          busy={busy}
          credentialsAreDefault={session?.credentialsAreDefault ?? false}
          onSubmit={async (pin) => {
            if (await login(pin)) {
              setView({ kind: 'admin', tab: 'outlook' });
            }
          }}
          onCancel={goHome}
        />
      );

    case 'admin':
      return (
        <AdminPanel
          tab={view.tab}
          onTab={setTab}
          onLeave={leaveAdmin}
          onChanged={onSettingsUpdated}
        />
      );

    default: {
      const exhaustive: never = view;
      return exhaustive;
    }
  }
}
