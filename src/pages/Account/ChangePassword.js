import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { changePassword, getCurrentUser, homePathFor } from '../../utils/auth';
import { KeyIcon } from '../../components/Icons';
import './ChangePassword.css';

/**
 * Change password (owner: Hagar) – every role.
 * After a reset by the clinic the user lands here first and must choose a new password.
 */
export default function ChangePassword() {
  const navigate = useNavigate();
  const user = getCurrentUser();
  const forced = Boolean(user?.mustChangePassword);
  const [form, setForm] = useState({ current: '', next: '', repeat: '' });
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.next !== form.repeat) {
      setError('The two new passwords are not the same.');
      return;
    }
    setSaving(true);
    const result = await changePassword(form.current, form.next);
    setSaving(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setDone(true);
    setForm({ current: '', next: '', repeat: '' });
    if (forced) navigate(homePathFor(user.role), { replace: true });
  };

  return (
    <div className="change-password card">
      <h2><KeyIcon size={20} /> Change password</h2>
      {forced ? (
        <p className="change-password-note is-forced">
          The clinic gave you a temporary password. Please choose your own password before you continue.
        </p>
      ) : (
        <p className="change-password-note">Use at least 4 characters. Do not share your password.</p>
      )}

      <form onSubmit={submit} noValidate>
        <label className="change-password-field">
          <span>{forced ? 'Temporary password' : 'Current password'}</span>
          <input type="password" value={form.current} onChange={set('current')} autoComplete="current-password" required />
        </label>
        <label className="change-password-field">
          <span>New password</span>
          <input type="password" value={form.next} onChange={set('next')} autoComplete="new-password" required />
        </label>
        <label className="change-password-field">
          <span>Repeat new password</span>
          <input type="password" value={form.repeat} onChange={set('repeat')} autoComplete="new-password" required />
        </label>

        {error && <div className="change-password-error" role="alert">{error}</div>}
        {done && !forced && <div className="change-password-ok" role="status">Your password was changed.</div>}

        <button className="btn btn-primary" type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save new password'}
        </button>
      </form>
    </div>
  );
}
