import { useEffect, useState } from 'react';
import { api } from '../api/client';

const EVERY_MS = 2_000;

/**
 * Whether the ESP32 answers, polled every 2 s. null until the first answer.
 * A backend that cannot be reached counts as not connected.
 */
export function useDeviceConnected(): boolean | null {
  const [connected, setConnected] = useState<boolean | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    let timer: number | undefined;
    let stopped = false;

    const poll = async () => {
      try {
        const status = await api.deviceStatus(abort.signal);
        if (!stopped) setConnected(status.connected);
      } catch {
        if (!stopped) setConnected(false);
      }
      if (!stopped) timer = window.setTimeout(poll, EVERY_MS);
    };

    void poll();
    return () => {
      stopped = true;
      abort.abort();
      window.clearTimeout(timer);
    };
  }, []);

  return connected;
}
