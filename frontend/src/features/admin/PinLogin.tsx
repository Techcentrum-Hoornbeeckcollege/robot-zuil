import { useEffect, useState } from 'react';
import { ArrowLeft, Delete, Lock } from 'lucide-react';

const MAX_PIN = 8;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

interface Props {
  error: string | null;
  busy: boolean;
  credentialsAreDefault: boolean;
  onSubmit: (pin: string) => void | Promise<void>;
  onCancel: () => void;
}

/** Big numeric keypad, so staff can log in without a keyboard. */
export function PinLogin({ error, busy, credentialsAreDefault, onSubmit, onCancel }: Props) {
  const [pin, setPin] = useState('');

  // A failed attempt clears the dots, so the next try starts clean.
  useEffect(() => {
    if (error) setPin('');
  }, [error]);

  const press = (digit: string) => setPin((p) => (p.length < MAX_PIN ? p + digit : p));
  const submit = () => {
    if (pin.length >= 4 && !busy) void onSubmit(pin);
  };

  return (
    <main className="admin-root pin-screen">
      <div className="pin-card">
        <div className="pin-icon">
          <Lock />
        </div>
        <h1 className="pin-title">Instellingen</h1>
        <p className="pin-description">Voer de pincode in om verder te gaan.</p>

        <div className="pin-dots" aria-label={`${pin.length} cijfers ingevoerd`}>
          {Array.from({ length: Math.max(4, pin.length) }, (_, i) => (
            <span key={i} className={i < pin.length ? 'pin-dot pin-dot-filled' : 'pin-dot'} />
          ))}
        </div>

        {error && <p className="pin-error">{error}</p>}
        {credentialsAreDefault && !error && (
          <p className="pin-hint">Standaardpincode: 1234. Wijzig deze na het inloggen.</p>
        )}

        <div className="pin-pad">
          {KEYS.map((key) => (
            <button key={key} type="button" className="pin-key" onClick={() => press(key)}>
              {key}
            </button>
          ))}
          <button
            type="button"
            className="pin-key pin-key-muted"
            aria-label="Wissen"
            onClick={() => setPin((p) => p.slice(0, -1))}
          >
            <Delete />
          </button>
          <button type="button" className="pin-key" onClick={() => press('0')}>
            0
          </button>
          <button
            type="button"
            className="pin-key pin-key-primary"
            disabled={pin.length < 4 || busy}
            onClick={submit}
          >
            {busy ? '…' : 'OK'}
          </button>
        </div>

        <button type="button" className="btn btn-ghost pin-cancel" onClick={onCancel}>
          <ArrowLeft /> Terug naar start
        </button>
      </div>
    </main>
  );
}
