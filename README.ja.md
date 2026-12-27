# RealTimeFace

[English](README.md) · **日本語** · [한국어](README.ko.md)

写真1枚が、話す3Dの顔になります。MediaPipeで顔から478個の点を見つけ、880個の三角形でつないでメッシュにし、その上に写真を貼ります。口は、AI音声、音声ファイル、マイクの音に合わせて動きます。

**[ブラウザで RealTimeFace を開く](https://siriz.github.io/RealTimeFace/)**

![同じ顔の4つの段階: 写真、顔から見つけた点、点をつないだメッシュ、横に回した完成した顔](docs/steps.jpg)

![アプリの画面: 左に3つのステップ、中央に話す顔、右に4つの表示](docs/app.jpg)

## 写真はブラウザの中だけで処理されます

写真を開くのも、顔を見つけるのも、すべてページの中で行います。写真を受け取るサーバーはありません。ライブラリ、モデル、フォントもこのリポジトリのファイルを使い、ほかのアドレスへの通信はブラウザが止めるようにしてあります（`index.html` の `Content-Security-Policy`）。音は再生中に大きさと高さを測るだけで、保存も送信もしません。

ご本人か、許可を得た方の写真だけをお使いください。

## 自分のパソコンで開く

`index.html` をダブルクリックで開いても動かないため、小さなサーバーを入れてあります。必要なのは [Node.js](https://nodejs.org) だけです。

```bash
node server.js
# http://localhost:5500/          ブラウザの言語が日本語か韓国語ならその言語、それ以外は英語
# http://localhost:5500/?lang=ja  日本語
# http://localhost:5500/?lang=ko  韓国語
```

ビルドは不要なので、フォルダーをそのまま静的ホスティングに置いても動きます。

## 口の動き方

- 大きい音で、あごが開きます。
- 高い音で、口が横に広がります。
- まばたきと眉の小さな動きは、自動で加わります。

言葉ではなく音を聞いているので、一文字ごとの口の形にはなりません。

## ファイル

| パス | 内容 |
|---|---|
| `js/find.js` | MediaPipeで顔を見つける。必要なファイル約15MBは写真を選ぶときだけ読み込み、進み具合を表示します |
| `js/face.js` | メッシュを作り、写真を貼り、動かす |
| `js/stage.js` | 写真、点、メッシュ、顔を同じ場所に表示する |
| `js/sound.js` | AI音声、音声ファイル、マイクの音を聞く |
| `js/app.js` | 3つのステップ、表示の切り替え、案内 |
| `js/lang.js`, `lang/` | 英語、日本語、韓国語 |

## サンプルの顔と声

`examples/` の顔は、Google Gemini（Nano Banana）で作ったAIの顔で、実在の人物ではありません。

3つの声は、[Supertonic 3](https://supertonic3.github.io/) で作ったAI音声です。Supertonic 3 は [Supertone](https://supertone.ai) が公開している音声合成モデルで、31の言語を話し、自分のパソコンで動きます。用意されている声のうち F2 を使いました。アプリに入っているのは作った音声だけで、モデルは含まれていません。[モデル](https://huggingface.co/Supertone/supertonic-3) と [コード](https://github.com/supertone-inc/supertonic) は別に公開されています。

## ライセンス

コードは [MITライセンス](LICENSE) です。次のものはそれぞれのライセンスに従います。同梱しているものの全文は `licenses/` にあります。

| | 使いみち | ライセンス |
|---|---|---|
| [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision) 0.10.35 と Face Landmarker モデル、Google | 顔を見つける | Apache 2.0 |
| [顔のメッシュの三角形リスト](https://github.com/tensorflow/tfjs-models)、Google | 点をつなぐ | Apache 2.0 |
| [three.js](https://github.com/mrdoob/three.js) r160 | 3D | MIT |
| [Hanken Grotesk](https://github.com/marcologous/hanken-grotesk) | フォント | OFL 1.1 |
| [Supertonic 3](https://supertonic3.github.io/)、Supertone | サンプルの声。モデルは含まれていません | モデル OpenRAIL-M、コード MIT |

MediaPipeは、あえて 0.10.35 のままにしています。1.0.0 からは利用統計をGoogleに送るためです。
