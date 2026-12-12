import { clinicSlots, isSlotTaken } from '../utils/followUpStore';
import { formatTime12 } from '../utils/dates';

/**
 * The time of a booking: only the clinic's 30-minute slots inside the working hours (clinic settings),
 * so nobody can book a time when the doctor is not working. A slot already booked that day is shown but disabled.
 * ignoreId: the follow-up being moved (its own slot stays choosable).
 */
export default function SlotSelect({ date, value, onChange, ignoreId = null, id, name, ariaLabel, required = false }) {
  return (
    <select id={id} name={name} aria-label={ariaLabel} value={value} required={required}
            onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose a time…</option>
      {clinicSlots().map((slot) => {
        const taken = Boolean(date) && isSlotTaken(date, slot, ignoreId);
        return (
          <option key={slot} value={slot} disabled={taken}>
            {formatTime12(slot)}{taken ? ' – booked' : ''}
          </option>
        );
      })}
    </select>
  );
}
