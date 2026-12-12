import { useCallback, useEffect, useRef, useState } from 'react';
import { listPasswordResetRequests, resetPassword, RESET_REQUESTS_CHANGED } from '../../utils/auth';
import { KeyIcon } from '../Icons';
import './PasswordResetRequests.css';

/**
 * "Forgot password" requests (owner: Hagar). Nothing is shown when no request waits (showEmpty: always).
 * Hotel front desk: guests (own hotel's rooms) and resort employees.
 * Doctor's dashboard: clinic staff (doctor / nurse) only – the clinic does not handle guest accounts.
 */
export default function PasswordResetRequests({ showEmpty = false }) {
  const [requests, setRequests] = useState([]);
  const [given, setGiven] = useState(null);
  const [error, setError] = useState('');
  const mounted = useRef(false);

  const reload = useCallback(async () => {
    const list = await listPasswordResetRequests();
    if (mounted.current) setRequests(list);
  }, []);

  // New requests appear without reloading the page: every 10 s, from another tab, or from this tab
  useEffect(() => {
    mounted.current = true;
    reload();
    window.addEventListener('storage', reload);
    window.addEventListener(RESET_REQUESTS_CHANGED, reload);
    const timer = setInterval(reload, 10000);
    return () => {
      mounted.current = false;
      window.removeEventListener('storage', reload);
      window.removeEventListener(RESET_REQUESTS_CHANGED, reload);
      clearInterval(timer);
    };
  }, [reload]);

  // Opened from the key badge in the top bar: scroll to this panel
  useEffect(() => {
    if (requests.length && window.location.hash === '#password-requests') {
      document.getElementById('password-requests')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    }
  }, [requests.length]);

  const reset = async (request) => {
    setError('');
    const result = await resetPassword(request.id);
    if (result.ok) setGiven(result);
    else setError(result.message);
    window.dispatchEvent(new Event(RESET_REQUESTS_CHANGED)); // the top-bar badge
    reload();
  };

  if (requests.length === 0 && !given && !error && !showEmpty) return null;

  return (
    <section className="card reset-requests" id="password-requests" aria-label="Password reset requests">
      <h3><KeyIcon size={18} /> Password reset requests</h3>

      {given && (
        <div className="reset-given" role="status">
          Temporary password for <strong>{given.name || given.username}</strong> ({given.username}):
          <code>{given.temporaryPassword}</code>
          <small>Give it in person or by phone. It is shown only once – they choose a new password at sign-in.</small>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setGiven(null)}>Done</button>
        </div>
      )}
      {error && <p className="reset-error" role="alert">{error}</p>}

      {requests.length === 0 && !given && <p className="reset-empty">No password requests waiting.</p>}
      {requests.length > 0 && (
        <ul>
          {requests.map((r) => (
            <li key={r.id}>
              <div>
                <strong>{r.name || r.username}</strong>
                <span>{r.username} · {r.role === 'patient' ? (r.identityChecked ? 'Guest' : 'Resort employee') : r.role === 'doctor' ? 'Doctor' : 'Nurse'}</span>
                {r.identityChecked && <small className="reset-checked">✓ Phone number and check-in date match the hotel's record</small>}
                {r.phone && r.role === 'patient' && <small className="reset-call">Call <a href={`tel:${r.phone.replace(/\s/g, '')}`}>{r.phone}</a> to give the password</small>}
              </div>
              <button type="button" className="btn btn-sun btn-sm" onClick={() => reset(r)}>
                Reset password
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
