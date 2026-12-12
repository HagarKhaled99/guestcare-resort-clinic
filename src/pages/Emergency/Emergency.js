import React, { useEffect, useState } from "react";
import { getCurrentUser, isDoctor, isPatient } from "../../utils/auth";
import {
  DECLINED,
  EMERGENCY_STATUSES,
  advanceReport,
  declineReport,
  getEmergencyAlerts,
  isForDoctor,
} from "../../utils/emergencyStorage";
import { DATA_CHANGED } from "../../utils/api";
import EmergencyReportForm from "./EmergencyReportForm";
import MyEmergencyReports from "./MyEmergencyReports";
import "./Emergency.css";

const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** The photo a patient or guest added; click to see it large. */
function IncidentPhoto({ src }) {
  const [large, setLarge] = useState(false);
  return (
    <button type="button" className={`emergency-photo${large ? " is-large" : ""}`} onClick={() => setLarge((l) => !l)}
            aria-label={large ? "Make the photo smaller" : "Show the photo larger"}>
      <img src={src} alt="The incident" />
    </button>
  );
}

/**
 * Doctor: "not an emergency" – instead of acknowledging the report he writes the patient what to do.
 * Clinical feedback (Dec 2026): only the doctor decides whether a report is an emergency; the nurse does not triage.
 */
function DoctorAnswer({ alert, doctor, onDone }) {
  const [open, setOpen] = useState(false);
  const [advice, setAdvice] = useState("");
  const [error, setError] = useState("");

  const send = async () => {
    if (!advice.trim()) return setError("Write what the patient should do.");
    const result = await declineReport(alert.id, { advice, doctor });
    if (!result.ok) return setError(result.message);
    return onDone();
  };

  if (!open) {
    return (
      <button type="button" className="btn btn-outline emergency-resolve-button" onClick={() => setOpen(true)}>
        Not an emergency – answer
      </button>
    );
  }
  return (
    <div className="emergency-decline">
      <label className="emergency-field">
        What should the patient do? <span className="required">*</span>
        <textarea value={advice} onChange={(e) => setAdvice(e.target.value)} maxLength={500} rows={3}
                  aria-label="Answer for the patient"
                  placeholder="e.g. Drink water, rest in the shade and come to the clinic at 18:00." />
      </label>
      {error && <p className="emergency-message is-error" role="alert">{error}</p>}
      <div className="emergency-review-actions">
        <button type="button" className="btn btn-outline" onClick={() => { setOpen(false); setError(""); }}>
          Back
        </button>
        <button type="button" className="btn btn-primary" onClick={send}>
          Send the answer to the patient
        </button>
      </div>
    </div>
  );
}

function Emergency() {
  const user = getCurrentUser();
  const doctor = isDoctor();
  const patient = isPatient();
  const [alerts, setAlerts] = useState(() => getEmergencyAlerts());
  const [moveError, setMoveError] = useState("");
  const refresh = () => setAlerts(getEmergencyAlerts());

  // Refresh when a report is sent or answered on another page or in another tab
  useEffect(() => {
    const reload = () => setAlerts(getEmergencyAlerts());
    window.addEventListener("emergency-alerts-changed", reload);
    window.addEventListener(DATA_CHANGED, reload); // new data from the database
    window.addEventListener("storage", reload);
    return () => {
      window.removeEventListener("emergency-alerts-changed", reload);
      window.removeEventListener(DATA_CHANGED, reload);
      window.removeEventListener("storage", reload);
    };
  }, []);

  // Every report goes straight to the doctor; the nurse sees the same list but does not decide on it
  const listed = doctor ? alerts.filter(isForDoctor) : alerts;

  async function moveForward(id) {
    if (!doctor) return; // only the doctor moves an alert forward
    const result = await advanceReport(id, user);
    setMoveError(result.ok ? "" : result.message);
    refresh();
  }

  return (
    <section className="emergency-page">
      <div className="emergency-page-heading">
        <h2>{doctor ? "Emergency Cases" : "Report an Emergency"}</h2>
      </div>
      {moveError && <p className="emergency-message is-error" role="alert">{moveError}</p>}

      {/* The doctor RECEIVES emergencies; nurses and patients send them */}
      {!doctor && (
        <>
          <EmergencyReportForm
            reporter={{ name: user?.name, role: user?.role, patientId: user?.patientId }}
            showPhone={patient}
            onSent={refresh}
          />

          <div className="emergency-info-banner">
            <span className="emergency-info-icon" aria-hidden="true">ⓘ</span>
            <p>
              {patient
                ? "Your report goes straight to the doctor. He decides what happens and you see his answer below."
                : "Your report goes straight to the doctor. Only the doctor decides on a report – reports are never deleted, he marks them as completed."}
            </p>
          </div>
        </>
      )}

      {patient && <MyEmergencyReports patientId={user?.patientId} />}

      {!patient && (
        <section className="emergency-recent-alerts">
          <div className="emergency-recent-heading">
            <h3>{doctor ? "Incoming Emergency Reports" : "All Emergency Reports"}</h3>
            <span>{listed.length} incidents</span>
          </div>

          {listed.length === 0 ? (
            <p className="emergency-message">No emergency reports yet.</p>
          ) : (
            listed.map((alert) => {
              const index = EMERGENCY_STATUSES.indexOf(alert.status);
              const nextStatus = EMERGENCY_STATUSES[index + 1];
              const done = alert.status === "Completed" || alert.status === DECLINED;

              return (
                <article className="card emergency-alert-item" key={alert.id}>
                  <div className="emergency-alert-item-heading">
                    <span className={`emergency-alert-dot ${done ? "resolved" : "active"}`} />
                    <strong>{alert.type}</strong>
                    {alert.reportedByPatient && <span className="badge badge-warning">Reported by patient</span>}
                    <span className={`emergency-status ${done ? "resolved" : "active"}`}>{alert.status}</span>
                  </div>

                  <p className="emergency-alert-detail">Location: {alert.location}</p>
                  {(alert.description || alert.details) && (
                    <p className="emergency-alert-detail">{alert.description || alert.details}</p>
                  )}
                  {alert.photo
                    ? <IncidentPhoto src={alert.photo} />
                    : alert.reportedByPatient && <p className="emergency-no-photo">No photo</p>}
                  <p className="emergency-alert-detail">
                    Sent by: {alert.sentBy || "Clinic staff"}
                    {alert.phone && <> · Phone: {alert.phone}</>}
                  </p>
                  <p className="emergency-alert-time">{alert.date} · {alert.time}</p>

                  {alert.status === DECLINED && (
                    <div className="emergency-advice" role="note">
                      <strong>Not an emergency – answer from {alert.reviewedBy || "the doctor"}:</strong>
                      <p>{alert.nurseAdvice}</p>
                    </div>
                  )}

                  {alert.history?.length > 1 && (
                    <ol className="emergency-history" aria-label="Status history">
                      {alert.history.slice(1).map((h) => (
                        <li key={`${h.status}-${h.at}`}>
                          {h.status} at {formatTime(h.at)} by {h.by}
                        </li>
                      ))}
                    </ol>
                  )}

                  {doctor && nextStatus && index >= 0 && (
                    <div className="emergency-review-actions">
                      {alert.status === "Sent" && <DoctorAnswer alert={alert} doctor={user} onDone={refresh} />}
                      <button type="button" className="btn btn-outline emergency-resolve-button" onClick={() => moveForward(alert.id)}>
                        {nextStatus === "Completed" ? "Mark as Completed" : `Update to ${nextStatus}`}
                      </button>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </section>
      )}
    </section>
  );
}

export default Emergency;
