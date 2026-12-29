// Toy assembly demo (snowman, bus, doghouse). No build step: this file is served as is.
// lib/three.min.js is a tree-shaken three.js (MIT, lib/three.LICENSE.txt), loaded only after a toy is chosen. It exports exactly:
// Box3, DirectionalLight, Euler, GLTFLoader, Group, HemisphereLight, Matrix3, Matrix4, PerspectiveCamera, Quaternion, Scene, SRGBColorSpace, Vector3, WebGLRenderer (also Color, unused).
// Rules, timings and confetti follow the app: any order, same-shaped parts fit each other's places, spin and hop on completion.

const TEXT = {
  en: { title: 'Build Anything', snowman: 'Snowman', bus: 'Bus', doghouse: 'Doghouse', replay: 'Play again', next: 'Next toy', done: 'You did it!', back: 'Choose a toy', mute: 'Mute', unmute: 'Unmute', fail: "This demo can't run on this device.", loadFail: "Couldn't load.", retry: 'Try again' },
  ko: { title: '무엇이든 조립해봐요', snowman: '눈사람', bus: '버스', doghouse: '강아지 집', replay: '다시 하기', next: '다음 장난감', done: '완성!', back: '장난감 고르기', mute: '소리 끄기', unmute: '소리 켜기', fail: '이 기기에서는 놀아볼 수 없어요.', loadFail: '불러오지 못했어요.', retry: '다시 시도' },
  ja: { title: 'なんでも くみたてよう', snowman: 'ゆきだるま', bus: 'バス', doghouse: 'いぬごや', replay: 'もういちど', next: 'つぎの おもちゃ', done: 'できた！', back: 'おもちゃを えらぶ', mute: 'おとを けす', unmute: 'おとを だす', fail: 'この たんまつでは あそべません。', loadFail: 'よみこめませんでした。', retry: 'もういちど ためす' },
  zh: { title: '什么都能拼', snowman: '雪人', bus: '公交车', doghouse: '狗屋', replay: '再玩一次', next: '下一个玩具', done: '完成啦！', back: '选择玩具', mute: '关闭声音', unmute: '打开声音', fail: '此设备无法运行演示。', loadFail: '加载失败。', retry: '重试' },
};

// Parts that start attached (`fixed`) and the loose pieces, from the app's difficulty groups:
// snowman = hard (6 pieces), bus = easy (5), doghouse = easy (5). Pieces with the same `shape` are interchangeable.
const TOYS = [
  {
    id: 'snowman', fixed: ['snow_body'],
    loose: [['snow_hat'], ['snow_arm_l'], ['snow_head'], ['snow_scarf'], ['snow_nose'], ['snow_arm_r']],
  },
  {
    id: 'bus', fixed: ['bus_body', 'bus_glass_front', 'bus_glass_rear', 'bus_door', 'bus_window_r', 'bus_window_l', 'bus_bumper_r', 'bus_bumper_f'],
    loose: [['bus_wheel_fl'], ['bus_roof', 'bus_sign'], ['bus_wheel_fr'], ['bus_wheel_rl'], ['bus_wheel_rr']], shape: /wheel/,
  },
  {
    id: 'doghouse', fixed: ['doghouse_floor', 'doghouse_wall_front', 'doghouse_frame', 'doghouse_bone', 'doghouse_wall_back', 'doghouse_wall_r', 'doghouse_wall_l'],
    loose: [['doghouse_roof_r'], ['doghouse_bowl'], ['doghouse_ridge'], ['doghouse_ball'], ['doghouse_roof_l']],
  },
];

// FUTURE "get the app" button after completion: fill in the store URLs and labels. While empty, nothing is shown.
const STORE = { android: '', ios: '', label: { en: '', ko: '', ja: '', zh: '' } };

const asked = (new URLSearchParams(location.search).get('lang') || '').toLowerCase().slice(0, 2);
const lang = TEXT[asked] ? asked : 'en';
const t = TEXT[lang];

const $ = (id) => document.getElementById(id);
const root = $('demo'), trayEl = $('tray'), glCanvas = $('gl'), fx = $('fx'), ctx = fx.getContext('2d');
const choice = $('choice'), cardsEl = $('cards'), muteBtn = $('mute'), backBtn = $('back'), finishEl = $('finish'), wordEl = $('word'), replayBtn = $('replay'), nextBtn = $('next');
const fallbackEl = $('fallback'), retryBtn = $('retry');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const asset = (name) => new URL('assets/' + name, import.meta.url).href;

document.documentElement.lang = lang === 'zh' ? 'zh-Hans' : lang;
document.title = t.title;
retryBtn.textContent = t.retry;
replayBtn.querySelector('span').textContent = t.replay;
replayBtn.setAttribute('aria-label', t.replay);
nextBtn.querySelector('span').textContent = t.next;
backBtn.setAttribute('aria-label', t.back);
muteBtn.setAttribute('aria-label', t.mute);
glCanvas.setAttribute('role', 'img');

// The app's starting view is yaw -35 (its thumbnails); the model faces -Z here, so the two front three-quarter views are 180 -/+ 35 deg.
const VIEW_YAW = (180 - 35) * Math.PI / 180, OTHER_YAW = (180 + 35) * Math.PI / 180, VIEW_PITCH = 20 * Math.PI / 180;
const FOV = 20;
// The app's confetti palette.
const CONFETTI = ['#f3d88e', '#e48a72', '#d98aa0', '#7fbfba', '#8fa9dc', '#e3bd76', '#faf5ea'];

let T, renderer, scene, camera, pivot, content, parts = [], byId = {}, toyHeight = 1, fit = null;
let toy = 0, model = null, loadToken = 0, buffers = {};
let W = 0, H = 0, dpr = 1, camDist = 1, layout = null;
let phase = 'choice', yaw = VIEW_YAW, pitch = VIEW_PITCH;
let drag = null, rotate = null, celebration = null, confetti = [], bursts = [], confettiTime = 0, waves = [];
let idle = 0, hinted = null, dirty = true, visible = true, raf = 0, last = 0;
let audio = null, sounds = {}, loading = {}, muted = false, lost = false, retries = 0;
const playing = new Set();

// ---------- choice ----------

const cards = TOYS.map((item, i) => {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'card';
  card.dataset.toy = item.id;
  const img = document.createElement('img');
  img.src = asset(item.id + '.webp');
  img.width = img.height = 300;
  img.alt = '';
  const name = document.createElement('span');
  name.textContent = t[item.id];
  card.append(img, name);
  card.addEventListener('click', () => choose(i));
  cardsEl.append(card);
  return card;
});

function hasWebGL2() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch { return false; }
}
if (!hasWebGL2()) fail();

function notice(text, retry) {
  fallbackEl.textContent = text || '';
  fallbackEl.hidden = !text;
  retryBtn.hidden = !retry;
  retryBtn.onclick = retry || null;
}

function enableCards(on) {
  for (const card of cards) { card.disabled = !on; card.removeAttribute('aria-busy'); }
}

// No WebGL at all.
function fail() {
  phase = 'failed';
  tell({ state: 'choice' });
  enableCards(false);
  notice(t.fail);
}

// A stalled download has to end in the retry notice.
function inTime(promise) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), 20000); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

async function getModel(id) {
  if (buffers[id]) return buffers[id];
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 20000);
  try {
    const response = await fetch(asset(id + '.glb'), { signal: abort.signal });
    if (!response.ok) throw new Error('model ' + response.status);
    return await response.arrayBuffer();
  } finally { clearTimeout(timer); }
}

// Another card can be tapped while one is loading; the latest tap wins.
async function choose(i) {
  if (phase === 'failed' || lost || (phase === 'loading' && i === toy)) return;
  phase = 'loading';
  const token = ++loadToken, id = TOYS[i].id;
  toy = i;
  enableCards(true);
  notice();
  cards[i].setAttribute('aria-busy', 'true');
  tell({ state: 'play' });
  // The audio context has to be created inside a tap. Sounds load on their own and never hold up play.
  try { audio ??= new (window.AudioContext || window.webkitAudioContext)(); } catch { audio = null; }
  unlock();
  loadSound('pop', 'part_snap_pop.mp3');
  loadSound('jingle', 'complete_jingle.mp3');
  try {
    // A failed module import is remembered by the browser, so a retry asks under a new address.
    T ??= await inTime(import('./lib/three.min.js' + (retries ? '?retry=' + retries : '')));
    const data = await getModel(id);
    const gltf = await new T.GLTFLoader().parseAsync(data, '');
    if (token !== loadToken) return;
    build(gltf.scene, TOYS[i]);
    buffers[id] = data;
  } catch (error) {
    if (token !== loadToken) return;
    console.warn(error);
    retries++;
    unload();
    phase = 'choice';
    tell({ state: 'choice' });
    cards[i].removeAttribute('aria-busy');
    notice(t.loadFail, () => choose(i));
    return;
  }
  cards[i].removeAttribute('aria-busy');
  choice.hidden = true;
  glCanvas.hidden = false;
  backBtn.hidden = false;
  muteBtn.hidden = !audio;
  glCanvas.setAttribute('aria-label', t[TOYS[i].id]);
  begin();
}

function begin() {
  phase = 'play';
  yaw = VIEW_YAW;
  pitch = VIEW_PITCH;
  setFinished(false);
  celebration = null;
  confetti = [];
  bursts = [];
  waves = [];
  clearHint();
  resize();
  wake();
}

function showChoice() {
  cancelDrag();
  stopSounds();
  loadToken++;
  phase = 'choice';
  setFinished(false);
  glCanvas.hidden = backBtn.hidden = muteBtn.hidden = true;
  enableCards(!lost);
  notice();
  celebration = null;
  confetti = [];
  bursts = [];
  waves = [];
  hinted = null;
  layout = null;
  trayEl.textContent = '';
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, fx.width, fx.height);
  unload();
  choice.hidden = false;
}

backBtn.addEventListener('click', showChoice);
nextBtn.addEventListener('click', () => {
  if (phase !== 'done') return;
  const following = (toy + 1) % TOYS.length;
  showChoice();
  choose(following);
});

// The home page turns its background music down while a toy is played.
function tell(message) {
  if (window.parent !== window) window.parent.postMessage({ demo: message }, location.origin);
}

function setFinished(on) {
  tell({ state: phase === 'choice' ? 'choice' : on ? 'done' : 'play' });
  finishEl.hidden = !on;
  root.classList.toggle('finished', on);
}

async function loadSound(name, file) {
  if (!audio || sounds[name] || loading[name]) return;
  loading[name] = true;
  try {
    const response = await fetch(asset(file));
    if (!response.ok) throw new Error('sound ' + response.status);
    sounds[name] = await audio.decodeAudioData(await response.arrayBuffer());
  } catch (error) { console.warn(error); }
  loading[name] = false;
}

// Asked for inside taps; a refusal only means silence.
function unlock() {
  if (audio && !muted) audio.resume().catch(() => {});
}

// Only a running context plays, so nothing is queued up to sound later.
function play(name, volume) {
  if (!audio || muted || !sounds[name] || audio.state !== 'running') return;
  const source = audio.createBufferSource(), gain = audio.createGain();
  source.buffer = sounds[name];
  gain.gain.value = volume;
  source.connect(gain).connect(audio.destination);
  source.onended = () => { playing.delete(source); source.disconnect(); gain.disconnect(); };
  playing.add(source);
  source.start();
  if (name === 'jingle') tell({ jingle: sounds[name].duration });
}

function stopSounds() {
  for (const source of playing) { source.stop(); source.disconnect(); }
  playing.clear();
}

muteBtn.addEventListener('click', () => {
  muted = !muted;
  muteBtn.setAttribute('aria-pressed', String(muted));
  muteBtn.setAttribute('aria-label', muted ? t.unmute : t.mute);
  if (muted) audio?.suspend().catch(() => {}); else unlock();
});

// ---------- scene ----------

function initScene() {
  if (renderer) return;
  renderer = new T.WebGLRenderer({ canvas: glCanvas, antialias: true, alpha: true });
  renderer.outputColorSpace = T.SRGBColorSpace;
  // Lost graphics context: drop whatever was loading or on screen, and come back to the choice when it is restored.
  glCanvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    showChoice();
    notice(t.loadFail, () => location.reload());
  });
  glCanvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    showChoice();
  });
  scene = new T.Scene();
  camera = new T.PerspectiveCamera(FOV, 1, 1, 10);
  scene.add(new T.HemisphereLight(0xffffff, 0xb9bdd0, 2.4));
  const sun = new T.DirectionalLight(0xfff6ea, 0.95);
  sun.position.set(-0.35, 0.8, 0.6);
  scene.add(sun);
}

// Frees the GPU memory of the toy that was on screen.
function unload() {
  if (!model) return;
  const geometries = new Set(), materials = new Set();
  for (const node of model) node.traverse((o) => { if (o.isMesh) { geometries.add(o.geometry); materials.add(o.material); } });
  for (const g of geometries) g.dispose();
  for (const m of materials) m.dispose();
  for (const p of parts) p.holder.removeFromParent();
  pivot.removeFromParent();
  pivot = content = fit = hinted = null;
  parts = [];
  byId = {};
  model = null;
  renderer.render(scene, camera);
}

function build(gltf, item) {
  initScene();
  unload();
  gltf.updateMatrixWorld(true);
  const node = (id) => {
    const found = gltf.getObjectByName(id);
    if (!found) throw new Error('missing part ' + id);
    return found;
  };
  // Outlines are only drawn, never rendered: read them in the toy's axes (origin at the part) and take them out.
  const outlines = {};
  for (const group of item.loose) for (const id of group) {
    const outline = node(id + '_outline'), at = node(id).position;
    outlines[id] = { mesh: outline, matrix: new T.Matrix4().makeTranslation(-at.x, -at.y, -at.z).multiply(outline.matrixWorld) };
  }
  for (const o of Object.values(outlines)) o.mesh.removeFromParent();
  model = [...item.fixed, ...item.loose.flat()].map(node);

  const bounds = new T.Box3();
  for (const n of model) bounds.expandByObject(n);
  const toyCenter = bounds.getCenter(new T.Vector3());
  toyHeight = bounds.max.y - bounds.min.y;

  pivot = new T.Group();
  content = new T.Group();
  content.position.copy(toyCenter).negate();
  pivot.add(content);
  scene.add(pivot);
  for (const id of item.fixed) content.add(node(id));

  // How big the toy looks from the front views, to fit it on screen.
  const corners = [];
  for (const n of model) {
    const box = new T.Box3().setFromObject(n);
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new T.Vector3(x, y, z).sub(toyCenter));
  }
  const extent = (points) => {
    const size = new T.Box3().setFromPoints(points).getSize(new T.Vector3());
    return { w: size.x, h: size.y };
  };
  const seen = [VIEW_YAW, OTHER_YAW].map((y) => extent(corners.map((c) => c.clone().applyQuaternion(viewQuat(y, VIEW_PITCH)))));
  fit = { w: Math.max(...seen.map((s) => s.w)), h: Math.max(...seen.map((s) => s.h)) };

  parts = item.loose.map((ids) => {
    const nodes = ids.map(node);
    const home = nodes[0].position.clone();
    const holder = new T.Group();
    for (const n of nodes) { n.position.sub(home); holder.add(n); }
    holder.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(holder);
    const center = box.getCenter(new T.Vector3());
    const shape = item.shape?.test(ids[0]) ? String(item.shape) : ids[0];
    // A piece from the far side of the toy is shown from the other front view, so the tray shows its outer face.
    const trayYaw = home.x + center.x > 0.02 ? OTHER_YAW : VIEW_YAW;
    const view = viewQuat(trayYaw, VIEW_PITCH), around = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) around.push(new T.Vector3(x, y, z).sub(center).applyQuaternion(view));
    const size = extent(around);
    const span = Math.max(size.w, size.h) * 0.92;
    const outline = ids.map((id, k) => {
      const data = outlineData(outlines[id].mesh, outlines[id].matrix);
      const shift = nodes[k].position;
      for (const v of data.verts) v.add(shift);
      for (const f of data.faces) f.point = f.point.clone().add(shift);
      return data;
    });
    for (const o of ids) outlines[o].mesh.geometry.dispose();
    scene.add(holder);
    // `place` data (the mesh and where it belongs) can be swapped between same-shaped pieces; the rest stays with the tray slot.
    return { id: ids[0], holder, home, center, span, outline, shape, trayYaw, state: 'tray', slot: null, anim: null };
  });
  byId = Object.fromEntries(parts.map((p) => [p.id, p]));
}

const PLACE = ['id', 'holder', 'home', 'center', 'span', 'outline', 'trayYaw'];
function swapPlaces(a, b) {
  for (const key of PLACE) [a[key], b[key]] = [b[key], a[key]];
  byId[a.id] = a;
  byId[b.id] = b;
}

// Welded edges with face normals, for the dashed silhouette of an empty place.
function outlineData(mesh, matrix) {
  const pos = mesh.geometry.attributes.position, index = mesh.geometry.index;
  const verts = [], map = new Map(), ids = [];
  for (let i = 0; i < pos.count; i++) {
    const v = new T.Vector3().fromBufferAttribute(pos, i).applyMatrix4(matrix);
    const key = v.toArray().map((n) => Math.round(n * 1e4)).join();
    if (!map.has(key)) { map.set(key, verts.length); verts.push(v); }
    ids.push(map.get(key));
  }
  const faces = [], edges = new Map();
  const count = index ? index.count : pos.count;
  for (let i = 0; i < count; i += 3) {
    const tri = [0, 1, 2].map((k) => ids[index ? index.getX(i + k) : i + k]);
    const [a, b, c] = tri.map((n) => verts[n]);
    const normal = new T.Vector3().subVectors(b, a).cross(new T.Vector3().subVectors(c, a));
    if (normal.lengthSq() < 1e-14) continue;
    normal.normalize();
    const face = faces.push({ normal, point: a }) - 1;
    for (let k = 0; k < 3; k++) {
      const x = tri[k], y = tri[(k + 1) % 3], key = x < y ? `${x}_${y}` : `${y}_${x}`;
      if (!edges.has(key)) edges.set(key, { a: x, b: y, faces: [] });
      edges.get(key).faces.push(face);
    }
  }
  const list = [...edges.values()];
  for (const e of list) e.sharp = e.faces.length === 2 && faces[e.faces[0]].normal.dot(faces[e.faces[1]].normal) < Math.cos(34 * Math.PI / 180);
  return { verts, faces, edges: list };
}

function viewQuat(y, p) {
  return new T.Quaternion().setFromEuler(new T.Euler(p, y, 0, 'XYZ'));
}

// ---------- layout (world units = CSS pixels on the z = 0 plane) ----------

function resize() {
  W = root.clientWidth;
  H = root.clientHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  fx.width = Math.round(W * dpr);
  fx.height = Math.round(H * dpr);
  dirty = true;
  if (!renderer || !model) return;
  renderer.setPixelRatio(dpr);
  renderer.setSize(W, H, false);
  camDist = H / 2 / Math.tan(FOV * Math.PI / 360);
  camera.aspect = W / H;
  camera.near = camDist * 0.2;
  camera.far = camDist * 3;
  camera.position.set(0, 0, camDist);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  // Positions change under a running drag or animation: drop the drag and finish the moves at their new places.
  cancelDrag();
  computeLayout();
  placeToy();
  for (const p of [...parts]) {
    if (!p.anim) continue;
    p.anim.t = p.anim.time;
    movePart(p, 0);
  }
}

function computeLayout() {
  const n = parts.length, cols = W >= 600 ? n : 3, rows = Math.ceil(n / cols);
  const gap = 8, pad = 9, margin = 8;
  const size = Math.floor(Math.min((W - margin * 2 - pad * 2 - gap * (cols - 1)) / cols, rows === 1 ? Math.min(120, H * 0.22) : Math.min(108, H * 0.172)));
  const trayW = cols * size + (cols - 1) * gap + pad * 2, trayH = rows * size + (rows - 1) * gap + pad * 2;
  const panel = { x: (W - trayW) / 2, y: H - trayH - 12, w: trayW, h: trayH };
  const slots = parts.map((_, i) => {
    const row = Math.floor(i / cols), inRow = Math.min(cols, n - row * cols);
    return { x: (W - inRow * size - (inRow - 1) * gap) / 2 + (i % cols) * (size + gap), y: panel.y + pad + row * (size + gap), s: size };
  });
  const stageH = panel.y - 8;
  // Room above for the hop.
  const scale = Math.min(stageH / (fit.h * 1.28), (W - 24) / (fit.w * 1.1), 900);
  layout = { panel, slots, size, scale, cx: W / 2, cy: stageH / 2 + 8 };

  trayEl.textContent = '';
  addBox('panel', panel.x, panel.y, panel.w, panel.h);
  parts.forEach((p, i) => {
    p.slot = slots[i];
    p.slotEl = addBox('slot', slots[i].x, slots[i].y, size, size);
    p.slotEl.classList.toggle('full', p.state === 'tray');
    if (hinted === p) p.slotEl.classList.add('hint');
  });
  Object.assign(finishEl.style, { left: '0px', width: W + 'px', top: panel.y - 28 + 'px', height: H - panel.y + 28 + 'px' });
}

function addBox(name, x, y, w, h) {
  const el = document.createElement('div');
  el.className = name;
  Object.assign(el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  trayEl.append(el);
  return el;
}

// Screen point (px) to the world plane at depth z.
function toWorld(x, y, z = 0, out = new T.Vector3()) {
  const k = (camDist - z) / camDist;
  return out.set((x - W / 2) * k, (H / 2 - y) * k, z);
}

function toScreen(v) {
  const k = camDist / (camDist - v.z);
  return { x: W / 2 + v.x * k, y: H / 2 - v.y * k };
}

function placeToy() {
  const s = layout.scale;
  let lift = 0, squash = 0;
  if (celebration) { lift = celebration.lift; squash = celebration.squash; }
  pivot.position.copy(toWorld(layout.cx, layout.cy));
  pivot.position.y += (lift - squash * toyHeight / 2) * s;
  pivot.scale.set(s * (1 + squash * 0.5), s * (1 - squash), s * (1 + squash * 0.5));
  pivot.quaternion.copy(viewQuat(yaw, pitch));
  if (celebration?.spin) pivot.quaternion.multiply(viewQuat(celebration.spin, 0));
  pivot.updateMatrixWorld(true);
}

// Where a part is: origin position, rotation and scale of its holder.
function trayPose(p) {
  const s = (p.slot.s * 0.72) / p.span;
  const quat = viewQuat(p.trayYaw, VIEW_PITCH);
  const pos = toWorld(p.slot.x + p.slot.s / 2, p.slot.y + p.slot.s / 2).sub(p.center.clone().multiplyScalar(s).applyQuaternion(quat));
  return { pos, quat, scale: s };
}

function targetPose(p) {
  return { pos: content.localToWorld(p.home.clone()), quat: pivot.quaternion.clone(), scale: layout.scale };
}

const targetCenter = (p) => content.localToWorld(p.home.clone().add(p.center));

function setPose(p, pose) {
  p.holder.position.copy(pose.pos);
  p.holder.quaternion.copy(pose.quat);
  p.holder.scale.setScalar(pose.scale);
}

function currentPose(p) {
  return { pos: p.holder.position.clone(), quat: p.holder.quaternion.clone(), scale: p.holder.scale.x };
}

// ---------- input ----------

function localPoint(e) {
  const r = glCanvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function slotAt(pt) {
  return parts.find((p) => p.state === 'tray' && pt.x >= p.slot.x - 4 && pt.x <= p.slot.x + p.slot.s + 4 && pt.y >= p.slot.y - 4 && pt.y <= p.slot.y + p.slot.s + 4);
}

function overToy(pt) {
  return Math.abs(pt.x - layout.cx) < layout.scale * fit.w / 2 + 16 && Math.abs(pt.y - layout.cy) < layout.scale * fit.h / 2 + 16;
}

// Only a touch on a part or on the toy stops the page from scrolling; elsewhere it scrolls as usual.
glCanvas.addEventListener('touchstart', (e) => {
  if (!layout) return;
  const touch = e.changedTouches[0], pt = localPoint(touch);
  if (drag || rotate || slotAt(pt) || overToy(pt)) e.preventDefault();
}, { passive: false });
glCanvas.addEventListener('touchmove', (e) => { if (drag || rotate) e.preventDefault(); }, { passive: false });
root.addEventListener('contextmenu', (e) => e.preventDefault());

glCanvas.addEventListener('pointerdown', (e) => {
  if (!layout || drag || rotate || phase === 'reset' || e.button > 0) return;
  unlock();
  const pt = localPoint(e), part = phase === 'play' ? slotAt(pt) : null;
  clearHint();
  if (part) {
    drag = { part, id: e.pointerId, pt, lift: e.pointerType === 'touch' ? 40 : 10, age: 0, near: false, from: currentPose(part) };
    part.state = 'drag';
    part.slotEl.classList.remove('full');
  } else {
    // A touch outside the toy is left to the page.
    if (e.pointerType === 'touch' && !overToy(pt)) return;
    rotate = { id: e.pointerId, pt };
    if (celebration) celebration.stop = true;
  }
  // Without capture the release could be missed, so the gesture is dropped.
  try { glCanvas.setPointerCapture(e.pointerId); } catch { cancelDrag(); return; }
  e.preventDefault();
  wake();
});

glCanvas.addEventListener('pointermove', (e) => {
  if (!layout) return;
  const pt = localPoint(e);
  if (drag && e.pointerId === drag.id) { drag.pt = pt; dirty = true; }
  else if (rotate && e.pointerId === rotate.id) {
    const k = (220 * Math.PI / 180) / Math.max(H, 320);
    yaw += (pt.x - rotate.pt.x) * k;
    pitch = Math.min(1.05, Math.max(-0.17, pitch + (pt.y - rotate.pt.y) * k));
    rotate.pt = pt;
    dirty = true;
  } else if (e.pointerType === 'mouse') {
    glCanvas.style.cursor = phase === 'play' && slotAt(pt) ? 'grab' : '';
  }
});

glCanvas.addEventListener('pointerup', (e) => {
  if (rotate && e.pointerId === rotate.id) rotate = null;
  if (!drag || e.pointerId !== drag.id) return;
  drag.pt = localPoint(e);
  moveDragged(0);
  const { part, near } = drag;
  drag = null;
  if (near) snap(part); else sendBack(part);
  wake();
});

glCanvas.addEventListener('pointercancel', (e) => {
  if (rotate && e.pointerId === rotate.id) rotate = null;
  if (drag && e.pointerId === drag.id) cancelDrag();
});

glCanvas.addEventListener('lostpointercapture', (e) => {
  if (e.pointerId === drag?.id || e.pointerId === rotate?.id) cancelDrag();
});

function release(id) {
  if (id !== undefined && glCanvas.hasPointerCapture(id)) glCanvas.releasePointerCapture(id);
}

function cancelDrag() {
  const held = drag?.id ?? rotate?.id;
  rotate = null;
  release(held);
  if (!drag) return;
  const { part } = drag;
  drag = null;
  part.state = 'tray';
  part.slotEl.classList.add('full');
  wake();
}

function clearHint() {
  idle = 0;
  if (hinted?.slotEl) hinted.slotEl.classList.remove('hint');
  hinted = null;
  dirty = true;
}

// ---------- moves ----------

const backOut = (k, s) => 1 + (s + 1) * (k - 1) ** 3 + s * (k - 1) ** 2;
const smooth = (k) => k * k * (3 - 2 * k);

// Empty places the held piece fits: its own and those of same-shaped pieces still in the tray.
const candidates = (p) => parts.filter((q) => q === p || (q.state === 'tray' && q.shape === p.shape));

function moveDragged(dt) {
  const p = drag.part;
  drag.age += dt;
  const x = drag.pt.x, y = drag.pt.y - drag.lift;
  const distance = (q) => { const c = toScreen(targetCenter(q)); return Math.hypot(x - c.x, y - c.y); };
  const nearest = candidates(p).reduce((a, b) => (distance(b) < distance(a) - 0.5 ? b : a), p);
  const radius = Math.max(56, layout.scale * fit.h * 0.2);
  drag.near = distance(nearest) < radius;
  // The held piece takes the shape of whichever matching place it is closest to (a left wheel turns into a right one).
  if (drag.near && nearest !== p) swapPlaces(p, nearest);
  const target = targetCenter(p);
  const grow = reduced.matches ? 1 : smooth(Math.min(1, drag.age / 0.15));
  const scale = drag.from.scale + (layout.scale * (drag.near ? 1.05 : 1.15) - drag.from.scale) * grow;
  const quat = drag.from.quat.clone().slerp(pivot.quaternion, grow);
  const at = toWorld(x, y, target.z);
  if (drag.near) at.lerp(target, 0.6);
  const pos = at.sub(p.center.clone().multiplyScalar(scale).applyQuaternion(quat));
  setPose(p, { pos, quat, scale });
}

function snap(p) {
  p.state = 'snap';
  p.anim = { from: currentPose(p), t: 0, time: reduced.matches ? 0.08 : 0.16, over: reduced.matches ? 0 : 1.4 };
}

function sendBack(p) {
  p.state = 'return';
  p.anim = { from: currentPose(p), t: 0, time: reduced.matches ? 0.08 : 0.32, over: 0 };
}

function movePart(p, dt) {
  const a = p.anim;
  a.t += dt;
  if (a.t < 0) return;
  const k = Math.min(1, a.t / a.time);
  const to = p.state === 'snap' ? targetPose(p) : trayPose(p);
  const e = a.over ? backOut(k, a.over) : smooth(k);
  setPose(p, {
    pos: a.from.pos.clone().lerp(to.pos, e),
    quat: a.from.quat.clone().slerp(to.quat, Math.min(1, e)),
    scale: a.from.scale + (to.scale - a.from.scale) * e,
  });
  if (k < 1) return;
  p.anim = null;
  if (p.state === 'snap') {
    p.state = 'placed';
    content.add(p.holder);
    p.holder.position.copy(p.home);
    p.holder.quaternion.identity();
    p.holder.scale.setScalar(1);
    play('pop', 0.8);
    navigator.vibrate?.(35);
    if (!reduced.matches) {
      const c = toScreen(targetCenter(p));
      waves.push({ x: c.x, y: c.y, t: 0 });
    }
    if (parts.every((q) => q.state === 'placed')) finish();
  } else {
    p.state = 'tray';
    p.slotEl.classList.add('full');
  }
}

// ---------- completion and replay ----------

function finish() {
  phase = 'done';
  play('jingle', 0.7);
  // Like the app: turn to the nearer front view the short way, plus one extra turn and a hop.
  const gap = (to) => Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw));
  const toYaw = Math.abs(gap(VIEW_YAW)) <= Math.abs(gap(OTHER_YAW)) ? VIEW_YAW : OTHER_YAW;
  const turn = gap(toYaw);
  yaw = toYaw - turn;
  if (reduced.matches) { yaw = toYaw; pitch = VIEW_PITCH; }
  else celebration = { t: 0, fromYaw: yaw, toYaw, fromPitch: pitch, turn: turn < 0 ? -1 : 1, lift: 0, squash: 0, spin: 0, stop: false };
  startConfetti();
  wordEl.textContent = t.done;
  const following = TOYS[(toy + 1) % TOYS.length];
  nextBtn.querySelector('img').src = asset(following.id + '.webp');
  nextBtn.setAttribute('aria-label', `${t.next}: ${t[following.id]}`);
  storeButton();
  setFinished(true);
}

// The disabled hook described at STORE: adds nothing while the URLs are empty.
function storeButton() {
  const url = /iPad|iPhone|Mac/.test(navigator.userAgent) ? STORE.ios : STORE.android;
  if (!url || !STORE.label[lang] || $('store')) return;
  const link = Object.assign(document.createElement('a'), { id: 'store', className: 'pill', href: url, target: '_blank', rel: 'noopener', textContent: STORE.label[lang] });
  $('buttons').append(link);
}

function celebrate(dt) {
  const c = celebration;
  c.t += dt;
  if (c.stop) {
    // A touch stops the turn where it is.
    yaw += c.spin;
    celebration = null;
    return;
  }
  const k = Math.min(1, c.t / 0.95), e = smooth(k);
  yaw = c.fromYaw + (c.toYaw - c.fromYaw) * e;
  pitch = c.fromPitch + (VIEW_PITCH - c.fromPitch) * e;
  c.spin = k < 1 ? c.turn * Math.PI * 2 * e : 0;
  const down = (c.t - 0.95) / 0.25;
  c.lift = k < 1 ? 0.15 * toyHeight * 4 * k * (1 - k) : 0;
  c.squash = k >= 1 && down < 1 ? 0.08 * Math.sin(Math.PI * Math.max(0, down)) : 0;
  if (down >= 1) celebration = null;
}

// The app's three bursts (both sides, centre, both sides again) plus two small fireworks higher up.
// Sizes in px (the app's dp), speeds relative to the screen, air drag 2/s, gravity 0.7 screen heights/s2.
const between = (a, b) => a + Math.random() * (b - a);

function emit(x, y, vx, vy, more = {}) {
  if (confetti.length >= 360) confetti.shift();
  const pick = Math.random(), kind = pick < 0.6 ? 0 : pick < 0.82 ? 1 : 2;
  confetti.push({
    kind, x, y, vx, vy,
    hw: (kind === 0 ? between(5, 7) : kind === 1 ? between(6, 9) : between(11, 15)) / 2,
    hh: kind === 0 ? between(8, 12) / 2 : 0,
    angle: between(0, 6.3), va: between(-5, 5), flip: between(0, 6.3), vf: kind === 0 ? between(5, 11) : 0,
    color: CONFETTI[Math.floor(Math.random() * CONFETTI.length)], age: 0, life: between(1.9, 2.6), gravity: 0.7,
    ...more,
  });
}

function sideBursts(perSide) {
  for (let i = 0; i < perSide; i++) for (const dir of [1, -1]) {
    emit(dir > 0 ? 0 : W, H * 0.68, dir * W * between(0.1, 1.05), -H * between(0.3, 1.8));
  }
}

function burst(x, y, count, power, lift = 0) {
  for (let i = 0; i < count; i++) {
    const a = between(0, 6.3), v = H * between(0.3, 1) * power;
    emit(x, y, Math.cos(a) * v * 1.4, Math.sin(a) * v - H * lift);
  }
}

function startConfetti() {
  confetti = [];
  confettiTime = 0;
  const many = Math.min(1, Math.max(0.55, (W * H) / (900 * 600)));
  const n = (count) => Math.round(count * many);
  if (reduced.matches) {
    // Mild: a few slow pieces drifting down, no bursts.
    bursts = [];
    for (let i = 0; i < 24; i++) emit(between(0, W), between(-0.1, 0.25) * H, between(-10, 10), between(20, 60), { gravity: 0.08, va: 0, vf: 0, life: between(2, 2.8) });
    return;
  }
  bursts = [
    [0, () => sideBursts(n(40))],
    [0.7, () => burst(W * 0.5, H * 0.45, n(45), 1.3, 0.5)],
    [1.1, () => burst(W * 0.2, H * 0.24, n(28), 0.7)],
    [1.5, () => sideBursts(n(30))],
    [2.1, () => burst(W * 0.8, H * 0.24, n(28), 0.7)],
  ];
}

function moveConfetti(dt) {
  confettiTime += dt;
  while (bursts.length && confettiTime >= bursts[0][0]) bursts.shift()[1]();
  const keep = Math.exp(-2 * dt);
  for (const p of confetti) {
    p.age += dt;
    p.vx *= keep;
    p.vy = p.vy * keep + p.gravity * H * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.angle += p.va * dt;
    p.flip += p.vf * dt;
  }
  confetti = confetti.filter((p) => p.age < p.life);
}

replayBtn.addEventListener('click', () => {
  if (phase !== 'done') return;
  phase = 'reset';
  stopSounds();
  unlock();
  setFinished(false);
  celebration = null;
  confetti = [];
  bursts = [];
  yaw = VIEW_YAW;
  pitch = VIEW_PITCH;
  placeToy();
  [...parts].reverse().forEach((p, i) => {
    const pos = content.localToWorld(p.home.clone());
    scene.add(p.holder);
    setPose(p, { pos, quat: pivot.quaternion.clone(), scale: layout.scale });
    sendBack(p);
    if (!reduced.matches) Object.assign(p.anim, { t: -i * 0.09, time: 0.4 });
  });
  clearHint();
  wake();
});

// ---------- drawing ----------

// Dashed outline of one empty place, chained so the dashes run on.
// Waiting places show only their silhouette, faintly; the held or hinted one also shows its creases, strongly.
function drawOutline(p, mode) {
  const lit = mode !== 'idle';
  const m = content.matrixWorld.clone().multiply(new T.Matrix4().makeTranslation(p.home.x, p.home.y, p.home.z));
  const normalMatrix = new T.Matrix3().getNormalMatrix(m);
  const path = new Path2D();
  for (const { verts, faces, edges } of p.outline) {
    const screen = verts.map((v) => toScreen(v.clone().applyMatrix4(m)));
    const front = faces.map((f) => {
      const point = f.point.clone().applyMatrix4(m);
      return f.normal.clone().applyMatrix3(normalMatrix).dot(camera.position.clone().sub(point)) > 0;
    });
    const next = new Map(), used = new Set();
    edges.forEach((e, i) => {
      const a = front[e.faces[0]], b = e.faces.length > 1 ? front[e.faces[1]] : !a;
      if (!(a !== b || (lit && e.sharp && (a || b)))) return;
      for (const v of [e.a, e.b]) { if (!next.has(v)) next.set(v, []); next.get(v).push(i); }
    });
    const follow = (start) => {
      let v = start, moved = false;
      for (;;) {
        const i = next.get(v)?.find((n) => !used.has(n));
        if (i === undefined) return;
        used.add(i);
        if (!moved) { path.moveTo(screen[v].x, screen[v].y); moved = true; }
        v = edges[i].a === v ? edges[i].b : edges[i].a;
        path.lineTo(screen[v].x, screen[v].y);
      }
    };
    // Open chains start at their ends, then whatever loops are left.
    for (const [v, list] of next) if (list.length % 2) follow(v);
    for (const [v, list] of next) for (let i = 0; i < list.length; i++) follow(v);
  }

  const base = Math.max(2.4, Math.min(4, H / 150));
  const wide = base * (mode === 'near' ? 1.35 : lit ? 1 : 0.7);
  ctx.globalAlpha = lit ? 1 : 0.34;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.setLineDash([]);
  if (lit) { ctx.strokeStyle = '#40454f'; ctx.lineWidth = wide + 2.4; ctx.stroke(path); }
  ctx.strokeStyle = lit ? '#40454f' : '#faf5ea';
  ctx.lineWidth = wide;
  ctx.stroke(path);
  ctx.setLineDash([wide * 2.6, wide * 2.4]);
  ctx.strokeStyle = lit ? '#ffd866' : '#40454f';
  ctx.stroke(path);
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

function drawStar(r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2, d = i % 2 ? r * 0.45 : r;
    ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  ctx.fill();
}

function draw() {
  renderer.render(scene, camera);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const held = drag?.part;
  // Holding a piece lights every place it fits.
  const lit = held ? candidates(held) : hinted ? [hinted] : [];
  for (const p of parts) if (p.state !== 'placed' && !lit.includes(p)) drawOutline(p, 'idle');
  for (const p of lit) drawOutline(p, held === p && drag.near ? 'near' : 'lit');
  for (const w of waves) {
    ctx.globalAlpha = 1 - w.t / 0.45;
    ctx.strokeStyle = '#ffd866';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(w.x, w.y, 14 + w.t * 150, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const p of confetti) {
    if (p.age > p.life) continue;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (p.life - p.age) / 0.6);
    ctx.fillStyle = p.color;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    if (p.kind === 0) {
      ctx.scale(Math.max(0.25, Math.abs(Math.cos(p.flip))), 1);
      ctx.fillRect(-p.hw, -p.hh, p.hw * 2, p.hh * 2);
    } else if (p.kind === 1) { ctx.beginPath(); ctx.arc(0, 0, p.hw, 0, 7); ctx.fill(); }
    else drawStar(p.hw);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

// ---------- loop ----------

function frame(now) {
  raf = 0;
  if (!visible || document.hidden || !model || phase === 'failed') return;
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
  last = now;

  let busy = !!drag || !!rotate || !!celebration || confetti.length > 0 || bursts.length > 0 || waves.length > 0 || parts.some((p) => p.anim);
  if (celebration) celebrate(dt);
  if (confetti.length || bursts.length) moveConfetti(dt);
  waves = waves.filter((w) => (w.t += dt) < 0.45);
  placeToy();

  if (phase === 'play' && !drag && !rotate) {
    idle += dt;
    if (idle > 5 && !hinted) {
      const next = parts.find((p) => p.state === 'tray');
      if (next) { hinted = next; next.slotEl.classList.add('hint'); dirty = true; }
    }
  }

  for (const p of [...parts]) {
    if (p.state === 'tray') setPose(p, trayPose(p));
    else if (p.anim) movePart(p, dt);
  }
  if (drag) moveDragged(dt);
  if (phase === 'reset' && parts.every((p) => p.state === 'tray')) { phase = 'play'; idle = 0; busy = true; }

  if (busy || dirty) { dirty = false; draw(); }
  raf = requestAnimationFrame(frame);
}

function wake() {
  dirty = true;
  if (!raf && model && visible && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); }
}

new ResizeObserver(() => { if (root.clientWidth !== W || root.clientHeight !== H) { resize(); wake(); } }).observe(root);
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  if (visible) wake(); else cancelDrag();
}).observe(root);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { cancelDrag(); audio?.suspend().catch(() => {}); }
  else { unlock(); wake(); }
});

// The page started properly: take the static fallback away.
$('static').remove();
