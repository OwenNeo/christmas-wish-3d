/**
 * 星河圣诞树 · 轻量 2D 兼容模式
 * ------------------------------------------------------------
 * 当系统浏览器没有启用 WebGL，或 3D 初始化失败时启用本模块。
 * 它只依赖 Canvas 2D，不加载 Three.js；
 * 心愿文本会保存在当前浏览器的 localStorage 中，用于“只能点亮一次”和心愿邮箱展示。
 * 配置 cloudConfig.js 后会匿名同步到 Supabase 共享邮箱；未配置时完全留在本机。
 */

import { getSavedWish, saveWish, initMailbox, initRestoreButton } from './wishMailbox.js?v=20261213-16';
import { initAppleBlessingUI, openAppleWish, showAppleHint } from './appleBlessing.js?v=20261213-13';

const TAU = Math.PI * 2;
const MAX_WISH_CHARS = 30;

const dom = {};
const state = {
  ctx: null,
  canvas: null,
  width: 0,
  height: 0,
  dpr: 1,
  phase: 'wish',
  reveal: 0,
  time: 0,
  lastFrame: 0,
  stars: [],
  snow: [],
  tree: [],
  ornaments: [],
  garland: [],
  ground: [],
  candyApples: [],
  trail: [],
  orb: null,
  fireworks: [],
  activeBlessings: [],
  timers: new Set(),
  runToken: 0,
  blessingTimer: 0,
  fireworkTimer: 0,
  toastTimer: 0,
  blessingsRunning: false,
  fireworksRunning: false,
  isComposing: false,
  audioCtx: null,
  reduceMotion: false,
  raf: 0,
  appleTapCounts: new Map(),
  applePointer: null,
};

const BLESSINGS = [
  '愿平安喜乐，圣诞快乐。',
  '愿所有等待都有回音。',
  '雪落无声，愿你有好梦。',
  '圣诞树下，愿望都会发芽。',
  '愿你被这世界温柔以待。',
  '一切美好，正在赶来。',
  '愿你有拥抱，有热汤，有好梦。',
  '圣诞快乐，不止今天。',
  '愿你眼里的星星永不熄灭。',
  '愿新的一年，所行皆坦途。',
  '愿每个小小的惊喜，都落在温柔的日子里。',
  '希望你和喜欢的人一起看雪。',
  '今晚的星光，专门为你亮起。',
  '愿你的愿望像雪一样，悄悄落进现实。',
  '愿你所念皆如愿，所行化坦途。',
  '愿今夜有雪，有灯，有温暖的人。',
  '愿所有心愿，都有星星回应。',
  '愿你有热可可，也有一整夜好梦。',
  '愿冬天的风，只把好消息吹来。',
  '愿每一次抬头，都能看见星光。',
];

const BLESSING_COLORS = [
  '#ffd98c',
  '#ffbe7d',
  '#ffb0a0',
  '#ff9fb2',
  '#ffc2dd',
  '#e6a9ff',
  '#c3a4ff',
  '#a9b8ff',
  '#8fd8ff',
  '#8ff0df',
  '#bff5a5',
  '#ffe7a1',
];

const ORNAMENT_COLORS = [
  '#ffd98c',
  '#ff9fb2',
  '#9fc6ff',
  '#8ff0df',
  '#ffbe7d',
  '#e6a9ff',
  '#fff0bd',
];

const FIREWORK_COLORS = [
  '#ffd98c',
  '#ff9fb2',
  '#9fc6ff',
  '#8ff0df',
  '#e6a9ff',
  '#ffbe7d',
  '#fff0bd',
];

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(min, max, value) {
  const x = clamp((value - min) / (max - min), 0, 1);
  return x * x * (3 - 2 * x);
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - clamp(t, 0, 1), 3);
}

function easeInOutCubic(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function setStage(text, speaking = true) {
  if (!dom.captionText || !dom.stageCaption) return;
  dom.captionText.textContent = text;
  dom.stageCaption.classList.toggle('is-speaking', speaking);
}

function showToast(message, duration = 1900) {
  if (!dom.toast) return;
  window.clearTimeout(state.toastTimer);
  dom.toast.textContent = message;
  dom.toast.classList.add('is-visible');
  state.toastTimer = window.setTimeout(() => {
    dom.toast.classList.remove('is-visible');
  }, duration);
}

function cacheDom() {
  dom.canvas = document.getElementById('scene-canvas');
  dom.wishDock = document.getElementById('wish-dock');
  dom.wishForm = document.getElementById('wish-form');
  dom.wishInput = document.getElementById('wish-input');
  dom.wishSubmit = document.getElementById('wish-submit');
  dom.charCount = document.getElementById('char-count');
  dom.inputHint = document.getElementById('input-hint');
  dom.stageCaption = document.getElementById('stage-caption');
  dom.captionText = document.getElementById('caption-text');
  dom.blessingLayer = document.getElementById('blessing-layer');
  dom.toast = document.getElementById('toast');
  dom.loading = document.getElementById('scene-loading');
}

function replaceControls() {
  if (!dom.wishForm) return;
  // 复制节点可以清除 3D 初始化过程中已经绑定过的表单监听器，避免重复提交。
  const oldForm = dom.wishForm;
  const nextForm = oldForm.cloneNode(true);
  oldForm.replaceWith(nextForm);
  dom.wishForm = nextForm;
  dom.wishInput = nextForm.querySelector('#wish-input');
  dom.wishSubmit = nextForm.querySelector('#wish-submit');
  dom.charCount = nextForm.querySelector('#char-count');
  dom.inputHint = nextForm.querySelector('#input-hint');
}

function prepareDom() {
  document.body.classList.add('fallback-mode');
  document.body.dataset.phase = 'wish';
  replaceControls();

  dom.blessingLayer.textContent = '';
  dom.wishDock.classList.remove('is-leaving', 'is-hidden');
  dom.wishInput.disabled = false;
  dom.wishInput.value = '';
  dom.wishSubmit.disabled = true;
  dom.charCount.textContent = `0 / ${MAX_WISH_CHARS}`;
  dom.charCount.classList.remove('is-near-limit', 'is-at-limit');
  dom.inputHint.textContent = `最多 ${MAX_WISH_CHARS} 字 · 会展示在心愿邮箱`;
  dom.inputHint.classList.remove('is-warning');
  dom.loading.classList.remove('is-error');
  dom.toast.classList.remove('is-visible');
}

function setupCanvas() {
  if (!dom.canvas || !dom.canvas.parentNode) {
    throw new Error('找不到圣诞树画布');
  }

  // 3D 初始化可能已经在旧画布上申请过 WebGL 上下文；换一张新画布，确保能拿到 2D 上下文。
  const next = document.createElement('canvas');
  next.id = 'scene-canvas';
  next.setAttribute('aria-label', '星河中的 2D 圣诞树');
  dom.canvas.replaceWith(next);
  dom.canvas = next;

  const context = next.getContext('2d', { alpha: false });
  if (!context) throw new Error('浏览器未提供 Canvas 2D 上下文');

  state.canvas = next;
  state.ctx = context;
  state.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas, { passive: true });
}

function resizeCanvas() {
  if (!state.canvas || !state.ctx) return;
  state.width = Math.max(1, window.innerWidth);
  state.height = Math.max(1, window.innerHeight);
  // 兼容模式优先保证流畅，限制 2D 像素比，避免低端设备过渡绘制。
  state.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  state.canvas.width = Math.round(state.width * state.dpr);
  state.canvas.height = Math.round(state.height * state.dpr);
  state.ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
  state.ctx.imageSmoothingEnabled = true;
}

function buildScene() {
  state.stars = [];
  state.snow = [];
  state.tree = [];
  state.ornaments = [];
  state.garland = [];
  state.ground = [];

  const small = state.width < 720;
  const starCount = small ? 120 : 180;
  const treeCount = small ? 560 : 860;

  for (let i = 0; i < starCount; i += 1) {
    state.stars.push({
      x: Math.random(),
      y: Math.random() * 0.82,
      r: randomBetween(0.35, 1.7),
      alpha: randomBetween(0.28, 0.92),
      phase: randomBetween(0, TAU),
      speed: randomBetween(0.25, 1.15),
      color: Math.random() < 0.16 ? '#ffe7b0' : '#dcecff',
    });
  }

  for (let i = 0; i < 56; i += 1) {
    state.snow.push({
      x: Math.random(),
      y: Math.random(),
      r: randomBetween(0.45, 1.8),
      speed: randomBetween(0.012, 0.052),
      drift: randomBetween(0.004, 0.018),
      phase: randomBetween(0, TAU),
    });
  }

  for (let i = 0; i < treeCount; i += 1) {
    // v=0 是树顶，v=1 是树底；底部粒子更密，轮廓略带不规则。
    const v = 0.035 + Math.pow(Math.random(), 0.92) * 0.95;
    const angle = Math.random() * TAU;
    const edge = Math.sqrt(Math.random());
    const radius = v * (0.58 + edge * 0.42);
    const hue = randomBetween(124, 166);
    state.tree.push({
      nx: Math.cos(angle) * radius + randomBetween(-0.012, 0.012),
      v: clamp(v + randomBetween(-0.008, 0.008), 0.02, 1),
      jitter: randomBetween(-1.2, 1.2),
      depth: Math.random(),
      size: randomBetween(0.55, 1.55),
      alpha: randomBetween(0.32, 0.86),
      phase: randomBetween(0, TAU),
      speed: randomBetween(0.7, 2.1),
      color: `hsl(${hue.toFixed(0)} ${randomBetween(55, 82).toFixed(0)}% ${randomBetween(36, 68).toFixed(0)}%)`,
    });
  }

  // 几条稀疏的横向枝条，让粒子树有层次而不是一个均匀三角。
  for (let layer = 0; layer < 8; layer += 1) {
    const v = 0.13 + layer * 0.112;
    for (let i = 0; i < 14; i += 1) {
      const angle = randomBetween(-2.6, 2.6);
      const spread = v * randomBetween(0.45, 0.96);
      state.tree.push({
        nx: Math.sin(angle) * spread,
        v: v + randomBetween(-0.018, 0.018),
        jitter: randomBetween(-1.5, 1.5),
        depth: Math.random(),
        size: randomBetween(0.5, 1.25),
        alpha: randomBetween(0.28, 0.72),
        phase: randomBetween(0, TAU),
        speed: randomBetween(0.7, 1.9),
        color: `hsl(${randomBetween(126, 158).toFixed(0)} 72% ${randomBetween(42, 64).toFixed(0)}%)`,
      });
    }
  }

  for (let i = 0; i < 26; i += 1) {
    const v = randomBetween(0.16, 0.92);
    const angle = Math.random() * TAU;
    state.ornaments.push({
      nx: Math.cos(angle) * v * randomBetween(0.55, 0.92),
      v,
      jitter: randomBetween(-1, 1),
      size: randomBetween(1.9, 3.15),
      alpha: randomBetween(0.72, 0.98),
      phase: randomBetween(0, TAU),
      speed: randomBetween(0.8, 2.2),
      color: ORNAMENT_COLORS[Math.floor(Math.random() * ORNAMENT_COLORS.length)],
    });
  }

  // 金色粒子螺旋从树腰绕向树顶，和 3D 版本的银色螺旋保持同一个视觉方向。
  for (let i = 0; i < 118; i += 1) {
    const v = 0.16 + (i / 117) * 0.79;
    const angle = v * TAU * 3.15 + 0.65;
    state.garland.push({
      nx: Math.cos(angle) * v * 0.86,
      v,
      jitter: randomBetween(-0.8, 0.8),
      size: randomBetween(0.7, 1.35),
      alpha: randomBetween(0.42, 0.9),
      phase: randomBetween(0, TAU),
      speed: randomBetween(0.8, 2),
    });
  }

  // 与 3D 版本对应：五颗红色苹果糖挂在金色轨迹的不同高度。
  state.candyApples = createCandyApples();

  // 雪地以树干为圆心分成一圈圈同心环；每环的粒子沿椭圆均匀铺开，
  // 环数固定，越往外环上的粒子越多，远看就是一层层向外扩散的雪光。
  const groundRings = 16;
  for (let ring = 0; ring < groundRings; ring += 1) {
    const ringT = (ring + 1) / groundRings;
    const radius = ringT * 1.92;
    const count = 7 + Math.round(ringT * 14);
    const ringPhase = Math.random() * TAU;
    for (let j = 0; j < count; j += 1) {
      state.ground.push({
        radius: radius + randomBetween(-0.035, 0.035),
        angle: ringPhase + (j / count) * TAU + randomBetween(-0.06, 0.06),
        ring: ringT,
        size: randomBetween(0.45, 1.55),
        alpha: randomBetween(0.09, 0.36),
        phase: randomBetween(0, TAU),
      });
    }
  }
}

/**
 * 构建 2D 苹果糖：预存糖面粒子、木棒、叶子和吊绳的相对坐标，
 * 绘制时根据树的大小换算成屏幕像素。五个挂点与 3D 模式保持一致。
 */
function createCandyApples() {
  const specs = [
    { v: 0.17, angleOffset: 0.06, scale: 0.98 },
    { v: 0.31, angleOffset: -0.08, scale: 0.9 },
    { v: 0.52, angleOffset: 0.05, scale: 1.04 },
    { v: 0.59, angleOffset: -0.06, scale: 0.95 },
    { v: 0.7, angleOffset: -0.06, scale: 0.86 },
  ];

  return specs.map((spec) => {
    const angle = spec.v * TAU * 3.15 + 0.65 + spec.angleOffset;
    const nx = Math.cos(angle) * spec.v * 0.86;
    const phase = randomBetween(0, TAU);
    const particles = [];
    const count = 64;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    for (let i = 0; i < count; i += 1) {
      const sy = 1 - (2 * (i + 0.5)) / count;
      const ring = Math.sqrt(Math.max(0, 1 - sy * sy));
      const theta = i * goldenAngle + phase;
      const profile = 1 - 0.12 * Math.max(0, sy);
      let dx = Math.cos(theta) * ring * profile;
      let dy = -sy;

      // 顶部向内收出果窝，和 3D 版本保持同样的苹果轮廓。
      const topness = smoothstep(0.55, 1, sy);
      const dimple = topness * Math.pow(1 - Math.min(1, ring * 1.6), 1.5);
      dy += dimple * 0.3;

      const shade = dx * -0.62 + -dy * 0.42;
      let color;
      if (shade > 0.55 && Math.random() < 0.55) {
        color = '#fff1e8';
      } else if (shade > 0.05) {
        color = `hsl(${(352 + randomBetween(-4, 4)).toFixed(0)} ${randomBetween(82, 96).toFixed(0)}% ${randomBetween(50, 64).toFixed(0)}%)`;
      } else {
        color = `hsl(${(348 + randomBetween(-4, 4)).toFixed(0)} ${randomBetween(72, 92).toFixed(0)}% ${randomBetween(26, 42).toFixed(0)}%)`;
      }

      particles.push({
        dx,
        dy,
        color,
        size: shade > 0.55 ? randomBetween(0.8, 1.5) : randomBetween(0.45, 0.95),
        alpha: shade > 0.55 ? randomBetween(0.52, 0.74) : randomBetween(0.3, 0.58),
        phase: randomBetween(0, TAU),
      });
    }

    // 木棒：从果窝向上伸出，吊绳系在棒顶。
    const stick = [];
    for (let i = 0; i < 8; i += 1) {
      const t = i / 7;
      stick.push({
        dx: Math.sin(t * 2.6) * 0.025,
        dy: -1.02 - t * 0.55,
        size: randomBetween(0.7, 1.1),
        color: i % 2 === 0 ? '#d9a066' : '#8a5732',
        phase: randomBetween(0, TAU),
      });
    }

    const leaf = [];
    for (let i = 0; i < 14; i += 1) {
      const u = i / 13;
      const side = i % 2 === 0 ? 1 : -1;
      leaf.push({
        dx: 0.18 + u * 0.62 + side * 0.04,
        dy: -1.0 - u * 0.34 - Math.sin(u * Math.PI) * 0.16,
        size: randomBetween(0.6, 1.05),
        color: i % 3 === 0 ? '#b8f5c9' : '#4fca7f',
        phase: randomBetween(0, TAU),
      });
    }

    return { nx, v: spec.v, scale: spec.scale, phase, particles, stick, leaf };
  });
}

function getGeometry() {
  const width = state.width;
  const height = state.height;
  const cx = width * 0.5;
  const top = height * 0.16;
  const base = Math.min(height * 0.64, height - 190);
  const half = Math.min(width * 0.27, height * 0.24, 270);
  return {
    cx,
    top,
    base,
    half,
    treeHeight: Math.max(120, base - top),
  };
}

function later(delay, callback) {
  const token = state.runToken;
  const timer = window.setTimeout(() => {
    state.timers.delete(timer);
    if (token !== state.runToken) return;
    callback();
  }, delay);
  state.timers.add(timer);
  return timer;
}

function ensureAudio() {
  if (!state.audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    try {
      state.audioCtx = new AudioContextClass();
    } catch {
      return null;
    }
  }
  if (state.audioCtx.state === 'suspended') {
    state.audioCtx.resume().catch(() => {});
  }
  return state.audioCtx;
}

function playChime(kind) {
  const audio = ensureAudio();
  if (!audio) return;
  const now = audio.currentTime;
  const notes = kind === 'complete' ? [523.25, 659.25, 783.99, 1046.5] : [659.25, 880];
  notes.forEach((frequency, index) => {
    const start = now + index * 0.085;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.14, start + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.82);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.86);
  });
}

function updateCharUI() {
  if (!dom.wishInput || !dom.charCount || !dom.wishSubmit) return;
  const raw = dom.wishInput.value;
  const chars = Array.from(raw);
  const limited = chars.slice(0, MAX_WISH_CHARS).join('');
  if (limited !== raw) {
    dom.wishInput.value = limited;
    showToast(`最多 ${MAX_WISH_CHARS} 个字符，留下最想说的那句`);
  }
  const count = Math.min(chars.length, MAX_WISH_CHARS);
  dom.charCount.textContent = `${count} / ${MAX_WISH_CHARS}`;
  dom.charCount.classList.toggle('is-near-limit', count >= 25 && count < MAX_WISH_CHARS);
  dom.charCount.classList.toggle('is-at-limit', count >= MAX_WISH_CHARS);
  dom.wishSubmit.disabled = !dom.wishInput.value.trim() || state.phase !== 'wish';
  dom.wishInput.style.height = 'auto';
  dom.wishInput.style.height = `${Math.min(dom.wishInput.scrollHeight, 98)}px`;
}

function bindUI() {
  dom.wishInput.addEventListener('compositionstart', () => {
    state.isComposing = true;
  });
  dom.wishInput.addEventListener('compositionend', () => {
    state.isComposing = false;
    updateCharUI();
  });
  dom.wishInput.addEventListener('input', () => {
    if (!state.isComposing) updateCharUI();
  });
  dom.wishInput.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || state.isComposing) return;
    event.preventDefault();
    submitWish();
  });
  dom.wishForm.addEventListener('submit', (event) => {
    event.preventDefault();
    submitWish();
  });

  const unlockAudio = () => {
    ensureAudio();
  };
  window.addEventListener('pointerdown', unlockAudio, { once: true, capture: true });
  window.addEventListener('keydown', unlockAudio, { once: true, capture: true });

  updateCharUI();
}

/**
 * 绑定 2D 苹果敲击：短按画布上的苹果，三次后弹出邮箱里的心愿。
 * 2D 模式没有 OrbitControls，但仍然用位移阈值排除误触。
 */
function bindAppleInteraction() {
  initAppleBlessingUI();
  const canvas = state.canvas;
  if (!canvas) return;

  canvas.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    state.applePointer = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      at: performance.now(),
    };
  });

  canvas.addEventListener('pointerup', (event) => {
    const start = state.applePointer;
    state.applePointer = null;
    if (!start || start.id !== event.pointerId) return;
    if (performance.now() - start.at > 450) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 12) return;
    handleAppleTap(event.clientX, event.clientY);
  });

  canvas.addEventListener('pointercancel', () => {
    state.applePointer = null;
  });
}

/** 找到被敲击的 2D 苹果，累计三次后打开心愿弹窗。 */
function handleAppleTap(clientX, clientY) {
  if (state.phase !== 'finished') return;

  let hit = null;
  state.candyApples.forEach((apple, index) => {
    if (!apple.screenVisible) return;
    const distance = Math.hypot(clientX - apple.screenX, clientY - apple.screenY);
    const hitRadius = Math.max(24, (apple.screenRadius || 8) * 2.4);
    if (distance <= hitRadius && (!hit || distance < hit.distance)) {
      hit = { index, distance };
    }
  });
  if (!hit) return;

  const apple = state.candyApples[hit.index];
  const taps = (state.appleTapCounts.get(hit.index) || 0) + 1;
  apple.flash = Math.max(apple.flash || 0, 0.22);
  if (taps < 3) {
    state.appleTapCounts.set(hit.index, taps);
    return;
  }

  state.appleTapCounts.delete(hit.index);
  openAppleWish({
    onBless: () => {
      apple.blessed = true;
      apple.flash = 1;
      showToast('祝福已送出，苹果会一直为你亮着', 2400);
    },
    onLimit: () => {
      showToast('每个浏览器最多送出 5 次祝福', 2600);
    },
  });
}

function submitWish(options = {}) {
  if (state.phase !== 'wish') return;
  const text = dom.wishInput.value.trim();
  if (!text) {
    showToast('先写下一句心愿，再点亮它');
    dom.inputHint.textContent = '空的心愿无法点亮';
    dom.inputHint.classList.add('is-warning');
    dom.wishInput.focus();
    return;
  }

  // 已经保存过心愿时不允许再次提交（正常流程会自动恢复，这里作为兜底）。
  if (!options.restored && getSavedWish()) {
    dom.wishInput.disabled = true;
    dom.wishSubmit.disabled = true;
    dom.wishDock.classList.add('is-hidden');
    showToast('每个心愿只能点亮一次，你可以在心愿邮箱里查看它');
    return;
  }

  // 首次提交时保存这条唯一的心愿；刷新恢复时沿用原来的投递时间，不重复写入。
  if (!options.restored) saveWish(text);

  state.phase = 'ascending';
  document.body.dataset.phase = 'ascending';
  state.reveal = 0;
  state.orb = {
    start: performance.now(),
    duration: 3600,
  };
  state.trail = [];
  dom.wishSubmit.disabled = true;
  dom.wishInput.disabled = true;
  dom.inputHint.textContent = '心愿正在化作星光…';
  if (options.restored) {
    dom.wishDock.classList.add('is-hidden');
  } else {
    dom.wishDock.classList.add('is-leaving');
  }
  setStage(options.restored ? '你的心愿正在星光中重新亮起' : '心愿化作一颗星，正沿螺旋轨迹上升', true);
  playChime('wish');

  later(900, () => {
    dom.wishDock.classList.add('is-hidden');
    // 输入框内容已经写入 localStorage；这里清空 DOM，避免页面长时间显示用户文字。
    dom.wishInput.value = '';
  });
  later(850, () => startBlessings());
}

function startBlessings() {
  if (state.blessingsRunning) return;
  state.blessingsRunning = true;
  const spawn = () => {
    if (!state.blessingsRunning) return;
    spawnBlessing();
    state.blessingTimer = window.setTimeout(spawn, randomBetween(1500, 2800));
  };
  spawn();
}

function spawnBlessing() {
  if (!state.blessingsRunning || state.activeBlessings.length >= 3) return;
  const side = Math.random() < 0.5 ? 'left' : 'right';
  const element = document.createElement('span');
  element.className = `blessing is-${side}`;
  element.textContent = BLESSINGS[Math.floor(Math.random() * BLESSINGS.length)];
  const life = randomBetween(5.4, 8.2);
  element.style.setProperty('--blessing-top', `${randomBetween(8, 80).toFixed(2)}%`);
  element.style.setProperty('--blessing-life', `${life.toFixed(2)}s`);
  element.style.setProperty('--blessing-color', BLESSING_COLORS[Math.floor(Math.random() * BLESSING_COLORS.length)]);
  element.style.setProperty('--blessing-tilt', `${randomBetween(-2.4, 2.4).toFixed(2)}deg`);
  element.style.setProperty('--blessing-scale', randomBetween(0.92, 1.06).toFixed(2));
  dom.blessingLayer.appendChild(element);
  state.activeBlessings.push(element);

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    window.clearTimeout(fallbackTimer);
    element.remove();
    state.activeBlessings = state.activeBlessings.filter((item) => item !== element);
  };
  const fallbackTimer = window.setTimeout(cleanup, life * 1000 + 300);
  element.addEventListener('animationend', cleanup, { once: true });
}

function completeWish() {
  if (state.phase !== 'ascending') return;
  state.phase = 'treeComplete';
  document.body.dataset.phase = 'treeComplete';
  state.reveal = 1;
  state.orb = null;
  setStage('心愿抵达树梢，融进最亮的那颗星', true);
  playChime('complete');
  startFireworks();
  spawnFirework();
  later(2600, finishExperience);
}

function finishExperience() {
  if (state.phase !== 'treeComplete') return;
  state.phase = 'finished';
  document.body.dataset.phase = 'finished';
  setStage('祝福还在继续，愿你带着这份温柔向前', true);
  // 树完全点亮后，用 3 秒提示告诉用户可以敲击苹果。
  showAppleHint();
}

function startFireworks() {
  if (state.fireworksRunning) return;
  state.fireworksRunning = true;
  const launch = () => {
    if (!state.fireworksRunning) return;
    spawnFirework();
    state.fireworkTimer = window.setTimeout(launch, randomBetween(1700, 2600));
  };
  state.fireworkTimer = window.setTimeout(launch, 1000);
}

function spawnFirework() {
  if (!state.fireworksRunning) return;
  const fromLeft = Math.random() < 0.5;
  const x = (fromLeft ? randomBetween(0.07, 0.28) : randomBetween(0.72, 0.93)) * state.width;
  const y = randomBetween(0.14, 0.44) * state.height;
  const color = FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)];
  const count = 24;
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * TAU + randomBetween(-0.12, 0.12);
    const speed = randomBetween(35, 105);
    state.fireworks.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: randomBetween(0.8, 1.6),
      maxLife: 1.6,
      size: randomBetween(0.8, 2.1),
      color,
    });
  }
}

function updateScene(delta, now) {
  const time = state.time;

  // 苹果被敲击或送出祝福后，光晕会缓慢熄灭。
  for (const apple of state.candyApples) {
    if (apple.flash) {
      apple.flash = Math.max(0, apple.flash - delta * 0.32);
    }
  }

  for (const flake of state.snow) {
    flake.y += flake.speed * delta;
    flake.x += Math.sin(time * 0.5 + flake.phase) * flake.drift * delta;
    if (flake.y > 1.04) {
      flake.y = -0.03;
      flake.x = Math.random();
    }
    if (flake.x < -0.04) flake.x = 1.04;
    if (flake.x > 1.04) flake.x = -0.04;
  }

  if (state.orb && state.phase === 'ascending') {
    const progress = clamp((now - state.orb.start) / state.orb.duration, 0, 1);
    const eased = easeInOutCubic(progress);
    state.reveal = easeOutCubic(clamp(progress * 1.07, 0, 1));
    const geometry = getGeometry();
    const x = geometry.cx + Math.sin(eased * TAU * 2.35) * geometry.half * 0.78 * (1 - eased);
    const y = geometry.base - eased * (geometry.base - geometry.top) - 6;
    state.trail.unshift({ x, y, life: 1 });
    if (state.trail.length > 26) state.trail.pop();
    if (progress >= 1) {
      completeWish();
    }
  } else if (state.phase === 'treeComplete' || state.phase === 'finished') {
    state.reveal = 1;
  }

  for (const point of state.trail) {
    point.life -= delta * 1.55;
  }
  state.trail = state.trail.filter((point) => point.life > 0.02);

  for (const particle of state.fireworks) {
    particle.x += particle.vx * delta;
    particle.y += particle.vy * delta;
    particle.vy += 38 * delta;
    particle.vx *= 0.988;
    particle.life -= delta;
  }
  state.fireworks = state.fireworks.filter((particle) => particle.life > 0);
}

function drawBackground(time) {
  const ctx = state.ctx;
  const width = state.width;
  const height = state.height;
  const background = ctx.createLinearGradient(0, 0, 0, height);
  background.addColorStop(0, '#02040d');
  background.addColorStop(0.54, '#080d21');
  background.addColorStop(1, '#150d29');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(width * 0.5, height * 0.66, 0, width * 0.5, height * 0.66, width * 0.7);
  glow.addColorStop(0, 'rgba(45, 31, 83, 0.34)');
  glow.addColorStop(1, 'rgba(2, 4, 13, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  drawAurora(time, 0.08, 'rgba(107, 78, 255, 0.15)', 0.4);
  drawAurora(time, 0.19, 'rgba(61, 116, 255, 0.11)', 1.8);
}

function drawAurora(time, offset, color, phase) {
  const ctx = state.ctx;
  const width = state.width;
  const height = state.height;
  const bandTop = height * (0.19 + offset);
  const bandBottom = height * (0.49 + offset);
  const gradient = ctx.createLinearGradient(0, bandTop, 0, bandBottom);
  gradient.addColorStop(0, 'rgba(0, 0, 0, 0)');
  gradient.addColorStop(0.42, color);
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(-30, bandTop);
  for (let x = -30; x <= width + 30; x += Math.max(24, width / 14)) {
    const y = bandTop
      + Math.sin((x / width) * TAU * 1.18 + time * 0.1 + phase) * height * 0.035
      + Math.sin((x / width) * TAU * 2.8 - time * 0.07 + phase) * height * 0.012;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(width + 30, bandBottom);
  ctx.lineTo(-30, bandBottom);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawStars(time) {
  const ctx = state.ctx;
  const width = state.width;
  const height = state.height;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const star of state.stars) {
    const twinkle = 0.5 + 0.5 * Math.sin(time * star.speed + star.phase);
    const alpha = star.alpha * (0.38 + 0.62 * twinkle);
    if (alpha < 0.03) continue;
    const x = star.x * width;
    const y = star.y * height;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = star.color;
    ctx.beginPath();
    ctx.arc(x, y, star.r * (0.8 + 0.35 * twinkle), 0, TAU);
    ctx.fill();
    if (star.r > 1.25 && twinkle > 0.72) {
      ctx.globalAlpha = alpha * 0.45;
      ctx.strokeStyle = star.color;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(x - star.r * 2.5, y);
      ctx.lineTo(x + star.r * 2.5, y);
      ctx.moveTo(x, y - star.r * 2.5);
      ctx.lineTo(x, y + star.r * 2.5);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawGround(time) {
  const ctx = state.ctx;
  const geometry = getGeometry();
  const glow = ctx.createRadialGradient(
    geometry.cx,
    geometry.base,
    0,
    geometry.cx,
    geometry.base,
    geometry.half * 2.1
  );
  glow.addColorStop(0, 'rgba(133, 190, 181, 0.16)');
  glow.addColorStop(0.5, 'rgba(99, 154, 164, 0.07)');
  glow.addColorStop(1, 'rgba(30, 58, 72, 0)');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(geometry.cx, geometry.base + 4, geometry.half * 2.1, geometry.half * 0.48, 0, 0, TAU);
  ctx.fill();

  for (const point of state.ground) {
    // 把同心环投影成椭圆：横向半径是 half，纵向按透视压扁。
    const x = geometry.cx + Math.cos(point.angle) * point.radius * geometry.half;
    const y = geometry.base + Math.sin(point.angle) * point.radius * geometry.half * 0.38;
    // 许愿时只留一层极淡的雪光；升星时由内向外一环一环显现。
    const gate = state.phase === 'wish'
      ? 0.16
      : smoothstep(point.ring * 0.9, point.ring * 0.9 + 0.1, state.reveal);
    const twinkle = 0.58 + 0.42 * Math.sin(time * 1.15 - point.ring * 11 + point.phase);
    // 一道窄亮的环带缓慢向外扫过，让一圈圈雪光在完成之后仍然能被看见。
    const ringWave = smoothstep(0.18, 0, Math.abs(((time * 0.075) % 1) - point.ring));
    ctx.globalAlpha = point.alpha * (0.2 + gate * 0.8)
      * (0.55 + twinkle * 0.3 + ringWave * 0.55);
    ctx.fillStyle = '#d8f3ee';
    ctx.beginPath();
    ctx.arc(x, y, point.size, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawTree(time) {
  const ctx = state.ctx;
  const geometry = getGeometry();
  const reveal = state.reveal;
  const isWish = state.phase === 'wish';

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  const treeGlow = ctx.createRadialGradient(
    geometry.cx,
    geometry.base - geometry.treeHeight * 0.36,
    0,
    geometry.cx,
    geometry.base - geometry.treeHeight * 0.36,
    geometry.half * 1.75
  );
  treeGlow.addColorStop(0, `rgba(51, 125, 88, ${0.09 + reveal * 0.12})`);
  treeGlow.addColorStop(0.5, `rgba(33, 87, 78, ${0.035 + reveal * 0.06})`);
  treeGlow.addColorStop(1, 'rgba(10, 25, 30, 0)');
  ctx.fillStyle = treeGlow;
  ctx.fillRect(0, 0, state.width, state.height);

  const pointVisible = (v) => {
    // 未许愿时保留一层很淡的树影，既不抢输入框，也能让人看见树的位置。
    if (isWish) return 0.27;
    if (reveal >= 1) return 1;
    return smoothstep(0, 1, (reveal * 1.12 - (1 - v) * 0.86) / 0.16);
  };

  for (const point of state.tree) {
    const visible = pointVisible(point.v);
    if (visible < 0.012) continue;
    const twinkle = 0.58 + 0.42 * Math.sin(time * point.speed + point.phase);
    const alpha = point.alpha * visible * (0.48 + 0.52 * twinkle);
    const x = geometry.cx + point.nx * geometry.half;
    const y = geometry.top + point.v * geometry.treeHeight + point.jitter;
    const radius = point.size * (0.78 + point.depth * 0.55) * (0.9 + twinkle * 0.18);
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.fillStyle = point.color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
  }

  for (const point of state.garland) {
    const visible = pointVisible(point.v);
    if (visible < 0.012) continue;
    const twinkle = 0.55 + 0.45 * Math.sin(time * point.speed + point.phase);
    const alpha = point.alpha * visible * (0.55 + 0.45 * twinkle);
    const x = geometry.cx + point.nx * geometry.half;
    const y = geometry.top + point.v * geometry.treeHeight + point.jitter;
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.fillStyle = '#ffd98c';
    ctx.beginPath();
    ctx.arc(x, y, point.size * (0.85 + twinkle * 0.25), 0, TAU);
    ctx.fill();
  }

  for (const point of state.ornaments) {
    const visible = pointVisible(point.v);
    if (visible < 0.012) continue;
    const twinkle = 0.58 + 0.42 * Math.sin(time * point.speed + point.phase);
    const x = geometry.cx + point.nx * geometry.half;
    const y = geometry.top + point.v * geometry.treeHeight + point.jitter;
    ctx.globalAlpha = clamp(point.alpha * visible * 0.2, 0, 1);
    ctx.fillStyle = point.color;
    ctx.beginPath();
    ctx.arc(x, y, point.size * 3.1, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = clamp(point.alpha * visible * (0.72 + 0.28 * twinkle), 0, 1);
    ctx.beginPath();
    ctx.arc(x, y, point.size, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = clamp(point.alpha * visible * 0.66, 0, 1);
    ctx.fillStyle = '#fff8db';
    ctx.beginPath();
    ctx.arc(x - point.size * 0.28, y - point.size * 0.28, point.size * 0.35, 0, TAU);
    ctx.fill();
  }

  ctx.restore();
}

function drawStarShape(x, y, outer, inner, rotation = -Math.PI / 2) {
  const ctx = state.ctx;
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = rotation + (i * Math.PI) / 5;
    const px = x + Math.cos(angle) * radius;
    const py = y + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawTopStar(time) {
  const ctx = state.ctx;
  const geometry = getGeometry();
  const strength = state.phase === 'wish' ? 0.35 : clamp(state.reveal * 1.2, 0, 1);
  if (strength < 0.02) return;
  const pulse = 0.88 + 0.12 * Math.sin(time * 1.4);
  const x = geometry.cx;
  const y = geometry.top - 9;
  const outer = (9 + strength * 8) * pulse;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(x, y, 0, x, y, outer * 4);
  glow.addColorStop(0, `rgba(255, 225, 151, ${0.34 * strength})`);
  glow.addColorStop(0.35, `rgba(255, 204, 107, ${0.14 * strength})`);
  glow.addColorStop(1, 'rgba(255, 190, 90, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, outer * 4, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 0.92 * strength;
  ctx.fillStyle = '#ffe9a8';
  drawStarShape(x, y, outer, outer * 0.44, -Math.PI / 2 + Math.sin(time * 0.3) * 0.08);
  ctx.fill();
  ctx.restore();
}

function drawSnow(time) {
  const ctx = state.ctx;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const flake of state.snow) {
    const x = flake.x * state.width;
    const y = flake.y * state.height;
    const alpha = 0.18 + 0.35 * (0.5 + 0.5 * Math.sin(time * 0.8 + flake.phase));
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#e8f4ff';
    ctx.beginPath();
    ctx.arc(x, y, flake.r, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawWishOrb(time) {
  if (!state.orb && state.trail.length === 0) return;
  const ctx = state.ctx;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const point of state.trail) {
    ctx.globalAlpha = point.life * 0.5;
    ctx.fillStyle = '#ffe7a8';
    ctx.beginPath();
    ctx.arc(point.x, point.y, 3.2 * point.life + 0.8, 0, TAU);
    ctx.fill();
  }

  if (state.orb) {
    const last = state.trail[0];
    const x = last ? last.x : getGeometry().cx;
    const y = last ? last.y : getGeometry().base;
    const pulse = 0.86 + 0.14 * Math.sin(time * 4.2);
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 44 * pulse);
    glow.addColorStop(0, 'rgba(255, 240, 187, 0.65)');
    glow.addColorStop(0.32, 'rgba(255, 194, 95, 0.22)');
    glow.addColorStop(1, 'rgba(255, 155, 60, 0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 44 * pulse, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff0bd';
    drawStarShape(x, y, 12 * pulse, 5.2 * pulse, -Math.PI / 2 + time * 1.9);
    ctx.fill();
  }
  ctx.restore();
}

function drawFireworks() {
  if (state.fireworks.length === 0) return;
  const ctx = state.ctx;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const particle of state.fireworks) {
    const alpha = clamp(particle.life / particle.maxLife, 0, 1);
    ctx.globalAlpha = alpha * 0.9;
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size * (0.6 + alpha * 0.7), 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * 绘制挂在金色轨迹上的五颗苹果糖。
 * 苹果只作为轻量点缀：尺寸不大，糖面粒子也保持半透明，不抢树的画面。
 */
function drawCandyApples(time) {
  if (state.phase === 'wish') return;
  if (!state.candyApples.length) return;

  const ctx = state.ctx;
  const geometry = getGeometry();
  const reveal = state.reveal;

  ctx.save();
  for (const apple of state.candyApples) {
    const gate = smoothstep(apple.v - 0.03, apple.v + 0.03, reveal);
    if (gate < 0.02) {
      apple.screenVisible = false;
      continue;
    }

    const anchorX = geometry.cx + apple.nx * geometry.half;
    const anchorY = geometry.top + apple.v * geometry.treeHeight;
    const radius = clamp(geometry.half * 0.045 * apple.scale, 6, 15);
    const swayX = Math.sin(time * 0.52 + apple.phase) * radius * 0.14;
    const bodyX = anchorX + swayX;
    const bodyY = anchorY + radius * 2.05 + Math.sin(time * 0.58 + apple.phase) * 1.1;
    const flash = apple.flash || 0;
    const blessed = !!apple.blessed;
    const breathe = 0.5 + 0.5 * Math.sin(time * 1.5 + apple.phase);
    // 被祝福过的苹果保留一层缓慢呼吸的光晕，不会随 flash 一起消失。
    const haloStrength = Math.min(1, flash + (blessed ? 0.55 + 0.14 * breathe : 0));

    // 记录当前屏幕坐标，供点击检测使用。
    apple.screenX = bodyX;
    apple.screenY = bodyY;
    apple.screenRadius = radius;
    apple.screenVisible = gate > 0.5;

    // 吊绳：从轨迹挂点垂到木棒顶部。
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = '#ffe2a8';
    for (let i = 0; i < 7; i += 1) {
      const t = i / 6;
      const x = lerp(anchorX, bodyX, t);
      const y = lerp(anchorY, bodyY - radius * 1.55, t);
      ctx.globalAlpha = clamp(0.3 * gate * (0.7 + 0.3 * Math.sin(time * 1.2 + i)), 0, 1);
      ctx.beginPath();
      ctx.arc(x, y, 0.75, 0, TAU);
      ctx.fill();
    }

    // 深红底色只做很淡的一层，让苹果有轮廓但不挡树。
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.14 * gate;
    ctx.fillStyle = '#7a0018';
    ctx.beginPath();
    ctx.ellipse(bodyX, bodyY, radius * 0.98, radius * 0.94, 0, 0, TAU);
    ctx.fill();

    // 祝福发光：先爆亮一下，再留下持续呼吸的暖色光晕。
    if (haloStrength > 0.01) {
      const haloRadius = radius * (2.1 + haloStrength * 2.6);
      const haloGradient = ctx.createRadialGradient(bodyX, bodyY, 0, bodyX, bodyY, haloRadius);
      haloGradient.addColorStop(0, `rgba(255, 246, 224, ${0.66 * haloStrength})`);
      haloGradient.addColorStop(0.4, `rgba(255, 112, 130, ${0.36 * haloStrength})`);
      haloGradient.addColorStop(1, 'rgba(255, 80, 110, 0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = gate;
      ctx.fillStyle = haloGradient;
      ctx.beginPath();
      ctx.arc(bodyX, bodyY, haloRadius, 0, TAU);
      ctx.fill();
    }

    // 常亮苹果叠一枚发光星芒，和 3D 模式的祝福星芒保持一致。
    if (blessed) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = gate * (0.62 + 0.18 * breathe);
      ctx.fillStyle = '#fff1cc';
      ctx.shadowColor = 'rgba(255, 214, 140, 0.9)';
      ctx.shadowBlur = 12;
      ctx.font = `${Math.max(14, radius * 2.4)}px "Segoe UI Symbol", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✦', bodyX, bodyY);
      ctx.restore();
    }

    // 糖面粒子：随时间轻微起伏，整体保持半透明。
    ctx.globalCompositeOperation = 'lighter';
    for (const p of apple.particles) {
      const flow = Math.sin(time * 1.1 + p.phase) * 0.55;
      const x = bodyX + p.dx * radius + flow;
      const y = bodyY + p.dy * radius + Math.cos(time * 0.9 + p.phase) * 0.45;
      ctx.globalAlpha = clamp(
        p.alpha * gate * (0.82 + 0.18 * Math.sin(time * 1.4 + p.phase)),
        0,
        1
      );
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(x, y, p.size, 0, TAU);
      ctx.fill();
    }

    // 木棒
    for (const p of apple.stick) {
      const x = bodyX + p.dx * radius + Math.sin(time * 0.7 + p.phase) * 0.15;
      const y = bodyY + p.dy * radius;
      ctx.globalAlpha = clamp(0.5 * gate, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(x, y, p.size, 0, TAU);
      ctx.fill();
    }

    // 叶子
    for (const p of apple.leaf) {
      const x = bodyX + p.dx * radius + Math.sin(time * 0.9 + p.phase) * 0.3;
      const y = bodyY + p.dy * radius + Math.cos(time * 0.8 + p.phase) * 0.3;
      ctx.globalAlpha = clamp(0.55 * gate, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(x, y, p.size, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

function draw(time) {
  const ctx = state.ctx;
  if (!ctx) return;
  ctx.clearRect(0, 0, state.width, state.height);
  drawBackground(time);
  drawStars(time);
  drawGround(time);
  drawTree(time);
  drawTopStar(time);
  drawCandyApples(time);
  drawSnow(time);
  drawWishOrb(time);
  drawFireworks();
}

function frame(now) {
  if (!state.ctx) return;
  state.raf = requestAnimationFrame(frame);
  const delta = Math.min((now - state.lastFrame) / 1000 || 0, 0.05);
  state.lastFrame = now;
  if (document.hidden) return;
  state.time += delta;
  updateScene(delta, now);
  draw(state.time);
}

export function startFallback() {
  if (window.__xmasFallbackActive) return false;
  window.__xmasFallbackActive = true;

  try {
    cacheDom();
    if (!dom.wishInput || !dom.wishForm || !dom.loading) {
      throw new Error('页面结构不完整，无法启动 2D 模式');
    }
    prepareDom();
    setupCanvas();
    buildScene();
    bindUI();
    bindAppleInteraction();

    // 初始化顶栏的心愿邮箱（3D 与 2D 模式共用同一个模块）。
    initMailbox();

    window.__xmasReady = true;
    window.__xmasFallback = {
      get phase() { return state.phase; },
      get mode() { return '2d'; },
      get savedWish() { return getSavedWish(); },
      submit: submitWish,
    };

    state.lastFrame = performance.now();
    state.raf = requestAnimationFrame(frame);
    requestAnimationFrame(() => {
      dom.loading.classList.remove('is-error');
      dom.loading.classList.add('is-ready');
    });
    setStage('当前浏览器已切换为轻量 2D 星空模式', true);
    showToast('3D 初始化不可用，已切换到轻量 2D 模式', 3600);

    // 如果当前浏览器已经点亮过心愿，隐藏输入框，改为显示手动点亮按钮。
    const savedWish = getSavedWish();
    if (savedWish) {
      dom.wishInput.value = savedWish.text;
      dom.wishSubmit.disabled = true;
      dom.wishInput.disabled = true;
      dom.wishDock.classList.add('is-hidden');
      setStage('欢迎回来，点亮心愿让星光再次升起', false);
      initRestoreButton(() => {
        if (state.phase === 'wish') submitWish({ restored: true });
      });
    }

    later(3400, () => {
      if (state.phase === 'wish' && !savedWish) {
        setStage('许下一个心愿，让整棵树为你亮起', false);
      }
    });
    return true;
  } catch (error) {
    window.__xmasFallbackActive = false;
    throw error;
  }
}
