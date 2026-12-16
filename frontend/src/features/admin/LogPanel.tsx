import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api/client';
import type { AdminLogEntry, AdminLogLevel } from '../../api/types';
import { describeRequestFailure } from './saveFailure';

/** Often enough to watch a save or a sync happen, rare enough not to matter. */
const REFRESH_MS = 3000;

/** The panel keeps at most this many lines on screen. */
const MAX_LINES = 500;

const FILTERS: { level: AdminLogLevel; label: string }[] = [
  { level: 'Information', label: 'Alles' },
  { level: 'Warning', label: 'Waarschuwingen' },
  { level: 'Error', label: 'Fouten' },
];

const LEVEL_LABEL: Record<AdminLogLevel, string> = {
  Trace: 'TRACE',
  Debug: 'DEBUG',
  Information: 'INFO',
  Warning: 'LET OP',
  Error: 'FOUT',
  Critical: 'KRITIEK',
};

const TIME = new Intl.DateTimeFormat('nl-NL', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** "Zuil.Host.Workers.CalendarSyncWorker" → "CalendarSyncWorker". */
function shortCategory(category: string): string {
  const parts = category.split('.');
  return parts[parts.length - 1] || category;
}

/**
 * The newest log lines of the backend, so the admin can see why something
 * failed without a terminal on the Pi. The server keeps them in memory only,
 * scrubbed of anything that looks like a credential.
 */
export function LogPanel() {
  const [level, setLevel] = useState<AdminLogLevel>('Warning');
  const [entries, setEntries] = useState<AdminLogEntry[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const lastId = useRef(0);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const result = await api.adminLogs(lastId.current, level, signal);
        setFailure(null);
        if (result.entries.length > 0) {
          lastId.current = result.entries[result.entries.length - 1].id;
          setEntries((previous) => [...previous, ...result.entries].slice(-MAX_LINES));
        }
      } catch (caught) {
        if (!signal?.aborted) {
          setFailure(`Het logboek kon niet worden geladen: ${describeRequestFailure(caught)}`);
        }
      }
    },
    [level],
  );

  // A new filter starts over from the oldest line the server still has.
  useEffect(() => {
    lastId.current = 0;
    setEntries([]);
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    if (paused) return undefined;
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load, paused]);

  const newestFirst = [...entries].reverse();

  return (
    <section className="admin-section admin-logs">
      <h2 className="section-title">Logboek</h2>
      <p className="admin-field-hint">
        De nieuwste meldingen van de zuil, het nieuwste bovenaan. Geheimen worden er
        automatisch uit gehaald. Na een herstart begint het logboek opnieuw.
      </p>

      <div className="admin-actions">
        <div className="admin-segmented" role="radiogroup" aria-label="Welke meldingen">
          {FILTERS.map((filter) => (
            <button
              key={filter.level}
              type="button"
              role="radio"
              aria-checked={level === filter.level}
              className={level === filter.level ? 'segment segment-active' : 'segment'}
              onClick={() => setLevel(filter.level)}
            >
              {filter.label}
            </button>
          ))}
        </div>

        <button
          className="button button-secondary"
          type="button"
          onClick={() => setPaused((value) => !value)}
        >
          {paused ? 'Verder' : 'Pauzeren'}
        </button>
        <button className="button button-secondary" type="button" onClick={() => setEntries([])}>
          Scherm leegmaken
        </button>
      </div>

      {failure && <p className="error">{failure}</p>}

      {newestFirst.length === 0 ? (
        <p className="admin-field-hint">Geen meldingen voor dit filter.</p>
      ) : (
        <ol className="log-list">
          {newestFirst.map((entry) => (
            <li key={entry.id} className={`log-line log-${entry.level.toLowerCase()}`}>
              <span className="log-time">{TIME.format(new Date(entry.time))}</span>
              <span className="log-level">{LEVEL_LABEL[entry.level] ?? entry.level}</span>
              <span className="log-source" title={entry.category}>
                {shortCategory(entry.category)}
              </span>
              <span className="log-message">
                {entry.message}
                {entry.exception && <span className="log-exception">{entry.exception}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
