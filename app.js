/* ==========================================================
   피클 오피스 · app.js
   아기자기한 3D 클레이 미니어처 사무실 + 회의실 채팅 + 할 일 보드
   - Three.js (CDN ESM) / OrbitControls / RoundedBoxGeometry
   - 데이터는 브라우저 localStorage 에만 저장됩니다 (개인정보 없음)
   ========================================================== */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/* ----------------------------------------------------------
   0. 화면에 에러를 보여 주는 안전장치
---------------------------------------------------------- */
const STORAGE = {
  chat: 'pickle-office.chat.v1',
  tasks: 'pickle-office.tasks.v1',
  states: 'pickle-office.states.v1',
  tab: 'pickle-office.tab.v1',
};

const errorBox = document.getElementById('error-overlay');
const errorLines = [];
function reportError(message) {
  const line = String(message || '알 수 없는 오류');
  if (errorLines.includes(line)) return;
  errorLines.push(line);
  errorBox.hidden = false;
  errorBox.textContent = errorLines.join('\n');
  console.error('[pickle-office]', line);
}
window.addEventListener('error', (e) => reportError(e.message || 'script error'));
window.addEventListener('unhandledrejection', (e) => reportError((e.reason && e.reason.message) || e.reason || 'promise error'));

/* ----------------------------------------------------------
   1. 팔레트 · 지오메트리 헬퍼
---------------------------------------------------------- */
const C = {
  bg: '#F4DDC8',
  slab: '#E5B79C',
  floor: '#FBF1E4',
  rim: '#E7A98F',
  cream: '#FFF4E7',
  white: '#FFFDF9',
  wood: '#F3C9AE',
  woodDeep: '#E3AE8B',
  desk: '#EAA87D',
  leg: '#F4D7BA',
  ink: '#5C4A44',
  mint: '#A9DCCB',
  mintSoft: '#DCF2EA',
  blue: '#B7D5F0',
  sky: '#B4DCF5',
  lilac: '#C9B6EE',
  lemon: '#FBE28F',
  sage: '#93BE90',
  red: '#E2543F',
  rose: '#F6B3AC',
  blush: '#F79E93',
  glass: '#2C4A5E',
};

function stdMat(color, opts = {}) {
  const { roughness = 0.92, metalness = 0.0, emissive = null, emissiveIntensity = 0.3, transparent = false, opacity = 1 } = opts;
  const m = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness,
    metalness,
    transparent,
    opacity,
    flatShading: false,
  });
  if (emissive) {
    m.emissive = new THREE.Color(emissive);
    m.emissiveIntensity = emissiveIntensity;
  }
  return m;
}

const Geo = {
  rb: (w, h, d, r = 0.12) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, Math.min(w, h, d) / 2.05)),
  ball: (r, seg = 24) => new THREE.SphereGeometry(r, seg, Math.max(12, Math.round(seg / 2))),
  cyl: (rt, rb, h, seg = 28, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open),
  capsule: (r, len) => new THREE.CapsuleGeometry(r, len, 6, 16),
  cone: (r, h, seg = 22, open = false) => new THREE.ConeGeometry(r, h, seg, 1, open),
  torus: (r, t, arc = Math.PI * 2, seg = 26) => new THREE.TorusGeometry(r, t, 12, seg, arc),
  plane: (w, h) => new THREE.PlaneGeometry(w, h),
  circle: (r, seg = 40) => new THREE.CircleGeometry(r, seg),
};

function put(parent, geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/* 결정적인(항상 같은) 배치를 위한 간단한 난수 */
let seed = 20261129;
function rnd() {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
}
const pick = (arr) => arr[Math.floor(rnd() * arr.length) % arr.length];

/* ----------------------------------------------------------
   2. 캔버스 텍스처 (이름표 · 바닥 라벨 · 소프트 그림자)
---------------------------------------------------------- */
function makeCanvasTexture(width, height, draw) {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

const KFONT = '-apple-system,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif';

function nameTagSprite(text, color) {
  const w = 200;
  const h = 72;
  const tex = makeCanvasTexture(w, h, (ctx) => {
    ctx.fillStyle = 'rgba(255,252,246,0.94)';
    roundRect(ctx, 6, 14, w - 12, h - 28, 22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,92,78,0.18)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(34, h / 2, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5C4A44';
    ctx.font = `800 26px ${KFONT}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 52, h / 2 + 1);
  });
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false })
  );
  sprite.scale.set(1.44, 1.44 * (h / w), 1);
  sprite.renderOrder = 5;
  return sprite;
}

function floorLabelMesh(text, color) {
  const w = 320;
  const h = 110;
  const tex = makeCanvasTexture(w, h, (ctx) => {
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    roundRect(ctx, 8, 12, w - 16, h - 24, 34);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,92,78,0.13)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(46, h / 2, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(92,74,68,0.86)';
    ctx.font = `800 34px ${KFONT}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 66, h / 2 + 2);
  });
  const mesh = new THREE.Mesh(
    Geo.plane(2.72, 0.94),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 2;
  return mesh;
}

function softDiscTexture(inner = 'rgba(255,255,255,0.9)', outer = 'rgba(255,255,255,0)') {
  return makeCanvasTexture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, inner);
    g.addColorStop(0.7, inner.replace(/[\d.]+\)$/, '0.45)'));
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
}

/* ----------------------------------------------------------
   3. 씬 · 카메라 · 조명
---------------------------------------------------------- */
const stageEl = document.getElementById('stage');

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
} catch (err) {
  reportError('이 브라우저에서는 3D(WebGL)를 시작할 수 없습니다. 다른 브라우저로 열어 주세요.');
  throw err;
}

const isSmall = Math.min(window.innerWidth, window.innerHeight) < 720;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSmall ? 1.8 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
stageEl.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(C.bg);
scene.fog = new THREE.Fog(C.bg, 58, 100);

const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 240);

const hemi = new THREE.HemisphereLight(0xFFF6EA, 0xD6BE9F, 0.72);
scene.add(hemi);

const ambient = new THREE.AmbientLight(0xFFF0DF, 0.16);
scene.add(ambient);

const keyLight = new THREE.DirectionalLight(0xFFF4E2, 1.75);
keyLight.position.set(13, 21, 12);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(isSmall ? 1024 : 2048, isSmall ? 1024 : 2048);
keyLight.shadow.camera.left = -19;
keyLight.shadow.camera.right = 19;
keyLight.shadow.camera.top = 19;
keyLight.shadow.camera.bottom = -19;
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 70;
keyLight.shadow.bias = -0.0006;
keyLight.shadow.normalBias = 0.035;
keyLight.shadow.radius = 3;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xCFE6F8, 0.38);
fillLight.position.set(-14, 9, -10);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xFFE2C2, 0.24);
rimLight.position.set(-6, 6, 16);
scene.add(rimLight);

/* 바깥 바닥 그림자 */
{
  const shadowTex = softDiscTexture('rgba(150,116,96,0.55)', 'rgba(150,116,96,0)');
  const shadowMesh = new THREE.Mesh(
    Geo.plane(34, 28),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, -1.36, 0);
  scene.add(shadowMesh);
}

/* ----------------------------------------------------------
   4. 구역 정의
---------------------------------------------------------- */
const ZONES = {
  working: { label: '워킹 구역', short: '워킹', color: '#E9A06C', at: [-7.0, -4.6] },
  searching: { label: '서칭 구역', short: '서칭', color: '#54B9A4', at: [6.4, -4.4] },
  meeting: { label: '회의 테이블', short: '회의', color: '#9B82D8', at: [0, 2.6] },
  resting: { label: '라운지', short: '휴식', color: '#6FB37D', at: [-7.6, 7.4] },
  thinking: { label: '생각하는 창가', short: '생각', color: '#5C9BD1', at: [7.6, 7.2] },
};

const STATES = {
  working: { label: '워킹', zone: ZONES.working.label, color: ZONES.working.color },
  searching: { label: '서칭', zone: ZONES.searching.label, color: ZONES.searching.color },
  meeting: { label: '회의', zone: ZONES.meeting.label, color: ZONES.meeting.color },
  resting: { label: '휴식', zone: ZONES.resting.label, color: ZONES.resting.color },
  thinking: { label: '생각', zone: ZONES.thinking.label, color: ZONES.thinking.color },
};

const faceTo = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);

const MEETING_CENTER = [0, 2.6];
const meetingSlots = (() => {
  const slots = [];
  for (let i = 0; i < 5; i += 1) {
    const a = (-90 + i * 72) * (Math.PI / 180);
    const x = MEETING_CENTER[0] + Math.cos(a) * 3.45;
    const z = MEETING_CENTER[1] + Math.sin(a) * 3.45;
    slots.push({ x, z, rot: faceTo(x, z, MEETING_CENTER[0], MEETING_CENTER[1]) });
  }
  return slots;
})();

const ANCHORS = {
  working: [
    { x: -9.6, z: -4.15, rot: faceTo(-9.6, -4.15, -9.6, -5.7) },
    { x: -6.8, z: -4.15, rot: faceTo(-6.8, -4.15, -6.8, -5.7) },
    { x: -4.0, z: -4.15, rot: faceTo(-4.0, -4.15, -4.0, -5.7) },
    { x: -2.3, z: -5.0, rot: faceTo(-2.3, -5.0, -4.0, -5.7) },
  ],
  searching: [
    { x: 5.6, z: -5.35, rot: faceTo(5.6, -5.35, 6.4, -6.9) },
    { x: 3.6, z: -3.0, rot: faceTo(3.6, -3.0, 3.2, -4.3) },
    { x: 8.9, z: -2.9, rot: faceTo(8.9, -2.9, 10.5, -3.1) },
    { x: 9.6, z: -5.5, rot: faceTo(9.6, -5.5, 8.6, -6.9) },
  ],
  meeting: meetingSlots,
  resting: [
    { x: -8.6, z: 7.0, rot: faceTo(-8.6, 7.0, -8.5, 8.9) },
    { x: -6.2, z: 7.3, rot: faceTo(-6.2, 7.3, -8.2, 8.6) },
    { x: -9.9, z: 7.2, rot: faceTo(-9.9, 7.2, -8.5, 8.9) },
    { x: -5.1, z: 8.6, rot: faceTo(-5.1, 8.6, -7.6, 7.8) },
  ],
  thinking: [
    { x: 6.3, z: 7.5, rot: faceTo(6.3, 7.5, 7.2, 9.2) },
    { x: 8.8, z: 7.9, rot: faceTo(8.8, 7.9, 7.2, 9.2) },
    { x: 5.0, z: 6.6, rot: faceTo(5.0, 6.6, 7.2, 9.2) },
    { x: 10.3, z: 6.7, rot: faceTo(10.3, 6.7, 7.2, 9.2) },
  ],
};

/* ----------------------------------------------------------
   5. 방 만들기
---------------------------------------------------------- */
const world = new THREE.Group();
scene.add(world);

/* --- 바닥 슬래브 + 테두리 --- */
function buildBase() {
  const slab = put(world, Geo.rb(26.4, 1.36, 20.4, 0.5), stdMat(C.slab, { roughness: 0.98 }), 0, -0.68, 0);
  slab.receiveShadow = true;

  const floor = new THREE.Mesh(
    Geo.plane(25.7, 19.7),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(C.floor), roughness: 0.97 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.008, 0);
  floor.receiveShadow = true;
  world.add(floor);

  const rimMat = stdMat(C.rim, { roughness: 0.96 });
  put(world, Geo.rb(26.6, 0.86, 0.55, 0.24), rimMat, 0, 0.4, -10.02);
  put(world, Geo.rb(26.6, 0.86, 0.55, 0.24), rimMat, 0, 0.4, 10.02);
  put(world, Geo.rb(0.55, 0.86, 20.6, 0.24), rimMat, -13.02, 0.4, 0);
  put(world, Geo.rb(0.55, 0.86, 20.6, 0.24), rimMat, 13.02, 0.4, 0);

  /* 구역 바닥 라벨 */
  const labels = {
    working: [-7.0, -2.15],
    searching: [6.4, -1.75],
    meeting: [0, -0.1],
    resting: [-7.6, 5.55],
    thinking: [8.4, 5.3],
  };
  Object.entries(labels).forEach(([key, [x, z]]) => {
    const mesh = floorLabelMesh(ZONES[key].label, ZONES[key].color);
    mesh.position.set(x, 0.03, z);
    world.add(mesh);
  });
}

/* --- 소품 헬퍼 --- */
function makeBook(parent, x, y, z, w, h, d, color, ry = 0) {
  return put(parent, Geo.rb(w, h, d, 0.03), stdMat(color, { roughness: 0.9 }), x, y, z, 0, ry, 0);
}

function makeMug(parent, x, y, z, color = '#F49C86') {
  put(parent, Geo.cyl(0.105, 0.09, 0.17, 20), stdMat(color, { roughness: 0.55 }), x, y, z);
  const handle = put(parent, Geo.torus(0.075, 0.022, Math.PI * 1.5, 16), stdMat(color, { roughness: 0.55 }), x + 0.1, y, z);
  handle.rotation.z = -Math.PI / 2;
}

function makePlant(parent, x, z, scale = 1, potColor = '#E8B79B') {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  put(g, Geo.cyl(0.34, 0.26, 0.44, 22), stdMat(potColor, { roughness: 0.85 }), 0, 0.22, 0);
  put(g, Geo.cyl(0.36, 0.35, 0.08, 22), stdMat(potColor, { roughness: 0.85 }), 0, 0.44, 0);
  const leafMat = stdMat(C.sage, { roughness: 0.85 });
  put(g, Geo.ball(0.3, 18), leafMat, 0, 0.72, 0);
  put(g, Geo.ball(0.22, 16), leafMat, 0.22, 0.9, 0.08);
  put(g, Geo.ball(0.19, 16), leafMat, -0.2, 0.95, -0.06);
  put(g, Geo.ball(0.16, 16), stdMat('#BBD8B8', { roughness: 0.85 }), 0.02, 1.12, 0.02);
  parent.add(g);
  return g;
}

/* --- 워킹 구역: 책상 3개 --- */
function buildDesk(parent, x, z) {
  const desk = new THREE.Group();
  desk.position.set(x, 0, z);
  const woodMat = stdMat(C.desk, { roughness: 0.82 });
  const legMat = stdMat(C.leg, { roughness: 0.9 });

  put(desk, Geo.rb(2.45, 0.15, 1.28, 0.07), woodMat, 0, 1.42, 0);
  [[-1.06, -0.5], [1.06, -0.5], [-1.06, 0.5], [1.06, 0.5]].forEach(([lx, lz]) => {
    put(desk, Geo.cyl(0.065, 0.075, 1.4, 14), legMat, lx, 0.7, lz);
  });
  put(desk, Geo.rb(2.0, 0.34, 0.9, 0.08), stdMat('#F2D2B6', { roughness: 0.9 }), 0, 1.16, -0.1);

  /* 모니터 */
  put(desk, Geo.cyl(0.055, 0.085, 0.26, 14), stdMat('#EBD3C0'), 0, 1.6, -0.3);
  put(desk, Geo.rb(0.52, 0.06, 0.3, 0.03), stdMat('#EBD3C0'), 0, 1.49, -0.3);
  put(desk, Geo.rb(0.98, 0.6, 0.075, 0.05), stdMat('#D9E6F4', { roughness: 0.5 }), 0, 1.98, -0.28, -0.07);
  const screen = put(
    desk,
    Geo.plane(0.86, 0.5),
    new THREE.MeshStandardMaterial({ color: new THREE.Color('#A9D8EC'), emissive: new THREE.Color('#8FC6E4'), emissiveIntensity: 0.42, roughness: 0.4 }),
    0, 1.99, -0.235, -0.07
  );
  screen.castShadow = false;
  /* 화면 위 작은 막대(차트 느낌) */
  [0, 1, 2].forEach((i) => {
    put(desk, Geo.rb(0.07, 0.1 + i * 0.09, 0.02, 0.01), stdMat(i === 2 ? '#8FD3C0' : '#FFFFFF', { roughness: 0.6 }), -0.2 + i * 0.12, 1.9 + (i * 0.09) / 2, -0.228, -0.07);
  });

  /* 키보드 · 마우스 · 컵 · 서류 */
  put(desk, Geo.rb(0.72, 0.045, 0.26, 0.02), stdMat('#FFFDF8'), 0, 1.51, 0.16);
  put(desk, Geo.ball(0.075, 14), stdMat('#FFFDF8'), 0.55, 1.54, 0.18);
  makeMug(desk, -0.72, 1.59, 0.14);
  put(desk, Geo.rb(0.4, 0.028, 0.5, 0.012), stdMat('#FFFDF8'), -0.28, 1.51, 0.36, 0, 0.15);
  put(desk, Geo.cyl(0.05, 0.05, 0.1, 12), stdMat('#F6D06E'), 0.95, 1.53, -0.1);

  /* 작은 스툴(책상 아래) */
  put(desk, Geo.cyl(0.34, 0.3, 0.14, 18), stdMat('#C6DCF0', { roughness: 0.8 }), 0, 0.42, 0.92);
  put(desk, Geo.cyl(0.1, 0.1, 0.36, 12), stdMat('#E7D4C3'), 0, 0.2, 0.92);
  put(desk, Geo.cyl(0.26, 0.28, 0.06, 18), stdMat('#E7D4C3'), 0, 0.04, 0.92);

  parent.add(desk);
  return desk;
}

function buildWorkZone() {
  const zone = new THREE.Group();
  world.add(zone);

  /* 구역 러그 */
  const rug = new THREE.Mesh(
    Geo.rb(9.4, 0.045, 3.9, 0.9),
    new THREE.MeshStandardMaterial({ color: new THREE.Color('#EBCFB0'), roughness: 0.98 })
  );
  rug.position.set(-7.0, 0.028, -4.6);
  rug.receiveShadow = true;
  zone.add(rug);

  buildDesk(zone, -9.6, -5.7);
  buildDesk(zone, -6.8, -5.7);
  buildDesk(zone, -4.0, -5.7);

  /* 화이트보드(작은) — 벽 대신 세워 둔 보드 */
  const board = new THREE.Group();
  board.position.set(-2.0, 0, -6.6);
  board.rotation.y = -0.18;
  put(board, Geo.rb(2.2, 1.4, 0.09, 0.06), stdMat('#FFFDF8', { roughness: 0.6 }), 0, 1.65, 0);
  put(board, Geo.rb(2.3, 0.08, 0.14, 0.04), stdMat('#E7CFB7'), 0, 2.39, 0);
  put(board, Geo.cyl(0.05, 0.05, 1.0, 12), stdMat('#E7CFB7'), -0.9, 0.95, 0);
  put(board, Geo.cyl(0.05, 0.05, 1.0, 12), stdMat('#E7CFB7'), 0.9, 0.95, 0);
  [['#F2A9A0', -0.5, 1.95, 0.9], ['#A9D8C8', 0.3, 1.75, 0.6], ['#C5B8E8', -0.2, 1.5, 0.7]].forEach(([color, bx, by, bw]) => {
    put(board, Geo.rb(bw, 0.09, 0.02, 0.01), stdMat(color), bx, by, 0.06);
  });
  put(board, Geo.rb(0.42, 0.1, 0.06, 0.03), stdMat('#9BC8E8'), 0.5, 1.17, 0.06);
  zone.add(board);

  /* 화분 */
  makePlant(zone, -11.6, -6.2, 1.05);
  makePlant(zone, -12.2, -2.6, 0.8, '#DCC3E8');

  return zone;
}

/* --- 서칭 구역: 책장 · 자료대 · 화이트보드 --- */
function buildSearchZone() {
  const zone = new THREE.Group();
  world.add(zone);

  const rug = new THREE.Mesh(
    Geo.rb(8.6, 0.045, 4.6, 0.9),
    new THREE.MeshStandardMaterial({ color: new THREE.Color('#BFE5D8'), roughness: 0.98 })
  );
  rug.position.set(6.4, 0.028, -4.5);
  rug.receiveShadow = true;
  zone.add(rug);

  /* 책장 */
  const shelf = new THREE.Group();
  shelf.position.set(6.4, 0, -6.9);
  const frameMat = stdMat('#DFC3A4', { roughness: 0.9 });
  put(shelf, Geo.rb(4.6, 3.05, 0.55, 0.1), stdMat('#E0C3A2'), 0, 1.52, 0);
  put(shelf, Geo.rb(4.3, 2.85, 0.2, 0.06), stdMat('#CFAA82'), 0, 1.52, 0.19);
  [0.1, 1.02, 1.94, 2.86].forEach((y) => {
    put(shelf, Geo.rb(4.6, 0.11, 0.6, 0.04), frameMat, 0, y, 0.02);
  });
  const bookColors = ['#F2A9A0', '#A9D8C8', '#C5B8E8', '#F6D48F', '#9BC8E8', '#F5C6A5', '#BFD8A8', '#E8B7CE'];
  [0.22, 1.14, 2.06].forEach((baseY) => {
    let bx = -2.0;
    while (bx < 1.95) {
      const bw = 0.16 + rnd() * 0.16;
      const bh = 0.52 + rnd() * 0.26;
      makeBook(shelf, bx + bw / 2, baseY + bh / 2, 0.24, bw, bh, 0.34, pick(bookColors), (rnd() - 0.5) * 0.05);
      bx += bw + 0.045;
      if (rnd() < 0.12) bx += 0.2;
    }
  });
  zone.add(shelf);

  /* 자료대(카운터) */
  const counter = new THREE.Group();
  counter.position.set(3.2, 0, -4.3);
  put(counter, Geo.rb(2.7, 0.14, 1.2, 0.06), stdMat('#EAA87D', { roughness: 0.85 }), 0, 1.3, 0);
  put(counter, Geo.rb(2.5, 0.92, 1.0, 0.1), stdMat('#EEC7A4'), 0, 0.62, 0);
  put(counter, Geo.rb(2.56, 0.05, 1.06, 0.02), stdMat('#E9C3A8'), 0, 1.11, 0);
  /* 서류 더미 */
  [0, 1, 2].forEach((i) => {
    put(counter, Geo.rb(0.62, 0.045, 0.44, 0.015), stdMat(i === 2 ? '#CFE7F7' : '#FFFDF8'), -0.75 + i * 0.02, 1.4 + i * 0.05, 0.05, 0, (rnd() - 0.5) * 0.2);
  });
  /* 지구의 */
  const globe = new THREE.Group();
  globe.position.set(0.55, 1.52, 0.08);
  put(globe, Geo.ball(0.29, 24), stdMat('#8FC7E8', { roughness: 0.5 }), 0, 0, 0);
  put(globe, Geo.ball(0.155, 18), stdMat('#B7DDA8', { roughness: 0.6 }), 0.14, 0.1, 0.13);
  put(globe, Geo.ball(0.1, 16), stdMat('#B7DDA8', { roughness: 0.6 }), -0.12, -0.11, 0.16);
  const ring = put(globe, Geo.torus(0.3, 0.022, Math.PI * 2, 28), stdMat('#E7CFB7'), 0, 0, 0);
  ring.rotation.set(Math.PI / 2, 0.4, 0);
  put(globe, Geo.cyl(0.09, 0.11, 0.05, 16), stdMat('#E7CFB7'), 0, -0.31, 0);
  counter.add(globe);
  makeMug(counter, 1.0, 1.45, -0.28, '#A9D8C8');
  zone.add(counter);

  /* 낮은 책상 + 노트북 */
  const sideDesk = new THREE.Group();
  sideDesk.position.set(9.4, 0, -5.6);
  put(sideDesk, Geo.rb(1.9, 0.12, 1.0, 0.06), stdMat('#F2BE99'), 0, 1.1, 0);
  put(sideDesk, Geo.cyl(0.06, 0.07, 1.05, 12), stdMat(C.leg), -0.8, 0.53, -0.38);
  put(sideDesk, Geo.cyl(0.06, 0.07, 1.05, 12), stdMat(C.leg), 0.8, 0.53, -0.38);
  put(sideDesk, Geo.cyl(0.06, 0.07, 1.05, 12), stdMat(C.leg), -0.8, 0.53, 0.38);
  put(sideDesk, Geo.cyl(0.06, 0.07, 1.05, 12), stdMat(C.leg), 0.8, 0.53, 0.38);
  put(sideDesk, Geo.rb(0.85, 0.05, 0.6, 0.02), stdMat('#E9EEF6'), 0, 1.19, 0.05);
  put(sideDesk, Geo.rb(0.85, 0.55, 0.05, 0.02), stdMat('#DCE6F2'), 0, 1.45, -0.25, -0.25);
  zone.add(sideDesk);

  /* 화이트보드 */
  const wb = new THREE.Group();
  wb.position.set(11.3, 0, -2.6);
  wb.rotation.y = -Math.PI / 2;
  put(wb, Geo.rb(2.9, 1.75, 0.1, 0.06), stdMat('#FFFDF8', { roughness: 0.55 }), 0, 1.85, 0);
  put(wb, Geo.rb(3.0, 0.09, 0.16, 0.04), stdMat('#A9DCCB'), 0, 2.77, 0);
  put(wb, Geo.cyl(0.055, 0.055, 1.0, 12), stdMat('#A9DCCB'), -1.1, 0.98, 0);
  put(wb, Geo.cyl(0.055, 0.055, 1.0, 12), stdMat('#A9DCCB'), 1.1, 0.98, 0);
  [['#8FD3C0', -0.7, 2.3, 1.1], ['#F2A9A0', 0.55, 2.2, 0.7], ['#F6D48F', -0.3, 2.0, 0.5], ['#C5B8E8', 0.5, 1.9, 0.6]].forEach(([color, bx, by, bw]) => {
    put(wb, Geo.rb(bw, 0.1, 0.025, 0.01), stdMat(color), bx, by, 0.06);
  });
  zone.add(wb);

  makePlant(zone, 10.9, -6.4, 0.95, '#CFE3F2');
  makePlant(zone, 1.4, -6.3, 0.85);

  return zone;
}

/* --- 회의 구역 --- */
function buildMeetingZone() {
  const zone = new THREE.Group();
  world.add(zone);

  const rug = new THREE.Mesh(
    Geo.circle(3.9, 56),
    new THREE.MeshStandardMaterial({ color: new THREE.Color('#DEC7EB'), roughness: 0.98 })
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(MEETING_CENTER[0], 0.026, MEETING_CENTER[1]);
  rug.receiveShadow = true;
  zone.add(rug);

  const table = new THREE.Group();
  table.position.set(MEETING_CENTER[0], 0, MEETING_CENTER[1]);
  put(table, Geo.cyl(2.1, 2.1, 0.17, 48), stdMat('#ECB583', { roughness: 0.78 }), 0, 1.3, 0);
  put(table, Geo.cyl(2.14, 2.1, 0.06, 48), stdMat('#E5AC78'), 0, 1.2, 0);
  put(table, Geo.cyl(0.34, 0.42, 1.12, 24), stdMat('#E5AC78'), 0, 0.66, 0);
  put(table, Geo.cyl(0.9, 0.95, 0.12, 32), stdMat('#E5AC78'), 0, 0.08, 0);

  /* 테이블 위 소품 */
  put(table, Geo.rb(0.9, 0.06, 0.66, 0.02), stdMat('#E7EEF7'), -0.75, 1.42, 0.2, 0, 0.3);
  put(table, Geo.rb(0.9, 0.5, 0.05, 0.02), stdMat('#DDE7F3'), -0.75, 1.66, -0.02, -0.22, 0.3);
  makeMug(table, 0.7, 1.46, -0.4, '#F6B3AC');
  put(table, Geo.cyl(0.42, 0.42, 0.05, 24), stdMat('#FFFDF8'), 0.35, 1.42, 0.72);
  [0, 1, 2, 3].forEach((i) => {
    put(table, Geo.ball(0.09, 14), stdMat(i % 2 ? '#F6C99E' : '#E9B7A6'), 0.24 + (i % 2) * 0.2, 1.48, 0.62 + Math.floor(i / 2) * 0.18);
  });
  makePlant(table, -1.2, -0.85, 0.55, '#E8B79B');
  put(table, Geo.rb(0.34, 0.04, 0.5, 0.01), stdMat('#FFFDF8'), 1.1, 1.41, 0.45, 0, -0.4);

  /* 스툴 5개 (자리 사이사이) */
  for (let i = 0; i < 5; i += 1) {
    const a = (-90 + 36 + i * 72) * (Math.PI / 180);
    const sx = Math.cos(a) * 3.45;
    const sz = Math.sin(a) * 3.45;
    put(table, Geo.cyl(0.44, 0.4, 0.2, 22), stdMat('#C6DCF0', { roughness: 0.8 }), sx, 0.66, sz);
    put(table, Geo.cyl(0.09, 0.09, 0.5, 12), stdMat('#E7D4C3'), sx, 0.3, sz);
    put(table, Geo.cyl(0.3, 0.32, 0.06, 18), stdMat('#E7D4C3'), sx, 0.05, sz);
  }
  zone.add(table);

  /* 펜던트 조명 */
  const lamp = new THREE.Group();
  lamp.position.set(MEETING_CENTER[0], 0, MEETING_CENTER[1]);
  put(lamp, Geo.cyl(0.02, 0.02, 1.5, 8), stdMat('#E2CDBA'), 0, 5.1, 0);
  put(lamp, Geo.cone(0.86, 0.62, 28, true), stdMat('#FBE3C8', { roughness: 0.7 }), 0, 4.16, 0, Math.PI);
  put(lamp, Geo.ball(0.17, 16), new THREE.MeshStandardMaterial({ color: new THREE.Color('#FFF3D6'), emissive: new THREE.Color('#FFE7B8'), emissiveIntensity: 1.1, roughness: 0.5 }), 0, 4.0, 0);
  const bulb = new THREE.PointLight(0xFFE2B8, 22, 16, 2);
  bulb.position.set(0, 3.9, 0);
  lamp.add(bulb);
  zone.add(lamp);

  return zone;
}

/* --- 라운지 --- */
function buildLounge() {
  const zone = new THREE.Group();
  world.add(zone);

  const rug = new THREE.Mesh(
    Geo.rb(5.8, 0.05, 4.0, 0.7),
    new THREE.MeshStandardMaterial({ color: new THREE.Color('#C8E4CE'), roughness: 0.98 })
  );
  rug.position.set(-7.6, 0.028, 7.6);
  rug.receiveShadow = true;
  zone.add(rug);

  /* 소파 */
  const sofa = new THREE.Group();
  sofa.position.set(-8.6, 0, 9.0);
  sofa.rotation.y = Math.PI;
  const sofaMat = stdMat(C.mint, { roughness: 0.86 });
  put(sofa, Geo.rb(3.5, 0.55, 1.55, 0.26), sofaMat, 0, 0.5, 0);
  put(sofa, Geo.rb(3.5, 0.95, 0.45, 0.24), sofaMat, 0, 1.12, -0.56);
  put(sofa, Geo.rb(0.46, 0.82, 1.55, 0.22), sofaMat, -1.72, 0.88, 0);
  put(sofa, Geo.rb(0.46, 0.82, 1.55, 0.22), sofaMat, 1.72, 0.88, 0);
  put(sofa, Geo.rb(1.5, 0.24, 1.2, 0.12), stdMat('#C4E6D4'), -0.76, 0.86, 0.12);
  put(sofa, Geo.rb(1.5, 0.24, 1.2, 0.12), stdMat('#C4E6D4'), 0.76, 0.86, 0.12);
  put(sofa, Geo.rb(0.5, 0.42, 0.16, 0.14), stdMat('#F6C6B8'), -1.2, 1.18, -0.3, -0.25, 0.1);
  put(sofa, Geo.rb(0.44, 0.4, 0.16, 0.12), stdMat('#D9CBF1'), 1.05, 1.16, -0.3, -0.2, -0.12);
  zone.add(sofa);

  /* 티테이블 */
  const tea = new THREE.Group();
  tea.position.set(-7.1, 0, 7.3);
  put(tea, Geo.cyl(1.0, 1.0, 0.13, 36), stdMat('#F6D9BC', { roughness: 0.8 }), 0, 0.72, 0);
  put(tea, Geo.cyl(0.16, 0.2, 0.62, 18), stdMat('#EBC8A8'), 0, 0.36, 0);
  put(tea, Geo.cyl(0.62, 0.66, 0.08, 28), stdMat('#EBC8A8'), 0, 0.06, 0);
  makeMug(tea, -0.3, 0.87, 0.22, '#F49C86');
  makeMug(tea, 0.35, 0.87, -0.28, '#A9D8C8');
  put(tea, Geo.rb(0.5, 0.07, 0.36, 0.02), stdMat('#C5B8E8'), 0.1, 0.82, 0.4, 0, 0.5);
  makePlant(tea, -0.55, -0.45, 0.42, '#E8B79B');
  zone.add(tea);

  /* 바닥 방석 */
  [[-5.4, 7.4, '#EBD7F3'], [-9.7, 6.4, '#F7E3C9']].forEach(([x, z, color]) => {
    const cushion = put(zone, Geo.ball(0.62, 22), stdMat(color, { roughness: 0.9 }), x, 0.24, z);
    cushion.scale.set(1, 0.42, 1);
  });

  /* 작은 선반 + 화분 */
  const shelf = new THREE.Group();
  shelf.position.set(-11.9, 0, 8.4);
  put(shelf, Geo.rb(1.2, 1.5, 0.5, 0.08), stdMat('#E0C3A2'), 0, 0.78, 0);
  put(shelf, Geo.rb(1.1, 0.08, 0.46, 0.03), stdMat('#CFAA82'), 0, 1.5, 0);
  makeBook(shelf, -0.2, 1.0, 0.05, 0.5, 0.06, 0.34, '#F2A9A0');
  makeBook(shelf, -0.2, 1.08, 0.02, 0.46, 0.06, 0.32, '#9BC8E8', 0.1);
  zone.add(shelf);

  /* 플로어 램프 */
  const floorLamp = new THREE.Group();
  floorLamp.position.set(-10.4, 0, 6.2);
  put(floorLamp, Geo.cyl(0.06, 0.08, 2.4, 12), stdMat('#E7CFB7'), 0, 1.2, 0);
  put(floorLamp, Geo.cyl(0.42, 0.46, 0.08, 20), stdMat('#E7CFB7'), 0, 0.04, 0);
  put(floorLamp, Geo.cone(0.52, 0.5, 24, true), stdMat('#FBE3C8'), 0, 2.5, 0, Math.PI);
  put(floorLamp, Geo.ball(0.13, 14), new THREE.MeshStandardMaterial({ color: new THREE.Color('#FFF3D6'), emissive: new THREE.Color('#FFE7B8'), emissiveIntensity: 0.9 }), 0, 2.36, 0);
  const lampLight = new THREE.PointLight(0xFFE0B4, 14, 12, 2);
  lampLight.position.set(0, 2.3, 0);
  floorLamp.add(lampLight);
  zone.add(floorLamp);

  makePlant(zone, -6.4, 9.3, 1.0);

  return zone;
}

/* --- 생각하는 창가 --- */
function buildThinkZone() {
  const zone = new THREE.Group();
  world.add(zone);

  const rug = new THREE.Mesh(
    Geo.circle(3.1, 48),
    new THREE.MeshStandardMaterial({ color: new THREE.Color('#C3DEF2'), roughness: 0.98 })
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(7.6, 0.026, 7.4);
  rug.receiveShadow = true;
  zone.add(rug);

  /* 창문(독립형) */
  const win = new THREE.Group();
  win.position.set(7.2, 0, 9.35);
  win.rotation.y = Math.PI;
  const frameMat = stdMat('#FFF6EA', { roughness: 0.8 });
  put(win, Geo.rb(3.1, 2.7, 0.3, 0.1), frameMat, 0, 2.2, 0);
  const skyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(C.sky),
    emissive: new THREE.Color('#9FD4F2'),
    emissiveIntensity: 0.55,
    roughness: 0.35,
  });
  const sky = put(win, Geo.rb(2.7, 2.34, 0.36, 0.08), skyMat, 0, 2.2, 0);
  sky.castShadow = false;

  /* 창문 안쪽 풍경 — 양면에 그려 어느 쪽에서 봐도 하늘이 보이게 */
  const cloudMat = stdMat('#FFFFFF', { roughness: 1 });
  const sunMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#FFE7A8'), emissive: new THREE.Color('#FFD98A'), emissiveIntensity: 0.85, roughness: 0.6 });
  [0.21, -0.21].forEach((zz, i) => {
    const flip = i === 0 ? 1 : -1;
    put(win, Geo.ball(0.3, 18), cloudMat, -0.55 * flip, 2.68, zz);
    put(win, Geo.ball(0.22, 16), cloudMat, -0.25 * flip, 2.78, zz);
    put(win, Geo.ball(0.17, 14), cloudMat, -0.82 * flip, 2.8, zz);
    put(win, Geo.ball(0.2, 16), sunMat, 0.8 * flip, 1.72, zz);
    /* 창틀 격자 */
    put(win, Geo.rb(0.09, 2.34, 0.1, 0.03), frameMat, 0, 2.2, zz);
    put(win, Geo.rb(2.7, 0.09, 0.1, 0.03), frameMat, 0, 2.2, zz);
  });
  /* 커튼 */
  put(win, Geo.rb(0.44, 2.5, 0.26, 0.16), stdMat('#F9D9CF', { roughness: 0.95 }), -1.5, 2.2, 0.16);
  put(win, Geo.rb(0.44, 2.5, 0.26, 0.16), stdMat('#F9D9CF', { roughness: 0.95 }), 1.5, 2.2, 0.16);
  put(win, Geo.rb(3.5, 0.16, 0.5, 0.06), frameMat, 0, 0.9, 0.2);
  zone.add(win);

  /* 빈백 */
  const bean = put(zone, Geo.ball(1.0, 26), stdMat('#C6B0EA', { roughness: 0.95 }), 5.5, 0.5, 6.9);
  bean.scale.set(1, 0.55, 1);

  /* 큰 화분 */
  makePlant(zone, 10.0, 7.0, 1.55, '#E8B79B');
  makePlant(zone, 4.4, 8.9, 0.75, '#DCC3E8');

  /* 책 더미 */
  const stack = new THREE.Group();
  stack.position.set(4.2, 0, 7.2);
  [[0.6, 0.09, 0.44, '#F2A9A0'], [0.56, 0.08, 0.4, '#A9D8C8'], [0.5, 0.08, 0.38, '#F6D48F']].forEach(([w, h, d, color], i) => {
    makeBook(stack, 0, 0.05 + i * 0.09, 0, w, h, d, color, (i - 1) * 0.08);
  });
  zone.add(stack);

  return zone;
}

/* --- 빈 바닥 채우는 소품(독서 코너 · 수납장 · 화분) --- */
function buildFillers() {
  const g = new THREE.Group();
  world.add(g);

  /* 작은 독서 코너 */
  const rug = new THREE.Mesh(
    Geo.circle(1.55, 40),
    new THREE.MeshStandardMaterial({ color: new THREE.Color('#F5D6C1'), roughness: 0.98 })
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(-2.4, 0.026, 7.6);
  rug.receiveShadow = true;
  g.add(rug);

  const tbl = new THREE.Group();
  tbl.position.set(-2.4, 0, 7.6);
  put(tbl, Geo.cyl(0.62, 0.62, 0.12, 28), stdMat('#EFC9A4', { roughness: 0.8 }), 0, 0.66, 0);
  put(tbl, Geo.cyl(0.14, 0.18, 0.6, 16), stdMat('#E0C3A2'), 0, 0.33, 0);
  put(tbl, Geo.cyl(0.4, 0.42, 0.08, 20), stdMat('#E0C3A2'), 0, 0.06, 0);
  makeMug(tbl, -0.18, 0.82, 0.22, '#A9D8C8');
  makeBook(tbl, 0.1, 0.76, -0.14, 0.34, 0.05, 0.26, '#C9B6EE', 0.4);
  const smallPlant = makePlant(tbl, 0.26, -0.02, 0.34, '#E8B79B');
  smallPlant.position.set(0.26, 0.72, -0.02);
  g.add(tbl);

  [[-3.7, 7.9, '#E6D6F2'], [-1.2, 7.0, '#F7E2C2'], [-3.0, 6.5, '#CFE7DA']].forEach(([x, z, color]) => {
    const cushion = put(g, Geo.ball(0.58, 22), stdMat(color, { roughness: 0.92 }), x, 0.22, z);
    cushion.scale.set(1, 0.42, 1);
  });

  makePlant(g, 4.6, 3.3, 1.25, '#E8B79B');
  makePlant(g, -11.3, 2.4, 1.05, '#DCC3E8');

  /* 낮은 수납장 */
  const cab = new THREE.Group();
  cab.position.set(10.3, 0, 2.0);
  cab.rotation.y = -0.35;
  put(cab, Geo.rb(2.2, 0.92, 0.8, 0.1), stdMat('#E8CDB2', { roughness: 0.9 }), 0, 0.46, 0);
  put(cab, Geo.rb(2.26, 0.07, 0.86, 0.02), stdMat('#DCBB9A'), 0, 0.92, 0);
  [-0.5, 0.5].forEach((x) => {
    put(cab, Geo.rb(0.92, 0.62, 0.04, 0.02), stdMat('#F3DDC7'), x, 0.46, 0.41);
    put(cab, Geo.ball(0.05, 10), stdMat('#C9A57F'), x + 0.16, 0.46, 0.44);
  });
  const cabPlant = makePlant(cab, 0.7, -0.1, 0.4, '#E8B79B');
  cabPlant.position.set(0.68, 0.9, -0.12);
  g.add(cab);

  return g;
}

/* --- 높은 하늘 소품(구름) --- */
const clouds = [];
function buildClouds() {
  const cloudMat = stdMat('#FFFFFF', { roughness: 1 });
  [[-9, 8.2, -2, 1.0], [8.5, 9.0, -3, 1.2], [1, 8.6, 4, 0.85]].forEach(([x, y, z, s]) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.setScalar(s);
    put(g, Geo.ball(0.9, 20), cloudMat, 0, 0, 0);
    put(g, Geo.ball(0.65, 18), cloudMat, 1.05, -0.1, 0.1);
    put(g, Geo.ball(0.55, 16), cloudMat, -0.95, -0.15, -0.1);
    put(g, Geo.ball(0.5, 16), cloudMat, 0.35, 0.45, -0.15);
    g.children.forEach((m) => { m.castShadow = false; });
    scene.add(g);
    clouds.push({ group: g, baseX: x, speed: 0.12 + Math.random() * 0.12, phase: Math.random() * 10 });
  });
}

/* --- 반짝이는 먼지(파티클) --- */
let particles = null;
let particleBase = null;
function buildParticles() {
  const count = 110;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 30;
    positions[i * 3 + 1] = Math.random() * 12;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 24;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const tex = softDiscTexture('rgba(255,255,255,0.95)', 'rgba(255,255,255,0)');
  const material = new THREE.PointsMaterial({
    size: 0.42,
    map: tex,
    transparent: true,
    depthWrite: false,
    opacity: 0.38,
    sizeAttenuation: true,
    blending: THREE.AdditiveBlending,
  });
  particles = new THREE.Points(geometry, material);
  particleBase = positions.slice();
  scene.add(particles);
}

/* ----------------------------------------------------------
   6. 캐릭터 만들기
---------------------------------------------------------- */
function createKimbba() {
  const vis = new THREE.Group();
  const body = stdMat(C.red, { roughness: 0.62, metalness: 0.02 });

  /* ㄱ 모양 몸통 */
  put(vis, Geo.rb(0.74, 2.02, 0.74, 0.35), body, -0.52, 1.03, 0);
  put(vis, Geo.rb(1.86, 0.74, 0.74, 0.35), body, 0.15, 2.03, 0);

  /* 눈 · 입 · 볼 */
  const eyeGeo = Geo.ball(0.145, 20);
  const pupilGeo = Geo.ball(0.075, 16);
  const eyes = [];
  [-0.72, -0.32].forEach((x) => {
    put(vis, eyeGeo, stdMat('#FFFDF9', { roughness: 0.35 }), x, 1.48, 0.3);
    const pupil = put(vis, pupilGeo, stdMat('#3A2A26', { roughness: 0.3 }), x + 0.012, 1.47, 0.39);
    put(vis, Geo.ball(0.028, 10), stdMat('#FFFFFF', { roughness: 0.2 }), x + 0.05, 1.52, 0.44);
    eyes.push(pupil);
  });

  const mouth = put(vis, Geo.torus(0.1, 0.029, Math.PI, 18), stdMat('#8E3226', { roughness: 0.5 }), -0.52, 1.19, 0.37);
  mouth.rotation.z = Math.PI;

  [-1.0, -0.04].forEach((x) => {
    const blush = put(vis, Geo.ball(0.1, 14), stdMat(C.blush, { roughness: 0.85, transparent: true, opacity: 0.9 }), x, 1.25, 0.29);
    blush.scale.set(1, 0.78, 0.45);
  });

  /* 머리 위 새싹 */
  put(vis, Geo.cyl(0.026, 0.03, 0.18, 8), stdMat('#8FBE86', { roughness: 0.8 }), 1.02, 2.5, 0);
  const leaf = put(vis, Geo.ball(0.11, 14), stdMat('#9FD196', { roughness: 0.8 }), 0.94, 2.62, 0.02);
  leaf.scale.set(1.15, 0.7, 1);
  const leaf2 = put(vis, Geo.ball(0.09, 14), stdMat('#B4DFA9', { roughness: 0.8 }), 1.12, 2.66, 0);
  leaf2.scale.set(1.1, 0.65, 1);

  /* 짧은 팔 */
  const armL = put(vis, Geo.capsule(0.1, 0.2), body, -0.94, 1.14, 0, 0, 0, 0.5);
  const armR = put(vis, Geo.capsule(0.1, 0.2), body, -0.12, 1.12, 0, 0, 0, -0.5);
  armL.castShadow = armR.castShadow = true;

  return { group: vis, head: vis, eyes, eyeBase: eyes.map((e) => e.scale.clone()), height: 2.5 };
}

function createNyang() {
  const vis = new THREE.Group();
  const cream = stdMat('#FFF6E7', { roughness: 0.9 });
  const creamDark = stdMat('#F4E3CD', { roughness: 0.9 });

  /* 몸통 */
  const body = put(vis, Geo.ball(0.6, 26), cream, 0, 1.0, 0);
  body.scale.set(0.98, 1.08, 0.9);
  put(vis, Geo.ball(0.34, 20), stdMat('#FFFDF6', { roughness: 0.9 }), 0, 0.95, 0.36).scale.set(1, 1.05, 0.55);

  /* 다리 · 꼬리 */
  [[-0.26, 0.42], [0.26, 0.42]].forEach(([x, z]) => {
    put(vis, Geo.ball(0.17, 16), cream, x, 0.16, z).scale.set(1, 0.85, 1.15);
  });
  const tail = new THREE.Group();
  tail.position.set(-0.42, 0.85, -0.42);
  tail.rotation.set(0.2, 0, 0.5);
  put(tail, Geo.torus(0.32, 0.085, Math.PI * 1.15, 22), cream, 0, 0, 0, 0, Math.PI / 2, 0);
  vis.add(tail);

  /* 머리 */
  const head = new THREE.Group();
  head.position.set(0, 1.62, 0);
  put(head, Geo.ball(0.54, 26), cream, 0, 0.22, 0);
  [[-0.3, 0.62], [0.3, 0.62]].forEach(([x, y]) => {
    const ear = put(head, Geo.cone(0.18, 0.34, 18), cream, x, y, -0.02);
    ear.rotation.z = x < 0 ? 0.16 : -0.16;
    const inner = put(head, Geo.cone(0.1, 0.2, 14), stdMat('#F8C1B8', { roughness: 0.85 }), x, y - 0.04, 0.06);
    inner.rotation.z = x < 0 ? 0.16 : -0.16;
  });
  const eyes = [];
  [-0.2, 0.2].forEach((x) => {
    const pupil = put(head, Geo.ball(0.082, 16), stdMat('#3B2E2A', { roughness: 0.25 }), x, 0.24, 0.45);
    put(head, Geo.ball(0.03, 10), stdMat('#FFFFFF', { roughness: 0.2 }), x + 0.035, 0.28, 0.5);
    eyes.push(pupil);
  });
  const nose = put(head, Geo.cone(0.055, 0.06, 12), stdMat('#F2A6A0'), 0, 0.1, 0.5);
  nose.rotation.x = Math.PI;
  put(head, Geo.torus(0.045, 0.014, Math.PI, 12), stdMat('#C98D84'), -0.045, 0.05, 0.5).rotation.z = Math.PI;
  put(head, Geo.torus(0.045, 0.014, Math.PI, 12), stdMat('#C98D84'), 0.045, 0.05, 0.5).rotation.z = Math.PI;
  /* 수염 */
  [[-1, 0.06], [-1, -0.04], [1, 0.06], [1, -0.04]].forEach(([dir, dy]) => {
    const w = put(head, Geo.cyl(0.008, 0.008, 0.34, 6), stdMat('#E4D2BC'), dir * 0.42, 0.12 + dy, 0.42);
    w.rotation.z = Math.PI / 2 + dir * 0.22;
  });
  /* 이마 줄무늬 */
  [-0.12, 0, 0.12].forEach((x) => {
    put(head, Geo.rb(0.055, 0.12, 0.03, 0.01), creamDark, x, 0.62, 0.36);
  });
  vis.add(head);

  /* 주식 담당 느낌: 떠 있는 미니 차트 */
  const card = new THREE.Group();
  card.position.set(0.86, 1.5, 0.18);
  card.rotation.y = -0.25;
  put(card, Geo.rb(0.7, 0.52, 0.05, 0.04), stdMat('#FFFDF9', { roughness: 0.6 }), 0, 0, 0);
  [['#8FD3C0', 0.22, -0.16], ['#F2A9A0', 0.34, 0.02], ['#8FD3C0', 0.16, 0.19]].forEach(([color, h, x]) => {
    put(card, Geo.rb(0.1, h, 0.02, 0.01), stdMat(color, { roughness: 0.5 }), x, -0.14 + h / 2, 0.04);
  });
  vis.add(card);
  card.userData.float = true;

  return { group: vis, head, eyes, eyeBase: eyes.map((e) => e.scale.clone()), card, height: 2.4 };
}

function createResearch() {
  const vis = new THREE.Group();
  const bodyMat = stdMat('#A9E0D3', { roughness: 0.78 });
  const shellMat = stdMat('#C9F0E7', { roughness: 0.7 });

  put(vis, Geo.cyl(0.52, 0.58, 0.16, 24), stdMat('#EAF6F2', { roughness: 0.85 }), 0, 0.09, 0);
  put(vis, Geo.rb(0.94, 0.92, 0.74, 0.3), bodyMat, 0, 0.98, 0);
  put(vis, Geo.rb(0.52, 0.34, 0.1, 0.1), stdMat('#EAF6F2', { roughness: 0.8 }), 0, 1.0, 0.36);
  put(vis, Geo.ball(0.075, 14), new THREE.MeshStandardMaterial({ color: new THREE.Color('#8FD3C0'), emissive: new THREE.Color('#7FD2BA'), emissiveIntensity: 0.6, roughness: 0.4 }), 0, 1.02, 0.42);

  /* 팔 */
  put(vis, Geo.capsule(0.1, 0.26), bodyMat, -0.54, 1.02, 0.02, 0, 0, 0.34);
  put(vis, Geo.capsule(0.1, 0.26), bodyMat, 0.54, 1.02, 0.02, 0, 0, -0.34);

  /* 머리 */
  const head = new THREE.Group();
  head.position.set(0, 1.5, 0);
  put(head, Geo.rb(0.88, 0.72, 0.7, 0.28), shellMat, 0, 0.34, 0);
  put(head, Geo.rb(0.7, 0.36, 0.1, 0.14), stdMat(C.glass, { roughness: 0.25, metalness: 0.1 }), 0, 0.36, 0.32);
  const eyes = [];
  [-0.16, 0.16].forEach((x) => {
    const eye = put(head, Geo.ball(0.062, 14), new THREE.MeshStandardMaterial({ color: new THREE.Color('#9BF3DF'), emissive: new THREE.Color('#7FE8CF'), emissiveIntensity: 1.1, roughness: 0.3 }), x, 0.37, 0.375);
    eyes.push(eye);
  });
  put(head, Geo.cyl(0.11, 0.11, 0.12, 16), bodyMat, -0.48, 0.34, 0, 0, 0, Math.PI / 2);
  put(head, Geo.cyl(0.11, 0.11, 0.12, 16), bodyMat, 0.48, 0.34, 0, 0, 0, Math.PI / 2);
  put(head, Geo.cyl(0.026, 0.026, 0.24, 8), stdMat('#E4D2BC'), 0, 0.82, 0);
  put(head, Geo.ball(0.085, 14), stdMat('#FF9F8C', { roughness: 0.6 }), 0, 0.96, 0);
  vis.add(head);

  /* 돋보기 */
  const mag = new THREE.Group();
  mag.position.set(0.66, 1.12, 0.24);
  mag.rotation.set(0.3, 0.2, -0.35);
  put(mag, Geo.torus(0.16, 0.045, Math.PI * 2, 22), stdMat('#F2C46B', { roughness: 0.6 }), 0, 0, 0);
  put(mag, Geo.circle(0.14, 22), new THREE.MeshStandardMaterial({ color: new THREE.Color('#DCEFF7'), transparent: true, opacity: 0.5, roughness: 0.2 }), 0, 0, 0);
  put(mag, Geo.cyl(0.04, 0.04, 0.26, 10), stdMat('#F2C46B'), 0, -0.26, 0);
  vis.add(mag);

  return { group: vis, head, eyes, eyeBase: eyes.map((e) => e.scale.clone()), height: 2.6 };
}

function createOrganizer() {
  const vis = new THREE.Group();
  const yellow = stdMat('#FBE08F', { roughness: 0.85 });
  const yellowDeep = stdMat('#F2CE6E', { roughness: 0.85 });

  const body = put(vis, Geo.capsule(0.42, 0.5), yellow, 0, 0.72, 0);
  body.scale.set(1.05, 1, 0.95);
  put(vis, Geo.ball(0.3, 20), stdMat('#FDF1C7', { roughness: 0.9 }), 0, 0.72, 0.24).scale.set(1, 1.15, 0.42);

  /* 팔 · 발 */
  put(vis, Geo.capsule(0.1, 0.18), yellowDeep, -0.42, 0.82, 0.04, 0, 0, 0.45);
  put(vis, Geo.capsule(0.1, 0.18), yellowDeep, 0.42, 0.82, 0.04, 0, 0, -0.45);
  [[-0.17, 0.13], [0.17, 0.13]].forEach(([x, z]) => {
    put(vis, Geo.ball(0.14, 16), yellowDeep, x, 0.1, z).scale.set(1, 0.7, 1.2);
  });

  /* 머리 */
  const head = new THREE.Group();
  head.position.set(0, 1.28, 0);
  put(head, Geo.ball(0.47, 26), stdMat('#FDF0AE', { roughness: 0.85 }), 0, 0.36, 0);
  const eyes = [];
  [-0.16, 0.16].forEach((x) => {
    const pupil = put(head, Geo.ball(0.072, 16), stdMat('#3B2E2A', { roughness: 0.25 }), x, 0.4, 0.41);
    put(head, Geo.ball(0.026, 10), stdMat('#FFFFFF'), x + 0.03, 0.43, 0.45);
    eyes.push(pupil);
  });
  const smile = put(head, Geo.torus(0.085, 0.022, Math.PI, 16), stdMat('#B9812F', { roughness: 0.5 }), 0, 0.26, 0.42);
  smile.rotation.z = Math.PI;
  [-0.29, 0.29].forEach((x) => {
    put(head, Geo.ball(0.075, 12), stdMat('#F6B3AC', { transparent: true, opacity: 0.85, roughness: 0.9 }), x, 0.32, 0.36).scale.set(1, 0.75, 0.4);
  });
  /* 머리카락 한 줌 */
  put(head, Geo.ball(0.1, 14), stdMat('#F0D07C'), 0.0, 0.79, 0.06).scale.set(1.4, 0.8, 1);
  put(head, Geo.ball(0.075, 12), stdMat('#F0D07C'), 0.16, 0.76, 0.02);
  vis.add(head);

  /* 클립보드 */
  const clip = new THREE.Group();
  clip.position.set(0.6, 0.95, 0.3);
  clip.rotation.set(0.12, -0.3, -0.12);
  put(clip, Geo.rb(0.5, 0.62, 0.05, 0.03), stdMat('#FFFDF6', { roughness: 0.7 }), 0, 0, 0);
  put(clip, Geo.rb(0.2, 0.09, 0.07, 0.02), stdMat('#E9B06A'), 0, 0.32, 0.02);
  [0.18, 0.04, -0.1].forEach((y, i) => {
    put(clip, Geo.rb(0.34 - i * 0.04, 0.026, 0.012, 0.005), stdMat('#D9C9B8'), 0, y, 0.035);
  });
  vis.add(clip);

  /* 연필 */
  const pencil = put(vis, Geo.cyl(0.028, 0.028, 0.34, 10), stdMat('#F2A9A0'), -0.36, 1.3, 0.14);
  pencil.rotation.set(0.2, 0, 0.7);

  return { group: vis, head, eyes, eyeBase: eyes.map((e) => e.scale.clone()), height: 2.5 };
}

const CONTACT_TEX = softDiscTexture('rgba(116,84,64,0.85)', 'rgba(116,84,64,0)');

/* ----------------------------------------------------------
   7. 비서 컨트롤러
---------------------------------------------------------- */
class Assistant {
  constructor(def) {
    this.key = def.key;
    this.name = def.name;
    this.role = def.role;
    this.color = def.color;
    this.initial = def.initialChar;

    const built = def.build();
    this.vis = built.group;
    this.head = built.head;
    this.eyes = built.eyes || [];
    this.eyeBase = built.eyeBase || [];
    this.card = built.card || null;
    this.height = built.height || 2.4;

    this.vis.scale.setScalar(1.1);
    this.node = new THREE.Group();
    this.node.add(this.vis);

    const contact = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 1.7),
      new THREE.MeshBasicMaterial({ map: CONTACT_TEX, transparent: true, depthWrite: false, opacity: 0.6 })
    );
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.012;
    this.node.add(contact);
    this.node.userData.agentKey = this.key;
    this.vis.traverse((child) => { child.userData.agentKey = this.key; });

    const tag = nameTagSprite(this.name, this.color);
    tag.position.set(0, this.height + 0.62, 0);
    this.tag = tag;
    this.node.add(tag);

    const ring = new THREE.Mesh(
      Geo.torus(0.72, 0.045, Math.PI * 2, 32),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(this.color), emissive: new THREE.Color(this.color), emissiveIntensity: 0.35, roughness: 0.5 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.07;
    ring.visible = false;
    this.ring = ring;
    this.node.add(ring);

    scene.add(this.node);

    this.walkT = Math.random() * 6;
    this.phase = Math.random() * Math.PI * 2;
    this.blinkTimer = 1.5 + Math.random() * 3;
    this.blinkAnim = 0;
    this.anchor = { x: 0, z: 0, rot: 0 };
    this.state = 'meeting';
    this.selected = false;
  }

  setState(state) {
    if (!ANCHORS[state]) return;
    this.state = state;
    releaseSlots(this.key);
    const list = occupancy[state];
    list.push(this.key);
    this.anchor = ANCHORS[state][list.indexOf(this.key) % ANCHORS[state].length];
  }

  placeNow() {
    this.node.position.set(this.anchor.x, 0, this.anchor.z);
    this.node.rotation.y = this.anchor.rot;
  }

  update(dt, t) {
    const pos = this.node.position;
    const dx = this.anchor.x - pos.x;
    const dz = this.anchor.z - pos.z;
    const dist = Math.hypot(dx, dz);

    if (dist > 0.045) {
      const speed = 2.35;
      const step = Math.min(dist, speed * dt);
      pos.x += (dx / dist) * step;
      pos.z += (dz / dist) * step;
      this.walkT += step * 5.4;
      pos.y = Math.abs(Math.sin(this.walkT)) * 0.13;
      const want = Math.atan2(dx, dz);
      this.node.rotation.y = dampAngle(this.node.rotation.y, want, 9, dt);
      this.vis.rotation.z = Math.sin(this.walkT) * 0.07;
      this.vis.rotation.x = -0.03;
    } else {
      pos.x = this.anchor.x;
      pos.z = this.anchor.z;
      pos.y = Math.sin(t * 1.7 + this.phase) * 0.045 + 0.015;
      this.node.rotation.y = dampAngle(this.node.rotation.y, this.anchor.rot, 5.5, dt);
      this.vis.rotation.z += (0 - this.vis.rotation.z) * Math.min(1, dt * 6);
      this.vis.rotation.x += (0 - this.vis.rotation.x) * Math.min(1, dt * 6);
    }

    /* 고개 끄덕임 */
    if (this.head) {
      const nodSpeed = this.state === 'meeting' ? 1.9 : 1.35;
      this.head.rotation.x = Math.sin(t * nodSpeed + this.phase) * 0.05 - 0.01;
      this.head.rotation.y = Math.sin(t * 0.63 + this.phase) * 0.045;
    }

    /* 눈 깜박임 */
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0 && this.blinkAnim <= 0) {
      this.blinkTimer = 2.2 + Math.random() * 3.4;
      this.blinkAnim = 0.16;
    }
    if (this.blinkAnim > 0) {
      this.blinkAnim -= dt;
      const k = Math.max(0, Math.sin(((0.16 - this.blinkAnim) / 0.16) * Math.PI));
      this.eyes.forEach((eye, i) => {
        const base = this.eyeBase[i] || { x: 1, y: 1, z: 1 };
        eye.scale.set(base.x, base.y * (1 - k * 0.88) + 0.02, base.z);
      });
    }

    /* 미니 차트 카드 둥실 */
    if (this.card) {
      this.card.position.y = 1.5 + Math.sin(t * 1.9 + this.phase) * 0.07;
      this.card.rotation.y = -0.25 + Math.sin(t * 0.9 + this.phase) * 0.16;
    }

    /* 선택 링 */
    if (this.ring) {
      this.ring.rotation.z += dt * 0.8;
      this.ring.position.y = 0.07 + Math.sin(t * 2.5) * 0.012;
      const s = 1 + Math.sin(t * 3) * 0.02;
      this.ring.scale.set(s, s, 1);
    }

    /* 이름표가 카메라를 향하도록 */
    this.tag.position.y = this.height + 0.62 + Math.sin(t * 1.5 + this.phase) * 0.03;
  }
}

function dampAngle(current, target, lambda, dt) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

const occupancy = { working: [], searching: [], meeting: [], resting: [], thinking: [] };
function releaseSlots(key) {
  Object.values(occupancy).forEach((list) => {
    const i = list.indexOf(key);
    if (i >= 0) list.splice(i, 1);
  });
}

const AGENTS = {
  kimbba: { key: 'kimbba', name: '김빠', role: '메인 비서', color: '#E2543F', initialChar: 'ㄱ', build: createKimbba },
  cat: { key: 'cat', name: '냥이', role: '주식·시황', color: '#D79A4B', initialChar: '냥', build: createNyang },
  research: { key: 'research', name: '리서치', role: '자료 조사', color: '#3FA796', initialChar: 'R', build: createResearch },
  organizer: { key: 'organizer', name: '정리', role: '문서·정리', color: '#D9A62E', initialChar: '정', build: createOrganizer },
};

const assistants = {};
const assistantOrder = ['kimbba', 'cat', 'research', 'organizer'];

/* ----------------------------------------------------------
   8. 씬 조립
---------------------------------------------------------- */
buildBase();
buildWorkZone();
buildSearchZone();
buildMeetingZone();
buildLounge();
buildThinkZone();
buildFillers();
buildClouds();
buildParticles();

const initialStates = { kimbba: 'meeting', cat: 'working', research: 'searching', organizer: 'working' };
assistantOrder.forEach((key) => {
  const def = AGENTS[key];
  const a = new Assistant(def);
  assistants[key] = a;
  const savedState = loadJSON(STORAGE.states, null);
  const state = (savedState && STATES[savedState[key]]) ? savedState[key] : initialStates[key];
  a.setState(state);
  a.placeNow();
});

/* ----------------------------------------------------------
   9. 카메라 컨트롤
---------------------------------------------------------- */
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.minDistance = 16;
controls.maxDistance = 96;
controls.minPolarAngle = 0.28;
controls.maxPolarAngle = Math.PI * 0.455;
controls.target.set(0, 1.55, 0.4);
controls.enablePan = false;
controls.rotateSpeed = 0.75;
controls.zoomSpeed = 0.85;

const CAM_BASE = new THREE.Vector3(19, 16.5, 23.5);

/* 방 전체가 화면에 들어오도록 거리 계산 */
const ROOM_CORNERS = (() => {
  const xs = [-13.4, 13.4];
  const ys = [-1.45, 3.8];
  const zs = [-10.4, 10.4];
  const pts = [];
  xs.forEach((x) => ys.forEach((y) => zs.forEach((z) => pts.push(new THREE.Vector3(x, y, z)))));
  return pts;
})();
const VIEW_TARGET = new THREE.Vector3(0, 1.1, 0.3);

function frameCamera(immediate = true, useBase = true) {
  const rect = stageEl.getBoundingClientRect();
  const aspect = Math.max(0.35, rect.width / Math.max(1, rect.height));
  camera.aspect = aspect;
  camera.updateProjectionMatrix();

  const dir = (useBase || camera.position.lengthSq() < 1)
    ? CAM_BASE.clone().normalize()
    : camera.position.clone().sub(controls.target).normalize();
  if (!Number.isFinite(dir.x) || dir.lengthSq() < 0.5) dir.copy(CAM_BASE).normalize();

  let dist = 46;
  const v = new THREE.Vector3();
  for (let i = 0; i < 7; i += 1) {
    camera.position.copy(VIEW_TARGET).addScaledVector(dir, dist);
    camera.lookAt(VIEW_TARGET);
    camera.updateMatrixWorld(true);
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    let maxX = 0;
    let maxY = 0;
    for (const p of ROOM_CORNERS) {
      v.copy(p).project(camera);
      maxX = Math.max(maxX, Math.abs(v.x));
      maxY = Math.max(maxY, Math.abs(v.y));
    }
    const k = Math.max(maxX / 0.96, maxY / 0.92, 0.4);
    dist *= k;
    if (Math.abs(k - 1) < 0.004) break;
  }

  camera.position.copy(VIEW_TARGET).addScaledVector(dir, dist);
  camera.lookAt(VIEW_TARGET);
  controls.target.copy(VIEW_TARGET);
  controls.update();
  if (immediate) renderer.render(scene, camera);
}

function resize() {
  const rect = stageEl.getBoundingClientRect();
  const w = Math.max(1, Math.floor(rect.width));
  const h = Math.max(1, Math.floor(rect.height));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  frameCamera(false, false);
}

/* ----------------------------------------------------------
   10. 저장소 · 채팅 · 보드 UI
---------------------------------------------------------- */
function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed === null || parsed === undefined ? fallback : parsed;
  } catch (err) {
    return fallback;
  }
}
function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    /* 저장 공간이 없어도 화면은 계속 동작합니다 */
  }
}

const nowISO = () => new Date().toISOString();
const uid = () => Math.random().toString(36).slice(2, 9);
const fmtTime = (iso) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

const SEED_CHAT = [
  { id: uid(), who: 'kimbba', text: '오늘 회의 시작할게요. 안건은 세 가지예요 — 오전 브리핑 정리, 자료 조사 결과 공유, 저녁 루틴 점검.', at: offsetISO(-14) },
  { id: uid(), who: 'cat', text: '시황은 제가 맡을게요. 지수 흐름이랑 주요 공시만 짧게 추렸습니다. 길게 쓰면 안 읽으시더라고요.', at: offsetISO(-13) },
  { id: uid(), who: 'research', text: '찾아본 자료 12건 중에서 4건만 남겼어요. 출처 링크까지 붙여 뒀습니다.', at: offsetISO(-11) },
  { id: uid(), who: 'organizer', text: '할 일 보드에 옮겨 뒀어요. 마감 있는 항목부터 위로 올렸습니다.', at: offsetISO(-9) },
  { id: uid(), who: 'kimbba', text: '@전체 이 순서로 진행할게요. 궁금한 건 여기서 바로 물어봐 주세요.', at: offsetISO(-8) },
];

function offsetISO(minutes) {
  return new Date(Date.now() - minutes * 60000).toISOString();
}

const SEED_TASKS = [
  { id: uid(), title: '오전 브리핑 초안 만들기', assignee: 'cat', status: 'doing' },
  { id: uid(), title: '회의 안건 3개로 정리', assignee: 'organizer', status: 'todo' },
  { id: uid(), title: '자료 조사 결과 비교표로 묶기', assignee: 'research', status: 'todo' },
  { id: uid(), title: '사무실 가구 배치 확정', assignee: 'kimbba', status: 'done' },
];

let chat = loadJSON(STORAGE.chat, null);
if (!Array.isArray(chat) || chat.length === 0) {
  chat = SEED_CHAT;
  saveJSON(STORAGE.chat, chat);
}

let tasks = loadJSON(STORAGE.tasks, null);
if (!Array.isArray(tasks) || tasks.length === 0) {
  tasks = SEED_TASKS;
  saveJSON(STORAGE.tasks, tasks);
}

const chatLog = document.getElementById('chat-log');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const boardEl = document.getElementById('board');
const taskForm = document.getElementById('task-form');
const taskInput = document.getElementById('task-input');
const taskAssignee = document.getElementById('task-assignee');
const chipsEl = document.getElementById('status-chips');
const toastEl = document.getElementById('zone-toast');

function escapeHTML(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function withMentions(htmlSafeText) {
  return htmlSafeText.replace(/(@[가-힣A-Za-z]+)/g, '<span class="mention-tag">$1</span>');
}

function agentMeta(who) {
  if (who === 'me') return { name: '사장님', role: '나', color: '#6B7BB5', initialChar: '나', isMe: true };
  return AGENTS[who] || { name: '비서', role: '', color: '#B0A199', initialChar: '?', isMe: false };
}

function messageHTML(msg) {
  const meta = agentMeta(msg.who);
  const avatarStyle = meta.color;
  return `
    <div class="msg ${meta.isMe ? 'is-me' : ''}" data-id="${msg.id}">
      <div class="avatar ${meta.isMe ? 'is-me' : ''}" style="${meta.isMe ? '' : `background:${avatarStyle}`}">${escapeHTML(meta.initialChar)}</div>
      <div class="msg-main">
        <div class="msg-head">
          <span class="msg-name">${escapeHTML(meta.name)}</span>
          ${meta.isMe ? '' : `<span class="msg-role">${escapeHTML(meta.role)}</span>`}
          <span class="msg-time">${fmtTime(msg.at)}</span>
        </div>
        <div class="bubble">${withMentions(escapeHTML(msg.text))}</div>
      </div>
    </div>`;
}

function scrollChatToEnd() {
  chatLog.scrollTop = chatLog.scrollHeight;
}

function renderChat() {
  const dateLabel = new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' });
  chatLog.innerHTML = `<div class="day-divider">오늘 · ${escapeHTML(dateLabel)}</div>` + chat.map(messageHTML).join('');
  scrollChatToEnd();
}

function appendChatMessage(msg) {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = messageHTML(msg).trim();
  chatLog.appendChild(wrapper.firstElementChild);
  scrollChatToEnd();
}

const TYPING_ID = 'typing-indicator';
function showTyping(who) {
  removeTyping();
  const meta = agentMeta(who);
  const el = document.createElement('div');
  el.className = 'msg';
  el.id = TYPING_ID;
  el.innerHTML = `
    <div class="avatar" style="background:${meta.color}">${escapeHTML(meta.initialChar)}</div>
    <div class="msg-main">
      <div class="msg-head">
        <span class="msg-name">${escapeHTML(meta.name)}</span>
        <span class="msg-role">${escapeHTML(meta.role)}</span>
      </div>
      <div class="bubble"><span class="typing"><i></i><i></i><i></i></span></div>
    </div>`;
  chatLog.appendChild(el);
  scrollChatToEnd();
}
function removeTyping() {
  const el = document.getElementById(TYPING_ID);
  if (el) el.remove();
}

const REPLIES = {
  kimbba: [
    '네, 확인했어요. 오늘 안으로 정리해서 다시 말씀드릴게요.',
    '알겠습니다. 바로 반영할게요. 다른 비서들에게도 같이 공유해 둘게요.',
    '그 건은 냥이랑 리서치가 각각 보던 부분이라, 둘 의견 합쳐서 한 장으로 정리해 드릴게요.',
    '지금 회의 중이에요. 5분 안에 요약해서 올려 드릴게요.',
  ],
  cat: [
    '시황은 방금 확인했어요. 큰 흐름은 무난하고, 오후에 변동성이 커질 수 있습니다.',
    '관심 목록은 세 개로 줄여 뒀어요. 급하게 쫓지 않아도 될 것 같습니다.',
    '지수랑 거래량만 짧게 짚어 드릴게요. 길게 쓰면 안 읽으시더라고요.',
  ],
  research: [
    '자료 12건 중에서 남긴 건 4건이에요. 출처는 각주에 붙여 뒀습니다.',
    '비슷한 결론의 자료가 두 개 더 있었어요. 하나로 묶어서 요약했습니다.',
    '작년 사례가 있어요. 비교표로 만들어 둘까요?',
  ],
  organizer: [
    '할 일 보드에 옮겨 뒀어요. 마감 있는 것부터 위로 올렸습니다.',
    '문서는 회의 → 정리 순서로 넘겨 주시면 바로 손봅니다.',
    '오늘 남은 항목 세 개예요. 하나는 제가 먼저 끝내 둘게요.',
  ],
};

const replyCursor = { kimbba: 0, cat: 0, research: 0, organizer: 0 };

function replyFrom(who, inputText) {
  const pool = REPLIES[who] || REPLIES.kimbba;
  let text = pool[replyCursor[who] % pool.length];
  replyCursor[who] += 1;
  if (/안녕|반가|하이/.test(inputText)) text = '네, 부르셨어요? 오늘 회의는 준비돼 있어요.';
  else if (/고마|감사/.test(inputText)) text = '별말씀을요. 다음 것도 바로 챙길게요.';
  else if (/회의|안건/.test(inputText)) text = '회의실에 안건 올려 뒀어요. 순서 바꿀까요?';
  return text;
}

function sendMessage(rawText) {
  const text = rawText.trim();
  if (!text) return;
  const msg = { id: uid(), who: 'me', text, at: nowISO() };
  chat.push(msg);
  saveJSON(STORAGE.chat, chat);
  appendChatMessage(msg);

  /* 멘션에 따라 답하는 비서 결정 (데모용 로컬 응답) */
  const mentioned = assistantOrder.filter((key) => text.includes(`@${AGENTS[key].name}`));
  const toAll = text.includes('@전체');
  const target = toAll || mentioned.length === 0 ? 'kimbba' : mentioned[0];

  if (toAll) {
    setTimeout(() => showTyping(target), 380);
  } else {
    setTimeout(() => showTyping(target), 420);
  }
  const delay = 1150 + Math.random() * 700;
  setTimeout(() => {
    removeTyping();
    const reply = { id: uid(), who: target, text: replyFrom(target, text), at: nowISO() };
    chat.push(reply);
    saveJSON(STORAGE.chat, chat);
    appendChatMessage(reply);
  }, delay);
}

/* --- 할 일 보드 --- */
const STATUS_COLUMNS = [
  { key: 'todo', label: '대기' },
  { key: 'doing', label: '진행 중' },
  { key: 'done', label: '완료' },
];

function renderBoard() {
  boardEl.innerHTML = STATUS_COLUMNS.map((col) => {
    const items = tasks.filter((t) => t.status === col.key);
    return `
      <section class="col" data-status="${col.key}">
        <header class="col-head">
          <span class="col-dot"></span>
          <span>${col.label}</span>
          <span class="col-count">${items.length}</span>
        </header>
        <div class="cards">
          ${items.map(taskCardHTML).join('')}
        </div>
      </section>`;
  }).join('');
  wireBoardEvents();
}

function taskCardHTML(task) {
  const meta = AGENTS[task.assignee] || AGENTS.kimbba;
  const idx = STATUS_COLUMNS.findIndex((c) => c.key === task.status);
  return `
    <article class="task" draggable="true" data-id="${task.id}" data-status="${task.status}">
      <div class="task-body">
        <div class="task-title">${escapeHTML(task.title)}</div>
        <div class="task-meta">
          <span class="who-chip"><span class="who-dot" style="background:${meta.color}"></span>${escapeHTML(meta.name)}</span>
        </div>
      </div>
      <div class="task-actions">
        <button class="icon-btn" data-act="prev" ${idx === 0 ? 'disabled' : ''} aria-label="이전 상태로">‹</button>
        <button class="icon-btn" data-act="next" ${idx === STATUS_COLUMNS.length - 1 ? 'disabled' : ''} aria-label="다음 상태로">›</button>
        <button class="icon-btn" data-act="del" aria-label="삭제">×</button>
      </div>
    </article>`;
}

function moveTask(id, dir) {
  const task = tasks.find((t) => t.id === id);
  if (!task) return;
  const idx = STATUS_COLUMNS.findIndex((c) => c.key === task.status);
  const next = idx + dir;
  if (next < 0 || next >= STATUS_COLUMNS.length) return;
  task.status = STATUS_COLUMNS[next].key;
  if (task.status === 'doing') {
    const key = assistantOrder.includes(task.assignee) ? task.assignee : null;
    if (key) setAssistantState(key, 'working', { silent: true });
  }
  saveJSON(STORAGE.tasks, tasks);
  renderBoard();
}

function setTaskStatus(id, status) {
  const task = tasks.find((t) => t.id === id);
  if (!task || task.status === status) return;
  task.status = status;
  saveJSON(STORAGE.tasks, tasks);
  renderBoard();
}

function wireBoardEvents() {
  boardEl.querySelectorAll('.task').forEach((card) => {
    card.addEventListener('dragstart', (e) => {
      card.classList.add('is-dragging');
      e.dataTransfer.setData('text/plain', card.dataset.id);
      e.dataTransfer.effectAllowed = 'move';
    });
    card.addEventListener('dragend', () => card.classList.remove('is-dragging'));
    card.querySelectorAll('.icon-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = card.dataset.id;
        if (btn.dataset.act === 'prev') moveTask(id, -1);
        if (btn.dataset.act === 'next') moveTask(id, 1);
        if (btn.dataset.act === 'del') {
          tasks = tasks.filter((t) => t.id !== id);
          saveJSON(STORAGE.tasks, tasks);
          renderBoard();
        }
      });
    });
  });

  boardEl.querySelectorAll('.col').forEach((col) => {
    col.addEventListener('dragover', (e) => {
      e.preventDefault();
      col.classList.add('is-over');
    });
    col.addEventListener('dragleave', () => col.classList.remove('is-over'));
    col.addEventListener('drop', (e) => {
      e.preventDefault();
      col.classList.remove('is-over');
      const id = e.dataTransfer.getData('text/plain');
      if (id) setTaskStatus(id, col.dataset.status);
    });
  });
}

/* --- 비서 상태 UI --- */
const picker = document.createElement('div');
picker.className = 'state-picker';
picker.id = 'state-picker';
document.getElementById('statusbar').appendChild(picker);

let openKey = null;

function renderStatus() {
  chipsEl.innerHTML = assistantOrder.map((key) => {
    const meta = AGENTS[key];
    const a = assistants[key];
    const st = STATES[a.state];
    return `
      <button class="status-chip ${openKey === key ? 'is-open' : ''}" data-key="${key}" type="button" aria-expanded="${openKey === key}">
        <span class="status-face" style="background:${meta.color}">${escapeHTML(meta.initialChar)}</span>
        <span class="status-text">
          <span class="status-name">${escapeHTML(meta.name)}</span>
          <span class="status-state" title="${escapeHTML(st.zone)}">${escapeHTML(st.label)}</span>
        </span>
      </button>`;
  }).join('');

  chipsEl.querySelectorAll('.status-chip').forEach((btn) => {
    btn.addEventListener('click', () => togglePicker(btn.dataset.key));
  });

  if (openKey) {
    const meta = AGENTS[openKey];
    const current = assistants[openKey].state;
    picker.innerHTML = `
      <div class="state-picker-head">${escapeHTML(meta.name)} : 어디로 보낼까요? <span class="now">지금 ${escapeHTML(STATES[current].zone)}</span></div>
      <div class="state-grid" style="color:${meta.color}">
        ${Object.entries(STATES).map(([key, st]) => `
          <button class="state-btn ${current === key ? 'is-current' : ''}" data-state="${key}" type="button">
            <span class="dot" style="background:${st.color}"></span>
            ${escapeHTML(st.label)}
          </button>`).join('')}
      </div>`;
    picker.querySelectorAll('.state-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        setAssistantState(openKey, btn.dataset.state);
      });
    });
    picker.classList.add('is-open');
  } else {
    picker.classList.remove('is-open');
    picker.innerHTML = '';
  }

  assistantOrder.forEach((key) => {
    assistants[key].ring.visible = openKey === key;
  });
}

function togglePicker(key) {
  openKey = openKey === key ? null : key;
  renderStatus();
  if (openKey) picker.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

let toastTimer = null;
function toast(text) {
  toastEl.textContent = text;
  toastEl.hidden = false;
  requestAnimationFrame(() => toastEl.classList.add('is-on'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('is-on');
    setTimeout(() => { toastEl.hidden = true; }, 240);
  }, 1800);
}

function setAssistantState(key, state, opts = {}) {
  const a = assistants[key];
  if (!a || !STATES[state]) return;
  const changed = a.state !== state;
  a.setState(state);
  const saved = loadJSON(STORAGE.states, {}) || {};
  saved[key] = state;
  saveJSON(STORAGE.states, saved);
  renderStatus();
  if (changed && !opts.silent) {
    toast(`${AGENTS[key].name} → ${STATES[state].zone}`);
  }
  if (changed) {
    /* 이동할 때 살짝 튀어 오르는 느낌 */
    a.walkT = 0;
  }
}

/* ----------------------------------------------------------
   11. 이벤트 연결
---------------------------------------------------------- */
document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => switchTab(tab.dataset.tab));
});

function switchTab(name) {
  document.querySelectorAll('.tab').forEach((tab) => {
    const on = tab.dataset.tab === name;
    tab.classList.toggle('is-active', on);
    tab.setAttribute('aria-selected', String(on));
  });
  document.querySelectorAll('.pane').forEach((pane) => {
    pane.classList.toggle('is-active', pane.id === `pane-${name}`);
  });
  if (name === 'board') renderBoard();
  saveJSON(STORAGE.tab, name);
}

document.querySelectorAll('.mention').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tag = btn.dataset.mention;
    const start = chatInput.selectionStart == null ? chatInput.value.length : chatInput.selectionStart;
    const value = chatInput.value;
    const insert = (start > 0 && !value.slice(0, start).endsWith(' ') ? ' ' : '') + tag + ' ';
    const end = chatInput.selectionEnd == null ? start : chatInput.selectionEnd;
    chatInput.value = value.slice(0, start) + insert + value.slice(end);
    const pos = start + insert.length;
    chatInput.focus();
    chatInput.setSelectionRange(pos, pos);
    chatInput.dispatchEvent(new Event('input'));
  });
});

chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = chatInput.value;
  chatInput.value = '';
  chatInput.style.height = 'auto';
  sendMessage(text);
});

chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    chatForm.requestSubmit();
  }
});

chatInput.addEventListener('input', () => {
  chatInput.style.height = 'auto';
  chatInput.style.height = `${Math.min(110, chatInput.scrollHeight)}px`;
});

taskAssignee.innerHTML = assistantOrder.map((key) => `<option value="${key}">${AGENTS[key].name}</option>`).join('');

taskForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const title = taskInput.value.trim();
  if (!title) return;
  tasks.push({ id: uid(), title, assignee: taskAssignee.value, status: 'todo' });
  saveJSON(STORAGE.tasks, tasks);
  taskInput.value = '';
  renderBoard();
  boardEl.scrollTop = 0;
});

document.getElementById('reset-view').addEventListener('click', () => frameCamera(true, true));

/* 3D 캐릭터 클릭 */
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downX = 0;
let downY = 0;

renderer.domElement.addEventListener('pointerdown', (e) => {
  downX = e.clientX;
  downY = e.clientY;
});

renderer.domElement.addEventListener('pointerup', (e) => {
  if (Math.hypot(e.clientX - downX, e.clientY - downY) > 8) return;
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(assistantOrder.map((key) => assistants[key].node), true);
  if (!hits.length) return;
  let node = hits[0].object;
  while (node && !node.userData.agentKey) node = node.parent;
  if (node && node.userData.agentKey) {
    openKey = node.userData.agentKey;
    renderStatus();
    if (window.innerWidth <= 900) {
      document.getElementById('statusbar').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    picker.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
});

renderer.domElement.addEventListener('pointermove', (e) => {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(assistantOrder.map((key) => assistants[key].node), true);
  renderer.domElement.style.cursor = hits.length ? 'pointer' : 'grab';
});

/* ----------------------------------------------------------
   12. 렌더 루프
---------------------------------------------------------- */
const clock = new THREE.Clock();
let elapsed = 0;

function tick() {
  const dt = Math.min(0.05, clock.getDelta());
  elapsed += dt;

  assistantOrder.forEach((key) => assistants[key].update(dt, elapsed));

  clouds.forEach((c) => {
    c.group.position.x = c.baseX + Math.sin(elapsed * c.speed + c.phase) * 1.6;
    c.group.position.y += Math.sin(elapsed * 0.6 + c.phase) * 0.0009;
  });

  if (particles) {
    const pos = particles.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      let y = pos.getY(i) + dt * 0.16;
      if (y > 12) y = 0;
      pos.setY(i, y);
      pos.setX(i, pos.getX(i) + Math.sin(elapsed * 0.4 + i) * dt * 0.05);
    }
    pos.needsUpdate = true;
    particles.rotation.y = Math.sin(elapsed * 0.05) * 0.05;
  }

  controls.update();
  renderer.render(scene, camera);
  if (window.__pickleOffice && !window.__pickleOffice.ready) window.__pickleOffice.ready = true;
}

/* ----------------------------------------------------------
   13. 시작
---------------------------------------------------------- */
renderChat();
renderBoard();
renderStatus();
resize();
frameCamera(false, true);

window.__pickleOffice = { ready: false, errors: errorLines, counts: { assistants: assistantOrder.length } };
renderer.setAnimationLoop(tick);

if ('ResizeObserver' in window) {
  new ResizeObserver(() => resize()).observe(stageEl);
} else {
  window.addEventListener('resize', resize);
}
window.addEventListener('orientationchange', () => setTimeout(resize, 180));

const savedTab = loadJSON(STORAGE.tab, 'chat');
switchTab(savedTab === 'board' ? 'board' : 'chat');

