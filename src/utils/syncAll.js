// =============================================================
//  Loads everything the signed-in user may see from the database (owner: Hagar).
//  The Layout calls it right after sign-in and then every 10 seconds, so a patient added,
//  a visit saved or an emergency reported on another computer shows up here too.
//  In demo mode (no REACT_APP_API_URL) it does nothing: the data stays in this browser.
// =============================================================
import { isBackendEnabled, notifySyncError } from './api';
import { syncPatients } from './patientStore';
import { syncEncounters } from './encounterStore';
import { syncMedications } from './medicationStore';
import { syncFollowUps } from './followUpStore';
import { syncEmergencies } from './emergencyStorage';

export const SYNC_EVERY_MS = 10000;

/** role: 'doctor' | 'nurse' | 'patient'. Returns true when everything loaded. */
export async function syncAll(role) {
  if (!isBackendEnabled() || !['doctor', 'nurse', 'patient'].includes(role)) return false; // not for the hotel account
  const jobs = role === 'patient'
    ? [syncPatients('patient'), syncFollowUps('patient'), syncEmergencies('patient')]
    : [syncPatients(role), syncEncounters(), syncMedications(), syncFollowUps('staff'), syncEmergencies(role)];
  const results = await Promise.allSettled(jobs);
  const failed = results.find((r) => r.status === 'rejected');
  if (failed) notifySyncError(failed.reason);
  return !failed;
}
