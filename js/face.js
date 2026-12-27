// The face: a mesh made from the landmarks of one photo, and how it moves with sound.
// step() is one frame at 60 frames per second. Loudness opens the jaw, the share of high tones pulls the
// corners of the mouth, and blinks and brows are added so that the face never stands still.
import * as THREE from '../lib/three/three.module.min.js';
import { TRIANGULATION } from '../lib/triangulation.js';

// Landmark numbers of MediaPipe's face mesh. "Left" and "right" are as seen in the picture.
const NOSE = 1, CHIN = 152, LIP_TOP = 13, EYE_LEFT = 33, EYE_RIGHT = 263, MOUTH_LEFT = 61, MOUTH_RIGHT = 291;
const UPPER_INNER = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308];
const LOWER_INNER = [95, 88, 178, 87, 14, 317, 402, 318, 324];
const INNER_LIP = [...UPPER_INNER, 324, 318, 402, 317, 14, 87, 178, 88, 95]; // once around the opening
const UPPER_LIP = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, ...UPPER_INNER];
const LOWER_LIP = [146, 91, 181, 84, 17, 314, 405, 321, 375, ...LOWER_INNER];
const MOUTH_CORNERS = [61, 291, 78, 308];
const EYES = [
  { upper: [384, 385, 386, 387, 388, 398, 466], lower: [380, 381, 382, 373, 374, 390, 249] },
  { upper: [157, 158, 159, 160, 161, 173, 246], lower: [153, 154, 155, 144, 145, 163, 7] },
];
const BROWS = [276, 283, 282, 295, 285, 300, 293, 334, 296, 46, 53, 52, 65, 55, 70, 63, 105, 66];
const CHEEKS = [...new Set([330, 266, 425, 411, 352, 346, 347, 280, 50, 101, 36, 205, 187, 123, 117, 118])];
const OUTLINE = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377,
  152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
];

const JAW_ANGLE = 0.45;       // radians, wide open
const CORNER_REACH = 0.06;    // how far the corners of the mouth move outwards
const THIN_LIP = 0.1;         // lips thinner than this, against the width of the mouth, are tucked in more
const FADE = 0.2;             // the outermost part of the face fades out over this distance; the eyes are 2 apart
const PULL_IN = 0.07, PULL_FALL = 10; // on the outline the photo is taken from 7% further inside, so that no ear or background shows

// jaw: how wide the loudest sound opens it. corners: how many times CORNER_REACH they go. smooth: how much of the last frame stays.
export const DEFAULTS = { jaw: 0.2, corners: 1, smooth: 0.57 };
export const SILENCE = { loud: 0, high: 0 };
const FULL = { jaw: 0.44, corners: 3 }; // as far as the controls let them go when it is loud, or high

// Laid over the skin while a control is moved: the mesh in white, and what that control moves in the accent colour.
const MARKED = `attribute float heat; varying float vHeat;
void main() { vHeat = heat; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z -= 0.0002 * gl_Position.w; }`;
const ACCENT = 'vec3(0.424, 0.773, 0.812)';
const LINES_LOOK = `uniform float strength, quiet; varying float vHeat;
void main() { gl_FragColor = vec4(mix(vec3(0.957, 0.957, 0.949), ${ACCENT}, smoothstep(0.02, 0.3, vHeat)), strength * mix(quiet, 1.0, vHeat)); }`;
const AREA_LOOK = `uniform float strength; varying float vHeat;
void main() { gl_FragColor = vec4(${ACCENT}, strength * vHeat * 0.5); }`;

const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const ease = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };
const mean = (list, value) => { let sum = 0; for (const i of list) sum += value(i); return sum / list.length; };

// The distance of point i from the line between points a and b
function distance(at, i, a, b) {
  let along = 0, length = 0, off = 0;
  for (let k = 0; k < 3; k++) {
    const line = at[b * 3 + k] - at[a * 3 + k];
    along += (at[i * 3 + k] - at[a * 3 + k]) * line;
    length += line * line;
  }
  const t = clamp(along / (length || 1));
  for (let k = 0; k < 3; k++) off += (at[i * 3 + k] - at[a * 3 + k] - (at[b * 3 + k] - at[a * 3 + k]) * t) ** 2;
  return Math.sqrt(off);
}

export const TRIANGLE_COUNT = TRIANGULATION.length / 3; // the opening between the lips has none

// Every line of the mesh once, however many triangles share it.
const LINES = [];
{
  const seen = new Set();
  for (let i = 0; i < TRIANGULATION.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = TRIANGULATION[i + k], b = TRIANGULATION[i + (k + 1) % 3], key = Math.min(a, b) * 1000 + Math.max(a, b);
    if (!seen.has(key)) { seen.add(key); LINES.push(a, b); }
  }
}

export class Face {
  // landmarks: [{ x, y, z }], 0 to 1 within a square photo. photo: that photo, as a canvas or image.
  constructor(landmarks, photo) {
    this.landmarks = landmarks;
    this.photo = photo;
    this.settings = { ...DEFAULTS };
    this.jaw = this.corners = this.blink = this.brow = this.wide = 0;
    this.motion = { blinkAt: 0, blinking: 0, browAt: 0, browing: 0, browHeight: 1, browBase: 0, browLift: 0 };
    this.#shape();
    this.#weigh();
    this.#dress();
  }

  // Landmarks become points in space, scaled so that the eyes are always equally far apart.
  #shape() {
    const { landmarks } = this, count = landmarks.length;
    const a = landmarks[EYE_LEFT], b = landmarks[EYE_RIGHT], nose = landmarks[NOSE];
    const scale = 2 / (Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2) || 0.3);
    const rest = new Float32Array(count * 3), uv = new Float32Array(count * 2);
    landmarks.forEach((p, i) => {
      rest[i * 3] = (p.x - nose.x) * scale;
      rest[i * 3 + 1] = -(p.y - nose.y) * scale;
      rest[i * 3 + 2] = -p.z * scale;
    });
    this.count = count;
    this.rest = rest;

    // How far each point is from the outline: as seen in the photo, and through space
    const inPhoto = new Float32Array(count), rim = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      inPhoto[i] = Math.sqrt(Math.min(...OUTLINE.map((o) => (rest[i * 3] - rest[o * 3]) ** 2 + (rest[i * 3 + 1] - rest[o * 3 + 1]) ** 2)));
      rim[i] = Math.min(...OUTLINE.map((o, k) => distance(rest, i, o, OUTLINE[(k + 1) % OUTLINE.length])));
    }
    const furthest = Math.max(...inPhoto) || 1;
    const middle = { x: mean(OUTLINE, (i) => landmarks[i].x), y: mean(OUTLINE, (i) => landmarks[i].y) };
    landmarks.forEach((p, i) => {
      const pull = PULL_IN * (1 - inPhoto[i] / furthest) ** PULL_FALL;
      uv[i * 2] = p.x + (middle.x - p.x) * pull;
      uv[i * 2 + 1] = p.y + (middle.y - p.y) * pull;
    });
    this.points = new THREE.BufferAttribute(rest.slice(), 3).setUsage(THREE.DynamicDrawUsage);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', this.points);
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geometry.setAttribute('rim', new THREE.BufferAttribute(rim, 1));
    this.geometry.setIndex(TRIANGULATION);
    this.geometry.computeVertexNormals();
    this.geometry.computeBoundingBox();
    this.box = this.geometry.boundingBox.clone();
  }

  // How strongly the jaw, the corners of the mouth, the eyelids and the brows pull on each point.
  #weigh() {
    const { rest, count } = this, X = (i) => rest[i * 3], Y = (i) => rest[i * 3 + 1], Z = (i) => rest[i * 3 + 2];
    const lipY = Y(LIP_TOP), jawHeight = (lipY - Y(CHIN)) || 1;
    const mouthWidth = Math.abs(X(MOUTH_RIGHT) - X(MOUTH_LEFT)) || 0.3, middle = (X(MOUTH_LEFT) + X(MOUTH_RIGHT)) / 2;
    const spread = mouthWidth * 0.22;

    let back = Infinity, front = -Infinity;
    for (let i = 0; i < count; i++) { back = Math.min(back, Z(i)); front = Math.max(front, Z(i)); }
    this.depth = (front - back) || 0.5;
    this.hinge = { y: lipY, z: back };

    this.jawPull = new Float32Array(count);
    this.cornerPull = new Float32Array(count);
    this.outwards = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const x = X(i), y = Y(i);
      this.jawPull[i] = ease((lipY - y) / (jawHeight * 0.18));
      const near = Math.min(Math.hypot(x - X(MOUTH_LEFT), y - Y(MOUTH_LEFT)), Math.hypot(x - X(MOUTH_RIGHT), y - Y(MOUTH_RIGHT)));
      this.cornerPull[i] = near > mouthWidth * 0.6 ? 0 : Math.exp(-(near * near) / (2 * spread * spread));
      this.outwards[i] = x >= middle ? 1 : -1;
    }
    // The inner edges of closed lips lie at the same height, so the lips are named one by one.
    for (const i of UPPER_LIP) this.jawPull[i] = 0;
    for (const i of LOWER_LIP) this.jawPull[i] = 1;
    for (const i of MOUTH_CORNERS) this.jawPull[i] = 0.45;

    const lipGap = Math.abs(mean(UPPER_INNER, Y) - mean(LOWER_INNER, Y)) / mouthWidth;
    this.tuck = this.depth * 0.18 * (0.45 + 0.9 * clamp((THIN_LIP - lipGap) / THIN_LIP));

    this.lids = EYES.flatMap(({ upper, lower }) => {
      const shut = mean(upper, Y) * 0.12 + mean(lower, Y) * 0.88;
      return [...upper.map((i) => ({ i, shut, reach: 1 })), ...lower.map((i) => ({ i, shut, reach: 0.42 }))];
    });
    this.browReach = Math.abs(mean(BROWS, Y) - mean(EYES.flatMap((eye) => eye.upper), Y)) * 0.25;
    this.cheekReach = this.depth * 0.06;
  }

  // The photo on the mesh, the dark inside of the mouth, and the bare lines.
  #dress() {
    this.texture = new THREE.Texture(this.photo);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.flipY = false;
    this.texture.needsUpdate = true;
    const skin = new THREE.MeshStandardMaterial({ map: this.texture, side: THREE.DoubleSide, roughness: 0.85, metalness: 0, transparent: true });
    skin.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float rim;\nvarying float vRim;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRim = rim;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vRim;')
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
gl_FragColor.a *= smoothstep(0.0, ${FADE}, vRim);`);
    };
    this.skin = new THREE.Mesh(this.geometry, skin);

    const hole = new THREE.BufferGeometry(), ring = INNER_LIP.length, fan = [];
    for (let i = 0; i < ring; i++) fan.push(ring, i, (i + 1) % ring);
    hole.setAttribute('position', new THREE.BufferAttribute(new Float32Array((ring + 1) * 3), 3).setUsage(THREE.DynamicDrawUsage));
    hole.setIndex(fan);
    this.mouth = new THREE.Mesh(hole, new THREE.MeshBasicMaterial({ color: 0x1a0404, side: THREE.DoubleSide }));
    this.mouth.renderOrder = 1;
    this.mouth.frustumCulled = false;
    this.#fillMouth();

    const wire = new THREE.BufferGeometry();
    wire.setAttribute('position', this.points);
    wire.setIndex(LINES);
    this.wire = new THREE.LineSegments(wire, new THREE.LineBasicMaterial({ color: 0xf4f4f2, transparent: true, opacity: 0.55 }));

    this.heat = new THREE.BufferAttribute(new Float32Array(this.count), 1).setUsage(THREE.DynamicDrawUsage);
    const over = (Kind, index, fragmentShader) => {
      const shape = new THREE.BufferGeometry();
      shape.setAttribute('position', this.points);
      shape.setAttribute('heat', this.heat);
      shape.setIndex(index);
      const mark = new Kind(shape, new THREE.ShaderMaterial({ uniforms: { strength: { value: 0 }, quiet: { value: 0 } }, vertexShader: MARKED, fragmentShader, transparent: true, depthWrite: false }));
      mark.renderOrder = 2;
      mark.frustumCulled = mark.visible = false;
      return mark;
    };
    this.marks = [over(THREE.Mesh, TRIANGULATION, AREA_LOOK), over(THREE.LineSegments, LINES, LINES_LOOK)];

    this.group = new THREE.Group().add(this.skin, this.mouth, this.wire, ...this.marks);
  }

  #fillMouth() {
    const from = this.points.array, to = this.mouth.geometry.attributes.position, ring = INNER_LIP.length, middle = [0, 0, 0];
    INNER_LIP.forEach((point, i) => {
      for (let k = 0; k < 3; k++) { to.array[i * 3 + k] = from[point * 3 + k]; middle[k] += from[point * 3 + k]; }
    });
    for (let k = 0; k < 3; k++) to.array[ring * 3 + k] = middle[k] / ring;
    to.needsUpdate = true;
  }

  // One frame. sound: { loud, high }, both 0 to 1. now: milliseconds.
  step(sound, now) {
    const { settings, motion } = this, talking = sound.loud > 0.05, seconds = now * 0.001;
    const follow = (value, target, keep) => value * keep + target * (1 - keep);
    this.jaw = follow(this.jaw, Math.min(1, sound.loud * 4 * settings.jaw), settings.smooth);
    this.corners = follow(this.corners, clamp((sound.high - 0.25) * 6) * settings.corners, settings.smooth);

    // A blink every few seconds: shut within 10 frames, open again within 10.
    if (motion.blinking <= 0 && now >= motion.blinkAt) {
      motion.blinking = 0.0001;
      motion.blinkAt = now + 2500 + Math.random() * 3500;
    }
    if (motion.blinking > 0) {
      motion.blinking += 0.1;
      this.blink = motion.blinking < 1 ? motion.blinking : Math.max(0, 2 - motion.blinking);
      if (motion.blinking >= 2) motion.blinking = 0;
    } else this.blink = 0;

    // The eyes open a little wider with the voice, and drift slowly by themselves.
    this.wide = follow(this.wide, Math.min(0.05, sound.loud * 0.1), 0.78);
    this.wide = clamp(this.wide + (Math.sin(seconds * 3.4) * 0.5 + 0.5) * 0.04 * (talking ? 1 : 0.3), 0, 0.11);

    // The brows follow the voice a little, and sometimes rise clearly when the mouth opens wide.
    motion.browBase = follow(motion.browBase, Math.min(0.2, sound.loud * 0.8), 0.86);
    motion.browBase = Math.max(0, motion.browBase + Math.sin(seconds * 0.9 + 1.3) * 0.03 * (talking ? 1 : 0.3));
    if (motion.browing <= 0 && now >= motion.browAt && this.jaw > 0.35) {
      if (Math.random() < Math.min(0.95, (this.jaw - 0.35) * 1.5)) {
        motion.browing = 0.0001;
        motion.browHeight = 0.4 + Math.min(0.6, this.jaw * 0.6);
        motion.browAt = now + 2500 + Math.random() * 3000;
      } else motion.browAt = now + 400;
    }
    if (motion.browing > 0) {
      motion.browing += 0.36;
      const rise = motion.browing < 1 ? motion.browing : Math.max(0, 2 - motion.browing);
      motion.browLift = follow(motion.browLift, rise * rise * (3 - 2 * rise) * motion.browHeight, 0.8);
      if (motion.browing >= 2) motion.browing = 0;
    } else motion.browLift *= 0.85;
    this.brow = motion.browBase + motion.browLift;

    this.#move();
  }

  #move() {
    const at = this.points.array, { jaw, hinge } = this;
    at.set(this.rest);
    for (let i = 0; i < this.count; i++) {
      const pull = this.jawPull[i];
      if (pull > 0.001) { // the lower face turns around the hinge, so it opens without stretching
        const angle = JAW_ANGLE * jaw * pull, sin = Math.sin(angle), cos = Math.cos(angle);
        const y = at[i * 3 + 1] - hinge.y, z = at[i * 3 + 2] - hinge.z;
        at[i * 3 + 1] = hinge.y + y * cos - z * sin;
        at[i * 3 + 2] = hinge.z + y * sin + z * cos;
      }
      if (this.cornerPull[i] > 0.001) at[i * 3] += this.outwards[i] * CORNER_REACH * this.corners * this.cornerPull[i];
    }
    if (jaw > 0.001) {
      // The inner edges of the lips roll inwards, or they would show as a bright stretched band.
      for (const i of UPPER_INNER) at[i * 3 + 2] -= this.tuck * jaw;
      for (const i of LOWER_INNER) at[i * 3 + 2] -= this.tuck * jaw * 0.5;
    }
    if (this.blink > 0.001 || this.wide > 0.001) for (const { i, shut, reach } of this.lids) {
      at[i * 3 + 1] += (shut - at[i * 3 + 1]) * (this.blink * reach - this.wide * reach);
    }
    if (Math.abs(this.brow) > 0.001) for (const i of BROWS) at[i * 3 + 1] += this.browReach * this.brow;
    if (jaw > 0.001) for (const i of CHEEKS) at[i * 3 + 2] += this.cheekReach * jaw;

    this.points.needsUpdate = true;
    this.geometry.computeVertexNormals();
    this.#fillMouth();
  }

  // Colours what a control moves: 'jaw', 'corners', or 'smooth' for both. The further a part has moved, the stronger the colour;
  // at rest it keeps a third, so that it can be found. strength: of all of this, 0 to 1. quiet: of the lines elsewhere.
  mark(control, strength, quiet) {
    for (const mark of this.marks) {
      mark.visible = strength > 0;
      mark.material.uniforms.strength.value = strength;
      mark.material.uniforms.quiet.value = quiet;
    }
    if (!strength) return;
    const { settings, heat } = this, both = control === 'smooth', lit = (part, full) => 0.33 + 0.67 * clamp(part / (full || 1));
    const open = control === 'corners' ? 0 : lit(this.jaw, both ? 0.88 * settings.jaw : FULL.jaw);
    const wide = control === 'jaw' ? 0 : lit(this.corners, both ? settings.corners : FULL.corners);
    for (let i = 0; i < this.count; i++) heat.array[i] = Math.max(this.jawPull[i] * open, this.cornerPull[i] * wide);
    heat.needsUpdate = true;
  }

  dispose() {
    for (const part of [this.skin, this.mouth, this.wire, ...this.marks]) { part.geometry.dispose(); part.material.dispose(); }
    this.texture.dispose();
  }
}
