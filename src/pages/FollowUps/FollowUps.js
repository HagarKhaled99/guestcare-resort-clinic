import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { todayISO } from '../../data/mockData';
import { getPatients, getPatient } from '../../utils/patientStore';
import {
  addFollowUp, confirmRequest, declineRequest, displayStatus, getFollowUps, markMissed, reschedule, syncFollowUps, undoMissed,
} from '../../utils/followUpStore';
import './FollowUps.css';
import ClinicHoursSettings from './ClinicHoursSettings';
import { isDoctor } from '../../utils/auth';
import useClinicData from '../../utils/useClinicData';
import SlotSelect from '../../components/SlotSelect';

const TABS = ['All', 'Today', 'Upcoming', 'Overdue', 'Requested', 'Completed', 'Missed'];

const SOURCE_LABELS = { ENCOUNTER: 'From a visit', STAFF: 'Staff', PATIENT_BOOKING: 'Patient booking' };

const initialForm = () => ({ patientId: '', date: todayISO(), time: '', reason: '' });

/**
 * Follow-ups and appointments (owner: Ahmed).
 * Encounter = a visit that happened. Follow-up = a visit planned for the future.
 * Everything is read from and written to the ONE shared followUpStore.
 */
export default function FollowUps() {
  useClinicData(); // backend on: draw again when new data arrives from the database
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [appointments, setAppointments] = useState(() => getFollowUps());
  const [tab, setTab] = useState(() => (TABS.includes(searchParams.get('tab')) ? searchParams.get('tab') : 'All'));
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [message, setMessage] = useState({ text: '', kind: '' });
  const [rescheduling, setRescheduling] = useState(null); // { id, date, time }

  const patients = getPatients();
  const reload = () => setAppointments(getFollowUps());

  // Backend on: load the list from the database, and show every later change (also from other pages)
  useEffect(() => {
    const refresh = () => setAppointments(getFollowUps());
    const failed = (e) => setMessage({ text: `Saved on this computer, but the server could not be reached: ${e.detail}`, kind: 'error' });
    window.addEventListener('follow-ups-changed', refresh);
    window.addEventListener('follow-ups-sync-error', failed);
    syncFollowUps('staff');
    return () => {
      window.removeEventListener('follow-ups-changed', refresh);
      window.removeEventListener('follow-ups-sync-error', failed);
    };
  }, []);

  const filtered = appointments.filter((a) => tab === 'All' || displayStatus(a) === tab);
  const countFor = (t) => (t === 'All' ? appointments.length : appointments.filter((a) => displayStatus(a) === t).length);

  function show(result, successText) {
    setMessage(result.ok ? { text: successText, kind: 'success' } : { text: result.message, kind: 'error' });
    if (result.ok) reload();
    return result.ok;
  }

  function handleSubmit(e) {
    e.preventDefault();
    const result = addFollowUp({ ...form, source: 'STAFF' });
    if (show(result, 'Follow-up added.')) {
      setShowForm(false);
      setForm(initialForm());
      setTab('All');
    }
  }

  function saveReschedule() {
    const { id, date, time } = rescheduling;
    if (show(reschedule(id, date, time), 'Follow-up moved.')) setRescheduling(null);
  }

  // Start visit -> a new encounter for this patient, linked to the follow-up.
  // The Encounter page marks the follow-up Completed when the encounter is saved.
  const startVisit = (a) => navigate(`/encounter?patient=${a.patientId}&followUp=${a.id}`);

  return (
    <div className="follow-ups-page">
      <div className="fu-header">
        <div>
          <h1>Follow-Ups &amp; Appointments</h1>
          <p>Planned visits: from earlier visits, from staff, and patient booking requests.</p>
        </div>
        <button type="button" className="fu-primary-btn" onClick={() => setShowForm(!showForm)}>
          + New follow-up
        </button>
      </div>

      {isDoctor() && <ClinicHoursSettings />}

      {message.text && <p className={`fu-message ${message.kind}`} role="status">{message.text}</p>}

      {showForm && (
        <form className="fu-form" onSubmit={handleSubmit} noValidate>
          <h2>New follow-up appointment</h2>

          <label htmlFor="fu-patient">Patient</label>
          <select id="fu-patient" name="patientId" value={form.patientId}
                  onChange={(e) => setForm({ ...form, patientId: e.target.value })}>
            <option value="">Select a patient</option>
            {patients.map((p) => <option key={p.id} value={p.id}>{p.name} - Room {p.room}</option>)}
          </select>

          <div className="fu-form-row">
            <div>
              <label htmlFor="fu-date">Date</label>
              <input id="fu-date" type="date" min={todayISO()} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </div>
            <div>
              <label htmlFor="fu-time">Time</label>
              <SlotSelect id="fu-time" date={form.date} value={form.time} onChange={(time) => setForm({ ...form, time })} />
            </div>
          </div>

          <label htmlFor="fu-reason">Reason for follow-up</label>
          <textarea id="fu-reason" rows={3} placeholder="Enter reason for follow-up..." value={form.reason}
                    onChange={(e) => setForm({ ...form, reason: e.target.value })} />

          <div className="fu-form-actions">
            <button type="button" className="fu-cancel-btn" onClick={() => { setShowForm(false); setForm(initialForm()); }}>
              Cancel
            </button>
            <button type="submit" className="fu-primary-btn">Add follow-up</button>
          </div>
        </form>
      )}

      <div className="follow-up-filters" role="tablist" aria-label="Filter follow-ups">
        {TABS.map((t) => (
          <button key={t} type="button" aria-pressed={tab === t} className={`filter-btn ${tab === t ? 'active' : ''}`}
                  onClick={() => setTab(t)}>
            {t} <span className="fu-count">{countFor(t)}</span>
          </button>
        ))}
      </div>

      <div className="fu-table-wrapper">
        <table>
          <thead>
            <tr>
              {['Patient', 'Room', 'Date', 'Time', 'Reason', 'Source', 'Status', 'Actions'].map((h) => <th key={h}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {filtered.map((a) => {
              const p = getPatient(a.patientId);
              const status = displayStatus(a);
              const editing = rescheduling?.id === a.id;

              return (
                <tr key={a.id}>
                  <td>{p?.name || 'Unknown patient'}</td>
                  <td>{p?.room}</td>
                  <td>{a.date}</td>
                  <td>{a.time}</td>
                  <td>{a.reason}</td>
                  <td>{SOURCE_LABELS[a.source] || a.source}</td>
                  <td><span className={`fu-status ${status.toLowerCase()}`}>{status}</span></td>
                  <td className="fu-actions">
                    {status === 'Requested' && (
                      <>
                        <button type="button" className="fu-action" onClick={() => show(confirmRequest(a.id), 'Appointment confirmed.')}
                                aria-label={`Confirm request of ${p?.name}`}>Confirm</button>
                        <button type="button" className="fu-action danger" onClick={() => show(declineRequest(a.id), 'Request declined – the time is free again.')}
                                aria-label={`Decline request of ${p?.name}`}>Decline</button>
                      </>
                    )}

                    {['Today', 'Overdue', 'Upcoming'].includes(status) && !editing && (
                      <>
                        <button type="button" className="fu-action primary" onClick={() => startVisit(a)}
                                aria-label={`Start visit for ${p?.name}`}>Start visit</button>
                        <button type="button" className="fu-action" onClick={() => show(markMissed(a.id), 'Marked as missed.')}
                                aria-label={`Mark ${p?.name} as missed`}>Mark missed</button>
                        <button type="button" className="fu-action" onClick={() => setRescheduling({ id: a.id, date: a.date, time: a.time })}
                                aria-label={`Reschedule ${p?.name}`}>Reschedule</button>
                      </>
                    )}

                    {/* A missed appointment can still be changed: undo (chosen by mistake) or a new time */}
                    {status === 'Missed' && !editing && (a.rebookedAs ? (
                      <small className="fu-note">Booked again by the patient</small>
                    ) : (
                      <>
                        <button type="button" className="fu-action" onClick={() => show(undoMissed(a.id), 'No longer missed – the appointment is upcoming again.')}
                                aria-label={`Undo missed for ${p?.name}`}>Undo missed</button>
                        <button type="button" className="fu-action" onClick={() => setRescheduling({ id: a.id, date: todayISO(), time: a.time })}
                                aria-label={`Reschedule ${p?.name}`}>Reschedule</button>
                      </>
                    ))}

                    {editing && (
                      <span className="fu-reschedule">
                        <input type="date" aria-label="New date" value={rescheduling.date} min={todayISO()}
                               onChange={(e) => setRescheduling({ ...rescheduling, date: e.target.value })} />
                        <SlotSelect ariaLabel="New time" date={rescheduling.date} value={rescheduling.time} ignoreId={rescheduling.id}
                                    onChange={(time) => setRescheduling({ ...rescheduling, time })} />
                        <button type="button" className="fu-action primary" onClick={saveReschedule}>Save</button>
                        <button type="button" className="fu-action" onClick={() => setRescheduling(null)}>Cancel</button>
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}

            {!filtered.length && (
              <tr>
                <td colSpan={8} className="fu-empty">No follow-up appointments found.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
