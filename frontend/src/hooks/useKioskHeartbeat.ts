import { useEffect } from 'react';
import { api } from '../api/client';

const EVERY_MS = 10_000;

/**
 * Tells the backend this page is alive. If the heartbeats stop (a crashed tab,
 * a frozen page, an error screen) the backend restarts the kiosk browser.
 * Mounted once, for the whole app, whatever screen is showing.
 */
export function useKioskHeartbeat() {
  useEffect(() => {
    const beat = () => void api.kioskHeartbeat().catch(() => undefined);
    beat();
    const timer = window.setInterval(beat, EVERY_MS);
    return () => window.clearInterval(timer);
  }, []);
}
