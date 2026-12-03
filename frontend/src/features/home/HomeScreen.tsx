import { ChevronRight, MapPin, Settings } from 'lucide-react';
import type { AgendaEntry, HealthLevel } from '../../api/types';
import { HealthDot } from '../../shell/HealthDot';
import { Clock, greeting } from './Clock';
import { PistonSlider } from './PistonSlider';
import { useTodayMeetings } from './useTodayMeetings';

const TIME = new Intl.DateTimeFormat('nl-NL', { hour: '2-digit', minute: '2-digit' });

interface Props {
  refreshNonce: number;
  health: HealthLevel | null;
  onOpenMeeting: (entry: AgendaEntry) => void;
  onOpenSettings: () => void;
}

/**
 * The greeting screen: big clock, welcome, today's meetings as big tappable
 * rows, the piston slider, and the settings button in the corner.
 */
export function HomeScreen({ refreshNonce, health, onOpenMeeting, onOpenSettings }: Props) {
  const { entries, loading, failed, stale } = useTodayMeetings(refreshNonce);
  const now = Date.now();

  return (
    <main className="home">
      <header className="home-header">
        <div className="home-brand">
          <span className="home-logo" aria-hidden="true">H</span>
          <div>
            <div className="home-brand-name">Hoornbeeck College</div>
            <div className="home-brand-sub">Techcentrum Amersfoort</div>
          </div>
        </div>

        <div className="home-corner">
          <HealthDot level={health} />
          <button
            type="button"
            className="settings-button"
            aria-label="Instellingen"
            onClick={onOpenSettings}
          >
            <Settings />
          </button>
        </div>
      </header>

      <section className="home-hero">
        <div>
          <h1 className="home-welcome">{greeting()}!</h1>
          <p className="home-lead">
            Welkom bij het Techcentrum. Tik op je afspraak om te zien waar je moet zijn.
          </p>
        </div>
        <Clock />
      </section>

      <section className="meetings">
        <h2 className="meetings-title">
          Afspraken vandaag
          {!loading && entries.length > 0 && <span className="meetings-count">{entries.length}</span>}
        </h2>

        {stale && (
          <p className="meetings-note">Let op: de agenda is mogelijk niet helemaal actueel.</p>
        )}

        <div className="meetings-list">
          {loading && <p className="meetings-empty">Afspraken laden…</p>}

          {!loading && failed && entries.length === 0 && (
            <p className="meetings-empty">
              De agenda kan nu niet worden geladen. Meld je bij de receptie.
            </p>
          )}

          {!loading && !failed && entries.length === 0 && (
            <p className="meetings-empty">Er staan vandaag geen afspraken meer gepland.</p>
          )}

          {entries.map((entry) => {
            const start = new Date(entry.start);
            const end = new Date(entry.end);
            const running = start.getTime() <= now && end.getTime() > now;

            return (
              <button
                key={`${entry.roomId}-${entry.start}`}
                type="button"
                className={running ? 'meeting meeting-now' : 'meeting'}
                onClick={() => onOpenMeeting(entry)}
              >
                <span className="meeting-time">
                  {TIME.format(start)}
                  <small>tot {TIME.format(end)}</small>
                </span>
                <span className="meeting-body">
                  <span className="meeting-subject">{entry.subject ?? 'Afspraak'}</span>
                  <span className="meeting-room">
                    <MapPin /> {entry.roomDisplayName}
                    {entry.floor && <> · {entry.floor}</>}
                  </span>
                </span>
                {running && <span className="meeting-badge">Nu bezig</span>}
                <ChevronRight className="meeting-chevron" />
              </button>
            );
          })}
        </div>
      </section>

      <PistonSlider />
    </main>
  );
}
