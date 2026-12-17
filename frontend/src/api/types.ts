// Mirrors the DTOs in src/Zuil.Host/Endpoints.
//
// Hand-written for now. Once the API settles, generate this from the host's
// OpenAPI document instead, so the two sides cannot drift silently.
//
// Durations cross the admin API as plain numbers in the unit the form field
// uses — minutes, hours, milliseconds — rather than as "hh:mm:ss" strings, so
// a touchscreen input never has to build one by hand.

export interface DirectionHint {
  roomDisplayName: string;
  floor: string;
  directions: string;
  start: string;
  end: string;
  signalId: number;
}

export interface SearchResponse {
  results: DirectionHint[];
  stale: boolean;
}

export interface RoomSummary {
  id: string;
  displayName: string;
  floor: string;
  directions: string;
}

/**
 * One rolled-up level, decided by the host (Zuil.Core HealthEvaluation) so the
 * dot on the kiosk and the badge in the admin panel cannot disagree.
 */
export type HealthLevel = 'Ok' | 'Degraded' | 'Down';

export interface Health {
  now: string;
  clockSynchronized: boolean;
  deviceConnected: boolean;
  lastSuccessfulSync: string | null;
  lastAttemptedSync: string | null;
  /** Whether a sync failed, never the message: /api/health is unauthenticated. */
  hasError: boolean;
  meetingCount: number;
  stale: boolean;
  status: HealthLevel;
}

// --- Agenda ---------------------------------------------------------------

/**
 * One row of an agenda.
 *
 * `subject` is null unless the configured visibility allows this viewer to see
 * it, and the server is what makes it null. The client never has to decide
 * whether to render it — if it is here, it may be shown.
 */
export interface AgendaEntry {
  roomId: string;
  roomDisplayName: string;
  floor: string;
  start: string;
  end: string;
  subject: string | null;
}

export interface UpcomingAgendaResponse {
  now: string;
  stale: boolean;
  showSubjects: boolean;
  entries: AgendaEntry[];
}

export interface RoomAgenda {
  id: string;
  displayName: string;
  floor: string;
  entries: AgendaEntry[];
}

export interface RoomAgendasResponse {
  now: string;
  from: string;
  to: string;
  /** The requested day falls partly outside the cached window. */
  truncated: boolean;
  stale: boolean;
  showSubjects: boolean;
  rooms: RoomAgenda[];
}

/** Values of Zuil.Core.Settings.AttractView, as the enum serializes. */
export type AttractView = 'Attract' | 'Upcoming' | 'Board';

/** Values of Zuil.Core.Settings.SubjectVisibility. */
export type SubjectVisibility = 'Hidden' | 'AdminOnly' | 'Everyone';

export interface KioskConfig {
  idleTimeoutMs: number;
  attractView: AttractView;
  upcomingCount: number;
  showSubjects: boolean;
  showAgendaNav: boolean;
  hasRooms: boolean;
}

// --- Admin ----------------------------------------------------------------

export interface AdminSession {
  authenticated: boolean;
  /** True while the shipped admin/password pair is still in place. */
  credentialsAreDefault: boolean;
  username: string;
}

export interface AdminFieldError {
  field: string;
  message: string;
}

export interface AdminValidationResponse {
  errors: AdminFieldError[];
}

export interface AdminTestResult {
  ok: boolean;
  message: string;
}

export interface AdminGraphSettings {
  tenantId: string;
  clientId: string;
  baseUrl: string;
  timeZone: string;
  /** Path to a .pfx on the device. Wins over the client secret when set. */
  certificatePath: string;
  certificatePasswordIsSet: boolean;
  /** Whether a secret is stored. The value itself is never returned. */
  secretIsSet: boolean;
  authMode: 'secret' | 'certificate' | 'none';
}

export interface AdminSecuritySettings {
  sessionIdleTimeoutMinutes: number;
  maxFailedAttempts: number;
  lockoutWindowMinutes: number;
}

export interface AdminNetworkSettings {
  /** Fixed at 127.0.0.1 and reported so the UI can show it as not editable. */
  host: string;
  port: number;
}

export interface AdminBrowserSettings {
  launchBrowser: boolean;
  browserPath: string;
}

export interface AdminSyncSettings {
  intervalMinutes: number;
  windowBehindHours: number;
  windowAheadHours: number;
  staleAfterMinutes: number;
  retainPastMeetingsForHours: number;
}

export interface AdminDeviceSettings {
  busId: number;
  address: number;
  attentionPin: number | null;
  responseDelayMs: number;
  maxRetries: number;
  maxCommandsPerSecond: number;
}

export interface AdminPrivacySettings {
  subjectVisibility: SubjectVisibility;
  idleTimeoutSeconds: number;
}

export interface AdminUiSettings {
  attractView: AttractView;
  upcomingCount: number;
  showAgendaNav: boolean;
}

export interface AdminRoom {
  id: string;
  mailbox: string;
  displayName: string;
  floor: string;
  directions: string;
  signalId: number;
}

export interface AdminSettings {
  graph: AdminGraphSettings;
  sync: AdminSyncSettings;
  device: AdminDeviceSettings;
  privacy: AdminPrivacySettings;
  ui: AdminUiSettings;
  security: AdminSecuritySettings;
  network: AdminNetworkSettings;
  browser: AdminBrowserSettings;
  rooms: AdminRoom[];
  username: string;
  credentialsAreDefault: boolean;
}

/** What to do with the stored client secret on this save. */
export type SecretAction = 'Keep' | 'Set' | 'Clear';

export interface AdminGraphUpdate
  extends Omit<
    AdminGraphSettings,
    'secretIsSet' | 'authMode' | 'certificatePasswordIsSet'
  > {
  secretAction: SecretAction;
  secret?: string;
  certificatePasswordAction: SecretAction;
  certificatePassword?: string;
}

/** Port only — the host is not settable. */
export type AdminNetworkUpdate = Omit<AdminNetworkSettings, 'host'>;

/** Changing the admin account. The current password is required. */
export interface AdminCredentialUpdate {
  username: string;
  currentPassword: string;
  newPassword: string;
}

/** A partial update: any section left out is kept as it is. */
export interface AdminSettingsUpdate {
  graph?: AdminGraphUpdate;
  sync?: AdminSyncSettings;
  device?: AdminDeviceSettings;
  privacy?: AdminPrivacySettings;
  ui?: AdminUiSettings;
  security?: AdminSecuritySettings;
  network?: AdminNetworkUpdate;
  browser?: AdminBrowserSettings;
}

export interface AdminDiagnostics {
  now: string;
  clockSynchronized: boolean;
  deviceConnected: boolean;
  lastSuccessfulSync: string | null;
  lastAttemptedSync: string | null;
  lastError: string | null;
  meetingCount: number;
  stale: boolean;
  roomCount: number;
  activeSessions: number;
  credentialsAreDefault: boolean;
  /** Where the database and its key file live. Not configurable; see DataDirectory. */
  dataDirectory: string;
  status: HealthLevel;
}

/**
 * A device command as the host declares it. The admin screen renders a control
 * per parameter from this, so a command the firmware gains needs no change
 * here — see src/Zuil.Core/Devices/DeviceCatalogue.cs.
 */
export interface AdminDeviceCapability {
  key: string;
  label: string;
  /** The command byte, for the maintainer reading the protocol doc alongside. */
  code: string;
  hint: string | null;
  expectsReply: boolean;
  parameters: AdminDeviceParameter[];
}

export type AdminDeviceParameterKind = 'Number' | 'Toggle' | 'Choice';

export interface AdminDeviceParameter {
  key: string;
  label: string;
  kind: AdminDeviceParameterKind;
  minimum: number;
  maximum: number;
  step: number;
  default: number;
  unit: string;
  hint: string | null;
  choices: AdminDeviceChoice[];
}

export interface AdminDeviceChoice {
  value: number;
  label: string;
}

export interface AdminDeviceCapabilities {
  capabilities: AdminDeviceCapability[];
}

export interface AdminDeviceReply {
  ok: boolean;
  message: string;
  /** PONG, ACK, NACK, … or null when nothing came back. */
  response: string | null;
  payload: string | null;
  roundTripMs: number | null;
  attempts: number | null;
}

// --- Piston and i2c -------------------------------------------------------

export interface PistonState {
  position: number;
  connected: boolean;
  ok: boolean;
}

export interface I2cBusReport {
  busId: number;
  addresses: number[];
  pingAddresses: number[];
  error: string | null;
}

export interface I2cSoftwareProbe {
  attempted: boolean;
  normalAddresses: number[];
  swappedAddresses: number[];
  lineLevels: string | null;
  error: string | null;
}

export interface I2cScanReport {
  buses: I2cBusReport[];
  software: I2cSoftwareProbe;
  found: { busId: number; address: number } | null;
  suggestSwap: boolean;
  verdict: string;
  log: string[];
}

export type AdminLogLevel = 'Trace' | 'Debug' | 'Information' | 'Warning' | 'Error' | 'Critical';

export interface AdminLogEntry {
  id: number;
  time: string;
  level: AdminLogLevel;
  category: string;
  message: string;
  exception: string | null;
}

export interface AdminLogs {
  entries: AdminLogEntry[];
  capacity: number;
}

/** GET /api/admin/kiosk: the kiosk screen as systemd sees it. */
export interface AdminKioskStatus {
  /** False on a machine without the zuil-kiosk unit (a laptop, dev mode). */
  installed: boolean;
  active: boolean;
  activeState: string | null;
  lastHeartbeat: string | null;
}
