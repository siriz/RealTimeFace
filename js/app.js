// Ties the page together: the three steps, the views, the languages and the clock.
import { Face, SILENCE, DEFAULTS, TRIANGLE_COUNT } from './face.js';
import { Stage } from './stage.js';
import { Sound, Silent } from './sound.js';
import { LANGUAGES, firstLanguage, setLanguage, write } from './lang.js';

const $ = (id) => document.getElementById(id);
const FRAME = 1000 / 60; // the face moves in 60 steps per second, whatever the screen does
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finder = () => import('./find.js'); // with everything it needs about 15 MB, so only when a photo is wanted

const articles = [...document.querySelectorAll('[data-step]')], views = [...document.querySelectorAll('[name=view]')];
const sound = new Sound(), settings = { ...DEFAULTS };
let stage, silent = null, step = 1, task = 0, example = true, homeless = false;

// Words

const languageButtons = Object.entries(LANGUAGES).map(([code, name]) => {
  const button = Object.assign(document.createElement('button'), { type: 'button', textContent: name, lang: code });
  button.addEventListener('click', () => speak(code, true));
  $('languages').append(button);
  return [code, button];
});

async function speak(code, remember) {
  if (sound.playing === 'sample') sound.stop();
  await setLanguage(code, remember);
  for (const [id, button] of languageButtons) button.setAttribute('aria-pressed', id === code);
  document.documentElement.classList.add('ready');
  const said = await fetch(`examples/voice-${code}.json`).then((answer) => answer.json());
  if (document.documentElement.lang === code) silent = new Silent(said);
}
const voice = () => `examples/voice-${document.documentElement.lang}.mp3`;

// Steps

function go(to) {
  step = to;
  const lost = document.activeElement?.closest('.do');
  for (const article of articles) {
    const now = Number(article.dataset.step) === to, button = article.querySelector('h2 button');
    article.classList.toggle('now', now);
    button.setAttribute('aria-expanded', now);
    if (now) button.setAttribute('aria-current', 'step'); else button.removeAttribute('aria-current');
    if (now && lost && !article.contains(lost)) button.focus({ preventScroll: true }); // the part with the focus has just closed
  }
  $('stage').dataset.step = to;
  if (to === 3 && 'raw' in $('stage').dataset) look('face');
}
for (const article of articles) article.querySelector('h2 button').addEventListener('click', () => go(Number(article.dataset.step)));

// Says what is going on, in step 2 and on the photo. part: how much of it is done, 0 to 1, if that is known.
function working(key, part) {
  const known = part !== undefined, bar = $('wait').querySelector('progress');
  $('fit-how').hidden = false;
  $('trouble').hidden = true;
  $('working').hidden = $('wait').hidden = !key;
  if (!key) return;
  for (const place of [$('working'), $('wait')]) {
    write(place.querySelector('span'), key);
    place.querySelector('b').textContent = known ? `${Math.floor(part * 100)}%` : '';
  }
  if (known) bar.value = part; else bar.removeAttribute('value');
  $('wait').querySelector('small').hidden = !known;
}

// Says what is wrong and what helps. again: what the main button does, if not to choose another photo.
function trouble(kind, { values, again, anyway } = {}) {
  working();
  go(2);
  $('fit-how').hidden = true;
  $('trouble').hidden = false;
  write($('trouble').querySelector('b'), kind, values);
  write($('trouble').querySelector('span'), `${kind}.do`);
  write($('retry'), again ? 'fit.retry' : 'fit.another');
  $('retry').onclick = again ?? choose;
  $('retry').classList.toggle('main', kind !== 'many'); // then the next thing to press is a face
  $('anyway').hidden = !anyway;
  $('anyway').onclick = anyway ?? null;
}

// 1 and 2: from a file to a face

function choose() {
  finder().then(({ prepare }) => prepare()).catch(() => {}); // on its way while the photo is being picked; trouble is reported later
  $('photo-file').click();
}
$('choose').addEventListener('click', choose);
$('photo-file').addEventListener('change', ({ target }) => { if (target.files[0]) take(target.files[0]); target.value = ''; });

const painted = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));

async function take(file) {
  const turn = ++task, late = () => turn !== task; // a newer photo wins
  sound.stop();
  $('picks').replaceChildren();
  go(2);
  working('fit.looking');
  try {
    const { open, prepare, faces, measure } = await finder();
    const photo = await open(file);
    if (late()) return;
    stage.showPhoto(photo);
    show('photo');
    $('stage').dataset.raw = ''; // a photo that is not a face yet
    await prepare((part) => { if (!late()) working('fit.loading', part); });
    if (late()) return;
    working('fit.looking');
    await painted();
    const found = await faces(photo), face = found.length > 1 ? await pick(found) : found[0];
    if (late()) return;
    working('fit.building');
    await painted();
    const result = await measure(photo, face);
    if (result.side) await new Promise((anyway) => trouble('sideFace', { anyway }));
    if (late()) return;
    working('fit.building');
    example = false;
    $('stage').classList.remove('example');
    wear(new Face(result.landmarks, result.crop), result.place);
    await stage.reveal(show);
    if (late()) return;
    working();
    if (step === 2) go(3);
    if (homeless) articles[step - 1].querySelector('h2 button').focus({ preventScroll: true });
    homeless = false;
  } catch (problem) {
    if (late()) return;
    if (!problem.kind) console.error(problem);
    trouble(problem.kind ?? 'noFace', problem.kind === 'noFinder' ? { again: () => take(file) } : {});
  }
}

// Several people: every face gets a frame that can be pressed.
function pick(found) {
  trouble('many', { values: { count: found.length } });
  return new Promise((done) => {
    const put = () => $('picks').replaceChildren(...found.map((face, i) => {
      const { x, y, scale } = stage.picture, button = Object.assign(document.createElement('button'), { type: 'button' }), number = document.createElement('span');
      Object.assign(button.style, { left: `${x + face.x * scale}px`, top: `${y + face.y * scale}px`, width: `${face.width * scale}px`, height: `${face.height * scale}px` });
      write(button, 'stage.pick', { number: i + 1 });
      button.setAttribute('aria-label', button.textContent);
      write(button);
      number.textContent = i + 1;
      button.append(number);
      button.addEventListener('click', () => {
        homeless = button.matches(':focus-visible'); // chosen with the keyboard, and the focus goes with the frame
        removeEventListener('resize', put);
        $('picks').replaceChildren();
        done(face);
      });
      return button;
    }));
    put();
    addEventListener('resize', put);
  });
}

function wear(face, place) {
  face.settings = settings;
  stage.setFace(face, place);
  delete $('stage').dataset.raw;
  $('front').hidden = true;
}

// A photo or a sound can also be dropped anywhere on the page.
let over = 0;
const holdsFiles = (e) => e.dataTransfer?.types.includes('Files');
const hold = (by) => { over = Math.max(0, over + by); document.body.classList.toggle('dropping', over > 0); };
addEventListener('dragenter', (e) => { if (holdsFiles(e)) { e.preventDefault(); hold(1); finder().then(({ prepare }) => prepare()).catch(() => {}); } });
addEventListener('dragover', (e) => { if (holdsFiles(e)) e.preventDefault(); });
addEventListener('dragleave', (e) => { if (holdsFiles(e)) hold(-1); });
addEventListener('drop', (e) => {
  if (!holdsFiles(e)) return;
  e.preventDefault();
  hold(-over);
  if (!stage) return;
  const [file] = e.dataTransfer.files;
  if (file?.type.startsWith('audio/')) { go(3); play('file', URL.createObjectURL(file)); } else if (file) take(file);
});

// 3: what the face listens to

const note = (key, bad = false) => { write($('sound-note'), key); $('sound-note').classList.toggle('bad', bad); };

async function play(kind, address) {
  try { await sound.play(kind, address); } catch (error) { console.error(error); go(3); note('noSound.do', true); }
}
const sample = () => (sound.playing === 'sample' ? sound.stop() : play('sample', voice()));
$('sample').addEventListener('click', sample);
$('hear').addEventListener('click', sample);
$('sound').addEventListener('click', () => (sound.playing === 'file' ? sound.stop() : $('sound-file').click()));
$('sound-file').addEventListener('change', ({ target }) => { if (target.files[0]) play('file', URL.createObjectURL(target.files[0])); target.value = ''; });
$('mic').addEventListener('click', async () => {
  if (sound.playing === 'mic') return sound.stop();
  try { await sound.listen(); } catch (error) { console.error(error); note('noMic.do', true); }
});

function label(button, key, kind) {
  const on = sound.playing === kind;
  write(button.querySelector('span') ?? button, on ? 'talk.stop' : key);
  button.setAttribute('aria-pressed', on);
  button.querySelector('use')?.setAttribute('href', on ? '#i-stop' : button.id === 'hear' ? '#i-hear' : '#i-play');
}
// The photo and the points are flat, so whatever makes the face move shows it in 3D.
const inRelief = () => { if (stage.view === 'photo' || stage.view === 'points') look('face'); };

sound.onchange = () => {
  label($('sample'), 'talk.sample', 'sample');
  label($('hear'), 'stage.hear', 'sample');
  label($('mic'), 'talk.mic', 'mic');
  label($('sound'), 'talk.file', 'file');
  note(sound.playing === 'sample' ? 'talk.voice' : 'talk.private');
  if (sound.playing) inRelief();
};

const sliders = [...document.querySelectorAll('[type=range]')];
const showSettings = () => { for (const slider of sliders) slider.value = settings[slider.name]; };
for (const slider of sliders) {
  slider.addEventListener('input', () => { settings[slider.name] = Number(slider.value); tryOut(slider.name); });
  slider.addEventListener('pointerdown', () => { tryOut(slider.name); trying.held = true; });
}
for (const end of ['pointerup', 'pointercancel', 'blur']) addEventListener(end, () => { if (trying.held) tryOut(trying.control); trying.held = false; });
$('reset').addEventListener('click', () => { Object.assign(settings, DEFAULTS); showSettings(); tryOut('smooth'); });
$('reset').closest('details').addEventListener('toggle', ({ target }) => { if (target.open) target.scrollIntoView({ block: 'nearest' }); });

// While a control is moved, what it moves is shown in colour. Without a sound the mouth also exercises that part:
// "ah" opens the jaw, "ee" pulls the corners.
const MOMENT = 420, AH = { loud: 0.22, high: 0.2 }, EE = { loud: 0.07, high: 0.45 };
const EXERCISE = { jaw: [AH, SILENCE], corners: [EE, SILENCE], smooth: [AH, EE] };
const trying = { control: null, held: false, from: 0, until: 0 };
function tryOut(control) {
  if (!stage) return;
  const now = performance.now();
  if (control !== trying.control || !adjusting(now)) trying.from = now;
  Object.assign(trying, { control, until: now + 4 * MOMENT });
  inRelief();
}
const adjusting = (now) => trying.held || now < trying.until;
const exercise = (now) => EXERCISE[trying.control][Math.floor(Math.max(0, now - trying.from) / MOMENT) % 2];
function mark(control) {
  if (stage.mark === control) return;
  stage.mark = control;
  for (const slider of sliders) slider.classList.toggle('moving', slider.name === control);
}

// Views

function show(view) { for (const radio of views) radio.checked = radio.value === view; }
function look(view) {
  show(view);
  $('picks').replaceChildren();
  delete $('stage').dataset.raw;
  stage.setView(view);
  $('front').hidden = !stage.turned;
}
for (const radio of views) radio.addEventListener('change', () => look(radio.value));
$('front').addEventListener('click', () => { stage.front(); $('front').hidden = true; $('stage').focus({ preventScroll: true }); });

// The clock. On a 60 Hz screen this is one step for every picture.

let before = performance.now(), due = 0, awake = 0;
function tick(now) {
  requestAnimationFrame(tick);
  due = Math.min(due + now - before, 5 * FRAME);
  before = now;
  const steps = Math.max(0, Math.round(due / FRAME));
  due -= steps * FRAME;
  const tried = !sound.playing && adjusting(now);
  mark(adjusting(now) ? trying.control : null);
  if (sound.playing || tried) awake = now + 2000; // long enough to close the mouth again
  for (let i = 0; i < steps; i++) {
    const heard = tried ? exercise(now) : example && !sound.playing && !calm ? silent?.now(now) ?? SILENCE : sound.now();
    if (!calm || now < awake) stage.face.step(heard, now);
    if (step === 3) {
      $('jaw-meter').style.transform = `scaleX(${Math.min(1, heard.loud * 4)})`;
      $('corner-meter').style.transform = `scaleX(${Math.min(1, Math.max(0, heard.high - 0.25) * 3)})`;
    }
  }
  stage.draw(now);
}

// The example is measured already, so it moves long before the face finder is needed.
async function start() {
  write($('mesh-tell'), 'view.mesh.tell', { count: TRIANGLE_COUNT });
  sound.onchange();
  showSettings();
  go(1);
  const picture = new Image();
  picture.src = 'examples/face.jpg';
  const [points] = await Promise.all([fetch('examples/face.json').then((answer) => answer.json()), picture.decode(), speak(firstLanguage())]);
  try { stage = new Stage($('stage'), { calm }); } catch (error) {
    console.error(error);
    opened();
    write($('example'), 'no3d.do');
    $('stage').dataset.step = 3; // there is nothing to hear either
    for (const control of document.querySelectorAll('#steps .do :is(button, input), #views input')) control.disabled = true;
    return;
  }
  stage.onturn = () => { $('front').hidden = !stage.turned; };
  wear(new Face(points.map(([x, y, z]) => ({ x, y, z })), picture), { image: picture, x: 0, y: 0, side: picture.naturalWidth });
  stage.setView('face');
  if (!calm) stage.sway = { from: performance.now() };
  requestAnimationFrame(tick);
  opened();
}
function opened() {
  $('wait').hidden = true;
  $('stage').classList.remove('loading');
  for (const part of ['steps', 'views']) $(part).inert = false;
}
start().catch((error) => { console.error(error); $('stage').classList.add('lost'); });
