# Run from the project root: python backend/tools/make_db_diagram.py docs/database-diagram.drawio preview.svg
"""Generates docs/database-diagram.drawio (and an SVG preview) for the GuestCare database (Flyway V1–V13)."""
import sys
from xml.sax.saxutils import escape

OUT_DRAWIO, OUT_SVG = sys.argv[1], sys.argv[2]

ROW, HEAD, W = 20, 46, 330

# group colours: fill, stroke
GROUPS = {
    'people':   ('#dae8fc', '#6c8ebf'),
    'clinical': ('#d5e8d4', '#82b366'),
    'pharmacy': ('#fff2cc', '#d6b656'),
    'alerts':   ('#f8cecc', '#b85450'),
}

# table: (title, java class, group, x, y, [columns])  – "PK " / "FK " prefixes mark keys
T = {
 'users': ('users', 'User', 'people', 40, 60, [
    'PK id : BIGINT', 'full_name : VARCHAR(100)', 'username : VARCHAR(50) UNIQUE', 'password_hash : VARCHAR(100)',
    'role : DOCTOR | NURSE | PATIENT | HOTEL', 'phone_number : VARCHAR(30)  (employee login)',
    'FK patient_id : BIGINT  (guest in the room now)', 'active : BOOLEAN', 'check_out_date : DATE',
    'must_change_password : BOOLEAN', 'created_at : TIMESTAMP']),
 'password_reset_requests': ('password_reset_requests', 'PasswordResetRequest', 'people', 460, 60, [
    'PK id : BIGINT', 'FK user_id : BIGINT', 'status : PENDING | DONE', 'requested_at : TIMESTAMP',
    'FK resolved_by : BIGINT  (staff user)', 'resolved_at : TIMESTAMP']),
 'patients': ('patients', 'Patient', 'people', 880, 60, [
    'PK id : BIGINT', 'full_name : VARCHAR(100)', 'date_of_birth : DATE', 'sex : FEMALE | MALE', 'nationality : VARCHAR(60)',
    'phone : VARCHAR(30)', 'address : VARCHAR(200)', 'patient_type : GUEST | STAFF', 'place_of_stay : VARCHAR(100)',
    'room : VARCHAR(20)', 'allergies : VARCHAR(500)', 'chronic_diseases : VARCHAR(500)', 'current_medicines : VARCHAR(500)',
    'language : en | ar | de | it | ru | pl', 'arrival_date : DATE  (latest stay)', 'departure_date : DATE  (latest stay)',
    'created_at : TIMESTAMP']),
 'guest_stays': ('guest_stays', 'GuestStay', 'people', 1300, 60, [
    'PK id : BIGINT', 'FK patient_id : BIGINT', 'FK room_account_id : BIGINT', 'room : VARCHAR(10)  e.g. SR-214',
    'hotel : VARCHAR(60)', 'arrival_date : DATE', 'planned_departure : DATE', 'checked_in_at : TIMESTAMP',
    'checked_out_at : TIMESTAMP  (NULL = in the room)', 'check_out_type : HOTEL | EARLY | AUTOMATIC']),
 'emergency_alerts': ('emergency_alerts', 'EmergencyAlert', 'alerts', 40, 560, [
    'PK id : BIGINT', 'type : VARCHAR(60)', 'location : VARCHAR(150)', 'description : VARCHAR(500)', 'phone : VARCHAR(30)',
    'photo : image data URL (optional)', 'FK reported_by : BIGINT  (NULL = guest, no login)', 'reporter_name : VARCHAR(100)',
    'reporter_role : DOCTOR | NURSE | PATIENT | GUEST', 'reporter_patient_id : BIGINT', 'status : PENDING_REVIEW | DECLINED |',
    '        SENT | ACKNOWLEDGED | ON_THE_WAY | COMPLETED', 'nurse_advice : VARCHAR(500)', 'FK reviewed_by : BIGINT',
    'reviewed_at : TIMESTAMP', 'created_at : TIMESTAMP', 'acknowledged_at / on_the_way_at / completed_at',
    'FK last_updated_by : BIGINT']),
 'intake_forms': ('intake_forms', 'IntakeForm', 'clinical', 460, 560, [
    'PK id : BIGINT', 'FK patient_id : BIGINT', 'language : VARCHAR(5)', 'answers : TEXT (JSON)', 'signed_date : DATE',
    'FK entered_by : BIGINT  (nurse)', 'created_at : TIMESTAMP']),
 'encounters': ('encounters', 'Encounter', 'clinical', 880, 560, [
    'PK id : BIGINT', 'FK patient_id : BIGINT', 'FK doctor_id : BIGINT', 'FK classification_id : BIGINT',
    'FK follow_up_id : BIGINT  (visit that completes it)', 'visit_datetime : TIMESTAMP', 'complaint : VARCHAR(500)',
    'history / examination : VARCHAR(1000)', 'diagnosis : VARCHAR(200)', 'diagnosis_status : PROVISIONAL | CONFIRMED',
    'treatment / instructions / notes']),
 'follow_ups': ('follow_ups', 'FollowUp', 'clinical', 1300, 560, [
    'PK id : BIGINT', 'FK patient_id : BIGINT', 'FK encounter_id : BIGINT  (visit that planned it)',
    'source : ENCOUNTER | STAFF | PATIENT_BOOKING', 'appointment_date : DATE', 'appointment_time : TIME',
    'reason : VARCHAR(300)', 'status : REQUESTED | UPCOMING | COMPLETED |', '        MISSED | DECLINED',
    'booked_slot : VARCHAR(16) UNIQUE  (no double booking)', 'FK rebooked_as : BIGINT  (follow_ups)', 'created_at : TIMESTAMP']),
 'classifications': ('classifications', 'Classification', 'clinical', 1300, 900, [
    'PK id : BIGINT', 'name : VARCHAR(60) UNIQUE', 'active : BOOLEAN']),
 'vital_signs': ('vital_signs', 'VitalSigns', 'clinical', 1300, 1040, [
    'PK id : BIGINT', 'FK encounter_id : BIGINT UNIQUE  (1 : 1)', 'temperature : DECIMAL(4,1)', 'systolic / diastolic : INTEGER',
    'pulse / respiratory_rate / spo2 : INTEGER', 'weight : DECIMAL(5,1)']),
 'prescriptions': ('prescriptions', 'Prescription', 'clinical', 880, 900, [
    'PK id : BIGINT', 'FK encounter_id : BIGINT', 'FK medication_id : BIGINT', 'quantity : INTEGER > 0', 'dose : VARCHAR(60)',
    'frequency : VARCHAR(60)', 'duration_days : INTEGER']),
 'stock_movements': ('stock_movements', 'StockMovement', 'pharmacy', 40, 1060, [
    'PK id : BIGINT', 'FK batch_id : BIGINT', 'type : RECEIVED | DISPENSED | ADJUSTED', 'quantity : INTEGER  (+ in / − out)',
    'FK user_id : BIGINT', 'FK prescription_id : BIGINT', 'note : VARCHAR(200)', 'created_at : TIMESTAMP']),
 'medication_batches': ('medication_batches', 'MedicationBatch', 'pharmacy', 460, 900, [
    'PK id : BIGINT', 'FK medication_id : BIGINT', 'batch_number : VARCHAR(40)', 'quantity : INTEGER ≥ 0',
    'expiry_date : DATE', 'UNIQUE (medication_id, batch_number)']),
 'medications': ('medications', 'Medication', 'pharmacy', 460, 1120, [
    'PK id : BIGINT', 'name : VARCHAR(100) UNIQUE', 'type : TABLET | CAPSULE | SYRUP | …', 'min_quantity : INTEGER ≥ 0']),
}

# (from table, FK column prefix, to table, label, cardinality at the target, dashed)
REL = [
    ('users', 'FK patient_id', 'patients', 'login of', 'one0', False),
    ('password_reset_requests', 'FK user_id', 'users', 'for', 'one', False),
    ('password_reset_requests', 'FK resolved_by', 'users', 'resolved by', 'one0', False),
    ('guest_stays', 'FK patient_id', 'patients', 'stay of', 'one', False),
    ('guest_stays', 'FK room_account_id', 'users', 'room login', 'one0', False),
    ('emergency_alerts', 'FK reported_by', 'users', 'reported by', 'one0', False),
    ('emergency_alerts', 'FK reviewed_by', 'users', 'reviewed by (nurse)', 'one0', False),
    ('emergency_alerts', 'reporter_patient_id', 'patients', 'reporter (no FK)', 'one0', True),
    ('intake_forms', 'FK patient_id', 'patients', 'form of', 'one', False),
    ('intake_forms', 'FK entered_by', 'users', 'entered by', 'one0', False),
    ('encounters', 'FK patient_id', 'patients', 'visit of', 'one', False),
    ('encounters', 'FK doctor_id', 'users', 'doctor', 'one', False),
    ('encounters', 'FK classification_id', 'classifications', 'case type', 'one', False),
    ('encounters', 'FK follow_up_id', 'follow_ups', 'completes', 'one0', False),
    ('follow_ups', 'FK patient_id', 'patients', 'for', 'one', False),
    ('follow_ups', 'FK encounter_id', 'encounters', 'planned at', 'one0', False),
    ('follow_ups', 'FK rebooked_as', 'follow_ups', 'rebooked as', 'one0', False),
    ('vital_signs', 'FK encounter_id', 'encounters', 'measured at (1:1)', 'one', False),
    ('prescriptions', 'FK encounter_id', 'encounters', 'given at', 'one', False),
    ('prescriptions', 'FK medication_id', 'medications', 'medicine', 'one', False),
    ('medication_batches', 'FK medication_id', 'medications', 'batch of', 'one', False),
    ('stock_movements', 'FK batch_id', 'medication_batches', 'moves', 'one', False),
    ('stock_movements', 'FK prescription_id', 'prescriptions', 'dispensed for', 'one0', False),
    ('stock_movements', 'FK user_id', 'users', 'by', 'one0', False),
]

cells, svg = [], []
row_id = {}

def height(cols):
    return HEAD + ROW * len(cols) + 6

for key, (title, cls, group, x, y, cols) in T.items():
    fill, stroke = GROUPS[group]
    h = height(cols)
    label = f'<b>{title}</b><br><span style="font-weight:normal;font-size:10px">«entity» {cls}</span>'
    cells.append(f'<mxCell id="t_{key}" value="{escape(label, {chr(34): "&quot;"})}" style="swimlane;html=1;fontStyle=0;'
                 f'childLayout=stackLayout;horizontal=1;startSize={HEAD};horizontalStack=0;resizeParent=1;resizeParentMax=0;'
                 f'resizeLast=0;collapsible=0;marginBottom=0;rounded=1;arcSize=4;fillColor={fill};strokeColor={stroke};'
                 f'swimlaneFillColor=#ffffff;fontSize=13;" vertex="1" parent="1">'
                 f'<mxGeometry x="{x}" y="{y}" width="{W}" height="{h}" as="geometry"/></mxCell>')
    svg.append(f'<rect x="{x}" y="{y}" width="{W}" height="{h}" rx="6" fill="#fff" stroke="{stroke}"/>'
               f'<rect x="{x}" y="{y}" width="{W}" height="{HEAD}" rx="6" fill="{fill}" stroke="{stroke}"/>'
               f'<text x="{x + W / 2}" y="{y + 20}" text-anchor="middle" font-weight="bold" font-size="13">{escape(title)}</text>'
               f'<text x="{x + W / 2}" y="{y + 36}" text-anchor="middle" font-size="10">«entity» {cls}</text>')
    for i, col in enumerate(cols):
        cid = f'c_{key}_{i}'
        key_col = col.startswith('PK ') or col.startswith('FK ')
        style = ('text;html=1;strokeColor=none;fillColor=none;align=left;verticalAlign=middle;spacingLeft=8;'
                 f'overflow=hidden;rotatable=0;points=[[0,0.5],[1,0.5]];portConstraint=eastwest;fontSize=11;'
                 + ('fontStyle=1;' if col.startswith('PK ') else 'fontColor=#1a5fb4;' if col.startswith('FK ') else ''))
        cells.append(f'<mxCell id="{cid}" value="{escape(col)}" style="{style}" vertex="1" parent="t_{key}">'
                     f'<mxGeometry y="{HEAD + i * ROW}" width="{W}" height="{ROW}" as="geometry"/></mxCell>')
        row_id[(key, col.split(' :')[0])] = (cid, x, y + HEAD + i * ROW + ROW / 2)
        color = '#000' if col.startswith('PK ') else '#1a5fb4' if col.startswith('FK ') else '#333'
        weight = 'bold' if col.startswith('PK ') else 'normal'
        svg.append(f'<text x="{x + 8}" y="{y + HEAD + i * ROW + 14}" font-size="11" fill="{color}" font-weight="{weight}">{escape(col)}</text>')

for n, (src, col, dst, label, card, dashed) in enumerate(REL):
    cid, sx, sy = row_id[(src, col)]
    end = 'ERmandOne' if card == 'one' else 'ERzeroToOne'
    style = (f'edgeStyle=entityRelationEdgeStyle;html=1;endArrow={end};startArrow=ERzeroToMany;endFill=0;startFill=0;'
             f'fontSize=10;strokeColor=#555;labelBackgroundColor=#ffffff;' + ('dashed=1;' if dashed else ''))
    if src == dst:
        style = style.replace('edgeStyle=entityRelationEdgeStyle;', 'edgeStyle=orthogonalEdgeStyle;') + 'exitX=1;exitY=0.5;entryX=1;entryY=0.1;'
    cells.append(f'<mxCell id="r{n}" value="{escape(label)}" style="{style}" edge="1" parent="1" source="{cid}" target="t_{dst}">'
                 f'<mxGeometry relative="1" as="geometry"/></mxCell>')
    _, _, _, _, tx, ty, _ = (None, None, None, None, T[dst][3], T[dst][4], None)
    svg.append(f'<line x1="{sx + W / 2}" y1="{sy}" x2="{tx + W / 2}" y2="{ty + 20}" stroke="#999" stroke-width="0.6"/>')

# title + legend
legend = ('<b>GuestCare – database (PostgreSQL / H2, Flyway V1–V13)</b><br>'
          'Blue = people &amp; logins · Green = clinical record · Yellow = pharmacy · Red = emergencies<br>'
          'PK = primary key · <font color="#1a5fb4">FK = foreign key</font> · crow\'s foot = "many" · '
          '|| = exactly one · o| = zero or one<br>'
          'Check-out never deletes: the stay is closed in <b>guest_stays</b> (checked_out_at, check_out_type); '
          'the patient and every visit stay.')
cells.append(f'<mxCell id="legend" value="{escape(legend, {chr(34): "&quot;"})}" style="text;html=1;align=left;verticalAlign=top;'
             f'whiteSpace=wrap;fontSize=13;spacing=8;rounded=1;fillColor=#f5f5f5;strokeColor=#999;" vertex="1" parent="1">'
             f'<mxGeometry x="40" y="-60" width="1590" height="96" as="geometry"/></mxCell>')

xml = ('<mxfile host="app.diagrams.net"><diagram id="guestcare-db" name="Database">'
       '<mxGraphModel dx="1600" dy="1200" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" '
       'page="1" pageScale="1" pageWidth="1700" pageHeight="1400" math="0" shadow="0"><root>'
       '<mxCell id="0"/><mxCell id="1" parent="0"/>' + ''.join(cells) + '</root></mxGraphModel></diagram></mxfile>')
open(OUT_DRAWIO, 'w', encoding='utf8').write(xml)
open(OUT_SVG, 'w', encoding='utf8').write(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -70 1700 1400" width="1700" height="1400" '
    'font-family="Helvetica, Arial, sans-serif"><rect x="0" y="-70" width="1700" height="1400" fill="#fff"/>'
    + ''.join(svg) + '</svg>')
print('tables', len(T), 'relations', len(REL))
