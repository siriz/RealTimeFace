# RealTimeFace

**English** · [日本語](README.ja.md) · [한국어](README.ko.md)

One photo becomes a 3D face that talks. MediaPipe finds 478 points on the face, 880 triangles join them into a mesh, and the photo is laid over it. The mouth then moves with any sound: an AI voice, a sound file or the microphone.

**[Open RealTimeFace in your browser](https://siriz.github.io/RealTimeFace/)**

![The same face four times: the photo, the points found on it, the mesh between the points, and the finished face turned to the side](docs/steps.jpg)

![The app: three steps on the left, the talking face in the middle, four views on the right](docs/app.jpg)

## Your photo stays in the browser

The photo is opened and measured by code that runs in the page. There is no server that could receive it. The libraries, the model and the font are files of this repository, and the page tells the browser to refuse requests to any other address (`Content-Security-Policy` in `index.html`). Sounds are measured while they play and are neither kept nor sent.

Please use only photos of yourself or of people who have agreed.

## Open it on your computer

The page does not work when the file is opened with a double click, so a small server is included. It needs [Node.js](https://nodejs.org) and nothing else.

```bash
node server.js
# http://localhost:5500/          Japanese or Korean if that is the browser's language, otherwise English
# http://localhost:5500/?lang=ja  Japanese
# http://localhost:5500/?lang=ko  Korean
```

There is no build step, so the folder can also be put on any static host as it is.

## How the mouth moves

- Loud sounds open the jaw.
- High tones widen the mouth.
- Blinks and small movements of the brows are added by themselves.

The app listens to the sound, not to the words, so the lips do not form each letter.

## Files

| Path | What it does |
|---|---|
| `js/find.js` | Finds the face with MediaPipe. It needs about 15 MB, which are loaded only when a photo is chosen, with their progress shown |
| `js/face.js` | Makes the mesh, lays the photo over it and moves it |
| `js/stage.js` | Shows the photo, the points, the mesh and the face in the same place |
| `js/sound.js` | Listens to the voice, the sound file or the microphone |
| `js/app.js` | The three steps, the views and the messages |
| `js/lang.js`, `lang/` | English, Japanese and Korean |

## Example face and voices

The face in `examples/` was made with AI, in Google Gemini (Nano Banana). It is not a real person.

The three voices are AI voices made with [Supertonic 3](https://supertonic3.github.io/), an open-weight text-to-speech model by [Supertone](https://supertone.ai) that speaks 31 languages and runs on your own computer. They are its preset voice F2. The app contains only the recordings, not the model: the [model](https://huggingface.co/Supertone/supertonic-3) and its [code](https://github.com/supertone-inc/supertonic) are separate.

## Licence

The code is under the [MIT License](LICENSE). The following keep their own licences. The texts for everything that is included are in `licenses/`.

| | Used for | Licence |
|---|---|---|
| [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision) 0.10.35 and its Face Landmarker model, Google | Finding the face | Apache 2.0 |
| [Triangles of the face mesh](https://github.com/tensorflow/tfjs-models), Google | Joining the points | Apache 2.0 |
| [three.js](https://github.com/mrdoob/three.js) r160 | 3D | MIT |
| [Hanken Grotesk](https://github.com/marcologous/hanken-grotesk) | Letters | OFL 1.1 |
| [Supertonic 3](https://supertonic3.github.io/), Supertone | Example voices. The model is not included | Model: OpenRAIL-M. Code: MIT |

MediaPipe is kept at 0.10.35 on purpose: from 1.0.0 on, it sends usage statistics to Google.
