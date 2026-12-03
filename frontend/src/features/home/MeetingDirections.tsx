import { useEffect, useState } from 'react';
import { ArrowLeft, Clock3, Footprints, MapPin } from 'lucide-react';
import { api } from '../../api/client';
import type { AgendaEntry, RoomSummary } from '../../api/types';

const TIME = new Intl.DateTimeFormat('nl-NL', { hour: '2-digit', minute: '2-digit' });

interface Props {
  entry: AgendaEntry;
  onBack: () => void;
}

/**
 * Where to go for one meeting: room, floor, time and the walking route, in big
 * type. Opening it also lights the room's indicator on the column.
 */
export function MeetingDirections({ entry, onBack }: Props) {
  const [room, setRoom] = useState<RoomSummary | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api
      .rooms(controller.signal)
      .then((rooms) => setRoom(rooms.find((candidate) => candidate.id === entry.roomId) ?? null))
      .catch(() => setRoom(null));

    // Lights the indicator; the answer itself is not needed here.
    void api.roomSchedule(entry.roomId).catch(() => undefined);

    return () => {
      controller.abort();
      void api.clearDevice().catch(() => undefined);
    };
  }, [entry.roomId]);

  return (
    <main className="directions">
      <button type="button" className="back-button" onClick={onBack}>
        <ArrowLeft /> Terug
      </button>

      <p className="directions-kicker">Je afspraak is in</p>
      <h1 className="directions-room">{entry.roomDisplayName}</h1>

      <div className="directions-facts">
        <span className="directions-fact">
          <Clock3 /> {TIME.format(new Date(entry.start))} – {TIME.format(new Date(entry.end))}
        </span>
        {entry.floor && (
          <span className="directions-fact">
            <MapPin /> {entry.floor}
          </span>
        )}
        {entry.subject && <span className="directions-fact">{entry.subject}</span>}
      </div>

      <section className="directions-route">
        <h2>
          <Footprints /> Zo loop je er naartoe
        </h2>
        <p>{room?.directions || 'Vraag bij de receptie de weg naar deze ruimte.'}</p>
      </section>

      <p className="directions-hint">De lampjes op de zuil wijzen je de weg.</p>

      <button type="button" className="big-button" onClick={onBack}>
        Klaar
      </button>
    </main>
  );
}
