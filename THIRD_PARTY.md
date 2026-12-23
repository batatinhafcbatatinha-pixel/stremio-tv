# Third-party parts of the TV's own media tools

Used by the seek scenes, X-Ray and the subtitle timing made on the TV.

| Part | What for | License |
|---|---|---|
| [mediabunny](https://github.com/Vanilagy/mediabunny) 1.66.8 | reads the film's file | MPL-2.0 |
| [@mediabunny/ac3](https://github.com/Vanilagy/mediabunny) 1.66.8 | Dolby AC-3 and E-AC-3 sound (contains FFmpeg code, LGPL-2.1) | MPL-2.0 |
| [libheif-js](https://github.com/catdad-experiments/libheif-js) 1.23.7 | HEVC keyframes (libheif and libde265) | LGPL-3.0 |
| [FFmpeg](https://github.com/FFmpeg/FFmpeg) 7.1 | the code tables in `src/frames/xvid.js`, `divx3.js` and `mpeg2.js` | LGPL-2.1 |
| [onnxruntime-web](https://github.com/microsoft/onnxruntime) 1.31.1 | runs the face models | MIT |
| [Silero VAD](https://github.com/snakers4/silero-vad) v6 | where people speak (`src/voice/silero-v6.f16`, made by `scripts/voice-model.py`) | MIT |
| [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) 2023mar | finds faces (`src/faces/yunet.onnx`) | MIT |
| [SFace](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface) 2021dec | tells faces apart (`src/faces/sface.pack`, made by `scripts/pack-model.py`) | Apache-2.0 |

libheif is not bundled with the app's code: it is the unchanged file
`scripts/libheif.js` of the package, which can be replaced by another build
of the same library.
