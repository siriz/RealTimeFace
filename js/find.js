// Finds the face in a photo with MediaPipe's Face Landmarker 0.10.35.
// Keep that version: from 1.0.0 on, the library reports statistics to Google.
// The finder is fetched when a photo is about to be chosen, not before, and it runs inside the browser:
// the photo is read here and never sent anywhere.
const HOME = new URL('../lib/mediapipe/', import.meta.url).href;
const FILES = [['vision_wasm_internal.wasm', 11153617], ['face_landmarker.task', 3758596]]; // sizes, to show how far the download is
const LARGEST = 2048, CROP = 1536; // pixels: the photo as a whole, and the square around the face
const ROOM = 1.7;                  // the square is this much larger than the face
const BACKGROUND = 0.35;           // faces smaller than this, against the largest one, are left out
const SIDE_FACE = 32;              // degrees

export class Problem extends Error {
  constructor(kind) { super(kind); this.kind = kind; }
}

let finder = null, report = () => {};

// Fetches the finder once. onprogress gets 0 to 1; the last one given is the one that is told.
export function prepare(onprogress) {
  if (onprogress) report = onprogress;
  finder ??= load().catch((error) => { finder = null; report = () => {}; console.error(error); throw new Problem('noFinder'); });
  return finder;
}

async function load() {
  const total = FILES.reduce((sum, [, size]) => sum + size, 0), stop = new AbortController();
  let have = 0;
  const get = async ([name]) => {
    const answer = await fetch(HOME + name, { signal: stop.signal });
    if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
    const parts = [], reader = answer.body.getReader();
    for (let part; !(part = await reader.read()).done;) {
      parts.push(part.value);
      have += part.value.length;
      report(Math.min(1, have / total));
    }
    return new Blob(parts, { type: name.endsWith('.wasm') ? 'application/wasm' : '' });
  };
  const [{ FaceLandmarker }, wasm, model] = await Promise.all([import(`${HOME}vision_bundle.mjs`), ...FILES.map(get)])
    .catch((error) => { stop.abort(); throw error; }); // without one of them the others are of no use
  const files = { wasmLoaderPath: `${HOME}vision_wasm_internal.js`, wasmBinaryPath: URL.createObjectURL(wasm) };
  const modelAssetBuffer = new Uint8Array(await model.arrayBuffer());
  const start = (delegate) => FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetBuffer, delegate }, runningMode: 'IMAGE', numFaces: 8 });
  try {
    return await start('GPU').catch(() => start('CPU'));
  } finally { URL.revokeObjectURL(files.wasmBinaryPath); }
}

// The photo as it is meant to be seen, turned upright, as a canvas.
export async function open(file) {
  const image = new Image(), url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image, scale = Math.min(1, LARGEST / Math.max(width, height));
    if (!width || !height) throw new Error('empty');
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(width * scale), height: Math.round(height * scale) });
    const pen = canvas.getContext('2d');
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    return Object.assign(canvas, { source: image, shrunk: scale });
  } catch { throw new Problem('noPicture'); } finally { URL.revokeObjectURL(url); }
}

// Every face that could be meant, from left to right: { x, y, width, height } in pixels of the photo.
export async function faces(photo) {
  const found = (await prepare()).detect(photo).faceLandmarks.map((points) => {
    const xs = points.map((p) => p.x * photo.width), ys = points.map((p) => p.y * photo.height);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
  });
  if (!found.length) throw new Problem('noFace');
  const largest = Math.max(...found.map((face) => face.height));
  return found.filter((face) => face.height >= largest * BACKGROUND).sort((a, b) => a.x - b.x);
}

// Looks at one face again, closely: a square around it, so that every photo is measured in the same way.
export async function measure(photo, face) {
  const side = Math.max(face.width, face.height) * ROOM;
  const x = face.x + face.width / 2 - side / 2, y = face.y + face.height / 2 - side / 2;
  const { source, shrunk } = photo, size = Math.round(Math.min(CROP, Math.max(256, side / shrunk)));
  const crop = Object.assign(document.createElement('canvas'), { width: size, height: size }), pen = crop.getContext('2d');
  pen.fillRect(0, 0, size, size);
  pen.imageSmoothingQuality = 'high';
  const zoom = size / side;
  pen.drawImage(source, -x * zoom, -y * zoom, photo.width * zoom, photo.height * zoom);
  const [landmarks] = (await prepare()).detect(crop).faceLandmarks;
  if (!landmarks) throw new Problem('noFace');
  const left = landmarks[234], right = landmarks[454];
  const turned = Math.abs(Math.atan2(right.z - left.z, right.x - left.x)) * 180 / Math.PI;
  return { landmarks, crop, place: { image: photo, x, y, side }, side: turned > SIDE_FACE };
}
