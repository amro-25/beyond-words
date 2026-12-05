# CareLink — Beyond Words hardware concept

A bed-mounted, non-wearable assistive communication device concept created with Hi3D for the Malaysia AI Hackathon 2026. CareLink is the hardware concept; Beyond Words is the team software project (proposed naming).

## Assets
- `models/CareLink_Web.glb`: optimized textured model (200,000 triangles, 12.39 MB; 4K color, 2K normal and metallic/roughness maps).
- `renders/concept.png`, `hero.png`, `hospital.png`, `exploded.png`, `workflow.png`: AI-generated concept illustrations.
- `viewer.html`: optional stand-alone browser viewer.

Binary files are to be added from the hardware asset package. Do not change the shared vocabulary or WebSocket event contract.

## View locally
From the repository root run `python -m http.server 8000` and open http://localhost:8000/hardware/viewer.html. The viewer requires Internet access to load model-viewer from its CDN. If the model has not yet been copied into the models folder, select a local GLB in the viewer.

## Integration
The hardware model is a visual concept, not a runtime input device. The existing webcam tracker, GUI, switch and AI continue to use the existing WebSocket hub and shared vocabulary. The four example tiles on the hardware render are illustrative and do not redefine the six shared vocabulary items. A working patient GUI must use the agreed vocabulary and confirmation logic.

## Limitations
Generated single fused mesh, no actual articulated or removable parts. Scale derived from the proposed 215 mm display width, not a physical measurement. The exploded and hospital images are concept illustrations, not verified model renders or clinical evidence. Bed attachment, load capacity, electrical safety, cleaning, clinical usability and eye-tracking performance are unvalidated. The system must supplement existing nurse-call systems.