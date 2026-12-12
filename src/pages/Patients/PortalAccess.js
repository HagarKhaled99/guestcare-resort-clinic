import { useEffect, useState } from "react";
import { listRoomAccounts } from "../../utils/auth";

/**
 * Portal access on the patient record (owner: Menna, uses Hagar's room accounts) – READ ONLY.
 * The HOTEL opens the room login when the guest checks in and closes it at check-out; resort employees get a
 * phone-number account from the hotel too. The clinic only sees it here; forgotten passwords are reset by the hotel.
 */
function PortalAccess({ patient }) {
  const [rooms, setRooms] = useState(null);

  useEffect(() => {
    let active = true;
    listRoomAccounts().then((list) => active && setRooms(list));
    return () => {
      active = false;
    };
  }, [patient.id]);

  if (patient.patientType === "Non-guest") {
    return (
      <section className="pt-access">
        <h4 className="pt-sub">Portal access (staying nearby)</h4>
        <p className="pt-access-note">No hotel room account: the clinic reaches this patient by phone
          {patient.phone ? <> (<code>{patient.phone}</code>)</> : null}.</p>
      </section>
    );
  }
  if (patient.patientType === "Staff") {
    return (
      <section className="pt-access">
        <h4 className="pt-sub">Portal access (resort employee)</h4>
        <p className="pt-access-note">The hotel registers employees: they sign in with their phone number
          {patient.phone ? <> (<code>{patient.phone.replace(/\s+/g, "")}</code>)</> : null}.</p>
      </section>
    );
  }

  const myRoom = rooms?.find((r) => r.occupied && String(r.patientId) === String(patient.id));
  return (
    <section className="pt-access">
      <h4 className="pt-sub">Portal access (hotel room)</h4>
      {rooms === null ? null : myRoom ? (
        <p className="pt-access-note">
          Room login <strong>{myRoom.roomId}</strong> until {myRoom.checkOutDate} – opened by the hotel at check-in.
          Follow-ups planned for this patient show there.
        </p>
      ) : (
        <p className="pt-access-note">
          No room login. The hotel opens it when the guest checks in – a guest with the same name and date of birth is
          linked to this record automatically.
        </p>
      )}
    </section>
  );
}

export default PortalAccess;
