import { useState } from 'react';

const digits = (value: string) => value.replace(/\D/g, '').slice(0, 8);
import { api } from '../../api/client';
import { readSaveFailure } from './saveFailure';
import type { AdminFieldError } from '../../api/types';
import { errorFor, SaveActions, TextField } from './fields';
import { useUnsaved } from './unsaved';

interface Props {
  username: string;
  credentialsAreDefault: boolean;
  /** Called after a successful change; every session is ended, so we log out. */
  onChanged: () => void;
}

/**
 * Changing the admin PIN.
 *
 * Separate from the settings tabs because it needs the current password and
 * because a password is not a setting — nothing here goes through the settings
 * PUT.
 */
export function AccountForm({ username, credentialsAreDefault, onChanged }: Props) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [errors, setErrors] = useState<AdminFieldError[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const mismatch = repeat.length > 0 && newPassword !== repeat;
  const dirty =
    currentPassword.length > 0 && newPassword.length > 0 && !mismatch;
  useUnsaved('account', dirty);

  async function save() {
    setBusy(true);
    setErrors([]);
    setFailure(null);

    try {
      await api.adminSaveCredentials({
        username: username,
        currentPassword,
        newPassword,
      });

      onChanged();
    } catch (caught) {
      const result = readSaveFailure(caught);
      setErrors(result.errors);
      setFailure(result.message);
    } finally {
      setBusy(false);
      setCurrentPassword('');
      setNewPassword('');
      setRepeat('');
    }
  }

  return (
    <section className="admin-section">
      {credentialsAreDefault && (
        <p className="warning">
          Dit apparaat gebruikt nog de standaardpincode. Iedereen die dit project
          kent, kan hier dus binnen met pincode 1234. Stel nu een eigen pincode in.
        </p>
      )}

      <TextField
        id="account-current"
        label="Huidige pincode"
        type="password"
        inputMode="numeric"
        value={currentPassword}
        onChange={(v) => setCurrentPassword(digits(v))}
        hint="Nodig om de pincode te wijzigen: een onbeheerd open scherm mag geen manier zijn om het beheer over te nemen."
        error={errorFor(errors, 'currentPassword')}
      />

      <TextField
        id="account-new"
        label="Nieuwe pincode"
        type="password"
        inputMode="numeric"
        value={newPassword}
        onChange={(v) => setNewPassword(digits(v))}
        hint="4 tot 8 cijfers. Niet 1234."
        error={errorFor(errors, 'newPassword')}
      />

      <TextField
        id="account-repeat"
        label="Herhaal nieuwe pincode"
        type="password"
        inputMode="numeric"
        value={repeat}
        onChange={(v) => setRepeat(digits(v))}
        error={mismatch ? 'De pincodes zijn niet gelijk.' : undefined}
      />

      <SaveActions busy={busy} dirty={dirty} saved={false} onSave={save} />

      <p className="admin-field-hint">
        Na het opslaan worden alle beheersessies beëindigd en moet u opnieuw
        inloggen.
      </p>

      {failure && <p className="error">{failure}</p>}
    </section>
  );
}
