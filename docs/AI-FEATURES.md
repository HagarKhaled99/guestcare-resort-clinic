# AI features: Sila (medical interpreter) and intake form scanner

Two optional helpers for doctors and nurses. Both are **free** within the free tiers below. The **API keys stay on the
server** (`backend/.env` or Render), never in React.

| Feature | Page | What the AI does | Free service |
|---|---|---|---|
| **Sila** (medical interpreter; *ṣila* = connection) | sidebar → *Sila – Interpreter*, or *Sila* button on a visit | translates what the doctor and the patient say, then translates it back for checking | Speech: the browser (free). Translation: **Gemini** (or Azure Translator) |
| **Scan completed form** | *Patient Intake Form* → *Scan completed form* | reads the ticked YES/NO answers and the handwritten details of the signed paper form | **Gemini** (Google AI Studio) |

Nothing is stored: no voice recordings, no conversations, no scanned files.

## 1. Set it up (5 minutes, no credit card)

1. Open <https://aistudio.google.com> and sign in with a Google account.
2. Click **Get API key**, then **Create API key**, and copy the key.
3. Add it to `backend/.env` (this file is not in git):
   ```
   GEMINI_API_KEY=paste-your-key-here
   ```
4. Restart the backend. In `.env.local` of the frontend, `REACT_APP_API_URL=http://localhost:8080` must be set.
5. On Render (deployed backend): **Environment** → add `GEMINI_API_KEY` with the same value.

Don't link a billing account to the Google project: with billing, Google charges for every request.

### Optional settings (`backend/.env`)

| Variable | Default | Meaning |
|---|---|---|
| `GEMINI_MODEL` | `gemini-flash-lite-latest` | the model that reads forms and translates: fast (about 1 second per sentence) and the most free requests |
| `GEMINI_FALLBACK_MODEL` | `gemini-flash-latest` | stronger model, used automatically when the first one's free quota is used up. Much slower on the free tier (more than 90 s for one sentence when tested on 2026-12-04). |
| `AZURE_TRANSLATOR_KEY`, `AZURE_TRANSLATOR_REGION` | – | if set, the interpreter uses **Azure Translator** (free F0 tier: 2 million characters/month; text is not stored by Microsoft). Students get Azure without a credit card at <https://azure.microsoft.com/free/students> → create a *Translator* resource, pricing tier **F0** → *Keys and Endpoint*. |

## 2. Privacy and safety rules

- **Free Gemini tier: use made-up (synthetic) patients only.** Google may use free-tier content to improve its
  products and people may review it. Real patient data would need the paid tier or Azure with a data agreement.
- The AI only **suggests**. The nurse checks every highlighted scan answer, and the doctor checks every back-translation.
- **An answer the AI cannot read stays empty.** It is never saved as "NO": the form can't be saved until the nurse chooses.
- The interpreter compares the **numbers** (doses, times) in the original and the translation and warns when they differ.
- Use a **human interpreter** for consent, emergencies or anything unclear.
- AI is not perfectly accurate. Never present it as such.

## 3. How to use

**Sila (interpreter):**
1. Choose the doctor's and the patient's language.
2. Press **Doctor speaks**, speak, then press **Stop & translate**. The translation is shown and read aloud.
3. The patient answers with **Patient speaks**.

You can also **type** instead of speaking, use **Edit text** to correct badly recognised words and translate
again, use **Replay** to hear a message again, and use ⇄ to swap the languages.

4. When the talk with the patient is finished, press **End conversation** (top of the chat). It asks first:
   **Copy conversation** puts the text on the clipboard (to paste into the visit notes), **End conversation** stops the
   microphone and the voice and removes every message from the screen, **Keep talking** goes back. Nothing is saved anywhere.

Speech recognition works in **Chrome and Edge**. Chrome sends the audio to Google for recognition. Other browsers:
type the messages. If the computer has no voice for a language, the page says so: show the text to the patient instead.

**Scanner:**
1. Print the form for the patient (in their language) and let them fill it in and sign it.
2. Choose **Scan completed form** and pick the PDF / JPG / PNG (phone photos work). A form with several pages: add one
   photo per page (up to 6; each choice **adds** photos, use ↑ ↓ to fix the order and × to remove one). Big phone
   photos are made smaller in the browser. At most 10 MB per file and 14 MB together. Then **Read the form**.
3. The scan is shown on the left (with **Page 1 / Page 2 …** buttons) and the answers on the right:
   - **yellow** = unclear;
   - **red** = nothing read.
4. The personal part (name, date of birth, nationality, room, phone, address, dates, travel company, guide phone) is
   shown in **editable boxes** under *Check the scanned answers*. If no patient is chosen, the page picks the patient
   with that name from Patient Records, or offers **Register as new patient** (creates the record from the form).
5. For each highlighted question, choose the answer yourself or press **Answer checked**. Then press **Save to patient record**.

## 4. Testing (with synthetic forms)

| Case | Expected |
|---|---|
| Neat form, all answers ticked | all answers filled, nothing highlighted, check and save |
| A question left empty | red, nothing chosen, save refused until the nurse chooses |
| Both boxes ticked / crossed out | yellow with a note |
| Details written but NO ticked | yellow ("Details are written but NO is ticked") |
| Name on the form ≠ chosen patient | warning at the top |
| Photo at an angle, dark photo, PDF | still read, more yellow answers. Use **Rotate** / **Zoom** to check. |
| Word file / file > 10 MB / more than 6 photos | refused with a clear message |
| Form photographed as 2 photos (top and bottom half) | answers from both photos combined; the pages can be viewed one by one |
| Interpreter: "Take 500 mg twice a day for 5 days" in each language pair | numbers kept, back-translation has the same meaning |
| End conversation (with and without copying first) | messages gone, microphone off, "Conversation ended"; the copied text has every message and its translation |
| Microphone blocked / Firefox | clear message, typing still works |
| No key / quota used up | clear message ("not set up" / "free AI quota is used up"), typing / manual entry still possible |

Tested with the real Gemini API on 2026-12-04 (synthetic data, model `gemini-flash-lite-latest`):
- **Scan:** a synthetic English form with handwriting and a slightly crooked page.
  - Name, sex, date, the handwritten detail and all 31 answers were read correctly in 2 out of 2 runs, in 3–6 s.
  - The empty row and the row with both boxes ticked were highlighted, with no answer chosen.
  - How it works: the AI only reports what it sees in each box (marked / empty / unclear). The backend decides the answer with fixed rules.
    In a first version that asked the AI for the answer directly, it guessed "NO" for the empty row.
- **Personal part:** a synthetic handwritten page (Spanish guest): all 10 lines and the sex read correctly, dates
  written day-month-year converted correctly (14-3-1988 → 1988-03-14), in 1.5 s.
- **Scan, 2 photos:** the same form cut into a top and a bottom photo: all 31 answers right, empty row and
  double-ticked row highlighted, in 5 s.
- **Interpreter:** English → Arabic in 7 s and Arabic → Russian in 1.3 s, both correct. Doses and Arabic-Indic digits were kept.

Automatic tests (no key needed, the AI is faked):
- frontend: `Interpreter.test.js`, `IntakeScan.test.js`;
- backend: `AiControllerTests`, `AiClientsTests`.

## 5. How it is built

```
React                                   Spring Boot (keys here)                External (free tier)
Interpreter.js (/sila) ── speech.js (browser speech-to-text + voice)
      └── POST /api/interpreter/translate ── TranslationService ──┬── AzureTranslatorClient ── Azure Translator
                                                                   └── GeminiClient ───────── Gemini API
PatientIntakeForm.js + IntakeScan.js
      └── POST /api/intake-scans (multipart) ─ IntakeScanService ──── GeminiClient ───────── Gemini API
      └── POST /api/patients/{id}/intake-forms   (existing save, only after the nurse checked)
GET /api/ai/status → which features are set up (pages show a clear message if not)
```

Only doctors and nurses can use these endpoints. No database changes were needed.
