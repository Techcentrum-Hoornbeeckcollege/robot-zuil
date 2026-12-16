import { useState } from 'react';
import { api } from '../../api/client';
import { readSaveFailure } from './saveFailure';
import type { AdminFieldError, AdminRoom } from '../../api/types';
import { RoomForm } from './RoomForm';
import { useUnsaved } from './unsaved';

interface Props {
  rooms: AdminRoom[];
  onSaved: (rooms: AdminRoom[]) => void;
}

function emptyRoom(): AdminRoom {
  return { id: '', mailbox: '', displayName: '', floor: '', directions: '', signalId: 0 };
}

/**
 * The room directory.
 *
 * Saves the whole array in one request. Uniqueness of ids, mailboxes and
 * indicators is a property of the set, so there is no coherent per-room save:
 * the server validates the list as a whole and replaces it in one transaction.
 *
 * Every action that changes the list stores it straight away: Opslaan in the
 * room form, and Verwijderen. There used to be a separate list-level Opslaan
 * behind a "Gereed" button that only closed the form, and changes that never
 * reached it were lost without a word.
 */
export function RoomsEditor({ rooms, onSaved }: Props) {
  const [draft, setDraft] = useState<AdminRoom[]>(rooms);
  const [editing, setEditing] = useState<number | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [errors, setErrors] = useState<AdminFieldError[]>([]);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const dirty = JSON.stringify(draft) !== JSON.stringify(rooms);
  useUnsaved('rooms', dirty);

  function add() {
    setDraft([...draft, emptyRoom()]);
    setIsNew(true);
    setEditing(draft.length);
    setErrors([]);
    setFailure(null);
    setSaved(false);
  }

  function open(index: number) {
    setIsNew(false);
    setEditing(index);
    setErrors([]);
    setFailure(null);
    setSaved(false);
  }

  function update(index: number, room: AdminRoom) {
    setDraft(draft.map((existing, i) => (i === index ? room : existing)));
  }

  /** Back to what the server has. */
  function cancel() {
    setDraft(rooms);
    setEditing(null);
    setIsNew(false);
    setErrors([]);
    setFailure(null);
  }

  /** Stores `next`; true when the server accepted it. */
  async function persist(next: AdminRoom[]): Promise<boolean> {
    setBusy(true);
    setErrors([]);
    setFailure(null);
    setSaved(false);

    try {
      const result = await api.adminSaveRooms(next);
      setDraft(result.rooms);
      setSaved(true);
      onSaved(result.rooms);
      return true;
    } catch (caught) {
      const result = readSaveFailure(caught);
      setErrors(result.errors);
      setFailure(result.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveRoom() {
    if (await persist(draft)) {
      setEditing(null);
      setIsNew(false);
    }
  }

  async function deleteRoom(index: number) {
    const next = draft.filter((_, i) => i !== index);
    setDraft(next);
    if (await persist(next)) {
      setEditing(null);
    } else {
      // Not deleted on the server; show the room as it still is.
      setDraft(draft);
    }
  }

  // The server reports errors as rooms[2].signalId; show them on that row.
  function errorsFor(index: number): AdminFieldError[] {
    const prefix = `rooms[${index}].`;
    return errors
      .filter((e) => e.field.startsWith(prefix))
      .map((e) => ({ field: e.field.slice(prefix.length), message: e.message }));
  }

  if (editing !== null && draft[editing]) {
    const index = editing;

    return (
      <RoomForm
        room={draft[index]}
        isNew={isNew}
        takenSignalIds={draft.filter((_, i) => i !== index).map((r) => r.signalId)}
        errors={errorsFor(index)}
        busy={busy}
        failure={failure}
        onChange={(room) => update(index, room)}
        onSave={() => void saveRoom()}
        onCancel={cancel}
        onDelete={() => void deleteRoom(index)}
      />
    );
  }

  return (
    <section className="admin-section">
      {draft.length === 0 && (
        <p className="admin-field-hint">
          Er zijn nog geen zalen. Voeg er een toe; zonder zalen heeft de zuil niets op te
          halen.
        </p>
      )}

      <ul className="admin-room-list">
        {draft.map((room, index) => (
          <li key={room.id || `nieuw-${index}`}>
            <button type="button" className="room-row" onClick={() => open(index)}>
              <span className="room-row-signal">{room.signalId || '–'}</span>
              <span className="room-row-name">{room.displayName || 'Nieuwe zaal'}</span>
              <span className="room-row-floor">{room.floor}</span>
            </button>
          </li>
        ))}
      </ul>

      <div className="admin-actions">
        <button className="button" type="button" disabled={busy} onClick={add}>
          Zaal toevoegen
        </button>
        {saved && <span className="admin-saved">Opgeslagen</span>}
      </div>

      {failure && <p className="error">{failure}</p>}
    </section>
  );
}
