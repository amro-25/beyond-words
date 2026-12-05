# Integration contract — Beyond Words

This file is the agreement between the modules. If every module follows it, the
eye-tracking glasses, the GUI, the switch, and the AI can be built separately and
connected at the end without rewrites.

**Rule: nobody changes an event name or field without a pull request that edits
this file and is seen by the whole team.**

---

## 1. How modules connect

All modules talk through one small **hub** (`integration/hub.py`) using
**WebSocket + JSON**. WebSocket works from every likely stack:

| Module stack | How it connects |
|---|---|
| Browser GUI (HTML/JS, React…) | built-in `WebSocket` |
| Python (OpenCV/MediaPipe tracker, PyQt/Tkinter GUI, AI) | `websockets` package |
| Unity / C# | any WebSocket client library |

```
 Glasses eye tracker ─┐                      ┌─ GUI (board, dwell, scanning,
 (or webcam tracker)  │                      │       confirmation, TTS)
 Switch / keyboard ───┼──►  HUB  ws://localhost:8765  ◄──┼─ AI personalisation
 Calibration          │   (broadcasts + logs)     │
                      └──────────────────────────┴─ Caregiver view
```

Connect to `ws://localhost:8765/<module-name>`, e.g. `ws://localhost:8765/gui`.
The hub sends every message to every **other** client. Ignore types you don't need.
The hub writes all non-gaze messages to `logs/session-*.jsonl` — this is your test
evidence for Objective 4 (timings, selections, errors), so don't delete it.

## 2. Who owns what (the most important decision)

| Owner | Does | Does NOT |
|---|---|---|
| **Eye tracker (glasses or webcam)** | Turns eye images into a screen point. Owns its calibration maths. | Decide what was selected. |
| **Switch** | Reports presses. | Scan or highlight. |
| **GUI** | Owns the layout, hit-testing, dwell timer, scanning, confirmation, pause, speech output. **All selection logic lives here.** | Process camera frames. |
| **AI** | Learns from confirmed selections; publishes suggestions and scan speed. | Select or speak anything itself. |

Why: both input methods then share one confirmation path, and swapping
webcam ↔ glasses changes **nothing** in the GUI.

## 3. Coordinates

- `x`, `y` are **normalised 0–1** relative to the GUI window, origin **top-left**.
- The GUI runs **full-screen** on the calibrated display, so window = screen.
- The tracker converts eye position → screen point using calibration (§5).

## 4. Message format

Every message:

```json
{ "type": "gaze.sample", "v": 1, "ts": 1733380000123, "source": "glasses", ... }
```

`type` is required. The hub fills `v` (version, currently 1), `ts` (ms since epoch)
and `source` (your module name) if you leave them out.

### Events

| Type | Sent by | Fields | Meaning |
|---|---|---|---|
| `gaze.sample` | tracker | `x`, `y`, `conf` (0–1), `valid` (bool) | One gaze point, ~30 Hz. `valid:false` when eyes not found / blink. |
| `gaze.status` | tracker | `state`: `tracking`\|`lost`\|`calibrating`, `detail` | Tracker health. GUI shows a warning on `lost`. |
| `switch.press` | switch | `switch_id` (e.g. `"main"`) | One activation. |
| `board.layout` | GUI | `targets`: `[{id, x, y, w, h}]` (normalised) | Sent on start and whenever the layout changes. |
| `selection.candidate` | GUI | `target_id`, `method`: `gaze`\|`switch` | Dwell finished / switch pressed — waiting for confirmation. |
| `selection.confirmed` | GUI | `target_id`, `method`, `lang`: `en`\|`ms`, `text`, `duration_ms` | Message is final; GUI shows and speaks it. `duration_ms` = time from start of attempt to confirmation. |
| `selection.cancelled` | GUI | `target_id`, `method`, `reason` | Candidate rejected or timed out (counts as a false/accidental selection in testing). |
| `system.mode` | GUI | `mode`: `active`\|`paused` | Paused = no selections (prevents accidental selections while resting). |
| `ai.suggestions` | AI | `target_ids` (ranked list), `reason` | GUI may show these in a suggestion row. Never auto-selects. |
| `ai.scan_config` | AI | `interval_ms` | Suggested scanning speed. GUI applies within limits set in the profile. |
| `caregiver.ack` | caregiver view | `selection_ts` | Caregiver acknowledged the message with that `ts`. |
| `hub.presence` | hub | `clients` (names) | Who is connected. |
| `hub.error` | hub | `error` | Your message was not valid JSON / had no `type`. |

### Calibration handshake (GUI shows dots, tracker learns the mapping)

```
GUI     → calibration.start        { "points": 9 }
GUI     → calibration.point        { "index": 0, "x": 0.1, "y": 0.1 }   (dot is on screen)
tracker → calibration.point_done   { "index": 0, "samples": 30 }
          ...repeat for each point...
GUI     → calibration.end          {}
tracker → calibration.result       { "ok": true, "error": 0.04 }       (mean error, normalised)
tracker → calibration.request      { "reason": "drift" }              (tracker asks GUI to recalibrate)
```

## 5. Notes for the glasses tracker

A camera on glasses sees the eye **relative to the head**, not the screen. The
calibrated mapping holds only while the head stays still relative to the screen.
If the patient moves or the glasses slip, accuracy drops — send
`calibration.request` when you detect drift (e.g. high error on a validation dot).
Future option: markers on the screen corners + a forward-facing camera.

## 6. Shared vocabulary

`shared/vocab.json` is the single list of communication objects (id, English,
Bahasa Malaysia, 3D asset, 2D asset). Every module uses the **ids** from this file.
Hi3D-generated models go in `assets/hi3d/<id>.glb`; 2D versions in
`assets/2d/<id>.png`. BM text needs checking by a native speaker.

## 7. Repository layout and Git workflow

```
INTEGRATION.md        ← this contract
integration/          ← hub + mock modules (shared, keep working)
shared/vocab.json     ← vocabulary
gui/                  ← GUI team
eyetracking/          ← glasses / webcam tracker team
switch/               ← switch input (keyboard key for now)
ai/                   ← personalisation
assets/hi3d/  assets/2d/
logs/                 ← test logs (commit the ones used as evidence)
```

- One folder per module; work on a branch `feat/<module>`; merge to `main` by PR.
- `main` must always run: `python integration/hub.py` + your module.
- Contract changes: PR that edits this file and bumps `v` if a field changes meaning.

## 8. Develop without waiting for each other

```bash
pip install -r requirements.txt
python integration/hub.py              # terminal 1
python integration/monitor.py          # terminal 2: prints every message
python integration/mock_gaze.py        # pretends to be the eye tracker
python integration/mock_switch.py      # press Enter = switch press
```

- GUI team: build against `mock_gaze.py` / `mock_switch.py`.
- Glasses team: connect, send `gaze.sample`, check it in `monitor.py`.
- AI team: send fake `selection.confirmed` messages and watch your output.

### Minimal client — JavaScript (GUI)

```js
const ws = new WebSocket("ws://localhost:8765/gui");
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.type === "gaze.sample" && m.valid) handleGaze(m.x, m.y);
  if (m.type === "switch.press") handleSwitch();
};
const send = (type, fields = {}) => ws.send(JSON.stringify({ type, ...fields }));
// send("selection.confirmed", { target_id: "water", method: "gaze", lang: "en", text: "I am thirsty.", duration_ms: 2400 });
```

### Minimal client — Python (tracker)

```python
import asyncio, json
from websockets.asyncio.client import connect

async def main():
    async with connect("ws://localhost:8765/glasses") as ws:
        while True:
            x, y, ok = get_gaze_point()          # your tracker
            await ws.send(json.dumps({"type": "gaze.sample", "x": x, "y": y,
                                      "conf": 0.9, "valid": ok}))
            await asyncio.sleep(1 / 30)

asyncio.run(main())
```

## 9. Integration checkpoints (suggested)

| When | Check |
|---|---|
| Sat 15:30 | Everyone runs the hub + monitor on their laptop. |
| Sat 18:00 | GUI works end-to-end with mock gaze + mock switch. |
| Sat 21:00 | Real glasses/webcam tracker drives the GUI. AI reads `selection.confirmed`. |
| Sun 09:00 | Feature freeze. Only fixes and testing from here. |
| Sun 11:00 | Submission ready (demo + slides + logs). |
