# Beyond Words

An eye-gesture communication prototype for hospital patients who cannot speak or use their hands. The patient looks left, right or up and blinks deliberately to choose a picture tile such as **Water**, **Pain** or **Help**. The tablet speaks the request aloud and sends it to the paired nurse phones over the ward's local Wi-Fi.

Built for the **ATOX × TAMAPUSC Malaysia AI Hackathon 2026**. This is a hackathon prototype, not a certified medical device.

## Features

- **On-device eye tracking.** MediaPipe Face Landmarker runs in the browser via WebAssembly. Camera frames are processed on the tablet and never uploaded, saved or recorded.
- **Four gestures.** Left and right move the highlight, up changes the page, and a deliberate blink (400–1500 ms) selects and confirms. Each patient gets a five-second calibration and adjustable thresholds.
- **Picture tiles in four languages:** English, Malay, Chinese and Tamil, with speech output through the browser's speech synthesis.
- **Nurse alerts over local Wi-Fi.** A laptop acts as the ward hub. There is no cloud service or database, and messages stay on the local network.
- **Personalised starting point.** A small scoring model ranks tiles by time-of-day habits (60%), recent use (25%) and hospital routine (15%), and starts the highlight on the likely choice. Tile positions never move, nothing is sent automatically, and Pain and Help are always on page 1.
- **Security-tested hub.** It uses single-use setup and pairing codes, hashed session tokens, origin checks and rate limiting. `security-tests/hub-attack-test.py` runs 28 attack checks against a running hub.

## Tech stack

TypeScript · Next.js · React · MediaPipe Tasks Vision (WASM) · Tailwind CSS · Web Speech API · Python (security tests)

## Quick start

Requires Node.js and Chrome.

```sh
npm install
npm run dev
```

| Page | What it does |
| :-- | :-- |
| `http://localhost:3000/engine-test` | Test the eye engine: start the camera, calibrate, then look left, right or up and blink slowly |
| `http://localhost:3000/patient` | Patient tile screen. Hold the gear for two seconds to open caregiver settings |
| `http://localhost:3000/nurse` | Nurse inbox. For a one-computer test, see [Nurse screen](#nurse-screen) |

To test without a camera, turn on **DEV MODE** and use ←, →, ↑ and Space.

## Project structure

```
app/                 pages (engine-test, patient, nurse) and API routes for the ward hub
components/          patient and nurse UI
lib/eye-engine.ts    gesture detection on top of MediaPipe Face Landmarker
lib/ai/              tile prediction model, usage store and metrics
lib/server/          hub session store and security helpers
lib/messaging/       tablet → hub → nurse messaging
public/mediapipe/    bundled MediaPipe WASM runtime
public/models/       bundled Face Landmarker model
security-tests/      hub attack tests (Python) and prediction model tests (TypeScript)
```

Third-party components are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---

## Detailed guide

A browser-only eye gesture engine for an assistive communication prototype. Face detection and all camera processing run on the patient tablet. The engine emits only typed gesture, status, and numeric score events; camera frames are not uploaded, saved, or recorded.

### Local model files

The MediaPipe WebAssembly runtime is bundled in `public/mediapipe/wasm/`. The face model is bundled at `public/models/face_landmarker.task`. Both are served by this application from the same origin; the app does not load the runtime or model from a CDN.

The package is pinned to `@mediapipe/tasks-vision@1.3.0`. Reinstall it and restore the local WASM runtime with:

```sh
pnpm add --save-exact @mediapipe/tasks-vision@1.3.0
mkdir -p public/mediapipe/wasm public/models
cp node_modules/@mediapipe/tasks-vision/wasm/* public/mediapipe/wasm/
```

Download the official Face Landmarker float16 model directly from MediaPipe storage:

```sh
curl -L https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task -o public/models/face_landmarker.task
```

Keep the upstream model attribution and license with any redistributed copy. The app points `FilesetResolver` to `/mediapipe/wasm` and loads the model from `/models/face_landmarker.task`; all paths are same-origin.

### Run on the tablet

Use Chrome on the Android tablet and open the app over HTTPS or `localhost` (browsers require a secure context for camera access). Visit `/engine-test`, position the front-facing camera so the patient is centred and well lit, then tap **Start camera**. Camera access is never requested before that tap. Use **Stop camera** when finished; navigating away or hiding the page also releases every video track.

The local MediaPipe WASM and model files allow inference to work without internet once the app itself has been loaded. No analytics, fonts, or runtime third-party requests are part of this app.

### Tune gestures

Tap **Calibrate** while the patient looks straight at the screen with eyes open. The engine samples a five-second baseline. Adjust the four margins if the scores trigger too easily or not easily enough; adjust gesture hold time for LEFT / RIGHT / UP. Deliberate blinks are fixed to 400–1500 ms; quick natural blinks and closures longer than two seconds are ignored. After every gesture, all signals must remain neutral for at least 300 ms before another event is accepted.

Only threshold settings are stored in local storage, wrapped in error handling. No patient or medical data is stored. The **DEV MODE** switch is off by default; when enabled, arrow-left, arrow-right, arrow-up, and Space simulate the four events without a camera.

### Patient screen

Open `/patient` on the tablet in landscape orientation. Caregivers open settings by pressing and holding the gear for two seconds; camera access starts only when **Start camera** is tapped. The patient uses RIGHT / LEFT to move the highlight, UP to change pages, and BLINK to choose and confirm. UP cancels a confirmation. The message is spoken and displayed after confirmation. Enable **DEV MODE** in caregiver settings to test with ←, →, ↑, and Space without a camera. Tile pictures can be added to `public/tiles`; built-in icons appear when a picture is missing.

### Nurse screen

The DEV-only nurse inbox can be tested with two tabs in the same browser on the same computer. Open `/patient`, hold the settings gear, turn on **DEV MODE**, then open `/nurse` in the second tab and enter the test code `000000`. Confirm a patient tile to see the request appear on the nurse screen. This uses the browser's local BroadcastChannel only; it does not send messages over Wi-Fi. The nurse's active and recent requests are kept in memory and are cleared when `/nurse` is reloaded.

### Ward hub (Wi-Fi)

The laptop running this app is the ward hub. The patient tablet and nurse phones connect to it over the ward's local Wi-Fi. Messages stay on that laptop; this feature does not use a database or cloud service. Keep the laptop awake and connected while the team is using the link.

1. Connect the hub laptop, tablet, and nurse phone to the same trusted ward Wi-Fi network.
2. On the laptop, run `npm run hub`. The first run creates a local self-signed HTTPS certificate.
3. Read the one-time **Tablet setup code** printed in the laptop's server console. It is valid for 30 minutes and can only be used once. Do not share it beyond the caregiver setting up this tablet.
4. Find the laptop's Wi-Fi IP address. On the tablet, open `https://<laptop-ip>:3000/patient`. Open that hub address once in the tablet browser and accept its certificate warning.
5. On the patient screen, hold the settings gear, enter the setup code and bed label in **Nurse link**, then tap **Set up tablet**.
6. In the same settings section tap **Pair a nurse phone**. On the nurse phone, open `https://<laptop-ip>:3000/nurse`, accept the certificate warning for the hub address, enter the 6-digit code, and tap **Connect**.
7. To remove every nurse phone paired to this tablet, use **Unpair all nurse phones** in its caregiver settings. To test two tabs on one computer only, turn on patient **DEV MODE** and open `/nurse?dev=1`.

A self-signed certificate encrypts traffic, but it does not provide a certificate from a public authority. Accept it only on devices you trust and only for the expected laptop address. This setup is intended for a controlled local network; use the hospital's approved device and network procedures.

#### Security design

- The setup code, pairing codes, and session tokens are generated with cryptographic randomness. The setup code is printed only by the hub and each code expires and works once.
- Session cookies are Secure, HttpOnly, SameSite=Strict, scoped to `/api`; the hub keeps only a SHA-256 token hash and expires tablet sessions after 7 days and nurse sessions after 12 hours.
- Every state-changing request checks its same-origin header, JSON content type, and a 2 KB body limit. Pairing attempts are limited per client IP and globally; nurse pairing is limited to five phones per tablet.
- Nurse streams receive messages only from the tablet they paired with. Each message is validated on the hub and again on the nurse phone; the hub replaces the submitted bed label with the tablet's saved bed label and drops duplicate message IDs.
- Messages are rate-limited, API responses are not cached, and logs contain only event summaries, never message text, cookies, or session tokens.
- The tablet sends messages only. It does not accept commands from nurse phones. Hub restart clears in-memory sessions and pairing state; pair the devices again after restart.

### Reusable module

Import `EyeEngine` from `lib/eye-engine.ts`. Subscribe using `on('gesture' | 'status' | 'scores', callback)`; each subscription returns an unsubscribe function. See `lib/types.ts` for payloads and settings. Call `start(videoElement)`, `calibrate()`, `setSettings(partial)`, and `stop()` from browser code only.

### Security test results (ward hub)
`security-tests/hub-attack-test.py` attacks a running hub and checks every protection
(CSRF/origin, content type, body size, forged tokens, role separation, single-use codes,
fake bed/urgent values, unknown tiles, injected fields, replayed and duplicate messages,
message flooding, brute-forcing pairing codes with faked IP addresses, unpairing, and log hygiene).

Run it: `npm run build && npx next start -p 3100`, then in another terminal `python3 security-tests/hub-attack-test.py`.
Last result: **28/28 checks passed**.

Notes:
- Tablet and nurse sessions use separate cookies, so both screens can be tested in one browser.
- The setup code is single-use: restart the hub to set up another tablet.
- `npm run hub` (HTTPS) downloads a local certificate tool on first run, so do that once while online.
