/* ==========================================================
   피클 오피스 · app.js
   아늑한 3D 클레이 미니어처 도서관 서재 + 서재 채팅 + 할 일 보드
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
   빈티지 서재: 오크·월넛 원목, 세이지/딥그린, 버건디·머스터드 포인트
---------------------------------------------------------- */
const C = {
  /* 바깥 배경 · 바닥 */
  bgLight: '#F7E9CE',
  bgEdge: '#B78C61',
  slab: '#563722',
  slabDeep: '#3F2717',
  floor: '#A8794E',
  rim: '#7E5535',

  /* 벽 · 목재 */
  plaster: '#F1E4CB',
  wainscot: '#DCC19B',
  oak: '#C08A57',
  oakLight: '#DFB285',
  oakDeep: '#9C6739',
  walnut: '#6B4526',
  walnutDeep: '#4C301C',
  walnutSoft: '#7E5637',

  /* 포인트 색 */
  cream: '#FBF1DC',
  paper: '#FFF9EC',
  brass: '#B3873F',
  brassLight: '#D6B173',
  glassGreen: '#2F5A46',
  sage: '#8CA17C',
  sageDeep: '#4E6552',
  burgundy: '#7C3F3A',
  burgundySoft: '#95605A',
  mustard: '#C79A42',
  terracotta: '#B4653F',
  ink: '#4A3527',
  red: '#D45B44',
  rose: '#E8A79A',
  blush: '#F0A697',
  glass: '#2C4A5E',
};

/* 책등 색 — 빈티지 서재 팔레트 */
const BOOKS = [
  '#8C3B36', '#3E5A46', '#C08A3E', '#3C4F63', '#A85C3A', '#DCCBA4',
  '#6E7F5A', '#5A4257', '#9A6B3F', '#7E8F72', '#A84A3C', '#8E7A4E',
];
const BOOKS_SOFT = ['#B9805E', '#9C7A4E', '#7E8A6A', '#A9764F', '#CDB488', '#8B5A46', '#6D7C6A'];

function stdMat(color, opts = {}) {
  const {
    roughness = 0.92,
    metalness = 0.0,
    emissive = null,
    emissiveIntensity = 0.3,
    transparent = false,
    opacity = 1,
    side = THREE.FrontSide,
  } = opts;
  const m = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness,
    metalness,
    transparent,
    opacity,
    side,
    flatShading: false,
  });
  if (emissive) {
    m.emissive = new THREE.Color(emissive);
    m.emissiveIntensity = emissiveIntensity;
  }
  return m;
}

/* 같은 색·옵션의 재질은 한 번만 만들어 씁니다 (책 수백 권 대비) */
const matCache = new Map();
function matOf(color, opts = {}) {
  const key = `${color}|${opts.roughness ?? ''}|${opts.metalness ?? ''}|${opts.emissive ?? ''}|${opts.emissiveIntensity ?? ''}|${opts.side ?? ''}`;
  let m = matCache.get(key);
  if (!m) {
    m = stdMat(color, opts);
    matCache.set(key, m);
  }
  return m;
}

const Geo = {
  rb: (w, h, d, r = 0.12) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, Math.min(w, h, d) / 2.05)),
  ball: (r, seg = 24) => new THREE.SphereGeometry(r, seg, Math.max(12, Math.round(seg / 2))),
  cyl: (rt, rb, h, seg = 28, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open),
  capsule: (r, len) => new THREE.CapsuleGeometry(r, len, 6, 16),
  cone: (r, h, seg = 22, open = false) => new THREE.ConeGeometry(r, h, seg, 1, open),
  torus: (r, t, arc = Math.PI * 2, seg = 26) => new THREE.TorusGeometry(r, t, 10, seg, arc),
  plane: (w, h) => new THREE.PlaneGeometry(w, h),
  circle: (r, seg = 40) => new THREE.CircleGeometry(r, seg),
  circleArc: (r, seg = 30, start = 0, len = Math.PI) => new THREE.CircleGeometry(r, seg, start, len),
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
   2. 캔버스 텍스처 (이름표 · 바닥 명판 · 마루 · 배경)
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
  const w = 210;
  const h = 74;
  const tex = makeCanvasTexture(w, h, (ctx) => {
    ctx.fillStyle = 'rgba(255,250,238,0.95)';
    roundRect(ctx, 5, 13, w - 10, h - 26, 22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(107,69,38,0.32)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(33, h / 2, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3E2C20';
    ctx.font = `800 27px ${KFONT}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 52, h / 2 + 1);
  });
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false })
  );
  sprite.scale.set(1.62, 1.62 * (h / w), 1);
  sprite.renderOrder = 5;
  return sprite;
}

/* 바닥 구역 명판 — 서재의 놋쇠·나무 안내판 느낌 */
function floorLabelMesh(text, color) {
  const w = 340;
  const h = 112;
  const tex = makeCanvasTexture(w, h, (ctx) => {
    ctx.fillStyle = 'rgba(255,249,235,0.94)';
    roundRect(ctx, 8, 12, w - 16, h - 24, 30);
    ctx.fill();
    ctx.strokeStyle = 'rgba(107,69,38,0.30)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(44, h / 2, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(62,44,32,0.92)';
    ctx.font = `800 33px ${KFONT}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 64, h / 2 + 2);
  });
  const mesh = new THREE.Mesh(
    Geo.plane(2.6, 0.86),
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

/* 램프 불빛 번짐 (따뜻한 할로) */
const GLOW_TEX = softDiscTexture('rgba(255,214,150,0.85)', 'rgba(255,214,150,0)');
function makeGlow(parent, x, y, z, s = 1.2, opacity = 0.42) {
  const sp = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: GLOW_TEX,
      color: 0xFFD08E,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  sp.position.set(x, y, z);
  sp.scale.set(s, s, 1);
  sp.renderOrder = 3;
  parent.add(sp);
  return sp;
}

/* 오크 마루 — 널판 이음새와 나뭇결 */
function woodFloorTexture() {
  const tex = makeCanvasTexture(640, 640, (ctx, w, h) => {
    ctx.fillStyle = '#B4855A';
    ctx.fillRect(0, 0, w, h);
    const rows = 7;
    const plankH = h / rows;
    const tones = ['#BC8E62', '#B08256', '#C4956A', '#A87A4F', '#B6885C', '#BF9168'];
    for (let row = 0; row < rows; row += 1) {
      const y = row * plankH;
      let x = -((row % 3) * 120);
      while (x < w) {
        const segW = 120 + rnd() * 150;
        ctx.fillStyle = tones[(row * 3 + Math.floor(rnd() * 6)) % tones.length];
        ctx.fillRect(x, y, segW, plankH);
        /* 나뭇결 */
        for (let g = 0; g < 4; g += 1) {
          const gy = y + 9 + rnd() * (plankH - 18);
          ctx.strokeStyle = `rgba(86,55,34,${0.05 + rnd() * 0.05})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(x + 6, gy);
          ctx.bezierCurveTo(x + segW * 0.32, gy + 3, x + segW * 0.68, gy - 3, x + segW - 6, gy + 1);
          ctx.stroke();
        }
        /* 세로 이음새 */
        ctx.strokeStyle = 'rgba(52,32,16,0.30)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + plankH);
        ctx.stroke();
        x += segW;
      }
      ctx.strokeStyle = 'rgba(52,32,16,0.28)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4.6, 3.5);
  return tex;
}

/* 바깥 배경 — 따뜻한 램프 불빛이 번지는 서재 벽 느낌 */
function backdropTexture() {
  return makeCanvasTexture(512, 512, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.33, 30, w * 0.5, h * 0.55, 400);
    g.addColorStop(0, C.bgLight);
    g.addColorStop(0.42, '#EEDCC0');
    g.addColorStop(0.76, '#D5B58C');
    g.addColorStop(1, C.bgEdge);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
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
scene.background = backdropTexture();
scene.fog = new THREE.Fog(C.bgEdge, 64, 118);

const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 240);

const hemi = new THREE.HemisphereLight(0xFFEDD6, 0x6B4A32, 0.9);
scene.add(hemi);

const ambient = new THREE.AmbientLight(0xFFE6C6, 0.36);
scene.add(ambient);

const keyLight = new THREE.DirectionalLight(0xFFE9C6, 1.9);
keyLight.position.set(14, 21, 12);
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

const fillLight = new THREE.DirectionalLight(0xCBDCEA, 0.34);
fillLight.position.set(-14, 9, -10);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xFFCB9C, 0.34);
rimLight.position.set(-6, 7, 16);
scene.add(rimLight);

/* 바깥 바닥 그림자 */
{
  const shadowTex = softDiscTexture('rgba(120,84,52,0.5)', 'rgba(120,84,52,0)');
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
  working: { label: '열람 구역', short: '열람', color: '#B4653F', at: [-7.0, -4.6] },
  searching: { label: '서가 구역', short: '서가', color: '#4E6552', at: [6.4, -4.4] },
  meeting: { label: '세미나 테이블', short: '세미나', color: '#7C4A42', at: [0, 2.6] },
  resting: { label: '북카페 라운지', short: '라운지', color: '#96702F', at: [-7.6, 7.4] },
  thinking: { label: '창가 독서존', short: '독서', color: '#52707E', at: [7.6, 7.2] },
};

const STATES = {
  working: { label: '열람', zone: ZONES.working.label, color: ZONES.working.color },
  searching: { label: '서가', zone: ZONES.searching.label, color: ZONES.searching.color },
  meeting: { label: '세미나', zone: ZONES.meeting.label, color: ZONES.meeting.color },
  resting: { label: '라운지', zone: ZONES.resting.label, color: ZONES.resting.color },
  thinking: { label: '독서', zone: ZONES.thinking.label, color: ZONES.thinking.color },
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
    { x: -9.6, z: -4.15, rot: faceTo(-9.6, -4.15, -9.6, -5.75) },
    { x: -6.8, z: -4.15, rot: faceTo(-6.8, -4.15, -6.8, -5.75) },
    { x: -4.0, z: -4.15, rot: faceTo(-4.0, -4.15, -4.0, -5.75) },
    { x: -2.0, z: -3.95, rot: faceTo(-2.0, -3.95, -2.0, -3.05) },
  ],
  searching: [
    { x: 3.5, z: -2.15, rot: faceTo(3.5, -2.15, 3.5, -3.5) },
    { x: 6.0, z: -5.5, rot: faceTo(6.0, -5.5, 6.2, -8.3) },
    { x: 9.6, z: -3.55, rot: faceTo(9.6, -3.55, 9.6, -4.9) },
    { x: 11.4, z: -5.6, rot: faceTo(11.4, -5.6, 11.4, -8.3) },
  ],
  meeting: meetingSlots,
  resting: [
    { x: -10.3, z: 7.9, rot: faceTo(-10.3, 7.9, -8.5, 9.0) },
    { x: -5.2, z: 7.5, rot: faceTo(-5.2, 7.5, -8.5, 8.8) },
    { x: -8.5, z: 6.0, rot: faceTo(-8.5, 6.0, -8.5, 8.4) },
    { x: -4.9, z: 9.3, rot: faceTo(-4.9, 9.3, -8.5, 9.0) },
  ],
  thinking: [
    { x: 7.7, z: 6.2, rot: faceTo(7.7, 6.2, 9.6, 9.4) },
    { x: 10.6, z: 7.2, rot: faceTo(10.6, 7.2, 11.15, 9.4) },
    { x: 5.0, z: 6.7, rot: faceTo(5.0, 6.7, 6.2, 7.3) },
    { x: 11.7, z: 6.0, rot: faceTo(11.7, 6.0, 11.15, 9.4) },
  ],
};

/* ----------------------------------------------------------
   5. 방 만들기
---------------------------------------------------------- */
const world = new THREE.Group();
scene.add(world);

/* --- 벽면 --- */
function buildBackWall() {
  const wallZ = -9.98;
  const wall = put(
    world,
    Geo.rb(27.2, 4.3, 0.4, 0.1),
    matOf(C.plaster, { roughness: 0.96 }),
    0,
    2.15,
    wallZ
  );
  wall.castShadow = false;

  /* 걸레받이 · 허리선 · 왕관몰딩 (원목) */
  const wood = matOf(C.walnut, { roughness: 0.82 });
  const woodLight = matOf(C.walnutSoft, { roughness: 0.84 });
  put(world, Geo.rb(27.2, 1.12, 0.12, 0.04), matOf(C.wainscot, { roughness: 0.9 }), 0, 0.56, wallZ + 0.22);
  put(world, Geo.rb(27.3, 0.13, 0.2, 0.05), wood, 0, 1.16, wallZ + 0.26);
  put(world, Geo.rb(27.4, 0.22, 0.52, 0.07), woodLight, 0, 0.11, wallZ + 0.34);
  put(world, Geo.rb(27.3, 0.2, 0.5, 0.07), wood, 0, 4.22, wallZ + 0.3);

  /* 벽 패널 홈 — 허리선 아래 세로 기둥 */
  const grooves = [-12.2, -10.0, -7.8, -5.6, -3.4, -1.2, 1.0, 3.2, 5.4, 7.6, 9.8, 12.0];
  grooves.forEach((x) => {
    put(world, Geo.rb(0.09, 1.0, 0.06, 0.02), woodLight, x, 0.62, wallZ + 0.28);
  });

  /* 벽면 아치형 창 — 서재 가운데쯤, 창가 벤치와 함께 */
  makeArchWindow(world, -0.65, wallZ + 0.34, { width: 4.4, sill: 1.0, height: 3.0, rotY: 0 });
  put(world, Geo.rb(3.8, 0.16, 0.92, 0.06), matOf(C.oak, { roughness: 0.8 }), -0.65, 0.74, -9.18);
  put(world, Geo.rb(0.16, 0.72, 0.86, 0.04), matOf(C.walnut, { roughness: 0.85 }), -2.45, 0.36, -9.18);
  put(world, Geo.rb(0.16, 0.72, 0.86, 0.04), matOf(C.walnut, { roughness: 0.85 }), 1.15, 0.36, -9.18);
  put(world, Geo.rb(0.52, 0.12, 0.72, 0.08), matOf(C.burgundySoft, { roughness: 0.95 }), -1.55, 0.86, -9.18);
  put(world, Geo.rb(0.52, 0.12, 0.72, 0.08), matOf('#7E8C6A', { roughness: 0.95 }), 0.25, 0.86, -9.18);
  makeBookStack(world, 0.72, 0.82, -9.16, { count: 2, size: 0.7 });
}

/* --- 바닥 · 테두리 · 구역 명판 --- */
function buildBase() {
  const slab = put(world, Geo.rb(26.4, 1.36, 20.4, 0.5), matOf(C.slab, { roughness: 0.95 }), 0, -0.68, 0);
  slab.receiveShadow = true;

  const floorTex = woodFloorTexture();
  const floor = new THREE.Mesh(
    Geo.plane(25.7, 19.7),
    new THREE.MeshStandardMaterial({ map: floorTex, color: new THREE.Color('#FFFFFF'), roughness: 0.84 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.008, 0);
  floor.receiveShadow = true;
  world.add(floor);

  buildBackWall();

  /* 원목 테두리 (벽 쪽은 벽이 가림) */
  const rimMat = matOf(C.rim, { roughness: 0.9 });
  const rimTop = matOf(C.walnutSoft, { roughness: 0.86 });
  put(world, Geo.rb(26.6, 0.72, 0.5, 0.2), rimMat, 0, 0.36, 10.02);
  put(world, Geo.rb(0.5, 0.72, 20.6, 0.2), rimMat, -13.02, 0.36, 0);
  put(world, Geo.rb(0.5, 0.72, 20.6, 0.2), rimMat, 13.02, 0.36, 0);
  put(world, Geo.rb(26.7, 0.1, 0.62, 0.04), rimTop, 0, 0.74, 10.02);
  put(world, Geo.rb(0.62, 0.1, 20.7, 0.04), rimTop, -13.02, 0.74, 0);
  put(world, Geo.rb(0.62, 0.1, 20.7, 0.04), rimTop, 13.02, 0.74, 0);

  /* 구역 바닥 명판 */
  const labels = {
    working: [-7.0, -2.55],
    searching: [6.4, -1.55],
    meeting: [0, -0.85],
    resting: [-7.6, 5.0],
    thinking: [8.6, 4.9],
  };
  Object.entries(labels).forEach(([key, [x, z]]) => {
    const mesh = floorLabelMesh(ZONES[key].label, ZONES[key].color);
    mesh.position.set(x, 0.062, z);
    world.add(mesh);
  });
}

/* ----------------------------------------------------------
   6. 소품 헬퍼
---------------------------------------------------------- */
const BOOK_GEO = new RoundedBoxGeometry(1, 1, 1, 2, 0.05);

function makeBook(parent, x, y, z, w, h, d, color, ry = 0, opts = {}) {
  const mesh = new THREE.Mesh(BOOK_GEO, matOf(color, { roughness: 0.88 }));
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  mesh.castShadow = opts.shadow !== false;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/* 책 더미 — 곳곳에 쌓인 알록달록한 책 */
function makeBookStack(parent, x, y, z, opts = {}) {
  const { count = 4, size = 1, ry = 0, palette = BOOKS, spread = 0.05 } = opts;
  let yy = y;
  for (let i = 0; i < count; i += 1) {
    const w = (0.48 + rnd() * 0.2) * size;
    const d = (0.34 + rnd() * 0.14) * size;
    const h = (0.08 + rnd() * 0.035) * size;
    makeBook(
      parent,
      x + (rnd() - 0.5) * spread * size,
      yy + h / 2,
      z + (rnd() - 0.5) * spread * size,
      w,
      h,
      d,
      pick(palette),
      ry + (rnd() - 0.5) * 0.35,
      { shadow: false }
    );
    yy += h + 0.004;
  }
  return yy;
}

/* 펼쳐진 책 */
function makeOpenBook(parent, x, y, z, ry = 0, scale = 1, coverColor = null) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  g.scale.setScalar(scale);
  const paper = matOf(C.paper, { roughness: 0.95 });
  put(g, Geo.rb(0.78, 0.035, 0.54, 0.015), matOf(coverColor || pick(BOOKS), { roughness: 0.82 }), 0, 0.018, 0);
  put(g, Geo.rb(0.36, 0.03, 0.5, 0.01), paper, -0.19, 0.04, 0, 0, 0, -0.075);
  put(g, Geo.rb(0.36, 0.03, 0.5, 0.01), paper, 0.19, 0.04, 0, 0, 0, 0.075);
  /* 글줄 */
  for (let i = 0; i < 5; i += 1) {
    const zz = -0.16 + i * 0.08;
    put(g, Geo.rb(0.26, 0.008, 0.014, 0.004), matOf('#B9A98C', { roughness: 0.9 }), -0.19, 0.058, zz);
    put(g, Geo.rb(0.26, 0.008, 0.014, 0.004), matOf('#B9A98C', { roughness: 0.9 }), 0.19, 0.058, zz);
  }
  parent.add(g);
  return g;
}

function makeMug(parent, x, y, z, color = '#E4D3B6') {
  put(parent, Geo.cyl(0.105, 0.09, 0.17, 20), matOf(color, { roughness: 0.55 }), x, y, z);
  const handle = put(parent, Geo.torus(0.075, 0.022, Math.PI * 1.5, 16), matOf(color, { roughness: 0.55 }), x + 0.1, y, z);
  handle.rotation.z = -Math.PI / 2;
}

function makePlant(parent, x, z, scale = 1, potColor = C.terracotta) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  put(g, Geo.cyl(0.34, 0.26, 0.44, 22), matOf(potColor, { roughness: 0.88 }), 0, 0.22, 0);
  put(g, Geo.cyl(0.36, 0.35, 0.08, 22), matOf(potColor, { roughness: 0.88 }), 0, 0.44, 0);
  const leafMat = matOf('#6F8A5E', { roughness: 0.88 });
  const leafMat2 = matOf('#87A070', { roughness: 0.88 });
  put(g, Geo.ball(0.3, 18), leafMat, 0, 0.72, 0);
  put(g, Geo.ball(0.22, 16), leafMat2, 0.22, 0.9, 0.08);
  put(g, Geo.ball(0.19, 16), leafMat2, -0.2, 0.95, -0.06);
  put(g, Geo.ball(0.16, 16), stdMat('#9BB184', { roughness: 0.85 }), 0.02, 1.12, 0.02);
  parent.add(g);
  return g;
}

/* 러그 — 짜임 결이 있는 한 장의 천 (테두리 무늬 포함) */
function rugCanvas(w, d, inner, border, accent, round = false) {
  const W = 440;
  const H = Math.max(150, Math.round((W * d) / w));
  return makeCanvasTexture(W, H, (ctx) => {
    ctx.clearRect(0, 0, W, H);
    const m = Math.round(Math.min(W, H) * 0.1);
    if (round) {
      ctx.fillStyle = border;
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, Math.min(W, H) / 2 - 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = inner;
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, Math.min(W, H) / 2 - m, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, Math.min(W, H) / 2 - m * 0.55, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = accent;
      const n = 28;
      for (let i = 0; i < n; i += 1) {
        const a = (i / n) * Math.PI * 2;
        const rr = Math.min(W, H) / 2 - m * 0.78;
        ctx.beginPath();
        ctx.arc(W / 2 + Math.cos(a) * rr, H / 2 + Math.sin(a) * rr, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = border;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = inner;
      ctx.fillRect(m, m, W - 2 * m, H - 2 * m);
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 3;
      ctx.strokeRect(m + 9, m + 9, W - 2 * m - 18, H - 2 * m - 18);
      ctx.globalAlpha = 1;
      ctx.fillStyle = accent;
      const n = Math.max(6, Math.round(W / 32));
      for (let i = 0; i < n; i += 1) {
        const t = (i + 0.5) / n;
        ctx.beginPath();
        ctx.arc(t * W, m * 0.52, 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(t * W, H - m * 0.52, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    /* 천의 씨실·날실 결 */
    ctx.globalAlpha = 0.06;
    ctx.strokeStyle = '#3A2418';
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 6) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y < H; y += 6) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });
}

function makeRug(parent, x, z, w, d, inner, border, accent = '#8E5F49', opts = {}) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  if (opts.rotY) g.rotation.y = opts.rotY;
  const edge = new THREE.Mesh(Geo.rb(w, 0.022, d, 0.1), stdMat(border, { roughness: 0.98 }));
  edge.position.y = 0.012;
  edge.receiveShadow = true;
  g.add(edge);
  const tex = rugCanvas(w, d, inner, border, accent);
  const face = new THREE.Mesh(
    Geo.plane(w - 0.04, d - 0.04),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.97, transparent: true })
  );
  face.rotation.x = -Math.PI / 2;
  face.position.y = 0.026;
  face.receiveShadow = true;
  g.add(face);
  parent.add(g);
  return g;
}

/* 러그 (원형) */
function makeRoundRug(parent, x, z, r, inner, border, accent = '#C79A42') {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const edge = new THREE.Mesh(Geo.circle(r, 56), stdMat(border, { roughness: 0.98 }));
  edge.rotation.x = -Math.PI / 2;
  edge.position.y = 0.014;
  edge.receiveShadow = true;
  g.add(edge);
  const tex = rugCanvas(r * 2, r * 2, inner, border, accent, true);
  const face = new THREE.Mesh(
    Geo.plane(r * 2 - 0.05, r * 2 - 0.05),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.97, transparent: true })
  );
  face.rotation.x = -Math.PI / 2;
  face.position.y = 0.028;
  face.receiveShadow = true;
  g.add(face);
  parent.add(g);
  return g;
}

/* 도서관 스탠드 — 초록 갓 뱅커스 램프 */
function makeBankerLamp(parent, x, y, z, opts = {}) {
  const { light = 0, rotY = 0, shade = C.glassGreen, scale = 1 } = opts;
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  g.scale.setScalar(scale);
  const brass = matOf(C.brass, { roughness: 0.36, metalness: 0.5 });
  put(g, Geo.rb(0.36, 0.05, 0.26, 0.03), brass, 0, 0.025, 0);
  put(g, Geo.cyl(0.028, 0.028, 0.3, 10), brass, 0, 0.18, -0.03);
  put(g, Geo.cyl(0.05, 0.05, 0.05, 12), brass, 0, 0.34, -0.03);
  const shadeM = matOf(shade, { roughness: 0.34, metalness: 0.15, emissive: shade, emissiveIntensity: 0.16, side: THREE.DoubleSide });
  put(g, Geo.rb(0.5, 0.15, 0.3, 0.07), shadeM, 0.05, 0.42, 0);
  const glow = put(
    g,
    Geo.rb(0.4, 0.035, 0.22, 0.02),
    new THREE.MeshStandardMaterial({ color: '#FFF4D8', emissive: '#FFD79B', emissiveIntensity: 1.5, roughness: 0.5 }),
    0.05,
    0.34,
    0
  );
  glow.castShadow = false;
  makeGlow(g, 0.05, 0.3, 0.02, 1.0, 0.34);
  if (light > 0) {
    const pl = new THREE.PointLight(0xFFC98E, light, 4.2, 2);
    pl.position.set(0.05, 0.26, 0.06);
    g.add(pl);
  }
  parent.add(g);
  return g;
}

/* 플로어 스탠드 */
function makeFloorLamp(parent, x, z, opts = {}) {
  const { light = 6, shade = '#F2DFBE' } = opts;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const brass = matOf(C.brass, { roughness: 0.4, metalness: 0.45 });
  put(g, Geo.cyl(0.3, 0.34, 0.07, 20), brass, 0, 0.04, 0);
  put(g, Geo.cyl(0.045, 0.05, 2.1, 12), brass, 0, 1.1, 0);
  put(g, Geo.cone(0.5, 0.52, 24, true), matOf(shade, { roughness: 0.9, side: THREE.DoubleSide }), 0, 2.35, 0);
  put(g, Geo.cyl(0.16, 0.16, 0.06, 14), brass, 0, 2.62, 0);
  const bulb = put(
    g,
    Geo.ball(0.13, 14),
    new THREE.MeshStandardMaterial({ color: '#FFF6DC', emissive: '#FFDAA0', emissiveIntensity: 1.4, roughness: 0.4 }),
    0,
    2.18,
    0
  );
  bulb.castShadow = false;
  makeGlow(g, 0, 2.2, 0, 2.1, 0.4);
  if (light > 0) {
    const pl = new THREE.PointLight(0xFFCF9A, light, 10, 2);
    pl.position.set(0, 2.1, 0);
    g.add(pl);
  }
  parent.add(g);
  return g;
}

/* 펜던트 조명 */
function makePendantLamp(parent, x, z, opts = {}) {
  const { y = 4.0, top = 5.5, light = 10, dist = 15, shade = '#EAD5AF' } = opts;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const brass = matOf(C.brass, { roughness: 0.42, metalness: 0.4 });
  put(g, Geo.cyl(0.014, 0.014, top - y, 8), matOf(C.walnutDeep, { roughness: 0.7 }), 0, (top + y) / 2, 0);
  put(g, Geo.cyl(0.06, 0.04, 0.1, 12), brass, 0, y + 0.44, 0);
  put(g, Geo.cone(0.62, 0.52, 28, true), matOf(shade, { roughness: 0.92, side: THREE.DoubleSide }), 0, y + 0.2, 0);
  put(g, Geo.torus(0.60, 0.03, Math.PI * 2, 26), brass, 0, y + 0.46, 0).rotation.x = Math.PI / 2;
  const bulb = put(
    g,
    Geo.ball(0.13, 14),
    new THREE.MeshStandardMaterial({ color: '#FFF6DC', emissive: '#FFD79B', emissiveIntensity: 1.5, roughness: 0.4 }),
    0,
    y,
    0
  );
  bulb.castShadow = false;
  makeGlow(g, 0, y + 0.02, 0, 2.4, 0.36);
  if (light > 0) {
    const pl = new THREE.PointLight(0xFFCB92, light, dist, 2);
    pl.position.set(0, y - 0.05, 0);
    g.add(pl);
  }
  parent.add(g);
  return g;
}

/* 아치형 창문 — 안쪽에서 보이는 따뜻한 오후 풍경 */
function makeArchWindow(parent, x, z, opts = {}) {
  const { width = 4.2, sill = 0.95, height = 2.8, rotY = 0, curtains = false, mullions = true, view = true } = opts;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;

  const frame = matOf(C.walnut, { roughness: 0.8 });
  const trim = matOf(C.oakLight, { roughness: 0.82 });
  const r = width / 2;
  const rectH = Math.max(0.6, height - r);

  const glassMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#FFE6BA'),
    emissive: new THREE.Color('#FFC987'),
    emissiveIntensity: 0.62,
    roughness: 0.42,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
  });
  const rectGlass = put(g, Geo.plane(width - 0.22, rectH), glassMat, 0, sill + rectH / 2, 0.015);
  rectGlass.castShadow = false;
  const topGlass = put(g, Geo.circleArc(r - 0.11, 30, 0, Math.PI), glassMat, 0, sill + rectH, 0.015);
  topGlass.castShadow = false;

  /* 창 안쪽 풍경 — 언덕 · 해 · 구름 (유리 앞쪽에 얇게 얹어 어느 각도에서도 보이게) */
  const hillFar = matOf('#C8A470', { roughness: 0.95, emissive: '#B98A55', emissiveIntensity: 0.2 });
  const hillNear = matOf('#B08F5E', { roughness: 0.95, emissive: '#A47B48', emissiveIntensity: 0.18 });
  const sunMat = new THREE.MeshStandardMaterial({ color: '#FFEFC0', emissive: '#FFD98A', emissiveIntensity: 1.1, roughness: 0.6, side: THREE.DoubleSide });
  const cloudMat = matOf('#FFF3D8', { roughness: 1, emissive: '#FFE9C4', emissiveIntensity: 0.3 });

  if (view) {
    put(g, Geo.ball(r * 0.66, 18), hillFar, -r * 0.24, sill + 0.05, 0.035).scale.set(1.9, 0.4, 0.08);
    put(g, Geo.ball(r * 0.46, 16), hillNear, r * 0.28, sill + 0.03, 0.045).scale.set(1.7, 0.34, 0.07);
    put(g, Geo.circle(0.26, 22), sunMat, r * 0.42, sill + rectH * 0.56, 0.045);
    put(g, Geo.ball(0.2, 14), cloudMat, -r * 0.3, sill + rectH * 0.68, 0.05).scale.set(1.7, 0.6, 0.06);
    put(g, Geo.ball(0.13, 12), cloudMat, -r * 0.1, sill + rectH * 0.72, 0.05).scale.set(1.5, 0.6, 0.06);
  }

  /* 창틀 */
  put(g, Geo.rb(0.17, rectH + 0.1, 0.22, 0.05), frame, -r, sill + rectH / 2, 0.04);
  put(g, Geo.rb(0.17, rectH + 0.1, 0.22, 0.05), frame, r, sill + rectH / 2, 0.04);
  put(g, Geo.torus(r, 0.075, Math.PI, 32), frame, 0, sill + rectH, 0.04);
  put(g, Geo.rb(width + 0.5, 0.18, 0.46, 0.06), trim, 0, sill - 0.04, 0.08);
  if (mullions) {
    [1, -1].forEach((side) => {
      put(g, Geo.rb(0.055, rectH + r * 0.62, 0.07, 0.02), frame, 0, sill + rectH * 0.5, 0.05 * side);
      put(g, Geo.rb(width - 0.3, 0.05, 0.07, 0.02), frame, 0, sill + rectH * 0.52, 0.05 * side);
      put(g, Geo.torus(r * 0.5, 0.045, Math.PI, 20), frame, 0, sill + rectH - r * 0.02, 0.05 * side);
    });
  }
  if (curtains) {
    const curtain = matOf('#E2CDA6', { roughness: 0.97 });
    put(g, Geo.rb(0.34, height + 0.08, 0.22, 0.14), curtain, -r - 0.22, sill + height / 2 - 0.02, 0.13);
    put(g, Geo.rb(0.34, height + 0.08, 0.22, 0.14), curtain, r + 0.22, sill + height / 2 - 0.02, 0.13);
    put(g, Geo.cyl(0.035, 0.035, width + 1.0, 10), matOf(C.brass, { roughness: 0.45, metalness: 0.4 }), 0, sill + height + 0.06, 0.13, 0, 0, Math.PI / 2);
  }
  parent.add(g);
  return g;
}

/* 키 큰 원목 책장 */
function buildBookcase(parent, opt = {}) {
  const o = Object.assign(
    {
      x: 0,
      z: 0,
      width: 6,
      height: 3.6,
      depth: 0.8,
      rows: 4,
      rotY: 0,
      bayTarget: 3.0,
      tone: C.oakDeep,
      backTone: '#4A2E1B',
      decor: true,
    },
    opt
  );
  const g = new THREE.Group();
  g.position.set(o.x, 0, o.z);
  g.rotation.y = o.rotY;
  parent.add(g);

  const frameM = matOf(o.tone, { roughness: 0.86 });
  const frameM2 = matOf(C.oak, { roughness: 0.88 });
  put(g, Geo.rb(o.width, o.height, 0.12, 0.04), matOf(o.backTone, { roughness: 0.94 }), 0, o.height / 2, -o.depth / 2 + 0.07);
  put(g, Geo.rb(0.18, o.height + 0.14, o.depth, 0.05), frameM, -o.width / 2 + 0.09, o.height / 2 + 0.07, 0);
  put(g, Geo.rb(0.18, o.height + 0.14, o.depth, 0.05), frameM, o.width / 2 - 0.09, o.height / 2 + 0.07, 0);
  put(g, Geo.rb(o.width + 0.26, 0.18, o.depth + 0.14, 0.06), frameM2, 0, o.height + 0.09, 0.03);
  put(g, Geo.rb(o.width + 0.1, 0.2, o.depth + 0.06, 0.06), frameM2, 0, 0.1, 0.01);

  const innerW = o.width - 0.36;
  const bays = Math.max(1, Math.round(o.width / o.bayTarget));
  const bayW = innerW / bays;
  for (let i = 1; i < bays; i += 1) {
    put(g, Geo.rb(0.1, o.height - 0.26, o.depth - 0.14, 0.03), frameM, -innerW / 2 + i * bayW, o.height / 2, 0.02);
  }

  const usable = o.height - 0.34;
  const gap = usable / o.rows;
  for (let r = 0; r < o.rows; r += 1) {
    const y = 0.2 + r * gap;
    put(g, Geo.rb(innerW + 0.06, 0.075, o.depth - 0.08, 0.025), frameM2, 0, y, 0.01);
    for (let b = 0; b < bays; b += 1) {
      const left = -innerW / 2 + b * bayW + 0.09;
      const right = left + bayW - 0.18;
      fillShelfRow(g, left, right, y + 0.038, o.depth, gap);
    }
  }

  /* 책장 위 소품 */
  if (o.decor) {
    makeBookStack(g, -o.width * 0.32, o.height + 0.2, 0.02, { count: 3, size: 0.85, palette: BOOKS });
    makeMug(g, o.width * 0.3, o.height + 0.28, 0.02, '#C08E5E');
  }
  return g;
}

function fillShelfRow(g, left, right, y, depth, gap) {
  const maxH = Math.min(0.6, gap - 0.16);
  const zFront = depth / 2 - 0.04;
  let x = left;
  while (x < right - 0.14) {
    const roll = rnd();
    if (roll < 0.07) {
      x += 0.12 + rnd() * 0.12;
      continue;
    }
    if (roll < 0.17) {
      /* 눕혀 쌓은 책 */
      const sw = 0.32 + rnd() * 0.12;
      const sd = 0.26 + rnd() * 0.08;
      const n = 2 + Math.floor(rnd() * 3);
      let yy = y + 0.015;
      for (let i = 0; i < n; i += 1) {
        const h = 0.06 + rnd() * 0.03;
        makeBook(g, x + sw / 2, yy + h / 2, zFront - sd / 2, sw, h, sd, pick(BOOKS), (rnd() - 0.5) * 0.14, { shadow: false });
        yy += h;
      }
      x += sw + 0.07;
      continue;
    }
    const w = 0.19 + rnd() * 0.14;
    const h = Math.max(0.28, Math.min(maxH, 0.4 + rnd() * 0.2));
    const d = 0.26 + rnd() * 0.08;
    makeBook(g, x + w / 2, y + h / 2, zFront - d / 2, w, h, d, pick(BOOKS), (rnd() - 0.5) * 0.03, { shadow: false });
    x += w + 0.016;
  }
}

/* 사다리 (책장에 기대어) */
function makeLadder(parent, x, z, opts = {}) {
  const { height = 3.3, rotY = 0, lean = -0.2, color = C.oakLight } = opts;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.set(0, rotY, 0);
  const body = new THREE.Group();
  body.rotation.x = lean;
  g.add(body);
  const m = matOf(color, { roughness: 0.86 });
  put(body, Geo.rb(0.075, height, 0.075, 0.02), m, -0.31, height / 2, 0);
  put(body, Geo.rb(0.075, height, 0.075, 0.02), m, 0.31, height / 2, 0);
  for (let i = 0; i < 8; i += 1) {
    put(body, Geo.cyl(0.032, 0.032, 0.66, 8), m, 0, 0.28 + i * (height - 0.4) / 7, 0, 0, 0, Math.PI / 2);
  }
  /* 바퀴 */
  [-0.31, 0.31].forEach((px) => {
    const w = put(body, Geo.cyl(0.055, 0.055, 0.05, 12), matOf(C.brass, { roughness: 0.5, metalness: 0.3 }), px, 0.05, 0, 0, 0, Math.PI / 2);
    w.castShadow = false;
  });
  parent.add(g);
  return g;
}

/* 지구본 */
function makeGlobe(parent, x, y, z, s = 1) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(s);
  const ocean = matOf('#4F7C86', { roughness: 0.5 });
  const land = matOf('#C7A96B', { roughness: 0.82 });
  put(g, Geo.cyl(0.11, 0.15, 0.06, 16), matOf(C.walnut, { roughness: 0.8 }), 0, 0.03, 0);
  put(g, Geo.cyl(0.026, 0.03, 0.16, 10), matOf(C.brass, { roughness: 0.4, metalness: 0.45 }), 0, 0.13, 0);
  put(g, Geo.ball(0.3, 26), ocean, 0, 0.44, 0);
  put(g, Geo.ball(0.12, 16), land, 0.12, 0.56, 0.15).scale.set(1.15, 0.8, 0.8);
  put(g, Geo.ball(0.08, 14), land, -0.06, 0.42, 0.24).scale.set(1.2, 1.5, 0.7);
  put(g, Geo.ball(0.075, 12), land, 0.19, 0.36, -0.13).scale.set(0.9, 1.2, 0.9);
  put(g, Geo.ball(0.055, 12), land, -0.2, 0.52, -0.1).scale.set(1.4, 0.9, 0.8);
  put(g, Geo.ball(0.045, 10), land, 0.05, 0.27, -0.24).scale.set(1.1, 1.0, 0.7);
  const ring = put(g, Geo.torus(0.34, 0.02, Math.PI * 2, 30), matOf(C.brassLight, { roughness: 0.35, metalness: 0.5 }), 0, 0.44, 0);
  ring.rotation.set(0.2, 0.35, 0);
  parent.add(g);
  return g;
}

/* 책 수레 */
function makeCart(parent, x, z, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const wood = matOf(C.oakDeep, { roughness: 0.86 });
  const wood2 = matOf(C.oakLight, { roughness: 0.88 });
  put(g, Geo.rb(1.5, 0.06, 0.78, 0.03), wood2, 0, 0.52, 0);
  put(g, Geo.rb(1.5, 0.06, 0.78, 0.03), wood2, 0, 1.0, 0);
  [[-0.7, -0.34], [0.7, -0.34], [-0.7, 0.34], [0.7, 0.34]].forEach(([px, pz]) => {
    put(g, Geo.cyl(0.034, 0.034, 1.14, 8), wood, px, 0.6, pz);
  });
  put(g, Geo.rb(1.5, 0.05, 0.05, 0.02), wood, 0, 1.16, -0.34);
  put(g, Geo.rb(1.5, 0.05, 0.05, 0.02), wood, 0, 1.16, 0.34);
  fillShelfRow(g, -0.66, 0.66, 0.55, 0.4, 0.44);
  fillShelfRow(g, -0.66, 0.4, 1.03, 0.4, 0.44);
  makeBookStack(g, 0.46, 1.03, 0, { count: 2, size: 0.7 });
  [[-0.62, -0.3], [0.62, -0.3], [-0.62, 0.3], [0.62, 0.3]].forEach(([px, pz]) => {
    const wheel = put(g, Geo.cyl(0.085, 0.085, 0.055, 14), matOf('#3E2A1C', { roughness: 0.7 }), px, 0.085, pz, 0, 0, Math.PI / 2);
    wheel.castShadow = false;
  });
  parent.add(g);
  return g;
}

/* 1인 암체어 */
function makeArmchair(parent, x, z, rotY = 0, fabric = C.burgundy) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const cloth = matOf(fabric, { roughness: 0.94 });
  const clothSoft = matOf('#95605A', { roughness: 0.94 });
  const wood = matOf(C.walnut, { roughness: 0.84 });
  put(g, Geo.rb(1.5, 0.42, 1.34, 0.18), cloth, 0, 0.6, 0);
  put(g, Geo.rb(1.34, 0.18, 1.14, 0.12), clothSoft, 0, 0.86, 0.06);
  put(g, Geo.rb(1.5, 1.0, 0.34, 0.16), cloth, 0, 1.16, -0.62);
  put(g, Geo.rb(0.28, 0.5, 1.32, 0.12), cloth, -0.85, 0.9, 0);
  put(g, Geo.rb(0.28, 0.5, 1.32, 0.12), cloth, 0.85, 0.9, 0);
  put(g, Geo.rb(0.42, 0.12, 0.92, 0.05), matOf(C.mustard, { roughness: 0.94 }), -0.85, 1.14, 0.12);
  [[-0.6, 0.5], [0.6, 0.5], [-0.6, -0.5], [0.6, -0.5]].forEach(([px, pz]) => {
    put(g, Geo.cyl(0.06, 0.075, 0.42, 10), wood, px, 0.2, pz);
  });
  parent.add(g);
  return g;
}

/* 낮은 서가 (콘솔) */
function makeLowShelf(parent, x, z, w, h, d, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const wood = matOf(C.oakDeep, { roughness: 0.86 });
  const wood2 = matOf(C.oakLight, { roughness: 0.88 });
  put(g, Geo.rb(w, h, 0.1, 0.04), matOf('#4A2E1B', { roughness: 0.95 }), 0, h / 2, -d / 2 + 0.06);
  put(g, Geo.rb(0.13, h, d, 0.04), wood, -w / 2 + 0.065, h / 2, 0);
  put(g, Geo.rb(0.13, h, d, 0.04), wood, w / 2 - 0.065, h / 2, 0);
  put(g, Geo.rb(w + 0.12, 0.1, d + 0.12, 0.04), wood2, 0, h, 0);
  const rows = 2;
  const gap = (h - 0.32) / rows;
  for (let r = 0; r < rows; r += 1) {
    const y = 0.24 + r * gap;
    put(g, Geo.rb(w - 0.16, 0.06, d - 0.06, 0.02), wood2, 0, y, 0.02);
    fillShelfRow(g, -w / 2 + 0.16, w / 2 - 0.16, y + 0.04, d - 0.12, gap);
  }
  parent.add(g);
  return g;
}

/* 독서대 */
function makeLectern(parent, x, z, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const wood = matOf(C.oakDeep, { roughness: 0.86 });
  put(g, Geo.cyl(0.34, 0.4, 0.08, 18), wood, 0, 0.04, 0);
  put(g, Geo.cyl(0.055, 0.07, 1.08, 12), wood, 0, 0.58, 0);
  const top = put(g, Geo.rb(0.92, 0.08, 0.72, 0.03), matOf(C.oakLight, { roughness: 0.85 }), 0, 1.14, 0, -0.32);
  makeOpenBook(g, 0, 1.2, 0.02, 0, 0.9).rotation.x = -0.32;
  put(g, Geo.rb(0.9, 0.06, 0.06, 0.02), wood, 0, 1.06, 0.32);
  top.castShadow = true;
  parent.add(g);
  return g;
}

/* 소형 독서 램프 (테이블) */
function makeTableLamp(parent, x, y, z, opts = {}) {
  const { light = 0, shade = '#EED9B4' } = opts;
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const brass = matOf(C.brass, { roughness: 0.42, metalness: 0.4 });
  put(g, Geo.cyl(0.16, 0.2, 0.05, 16), brass, 0, 0.03, 0);
  put(g, Geo.cyl(0.025, 0.03, 0.34, 10), brass, 0, 0.2, 0);
  put(g, Geo.cone(0.26, 0.3, 22, true), matOf(shade, { roughness: 0.9, side: THREE.DoubleSide }), 0, 0.52, 0);
  const bulb = put(
    g,
    Geo.ball(0.08, 12),
    new THREE.MeshStandardMaterial({ color: '#FFF6DC', emissive: '#FFD79B', emissiveIntensity: 1.4, roughness: 0.4 }),
    0,
    0.46,
    0
  );
  bulb.castShadow = false;
  makeGlow(g, 0, 0.48, 0, 1.1, 0.32);
  if (light > 0) {
    const pl = new THREE.PointLight(0xFFCB92, light, 4.5, 2);
    pl.position.set(0, 0.5, 0);
    g.add(pl);
  }
  parent.add(g);
  return g;
}

/* ----------------------------------------------------------
   7. 구역 만들기
---------------------------------------------------------- */

/* --- 열람 구역: 긴 원목 열람 테이블 --- */
function buildWorkZone() {
  const zone = new THREE.Group();
  world.add(zone);

  makeRug(zone, -6.9, -4.9, 10.4, 4.5, '#F0E1C2', '#8E5F49', '#7E8C6A');

  /* 테이블 */
  const table = new THREE.Group();
  table.position.set(-6.8, 0, -5.75);
  const top = put(table, Geo.rb(7.6, 0.18, 1.75, 0.08), matOf(C.oak, { roughness: 0.72 }), 0, 1.38, 0);
  top.castShadow = true;
  put(table, Geo.rb(7.3, 0.16, 1.45, 0.06), matOf(C.oakDeep, { roughness: 0.85 }), 0, 1.24, 0);
  [[-3.5, -0.66], [3.5, -0.66], [-3.5, 0.66], [3.5, 0.66]].forEach(([px, pz]) => {
    put(table, Geo.cyl(0.09, 0.11, 1.24, 12), matOf(C.walnut, { roughness: 0.84 }), px, 0.62, pz);
    put(table, Geo.cyl(0.13, 0.16, 0.08, 12), matOf(C.walnut, { roughness: 0.84 }), px, 0.05, pz);
  });
  put(table, Geo.rb(6.9, 0.1, 0.12, 0.03), matOf(C.walnut, { roughness: 0.84 }), 0, 1.12, 0.66);

  /* 테이블 위 — 스탠드 · 노트북 · 책 */
  [-2.8, 0, 2.8].forEach((lx, i) => {
    put(table, Geo.rb(0.68, 0.012, 0.5, 0.02), matOf('#F0E5CD', { roughness: 0.96 }), lx, 1.472, -0.16);
    makeBankerLamp(table, lx, 1.478, -0.16, { light: i === 1 ? 2.2 : 0, rotY: i === 1 ? 0.1 : -0.08 });
    makeMug(table, lx + 0.42, 1.55, 0.34, i === 0 ? '#E4D3B6' : i === 1 ? '#8C6A4A' : '#C2B59A');
  });
  /* 노트북 */
  const laptop = new THREE.Group();
  laptop.position.set(0.1, 1.47, 0.28);
  put(laptop, Geo.rb(0.72, 0.04, 0.5, 0.02), matOf('#D9CDB6', { roughness: 0.6 }), 0, 0.02, 0);
  put(laptop, Geo.rb(0.68, 0.03, 0.34, 0.015), matOf('#4C4238', { roughness: 0.7 }), 0, 0.045, 0.04);
  const lid = put(laptop, Geo.rb(0.72, 0.5, 0.045, 0.02), matOf('#CFC2A9', { roughness: 0.55 }), 0, 0.27, -0.25, -0.22);
  put(laptop, Geo.rb(0.63, 0.42, 0.02, 0.01), new THREE.MeshStandardMaterial({ color: '#DCE6DE', emissive: '#A9C6B4', emissiveIntensity: 0.4, roughness: 0.45 }), 0, 0.28, -0.22, -0.22).castShadow = false;
  lid.castShadow = true;
  table.add(laptop);
  makeBookStack(table, -3.35, 1.47, 0.42, { count: 4, size: 0.95 });
  makeOpenBook(table, 2.1, 1.47, 0.42, 0.25, 1.0, '#8C3B36');
  makeBookStack(table, 3.4, 1.47, 0.44, { count: 3, size: 0.85 });

  /* 스툴 */
  [-9.6, -6.8, -4.0].forEach((sx) => {
    put(table, Geo.cyl(0.32, 0.28, 0.1, 18), matOf('#8E6A48', { roughness: 0.9 }), sx + 6.8, 0.66, 1.0);
    put(table, Geo.cyl(0.075, 0.075, 0.58, 10), matOf(C.walnut, { roughness: 0.86 }), sx + 6.8, 0.34, 1.0);
    put(table, Geo.cyl(0.26, 0.3, 0.06, 16), matOf(C.walnut, { roughness: 0.86 }), sx + 6.8, 0.04, 1.0);
  });
  zone.add(table);

  /* 열람석 펜던트 조명 두 개 */
  makePendantLamp(zone, -9.4, -5.7, { y: 2.95, top: 4.9, light: 5, dist: 9, shade: '#E7D2AB' });
  makePendantLamp(zone, -4.4, -5.7, { y: 2.95, top: 4.9, light: 5, dist: 9, shade: '#E7D2AB' });

  /* 벽면 책장 + 사다리 */
  buildBookcase(zone, { x: -7.95, z: -9.28, width: 8.9, height: 3.72, rows: 4, bayTarget: 2.95 });
  makeLadder(zone, -4.35, -8.55, { height: 3.3, rotY: 0.02, lean: -0.19 });
  makeLadder(zone, -11.2, -8.55, { height: 3.3, rotY: -0.02, lean: -0.19 });

  /* 독서대 + 화분 + 바닥 책더미 */
  makeLectern(zone, -2.0, -3.05, 0);
  makePlant(zone, -12.0, -7.6, 1.15, '#B4653F');
  makePlant(zone, -12.2, -1.9, 0.85, '#8A6A4A');
  makeBookStack(zone, -11.4, 0, -5.4, { count: 5, size: 1.1 });
  makeBookStack(zone, -3.35, 0, -7.4, { count: 4, size: 1.0 });

  return zone;
}

/* --- 서가 구역: 대형 책장 · 자료 검색대 · 지구본 --- */
function buildSearchZone() {
  const zone = new THREE.Group();
  world.add(zone);

  makeRug(zone, 6.6, -4.75, 9.8, 4.9, '#7C9170', '#EBDCBE', '#C79A42');

  /* 벽면 대형 책장 */
  buildBookcase(zone, { x: 7.5, z: -9.28, width: 9.9, height: 3.72, rows: 4, bayTarget: 3.2 });
  makeLadder(zone, 4.2, -8.55, { height: 3.3, rotY: 0.03, lean: -0.19 });
  makeLadder(zone, 10.7, -8.55, { height: 3.3, rotY: -0.03, lean: -0.19 });

  /* 자료 검색대 */
  const counter = new THREE.Group();
  counter.position.set(3.5, 0, -3.5);
  counter.rotation.y = 0.04;
  put(counter, Geo.rb(3.0, 0.16, 1.35, 0.07), matOf(C.oak, { roughness: 0.76 }), 0, 1.28, 0);
  put(counter, Geo.rb(2.8, 1.16, 1.1, 0.1), matOf(C.oakDeep, { roughness: 0.86 }), 0, 0.58, 0);
  put(counter, Geo.rb(2.86, 0.1, 1.18, 0.03), matOf(C.oakLight, { roughness: 0.85 }), 0, 1.18, 0);
  /* 카드 목록 서랍 */
  [-0.8, -0.26, 0.28, 0.82].forEach((dx) => {
    [-0.2, 0.16].forEach((dy) => {
      put(counter, Geo.rb(0.46, 0.3, 0.06, 0.02), matOf('#C7A57B', { roughness: 0.8 }), dx, 0.72 + dy, 0.57);
      put(counter, Geo.ball(0.035, 10), matOf(C.brass, { roughness: 0.4, metalness: 0.5 }), dx, 0.72 + dy, 0.61);
    });
  });
  makeGlobe(counter, 1.02, 1.36, -0.12, 1.05);
  makeBankerLamp(counter, -1.0, 1.36, 0.12, { light: 1.6, rotY: 0.25, scale: 0.95 });
  makeBookStack(counter, 0.3, 1.36, 0.36, { count: 3, size: 0.8 });
  put(counter, Geo.rb(0.46, 0.03, 0.34, 0.01), matOf(C.paper, { roughness: 0.9 }), -0.4, 1.37, -0.3, 0, 0.3);
  zone.add(counter);

  /* 큰 지구본 (바닥) */
  makeGlobe(zone, 1.55, 0, -2.2, 2.6);

  /* 아틀라스 열람 테이블 */
  const atlas = new THREE.Group();
  atlas.position.set(9.6, 0, -4.9);
  put(atlas, Geo.rb(2.4, 0.16, 1.5, 0.06), matOf(C.oak, { roughness: 0.76 }), 0, 1.26, 0);
  put(atlas, Geo.rb(2.2, 0.14, 1.3, 0.05), matOf(C.oakDeep, { roughness: 0.86 }), 0, 1.12, 0);
  [[-1.0, -0.55], [1.0, -0.55], [-1.0, 0.55], [1.0, 0.55]].forEach(([px, pz]) => {
    put(atlas, Geo.cyl(0.075, 0.09, 1.06, 10), matOf(C.walnut, { roughness: 0.85 }), px, 0.53, pz);
  });
  makeOpenBook(atlas, -0.1, 1.35, 0, 0.06, 1.5, '#3C4F63');
  makeTableLamp(atlas, 0.82, 1.35, -0.4, { light: 1.4 });
  makeBookStack(atlas, -0.86, 1.35, 0.44, { count: 3, size: 0.8 });
  zone.add(atlas);

  /* 책 수레 · 화분 */
  makeCart(zone, 2.0, -5.9, 0.45);
  makePlant(zone, 12.0, -7.4, 1.3, '#B4653F');
  makePlant(zone, 1.2, -7.6, 0.95, '#8A6A4A');
  makeBookStack(zone, 12.2, 0, -4.2, { count: 4, size: 1.05 });

  return zone;
}

/* --- 세미나 테이블 --- */
function buildMeetingZone() {
  const zone = new THREE.Group();
  world.add(zone);

  makeRoundRug(zone, MEETING_CENTER[0], MEETING_CENTER[1], 3.95, '#96645C', '#EBDCBE', '#C79A42');

  const table = new THREE.Group();
  table.position.set(MEETING_CENTER[0], 0, MEETING_CENTER[1]);
  put(table, Geo.cyl(2.05, 2.05, 0.2, 48), matOf(C.oak, { roughness: 0.74 }), 0, 1.3, 0);
  put(table, Geo.cyl(2.1, 2.05, 0.06, 48), matOf(C.oakDeep, { roughness: 0.82 }), 0, 1.18, 0);
  put(table, Geo.cyl(0.36, 0.46, 1.1, 24), matOf(C.walnut, { roughness: 0.85 }), 0, 0.66, 0);
  put(table, Geo.cyl(0.92, 0.98, 0.14, 32), matOf(C.walnut, { roughness: 0.85 }), 0, 0.08, 0);

  /* 테이블 위 — 책더미 · 펼친 책 · 머그 · 작은 화분 */
  makeBookStack(table, -0.55, 1.4, 0.1, { count: 5, size: 1.05 });
  makeOpenBook(table, 0.55, 1.4, 0.32, -0.35, 1.15, '#3E5A46');
  makeMug(table, -1.1, 1.48, -0.55, '#E4D3B6');
  makeMug(table, 1.15, 1.48, -0.62, '#8C6A4A');
  makePlant(table, 1.05, -0.95, 0.45, '#B4653F');
  makeBookStack(table, 1.15, 1.4, 0.62, { count: 2, size: 0.8 });
  makeTableLamp(table, -1.3, 1.4, 0.75, { light: 0, shade: '#EED9B4' });

  /* 스툴 5개 (자리 사이사이) */
  for (let i = 0; i < 5; i += 1) {
    const a = (-90 + 36 + i * 72) * (Math.PI / 180);
    const sx = Math.cos(a) * 3.45;
    const sz = Math.sin(a) * 3.45;
    put(table, Geo.cyl(0.44, 0.4, 0.18, 22), matOf('#8E6A48', { roughness: 0.92 }), sx, 0.68, sz);
    put(table, Geo.cyl(0.09, 0.09, 0.52, 12), matOf(C.walnut, { roughness: 0.86 }), sx, 0.32, sz);
    put(table, Geo.cyl(0.3, 0.34, 0.07, 18), matOf(C.walnut, { roughness: 0.86 }), sx, 0.05, sz);
  }
  zone.add(table);

  /* 펜던트 */
  makePendantLamp(zone, MEETING_CENTER[0], MEETING_CENTER[1], { y: 3.45, top: 5.2, light: 11, dist: 16 });

  /* 바닥 책더미 */
  makeBookStack(zone, 2.75, 0, 0.9, { count: 6, size: 1.15 });
  makeBookStack(zone, -2.9, 0, 4.3, { count: 4, size: 1.0 });
  makeBookStack(zone, 3.1, 0, 3.6, { count: 3, size: 0.9 });

  return zone;
}

/* --- 북카페 라운지 --- */
function buildLounge() {
  const zone = new THREE.Group();
  world.add(zone);

  makeRug(zone, -7.6, 7.5, 6.6, 4.3, '#D9B98E', '#8E5F49', '#C79A42');

  /* 소파 */
  const sofa = new THREE.Group();
  sofa.position.set(-8.5, 0, 9.02);
  sofa.rotation.y = Math.PI;
  const sofaMat = matOf(C.sageDeep, { roughness: 0.94 });
  const sofaSoft = matOf('#5E7663', { roughness: 0.94 });
  put(sofa, Geo.rb(3.6, 0.55, 1.6, 0.26), sofaMat, 0, 0.5, 0);
  put(sofa, Geo.rb(3.6, 0.98, 0.46, 0.24), sofaMat, 0, 1.14, -0.58);
  put(sofa, Geo.rb(0.48, 0.84, 1.6, 0.22), sofaMat, -1.78, 0.9, 0);
  put(sofa, Geo.rb(0.48, 0.84, 1.6, 0.22), sofaMat, 1.78, 0.9, 0);
  put(sofa, Geo.rb(1.5, 0.22, 1.24, 0.12), sofaSoft, -0.78, 0.86, 0.12);
  put(sofa, Geo.rb(1.5, 0.22, 1.24, 0.12), sofaSoft, 0.78, 0.86, 0.12);
  put(sofa, Geo.rb(0.52, 0.46, 0.18, 0.14), matOf(C.mustard, { roughness: 0.95 }), -1.18, 1.2, -0.3, -0.25, 0.1);
  put(sofa, Geo.rb(0.46, 0.42, 0.18, 0.12), matOf(C.burgundySoft, { roughness: 0.95 }), 1.06, 1.18, -0.3, -0.2, -0.12);
  /* 등받이에 걸친 무릎 담요 · 책 */
  put(sofa, Geo.rb(0.66, 0.12, 1.5, 0.05), matOf('#C08E5E', { roughness: 0.96 }), 1.55, 0.98, 0.08, 0, 0.12);
  put(sofa, Geo.rb(0.5, 0.56, 0.14, 0.05), matOf('#B4653F', { roughness: 0.95 }), 1.55, 1.22, -0.5, -0.18, 0.1);
  makeBookStack(sofa, -1.0, 1.16, -0.56, { count: 2, size: 0.5, ry: 0.2 });
  zone.add(sofa);

  makeOpenBook(zone, -7.0, 0.06, 8.6, -0.5, 0.8, '#3E5A46');

  /* 소파 팔걸이 위 책 */
  makeBookStack(zone, -10.15, 1.36, 9.0, { count: 2, size: 0.62 });
  makeBookStack(zone, -6.85, 1.36, 9.05, { count: 2, size: 0.58, ry: 0.3 });

  /* 티테이블 */
  const tea = new THREE.Group();
  tea.position.set(-6.95, 0, 7.3);
  put(tea, Geo.cyl(1.0, 1.0, 0.14, 36), matOf(C.oak, { roughness: 0.75 }), 0, 0.72, 0);
  put(tea, Geo.cyl(0.16, 0.22, 0.62, 18), matOf(C.walnut, { roughness: 0.85 }), 0, 0.36, 0);
  put(tea, Geo.cyl(0.62, 0.68, 0.1, 28), matOf(C.walnut, { roughness: 0.85 }), 0, 0.06, 0);
  makeMug(tea, -0.34, 0.87, 0.22, '#E4D3B6');
  makeMug(tea, 0.36, 0.87, -0.3, '#8C6A4A');
  makeBookStack(tea, 0.14, 0.8, 0.42, { count: 3, size: 0.72 });
  makeOpenBook(tea, 0.52, 0.79, 0.5, 0.9, 0.55, '#7C3F3A');
  makeTableLamp(tea, -0.55, 0.79, -0.5, { light: 1.5, shade: '#F2DFBE' });
  zone.add(tea);

  /* 바닥 방석 */
  [[-5.35, 8.55, '#C79A42'], [-9.35, 6.05, '#8E5F49']].forEach(([x, z, color]) => {
    const cushion = put(zone, Geo.ball(0.62, 22), matOf(color, { roughness: 0.95 }), x, 0.24, z);
    cushion.scale.set(1, 0.42, 1);
  });

  /* 낮은 서가 · 플로어 스탠드 · 화분 · 책더미 */
  makeLowShelf(zone, -11.85, 8.35, 1.7, 1.55, 0.62);
  makeFloorLamp(zone, -10.7, 6.05, { light: 5.5 });
  makePlant(zone, -6.1, 9.4, 1.05, '#B4653F');
  makePlant(zone, -11.9, 6.1, 0.8, '#8A6A4A');
  makeBookStack(zone, -5.9, 0, 9.0, { count: 5, size: 1.05 });
  makeBookStack(zone, -10.0, 0, 6.1, { count: 3, size: 0.95 });
  makeBookStack(zone, -5.15, 0, 8.15, { count: 4, size: 0.9 });

  return zone;
}

/* --- 창가 독서존 --- */
function buildThinkZone() {
  const zone = new THREE.Group();
  world.add(zone);

  makeRoundRug(zone, 7.6, 7.4, 3.15, '#E8D6B4', '#8E5F49', '#7C3F3A');

  /* 큰 아치형 창 + 창턱 벤치 (오른쪽 모서리에 두어 암체어를 가리지 않게) */
  const win = makeArchWindow(zone, 10.95, 9.42, { width: 3.0, sill: 0.86, height: 2.3, rotY: Math.PI, curtains: true, view: false });
  win.castShadow = false;
  const floorCushion = put(zone, Geo.ball(0.62, 22), matOf(C.mustard, { roughness: 0.95 }), 12.0, 0.24, 8.85);
  floorCushion.scale.set(1, 0.4, 1);
  makeBookStack(zone, 10.0, 0, 9.15, { count: 3, size: 0.7 });

  /* 암체어 · 빈백 */
  makeArmchair(zone, 8.85, 8.15, 1.0, C.burgundy);
  const bean = put(zone, Geo.ball(1.0, 26), matOf('#7E8C6A', { roughness: 0.96 }), 6.15, 0.5, 7.25);
  bean.scale.set(1, 0.55, 1);

  /* 사이드 테이블 + 램프 */
  const side = new THREE.Group();
  side.position.set(7.05, 0, 8.95);
  put(side, Geo.cyl(0.6, 0.6, 0.12, 28), matOf(C.oak, { roughness: 0.78 }), 0, 0.68, 0);
  put(side, Geo.cyl(0.12, 0.16, 0.62, 14), matOf(C.walnut, { roughness: 0.86 }), 0, 0.34, 0);
  put(side, Geo.cyl(0.4, 0.44, 0.08, 20), matOf(C.walnut, { roughness: 0.86 }), 0, 0.05, 0);
  makeTableLamp(side, 0.1, 0.74, -0.12, { light: 1.8, shade: '#F2DFBE' });
  makeMug(side, -0.26, 0.82, 0.28, '#E4D3B6');
  makeBookStack(side, 0.26, 0.74, 0.34, { count: 2, size: 0.55 });
  zone.add(side);

  /* 화분 · 책더미 */
  makeOpenBook(zone, 6.9, 0.06, 7.95, 0.7, 0.85, '#8C3B36');
  makePlant(zone, 12.25, 7.35, 1.3, '#B4653F');
  makePlant(zone, 3.95, 9.3, 0.7, '#8A6A4A');
  makeBookStack(zone, 5.35, 0, 6.35, { count: 6, size: 1.1 });
  makeBookStack(zone, 10.15, 0, 6.75, { count: 3, size: 0.95 });
  makeBookStack(zone, 9.2, 0, 6.1, { count: 2, size: 0.85 });

  return zone;
}

/* --- 빈 바닥 채우기: 독서 코너 · 콘솔 · 화분 --- */
function buildFillers() {
  const g = new THREE.Group();
  world.add(g);

  /* 가운데 독서 코너 */
  makeRoundRug(g, -2.4, 7.6, 1.7, '#D3B78C', '#7E8C6A', '#8E5F49');
  const tbl = new THREE.Group();
  tbl.position.set(-2.4, 0, 7.6);
  put(tbl, Geo.cyl(0.62, 0.62, 0.12, 28), matOf(C.oak, { roughness: 0.78 }), 0, 0.66, 0);
  put(tbl, Geo.cyl(0.14, 0.18, 0.6, 16), matOf(C.walnut, { roughness: 0.86 }), 0, 0.33, 0);
  put(tbl, Geo.cyl(0.4, 0.44, 0.08, 20), matOf(C.walnut, { roughness: 0.86 }), 0, 0.05, 0);
  makeMug(tbl, -0.2, 0.8, 0.24, '#C2B59A');
  makeOpenBook(tbl, 0.1, 0.73, -0.14, 0.5, 0.6, '#8C3B36');
  makeBookStack(tbl, 0.3, 0.73, 0.3, { count: 2, size: 0.55 });
  g.add(tbl);

  [[-3.7, 8.0, '#8E5F49'], [-1.15, 7.05, '#C79A42'], [-3.05, 6.6, '#7E8C6A']].forEach(([x, z, color]) => {
    const cushion = put(g, Geo.ball(0.58, 22), matOf(color, { roughness: 0.95 }), x, 0.22, z);
    cushion.scale.set(1, 0.42, 1);
  });

  /* 콘솔 (벽 쪽 낮은 수납장) */
  const cab = new THREE.Group();
  cab.position.set(10.35, 0, 1.9);
  cab.rotation.y = -0.4;
  put(cab, Geo.rb(2.2, 0.92, 0.8, 0.1), matOf(C.oakDeep, { roughness: 0.88 }), 0, 0.46, 0);
  put(cab, Geo.rb(2.26, 0.08, 0.86, 0.03), matOf(C.oakLight, { roughness: 0.86 }), 0, 0.92, 0);
  [-0.5, 0.5].forEach((x) => {
    put(cab, Geo.rb(0.92, 0.62, 0.04, 0.02), matOf('#7E5637', { roughness: 0.9 }), x, 0.46, 0.41);
    put(cab, Geo.ball(0.045, 10), matOf(C.brass, { roughness: 0.45, metalness: 0.4 }), x + 0.16, 0.46, 0.44);
  });
  makeBookStack(cab, -0.55, 0.96, 0, { count: 4, size: 0.8 });
  makeTableLamp(cab, 0.62, 0.96, 0, { light: 0 });
  g.add(cab);

  /* 화분 · 책더미 */
  makePlant(g, 4.7, 3.4, 1.25, '#B4653F');
  makePlant(g, -11.3, 2.4, 1.05, '#8A6A4A');
  makePlant(g, 12.1, 9.1, 1.05, '#8A6A4A');
  makeBookStack(g, -11.1, 0, -1.9, { count: 4, size: 1.0 });
  makeBookStack(g, 12.2, 0, 4.4, { count: 3, size: 0.95 });
  makeBookStack(g, 2.35, 0, -6.9, { count: 2, size: 0.9 });

  return g;
}

/* --- 높은 하늘 소품(구름) --- */
const clouds = [];
function buildClouds() {
  const cloudMat = stdMat('#FFF6E4', { roughness: 1 });
  [[-9, 8.8, -2, 0.95], [8.5, 9.4, -3, 1.1]].forEach(([x, y, z, s]) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.setScalar(s);
    put(g, Geo.ball(0.9, 20), cloudMat, 0, 0, 0);
    put(g, Geo.ball(0.65, 18), cloudMat, 1.05, -0.1, 0.1);
    put(g, Geo.ball(0.55, 16), cloudMat, -0.95, -0.15, -0.1);
    put(g, Geo.ball(0.5, 16), cloudMat, 0.35, 0.45, -0.15);
    g.children.forEach((m) => { m.castShadow = false; });
    scene.add(g);
    clouds.push({ group: g, baseX: x, speed: 0.1 + Math.random() * 0.1, phase: Math.random() * 10 });
  });
}

/* --- 반짝이는 먼지(파티클) --- */
let particles = null;
let particleBase = null;
function buildParticles() {
  const count = 120;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 30;
    positions[i * 3 + 1] = Math.random() * 9;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 24;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const tex = softDiscTexture('rgba(255,240,210,0.95)', 'rgba(255,240,210,0)');
  const material = new THREE.PointsMaterial({
    size: 0.38,
    map: tex,
    transparent: true,
    depthWrite: false,
    opacity: 0.34,
    sizeAttenuation: true,
    blending: THREE.AdditiveBlending,
  });
  particles = new THREE.Points(geometry, material);
  particleBase = positions.slice();
  scene.add(particles);
}

/* ----------------------------------------------------------
   8. 캐릭터 만들기
---------------------------------------------------------- */
function createKimbba() {
  const vis = new THREE.Group();
  const body = stdMat(C.red, { roughness: 0.62, metalness: 0.02 });

  /* ㄱ 모양 몸통 */
  put(vis, Geo.rb(0.74, 2.02, 0.74, 0.35), body, -0.52, 1.03, 0);
  put(vis, Geo.rb(1.86, 0.74, 0.74, 0.35), body, 0.15, 2.03, 0);

  /* 눈 · 입 · 볼 */
  const eyeGeo = Geo.ball(0.155, 20);
  const pupilGeo = Geo.ball(0.08, 16);
  const eyes = [];
  [-0.72, -0.32].forEach((x) => {
    put(vis, eyeGeo, stdMat('#FFFDF9', { roughness: 0.35 }), x, 1.48, 0.3);
    const pupil = put(vis, pupilGeo, stdMat('#3A2A26', { roughness: 0.3 }), x + 0.012, 1.47, 0.395);
    put(vis, Geo.ball(0.032, 10), stdMat('#FFFFFF', { roughness: 0.2 }), x + 0.05, 1.52, 0.45);
    eyes.push(pupil);
  });

  const mouth = put(vis, Geo.torus(0.1, 0.029, Math.PI, 18), stdMat('#8E3226', { roughness: 0.5 }), -0.52, 1.19, 0.37);
  mouth.rotation.z = Math.PI;

  [-1.0, -0.04].forEach((x) => {
    const blush = put(vis, Geo.ball(0.1, 14), stdMat(C.blush, { roughness: 0.85, transparent: true, opacity: 0.9 }), x, 1.25, 0.29);
    blush.scale.set(1, 0.78, 0.45);
  });

  /* 머리 위 새싹 */
  put(vis, Geo.cyl(0.026, 0.03, 0.18, 8), stdMat('#7E9B6E', { roughness: 0.8 }), 1.02, 2.5, 0);
  const leaf = put(vis, Geo.ball(0.11, 14), stdMat('#8FAE7C', { roughness: 0.8 }), 0.94, 2.62, 0.02);
  leaf.scale.set(1.15, 0.7, 1);
  const leaf2 = put(vis, Geo.ball(0.09, 14), stdMat('#A3BE8F', { roughness: 0.8 }), 1.12, 2.66, 0);
  leaf2.scale.set(1.1, 0.65, 1);

  /* 짧은 팔 */
  const armL = put(vis, Geo.capsule(0.1, 0.2), body, -0.94, 1.14, 0, 0, 0, 0.5);
  const armR = put(vis, Geo.capsule(0.1, 0.2), body, -0.12, 1.12, 0, 0, 0, -0.5);
  armL.castShadow = armR.castShadow = true;

  return { group: vis, head: vis, eyes, eyeBase: eyes.map((e) => e.scale.clone()), height: 2.5 };
}

function createNyang() {
  const vis = new THREE.Group();
  const cream = stdMat('#FFF4E2', { roughness: 0.9 });
  const creamDark = stdMat('#EFDCC4', { roughness: 0.9 });

  /* 몸통 */
  const body = put(vis, Geo.ball(0.6, 26), cream, 0, 1.0, 0);
  body.scale.set(0.98, 1.08, 0.9);
  put(vis, Geo.ball(0.34, 20), stdMat('#FFFBF0', { roughness: 0.9 }), 0, 0.95, 0.36).scale.set(1, 1.05, 0.55);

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
    const inner = put(head, Geo.cone(0.1, 0.2, 14), stdMat('#F3B5AA', { roughness: 0.85 }), x, y - 0.04, 0.06);
    inner.rotation.z = x < 0 ? 0.16 : -0.16;
  });
  const eyes = [];
  [-0.2, 0.2].forEach((x) => {
    const pupil = put(head, Geo.ball(0.086, 16), stdMat('#3B2E2A', { roughness: 0.25 }), x, 0.24, 0.45);
    put(head, Geo.ball(0.032, 10), stdMat('#FFFFFF', { roughness: 0.2 }), x + 0.036, 0.28, 0.5);
    eyes.push(pupil);
  });
  const nose = put(head, Geo.cone(0.055, 0.06, 12), stdMat('#E89A92'), 0, 0.1, 0.5);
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

  /* 도서관 마스코트 포인트 — 둥근 안경 + 빨간 머리띠 */
  const glassesMat = stdMat('#4E3220', { roughness: 0.3, metalness: 0.35 });
  [-0.2, 0.2].forEach((x) => {
    const rim = put(head, Geo.torus(0.128, 0.024, Math.PI * 2, 22), glassesMat, x, 0.24, 0.515);
    rim.castShadow = false;
  });
  put(head, Geo.cyl(0.017, 0.017, 0.2, 6), glassesMat, 0, 0.245, 0.52, 0, 0, Math.PI / 2);
  [-1, 1].forEach((dir) => {
    const arm = put(head, Geo.cyl(0.012, 0.012, 0.24, 6), glassesMat, dir * 0.36, 0.26, 0.38);
    arm.rotation.set(0.55, dir * 0.5, 0);
  });

  /* 빨간 머리띠 */
  const ribbonMat = stdMat('#B4433A', { roughness: 0.72 });
  const band = put(head, Geo.torus(0.525, 0.05, Math.PI, 26), ribbonMat, 0, 0.2, -0.02);
  band.rotation.z = 0;
  put(head, Geo.ball(0.075, 12), ribbonMat, -0.42, 0.62, 0.12).scale.set(1.1, 0.9, 0.6);
  put(head, Geo.ball(0.062, 12), ribbonMat, 0.36, 0.66, 0.1).scale.set(1.1, 0.9, 0.6);
  vis.add(head);

  /* 작은 도서관 배지 — 가슴에 펼친 책 */
  const badge = new THREE.Group();
  badge.position.set(0.02, 1.05, 0.62);
  put(badge, Geo.rb(0.3, 0.2, 0.04, 0.02), stdMat('#8C3B36', { roughness: 0.7 }), 0, 0, 0);
  put(badge, Geo.rb(0.26, 0.16, 0.05, 0.015), stdMat('#FBF1DC', { roughness: 0.85 }), 0, 0, 0.02);
  put(badge, Geo.rb(0.02, 0.16, 0.055, 0.005), stdMat('#B9A98C', { roughness: 0.9 }), 0, 0, 0.03);
  vis.add(badge);

  /* 주식 담당 느낌: 떠 있는 미니 차트 */
  const card = new THREE.Group();
  card.position.set(0.92, 1.5, 0.18);
  card.rotation.y = -0.25;
  put(card, Geo.rb(0.64, 0.48, 0.05, 0.04), stdMat('#FFF9EA', { roughness: 0.6 }), 0, 0, 0);
  [['#7E8F72', 0.2, -0.15], ['#B4653F', 0.3, 0.02], ['#7E8F72', 0.14, 0.17]].forEach(([color, h, x]) => {
    put(card, Geo.rb(0.09, h, 0.02, 0.01), stdMat(color, { roughness: 0.5 }), x, -0.13 + h / 2, 0.04);
  });
  vis.add(card);
  card.userData.float = true;

  return { group: vis, head, eyes, eyeBase: eyes.map((e) => e.scale.clone()), card, height: 2.55 };
}

function createResearch() {
  const vis = new THREE.Group();
  const bodyMat = stdMat('#8FBFAE', { roughness: 0.78 });
  const shellMat = stdMat('#B8DDD1', { roughness: 0.7 });

  put(vis, Geo.cyl(0.52, 0.58, 0.16, 24), stdMat('#E7EFE6', { roughness: 0.85 }), 0, 0.09, 0);
  put(vis, Geo.rb(0.94, 0.92, 0.74, 0.3), bodyMat, 0, 0.98, 0);
  put(vis, Geo.rb(0.52, 0.34, 0.1, 0.1), stdMat('#E7EFE6', { roughness: 0.8 }), 0, 1.0, 0.36);
  put(vis, Geo.ball(0.08, 14), new THREE.MeshStandardMaterial({ color: new THREE.Color('#7FD2BA'), emissive: new THREE.Color('#6FC9AE'), emissiveIntensity: 0.6, roughness: 0.4 }), 0, 1.02, 0.42);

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
    const eye = put(head, Geo.ball(0.068, 14), new THREE.MeshStandardMaterial({ color: new THREE.Color('#9BF3DF'), emissive: new THREE.Color('#7FE8CF'), emissiveIntensity: 1.1, roughness: 0.3 }), x, 0.37, 0.375);
    eyes.push(eye);
  });
  put(head, Geo.cyl(0.11, 0.11, 0.12, 16), bodyMat, -0.48, 0.34, 0, 0, 0, Math.PI / 2);
  put(head, Geo.cyl(0.11, 0.11, 0.12, 16), bodyMat, 0.48, 0.34, 0, 0, 0, Math.PI / 2);
  put(head, Geo.cyl(0.026, 0.026, 0.24, 8), stdMat('#E4D2BC'), 0, 0.82, 0);
  put(head, Geo.ball(0.085, 14), stdMat('#E8927E', { roughness: 0.6 }), 0, 0.96, 0);
  vis.add(head);

  /* 돋보기 */
  const mag = new THREE.Group();
  mag.position.set(0.68, 1.12, 0.24);
  mag.rotation.set(0.3, 0.2, -0.35);
  put(mag, Geo.torus(0.16, 0.045, Math.PI * 2, 22), stdMat(C.brass, { roughness: 0.5, metalness: 0.35 }), 0, 0, 0);
  put(mag, Geo.circle(0.14, 22), new THREE.MeshStandardMaterial({ color: new THREE.Color('#E4EFE0'), transparent: true, opacity: 0.5, roughness: 0.2 }), 0, 0, 0);
  put(mag, Geo.cyl(0.04, 0.04, 0.26, 10), stdMat(C.brass, { roughness: 0.5 }), 0, -0.26, 0);
  vis.add(mag);

  return { group: vis, head, eyes, eyeBase: eyes.map((e) => e.scale.clone()), height: 2.6 };
}

function createOrganizer() {
  const vis = new THREE.Group();
  const yellow = stdMat('#D9B25C', { roughness: 0.86 });
  const yellowDeep = stdMat('#C2973F', { roughness: 0.86 });

  const body = put(vis, Geo.capsule(0.42, 0.5), yellow, 0, 0.72, 0);
  body.scale.set(1.05, 1, 0.95);
  put(vis, Geo.ball(0.3, 20), stdMat('#F0DCA6', { roughness: 0.9 }), 0, 0.72, 0.24).scale.set(1, 1.15, 0.42);

  /* 팔 · 발 */
  put(vis, Geo.capsule(0.1, 0.18), yellowDeep, -0.42, 0.82, 0.04, 0, 0, 0.45);
  put(vis, Geo.capsule(0.1, 0.18), yellowDeep, 0.42, 0.82, 0.04, 0, 0, -0.45);
  [[-0.17, 0.13], [0.17, 0.13]].forEach(([x, z]) => {
    put(vis, Geo.ball(0.14, 16), yellowDeep, x, 0.1, z).scale.set(1, 0.7, 1.2);
  });

  /* 머리 */
  const head = new THREE.Group();
  head.position.set(0, 1.28, 0);
  put(head, Geo.ball(0.47, 26), stdMat('#F5E3A8', { roughness: 0.85 }), 0, 0.36, 0);
  const eyes = [];
  [-0.16, 0.16].forEach((x) => {
    const pupil = put(head, Geo.ball(0.076, 16), stdMat('#3B2E2A', { roughness: 0.25 }), x, 0.4, 0.41);
    put(head, Geo.ball(0.028, 10), stdMat('#FFFFFF'), x + 0.03, 0.43, 0.45);
    eyes.push(pupil);
  });
  const smile = put(head, Geo.torus(0.085, 0.022, Math.PI, 16), stdMat('#9C6B2A', { roughness: 0.5 }), 0, 0.26, 0.42);
  smile.rotation.z = Math.PI;
  [-0.29, 0.29].forEach((x) => {
    put(head, Geo.ball(0.075, 12), stdMat('#E8A79A', { transparent: true, opacity: 0.85, roughness: 0.9 }), x, 0.32, 0.36).scale.set(1, 0.75, 0.4);
  });
  /* 머리카락 한 줌 */
  put(head, Geo.ball(0.1, 14), stdMat('#DFC177'), 0.0, 0.79, 0.06).scale.set(1.4, 0.8, 1);
  put(head, Geo.ball(0.075, 12), stdMat('#DFC177'), 0.16, 0.76, 0.02);
  vis.add(head);

  /* 클립보드 */
  const clip = new THREE.Group();
  clip.position.set(0.6, 0.95, 0.3);
  clip.rotation.set(0.12, -0.3, -0.12);
  put(clip, Geo.rb(0.5, 0.62, 0.05, 0.03), stdMat('#FBF1DC', { roughness: 0.7 }), 0, 0, 0);
  put(clip, Geo.rb(0.2, 0.09, 0.07, 0.02), stdMat(C.brass, { roughness: 0.45, metalness: 0.4 }), 0, 0.32, 0.02);
  [0.18, 0.04, -0.1].forEach((y, i) => {
    put(clip, Geo.rb(0.34 - i * 0.04, 0.026, 0.012, 0.005), stdMat('#C0AE94'), 0, y, 0.035);
  });
  vis.add(clip);

  /* 연필 */
  const pencil = put(vis, Geo.cyl(0.028, 0.028, 0.34, 10), stdMat('#B4653F'), -0.36, 1.3, 0.14);
  pencil.rotation.set(0.2, 0, 0.7);

  return { group: vis, head, eyes, eyeBase: eyes.map((e) => e.scale.clone()), height: 2.5 };
}

const CONTACT_TEX = softDiscTexture('rgba(92,62,40,0.8)', 'rgba(92,62,40,0)');

/* ----------------------------------------------------------
   9. 비서 컨트롤러
---------------------------------------------------------- */
const CHAR_SCALE = 1.26;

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

    this.vis.scale.setScalar(CHAR_SCALE);
    this.node = new THREE.Group();
    this.node.add(this.vis);

    const contact = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.9),
      new THREE.MeshBasicMaterial({ map: CONTACT_TEX, transparent: true, depthWrite: false, opacity: 0.6 })
    );
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.014;
    this.node.add(contact);
    this.node.userData.agentKey = this.key;
    this.vis.traverse((child) => { child.userData.agentKey = this.key; });

    const tag = nameTagSprite(this.name, this.color);
    tag.position.set(0, this.height * CHAR_SCALE + 0.5, 0);
    this.tag = tag;
    this.tagY = this.height * CHAR_SCALE + 0.5;
    this.node.add(tag);

    const ring = new THREE.Mesh(
      Geo.torus(0.78, 0.045, Math.PI * 2, 32),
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
    this.tag.position.y = this.tagY + Math.sin(t * 1.5 + this.phase) * 0.03;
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
  kimbba: { key: 'kimbba', name: '김빠', role: '메인 비서', color: '#D45B44', initialChar: 'ㄱ', build: createKimbba },
  cat: { key: 'cat', name: '냥이', role: '주식·시황', color: '#C08A3E', initialChar: '냥', build: createNyang },
  research: { key: 'research', name: '리서치', role: '자료 조사', color: '#3F8C7E', initialChar: 'R', build: createResearch },
  organizer: { key: 'organizer', name: '정리', role: '문서·정리', color: '#B08B3A', initialChar: '정', build: createOrganizer },
};

const assistants = {};
const assistantOrder = ['kimbba', 'cat', 'research', 'organizer'];

/* ----------------------------------------------------------
   10. 씬 조립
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

const initialStates = { kimbba: 'meeting', cat: 'thinking', research: 'searching', organizer: 'working' };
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
   11. 카메라 컨트롤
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
  const ys = [-1.45, 4.35];
  const zs = [-10.4, 10.4];
  const pts = [];
  xs.forEach((x) => ys.forEach((y) => zs.forEach((z) => pts.push(new THREE.Vector3(x, y, z)))));
  return pts;
})();
const VIEW_TARGET = new THREE.Vector3(0, 1.15, 0.4);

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
   12. 저장소 · 채팅 · 보드 UI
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
   13. 이벤트 연결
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
   14. 렌더 루프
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
   15. 시작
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

