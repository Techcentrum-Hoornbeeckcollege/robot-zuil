import { useEffect, useState } from 'react';
import { CheckCircle2, LoaderCircle, Radar, Shuffle, XCircle } from 'lucide-react';
import { api } from '../../api/client';
import type { I2cScanReport } from '../../api/types';
import { describeRequestFailure } from './saveFailure';

const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(2, '0')}`;

/**
 * "Zoeken": tries every i2c bus and address, then a software test on GPIO 2/3
 * with the wires both ways round. Whatever answers PING is adopted and saved.
 */
export function DeviceScanPanel() {
  const [report, setReport] = useState<I2cScanReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api.adminLastScan(controller.signal).then(setReport).catch(() => undefined);
    return () => controller.abort();
  }, []);

  async function scan() {
    setBusy(true);
    setFailure(null);
    try {
      setReport(await api.adminScanI2c());
    } catch (caught) {
      setFailure(`Zoeken is mislukt: ${describeRequestFailure(caught)}`);
    } finally {
      setBusy(false);
    }
  }

  const state = report === null ? 'none' : report.found ? 'ok' : report.suggestSwap ? 'swap' : 'fail';

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h3 className="card-title">Verbinding zoeken</h3>
          <p className="card-description">
            Probeert elke i2c-bus en elk adres, daarna een software-test op GPIO 2 (SDA) en 3
            (SCL), normaal en verwisseld. Wat antwoordt wordt automatisch gebruikt.
          </p>
        </div>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={scan}>
          {busy ? <LoaderCircle className="spin" /> : <Radar />}
          {busy ? 'Bezig…' : 'Zoeken'}
        </button>
      </div>

      {failure && <p className="error">{failure}</p>}

      {report && (
        <div className={`scan-verdict scan-${state}`}>
          {state === 'ok' && <CheckCircle2 />}
          {state === 'swap' && <Shuffle />}
          {state === 'fail' && <XCircle />}
          <div>
            <strong>{report.verdict}</strong>
            {state === 'swap' && (
              <p>
                Wissel de <b>blauwe</b> en <b>gele</b> draad om (GPIO 2 ↔ GPIO 3) en druk dan
                opnieuw op Zoeken.
              </p>
            )}
          </div>
        </div>
      )}

      {report && (
        <div className="scan-grid">
          {report.buses.map((bus) => (
            <div key={bus.busId} className="scan-bus">
              <span className="scan-bus-name">/dev/i2c-{bus.busId}</span>
              <span>
                {bus.error
                  ? `fout: ${bus.error}`
                  : bus.addresses.length === 0
                    ? 'niemand'
                    : bus.addresses
                        .map((a) => (bus.pingAddresses.includes(a) ? `${hex(a)} ✓` : hex(a)))
                        .join(', ')}
              </span>
            </div>
          ))}
          {report.software.attempted && (
            <>
              <div className="scan-bus">
                <span className="scan-bus-name">Software, normaal</span>
                <span>{report.software.normalAddresses.map(hex).join(', ') || 'niemand'}</span>
              </div>
              <div className="scan-bus">
                <span className="scan-bus-name">Software, verwisseld</span>
                <span>{report.software.swappedAddresses.map(hex).join(', ') || 'niemand'}</span>
              </div>
            </>
          )}
        </div>
      )}

      {report && (
        <details className="scan-log">
          <summary>Wat er geprobeerd is ({report.log.length} stappen)</summary>
          <ol>
            {report.log.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
