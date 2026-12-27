// The place in the middle: the photo, the points found on it, the mesh and the finished face, all in the same spot.
import * as THREE from '../lib/three/three.module.min.js';

const FIELD = 35;                                   // the camera's field of view
const ROOM = { above: 1.35, beside: 1.15 };         // the picture against the face
const SIDEWAYS = Math.PI * 0.42;                    // how far the face may be turned: no further than its own side,
const UPRIGHT = Math.PI / 2, NOD = Math.PI * 0.2;   // and a little up and down
const NEAR = 0.6, FAR = 1.6;                        // zoom
const MESH_LINES = 0.55;                            // opacity
const DIMMED = 0.25, QUIET_LINES = 0.22;             // the skin, and the mesh on it, while a control is moved
const ACCENT = '#6cc5cf';

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

export class Stage {
  // root holds three canvases on top of each other: .photo, .points and .solid
  constructor(root, { calm = false } = {}) {
    this.root = root;
    this.calm = calm; // no movement that nobody asked for
    this.photo = root.querySelector('.photo');
    this.points = root.querySelector('.points');
    this.face = null;
    this.picture = null; // { image, x, y, scale }: what the photo layer shows, and where
    this.view = 'face';
    this.shown = 1;      // how many of the points are drawn, 0 to 1
    this.mix = 1;        // 0 mesh, 1 finished face
    this.mark = null;    // the control that is being moved: what it moves is shown in colour
    this.marked = { control: null, strength: 0 };
    this.turn = { side: 0, tilt: UPRIGHT, zoom: 1 };
    this.aim = { ...this.turn };
    this.sway = null;    // { from, once }: the face turns gently by itself
    this.onturn = () => {};

    this.renderer = new THREE.WebGLRenderer({ canvas: root.querySelector('.solid'), antialias: true, alpha: true });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FIELD, 1, 0.1, 100);
    // Together these show skin that faces the camera about as bright as it is in the photo.
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.92));
    const lamp = new THREE.DirectionalLight(0xffffff, 1.4);
    lamp.position.set(1, 1, 2);
    this.scene.add(lamp);

    new ResizeObserver(() => this.resize()).observe(root);
    this.resize();
    this.#listen();
  }

  resize() {
    const { clientWidth: width, clientHeight: height } = this.root, dots = Math.min(devicePixelRatio || 1, 2);
    if (!width || !height) return;
    Object.assign(this, { width, height, dots });
    for (const canvas of [this.photo, this.points]) { canvas.width = width * dots; canvas.height = height * dots; }
    this.renderer.setPixelRatio(dots);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.#frame();
    if (this.picture) this.#place(this.face && this.picture.image === this.face.place.image ? this.#overFace() : this.#whole(this.picture.image));
    this.draw();
  }

  // place: { image, x, y, side }, the square of the photo that the landmarks were found in
  setFace(face, place) {
    if (this.face) { this.scene.remove(this.face.group); this.face.dispose(); }
    this.face = face;
    face.place = place;
    this.scene.add(face.group);
    this.#frame();
    this.front(true);
    this.#dress();
  }

  setView(view) {
    this.run = {}; // ends a reveal that is still going on
    this.view = view;
    this.root.dataset.view = view;
    if (view === 'photo' || view === 'points') this.front();
    if (this.face) this.#place(this.#overFace());
    this.shown = 1;
    this.#flat();
  }

  // The whole photo, before a face has been found. Resolves to where it lies: { x, y, scale }.
  showPhoto(image) {
    this.run = {};
    this.view = this.root.dataset.view = 'photo';
    this.shown = 0;
    this.#place(this.#whole(image));
    this.#flat();
    return this.picture;
  }

  // Photo, points, mesh, face: once through, so that the fitting can be watched.
  async reveal(onview) {
    const run = this.run = {};
    const glide = (ms, draw) => this.calm ? draw(1) : new Promise((done) => {
      const from = performance.now(), next = () => {
        if (this.run !== run) return done();
        const t = clamp((performance.now() - from) / ms, 0, 1);
        draw(t);
        if (t < 1) requestAnimationFrame(next); else done();
      };
      next();
    });
    const rest = (ms) => new Promise((done) => setTimeout(done, this.calm ? 0 : ms));
    const from = this.picture?.image === this.face.place.image ? { ...this.picture } : this.#overFace(), to = this.#overFace();

    onview('photo');
    this.view = this.root.dataset.view = 'photo';
    await glide(800, (t) => {
      const k = ease(t), blend = (a, b) => a + (b - a) * k;
      this.#place({ image: to.image, x: blend(from.x, to.x), y: blend(from.y, to.y), scale: blend(from.scale, to.scale) });
      this.#flat();
    });
    if (this.run !== run) return;
    onview('points');
    this.view = this.root.dataset.view = 'points';
    await glide(700, (t) => { this.shown = t; this.#flat(); });
    await rest(450);
    if (this.run !== run) return;
    onview('mesh');
    this.view = this.root.dataset.view = 'mesh';
    this.mix = 0;
    if (!this.calm) this.sway = { from: performance.now() + 350, once: true };
    await rest(1300);
    if (this.run !== run) return;
    onview('face');
    this.view = this.root.dataset.view = 'face';
  }

  // Back to looking straight at the face
  front(atOnce = false) {
    Object.assign(this.aim, { side: 0, tilt: UPRIGHT, zoom: 1 });
    this.sway = null;
    if (atOnce) Object.assign(this.turn, this.aim);
  }

  get turned() {
    return !this.sway && (Math.abs(this.aim.side) > 0.02 || Math.abs(this.aim.tilt - UPRIGHT) > 0.02 || Math.abs(this.aim.zoom - 1) > 0.02);
  }

  // Once for every picture on the screen
  draw(now = performance.now()) {
    if (!this.face) return;
    const { aim, turn } = this;
    if (this.sway) {
      const t = (now - this.sway.from) / 1000;
      if (this.sway.once && t > 3.2) this.front();
      else aim.side = t < 0 ? 0 : (this.sway.once ? 0.42 * Math.sin((t / 3.2) * 2 * Math.PI) : 0.16 * Math.sin(t * 0.7));
    }
    for (const key of ['side', 'tilt', 'zoom']) turn[key] += (aim[key] - turn[key]) * 0.16;
    this.mix += ((this.view === 'mesh' ? 0 : 1) - this.mix) * 0.14;
    if (Math.abs(this.mix - Math.round(this.mix)) < 0.004) this.mix = Math.round(this.mix);
    const { marked } = this, shown = this.mark ? 1 : 0;
    if (this.mark) marked.control = this.mark;
    marked.strength = this.calm || Math.abs(shown - marked.strength) < 0.01 ? shown : marked.strength + (shown - marked.strength) * 0.16;
    if (this.view === 'photo' || this.view === 'points') return;
    this.#dress();
    this.#look(turn);
    this.renderer.render(this.scene, this.camera);
  }

  #dress() {
    const { skin, mouth, wire } = this.face, { mix, marked } = this;
    this.face.mark(marked.control, marked.strength, QUIET_LINES * mix);
    skin.material.color.setScalar(1 - (1 - DIMMED) * marked.strength);
    skin.material.opacity = mix;
    skin.visible = mix > 0;
    mouth.visible = mix > 0.6;
    wire.material.opacity = MESH_LINES * (1 - mix);
    wire.visible = mix < 1;
  }

  // The distance from which the whole face fits, with some room around it
  #frame() {
    if (!this.face) return;
    const { box } = this.face, size = box.getSize(new THREE.Vector3()), reach = 2 * Math.tan(THREE.MathUtils.degToRad(FIELD) / 2);
    this.middle = box.getCenter(new THREE.Vector3());
    this.distance = Math.max(size.y / reach * ROOM.above, size.x / reach / this.camera.aspect * ROOM.beside);
    this.camera.near = this.distance / 100;
    this.camera.far = this.distance * 100;
    this.camera.updateProjectionMatrix();
  }

  #look({ side, tilt, zoom }) {
    const { middle: m, camera } = this, far = this.distance * zoom;
    camera.position.set(m.x + far * Math.sin(tilt) * Math.sin(side), m.y + far * Math.cos(tilt), m.z + far * Math.sin(tilt) * Math.cos(side));
    camera.lookAt(m);
    camera.updateMatrixWorld();
  }

  // Where the photo has to lie so that its face covers the face in 3D: the closest fit over all points.
  #overFace() {
    const { face, width, height } = this, { image, x, y, side } = face.place, spot = new THREE.Vector3(), pairs = [];
    this.#look({ side: 0, tilt: UPRIGHT, zoom: 1 });
    for (let i = 0; i < 468; i++) {
      spot.fromArray(face.rest, i * 3).project(this.camera);
      pairs.push([x + face.landmarks[i].x * side, y + face.landmarks[i].y * side, (spot.x + 1) / 2 * width, (1 - spot.y) / 2 * height]);
    }
    const mean = (k) => pairs.reduce((sum, p) => sum + p[k], 0) / pairs.length, m = [0, 1, 2, 3].map(mean);
    let over = 0, under = 0;
    for (const [a, b, c, d] of pairs) {
      over += (a - m[0]) * (c - m[2]) + (b - m[1]) * (d - m[3]);
      under += (a - m[0]) ** 2 + (b - m[1]) ** 2;
    }
    const scale = over / under;
    return { image, x: m[2] - m[0] * scale, y: m[3] - m[1] * scale, scale };
  }

  #whole(image) {
    const scale = Math.min(this.width / image.width, this.height / image.height) * 0.92;
    return { image, x: (this.width - image.width * scale) / 2, y: (this.height - image.height * scale) / 2, scale };
  }

  #place(picture) { this.picture = picture; }

  // The two flat layers: the photo, and the points on it
  #flat() {
    const { image, x, y, scale } = this.picture ?? {}, { dots, width, height } = this;
    const photo = this.photo.getContext('2d'), points = this.points.getContext('2d');
    for (const layer of [photo, points]) { layer.setTransform(dots, 0, 0, dots, 0, 0); layer.clearRect(0, 0, width, height); }
    if (!image) return;
    photo.imageSmoothingQuality = 'high';
    photo.drawImage(image, x, y, image.width * scale, image.height * scale);
    if (!this.face || image !== this.face.place.image || this.view !== 'points') return;
    const { place, landmarks } = this.face, size = clamp(place.side * scale / 520, 0.8, 2) * 1.35;
    const spots = landmarks.map((p) => [x + (place.x + p.x * place.side) * scale, y + (place.y + p.y * place.side) * scale]).sort((a, b) => a[1] - b[1]);
    points.fillStyle = ACCENT;
    for (const [px, py] of spots.slice(0, Math.round(spots.length * this.shown))) {
      points.beginPath();
      points.arc(px, py, size, 0, 7);
      points.fill();
    }
  }

  // Drag, pinch, wheel and arrow keys turn the face and bring it closer.
  #listen() {
    const { root, aim } = this, fingers = new Map();
    const move = (side, tilt) => {
      if (this.view === 'photo' || this.view === 'points') return;
      this.sway = null;
      aim.side = clamp(aim.side + side, -SIDEWAYS, SIDEWAYS);
      aim.tilt = clamp(aim.tilt + tilt, UPRIGHT - NOD, UPRIGHT + NOD);
      this.onturn();
    };
    const zoom = (by) => {
      if (this.view === 'photo' || this.view === 'points') return;
      this.sway = null;
      aim.zoom = clamp(aim.zoom * by, NEAR, FAR);
      this.onturn();
    };
    const gap = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    root.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || e.button) return;
      root.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    root.addEventListener('pointermove', (e) => {
      const was = fingers.get(e.pointerId);
      if (!was) return;
      const before = fingers.size === 2 ? gap() : 0;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 2) zoom(before / Math.max(1, gap()));
      else move(-(e.clientX - was.x) * 2 * Math.PI / this.height, -(e.clientY - was.y) * 2 * Math.PI / this.height);
    });
    for (const end of ['pointerup', 'pointercancel']) root.addEventListener(end, (e) => fingers.delete(e.pointerId));
    root.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.001)); }, { passive: false });
    root.addEventListener('keydown', (e) => {
      if (e.target !== root) return;
      const act = {
        ArrowLeft: () => move(0.12, 0), ArrowRight: () => move(-0.12, 0), ArrowUp: () => move(0, 0.08), ArrowDown: () => move(0, -0.08),
        '+': () => zoom(0.9), '=': () => zoom(0.9), '-': () => zoom(1.1), 0: () => { this.front(); this.onturn(); },
      }[e.key];
      if (act) { e.preventDefault(); act(); }
    });
  }
}
