import { useEffect, useState } from 'react';
import { LogOut } from 'lucide-react';
import { api } from '../../api/client';
import type { AdminKioskStatus } from '../../api/types';
import { describeRequestFailure } from './saveFailure';

/**
 * Leaving kiosk mode. This button is the only way out: the kiosk browser has
 * no exit of its own, and a crash only restarts it. Two taps, so a stray touch
 * on the admin screen does not drop the lobby screen to the desktop.
 */
export function KioskPanel() {
  const [status, setStatus] = useState<AdminKioskStatus | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api
      .adminKiosk(controller.signal)
      .then(setStatus)
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) setFailed(describeRequestFailure(caught));
      });
    return () => controller.abort();
  }, []);

  const exit = async () => {
    setBusy(true);
    setFailed(null);
    try {
      await api.adminKioskExit();
      setDone(true);
    } catch (caught) {
      setFailed(describeRequestFailure(caught));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  if (!status && !failed) {
    return <p className="admin-field-hint">Laden…</p>;
  }

  return (
    <section className="admin-section">
      {status && !status.installed && (
        <p className="admin-field-hint">
          De kioskmodus is op dit systeem niet geïnstalleerd (bijvoorbeeld in ontwikkelmodus).
        </p>
      )}

      {status?.installed && (
        <p className="admin-field-hint">
          {status.active
            ? 'De kiosk draait. Afsluiten start het bureaublad opnieuw op (ongeveer 10 seconden); na een herstart van de Pi, of met het pictogram "Kiosk starten" op het bureaublad, komt de kiosk terug.'
            : `De kiosk draait nu niet (${status.activeState ?? 'onbekend'}).`}
        </p>
      )}

      {done && <p className="admin-field-hint">De kiosk wordt afgesloten…</p>}
      {failed && <p className="error">{failed}</p>}

      {status?.installed && status.active && !done && (
        <div className="admin-actions">
          {confirming ? (
            <>
              <button type="button" className="button button-danger" disabled={busy} onClick={() => void exit()}>
                <LogOut /> Ja, kiosk afsluiten
              </button>
              <button type="button" className="button button-secondary" disabled={busy} onClick={() => setConfirming(false)}>
                Annuleren
              </button>
            </>
          ) : (
            <button type="button" className="button button-danger" onClick={() => setConfirming(true)}>
              <LogOut /> Kioskmodus afsluiten
            </button>
          )}
        </div>
      )}
    </section>
  );
}
