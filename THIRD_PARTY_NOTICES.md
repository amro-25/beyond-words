# Third-party notices

This repository bundles the following third-party files so the app runs without loading anything from a CDN.

| Component | Location | Source | License |
| :-- | :-- | :-- | :-- |
| MediaPipe Tasks Vision WASM runtime (`@mediapipe/tasks-vision` 1.3.0) | `public/mediapipe/wasm/` | [google-ai-edge/mediapipe](https://github.com/google-ai-edge/mediapipe) | Apache License 2.0 |
| MediaPipe Face Landmarker model (float16) | `public/models/face_landmarker.task` | [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) | See the model card linked from the source page |

Other dependencies are installed from npm and listed in `package.json`.
