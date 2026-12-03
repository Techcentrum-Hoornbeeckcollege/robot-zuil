import type { AgendaEntry } from '../api/types';

/** The pages inside the admin panel. Not routes — the kiosk has no URL bar. */
export type AdminTab =
  | 'outlook'
  | 'sync'
  | 'rooms'
  | 'device'
  | 'display'
  | 'system'
  | 'diagnostics';

/**
 * Which screen the kiosk is on. A discriminated union, so `switch` in App.tsx
 * is exhaustive and the meeting screen cannot exist without its meeting.
 */
export type View =
  | { kind: 'home' }
  | { kind: 'meeting'; entry: AgendaEntry }
  | { kind: 'login' }
  | { kind: 'admin'; tab: AdminTab };

/** Whether this view shows something about one visitor, and so is wiped when idle. */
export function holdsVisitorData(view: View): boolean {
  return view.kind === 'meeting' || view.kind === 'login';
}

export interface AdminNavItem {
  id: AdminTab;
  label: string;
  description: string;
}

export interface AdminNavGroup {
  label: string;
  items: AdminNavItem[];
}

export const ADMIN_NAV: readonly AdminNavGroup[] = [
  {
    label: 'Agenda',
    items: [
      {
        id: 'outlook',
        label: 'Outlook & geheimen',
        description: 'Koppeling met Microsoft 365: tenant, app-id, client secret of certificaat.',
      },
      {
        id: 'rooms',
        label: 'Ruimtes',
        description: 'Zalen, hun agenda-mailbox, verdieping en looproute.',
      },
      {
        id: 'sync',
        label: 'Synchronisatie',
        description: 'Hoe vaak en hoe ver vooruit de agenda’s worden opgehaald.',
      },
    ],
  },
  {
    label: 'Zuil',
    items: [
      {
        id: 'device',
        label: 'Apparaat & i2c',
        description: 'Verbinding met de ESP32, zuiger en indicatoren testen.',
      },
    ],
  },
  {
    label: 'Kiosk',
    items: [
      {
        id: 'display',
        label: 'Weergave & privacy',
        description: 'Wat bezoekers zien en hoe lang het blijft staan.',
      },
    ],
  },
  {
    label: 'Beheer',
    items: [
      {
        id: 'system',
        label: 'Account & systeem',
        description: 'Pincode, beveiliging, poort en browser.',
      },
      {
        id: 'diagnostics',
        label: 'Diagnose',
        description: 'Status van synchronisatie, klok en apparaat.',
      },
    ],
  },
];

export function adminNavItem(tab: AdminTab): AdminNavItem {
  for (const group of ADMIN_NAV) {
    const item = group.items.find((candidate) => candidate.id === tab);
    if (item) {
      return item;
    }
  }
  return ADMIN_NAV[0].items[0];
}
