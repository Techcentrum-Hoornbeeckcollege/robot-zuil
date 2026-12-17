import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import {
  Activity,
  CalendarClock,
  ChevronRight,
  Cpu,
  DoorOpen,
  KeyRound,
  LogOut,
  Monitor,
  Moon,
  MonitorSmartphone,
  PanelLeft,
  RefreshCw,
  Sun,
} from 'lucide-react';
import { OnScreenKeyboard } from '../../components/OnScreenKeyboard';
import { api, ApiError } from '../../api/client';
import type { AdminFieldError, AdminRoom, AdminSettings, AdminSettingsUpdate } from '../../api/types';
import { useIdleReset } from '../../hooks/useIdleReset';
import { ADMIN_NAV, adminNavItem } from '../../shell/viewState';
import type { AdminTab } from '../../shell/viewState';
import { AccountForm } from './AccountForm';
import { DeviceScanPanel } from './DeviceScanPanel';
import { readSaveFailure } from './saveFailure';
import { UnsavedContext } from './unsaved';
import type { UnsavedRegistry } from './unsaved';
import { useAppearance } from './useAppearance';
import type { Appearance } from './useAppearance';
import { DeviceSettingsForm } from './DeviceSettingsForm';
import { DiagnosticsPanel } from './DiagnosticsPanel';
import { LogPanel } from './LogPanel';
import { GraphSettingsForm } from './GraphSettingsForm';
import { KioskPanel } from './KioskPanel';
import { PrivacySettingsForm } from './PrivacySettingsForm';
import { RoomsEditor } from './RoomsEditor';
import { SyncSettingsForm } from './SyncSettingsForm';
import { SystemSettingsForm } from './SystemSettingsForm';

interface Props {
  tab: AdminTab;
  onTab: (tab: AdminTab) => void;
  onLeave: () => void;
  /** Called after a save, so the kiosk can pick up a changed idle timeout. */
  onChanged: () => void;
}

/**
 * Two minutes of inactivity in here and we leave.
 *
 * Shorter than the visitor-facing timeout, because a settings panel left open
 * on a lobby kiosk is worse than an attract screen left open. The server's
 * sliding 15-minute session expiry is the real guard; this is so the screen does
 * not sit there advertising itself.
 */
const ADMIN_IDLE_MS = 120_000;

const ICONS: Record<AdminTab, ComponentType<{ className?: string }>> = {
  outlook: KeyRound,
  rooms: DoorOpen,
  sync: RefreshCw,
  device: Cpu,
  display: MonitorSmartphone,
  system: CalendarClock,
  diagnostics: Activity,
};

const APPEARANCES: { id: Appearance; label: string; icon: ComponentType }[] = [
  { id: 'light', label: 'Licht', icon: Sun },
  { id: 'dark', label: 'Donker', icon: Moon },
  { id: 'system', label: 'Systeem', icon: Monitor },
];

export function AdminPanel({ tab, onTab, onLeave, onChanged }: Props) {
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [errors, setErrors] = useState<AdminFieldError[]>([]);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [appearance, setAppearance, dark] = useAppearance();
  const [collapsed, setCollapsed] = useState(
    () => window.localStorage.getItem('sidebar_state') === 'collapsed',
  );
  const root = useRef<HTMLDivElement>(null);

  const toggleSidebar = () =>
    setCollapsed((c) => {
      window.localStorage.setItem('sidebar_state', c ? 'expanded' : 'collapsed');
      return !c;
    });

  // Forms with changes that are not stored yet, by key. A ref, not state:
  // reporting must not re-render the whole panel on every keystroke.
  const dirtyForms = useRef(new Set<string>());
  const unsaved = useMemo<UnsavedRegistry>(
    () => ({
      report: (key, dirty) => {
        if (dirty) dirtyForms.current.add(key);
        else dirtyForms.current.delete(key);
      },
    }),
    [],
  );

  // What the admin asked for while there were unsaved changes; asked about
  // first instead of throwing the changes away without a word.
  const [pending, setPending] = useState<{ kind: 'tab'; tab: AdminTab } | { kind: 'leave' } | null>(
    null,
  );

  const settingsLoaded = useRef(false);
  useEffect(() => {
    settingsLoaded.current = settings !== null;
  }, [settings]);

  // Saved/errors belong to the page they were shown on. A failure to load
  // the settings is shown instead of the panel, so it is not cleared here.
  useEffect(() => {
    setSaved(false);
    setErrors([]);
    setPending(null);
    setFailure((previous) => (settingsLoaded.current ? null : previous));
  }, [tab]);


  useEffect(() => {
    const controller = new AbortController();

    api
      .adminSettings(controller.signal)
      .then(setSettings)
      .catch((caught: unknown) => {
        if (caught instanceof ApiError && caught.status === 401) {
          setExpired(true);
        } else if (!controller.signal.aborted) {
          setFailure('De instellingen konden niet worden geladen.');
        }
      });

    return () => controller.abort();
  }, []);

  const leave = useCallback(() => {
    void api.adminLogout();
    onLeave();
  }, [onLeave]);

  useIdleReset(ADMIN_IDLE_MS, leave);

  const goTo = (next: AdminTab) => {
    if (next === tab) return;
    if (dirtyForms.current.size > 0) setPending({ kind: 'tab', tab: next });
    else onTab(next);
  };

  const requestLeave = () => {
    if (dirtyForms.current.size > 0) setPending({ kind: 'leave' });
    else leave();
  };

  const discard = () => {
    const action = pending;
    dirtyForms.current.clear();
    setPending(null);
    if (action?.kind === 'tab') onTab(action.tab);
    else if (action?.kind === 'leave') leave();
  };

  const save = useCallback(
    async (update: AdminSettingsUpdate) => {
      setBusy(true);
      setErrors([]);
      setFailure(null);
      setSaved(false);

      try {
        setSettings(await api.adminSaveSettings(update));
        setSaved(true);
        onChanged();
      } catch (caught) {
        if (caught instanceof ApiError && caught.status === 401) {
          setExpired(true);
        } else {
          const result = readSaveFailure(caught);
          setErrors(result.errors);
          setFailure(result.message);
        }
      } finally {
        setBusy(false);
      }
    },
    [onChanged],
  );

  const roomsSaved = useCallback(
    (rooms: AdminRoom[]) => {
      setSettings((previous) => (previous ? { ...previous, rooms } : previous));
      onChanged();
    },
    [onChanged],
  );

  const rootClass = `admin-root admin-shell${dark ? ' dark' : ''}${collapsed ? ' admin-collapsed' : ''}`;

  if (expired || !settings) {
    return (
      <div className={`admin-root pin-screen${dark ? ' dark' : ''}`}>
        <div className="pin-card">
          <h1 className="pin-title">{expired ? 'Sessie verlopen' : 'Instellingen'}</h1>
          <p className="pin-description">
            {expired
              ? 'U bent uitgelogd. Open Instellingen opnieuw om in te loggen.'
              : failure ?? 'Laden…'}
          </p>
          <button className="btn btn-primary" type="button" onClick={expired ? onLeave : leave}>
            Terug naar start
          </button>
        </div>
      </div>
    );
  }

  const current = adminNavItem(tab);

  return (
    <div ref={root} className={rootClass}>
      <aside className="sidebar">
        <div className="sidebar-header">
          <span className="sidebar-logo">H</span>
          <span className="sidebar-app">
            <strong>Robot-zuil</strong>
            <small>Techcentrum Amersfoort</small>
          </span>
        </div>

        <nav className="sidebar-nav">
          {ADMIN_NAV.map((group) => (
            <div key={group.label} className="sidebar-group">
              <div className="sidebar-group-label">{group.label}</div>
              {group.items.map((item) => {
                const Icon = ICONS[item.id];
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.label}
                    className={item.id === tab ? 'sidebar-item sidebar-item-active' : 'sidebar-item'}
                    onClick={() => goTo(item.id)}
                  >
                    <Icon className="icon" />
                    <span className="sidebar-label">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="appearance" role="radiogroup" aria-label="Weergave">
            {APPEARANCES.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={appearance === id}
                title={label}
                className={appearance === id ? 'appearance-tab appearance-tab-active' : 'appearance-tab'}
                onClick={() => setAppearance(id)}
              >
                <Icon />
                <span className="sidebar-label">{label}</span>
              </button>
            ))}
          </div>

          <button type="button" className="sidebar-item sidebar-user" onClick={requestLeave}>
            <span className="avatar">{settings.username.slice(0, 2).toUpperCase()}</span>
            <span className="sidebar-label sidebar-user-text">
              <strong>{settings.username}</strong>
              <small>Uitloggen</small>
            </span>
            <LogOut className="icon sidebar-label" />
          </button>
        </div>
      </aside>

      <div className="inset">
        <header className="content-header">
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Zijbalk in- of uitklappen"
            onClick={toggleSidebar}
          >
            <PanelLeft />
          </button>
          <nav className="breadcrumbs">
            <span>Instellingen</span>
            <ChevronRight />
            <span className="breadcrumb-current">{current.label}</span>
          </nav>
          <button type="button" className="btn btn-outline content-exit" onClick={requestLeave}>
            <LogOut /> Terug naar start
          </button>
        </header>

        <UnsavedContext.Provider value={unsaved}>
        <div className="page">
          {pending && (
            <div className="warning admin-unsaved" role="alertdialog">
              <p>
                Je hebt wijzigingen op deze pagina die nog niet zijn opgeslagen. Druk op{' '}
                <strong>Opslaan</strong> om ze te bewaren.
              </p>
              <div className="admin-actions">
                <button className="button" type="button" onClick={() => setPending(null)}>
                  Blijven
                </button>
                <button className="button button-danger" type="button" onClick={discard}>
                  Wijzigingen weggooien
                </button>
              </div>
            </div>
          )}

          <div className="page-heading">
            <h1>{current.label}</h1>
            <p>{current.description}</p>
          </div>

          {settings.credentialsAreDefault && (
            <p className="warning">
              De standaardpincode (1234) is nog actief. Iedereen die dit project kent, kan hier
              binnen. Stel onder <strong>Account &amp; systeem</strong> een eigen pincode in.
            </p>
          )}

          {failure && <p className="error">{failure}</p>}

          {tab === 'outlook' && (
            <GraphSettingsForm
              key={`graph-${settings.graph.secretIsSet}-${settings.graph.tenantId}-${settings.graph.clientId}-${settings.graph.timeZone}`}
              settings={settings.graph}
              errors={errors}
              busy={busy}
              saved={saved}
              onSave={save}
            />
          )}

          {tab === 'sync' && (
            <SyncSettingsForm
              key={JSON.stringify(settings.sync)}
              settings={settings.sync}
              errors={errors}
              busy={busy}
              saved={saved}
              onSave={save}
            />
          )}

          {tab === 'rooms' && (
            <RoomsEditor
              key="rooms"
              rooms={settings.rooms}
              onSaved={roomsSaved}
            />
          )}

          {tab === 'device' && (
            <>
              <DeviceScanPanel />
              <DeviceSettingsForm
                key={JSON.stringify(settings.device)}
                settings={settings.device}
                rooms={settings.rooms}
                errors={errors}
                busy={busy}
                saved={saved}
                onSave={save}
              />
            </>
          )}

          {tab === 'display' && (
            <>
              <PrivacySettingsForm
                key={JSON.stringify(settings.privacy)}
                settings={settings.privacy}
                errors={errors}
                busy={busy}
                saved={saved}
                onSave={save}
              />
            </>
          )}

          {tab === 'system' && (
            <>
              <h2 className="section-title">Pincode</h2>
              <AccountForm
                key={settings.username}
                username={settings.username}
                credentialsAreDefault={settings.credentialsAreDefault}
                onChanged={onLeave}
              />
              <h2 className="section-title">Systeem</h2>
              <SystemSettingsForm
                key={JSON.stringify([settings.security, settings.network, settings.browser])}
                security={settings.security}
                network={settings.network}
                browser={settings.browser}
                errors={errors}
                busy={busy}
                saved={saved}
                onSave={save}
              />
              <h2 className="section-title">Kioskmodus</h2>
              <KioskPanel />
            </>
          )}

          {tab === 'diagnostics' && (
            <>
              <DiagnosticsPanel />
              <LogPanel />
            </>
          )}
        </div>
        </UnsavedContext.Provider>
      </div>

      <OnScreenKeyboard scope={root} />
    </div>
  );
}
