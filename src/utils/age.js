// Age is never typed and never stored (TA comment 3).
// Every page that shows an age uses this one helper (owner: Menna).

/** Whole years between the date of birth ("YYYY-MM-DD") and today. Returns '' if the date is missing/invalid. */
export function ageFromDob(dateOfBirth, today = new Date()) {
  if (!dateOfBirth) return '';
  const [y, m, d] = String(dateOfBirth).split('-').map(Number);
  if (!y || !m || !d) return '';
  let age = today.getFullYear() - y;
  const beforeBirthday =
    today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d);
  if (beforeBirthday) age -= 1;
  return age >= 0 ? age : '';
}

/** "34 years", "1 year" or "-" – for display. */
export function formatAge(dateOfBirth, today = new Date()) {
  const age = ageFromDob(dateOfBirth, today);
  if (age === '') return '-';
  return `${age} ${age === 1 ? 'year' : 'years'}`;
}

/** True when the date is after today (a date of birth cannot be in the future). */
export function isFutureDate(isoDate, today = new Date()) {
  if (!isoDate) return false;
  const todayIso = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0'),
  ].join('-');
  return isoDate > todayIso;
}
