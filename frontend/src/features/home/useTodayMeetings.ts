import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import type { AgendaEntry } from '../../api/types';

interface Result {
  entries: AgendaEntry[];
  loading: boolean;
  failed: boolean;
  stale: boolean;
}

/**
 * Every meeting today across all rooms, in start order, without the ones that
 * have already ended. Refreshed every minute (so "nu bezig" moves on) and
 * whenever the hub says the cache changed.
 */
export function useTodayMeetings(refreshNonce: number): Result {
  const [state, setState] = useState<Result>({
    entries: [],
    loading: true,
    failed: false,
    stale: false,
  });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setTick((n) => n + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    api
      .agendaRooms(undefined, controller.signal)
      .then((response) => {
        const now = Date.now();
        const entries = response.rooms
          .flatMap((room) => room.entries)
          .filter((entry) => new Date(entry.end).getTime() > now)
          .sort((a, b) => a.start.localeCompare(b.start));

        setState({ entries, loading: false, failed: false, stale: response.stale });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setState((previous) => ({ ...previous, loading: false, failed: true }));
        }
      });

    return () => controller.abort();
  }, [refreshNonce, tick]);

  return state;
}
