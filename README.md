# beyond-words

AI-powered assistive communication system (eye tracking + adaptive switch, Hi3D 3D vocabulary) — ATOX × TAMAPUSC Malaysia AI Hackathon 2026.

People with speech disabilities and limited motor abilities select a 3D object (water, food, pain, help, rest, comfortable) by **eye tracking** or a **switch**, confirm it, and the system shows and speaks the message in English or Bahasa Malaysia.

## Start here

1. Read **[INTEGRATION.md](INTEGRATION.md)**: how every module connects (events, who owns what, coordinates, calibration).
2. Run the hub and mocks:

```bash
pip install -r requirements.txt
python integration/hub.py        # message hub on ws://localhost:8765
python integration/monitor.py    # see all messages
python integration/mock_gaze.py  # fake eye tracker
python integration/mock_switch.py
```

3. Build your module in its own folder (`gui/`, `eyetracking/`, `switch/`, `ai/`) on a `feat/<module>` branch.
