import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { api } from '../../api/client';
import type { AgendaEntry, RoomSummary } from '../../api/types';

const TIME = new Intl.DateTimeFormat('nl-NL', { hour: '2-digit', minute: '2-digit' });

interface Props {
  entry: AgendaEntry;
  onBack: () => void;
}

/** Room, time and route for one meeting. Also lights the room's indicator. */
export function MeetingDirections({ entry, onBack }: Props) {
  const [room, setRoom] = useState<RoomSummary | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api
      .rooms(controller.signal)
      .then((rooms) => setRoom(rooms.find((candidate) => candidate.id === entry.roomId) ?? null))
      .catch(() => setRoom(null));

    void api.roomSchedule(entry.roomId).catch(() => undefined);

    return () => {
      controller.abort();
      void api.clearDevice().catch(() => undefined);
    };
  }, [entry.roomId]);

  return (
    <div className="screen">
      <button type="button" className="back" onClick={onBack}>
        <ArrowLeft /> Terug
      </button>

      <p className="dir-kicker">Je afspraak is in</p>
      <h1 className="dir-room">{entry.roomDisplayName}</h1>
      <p className="dir-meta">
        {entry.floor} · {TIME.format(new Date(entry.start))} – {TIME.format(new Date(entry.end))}
        {entry.subject ? ` · ${entry.subject}` : ''}
      </p>

      <div className="dir-route">
        <h2>Route</h2>
        <p>{room?.directions || 'Vraag bij de receptie de weg naar deze ruimte.'}</p>
      </div>

      <p className="dir-hint">De lampjes op de zuil wijzen je de weg.</p>
    </div>
  );
}
