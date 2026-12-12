import React, { useState } from "react";
import { getClinicSettings } from "../../utils/clinicSettings";
import { EMERGENCY_TYPES, readIncidentPhoto, reportEmergency } from "../../utils/emergencyStorage";
import { CameraIcon } from "../../components/Icons";
import "./Emergency.css";

/**
 * The emergency report form (owner: Salma). Every report – nurse, patient or guest – goes straight to the
 * doctor; only he decides on it (clinical feedback, Dec 2026: the nurse does not triage). Used in three places:
 *  - Emergency page (nurse / doctor / patient)
 *  - Patient portal (patient)                    – Hagar's page
 *  - Login page "Report an emergency" (guest)    – Hagar's page
 *
 * Props:
 *   reporter  { name, role, patientId }  role: 'nurse' | 'doctor' | 'patient' | 'guest'
 *   onSent(alert)                        called after a successful report
 *   showPhone                            ask for an optional phone number (patients / guests)
 *   submitLabel                          button text
 *   text                                 translated labels (patient portal languages); English by default
 *
 * Patients and guests: step 1 is CALLING the doctor (big button at the top). Step 2 – the written report – is
 * optional but recommended: for when the doctor does not answer, or so he has the details in writing.
 * They can add a photo of the incident (phone camera or upload); the doctor sees it with the report.
 * The photo is OPTIONAL – it must never hold up an emergency:
 *  - Fall / injury, Allergic reaction, Other: the photo box is shown big ("A photo helps the doctor…")
 *  - chest pain, breathing, unconscious, drowning, heat stroke, medical: only a small "Add photo (optional)" link
 * Staff reports have no photo.
 */
export const PHOTO_HELPS = ["Fall / injury", "Allergic reaction", "Other"];

const ENGLISH = {
  callTitle: "Call the doctor first", callButton: "Call",
  callHint: "Calling is the fastest way to reach the doctor in an emergency.",
  calledNoAnswer: "I called – the doctor did not answer",
  reportTitle: "No answer? Send a written report",
  reportHint: "Optional, but recommended – it reaches the doctor at once, with the place and what happened.",
  type: "Emergency Type", selectType: "Select type", location: "Location",
  locationPlaceholder: "Hotel, room or area (e.g. Sunrise Resort, main pool)",
  description: "Description", descriptionPlaceholder: "What happened? Is the person conscious and breathing?",
  photo: "Photo of the incident", photoOptional: "(optional)", takePhoto: "Take or upload a photo",
  photoHelps: "A photo helps the doctor judge this faster.", addPhoto: "Add photo (optional)",
  photoHint: "Use your phone camera, or choose a photo you already took", removePhoto: "Remove photo",
  phone: "Phone number (optional)", phonePlaceholder: "So the clinic can call you back", sending: "Sending…",
  typeMissing: "Choose the type of emergency.", locationMissing: "Enter the location (hotel, room or area).",
  sentToDoctor: "Your report was sent to the doctor. He decides now what happens – you see his answer in your reports.",
  types: {},
};

function EmergencyReportForm({ reporter, onSent, showPhone = false, submitLabel = "Send Alert to Doctor", text = ENGLISH }) {
  const t = { ...ENGLISH, ...text };
  const [type, setType] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [phone, setPhone] = useState("");
  const [photo, setPhoto] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [photoOpened, setPhotoOpened] = useState(false); // the small "Add photo" link was clicked
  // key = one of the texts in `t` (shown in the language chosen NOW, also after switching); text = fixed text
  const [message, setMessage] = useState({ key: "", text: "", kind: "" });
  const messageText = message.key ? t[message.key] : message.text;
  const [sending, setSending] = useState(false);
  const [calledNoAnswer, setCalledNoAnswer] = useState(false);
  const clinic = getClinicSettings(); // the doctor's phone (clinic settings, editable by the doctor)

  const role = reporter?.role || "guest";
  const canAddPhoto = role === "patient" || role === "guest";
  const photoHelps = PHOTO_HELPS.includes(type);
  const showPhotoBox = Boolean(photo) || photoHelps || photoOpened;

  async function choosePhoto(event) {
    const file = event.target.files?.[0];
    event.target.value = ""; // the same file can be chosen again after "Remove"
    if (!file) return;
    setPhotoError("");
    const result = await readIncidentPhoto(file);
    if (result.ok) setPhoto(result.photo);
    else setPhotoError(result.message);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    // checked here first, so the message is in the patient's language
    const missing = !type ? "typeMissing" : !location.trim() ? "locationMissing" : "";
    if (missing) {
      setMessage({ key: missing, kind: "error" });
      return;
    }
    setSending(true);
    const result = await reportEmergency({
      type,
      location,
      // the nurse and the doctor see that the patient already tried to call (no extra field in the database)
      description: calledNoAnswer ? `[Called the doctor – no answer] ${description}`.trim() : description,
      phone,
      photo,
      reportedBy: reporter?.name || "Guest",
      reporterRole: reporter?.role || "guest",
      reporterPatientId: reporter?.patientId ?? null,
    });
    setSending(false);

    if (!result.ok) {
      setMessage({ text: result.message, kind: "error" });
      return;
    }
    setType("");
    setLocation("");
    setDescription("");
    setPhone("");
    setPhoto("");
    setPhotoOpened(false);
    setCalledNoAnswer(false);
    setMessage(result.warning
      ? { text: result.warning, kind: "error" }
      : { key: canAddPhoto ? "sentToDoctor" : "", text: "Emergency alert sent to the doctor.", kind: "success" });
    if (onSent) onSent(result.alert);
  }

  return (
    <form className="card emergency-form" onSubmit={handleSubmit} noValidate>
      {/* Clinical feedback (Dec 2026): step 1 is calling the doctor; step 2, the written report, is optional but
          recommended – it is right below, so it never waits for a finished call. Staff report straight to the doctor. */}
      {canAddPhoto && (
        <div className="emergency-call" role="group" aria-label={t.callTitle}>
          <div>
            <strong><span className="emergency-step" aria-hidden="true">1</span>{t.callTitle}</strong>
            <p>{t.callHint}</p>
          </div>
          <a className="btn btn-danger emergency-call-btn" href={`tel:${clinic.doctorPhone.replace(/\s+/g, "")}`}>
            📞 {t.callButton} {clinic.doctorName} · <span dir="ltr">{clinic.doctorPhone}</span>
          </a>
          <label className="emergency-called">
            <input type="checkbox" checked={calledNoAnswer} onChange={(e) => setCalledNoAnswer(e.target.checked)} />
            {t.calledNoAnswer}
          </label>
        </div>
      )}
      {canAddPhoto && (
        <div className="emergency-report-step">
          <strong><span className="emergency-step" aria-hidden="true">2</span>{t.reportTitle}</strong>
          <p>{t.reportHint}</p>
        </div>
      )}
      <label className="emergency-field">
        {t.type} <span className="required">*</span>
        <span className="emergency-select-wrap">
          <span className="emergency-field-icon" aria-hidden="true">⚠</span>
          <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Emergency type">
            <option value="">{t.selectType}</option>
            {EMERGENCY_TYPES.map((value) => (
              <option key={value} value={value}>{t.types[value] || value}</option>
            ))}
          </select>
        </span>
      </label>

      <label className="emergency-field">
        {t.location} <span className="required">*</span>
        <span className="emergency-input-wrap">
          <span className="emergency-field-icon" aria-hidden="true">⌖</span>
          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder={t.locationPlaceholder}
            aria-label="Location"
          />
        </span>
      </label>

      <label className="emergency-field">
        {t.description}
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t.descriptionPlaceholder}
          rows="4"
          aria-label="Description"
        />
      </label>

      {canAddPhoto && !showPhotoBox && (
        <button type="button" className="emergency-photo-link" onClick={() => setPhotoOpened(true)}>
          <CameraIcon size={16} /> {t.addPhoto}
        </button>
      )}

      {canAddPhoto && showPhotoBox && (
        <div className="emergency-field">
          <span>{t.photo} <small className="emergency-optional">{t.photoOptional}</small></span>
          {photoHelps && !photo && <small className="emergency-photo-helps">{t.photoHelps}</small>}
          {photo ? (
            <div className="emergency-photo-preview">
              <img src={photo} alt="The incident" />
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setPhoto("")}>{t.removePhoto}</button>
            </div>
          ) : (
            <label className="emergency-photo-pick">
              <CameraIcon size={22} />
              <span>
                <strong>{t.takePhoto}</strong>
                <small>{t.photoHint}</small>
              </span>
              <input type="file" accept="image/*" onChange={choosePhoto} aria-label="Photo of the incident" />
            </label>
          )}
          {photoError && <p className="emergency-message is-error" role="alert">{text?.photoProblem || photoError}</p>}
        </div>
      )}

      {showPhone && (
        <label className="emergency-field">
          {t.phone}
          <span className="emergency-input-wrap">
            <span className="emergency-field-icon" aria-hidden="true">☏</span>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={t.phonePlaceholder}
              aria-label="Phone number"
            />
          </span>
        </label>
      )}

      {messageText && (
        <p className={`emergency-message ${message.kind === "error" ? "is-error" : ""}`} role="status">
          {messageText}
        </p>
      )}

      <button className="btn btn-danger emergency-send-button" type="submit" disabled={sending}>
        <span aria-hidden="true">➤</span>
        {sending ? t.sending : submitLabel}
      </button>
    </form>
  );
}

export default EmergencyReportForm;
