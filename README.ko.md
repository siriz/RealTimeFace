# RealTimeFace

[English](README.md) · [日本語](README.ja.md) · **한국어**

사진 한 장이 말하는 3D 얼굴이 됩니다. MediaPipe로 얼굴에서 점 478개를 찾고, 삼각형 880개로 이어 메시를 만든 뒤 그 위에 사진을 입힙니다. 입은 AI 목소리, 소리 파일, 마이크에서 나는 소리에 맞춰 움직입니다.

**[브라우저에서 RealTimeFace 열기](https://siriz.github.io/RealTimeFace/)**

![같은 얼굴의 네 단계: 사진, 얼굴에서 찾은 점, 점을 이은 메시, 옆으로 돌린 완성된 얼굴](docs/steps.jpg)

![앱 화면: 왼쪽에 세 단계, 가운데에 말하는 얼굴, 오른쪽에 네 가지 보기](docs/app.jpg)

## 사진은 브라우저 안에서만 처리됩니다

사진을 열고 얼굴을 찾는 일은 모두 페이지 안에서 합니다. 사진을 받는 서버가 없습니다. 라이브러리와 모델, 글꼴도 이 저장소에 있는 파일을 쓰고, 다른 주소로 가는 요청은 브라우저가 막도록 해 두었습니다(`index.html`의 `Content-Security-Policy`). 소리는 재생되는 동안 크기와 높낮이만 재고, 저장하거나 보내지 않습니다.

본인이나 허락받은 사람의 사진만 써 주세요.

## 내 컴퓨터에서 열기

`index.html`을 더블클릭해서 열면 동작하지 않으므로 작은 서버를 함께 넣었습니다. [Node.js](https://nodejs.org)만 있으면 됩니다.

```bash
node server.js
# http://localhost:5500/          브라우저 언어가 일본어나 한국어면 그 언어, 아니면 영어
# http://localhost:5500/?lang=ja  일본어
# http://localhost:5500/?lang=ko  한국어
```

빌드 과정이 없어서, 폴더를 그대로 정적 호스팅에 올려도 됩니다.

## 입이 움직이는 방식

- 소리가 크면 턱이 열립니다.
- 소리가 높으면 입이 넓어집니다.
- 눈 깜빡임과 눈썹의 작은 움직임은 저절로 더해집니다.

말의 내용이 아니라 소리를 듣기 때문에, 글자마다 입 모양이 맞지는 않습니다.

## 파일

| 경로 | 하는 일 |
|---|---|
| `js/find.js` | MediaPipe로 얼굴 찾기. 필요한 파일 약 15MB는 사진을 고를 때만 받고, 진행 정도를 보여 줍니다 |
| `js/face.js` | 메시를 만들고, 사진을 입히고, 움직이기 |
| `js/stage.js` | 사진, 점, 메시, 얼굴을 같은 자리에 보여 주기 |
| `js/sound.js` | 목소리, 소리 파일, 마이크의 소리 듣기 |
| `js/app.js` | 세 단계, 보기, 안내 문구 |
| `js/lang.js`, `lang/` | 영어, 일본어, 한국어 |

## 예제 얼굴과 목소리

`examples/`의 얼굴은 Google Gemini(Nano Banana)로 만든 AI 얼굴이고, 실제 사람이 아닙니다.

목소리 세 개는 [Supertonic 3](https://supertonic3.github.io/)로 만든 AI 목소리입니다. Supertonic 3는 [Supertone](https://supertone.ai)이 공개한 음성 합성 모델로, 31개 언어를 말하고 내 컴퓨터에서 돌릴 수 있습니다. 기본으로 제공되는 목소리 F2를 썼습니다. 앱에는 만들어 둔 소리만 들어 있고 모델은 들어 있지 않습니다. [모델](https://huggingface.co/Supertone/supertonic-3)과 [코드](https://github.com/supertone-inc/supertonic)는 따로 공개되어 있습니다.

## 라이선스

코드는 [MIT 라이선스](LICENSE)입니다. 아래 자료는 각자의 라이선스를 따릅니다. 함께 넣은 것의 전문은 `licenses/`에 있습니다.

| | 쓰는 곳 | 라이선스 |
|---|---|---|
| [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision) 0.10.35와 Face Landmarker 모델, Google | 얼굴 찾기 | Apache 2.0 |
| [얼굴 메시의 삼각형 목록](https://github.com/tensorflow/tfjs-models), Google | 점 잇기 | Apache 2.0 |
| [three.js](https://github.com/mrdoob/three.js) r160 | 3D | MIT |
| [Hanken Grotesk](https://github.com/marcologous/hanken-grotesk) | 글꼴 | OFL 1.1 |
| [Supertonic 3](https://supertonic3.github.io/), Supertone | 예제 목소리. 모델은 들어 있지 않음 | 모델 OpenRAIL-M, 코드 MIT |

MediaPipe는 일부러 0.10.35를 씁니다. 1.0.0부터는 사용 통계를 Google로 보내기 때문입니다.
