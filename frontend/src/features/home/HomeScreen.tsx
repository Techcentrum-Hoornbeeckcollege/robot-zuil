import { ChevronRight, Settings } from 'lucide-react';
import type { AgendaEntry, HealthLevel } from '../../api/types';
import { HealthDot } from '../../shell/HealthDot';
import { Clock } from './Clock';
import { useTodayMeetings } from './useTodayMeetings';

const TIME = new Intl.DateTimeFormat('nl-NL', { hour: '2-digit', minute: '2-digit' });

interface Props {
  refreshNonce: number;
  health: HealthLevel | null;
  onOpenMeeting: (entry: AgendaEntry) => void;
  onOpenSettings: () => void;
}

/** Clock, one line of welcome, and today's meetings. Nothing else. */
export function HomeScreen({ refreshNonce, health, onOpenMeeting, onOpenSettings }: Props) {
  const { entries, loading, failed, stale } = useTodayMeetings(refreshNonce);
  const now = Date.now();

  return (
    <div className="screen">
      <header className="topbar">
        <div>
          <div className="topbar-title">Welkom bij het Techcentrum</div>
          <div className="topbar-sub">Tik op je afspraak voor de route</div>
        </div>
        <Clock />
        <div className="topbar-actions">
          <HealthDot level={health} />
          <button type="button" className="icon-button" aria-label="Instellingen" onClick={onOpenSettings}>
            <Settings />
          </button>
        </div>
      </header>

      <h1 className="list-title">Afspraken vandaag</h1>
      {stale && <p className="list-note">De agenda is mogelijk niet helemaal actueel.</p>}

      <div className="list">
        {loading && <p className="list-empty">Laden…</p>}
        {!loading && failed && entries.length === 0 && (
          <p className="list-empty">Agenda niet beschikbaar. Meld je bij de receptie.</p>
        )}
        {!loading && !failed && entries.length === 0 && (
          <p className="list-empty">Geen afspraken meer vandaag.</p>
        )}

        {entries.map((entry) => {
          const start = new Date(entry.start);
          const end = new Date(entry.end);
          const running = start.getTime() <= now && end.getTime() > now;

          return (
            <button
              key={`${entry.roomId}-${entry.start}`}
              type="button"
              className="row"
              onClick={() => onOpenMeeting(entry)}
            >
              <span className="row-time">{TIME.format(start)}</span>
              <span className="row-main">
                <span className="row-room">{entry.roomDisplayName}</span>
                <span className="row-meta">
                  {entry.subject ? `${entry.subject} · ` : ''}
                  {entry.floor} · tot {TIME.format(end)}
                </span>
              </span>
              {running && <span className="row-now">Nu</span>}
              <ChevronRight className="row-chevron" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
