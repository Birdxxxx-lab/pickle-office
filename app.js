/* ==========================================================
   피클 오피스 · app.js
   밝고 깔끔한 화이트 모던 도서관(북웜 서재) + 서재 채팅 + 할 일 보드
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
   화이트 벽·책장 + 테라조 바닥 + 우드 상판 + 초록 식물 + 레드 포인트
---------------------------------------------------------- */
const C = {
  bgTop: '#FBFAF7',
  bgEdge: '#DEDBD3',
  slab: '#FFFFFF',
  slabDeep: '#E8E5DE',
  floor: '#E3E0D9',
  rim: '#FDFDFB',
  wall: '#FFFFFF',
  wallShade: '#F1F0EC',
  white: '#FDFDFB',
  whiteSoft: '#F6F5F2',
  shelfBack: '#F0EEEA',
  oak: '#E3C79F',
  oakDeep: '#C9A276',
  oakLight: '#F1DFC3',
  steel: '#C7CBCF',
  steelDark: '#92979C',
  grey: '#B9BDC2',
  greyDeep: '#868C92',
  greyFabric: '#AEB3B8',
  green: '#2F6B4F',
  leaf: '#3F6B4A',
  leafLight: '#6C9B6F',
  leafDark: '#2C5138',
  red: '#B23A34',
  blush: '#F0A697',
  visor: '#334C5C',
  ink: '#2E3033',
  glass: '#DDECF1',
  sky: '#F4FAFF',
};

/* 책등 색 — 밝은 어린이·문학 서가 느낌 */
const BOOKS = [
  '#E4655A', '#F2A15C', '#F2D06A', '#8CC084', '#5FA8C9', '#8A93CE',
  '#C481B4', '#E9E1CE', '#46515C', '#B23A34', '#4E7C58', '#D98C6A',
  '#F0B7A8', '#9FC7DE', '#C9B7DA', '#EBD9A8',
];
const BOOKS_SOFT = ['#D9CBB4', '#BFC9C3', '#DCC6C0', '#C8D2DC', '#E7E0D2', '#B9C8B4'];

function stdMat(color, opts = {}) {
  const {
    roughness = 0.9,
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
  const key = `${color}|${opts.roughness ?? ''}|${opts.metalness ?? ''}|${opts.emissive ?? ''}|${opts.emissiveIntensity ?? ''}|${opts.side ?? ''}|${opts.opacity ?? ''}|${opts.transparent ?? ''}`;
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

/* 둥근 사각형 모양(유리창 파티션 구멍용) */
function roundedRectShape(w, h, r, cx = 0, cy = 0) {
  const s = new THREE.Shape();
  const x = cx - w / 2;
  const y = cy - h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function roundedRectHole(w, h, r, cx = 0, cy = 0) {
  const p = new THREE.Path();
  const x = cx - w / 2;
  const y = cy - h / 2;
  p.moveTo(x + r, y);
  p.lineTo(x + w - r, y);
  p.quadraticCurveTo(x + w, y, x + w, y + r);
  p.lineTo(x + w, y + h - r);
  p.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  p.lineTo(x + r, y + h);
  p.quadraticCurveTo(x, y + h, x, y + h - r);
  p.lineTo(x, y + r);
  p.quadraticCurveTo(x, y, x + r, y);
  return p;
}

/* ----------------------------------------------------------
   2. 캔버스 텍스처 (이름표 · 바닥 명판 · 테라조 · 블라인드)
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
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    roundRect(ctx, 5, 13, w - 10, h - 26, 22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,66,72,0.18)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(33, h / 2, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2E3033';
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

/* 바닥 구역 명판 — 밝은 아크릴 안내판 느낌 */
function floorLabelMesh(text, color) {
  const w = 340;
  const h = 112;
  const tex = makeCanvasTexture(w, h, (ctx) => {
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    roundRect(ctx, 8, 12, w - 16, h - 24, 30);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,66,72,0.14)';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(44, h / 2, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(46,48,51,0.9)';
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

/* 테라조 바닥 — 밝은 회색 바탕에 흰·크림·회색 부스러기 */
function terrazzoTexture() {
  const tex = makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#E4E2DC';
    ctx.fillRect(0, 0, w, h);
    const flecks = [
      ['#FFFFFF', 3.6, 110],
      ['#FBF7EE', 2.8, 70],
      ['#CFCBC2', 2.4, 70],
      ['#B7B2A9', 1.8, 46],
      ['#DCD5C6', 2.2, 54],
      ['#A9A49B', 1.5, 30],
    ];
    flecks.forEach(([color, r, count]) => {
      ctx.fillStyle = color;
      for (let i = 0; i < count; i += 1) {
        const x = rnd() * w;
        const y = rnd() * h;
        const rr = r * (0.55 + rnd() * 0.8);
        ctx.beginPath();
        ctx.ellipse(x, y, rr, rr * (0.6 + rnd() * 0.6), rnd() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    /* 아주 옅은 얼룩 */
    for (let i = 0; i < 22; i += 1) {
      const g = ctx.createRadialGradient(rnd() * w, rnd() * h, 2, rnd() * w, rnd() * h, 40);
      g.addColorStop(0, 'rgba(255,255,255,0.35)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3.2);
  return tex;
}

/* 화이트 블라인드 창 */
function blindTexture() {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.55, '#F3F8FA');
    g.addColorStop(1, '#E9F1F4');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(190,200,205,0.55)';
    ctx.lineWidth = 2;
    for (let y = 6; y < h; y += 9) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    /* 창밖 밝은 빛 */
    const rg = ctx.createRadialGradient(w * 0.5, h * 0.3, 10, w * 0.5, h * 0.4, w * 0.75);
    rg.addColorStop(0, 'rgba(255,255,255,0.9)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, w, h);
  });
}

/* 유리 파티션 너머의 밝은 옆 서가 (은은한 실루엣) */
function nextRoomTexture() {
  return makeCanvasTexture(320, 200, (ctx, w, h) => {
    ctx.fillStyle = '#F4F7F8';
    ctx.fillRect(0, 0, w, h);
    /* 서가 실루엣 */
    for (let r = 0; r < 4; r += 1) {
      const y = 40 + r * 40;
      ctx.fillStyle = 'rgba(196,199,199,0.95)';
      ctx.fillRect(10, y, w - 20, 5);
      let x = 16;
      const palette = ['#D98F80', '#E8B47F', '#E6D48A', '#9CC59A', '#8FB8CE', '#A7AEDA', '#CBA5C4', '#D8CFBD'];
      while (x < w - 24) {
        const bw = 5 + Math.random() * 7;
        const bh = 16 + Math.random() * 14;
        ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
        ctx.globalAlpha = 0.95;
        ctx.fillRect(x, y - bh, bw, bh);
        x += bw + 1.5;
      }
      ctx.globalAlpha = 1;
    }
    /* 밝은 창빛 + 가장자리 음영 */
    const g = ctx.createRadialGradient(w * 0.68, h * 0.3, 8, w * 0.62, h * 0.5, w * 0.7);
    g.addColorStop(0, 'rgba(255,255,255,0.98)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(210,218,220,0.35)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

/* 활짝 열린 서가 앞면(책등이 촘촘히 꽂힌 모습) — 멀리 보이는 벽면용 */
function booksWallTexture() {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#F6F4EF';
    ctx.fillRect(0, 0, w, h);
    const rows = 5;
    for (let r = 0; r < rows; r += 1) {
      const y = (r * h) / rows;
      let x = 0;
      while (x < w) {
        const bw = 3 + Math.random() * 6;
        const bh = (h / rows) * (0.55 + Math.random() * 0.34);
        const palette = ['#E4655A', '#F2A15C', '#F2D06A', '#8CC084', '#5FA8C9', '#8A93CE', '#C481B4', '#E9E1CE'];
        ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
        ctx.globalAlpha = 0.85;
        ctx.fillRect(x, y + (h / rows) - bh - 3, bw, bh);
        x += bw + 1;
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#E4E1DA';
      ctx.fillRect(0, y + h / rows - 3, w, 3);
    }
  });
}

/* ----------------------------------------------------------
   3. 씬 · 카메라 · 조명 (밝은 주광)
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
scene.background = (() => {
  const tex = makeCanvasTexture(512, 512, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.3, 30, w * 0.5, h * 0.55, 420);
    g.addColorStop(0, C.bgTop);
    g.addColorStop(0.55, '#F2F0EB');
    g.addColorStop(0.85, '#E3E0D8');
    g.addColorStop(1, C.bgEdge);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  return tex;
})();
scene.fog = new THREE.Fog(C.bgEdge, 70, 130);

const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 240);

const hemi = new THREE.HemisphereLight(0xFFFFFF, 0xE7E3DA, 0.92);
scene.add(hemi);

const ambient = new THREE.AmbientLight(0xFFFFFF, 0.42);
scene.add(ambient);

const keyLight = new THREE.DirectionalLight(0xFFFDF8, 1.55);
keyLight.position.set(13, 22, 11);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(isSmall ? 1024 : 2048, isSmall ? 1024 : 2048);
keyLight.shadow.camera.left = -19;
keyLight.shadow.camera.right = 19;
keyLight.shadow.camera.top = 19;
keyLight.shadow.camera.bottom = -19;
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 70;
keyLight.shadow.bias = -0.0005;
keyLight.shadow.normalBias = 0.03;
keyLight.shadow.radius = 3.5;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xDCEAF4, 0.42);
fillLight.position.set(-14, 11, -9);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xFFFFFF, 0.26);
rimLight.position.set(-6, 8, 16);
scene.add(rimLight);

/* 바깥 바닥 그림자 */
{
  const shadowTex = softDiscTexture('rgba(120,120,116,0.32)', 'rgba(120,120,116,0)');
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
  working: { label: '열람 구역', short: '열람', color: '#B98B57', at: [-9.0, -4.6] },
  searching: { label: '서가 구역', short: '서가', color: '#2F6B4F', at: [7.2, -5.0] },
  meeting: { label: '세미나 테이블', short: '세미나', color: '#5C6B7A', at: [0, 2.6] },
  resting: { label: '북카페 라운지', short: '라운지', color: '#7E8C6A', at: [7.8, 7.2] },
  thinking: { label: '창가 독서존', short: '독서', color: '#6B8E9E', at: [-10.4, 4.6] },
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
    const x = MEETING_CENTER[0] + Math.cos(a) * 3.4;
    const z = MEETING_CENTER[1] + Math.sin(a) * 3.4;
    slots.push({ x, z, rot: faceTo(x, z, MEETING_CENTER[0], MEETING_CENTER[1]) });
  }
  return slots;
})();

const ANCHORS = {
  /* 열람: 왼쪽 벽 독서실 책상 네 자리 (책상을 바라보고 앉은 방향) */
  working: [
    { x: -10.1, z: -7.5, rot: faceTo(-10.1, -7.5, -11.9, -7.5) },
    { x: -10.1, z: -5.3, rot: faceTo(-10.1, -5.3, -11.9, -5.3) },
    { x: -10.1, z: -3.1, rot: faceTo(-10.1, -3.1, -11.9, -3.1) },
    { x: -10.1, z: -0.9, rot: faceTo(-10.1, -0.9, -11.9, -0.9) },
  ],
  /* 서가: 서가와 검색대 사이 */
  searching: [
    { x: 4.0, z: -3.05, rot: faceTo(4.0, -3.05, 4.0, -4.6) },
    { x: 6.6, z: -6.3, rot: faceTo(6.6, -6.3, 6.6, -7.6) },
    { x: 9.7, z: -3.2, rot: faceTo(9.7, -3.2, 9.7, -4.8) },
    { x: 11.3, z: -6.4, rot: faceTo(11.3, -6.4, 11.3, -7.8) },
  ],
  meeting: meetingSlots,
  /* 라운지 */
  resting: [
    { x: 9.7, z: 7.6, rot: faceTo(9.7, 7.6, 8.6, 9.0) },
    { x: 5.3, z: 7.4, rot: faceTo(5.3, 7.4, 8.4, 8.8) },
    { x: 8.0, z: 6.1, rot: faceTo(8.0, 6.1, 8.0, 8.4) },
    { x: 10.2, z: 8.9, rot: faceTo(10.2, 8.9, 8.6, 9.0) },
  ],
  /* 창가 독서존 */
  thinking: [
    { x: -10.0, z: 5.2, rot: faceTo(-10.0, 5.2, -12.6, 4.6) },
    { x: -9.0, z: 7.0, rot: faceTo(-9.0, 7.0, -12.6, 4.6) },
    { x: -11.2, z: 7.8, rot: faceTo(-11.2, 7.8, -12.6, 4.6) },
    { x: -9.4, z: 3.4, rot: faceTo(-9.4, 3.4, -12.6, 4.6) },
  ],
};

/* ----------------------------------------------------------
   5. 방 만들기
---------------------------------------------------------- */
const world = new THREE.Group();
scene.add(world);

const whiteMat = () => matOf(C.white, { roughness: 0.86 });
const wallMat = () => matOf(C.wall, { roughness: 0.94 });

/* --- 벽 --- */
function buildBackWall() {
  const wallZ = -9.98;
  const wall = put(world, Geo.rb(27.2, 4.1, 0.4, 0.08), wallMat(), 0, 2.05, wallZ);
  wall.castShadow = false;

  /* 걸레받이 · 상단 몰딩 */
  put(world, Geo.rb(27.2, 0.14, 0.12, 0.03), matOf('#E6E4DE', { roughness: 0.9 }), 0, 0.07, wallZ + 0.22);
  put(world, Geo.rb(27.3, 0.1, 0.16, 0.03), matOf('#F7F6F2', { roughness: 0.9 }), 0, 3.98, wallZ + 0.22);

  /* 가운데: 둥근 모서리 유리창 파티션 (너머로 밝은 옆 서가) */
  makeGlassPartition(world, -0.6, wallZ + 0.22, { width: 5.6, height: 3.5, holeW: 3.1, holeH: 1.85, holeY: 1.55 });
}

function buildLeftWall() {
  const wallX = -12.98;
  const wall = put(world, Geo.rb(0.4, 4.1, 20.4, 0.08), wallMat(), wallX, 2.05, 0);
  wall.castShadow = false;
  put(world, Geo.rb(0.12, 0.14, 20.4, 0.03), matOf('#E6E4DE', { roughness: 0.9 }), wallX + 0.22, 0.07, 0);
  put(world, Geo.rb(0.16, 0.1, 20.4, 0.03), matOf('#F7F6F2', { roughness: 0.9 }), wallX + 0.22, 3.98, 0);

  /* 독서실 뒤 창 (블라인드) */
  makeBlindWindow(world, wallX + 0.24, -5.0, { width: 5.2, height: 2.5, sill: 1.15, rotY: Math.PI / 2 });
  /* 창가 독서존 창 (블라인드) */
  makeBlindWindow(world, wallX + 0.24, 4.5, { width: 3.8, height: 2.35, sill: 1.0, rotY: Math.PI / 2 });
}

/* --- 바닥 · 테두리 · 구역 명판 --- */
function buildBase() {
  const slab = put(world, Geo.rb(26.4, 1.36, 20.4, 0.5), matOf('#FFFFFF', { roughness: 0.9 }), 0, -0.68, 0);
  slab.receiveShadow = true;
  put(world, Geo.rb(26.6, 0.12, 20.6, 0.06), matOf('#EFEDE7', { roughness: 0.9 }), 0, -1.3, 0);

  const floorTex = terrazzoTexture();
  const floor = new THREE.Mesh(
    Geo.plane(25.7, 19.7),
    new THREE.MeshStandardMaterial({ map: floorTex, color: new THREE.Color('#FFFFFF'), roughness: 0.62, metalness: 0.02 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.008, 0);
  floor.receiveShadow = true;
  world.add(floor);

  buildBackWall();
  buildLeftWall();

  /* 낮은 흰 테두리 */
  const rimMat = matOf('#FDFDFB', { roughness: 0.88 });
  put(world, Geo.rb(26.6, 0.3, 0.36, 0.12), rimMat, 0, 0.15, 10.0);
  put(world, Geo.rb(0.36, 0.3, 20.5, 0.12), rimMat, 13.0, 0.15, 0);
  put(world, Geo.rb(26.7, 0.06, 0.44, 0.03), matOf(C.oak, { roughness: 0.82 }), 0, 0.31, 10.0);
  put(world, Geo.rb(0.44, 0.06, 20.6, 0.03), matOf(C.oak, { roughness: 0.82 }), 13.0, 0.31, 0);

  /* 구역 바닥 명판 */
  const labels = {
    working: [-8.4, -2.2],
    searching: [7.0, -2.0],
    meeting: [0, -0.9],
    resting: [7.8, 4.9],
    thinking: [-9.2, 3.5],
  };
  Object.entries(labels).forEach(([key, [x, z]]) => {
    const mesh = floorLabelMesh(ZONES[key].label, ZONES[key].color);
    mesh.position.set(x, 0.055, z);
    world.add(mesh);
  });
}

/* --- 흰 파티션 + 둥근 사각 유리창 --- */
function makeGlassPartition(parent, x, z, opts = {}) {
  const { width = 5.6, height = 3.5, holeW = 3.0, holeH = 1.8, holeY = 1.55 } = opts;
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const shape = roundedRectShape(width, height, 0.04);
  shape.holes.push(roundedRectHole(holeW, holeH, 0.28, 0, holeY));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelSize: 0.015,
    bevelThickness: 0.015,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.translate(0, 0, -0.07);
  const panel = new THREE.Mesh(geo, matOf(C.white, { roughness: 0.86 }));
  panel.castShadow = true;
  panel.receiveShadow = true;
  g.add(panel);

  /* 유리 */
  const glass = new THREE.Mesh(
    Geo.plane(holeW - 0.04, holeH - 0.04),
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#CFE6EC'),
      transparent: true,
      opacity: 0.3,
      roughness: 0.08,
      metalness: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  glass.position.set(0, holeY, 0);
  glass.renderOrder = 3;
  g.add(glass);

  /* 유리 너머 밝은 옆 서가 */
  const back = new THREE.Mesh(
    Geo.plane(holeW + 0.4, holeH + 0.4),
    new THREE.MeshBasicMaterial({ map: nextRoomTexture() })
  );
  back.position.set(0, holeY, -0.5);
  g.add(back);
  const glow = new THREE.Mesh(
    Geo.plane(holeW + 0.6, holeH + 0.6),
    new THREE.MeshBasicMaterial({ map: softDiscTexture('rgba(255,255,255,0.85)', 'rgba(255,255,255,0)'), transparent: true, depthWrite: false })
  );
  glow.position.set(0, holeY, -0.42);
  g.add(glow);

  /* 창틀 마감 (살짝 회색을 넣어 창이 도드라지게) */
  const trimMat = matOf('#EDEBE5', { roughness: 0.88 });
  put(g, Geo.rb(holeW + 0.26, 0.1, 0.13, 0.03), trimMat, 0, holeY + holeH / 2 + 0.05, 0.1);
  put(g, Geo.rb(holeW + 0.26, 0.1, 0.13, 0.03), trimMat, 0, holeY - holeH / 2 - 0.05, 0.1);
  put(g, Geo.rb(0.1, holeH + 0.1, 0.13, 0.03), trimMat, -holeW / 2 - 0.05, holeY, 0.1);
  put(g, Geo.rb(0.1, holeH + 0.1, 0.13, 0.03), trimMat, holeW / 2 + 0.05, holeY, 0.1);

  parent.add(g);
  return g;
}

/* --- 블라인드 창 --- */
function makeBlindWindow(parent, x, z, opts = {}) {
  const { width = 5, height = 2.4, sill = 1.1, rotY = 0 } = opts;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;

  const frame = matOf('#FFFFFF', { roughness: 0.8 });
  /* 창틀 */
  put(g, Geo.rb(0.12, height + 0.12, 0.16, 0.03), frame, -width / 2, sill + height / 2, 0.06);
  put(g, Geo.rb(0.12, height + 0.12, 0.16, 0.03), frame, width / 2, sill + height / 2, 0.06);
  put(g, Geo.rb(width + 0.16, 0.12, 0.16, 0.03), frame, 0, sill + height + 0.04, 0.06);
  /* 창턱 (우드) */
  put(g, Geo.rb(width + 0.34, 0.1, 0.34, 0.03), matOf(C.oak, { roughness: 0.82 }), 0, sill - 0.04, 0.1);

  /* 블라인드 */
  const blind = new THREE.Mesh(
    Geo.plane(width - 0.1, height - 0.06),
    new THREE.MeshStandardMaterial({
      map: blindTexture(),
      emissive: new THREE.Color('#FFFFFF'),
      emissiveIntensity: 0.55,
      roughness: 0.85,
      side: THREE.DoubleSide,
    })
  );
  blind.position.set(0, sill + height / 2, 0.02);
  blind.castShadow = false;
  g.add(blind);

  /* 블라인드 줄 */
  put(g, Geo.cyl(0.012, 0.012, height - 0.1, 6), matOf('#E8E8E4', { roughness: 0.9 }), -width * 0.22, sill + height / 2, 0.06);
  put(g, Geo.cyl(0.012, 0.012, height - 0.1, 6), matOf('#E8E8E4', { roughness: 0.9 }), width * 0.22, sill + height / 2, 0.06);

  parent.add(g);
  return g;
}

/* ----------------------------------------------------------
   6. 소품 헬퍼
---------------------------------------------------------- */
const BOOK_GEO = new RoundedBoxGeometry(1, 1, 1, 2, 0.05);

function makeBook(parent, x, y, z, w, h, d, color, ry = 0, opts = {}) {
  const mesh = new THREE.Mesh(BOOK_GEO, matOf(color, { roughness: 0.86 }));
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  mesh.castShadow = opts.shadow !== false;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeBookStack(parent, x, y, z, opts = {}) {
  const { count = 4, size = 1, ry = 0, palette = BOOKS, spread = 0.05 } = opts;
  let yy = y;
  for (let i = 0; i < count; i += 1) {
    const w = (0.46 + rnd() * 0.18) * size;
    const d = (0.32 + rnd() * 0.14) * size;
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
      { shadow: true }
    );
    yy += h + 0.004;
  }
  return yy;
}

function makeOpenBook(parent, x, y, z, ry = 0, scale = 1, coverColor = null) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  g.scale.setScalar(scale);
  const paper = matOf('#FFFFFF', { roughness: 0.94 });
  put(g, Geo.rb(0.78, 0.035, 0.54, 0.015), matOf(coverColor || pick(BOOKS), { roughness: 0.8 }), 0, 0.018, 0);
  put(g, Geo.rb(0.36, 0.03, 0.5, 0.01), paper, -0.19, 0.04, 0, 0, 0, -0.075);
  put(g, Geo.rb(0.36, 0.03, 0.5, 0.01), paper, 0.19, 0.04, 0, 0, 0, 0.075);
  for (let i = 0; i < 5; i += 1) {
    const zz = -0.16 + i * 0.08;
    put(g, Geo.rb(0.26, 0.008, 0.012, 0.004), matOf('#C9C4B8', { roughness: 0.9 }), -0.19, 0.058, zz);
    put(g, Geo.rb(0.26, 0.008, 0.012, 0.004), matOf('#C9C4B8', { roughness: 0.9 }), 0.19, 0.058, zz);
  }
  parent.add(g);
  return g;
}

function makeMug(parent, x, y, z, color = '#FFFFFF') {
  put(parent, Geo.cyl(0.1, 0.088, 0.16, 20), matOf(color, { roughness: 0.5 }), x, y, z);
  const handle = put(parent, Geo.torus(0.07, 0.021, Math.PI * 1.5, 16), matOf(color, { roughness: 0.5 }), x + 0.095, y, z);
  handle.rotation.z = -Math.PI / 2;
}

/* 잎 넓은 화초 (몬스테라 느낌) */
function makeBigPlant(parent, x, z, scale = 1, potColor = '#FFFFFF') {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  put(g, Geo.cyl(0.42, 0.34, 0.52, 22), matOf(potColor, { roughness: 0.8 }), 0, 0.26, 0);
  put(g, Geo.cyl(0.36, 0.36, 0.06, 22), matOf('#EDEBE4', { roughness: 0.9 }), 0, 0.52, 0);
  const stems = [
    [-0.12, 0.9, 0.05, -0.35, 1.05],
    [0.16, 1.05, -0.08, 0.45, 1.15],
    [0.02, 1.2, 0.12, 0.1, 1.35],
    [-0.24, 1.0, -0.16, -0.55, 0.95],
  ];
  const leafMats = [matOf(C.leaf, { roughness: 0.82 }), matOf(C.leafLight, { roughness: 0.82 }), matOf(C.leafDark, { roughness: 0.82 })];
  stems.forEach(([sx, sy, sz, tilt, size], i) => {
    const stem = put(g, Geo.cyl(0.022, 0.026, sy, 8), matOf('#4E6B4A', { roughness: 0.85 }), sx, sy / 2 + 0.4, sz, 0, 0, -tilt * 0.25);
    stem.castShadow = false;
    const leaf = put(g, Geo.ball(size * 0.42, 16), leafMats[i % leafMats.length], sx * 1.5, sy + 0.42, sz, 0.2, i * 0.7, tilt * 0.5);
    leaf.scale.set(1.5, 0.16, 1.05);
  });
  parent.add(g);
  return g;
}

/* 작은 화분 */
function makePlant(parent, x, z, scale = 1, potColor = '#FFFFFF') {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  put(g, Geo.cyl(0.22, 0.18, 0.3, 18), matOf(potColor, { roughness: 0.82 }), 0, 0.15, 0);
  put(g, Geo.cyl(0.19, 0.19, 0.04, 18), matOf('#EFEDE6', { roughness: 0.9 }), 0, 0.3, 0);
  put(g, Geo.ball(0.26, 16), matOf(C.leafLight, { roughness: 0.85 }), 0, 0.5, 0).scale.set(1, 0.8, 1);
  put(g, Geo.ball(0.16, 14), matOf(C.leaf, { roughness: 0.85 }), 0.16, 0.66, 0.06);
  put(g, Geo.ball(0.13, 12), matOf(C.leafLight, { roughness: 0.85 }), -0.15, 0.7, -0.05);
  parent.add(g);
  return g;
}

/* 러그 — 밝은 단색 + 얇은 테두리 */
function rugCanvas(w, d, inner, border, accent, round = false) {
  const W = 440;
  const H = Math.max(150, Math.round((W * d) / w));
  return makeCanvasTexture(W, H, (ctx) => {
    ctx.clearRect(0, 0, W, H);
    const m = Math.round(Math.min(W, H) * 0.07);
    if (round) {
      ctx.fillStyle = border;
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, Math.min(W, H) / 2 - 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = inner;
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, Math.min(W, H) / 2 - m, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = border;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = inner;
      ctx.fillRect(m, m, W - 2 * m, H - 2 * m);
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = 2.4;
      ctx.strokeRect(m + 8, m + 8, W - 2 * m - 16, H - 2 * m - 16);
      ctx.globalAlpha = 1;
    }
    /* 파일 결 */
    ctx.globalAlpha = 0.05;
    ctx.strokeStyle = '#5C6066';
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 7) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y < H; y += 7) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });
}

function makeRug(parent, x, z, w, d, inner, border, accent = '#D8D4CB', opts = {}) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  if (opts.rotY) g.rotation.y = opts.rotY;
  const edge = new THREE.Mesh(Geo.rb(w, 0.02, d, 0.1), matOf(border, { roughness: 0.96 }));
  edge.position.y = 0.011;
  edge.receiveShadow = true;
  g.add(edge);
  const face = new THREE.Mesh(
    Geo.plane(w - 0.04, d - 0.04),
    new THREE.MeshStandardMaterial({ map: rugCanvas(w, d, inner, border, accent), roughness: 0.95, transparent: true })
  );
  face.rotation.x = -Math.PI / 2;
  face.position.y = 0.024;
  face.receiveShadow = true;
  g.add(face);
  parent.add(g);
  return g;
}

function makeRoundRug(parent, x, z, r, inner, border, accent = '#D8D4CB') {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const edge = new THREE.Mesh(Geo.circle(r, 56), matOf(border, { roughness: 0.96 }));
  edge.rotation.x = -Math.PI / 2;
  edge.position.y = 0.012;
  edge.receiveShadow = true;
  g.add(edge);
  const face = new THREE.Mesh(
    Geo.plane(r * 2 - 0.05, r * 2 - 0.05),
    new THREE.MeshStandardMaterial({ map: rugCanvas(r * 2, r * 2, inner, border, accent, true), roughness: 0.95, transparent: true })
  );
  face.rotation.x = -Math.PI / 2;
  face.position.y = 0.026;
  face.receiveShadow = true;
  g.add(face);
  parent.add(g);
  return g;
}

/* 원목 2단 스텝 스툴 */
function makeStepStool(parent, x, z, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const wood = matOf(C.oak, { roughness: 0.8 });
  const woodDeep = matOf(C.oakDeep, { roughness: 0.82 });
  /* 옆판 두 장 */
  [-0.36, 0.36].forEach((px) => {
    put(g, Geo.rb(0.07, 0.62, 0.5, 0.02), woodDeep, px, 0.31, 0);
    put(g, Geo.rb(0.07, 0.3, 0.42, 0.02), woodDeep, px, 0.15, 0.42);
    put(g, Geo.rb(0.07, 0.32, 0.28, 0.02), woodDeep, px, 0.78, -0.16);
  });
  /* 두 단 */
  put(g, Geo.rb(0.66, 0.06, 0.42, 0.02), wood, 0, 0.3, 0.28);
  put(g, Geo.rb(0.66, 0.06, 0.34, 0.02), wood, 0, 0.62, -0.1);
  /* 손잡이 홈 */
  put(g, Geo.rb(0.2, 0.02, 0.06, 0.01), matOf('#D3B183', { roughness: 0.85 }), 0, 0.62, -0.1);
  parent.add(g);
  return g;
}

/* 화이트 공기청정기 */
function makeAirPurifier(parent, x, z, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  put(g, Geo.rb(0.62, 1.05, 0.5, 0.14), matOf('#FFFFFF', { roughness: 0.72 }), 0, 0.52, 0);
  put(g, Geo.rb(0.64, 0.06, 0.52, 0.04), matOf('#F2F1ED', { roughness: 0.8 }), 0, 1.06, 0);
  /* 앞면 홈 · 표시창 */
  put(g, Geo.rb(0.4, 0.5, 0.03, 0.02), matOf('#F3F2EE', { roughness: 0.9 }), 0, 0.5, 0.26);
  const ring = put(g, Geo.torus(0.1, 0.016, Math.PI * 2, 24), matOf('#D7DBDD', { roughness: 0.6 }), 0, 0.88, 0.27);
  ring.castShadow = false;
  put(g, Geo.circle(0.055, 20), new THREE.MeshStandardMaterial({ color: '#CFE7E0', emissive: '#9FD8C8', emissiveIntensity: 0.7, roughness: 0.5 }), 0, 0.88, 0.275);
  /* 바닥 다리 */
  [[-0.24, -0.18], [0.24, -0.18], [-0.24, 0.18], [0.24, 0.18]].forEach(([px, pz]) => {
    put(g, Geo.cyl(0.035, 0.035, 0.1, 8), matOf('#E9E8E4', { roughness: 0.8 }), px, 0.05, pz);
  });
  parent.add(g);
  return g;
}

/* 회색 사무용 의자 */
function makeChair(parent, x, z, rotY = 0, opts = {}) {
  const { seat = '#B7BCC1', frame = '#E4E5E6' } = opts;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const fabric = matOf(seat, { roughness: 0.92 });
  const metal = matOf(frame, { roughness: 0.6, metalness: 0.15 });
  /* 발판 다리 */
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * Math.PI * 2;
    put(g, Geo.capsule(0.028, 0.34), metal, Math.cos(a) * 0.2, 0.12, Math.sin(a) * 0.2, 0, -a, Math.PI / 2 - 0.25);
  }
  put(g, Geo.cyl(0.05, 0.05, 0.26, 10), metal, 0, 0.24, 0);
  /* 좌판 */
  put(g, Geo.rb(0.52, 0.1, 0.48, 0.07), fabric, 0, 0.44, 0);
  put(g, Geo.rb(0.5, 0.05, 0.44, 0.05), matOf('#C6CACD', { roughness: 0.92 }), 0, 0.49, 0);
  /* 등판 */
  put(g, Geo.rb(0.48, 0.56, 0.08, 0.07), fabric, 0, 0.76, -0.21, -0.12);
  /* 팔걸이 */
  [-0.28, 0.28].forEach((px) => {
    put(g, Geo.rb(0.05, 0.2, 0.05, 0.02), metal, px, 0.56, -0.02);
    put(g, Geo.rb(0.07, 0.045, 0.3, 0.02), metal, px, 0.67, 0.05);
  });
  parent.add(g);
  return g;
}

/* 흰 상판 + 우드 엣지 테이블 */
function makeTable(parent, x, z, w, d, h = 1.28, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  put(g, Geo.rb(w, 0.09, d, 0.03), matOf('#FFFFFF', { roughness: 0.62 }), 0, h, 0);
  put(g, Geo.rb(w, 0.035, 0.05, 0.012), matOf(C.oak, { roughness: 0.8 }), 0, h + 0.005, d / 2 - 0.01);
  put(g, Geo.rb(w, 0.035, 0.05, 0.012), matOf(C.oak, { roughness: 0.8 }), 0, h + 0.005, -d / 2 + 0.01);
  [[-w / 2 + 0.18, -d / 2 + 0.16], [w / 2 - 0.18, -d / 2 + 0.16], [-w / 2 + 0.18, d / 2 - 0.16], [w / 2 - 0.18, d / 2 - 0.16]].forEach(([px, pz]) => {
    put(g, Geo.cyl(0.045, 0.05, h - 0.05, 10), matOf('#EFEFEC', { roughness: 0.7 }), px, (h - 0.05) / 2, pz);
  });
  parent.add(g);
  return g;
}

/* 흰 원형 테이블 */
function makeRoundTable(parent, x, z, r = 1.5, h = 1.24) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  put(g, Geo.cyl(r, r, 0.09, 44), matOf('#FFFFFF', { roughness: 0.62 }), 0, h, 0);
  put(g, Geo.cyl(r + 0.02, r + 0.02, 0.035, 44), matOf(C.oak, { roughness: 0.8 }), 0, h - 0.05, 0);
  put(g, Geo.cyl(0.14, 0.2, h - 0.1, 20), matOf('#EDEDE9', { roughness: 0.7 }), 0, (h - 0.1) / 2, 0);
  put(g, Geo.cyl(r * 0.42, r * 0.46, 0.06, 28), matOf('#EDEDE9', { roughness: 0.7 }), 0, 0.03, 0);
  parent.add(g);
  return g;
}

/* 흰 선반장(낮은 서가) */
function makeLowShelf(parent, x, z, w, h, d, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const white = matOf('#FFFFFF', { roughness: 0.84 });
  put(g, Geo.rb(w, h, 0.08, 0.03), matOf(C.shelfBack, { roughness: 0.9 }), 0, h / 2, -d / 2 + 0.05);
  put(g, Geo.rb(0.1, h, d, 0.03), white, -w / 2 + 0.05, h / 2, 0);
  put(g, Geo.rb(0.1, h, d, 0.03), white, w / 2 - 0.05, h / 2, 0);
  put(g, Geo.rb(w + 0.08, 0.08, d + 0.08, 0.03), white, 0, h, 0);
  put(g, Geo.rb(w, 0.07, d, 0.02), white, 0, 0.045, 0);
  const rows = Math.max(2, Math.round(h / 0.55));
  const gap = (h - 0.22) / rows;
  for (let r = 0; r < rows; r += 1) {
    const y = 0.12 + r * gap;
    put(g, Geo.rb(w - 0.16, 0.06, d - 0.06, 0.02), white, 0, y, 0.02);
    fillShelfRow(g, -w / 2 + 0.14, w / 2 - 0.14, y + 0.035, d - 0.1, gap);
  }
  parent.add(g);
  return g;
}

/* 키 큰 흰 책장 */
function buildBookcase(parent, opt = {}) {
  const o = Object.assign(
    {
      x: 0,
      z: 0,
      width: 6,
      height: 3.5,
      depth: 0.7,
      rows: 5,
      rotY: 0,
      bayTarget: 2.1,
      decor: true,
    },
    opt
  );
  const g = new THREE.Group();
  g.position.set(o.x, 0, o.z);
  g.rotation.y = o.rotY;
  parent.add(g);

  const white = matOf('#FFFFFF', { roughness: 0.84 });
  const back = matOf(C.shelfBack, { roughness: 0.92 });
  put(g, Geo.rb(o.width, o.height, 0.08, 0.03), back, 0, o.height / 2, -o.depth / 2 + 0.05);
  put(g, Geo.rb(0.12, o.height + 0.06, o.depth, 0.04), white, -o.width / 2 + 0.06, o.height / 2 + 0.03, 0);
  put(g, Geo.rb(0.12, o.height + 0.06, o.depth, 0.04), white, o.width / 2 - 0.06, o.height / 2 + 0.03, 0);
  put(g, Geo.rb(o.width + 0.14, 0.1, o.depth + 0.08, 0.03), white, 0, o.height + 0.05, 0.01);
  put(g, Geo.rb(o.width + 0.06, 0.12, o.depth + 0.04, 0.03), white, 0, 0.06, 0.01);

  const innerW = o.width - 0.24;
  const bays = Math.max(1, Math.round(o.width / o.bayTarget));
  const bayW = innerW / bays;
  for (let i = 1; i < bays; i += 1) {
    put(g, Geo.rb(0.06, o.height - 0.2, o.depth - 0.1, 0.02), white, -innerW / 2 + i * bayW, o.height / 2, 0.02);
  }
  const usable = o.height - 0.26;
  const gap = usable / o.rows;
  for (let r = 0; r < o.rows; r += 1) {
    const y = 0.14 + r * gap;
    put(g, Geo.rb(innerW + 0.04, 0.055, o.depth - 0.06, 0.02), white, 0, y, 0.01);
    for (let b = 0; b < bays; b += 1) {
      const left = -innerW / 2 + b * bayW + 0.07;
      const right = left + bayW - 0.14;
      fillShelfRow(g, left, right, y + 0.028, o.depth, gap);
    }
  }

  if (o.decor) {
    makeBookStack(g, -o.width * 0.3, o.height + 0.1, 0.02, { count: 3, size: 0.8 });
    makePlant(g, o.width * 0.28, 0.02, 0.5);
    g.children[g.children.length - 1].position.y = o.height + 0.1;
  }
  return g;
}

function fillShelfRow(g, left, right, y, depth, gap) {
  const maxH = Math.min(0.44, gap - 0.1);
  const zFront = depth / 2 - 0.03;
  let x = left;
  while (x < right - 0.1) {
    const roll = rnd();
    if (roll < 0.05) {
      x += 0.08 + rnd() * 0.1;
      continue;
    }
    if (roll < 0.12) {
      /* 앞면을 보여 주는 책 (표지 진열) */
      const sw = 0.3 + rnd() * 0.08;
      const sh = Math.min(maxH, 0.3 + rnd() * 0.08);
      makeBook(g, x + sw / 2, y + sh / 2, zFront - 0.1, sw, sh, 0.06, pick(BOOKS), 0, { shadow: false });
      x += sw + 0.05;
      continue;
    }
    if (roll < 0.19) {
      const sw = 0.26 + rnd() * 0.1;
      const sd = 0.22 + rnd() * 0.06;
      const n = 2 + Math.floor(rnd() * 3);
      let yy = y + 0.012;
      for (let i = 0; i < n; i += 1) {
        const h = 0.055 + rnd() * 0.025;
        makeBook(g, x + sw / 2, yy + h / 2, zFront - sd / 2, sw, h, sd, pick(BOOKS), (rnd() - 0.5) * 0.12, { shadow: false });
        yy += h;
      }
      x += sw + 0.05;
      continue;
    }
    const w = 0.075 + rnd() * 0.075;
    const h = Math.max(0.24, Math.min(maxH, 0.3 + rnd() * 0.14));
    const d = 0.2 + rnd() * 0.06;
    makeBook(g, x + w / 2, y + h / 2, zFront - d / 2, w, h, d, pick(BOOKS), (rnd() - 0.5) * 0.02, { shadow: false });
    x += w + 0.008;
  }
}

/* 지구본 */
function makeGlobe(parent, x, y, z, s = 1) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(s);
  const ocean = matOf('#7FA9C4', { roughness: 0.5 });
  const land = matOf('#A8C48F', { roughness: 0.8 });
  put(g, Geo.cyl(0.11, 0.15, 0.06, 16), matOf('#E9E7E1', { roughness: 0.8 }), 0, 0.03, 0);
  put(g, Geo.cyl(0.024, 0.028, 0.16, 10), matOf('#CFD3D5', { roughness: 0.5, metalness: 0.3 }), 0, 0.13, 0);
  put(g, Geo.ball(0.3, 26), ocean, 0, 0.44, 0);
  put(g, Geo.ball(0.12, 16), land, 0.12, 0.56, 0.15).scale.set(1.15, 0.8, 0.8);
  put(g, Geo.ball(0.08, 14), land, -0.06, 0.42, 0.24).scale.set(1.2, 1.5, 0.7);
  put(g, Geo.ball(0.075, 12), land, 0.19, 0.36, -0.13).scale.set(0.9, 1.2, 0.9);
  put(g, Geo.ball(0.055, 12), land, -0.2, 0.52, -0.1).scale.set(1.4, 0.9, 0.8);
  const ring = put(g, Geo.torus(0.34, 0.018, Math.PI * 2, 30), matOf('#D3D7D9', { roughness: 0.4, metalness: 0.35 }), 0, 0.44, 0);
  ring.rotation.set(0.2, 0.35, 0);
  parent.add(g);
  return g;
}

/* 작은 화이트 북 라이트 (데스크 램프) */
function makeDeskLamp(parent, x, y, z, opts = {}) {
  const { light = 0 } = opts;
  const g = new THREE.Group();
  g.position.set(x, y, z);
  put(g, Geo.cyl(0.13, 0.15, 0.04, 16), matOf('#F2F1ED', { roughness: 0.7 }), 0, 0.02, 0);
  put(g, Geo.cyl(0.02, 0.022, 0.3, 10), matOf('#F2F1ED', { roughness: 0.7 }), 0, 0.18, 0);
  put(g, Geo.cone(0.2, 0.22, 20, true), matOf('#FFFFFF', { roughness: 0.8, side: THREE.DoubleSide }), 0, 0.42, 0);
  const bulb = put(
    g,
    Geo.ball(0.07, 12),
    new THREE.MeshStandardMaterial({ color: '#FFFDF2', emissive: '#FFF0CC', emissiveIntensity: 1.6, roughness: 0.4 }),
    0,
    0.36,
    0
  );
  bulb.castShadow = false;
  if (light > 0) {
    const pl = new THREE.PointLight(0xFFE9C4, light, 4.2, 2);
    pl.position.set(0, 0.4, 0);
    g.add(pl);
  }
  parent.add(g);
  return g;
}

/* 플로어 스탠드 (화이트) */
function makeFloorLamp(parent, x, z, opts = {}) {
  const { light = 5 } = opts;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const metal = matOf('#E7E7E4', { roughness: 0.6, metalness: 0.1 });
  put(g, Geo.cyl(0.26, 0.3, 0.06, 20), metal, 0, 0.03, 0);
  put(g, Geo.cyl(0.035, 0.04, 2.0, 10), metal, 0, 1.03, 0);
  put(g, Geo.cyl(0.42, 0.46, 0.34, 24, true), matOf('#FFFFFF', { roughness: 0.9, side: THREE.DoubleSide }), 0, 2.18, 0);
  put(g, Geo.cyl(0.42, 0.42, 0.02, 24), matOf('#FFFDF6', { emissive: '#FFF2D6', emissiveIntensity: 0.8, roughness: 0.6 }), 0, 2.01, 0).castShadow = false;
  if (light > 0) {
    const pl = new THREE.PointLight(0xFFF0D2, light, 9, 2);
    pl.position.set(0, 2.0, 0);
    g.add(pl);
  }
  parent.add(g);
  return g;
}

/* 흰 펜던트 */
function makePendant(parent, x, z, opts = {}) {
  const { y = 3.3, top = 4.6, light = 6, dist = 11 } = opts;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  put(g, Geo.cyl(0.01, 0.01, top - y, 6), matOf('#DDDCD7', { roughness: 0.7 }), 0, (top + y) / 2, 0);
  put(g, Geo.cyl(0.36, 0.44, 0.3, 26, true), matOf('#FFFFFF', { roughness: 0.9, side: THREE.DoubleSide }), 0, y + 0.15, 0);
  put(g, Geo.circle(0.4, 26), matOf('#FFFDF6', { emissive: '#FFF3DA', emissiveIntensity: 0.9, roughness: 0.6 }), 0, y + 0.01, 0).rotation.x = Math.PI / 2;
  if (light > 0) {
    const pl = new THREE.PointLight(0xFFF1D6, light, dist, 2);
    pl.position.set(0, y - 0.05, 0);
    g.add(pl);
  }
  parent.add(g);
  return g;
}

/* 흰 소파 */
function makeSofa(parent, x, z, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const cloth = matOf('#F2F1EC', { roughness: 0.95 });
  const cloth2 = matOf('#E6E4DD', { roughness: 0.95 });
  const frame = matOf(C.oak, { roughness: 0.8 });
  put(g, Geo.rb(3.4, 0.5, 1.5, 0.2), cloth, 0, 0.48, 0);
  put(g, Geo.rb(3.4, 0.9, 0.4, 0.18), cloth, 0, 1.1, -0.55);
  put(g, Geo.rb(0.4, 0.72, 1.5, 0.16), cloth, -1.7, 0.86, 0);
  put(g, Geo.rb(0.4, 0.72, 1.5, 0.16), cloth, 1.7, 0.86, 0);
  put(g, Geo.rb(1.4, 0.2, 1.2, 0.1), cloth2, -0.76, 0.82, 0.1);
  put(g, Geo.rb(1.4, 0.2, 1.2, 0.1), cloth2, 0.76, 0.82, 0.1);
  /* 쿠션 */
  put(g, Geo.rb(0.5, 0.44, 0.16, 0.12), matOf('#9FB49B', { roughness: 0.95 }), -1.1, 1.14, -0.28, -0.24, 0.08);
  put(g, Geo.rb(0.44, 0.4, 0.16, 0.1), matOf('#D8CBB4', { roughness: 0.95 }), 1.02, 1.12, -0.28, -0.2, -0.1);
  /* 원목 다리 */
  [[-1.55, 0.6], [1.55, 0.6], [-1.55, -0.6], [1.55, -0.6]].forEach(([px, pz]) => {
    put(g, Geo.cyl(0.05, 0.06, 0.26, 8), frame, px, 0.13, pz);
  });
  parent.add(g);
  return g;
}

/* 흰 암체어 */
function makeArmchair(parent, x, z, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const cloth = matOf('#EFEDE6', { roughness: 0.95 });
  const cloth2 = matOf('#DFDCD3', { roughness: 0.95 });
  put(g, Geo.rb(1.45, 0.4, 1.3, 0.16), cloth, 0, 0.56, 0);
  put(g, Geo.rb(1.3, 0.16, 1.12, 0.1), cloth2, 0, 0.8, 0.05);
  put(g, Geo.rb(1.45, 0.95, 0.3, 0.14), cloth, 0, 1.05, -0.6);
  put(g, Geo.rb(0.26, 0.46, 1.28, 0.1), cloth, -0.82, 0.84, 0);
  put(g, Geo.rb(0.26, 0.46, 1.28, 0.1), cloth, 0.82, 0.84, 0);
  put(g, Geo.rb(0.4, 0.1, 0.86, 0.05), matOf('#9FB49B', { roughness: 0.95 }), -0.82, 1.06, 0.1);
  [[-0.58, 0.5], [0.58, 0.5], [-0.58, -0.5], [0.58, -0.5]].forEach(([px, pz]) => {
    put(g, Geo.cyl(0.045, 0.055, 0.34, 8), matOf(C.oak, { roughness: 0.82 }), px, 0.17, pz);
  });
  parent.add(g);
  return g;
}

/* 빈백 */
function makeBeanbag(parent, x, z, color = '#C9C3B4') {
  const b = put(parent, Geo.ball(0.95, 26), matOf(color, { roughness: 0.96 }), x, 0.42, z);
  b.scale.set(1, 0.52, 1);
  return b;
}

/* ----------------------------------------------------------
   7. 구역 만들기
---------------------------------------------------------- */

/* --- 열람 구역: 흰 칸막이 독서실 책상 --- */
function buildWorkZone() {
  const zone = new THREE.Group();
  world.add(zone);

  /* 긴 카운터 (왼쪽 벽을 따라) */
  const counter = new THREE.Group();
  counter.position.set(-11.85, 0, -4.0);
  const topY = 1.26;
  put(counter, Geo.rb(1.25, 0.08, 8.4, 0.03), matOf('#FFFFFF', { roughness: 0.6 }), 0, topY, 0);
  put(counter, Geo.rb(0.05, 0.035, 8.4, 0.012), matOf(C.oak, { roughness: 0.8 }), 0.6, topY + 0.002, 0);
  put(counter, Geo.rb(1.1, 0.72, 8.2, 0.04), matOf('#F7F6F2', { roughness: 0.88 }), -0.04, 0.62, 0);
  zone.add(counter);

  /* 좌석 칸막이 · 상판 위 파티션 */
  const dividerXs = [-8.6, -6.4, -4.2, -2.0, 0.2];
  dividerXs.forEach((dz) => {
    put(counter, Geo.rb(1.15, 1.32, 0.07, 0.04), matOf('#FFFFFF', { roughness: 0.84 }), 0, topY + 0.7, dz);
    put(counter, Geo.rb(1.2, 0.06, 0.09, 0.02), matOf(C.oak, { roughness: 0.82 }), 0, topY + 1.38, dz);
  });

  /* 책상 위 소품 */
  const seats = [-7.5, -5.3, -3.1, -0.9];
  seats.forEach((dz, i) => {
    makeOpenBook(counter, 0.04, topY + 0.06, dz + 0.55, 1.5, 0.72, pick(BOOKS));
    makeDeskLamp(counter, -0.34, topY + 0.05, dz - 0.5, { light: i === 1 ? 1.6 : 0 });
    makeBookStack(counter, 0.26, topY + 0.05, dz - 0.55, { count: 2, size: 0.55 });
    makeChair(zone, -10.55, dz, -Math.PI / 2);
  });

  /* 창가 화분 · 스텝 스툴 */
  makePlant(zone, -12.2, -8.9, 0.9);
  makePlant(zone, -12.3, 0.9, 0.85);
  makeStepStool(zone, -9.4, -9.0, 0.35);
  makeBookStack(zone, -8.6, 0, -8.7, { count: 4, size: 0.9 });

  /* 바닥 러그 */
  makeRug(zone, -9.6, -4.2, 5.2, 9.2, '#F4F3EF', '#DEDBD3', '#CFCBBF');

  return zone;
}

/* --- 서가 구역: 흰 책장 · 검색대 · 지구본 --- */
function buildSearchZone() {
  const zone = new THREE.Group();
  world.add(zone);

  /* 뒷벽 큰 책장 */
  buildBookcase(zone, { x: 7.3, z: -9.3, width: 10.0, height: 3.55, rows: 5, bayTarget: 2.0 });
  buildBookcase(zone, { x: -8.4, z: -9.3, width: 7.6, height: 3.55, rows: 5, bayTarget: 1.9 });

  /* 창 아래 낮은 책장 (앞을 막는 낮은 서가) */
  makeLowShelf(zone, 5.4, -8.15, 5.6, 1.45, 0.55);
  makePlant(zone, 3.2, -8.3, 0.8);
  makePlant(zone, 8.0, -8.3, 0.8);

  /* ㄴ자로 이어지는 낮은 서가 (모서리) */
  makeLowShelf(zone, 8.9, -7.3, 2.4, 1.2, 0.5, Math.PI / 2);

  /* 공기청정기 · 스텝 스툴 */
  makeAirPurifier(zone, 11.6, -8.35, 0.12);
  makeStepStool(zone, 9.9, -6.6, -0.5);

  /* 자료 검색대 */
  const desk = new THREE.Group();
  desk.position.set(4.0, 0, -4.6);
  put(desk, Geo.rb(3.0, 0.1, 1.35, 0.04), matOf('#FFFFFF', { roughness: 0.6 }), 0, 1.24, 0);
  put(desk, Geo.rb(3.0, 0.035, 0.05, 0.012), matOf(C.oak, { roughness: 0.8 }), 0, 1.245, 0.67);
  put(desk, Geo.rb(2.8, 1.1, 1.1, 0.06), matOf('#F7F6F2', { roughness: 0.88 }), 0, 0.6, 0);
  makeGlobe(desk, 1.12, 1.3, -0.18, 0.95);
  makeDeskLamp(desk, -1.15, 1.3, 0.1, { light: 1.4 });
  makeBookStack(desk, -0.35, 1.3, 0.18, { count: 3, size: 0.7 });
  makeOpenBook(desk, 0.42, 1.3, 0.38, 0.4, 0.8, '#5FA8C9');
  zone.add(desk);

  /* 둥근 열람 테이블 + 의자 */
  makeRoundTable(zone, 9.7, -4.8, 1.15, 1.06);
  makeChair(zone, 9.7, -3.05, Math.PI);
  makeChair(zone, 9.7, -6.55, 0);
  makeOpenBook(zone, 9.7, 1.12, -4.8, 0.9, 0.8, '#8CC084');
  makeBookStack(zone, 9.4, 1.12, -4.4, { count: 2, size: 0.6 });

  /* 큰 화분 · 책 수레 자리 */
  makeBigPlant(zone, 1.6, -6.3, 1.25);
  makePlant(zone, 12.3, -5.6, 0.95);
  makeBookStack(zone, 12.0, 0, -3.4, { count: 4, size: 0.95 });

  makeRug(zone, 7.2, -5.4, 9.4, 3.4, '#EFF3EF', '#DCE2DC', '#C4CEC5');

  return zone;
}

/* --- 세미나 테이블 --- */
function buildMeetingZone() {
  const zone = new THREE.Group();
  world.add(zone);

  makeRoundRug(zone, MEETING_CENTER[0], MEETING_CENTER[1], 3.9, '#F0EFE9', '#DAD7CF', '#C8C4B8');

  makeRoundTable(zone, MEETING_CENTER[0], MEETING_CENTER[1], 1.95, 1.24);
  const table = zone.children[zone.children.length - 1];

  makeBookStack(table, -0.5, 1.3, 0.1, { count: 5, size: 0.95 });
  makeOpenBook(table, 0.6, 1.3, 0.34, -0.3, 1.05, '#E4655A');
  makeMug(table, -1.05, 1.38, -0.55, '#FFFFFF');
  makeMug(table, 1.1, 1.38, -0.6, '#B7C9C0');
  makePlant(table, 1.0, -0.9, 0.4);
  makeDeskLamp(table, -1.25, 1.3, 0.7, { light: 0 });
  makeBookStack(table, 1.1, 1.3, 0.6, { count: 2, size: 0.7 });

  /* 회색 의자 5개 */
  for (let i = 0; i < 5; i += 1) {
    const a = (-90 + 36 + i * 72) * (Math.PI / 180);
    const cx = MEETING_CENTER[0] + Math.cos(a) * 3.25;
    const cz = MEETING_CENTER[1] + Math.sin(a) * 3.25;
    makeChair(zone, cx, cz, faceTo(cx, cz, MEETING_CENTER[0], MEETING_CENTER[1]));
  }

  makePendant(zone, MEETING_CENTER[0], MEETING_CENTER[1], { y: 3.15, top: 4.4, light: 6, dist: 10 });

  /* 바닥 책더미 */
  makeBookStack(zone, 2.9, 0, 1.1, { count: 5, size: 1.0 });
  makeBookStack(zone, -3.0, 0, 4.3, { count: 3, size: 0.9 });

  return zone;
}

/* --- 북카페 라운지 (앞쪽 오른편) --- */
function buildLounge() {
  const zone = new THREE.Group();
  world.add(zone);

  makeRug(zone, 7.8, 7.5, 6.2, 4.2, '#F3F2ED', '#DDDAD2', '#CFCBBF');

  makeSofa(zone, 8.6, 9.05, Math.PI);

  /* 티테이블 */
  const tea = new THREE.Group();
  tea.position.set(7.3, 0, 7.3);
  put(tea, Geo.cyl(0.95, 0.95, 0.1, 36), matOf('#FFFFFF', { roughness: 0.6 }), 0, 0.62, 0);
  put(tea, Geo.cyl(0.12, 0.16, 0.56, 16), matOf('#EDEDE9', { roughness: 0.7 }), 0, 0.31, 0);
  put(tea, Geo.cyl(0.5, 0.54, 0.08, 28), matOf('#EDEDE9', { roughness: 0.7 }), 0, 0.05, 0);
  makeMug(tea, -0.32, 0.76, 0.22, '#FFFFFF');
  makeMug(tea, 0.34, 0.76, -0.28, '#B7C9C0');
  makeBookStack(tea, 0.1, 0.7, 0.42, { count: 3, size: 0.62 });
  makeOpenBook(tea, 0.5, 0.7, 0.48, 0.9, 0.5, '#F2A15C');
  makePlant(tea, -0.5, -0.42, 0.36);
  zone.add(tea);

  /* 바닥 방석 */
  [[5.9, 8.3, '#C9C3B4'], [10.6, 6.2, '#B9C8B4']].forEach(([x, z, color]) => {
    const cushion = put(zone, Geo.ball(0.6, 22), matOf(color, { roughness: 0.95 }), x, 0.22, z);
    cushion.scale.set(1, 0.42, 1);
  });

  makeLowShelf(zone, 11.9, 8.3, 1.6, 1.1, 0.55);
  makeFloorLamp(zone, 10.8, 6.1, { light: 4 });
  makeBigPlant(zone, 5.6, 9.5, 1.15);
  makePlant(zone, 11.9, 5.9, 0.85);
  makeBookStack(zone, 5.9, 0, 7.2, { count: 4, size: 0.95 });
  makeBookStack(zone, 10.2, 0, 6.2, { count: 3, size: 0.85 });

  return zone;
}

/* --- 창가 독서존 (왼쪽 벽 창가) --- */
function buildThinkZone() {
  const zone = new THREE.Group();
  world.add(zone);

  makeRoundRug(zone, -10.5, 5.2, 2.9, '#F4F3EF', '#DDDAD2', '#CFCBBF');

  /* 암체어 · 빈백 */
  makeArmchair(zone, -10.9, 5.6, Math.PI / 2 - 0.18);
  makeBeanbag(zone, -11.2, 7.6, '#C9C3B4');

  /* 사이드 테이블 */
  const side = new THREE.Group();
  side.position.set(-9.1, 0, 6.5);
  put(side, Geo.cyl(0.5, 0.5, 0.09, 26), matOf('#FFFFFF', { roughness: 0.6 }), 0, 0.58, 0);
  put(side, Geo.cyl(0.1, 0.14, 0.54, 14), matOf('#EDEDE9', { roughness: 0.7 }), 0, 0.29, 0);
  put(side, Geo.cyl(0.32, 0.36, 0.06, 20), matOf('#EDEDE9', { roughness: 0.7 }), 0, 0.04, 0);
  makeMug(side, -0.16, 0.7, 0.2, '#FFFFFF');
  makeBookStack(side, 0.16, 0.63, -0.12, { count: 2, size: 0.5 });
  zone.add(side);

  /* 식물 · 책더미 */
  makeBigPlant(zone, -12.2, 7.6, 1.3);
  makePlant(zone, -12.2, 2.6, 0.9);
  makePlant(zone, -8.4, 8.9, 0.8);
  makeBookStack(zone, -9.5, 0, 4.1, { count: 5, size: 1.0 });
  makeBookStack(zone, -11.7, 0, 3.3, { count: 3, size: 0.9 });
  makeOpenBook(zone, -10.2, 0.06, 6.9, 0.6, 0.8, '#8A93CE');

  return zone;
}

/* --- 빈 바닥 채우기: 독서 코너 · 콘솔 · 화분 --- */
function buildFillers() {
  const g = new THREE.Group();
  world.add(g);

  makeRoundRug(g, -2.4, 7.6, 1.65, '#F7F6F2', '#E4E1D9', '#D2CEC3');
  const tbl = new THREE.Group();
  tbl.position.set(-2.4, 0, 7.6);
  put(tbl, Geo.cyl(0.58, 0.58, 0.1, 28), matOf('#FFFFFF', { roughness: 0.6 }), 0, 0.58, 0);
  put(tbl, Geo.cyl(0.12, 0.16, 0.54, 14), matOf('#EDEDE9', { roughness: 0.7 }), 0, 0.29, 0);
  put(tbl, Geo.cyl(0.36, 0.4, 0.07, 20), matOf('#EDEDE9', { roughness: 0.7 }), 0, 0.04, 0);
  makeMug(tbl, -0.18, 0.7, 0.2, '#FFFFFF');
  makeOpenBook(tbl, 0.1, 0.65, -0.12, 0.5, 0.55, '#E4655A');
  g.add(tbl);

  [[-3.7, 8.0, '#C9C3B4'], [-1.2, 7.0, '#B9C8B4'], [-3.0, 6.6, '#C8D2DC']].forEach(([x, z, color]) => {
    const cushion = put(g, Geo.ball(0.55, 22), matOf(color, { roughness: 0.95 }), x, 0.2, z);
    cushion.scale.set(1, 0.42, 1);
  });

  /* 콘솔 (낮은 흰 수납장) */
  const cab = new THREE.Group();
  cab.position.set(10.4, 0, 1.8);
  cab.rotation.y = -0.4;
  put(cab, Geo.rb(2.1, 0.86, 0.72, 0.08), matOf('#FFFFFF', { roughness: 0.84 }), 0, 0.43, 0);
  put(cab, Geo.rb(2.16, 0.07, 0.78, 0.03), matOf(C.oak, { roughness: 0.8 }), 0, 0.87, 0);
  [-0.48, 0.48].forEach((x) => {
    put(cab, Geo.rb(0.9, 0.6, 0.03, 0.02), matOf('#F4F3EF', { roughness: 0.9 }), x, 0.43, 0.37);
    put(cab, Geo.ball(0.035, 10), matOf('#CFD3D5', { roughness: 0.5 }), x + 0.15, 0.43, 0.39);
  });
  makeBookStack(cab, -0.5, 0.9, 0, { count: 3, size: 0.72 });
  makePlant(cab, 0.6, 0, 0.5);
  g.add(cab);

  makeBigPlant(g, 4.9, 3.6, 1.2);
  /* 흰 북 카트 + 낮은 콘솔 */
  const cart = new THREE.Group();
  cart.position.set(2.3, 0, -2.3);
  cart.rotation.y = 0.5;
  const cartM = matOf('#FFFFFF', { roughness: 0.82 });
  put(cart, Geo.rb(1.3, 0.06, 0.64, 0.03), cartM, 0, 0.5, 0);
  put(cart, Geo.rb(1.3, 0.06, 0.64, 0.03), cartM, 0, 0.88, 0);
  [[-0.6, -0.26], [0.6, -0.26], [-0.6, 0.26], [0.6, 0.26]].forEach(([px, pz]) => {
    put(cart, Geo.cyl(0.028, 0.028, 0.96, 8), cartM, px, 0.5, pz);
  });
  fillShelfRow(cart, -0.6, 0.6, 0.53, 0.5, 0.4);
  fillShelfRow(cart, -0.6, 0.35, 0.91, 0.5, 0.4);
  makeBookStack(cart, 0.4, 0.91, 0, { count: 2, size: 0.55 });
  [[-0.55, -0.24], [0.55, -0.24], [-0.55, 0.24], [0.55, 0.24]].forEach(([px, pz]) => {
    const wheel = put(cart, Geo.cyl(0.07, 0.07, 0.05, 12), matOf('#D5D9DB', { roughness: 0.6 }), px, 0.07, pz, 0, 0, Math.PI / 2);
    wheel.castShadow = false;
  });
  g.add(cart);

  const console2 = new THREE.Group();
  console2.position.set(-5.9, 0, 2.4);
  console2.rotation.y = 0.18;
  put(console2, Geo.rb(2.0, 0.8, 0.6, 0.06), cartM, 0, 0.4, 0);
  put(console2, Geo.rb(2.06, 0.07, 0.66, 0.03), matOf(C.oak, { roughness: 0.8 }), 0, 0.82, 0);
  put(console2, Geo.rb(0.86, 0.54, 0.03, 0.02), matOf('#F5F4F0', { roughness: 0.9 }), -0.45, 0.4, 0.31);
  put(console2, Geo.rb(0.86, 0.54, 0.03, 0.02), matOf('#F5F4F0', { roughness: 0.9 }), 0.45, 0.4, 0.31);
  makeBookStack(console2, -0.5, 0.86, 0, { count: 3, size: 0.7 });
  makePlant(console2, 0.55, 0, 0.42);
  g.add(console2);

  /* 오픈 열람 테이블 + 회색 의자 */
  const openTable = makeTable(g, 4.6, 5.2, 1.9, 1.0, 1.06, 0.1);
  makeChair(g, 4.6, 4.0, Math.PI + 0.1);
  makeChair(g, 4.6, 6.4, 0.1);
  makeOpenBook(openTable, -0.2, 1.12, 0, 0.2, 0.7, '#5FA8C9');
  makeBookStack(openTable, 0.55, 1.12, 0.16, { count: 2, size: 0.55 });
  makeDeskLamp(openTable, -0.68, 1.12, -0.25, { light: 0 });
  makePlant(g, 6.2, 4.2, 0.85);

  makeBigPlant(g, -4.8, 3.4, 1.15);
  makePlant(g, -12.1, 10.2, 0.8);
  makePlant(g, 12.3, 10.5, 0.9);
  makeBookStack(g, -11.2, 0, -1.9, { count: 3, size: 0.9 });
  makeBookStack(g, 12.1, 0, 4.6, { count: 3, size: 0.85 });
  makeBookStack(g, 3.3, 0, 8.5, { count: 3, size: 0.9 });
  makeBookStack(g, 9.2, 0, 3.2, { count: 4, size: 0.95 });

  return g;
}

/* --- 높은 하늘 소품(구름) --- */
const clouds = [];
function buildClouds() {
  const cloudMat = stdMat('#FFFFFF', { roughness: 1 });
  [[-9, 8.7, -2, 0.9], [8.5, 9.2, -3, 1.0]].forEach(([x, y, z, s]) => {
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
  const count = 90;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 30;
    positions[i * 3 + 1] = Math.random() * 8;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 24;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const tex = softDiscTexture('rgba(255,255,255,0.95)', 'rgba(255,255,255,0)');
  const material = new THREE.PointsMaterial({
    size: 0.3,
    map: tex,
    transparent: true,
    depthWrite: false,
    opacity: 0.5,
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
  put(head, Geo.rb(0.7, 0.36, 0.1, 0.14), stdMat(C.visor, { roughness: 0.25, metalness: 0.1 }), 0, 0.36, 0.32);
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

const CONTACT_TEX = softDiscTexture('rgba(96,100,104,0.55)', 'rgba(96,100,104,0)');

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
   12. 저장소 · 실시간 DB (Supabase)
   - messages / todos / agent_states 를 읽고 쓰고 실시간 구독
   - 네트워크 오류 시에만 localStorage 폴백
---------------------------------------------------------- */
const SUPABASE_URL = 'https://xzepagkouoskpxifnkvr.supabase.co';
const SUPABASE_KEY = 'sb_publishable_98Oyuw2IUQRaj_kwnRPMxA_iE_DGKFA';
const ROOM = 'office';
const CHANNEL_NAME = 'office-live';

const db = {
  client: null,
  connected: false,
  inserts: 0,
  errors: 0,
  lastError: '',
};

let supabase = null;
/* ESM CDN 에서 supabase-js 를 불러옵니다. 실패하면 로컬 저장 모드로 동작합니다.
   (3D 화면은 이 로딩을 기다리지 않고 바로 뜹니다) */
const supabaseReady = import('https://esm.sh/@supabase/supabase-js@2')
  .then((mod) => {
    supabase = mod.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
    db.client = supabase;
    return true;
  })
  .catch((err) => {
    db.lastError = String((err && err.message) || err);
    console.warn('[pickle-office] supabase-js 로드 실패:', db.lastError);
    return false;
  });

const liveDot = document.getElementById('live-dot');
const liveText = document.getElementById('live-text');

function setLive(ok, note = '') {
  db.connected = !!ok;
  if (note) db.lastError = note;
  if (liveDot) liveDot.classList.toggle('is-on', !!ok);
  if (liveText) liveText.textContent = ok ? '실시간 DB 연결됨 (Supabase)' : '로컬 저장 모드 (오프라인)';
  if (window.__pickleOffice) {
    window.__pickleOffice.live = !!ok;
    window.__pickleOffice.db = { connected: !!ok, inserts: db.inserts, errors: db.errors, lastError: db.lastError };
  }
}

/* ---------------- 로컬 캐시 (오프라인 폴백) ---------------- */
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
const timeValue = (iso) => {
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? t : 0;
};

/* ---------------- 기본 시드 ---------------- */
const SEED_CHAT = [
  { who: 'kimbba', text: '오늘은 서재에서 시작할게요. 안건은 세 가지예요 — 오전 브리핑 정리, 자료 조사 결과 공유, 저녁 루틴 점검.', at: new Date(Date.now() - 14 * 60000).toISOString() },
  { who: 'cat', text: '시황은 제가 맡을게요. 지수 흐름이랑 주요 공시만 짧게 추렸습니다. 길게 쓰면 안 읽으시더라고요.', at: new Date(Date.now() - 13 * 60000).toISOString() },
  { who: 'research', text: '찾아본 자료 12건 중에서 4건만 남겼어요. 출처 링크까지 붙여 뒀습니다.', at: new Date(Date.now() - 11 * 60000).toISOString() },
  { who: 'organizer', text: '할 일 보드에 옮겨 뒀어요. 마감 있는 항목부터 위로 올렸습니다.', at: new Date(Date.now() - 9 * 60000).toISOString() },
  { who: 'kimbba', text: '@전체 이 순서로 진행할게요. 궁금한 건 여기서 바로 물어봐 주세요.', at: new Date(Date.now() - 8 * 60000).toISOString() },
];

const SEED_TASKS = [
  { title: '오전 브리핑 초안 만들기', assignee: 'cat', status: 'doing' },
  { title: '회의 안건 3개로 정리', assignee: 'organizer', status: 'todo' },
  { title: '자료 조사 결과 비교표로 묶기', assignee: 'research', status: 'todo' },
  { title: '서재 가구 배치 확정', assignee: 'kimbba', status: 'done' },
];

/* 앱 상태 */
let chat = loadJSON(STORAGE.chat, null);
if (!Array.isArray(chat)) chat = [];
let tasks = loadJSON(STORAGE.tasks, null);
if (!Array.isArray(tasks)) tasks = [];

function cacheLocal() {
  saveJSON(STORAGE.chat, chat.slice(-300));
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

const GEMINI_META = { name: 'GEM캣', role: 'Gemini', color: '#4285F4', initialChar: 'G' };
const GPT_META = { name: 'GPT고양님', role: 'ChatGPT', color: '#10A37F', initialChar: '🐱' };

/* 다른 AI가 REST/플러그인으로 남긴 글의 이름표 */
const OTHER_AI = {
  지피티: GPT_META,
  gpt: GPT_META,
  chatgpt: GPT_META,
  openai: GPT_META,
  'gpt고양님': GPT_META,
  '고양님': GPT_META,
  gem캣: GEMINI_META,
  'gem캣': GEMINI_META,
  제미나이: GEMINI_META,
  gemini: GEMINI_META,
};

function agentMeta(who) {
  if (who === 'me') return { name: '사장님', role: '나', color: '#5E7284', initialChar: '나', isMe: true };
  if (who === 'hint') return { name: '안내', role: '', color: '#9AA0A6', initialChar: '!', isMe: false };
  if (AGENTS[who]) return AGENTS[who];
  const key = String(who || '').trim();
  const known = OTHER_AI[key] || OTHER_AI[key.toLowerCase()];
  if (known) return { ...known, isMe: false };
  /* 그 밖의 외부 AI — 이름을 그대로 보여 줍니다 */
  const name = key || '외부 AI';
  return { name, role: 'AI 조수', color: '#8A6FB0', initialChar: name.slice(0, 1).toUpperCase(), isMe: false };
}

function messageHTML(msg) {
  const meta = agentMeta(msg.who);
  return `
    <div class="msg ${meta.isMe ? 'is-me' : ''}" data-id="${escapeHTML(String(msg.id))}">
      <div class="avatar ${meta.isMe ? 'is-me' : ''}" style="${meta.isMe ? '' : `background:${meta.color}`}">${escapeHTML(meta.initialChar)}</div>
      <div class="msg-main">
        <div class="msg-head">
          <span class="msg-name">${escapeHTML(meta.name)}</span>
          ${meta.isMe ? '' : `<span class="msg-role">${escapeHTML(meta.role)}</span>`}
          <span class="msg-time">${fmtTime(msg.at)}</span>
        </div>
        <div class="bubble ${msg.who === 'hint' ? 'hint' : ''}">${withMentions(escapeHTML(msg.text))}</div>
      </div>
    </div>`;
}

function scrollChatToEnd() {
  chatLog.scrollTop = chatLog.scrollHeight;
}

function renderChat() {
  const dateLabel = new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' });
  const sorted = chat.slice().sort((a, b) => timeValue(a.at) - timeValue(b.at));
  chatLog.innerHTML = `<div class="day-divider">오늘 · ${escapeHTML(dateLabel)}</div>` + sorted.map(messageHTML).join('');
  scrollChatToEnd();
}

function appendChatMessage(msg) {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = messageHTML(msg).trim();
  chatLog.appendChild(wrapper.firstElementChild);
  scrollChatToEnd();
}

/* ---------------- 실시간 반영 ---------------- */
function pushMessage(msg) {
  chat.push(msg);
  cacheLocal();
  appendChatMessage(msg);
}

function hasMessage(author, body, atISO) {
  const t = timeValue(atISO);
  return chat.some((m) => m.who === author && m.text === body && Math.abs(timeValue(m.at) - t) < 20000);
}

function onRemoteMessage(row) {
  if (!row || row.room_id !== ROOM) return;
  if (chat.some((m) => String(m.id) === String(row.id))) return;
  if (hasMessage(row.author, row.body, row.created_at)) return;
  pushMessage({ id: row.id, who: row.author, text: row.body, at: row.created_at });
}

function onRemoteTodo(row, kind) {
  if (!row) return;
  if (row.room_id && row.room_id !== ROOM) return;
  const i = tasks.findIndex((t) => String(t.id) === String(row.id));
  if (kind === 'delete') {
    if (i >= 0) {
      tasks.splice(i, 1);
      renderBoard();
      cacheLocal();
    }
    return;
  }
  const next = { id: row.id, title: row.title, assignee: row.assignee, status: row.status };
  if (i >= 0) {
    tasks[i] = next;
  } else if (kind === 'insert') {
    tasks.push(next);
  }
  renderBoard();
  cacheLocal();
}

function onRemoteTodoDelete(row) {
  if (!row) return;
  const i = tasks.findIndex((t) => String(t.id) === String(row.id));
  if (i >= 0) {
    tasks.splice(i, 1);
    renderBoard();
    cacheLocal();
  }
}

function onRemoteState(row) {
  if (!row || !row.id) return;
  if (!AGENTS[row.id] || !STATES[row.state]) return;
  if (assistants[row.id] && assistants[row.id].state === row.state) return;
  setAssistantState(row.id, row.state, { silent: true, persist: false });
}

async function subscribeLive() {
  if (!supabase) return;
  supabase
    .channel(CHANNEL_NAME)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (p) => onRemoteMessage(p.new))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'todos' }, (p) => onRemoteTodo(p.new, 'insert'))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'todos' }, (p) => onRemoteTodo(p.new, 'update'))
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'todos' }, (p) => onRemoteTodoDelete(p.old))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'agent_states' }, (p) => onRemoteState(p.new || p.old))
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') setLive(true);
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        db.errors += 1;
        setLive(false, status);
      }
    });
}

/* ---------------- DB 읽기 · 시드 ---------------- */
async function loadRemote() {
  const [msgs, tds, states] = await Promise.all([
    supabase.from('messages').select('*').eq('room_id', ROOM).order('created_at', { ascending: true }).limit(300),
    supabase.from('todos').select('*').eq('room_id', ROOM).order('created_at', { ascending: true }),
    supabase.from('agent_states').select('*'),
  ]);
  const firstError = [msgs, tds, states].find((r) => r.error);
  if (firstError) throw new Error(firstError.error.message || 'DB 조회 실패');

  if (!msgs.data.length) {
    const rows = SEED_CHAT.map((m) => ({ room_id: ROOM, author: m.who, role: (AGENTS[m.who] && AGENTS[m.who].role) || '', body: m.text, created_at: m.at }));
    const { data, error } = await supabase.from('messages').insert(rows).select();
    if (error) throw new Error(error.message);
    msgs.data = data || [];
  }

  if (!tds.data.length) {
    const rows = SEED_TASKS.map((t) => ({ room_id: ROOM, title: t.title, assignee: t.assignee, status: t.status }));
    const { data, error } = await supabase.from('todos').insert(rows).select();
    if (error) throw new Error(error.message);
    tds.data = data || [];
  }

  if (!states.data.length) {
    const rows = assistantOrder.map((key) => ({ id: key, name: AGENTS[key].name, state: initialStates[key] }));
    const { data, error } = await supabase.from('agent_states').insert(rows).select();
    if (error) throw new Error(error.message);
    states.data = data || [];
  }

  chat = msgs.data.map((row) => ({ id: row.id, who: row.author, text: row.body, at: row.created_at }));
  tasks = tds.data.map((row) => ({ id: row.id, title: row.title, assignee: row.assignee, status: row.status }));
  cacheLocal();

  /* 저장된 비서 상태 반영 */
  states.data.forEach((row) => {
    if (AGENTS[row.id] && STATES[row.state]) {
      setAssistantState(row.id, row.state, { silent: true, persist: false });
    }
  });

  renderChat();
  renderBoard();
}

async function bootRemote() {
  await supabaseReady;
  if (!supabase) {
    setLive(false, 'supabase-js 없음');
    if (!chat.length) {
      chat = SEED_CHAT.map((m) => ({ id: `seed-${uid()}`, who: m.who, text: m.text, at: m.at }));
      renderChat();
    }
    if (!tasks.length) {
      tasks = SEED_TASKS.map((t) => ({ id: `seed-${uid()}`, ...t }));
      renderBoard();
    }
    cacheLocal();
    return;
  }
  try {
    await loadRemote();
    setLive(true);
    subscribeLive();
  } catch (err) {
    db.errors += 1;
    console.warn('[pickle-office] DB 연결 실패, 로컬 모드:', err);
    setLive(false, String((err && err.message) || err));
    if (!chat.length) {
      chat = SEED_CHAT.map((m) => ({ id: `seed-${uid()}`, who: m.who, text: m.text, at: m.at }));
      renderChat();
    }
    if (!tasks.length) {
      tasks = SEED_TASKS.map((t) => ({ id: `seed-${uid()}`, ...t }));
      renderBoard();
    }
    cacheLocal();
  }
}

/* ---------------- 제미나이 API 키 (브라우저에만 저장) ---------------- */
const GEMINI_KEY_STORE = 'pickle-office.geminiKey.v1';
const GEMINI_MODEL = 'gemini-2.5-flash';
const GEMINI_SYSTEM = '너는 "GEM캣"이라는 이름의 AI 조수다. 사용자와 네 명의 AI 비서(김빠·냥이·리서치·정리)가 함께 쓰는 작은 도서관 서재 채팅방에서 대화한다. 한국어로 짧고 친근하게, 보통 2~3문장으로 답한다. 모르면 모른다고 말하고, 개인정보를 캐묻지 않는다.';

const keyInput = document.getElementById('gemini-key');
const keyState = document.getElementById('gemini-state');

function getGeminiKey() {
  try {
    return localStorage.getItem(GEMINI_KEY_STORE) || '';
  } catch (err) {
    return '';
  }
}

function saveGeminiKey(value) {
  try {
    if (value) localStorage.setItem(GEMINI_KEY_STORE, value);
    else localStorage.removeItem(GEMINI_KEY_STORE);
  } catch (err) {
    /* 저장 공간이 없으면 세션 동안만 사용 */
  }
  renderKeyState();
}

function maskKey(key) {
  if (!key) return '';
  if (key.length <= 8) return '••••';
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

function renderKeyState() {
  if (!keyState) return;
  const key = getGeminiKey();
  keyState.classList.toggle('is-on', !!key);
  keyState.textContent = key ? `저장됨 · ${maskKey(key)} (이 브라우저에만 저장)` : '저장된 키 없음';
}

if (keyInput) {
  document.getElementById('gemini-save').addEventListener('click', () => {
    const value = keyInput.value.trim();
    if (!value) {
      toast('키를 입력해 주세요');
      return;
    }
    /* AIza... (AI Studio) 뿐 아니라 AQ.... (Vertex AI Express) 키도 허용합니다 */
    if (value.length < 16 || /\s/.test(value)) {
      toast('키를 다시 확인해 주세요 (공백 없는 16자 이상)');
      return;
    }
    saveGeminiKey(value);
    keyInput.value = '';
    toast('제미나이 키를 저장했어요');
  });
  document.getElementById('gemini-clear').addEventListener('click', () => {
    saveGeminiKey('');
    keyInput.value = '';
    toast('제미나이 키를 삭제했어요');
  });
  keyInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      document.getElementById('gemini-save').click();
    }
  });
  renderKeyState();
}

function pushHint(text) {
  const msg = { id: `hint-${uid()}`, who: 'hint', text, at: nowISO() };
  chat.push(msg);
  appendChatMessage(msg);
}

function buildGeminiContents() {
  const history = chat.filter((m) => m.who !== 'hint').slice(-12);
  const contents = [];
  history.forEach((m) => {
    const role = m.who === 'me' ? 'user' : 'model';
    if (!contents.length && role === 'model') return; /* 첫 턴은 user 로 */
    const last = contents[contents.length - 1];
    if (last && last.role === role) {
      last.parts[0].text += `\n${m.text}`;
    } else {
      contents.push({ role, parts: [{ text: m.text }] });
    }
  });
  return contents;
}

/* 무료 티어에서 열리는 모델을 앞에서부터 순서대로 시도합니다. */
const GEMINI_MODELS = [
  'gemini-flash-latest',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3-flash-preview',
  'gemini-2.0-flash',
];

/* 엔드포인트가 바깥 루프, 모델이 안쪽 루프입니다.
   1순위(AI Studio 표준 경로)에서 모든 무료 모델을 다 써 보고, 전부 실패했을 때만 2순위(Vertex AI Express)로 넘어갑니다. */
const GEMINI_ENDPOINTS = [
  {
    /* 1순위: AI Studio 표준 경로. 키는 URL 쿼리가 아니라 x-goog-api-key 헤더로 보냅니다.
       (2026년 5월 이후 발급되는 AQ. 신형 키는 ?key= 쿼리로는 인증되지 않음) */
    platform: 'generativelanguage',
    url: (model) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
  },
  {
    /* 2순위 폴백: AQ. 키가 Vertex AI Express 전용일 경우를 대비 */
    platform: 'aiplatform',
    url: (model) => `https://aiplatform.googleapis.com/v1/publishers/google/models/${model}:generateContent`,
  },
];

function geminiModelLabel() {
  return GEMINI_MODELS[0];
}

/* 우선순위: 1순위 경로의 실제 에러(non-404) > 1순위 경로 404 > 2순위 경로 에러 > 네트워크 차단 */
function geminiErrorScore(err) {
  if (!err) return -1;
  if (err.kind === 'cors') return 0;
  const primary = err.platform !== 'aiplatform';
  if (primary && err.status === 404) return 3;
  if (primary && err.status) return 4;
  if (primary) return 2;
  return 1;
}

async function callGemini(key, prompt) {
  const contents = buildGeminiContents();
  if (!contents.length) contents.push({ role: 'user', parts: [{ text: prompt }] });
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: GEMINI_SYSTEM }] },
    contents,
    generationConfig: { temperature: 0.85, maxOutputTokens: 400, topP: 0.95 },
  });

  const errors = [];
  for (let e = 0; e < GEMINI_ENDPOINTS.length; e += 1) {
    const endpoint = GEMINI_ENDPOINTS[e];
    for (let m = 0; m < GEMINI_MODELS.length; m += 1) {
      const model = GEMINI_MODELS[m];
      const url = endpoint.url(model);
      let res;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body,
        });
      } catch (err) {
        /* CORS·네트워크 차단 → 같은 경로의 다음 모델도 시도 */
        const blocked = new Error('network');
        blocked.kind = 'cors';
        blocked.platform = endpoint.platform;
        blocked.model = model;
        errors.push(blocked);
        continue;
      }
      if (!res.ok) {
        /* 응답의 짧은 사유만 남기고(키 값은 절대 노출하지 않음) 다음 모델·다음 경로도 시도 */
        let reason = '';
        try {
          const errJson = await res.clone().json();
          reason = (errJson && errJson.error && errJson.error.message) || '';
        } catch (err) {
          reason = '';
        }
        const err = new Error(reason ? `${reason} (HTTP ${res.status})` : `HTTP ${res.status}`);
        err.status = res.status;
        err.reason = String(reason).slice(0, 160);
        err.platform = endpoint.platform;
        err.model = model;
        errors.push(err);
        continue;
      }
      const json = await res.json();
      const parts = (json && json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts) || [];
      const text = parts.map((part) => part.text || '').join('').trim();
      if (!text) {
        const emptyErr = new Error('빈 응답');
        emptyErr.status = 0;
        emptyErr.kind = 'empty';
        emptyErr.platform = endpoint.platform;
        emptyErr.model = model;
        errors.push(emptyErr);
        continue;
      }
      return text;
    }
  }
  if (!errors.length) throw new Error('응답 없음');
  /* `>`(엄격 부등호): 같은 점수면 먼저 시도한(=1순위 경로) 에러를 그대로 남깁니다. */
  throw errors.reduce((a, b) => (geminiErrorScore(b) > geminiErrorScore(a) ? b : a));
}

function geminiErrorText(err) {
  const status = err && err.status;
  if (err && err.kind === 'cors') return 'GEM캣 서버에 닿지 못했어요(브라우저 네트워크·보안 정책으로 차단). 연결을 확인하고 잠시 뒤 다시 말 걸어 주세요.';
  if (status === 400 || status === 403) {
    const why = err && err.reason ? ` (${err.reason})` : '';
    return `GEM캣 키가 거부됐어요${why}. aistudio.google.com/apikey 에서 발급한 키(AQ. 또는 AIza)인지, 키 사용 제한이 없는지 확인해 주세요.`;
  }
  if (status === 429) return 'GEM캣이 지금 요청 한도에 걸렸어요. 잠시 뒤에 다시 말 걸어 주세요.';
  if (status === 404) return `GEM캣 모델 경로를 찾지 못했어요(무료 모델 ${GEMINI_MODELS.length}종을 ${geminiModelLabel()}부터 순서대로 다시 시도했어요). 잠시 뒤 다시 시도해 주세요.`;
  const detail = err && err.message ? ` · ${err.message}` : '';
  return `GEM캣 연결에 실패했어요${detail}. AI Studio(aistudio.google.com/apikey)에서 발급한 키(AQ. 또는 AIza)인지, 키 사용 제한이 없는지 확인해 주세요.`;
}

async function askGemini() {
  const key = getGeminiKey();
  if (!key) {
    pushHint('GEM캣 API 키를 입력하면 진짜 GEM캣이 바로 답장해요! 채팅창 아래 🔑 GEM캣 API 키 설정을 열어 주세요.');
    return;
  }
  showTyping('gemini');
  let answer = '';
  let failure = null;
  try {
    answer = await callGemini(key, chat[chat.length - 1] ? chat[chat.length - 1].text : '');
  } catch (err) {
    failure = err;
    console.warn('[pickle-office] 제미나이 호출 실패:', (err && err.message) || err);
  }
  removeTyping();
  if (!answer) {
    pushHint(geminiErrorText(failure));
    return;
  }
  const reply = { id: `local-${uid()}`, who: 'GEM캣', text: answer, at: nowISO() };
  pushMessage(reply);
  const saved = await insertMessage({ room_id: ROOM, author: 'GEM캣', role: 'assistant', body: answer });
  if (saved) {
    reply.id = saved.id;
    reply.at = saved.created_at;
    cacheLocal();
  }
}

/* ---------------- 채팅 ---------------- */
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
      <div class="msg-head"><span class="msg-name">${escapeHTML(meta.name)}</span><span class="msg-role">${escapeHTML(meta.role)}</span></div>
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
    '네, 서재에서 바로 확인할게요. 필요한 자료는 제가 모아 둘게요.',
    '좋아요. 그 건은 제가 맡아서 정리해 두겠습니다.',
    '확인했습니다. 다음 단계로 넘어갈까요?',
  ],
  cat: [
    '시황은 방금 확인했어요. 큰 흐름은 무난하고, 오후에 변동성이 커질 수 있습니다.',
    '차트로 보면 지금은 관망 구간이에요. 급하게 들어가진 마세요.',
    '수급은 조용한 편입니다. 종목별로는 다시 짚어 드릴게요.',
  ],
  research: [
    '자료 조사해서 출처랑 같이 정리해 둘게요.',
    '관련 문서 3건을 찾았어요. 비교표로 묶어 드릴까요?',
    '확인해 보니 최신 자료가 두 건 더 있네요. 같이 붙여 둘게요.',
  ],
  organizer: [
    '할 일 보드에 옮겨 두겠습니다. 마감 순서대로 올릴게요.',
    '정리해서 보기 좋게 다시 묶어 둘게요.',
    '기록해 뒀습니다. 다음 회의 때 같이 보면 좋겠어요.',
  ],
};
const replyCursor = { kimbba: 0, cat: 0, research: 0, organizer: 0 };

function replyFrom(who, inputText) {
  const list = REPLIES[who] || REPLIES.kimbba;
  const i = replyCursor[who] % list.length;
  replyCursor[who] += 1;
  const base = list[i];
  if (/서재|도서관|분위기/.test(inputText)) return `${base} 서재 분위기는 한결 밝아졌어요.`;
  return base;
}

function pickReplyAgent(text) {
  if (text.includes('@냥이')) return 'cat';
  if (text.includes('@리서치')) return 'research';
  if (text.includes('@정리')) return 'organizer';
  if (text.includes('@김빠')) return 'kimbba';
  if (text.includes('@전체')) return 'kimbba';
  const keys = assistantOrder;
  return keys[Math.floor(Math.random() * keys.length)];
}

async function insertMessage(row) {
  if (!supabase) return null;
  const { data, error } = await supabase.from('messages').insert(row).select().single();
  if (error) {
    db.errors += 1;
    db.lastError = error.message;
    setLive(false, error.message);
    return null;
  }
  db.inserts += 1;
  setLive(true);
  return data;
}

async function sendMessage(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return;

  const local = { id: `local-${uid()}`, who: 'me', text, at: nowISO() };
  pushMessage(local);

  const saved = await insertMessage({ room_id: ROOM, author: 'me', role: '나', body: text });
  if (saved) {
    local.id = saved.id;
    local.at = saved.created_at;
    cacheLocal();
  }

  if (/@GEM캣|@gem캣|@제미나이/.test(text)) {
    askGemini();
    return;
  }

  const who = pickReplyAgent(text);
  showTyping(who);
  window.setTimeout(async () => {
    removeTyping();
    const replyText = replyFrom(who, text);
    const reply = { id: `local-${uid()}`, who, text: replyText, at: nowISO() };
    pushMessage(reply);
    const savedReply = await insertMessage({ room_id: ROOM, author: who, role: AGENTS[who].role, body: replyText });
    if (savedReply) {
      reply.id = savedReply.id;
      reply.at = savedReply.created_at;
      cacheLocal();
    }
  }, 650 + Math.random() * 500);
}

/* ---------------- 할 일 보드 ---------------- */
const STATUS_COLUMNS = [
  { key: 'todo', label: '대기' },
  { key: 'doing', label: '진행 중' },
  { key: 'done', label: '완료' },
];

function renderBoard() {
  boardEl.innerHTML = STATUS_COLUMNS.map((col) => {
    const list = tasks.filter((t) => t.status === col.key);
    return `
      <div class="col" data-status="${col.key}">
        <div class="col-head">
          <span class="col-dot"></span>
          ${col.label}
          <span class="col-count">${list.length}</span>
        </div>
        <div class="cards" data-status="${col.key}">
          ${list.map((t) => taskCardHTML(t)).join('')}
        </div>
      </div>`;
  }).join('');
  wireBoardEvents();
}

function taskCardHTML(task) {
  const meta = agentMeta(task.assignee);
  const idx = STATUS_COLUMNS.findIndex((c) => c.key === task.status);
  return `
    <article class="task" draggable="true" data-id="${escapeHTML(String(task.id))}" data-status="${task.status}">
      <div class="task-body">
        <div class="task-title">${escapeHTML(task.title)}</div>
        <div class="task-meta">
          <span class="who-chip"><span class="who-dot" style="background:${meta.color}"></span>${escapeHTML(meta.name)}</span>
        </div>
      </div>
      <div class="task-actions">
        <button class="icon-btn" type="button" data-move="-1" aria-label="이전 상태로" ${idx <= 0 ? 'disabled' : ''}>‹</button>
        <button class="icon-btn" type="button" data-move="1" aria-label="다음 상태로" ${idx >= STATUS_COLUMNS.length - 1 ? 'disabled' : ''}>›</button>
        <button class="icon-btn" type="button" data-del="1" aria-label="삭제">×</button>
      </div>
    </article>`;
}

async function updateTaskInDB(id, patch) {
  if (!supabase || typeof id !== 'number') return;
  const { error } = await supabase.from('todos').update(patch).eq('id', id);
  if (error) {
    db.errors += 1;
    setLive(false, error.message);
  }
}

async function deleteTaskInDB(id) {
  if (!supabase || typeof id !== 'number') return;
  const { error } = await supabase.from('todos').delete().eq('id', id);
  if (error) {
    db.errors += 1;
    setLive(false, error.message);
  }
}

function moveTask(id, dir) {
  const task = tasks.find((t) => String(t.id) === String(id));
  if (!task) return;
  const idx = STATUS_COLUMNS.findIndex((c) => c.key === task.status);
  const next = STATUS_COLUMNS[Math.min(STATUS_COLUMNS.length - 1, Math.max(0, idx + dir))];
  if (!next || next.key === task.status) return;
  task.status = next.key;
  renderBoard();
  cacheLocal();
  updateTaskInDB(task.id, { status: task.status });
}

function setTaskStatus(id, status) {
  const task = tasks.find((t) => String(t.id) === String(id));
  if (!task || task.status === status) return;
  task.status = status;
  renderBoard();
  cacheLocal();
  updateTaskInDB(task.id, { status });
}

function wireBoardEvents() {
  boardEl.querySelectorAll('.task').forEach((card) => {
    card.addEventListener('dragstart', (e) => {
      card.classList.add('is-dragging');
      e.dataTransfer.setData('text/plain', card.dataset.id);
      e.dataTransfer.effectAllowed = 'move';
    });
    card.addEventListener('dragend', () => card.classList.remove('is-dragging'));
    card.querySelectorAll('[data-move]').forEach((btn) => {
      btn.addEventListener('click', () => moveTask(card.dataset.id, Number(btn.dataset.move)));
    });
    card.querySelector('[data-del]').addEventListener('click', () => {
      const id = card.dataset.id;
      const i = tasks.findIndex((t) => String(t.id) === String(id));
      if (i < 0) return;
      const [removed] = tasks.splice(i, 1);
      renderBoard();
      cacheLocal();
      deleteTaskInDB(removed.id);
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

/* ---------------- 비서 상태 UI ---------------- */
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
  if (changed && !opts.silent) toast(`${AGENTS[key].name} → ${STATES[state].zone}`);
  if (changed) a.walkT = 0;

  if (changed && opts.persist !== false && supabase) {
    supabase
      .from('agent_states')
      .upsert({ id: key, name: AGENTS[key].name, state }, { onConflict: 'id' })
      .then(({ error }) => {
        if (error) {
          db.errors += 1;
          setLive(false, error.message);
        } else {
          db.inserts += 1;
          setLive(true);
        }
      });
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
  if (!text.trim()) return;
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

taskForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = taskInput.value.trim();
  if (!title) return;
  const task = { id: `local-${uid()}`, title, assignee: taskAssignee.value, status: 'todo' };
  tasks.push(task);
  taskInput.value = '';
  renderBoard();
  boardEl.scrollTop = 0;
  cacheLocal();
  if (supabase) {
    const { data, error } = await supabase
      .from('todos')
      .insert({ room_id: ROOM, title, assignee: task.assignee, status: 'todo' })
      .select()
      .single();
    if (error) {
      db.errors += 1;
      setLive(false, error.message);
    } else if (data) {
      task.id = data.id;
      db.inserts += 1;
      setLive(true);
      cacheLocal();
    }
  }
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
      let y = pos.getY(i) + dt * 0.14;
      if (y > 11) y = 0;
      pos.setY(i, y);
      pos.setX(i, pos.getX(i) + Math.sin(elapsed * 0.4 + i) * dt * 0.04);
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

window.__pickleOffice = {
  ready: false,
  errors: errorLines,
  counts: { assistants: assistantOrder.length },
  live: false,
  db: { connected: false, inserts: 0, errors: 0, lastError: '' },
  version: 20,
};
renderer.setAnimationLoop(tick);

if ('ResizeObserver' in window) {
  new ResizeObserver(() => resize()).observe(stageEl);
} else {
  window.addEventListener('resize', resize);
}
window.addEventListener('orientationchange', () => setTimeout(resize, 180));

const savedTab = loadJSON(STORAGE.tab, 'chat');
switchTab(savedTab === 'board' ? 'board' : 'chat');

bootRemote();
