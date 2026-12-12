import { useEffect, useState } from "react";
import { listRoomAccounts } from "../../utils/auth";

/**
 * Where will the patient see this follow-up? (owner: Hagar) A follow-up planned at a visit is saved for the
 * patient record, so it shows in the guest's room login ("Your next visit") – the hotel opened that login at
 * check-in. Warns when the follow-up is after the guest's departure (the login closes then).
 */
export function followUpReach(patient, rooms, date) {
  if (!patient) return null;
  const first = (patient.name || "").split(" ")[0];
  if (patient.patientType === "Non-guest") {
    return { kind: "info", text: `${first} stays nearby and has no app account – tell ${first} the follow-up in person or by phone.` };
  }
  if (patient.patientType === "Staff") {
    return { kind: "info", text: `${first} sees it in the employee portal (phone-number login), if the hotel registered one.` };
  }
  const room = rooms.find((r) => r.occupied && String(r.patientId) === String(patient.id));
  if (!room) {
    return { kind: "info", text: `${first} has no room login yet – the follow-up shows there as soon as the hotel checks ${first} in.` };
  }
  if (date && room.checkOutDate && date > room.checkOutDate) {
    return {
      kind: "warning",
      text: `${first} leaves on ${room.checkOutDate} – room login ${room.roomId} closes then, so this follow-up would not be seen. `
        + "Choose an earlier day or tell the guest in person.",
    };
  }
  return { kind: "success", text: `${first} sees this follow-up in room login ${room.roomId} as "Your next visit".` };
}

function FollowUpReach({ patient, date }) {
  const [rooms, setRooms] = useState(null);
  useEffect(() => {
    let active = true;
    listRoomAccounts().then((list) => active && setRooms(list));
    return () => {
      active = false;
    };
  }, [patient?.id]);
  const reach = rooms && followUpReach(patient, rooms, date);
  if (!reach) return null;
  return <p className={`enc-reach is-${reach.kind}`} role="note">{reach.text}</p>;
}

export default FollowUpReach;
