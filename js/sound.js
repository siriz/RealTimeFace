// What the face listens to: a sample voice, a sound file or the microphone.
// The sound is measured as it passes and is neither kept nor sent.
import { SILENCE } from './face.js';

const WINDOW = 2048;  // samples per look at the sound
const HIGH_FROM = 0.35; // "high tones" are everything above this part of the spectrum

// How loud a moment is (0 to 1), and how much of it are high tones (0 to 1).
export function measure(wave, tones) {
  let power = 0, high = 0, all = 0;
  for (const value of wave) power += ((value - 128) / 128) ** 2;
  const from = Math.floor(tones.length * HIGH_FROM);
  for (let i = 0; i < tones.length; i++) { all += tones[i]; if (i >= from) high += tones[i]; }
  return { loud: Math.sqrt(power / wave.length), high: all ? high / all : 0 };
}

export class Sound {
  playing = null; // 'sample', 'file' or 'mic'
  onchange = () => {};
  #context; #ear; #wave; #tones; #stop = null; #turn = 0;

  now() {
    if (!this.playing) return SILENCE;
    this.#ear.getByteTimeDomainData(this.#wave);
    this.#ear.getByteFrequencyData(this.#tones);
    return measure(this.#wave, this.#tones);
  }

  // Only after a click or a key press: browsers keep sound off until then.
  async #wake() {
    if (!this.#context) {
      this.#context = new (window.AudioContext || window.webkitAudioContext)();
      this.#ear = this.#context.createAnalyser();
      this.#ear.fftSize = WINDOW;
      this.#ear.smoothingTimeConstant = 0.6;
      this.#wave = new Uint8Array(WINDOW);
      this.#tones = new Uint8Array(this.#ear.frequencyBinCount);
    }
    if (this.#context.state !== 'running') await this.#context.resume();
  }

  // address: of a sound file, or an object URL of one
  async play(kind, address) {
    this.stop();
    const turn = ++this.#turn, player = new Audio(address);
    await this.#wake();
    const source = this.#context.createMediaElementSource(player);
    source.connect(this.#ear);
    source.connect(this.#context.destination);
    const end = () => { player.pause(); source.disconnect(); };
    await player.play().catch((error) => { end(); throw error; });
    if (turn !== this.#turn) return end(); // something else was started in the meantime
    player.addEventListener('ended', () => { if (turn === this.#turn) this.stop(); });
    this.#stop = end;
    this.#set(kind);
  }

  async listen() {
    this.stop();
    const turn = ++this.#turn;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    await this.#wake();
    const source = this.#context.createMediaStreamSource(stream); // measured, but not played back
    const end = () => { for (const track of stream.getTracks()) track.stop(); source.disconnect(); };
    if (turn !== this.#turn) return end();
    source.connect(this.#ear);
    this.#stop = end;
    this.#set('mic');
  }

  stop() {
    this.#turn++;
    this.#stop?.();
    this.#stop = null;
    if (this.playing) this.#set(null);
  }

  #set(kind) { this.playing = kind; this.onchange(kind); }
}

// The sample voice without sound: its measurements, 60 per second, over and over with a pause.
export class Silent {
  constructor({ loud, high }, pause = 1.6) { Object.assign(this, { loud, high, length: loud.length / 60 + pause, from: null }); }
  now(ms) {
    this.from ??= ms + 600;
    const i = Math.floor((((ms - this.from) / 1000) % this.length) * 60);
    return i >= 0 && i < this.loud.length ? { loud: this.loud[i], high: this.high[i] } : SILENCE;
  }
}
