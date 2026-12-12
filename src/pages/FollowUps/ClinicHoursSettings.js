import { useState } from 'react';
import { getClinicSettings, hoursText, saveClinicSettings } from '../../utils/clinicSettings';
import { ClockIcon } from '../../components/Icons';

/**
 * The doctor sets the clinic's working hours – one or two periods a day (clinical feedback, Dec 2026: e.g. two hours in
 * the morning and two in the evening) – and the phone number of the "Call the doctor" button. Patients can only book
 * inside these hours; emergencies can be reported at any time.
 */
function ClinicHoursSettings() {
  const [form, setForm] = useState(getClinicSettings);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState({ text: '', kind: '' });
  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    const result = await saveClinicSettings(form);
    setMessage(result.ok ? { text: `Saved. Clinic hours: ${hoursText(result.settings)}.`, kind: 'success' } : { text: result.message, kind: 'error' });
  };

  return (
    <section className="fu-hours" aria-label="Clinic hours">
      <div className="fu-hours-head">
        <span><ClockIcon size={16} /> Clinic hours: <strong>{hoursText()}</strong> · Doctor's phone: {getClinicSettings().doctorPhone}</span>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? 'Close' : 'Change hours'}
        </button>
      </div>
      {open && (
        <form className="fu-hours-form" onSubmit={save} noValidate>
          <label>First period from<input type="time" step="1800" name="morningStart" value={form.morningStart} onChange={set} /></label>
          <label>to<input type="time" step="1800" name="morningEnd" value={form.morningEnd} onChange={set} /></label>
          <label>Second period from (optional)<input type="time" step="1800" name="eveningStart" value={form.eveningStart} onChange={set} /></label>
          <label>to<input type="time" step="1800" name="eveningEnd" value={form.eveningEnd} onChange={set} /></label>
          <label>Doctor's name<input name="doctorName" value={form.doctorName} onChange={set} /></label>
          <label>Doctor's phone (emergency button)<input name="doctorPhone" value={form.doctorPhone} onChange={set} placeholder="+20 1001234567" /></label>
          <button type="submit" className="btn btn-primary">Save hours</button>
        </form>
      )}
      {message.text && <p className={`fu-message ${message.kind}`} role="status">{message.text}</p>}
    </section>
  );
}

export default ClinicHoursSettings;
