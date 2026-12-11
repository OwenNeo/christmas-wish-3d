/**
 * 星河圣诞树 · Three.js r160 纯前端实现
 * ------------------------------------------------------------
 * 主流程：
 *   点击圣诞礼盒开盖 → 星光从盒中升起 → 星形灯沿 3D 螺旋上升
 *   → 圣诞树按高度同步生长，两侧祝福随生长逐渐出现
 *   → 树完成后，环绕场景的远景烟花持续绽放
 *   → 祝福持续，可重新打开礼盒
 *
 * 说明：
 * - 所有贴图（星芒、针叶、辉光、雪花）均由 Canvas 程序化生成。
 * - 外部依赖仅 Three.js r160 及官方 examples 中的 addons，通过 importmap + unpkg 引入。
 * - WebGL 不可用时自动切换到 fallback2d.js 的 Canvas 2D 兼容模式。
 * - 背景音乐读取 ./assets/bgm.mp3；受浏览器自动播放策略限制，首次点击或按键后才会响起。
 * - 页面不读取、不保存用户输入；祝福语只来自内置语料与随机组合，不写入 localStorage。
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/* =========================================================================
 * 1. 全局常量、DOM 与工具函数
 * ========================================================================= */

const TAU = Math.PI * 2;

const dom = {
  canvas: document.getElementById('scene-canvas'),
  wishDock: document.getElementById('wish-dock'),
  giftBox: document.getElementById('gift-box'),
  stageCaption: document.getElementById('stage-caption'),
  captionText: document.getElementById('caption-text'),
  blessingLayer: document.getElementById('blessing-layer'),
  toast: document.getElementById('toast'),
  finishedActions: document.getElementById('finished-actions'),
  restartBtn: document.getElementById('restart-btn'),
  loading: document.getElementById('scene-loading'),
};

/**
 * 树两侧祝福的内置语料。
 * 这里只保存祝福文本，不包含用户名、历史记录或任何用户输入。
 */
const BLESSING_PHRASES = [
  '愿平安喜乐，圣诞快乐。',
  'May your days be merry and bright.',
  '把星星摘下来放进袜子里。',
  '今年也要被爱和好运包围。',
  'A little magic for your winter night.',
  '愿所有等待都有回音。',
  '雪落无声，愿你有好梦。',
  'Merry Christmas and a happy new year!',
  '圣诞树下，愿望都会发芽。',
  'Warm cocoa, soft snow, cozy heart.',
  '希望你今天也闪闪发光。',
  '愿你被这世界温柔以待。',
  'Santa, please bring extra joy this year.',
  '2026 也要健康自由。',
  'Wishing you a sky full of stars.',
  '一切美好，正在赶来。',
  '愿你有拥抱，有热汤，有好梦。',
  'May love find you wherever you are.',
  '圣诞快乐，不止今天。',
  '愿你眼里的星星永不熄灭。',
  'Let it snow, let your wishes grow.',
  '祝福从很远的地方赶来。',
  '冬天很冷，但你值得所有温暖。',
  'A cozy Christmas to you and yours.',
  '愿新的一年，所行皆坦途。',
  '把今天的快乐存进长袜里。',
  '愿每个小小的惊喜，都落在温柔的日子里。',
  'Sending you a little Christmas sparkle.',
  '希望你和喜欢的人一起看雪。',
  'Every wish deserves a little magic.',
  '愿你的愿望像雪一样，悄悄落进现实。',
  '今晚的星光，专门为你亮起。',
  '愿所有温柔与惊喜，都在明天等你。',
  '圣诞快乐。你值得一整片星河。',
  '请相信，美好的事情正在路上。',
  '愿你所念皆如愿，所行化坦途。',
  '有一份温暖，穿过风雪，正好抵达你。',
  '愿以后每一个冬天，都有人陪你等一场雪。',
  '愿今夜有雪，有灯，有温暖的人。',
  '愿你的世界，永远亮着一盏灯。',
  '愿日子清透，抬头遇见温柔。',
  '愿所有心愿，都有星星回应。',
  '愿你有热可可，也有一整夜好梦。',
  '圣诞快乐，愿好运与你撞个满怀。',
  '愿冬天的风，只把好消息吹来。',
  '愿你在平凡日子里，也能闪闪发光。',
  '愿每一次抬头，都能看见星光。',
  '愿你的长袜里装满快乐。',
  '愿新年的钟声，敲开所有美好。',
  '愿有人陪你看雪，也陪你等春天。',
];

/** 随机组合用片段：让侧边祝福不会只在一组固定句子里循环。 */
const BLESSING_SCENES = [
  '愿今夜的雪轻轻落在你肩上',
  '愿冬日的风替你把温柔送达',
  '愿圣诞的灯照亮你回家的路',
  '愿十二月的星光写下一封暖暖的信',
  '愿远方的钟声把祝福送进你的梦里',
  '愿壁炉的火光替你守住一整夜温柔',
];

const BLESSING_WISHES = [
  '愿你所念皆如愿',
  '愿你有爱也有光',
  '愿你被世界温柔以待',
  '愿每个心愿都发芽',
  '愿你每天都有一点点开心',
];

/** 树两侧祝福的随机颜色池，冷暖色交错，保证“五颜六色”。 */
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
  '#ffc9a3',
  '#d8b4fe',
  '#a7f3d0',
];

function composeBlessing() {
  return `${pickRandom(BLESSING_SCENES)}，${pickRandom(BLESSING_WISHES)}。`;
}

const WARM_LIGHT_COLORS = [0xffd27a, 0xffb35f, 0xff7e66, 0xffe9b0, 0xff9fc2, 0x9fc6ff];

/** 远景烟花的主色池：暖金、玫红、青蓝、薄荷与淡紫随机组合，并保留少量高饱和亮色。 */
const FIREWORK_COLORS = [
  0xffd27a,
  0xff8a98,
  0xffa9c9,
  0x9fc6ff,
  0x86ecff,
  0x9ff5d0,
  0xd9b3ff,
  0xffefb0,
  0xff6f91,
  0x7fb8ff,
  0xffe28a,
];

/** 根据设备能力给粒子数量和分辨率分级；低端设备自动降级。 */
const QUALITY = detectQuality();

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;

function detectQuality() {
  const width = Math.min(window.screen?.width || window.innerWidth, window.innerWidth);
  const cores = navigator.hardwareConcurrency || 8;
  const memory = navigator.deviceMemory || 8;
  const mobile = window.matchMedia('(max-width: 720px)').matches;
  // 可用 ?quality=high / ?quality=low 强制画质，便于验收和低端设备演示。
  const forcedQuality = new URLSearchParams(window.location.search).get('quality');
  const lowPower = forcedQuality === 'low'
    ? true
    : forcedQuality === 'high'
      ? false
      : mobile || cores <= 4 || memory <= 4;

  if (lowPower) {
    return {
      lowPower: true,
      starCount: 1350,
      snowCount: 880,
      needleCount: 9000,
      treeLightCount: 135,
      trailCount: 96,
      dpr: Math.min(window.devicePixelRatio || 1, 1.45),
      bloomStrength: 0.4,
      blessingSlots: 2,
      fireworkCapacity: 900,
      fireworkBurstSize: 40,
    };
  }

  return {
    lowPower: false,
    starCount: width < 1200 ? 2100 : 2900,
    snowCount: 1650,
    needleCount: 16000,
    treeLightCount: 260,
    trailCount: 160,
    dpr: Math.min(window.devicePixelRatio || 1, 2),
    bloomStrength: 0.52,
    blessingSlots: 3,
    fireworkCapacity: 1800,
    fireworkBurstSize: 90,
  };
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

function easeInOutCubic(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - clamp(t, 0, 1), 3);
}

function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = clamp(t, 0, 1);
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/** 帧率无关的指数阻尼，替代生硬的线性插值。 */
function damp(current, target, lambda, dt) {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

function seededRandom(seed) {
  let value = seed >>> 0;
  return function random() {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomBetween(min, max, random = Math.random) {
  return min + (max - min) * random();
}

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function makeCanvas(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function makeTexture(canvas, repeat = false) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
  }
  texture.needsUpdate = true;
  return texture;
}

/** 通用径向辉光贴图，作为粒子/星芒的柔光底。 */
function createGlowTexture() {
  const size = 128;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.14, 'rgba(255,250,225,0.96)');
  gradient.addColorStop(0.36, 'rgba(255,223,155,0.42)');
  gradient.addColorStop(0.7, 'rgba(255,190,101,0.1)');
  gradient.addColorStop(1, 'rgba(255,180,80,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return makeTexture(canvas);
}

/** 礼盒缎面的程序化凹凸纹理：细密织物颗粒加很淡的经纬线，近看不再像塑料。 */
function createFabricTexture() {
  const size = 256;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const random = seededRandom(20261224);

  ctx.fillStyle = '#8a8a8a';
  ctx.fillRect(0, 0, size, size);

  // 很浅的经纬线，只提供布料的方向感，不会盖过礼盒本身的颜色。
  ctx.globalAlpha = 0.08;
  ctx.strokeStyle = '#f2f2f2';
  ctx.lineWidth = 1;
  for (let y = 2; y < size; y += 5) {
    ctx.beginPath();
    ctx.moveTo(0, y + random() * 1.2);
    ctx.lineTo(size, y + random() * 1.2);
    ctx.stroke();
  }
  for (let x = 2; x < size; x += 5) {
    ctx.beginPath();
    ctx.moveTo(x + random() * 1.2, 0);
    ctx.lineTo(x + random() * 1.2, size);
    ctx.stroke();
  }

  // 细密噪点构成缎面的轻微起伏。
  for (let i = 0; i < 14000; i += 1) {
    const light = random() > 0.5;
    ctx.globalAlpha = 0.03 + random() * 0.09;
    ctx.fillStyle = light ? '#ffffff' : '#111111';
    ctx.fillRect(random() * size, random() * size, 1, 1);
  }
  ctx.globalAlpha = 1;

  const texture = makeTexture(canvas, true);
  // 凹凸贴图是数据纹理，不能按 sRGB 颜色空间采样。
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
}

/** 程序化针叶纹理：深绿底 + 大量细针 + 少量雪光。 */
function createFoliageTexture() {
  const size = 512;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const random = seededRandom(20261225);

  const base = ctx.createLinearGradient(0, 0, 0, size);
  base.addColorStop(0, '#1b4633');
  base.addColorStop(0.42, '#123426');
  base.addColorStop(1, '#07140f');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  // 暗色枝层，给圆锥表面一点纵向纹理。
  for (let row = 0; row < 15; row += 1) {
    const y = row * 38 + random() * 16;
    ctx.beginPath();
    ctx.strokeStyle = `rgba(3, 16, 11, ${0.08 + random() * 0.12})`;
    ctx.lineWidth = 8 + random() * 13;
    ctx.moveTo(-10, y);
    for (let x = 0; x <= size + 20; x += 32) {
      ctx.lineTo(x, y + Math.sin(x * 0.026 + row) * 11 + random() * 3);
    }
    ctx.stroke();
  }

  // 针叶：短斜线，颜色略随机。
  const greens = ['#2e6f51', '#3e865f', '#59a275', '#77b98d', '#1c4d37', '#245c41'];
  for (let i = 0; i < 16000; i += 1) {
    const x = random() * size;
    const y = random() * size;
    const length = 2 + random() * 11;
    const angle = -0.55 + random() * 1.15;
    ctx.beginPath();
    ctx.strokeStyle = greens[Math.floor(random() * greens.length)];
    ctx.globalAlpha = 0.24 + random() * 0.55;
    ctx.lineWidth = 0.55 + random() * 0.9;
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    ctx.stroke();
  }

  // 一点积雪和金色碎光，让近看有层次。
  for (let i = 0; i < 900; i += 1) {
    const x = random() * size;
    const y = random() * size;
    ctx.globalAlpha = 0.08 + random() * 0.3;
    ctx.fillStyle = random() > 0.5 ? '#dcecff' : '#ffd98c';
    ctx.beginPath();
    ctx.arc(x, y, 0.5 + random() * 1.5, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  return makeTexture(canvas, true);
}

/** 树顶的四芒星火焰贴图。 */
function createStarFlareTexture() {
  const size = 512;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const center = size / 2;

  const glow = ctx.createRadialGradient(center, center, 0, center, center, 175);
  glow.addColorStop(0, 'rgba(255,255,245,1)');
  glow.addColorStop(0.14, 'rgba(255,244,197,0.9)');
  glow.addColorStop(0.4, 'rgba(255,209,118,0.28)');
  glow.addColorStop(1, 'rgba(255,188,82,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(center, center);
  for (let i = 0; i < 4; i += 1) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2);
    const ray = ctx.createLinearGradient(0, 0, 0, -245);
    ray.addColorStop(0, 'rgba(255,250,221,0.96)');
    ray.addColorStop(0.46, 'rgba(255,222,143,0.4)');
    ray.addColorStop(1, 'rgba(255,206,110,0)');
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(0, -246);
    ctx.lineTo(13, 6);
    ctx.lineTo(0, 24);
    ctx.lineTo(-13, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  return makeTexture(canvas);
}

/* =========================================================================
 * 2. 音效：WebAudio 合成，默认开启，首次用户交互后解锁
 * ========================================================================= */

class BellAudio {
  constructor() {
    this.enabled = true;
    this.context = null;
    this.master = null;
  }

  async enable() {
    if (!this.context) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return false;
      this.context = new AudioContextClass();
      this.master = this.context.createGain();
      this.master.gain.value = 0.18;
      this.master.connect(this.context.destination);
    }
    if (this.context.state === 'suspended') {
      await this.context.resume();
    }
    this.enabled = true;
    return true;
  }

  /** 用正弦泛音模拟简单铃铛；铃声全部由浏览器合成，不加载音频文件。 */
  play(type = 'bell') {
    if (!this.enabled || !this.context || !this.master) return;
    const now = this.context.currentTime;
    const patterns = {
      wish: [
        [1046.5, 0, 1.2, 0.3],
        [1568, 0.08, 1.0, 0.17],
        [2093, 0.18, 0.8, 0.09],
      ],
      complete: [
        [783.99, 0, 0.9, 0.2],
        [1046.5, 0.13, 0.9, 0.17],
        [1318.5, 0.27, 1.2, 0.14],
        [1568, 0.42, 1.5, 0.12],
      ],
      click: [[880, 0, 0.35, 0.1]],
    };
    const notes = patterns[type] || patterns.bell;

    notes.forEach(([frequency, delay, duration, volume]) => {
      const start = now + delay;
      const fundamental = this.context.createOscillator();
      const overtone = this.context.createOscillator();
      const gain = this.context.createGain();
      fundamental.type = 'sine';
      overtone.type = 'sine';
      fundamental.frequency.setValueAtTime(frequency, start);
      overtone.frequency.setValueAtTime(frequency * 2.01, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      fundamental.connect(gain);
      overtone.connect(gain);
      gain.connect(this.master);
      fundamental.start(start);
      overtone.start(start);
      fundamental.stop(start + duration + 0.05);
      overtone.stop(start + duration + 0.05);
    });
  }
}

/* -------------------------------------------------------------------------
 * 背景音乐：本地文件 ./assets/bgm.mp3，沿用铃声的“首次交互解锁”时机，
 * 点击或按键后淡入并循环播放；切到后台时淡出暂停，回来后继续。
 * ------------------------------------------------------------------------- */

class BgmPlayer {
  constructor(src) {
    this.src = src;
    this.element = null;
    this.started = false;
    this.targetVolume = 0.28;
    this.fadeFrame = 0;
  }

  /** 懒创建 audio 元素：只有真正要播放时才发起下载，不拖慢首屏。 */
  ensureElement() {
    if (this.element) return this.element;
    const audio = new Audio();
    audio.src = this.src;
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = 0;
    audio.addEventListener('error', () => {
      // 文件缺失或格式不支持时静默降级，不影响页面其余功能
      console.warn('[ChristmasWish3D] 背景音乐加载失败：', this.src);
    });
    document.addEventListener('visibilitychange', () => this.onVisibility());
    this.element = audio;
    return audio;
  }

  /** 必须在用户手势回调里调用；被浏览器拦截时静默忽略，等下一次交互。 */
  start() {
    const audio = this.ensureElement();
    if (!audio.paused) return;
    audio
      .play()
      .then(() => {
        this.started = true;
        this.fadeTo(this.targetVolume, 1600);
      })
      .catch(() => {
        // 自动播放策略拦截或文件不可用：不打断页面流程
      });
  }

  /** 切后台时淡出暂停，回来再淡入，避免背地里一直响。 */
  onVisibility() {
    if (!this.started || !this.element) return;
    if (document.hidden) {
      this.fadeTo(0, 400);
      window.setTimeout(() => {
        if (document.hidden && this.element) this.element.pause();
      }, 420);
    } else if (this.element.paused) {
      this.element
        .play()
        .then(() => this.fadeTo(this.targetVolume, 800))
        .catch(() => {});
    }
  }

  /** 用 rAF 平滑调整音量，避免起播、暂停时突兀。 */
  fadeTo(target, duration) {
    if (!this.element) return;
    window.cancelAnimationFrame(this.fadeFrame);
    const audio = this.element;
    const from = audio.volume;
    const start = performance.now();
    const step = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      audio.volume = from + (target - from) * progress;
      if (progress < 1) this.fadeFrame = window.requestAnimationFrame(step);
    };
    this.fadeFrame = window.requestAnimationFrame(step);
  }
}

/* =========================================================================
 * 3. 星空、极光、薄雾、冰湖
 * ========================================================================= */

class Starfield {
  constructor(scene, count) {
    this.count = count;
    this.random = seededRandom(11252026);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);

    const color = new THREE.Color();
    for (let i = 0; i < count; i += 1) {
      const radius = randomBetween(55, 150, this.random);
      const theta = this.random() * TAU;
      const y = randomBetween(-8, 118, this.random);
      const horizontalRadius = Math.sqrt(Math.max(0, 1 - Math.pow(y / 135, 2))) * radius;
      positions[i * 3] = Math.cos(theta) * horizontalRadius;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(theta) * horizontalRadius;

      const tint = this.random();
      if (tint > 0.9) {
        color.setHSL(0.095, 0.78, 0.76);
      } else if (tint > 0.8) {
        color.setHSL(0.57, 0.55, 0.82);
      } else {
        color.setHSL(0.59 + this.random() * 0.045, 0.28 + this.random() * 0.2, 0.8 + this.random() * 0.15);
      }
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;

      sizes[i] = randomBetween(0.45, 1.8, this.random);
      phases[i] = this.random() * TAU;
      speeds[i] = randomBetween(0.35, 2.1, this.random);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: QUALITY.dpr },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uPixelRatio;
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aPhase;
        attribute float aSpeed;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float twinkle = 0.5 + 0.5 * sin(uTime * aSpeed + aPhase);
          float pulse = 0.5 + 0.5 * sin(uTime * aSpeed * 0.37 + aPhase * 2.1);
          gl_PointSize = clamp(aSize * uPixelRatio * (132.0 / max(12.0, -mvPosition.z)), 0.5, 4.6);
          gl_Position = projectionMatrix * mvPosition;
          vColor = aColor;
          vAlpha = 0.3 + twinkle * 0.42 + pulse * 0.1;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vec2 centered = gl_PointCoord - vec2(0.5);
          float distanceToCenter = length(centered);
          if (distanceToCenter > 0.5) discard;
          float core = smoothstep(0.5, 0.0, distanceToCenter);
          float halo = smoothstep(0.5, 0.08, distanceToCenter);
          vec3 color = vColor * (0.75 + core * 1.45);
          gl_FragColor = vec4(color, vAlpha * halo);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = -5;
    scene.add(this.points);
  }

  setPixelRatio(pixelRatio) {
    this.material.uniforms.uPixelRatio.value = pixelRatio;
  }

  reduce(ratio = 0.65) {
    this.points.geometry.setDrawRange(0, Math.floor(this.count * ratio));
  }

  update(time, dt) {
    this.material.uniforms.uTime.value = time;
    this.points.rotation.y += dt * 0.0033;
    this.points.rotation.z = Math.sin(time * 0.02) * 0.014;
  }
}

class Snowfall {
  constructor(scene, count) {
    this.count = count;
    this.random = seededRandom(12252026);
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    const phases = new Float32Array(count);
    const sizes = new Float32Array(count);
    const sway = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = randomBetween(-36, 36, this.random);
      positions[i * 3 + 1] = randomBetween(0, 30, this.random);
      positions[i * 3 + 2] = randomBetween(-28, 25, this.random);
      speeds[i] = randomBetween(0.42, 1.45, this.random);
      phases[i] = this.random() * TAU;
      sizes[i] = randomBetween(0.34, 1.45, this.random);
      sway[i] = randomBetween(0.2, 1.5, this.random);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aSway', new THREE.BufferAttribute(sway, 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: QUALITY.dpr },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uPixelRatio;
        attribute float aSpeed;
        attribute float aPhase;
        attribute float aSize;
        attribute float aSway;
        varying float vAlpha;

        void main() {
          vec3 snow = position;
          snow.y = 0.2 + mod(snow.y - uTime * aSpeed + 300.0, 29.0);
          snow.x += sin(uTime * 0.34 + aPhase) * aSway;
          snow.z += cos(uTime * 0.23 + aPhase * 1.4) * aSway * 0.55;

          vec4 mvPosition = modelViewMatrix * vec4(snow, 1.0);
          gl_PointSize = aSize * uPixelRatio * (70.0 / max(8.0, -mvPosition.z));
          gl_Position = projectionMatrix * mvPosition;
          vAlpha = 0.22 + 0.3 * (0.5 + 0.5 * sin(uTime * 1.2 + aPhase));
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          vec2 centered = gl_PointCoord - vec2(0.5);
          float d = length(centered);
          if (d > 0.5) discard;
          float alpha = smoothstep(0.5, 0.03, d);
          gl_FragColor = vec4(vec3(0.82, 0.91, 1.0), vAlpha * alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    scene.add(this.points);
  }

  setPixelRatio(pixelRatio) {
    this.material.uniforms.uPixelRatio.value = pixelRatio;
  }

  reduce(ratio = 0.55) {
    this.points.geometry.setDrawRange(0, Math.floor(this.count * ratio));
  }

  update(time) {
    this.material.uniforms.uTime.value = time;
  }
}

/**
 * 纸面手绘背景：整页像一张深蓝画纸上的插画。
 * 树的粒子仍是真 3D，远景则用平涂笔触、纸纤维、手绘星点完成；
 * 极光的冷暖层叠、雪地的明暗和树前的遮挡关系，保留“画出来的立体感”。
 */
function createPaintedBackdrop(scene) {
  let texture = null;

  // 一张小尺寸噪点图，重复铺在背景上，模拟纸浆颗粒与颜料沉淀。
  const noiseCanvas = makeCanvas(256);
  const noiseCtx = noiseCanvas.getContext('2d');
  const noiseRandom = seededRandom(20261224);
  const noiseImage = noiseCtx.createImageData(256, 256);
  for (let i = 0; i < noiseImage.data.length; i += 4) {
    const value = noiseRandom() * 255;
    noiseImage.data[i] = value;
    noiseImage.data[i + 1] = value;
    noiseImage.data[i + 2] = value;
    noiseImage.data[i + 3] = 24 + noiseRandom() * 34;
  }
  noiseCtx.putImageData(noiseImage, 0, 0);

  let lastAspect = 0;

  const rgba = (hex, alpha) => {
    const value = hex.replace('#', '');
    const r = parseInt(value.slice(0, 2), 16);
    const g = parseInt(value.slice(2, 4), 16);
    const b = parseInt(value.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  };

  const paint = (width, height) => {
    const random = seededRandom(20261225);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const w = width;
    const h = height;

    // ---------- 底纸：深蓝紫的夜空，带轻微冷暖分区 ----------
    const base = ctx.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, '#040817');
    base.addColorStop(0.3, '#070f25');
    base.addColorStop(0.52, '#0a1830');
    base.addColorStop(0.62, '#0e2438');
    base.addColorStop(0.7, '#0b1e31');
    base.addColorStop(0.86, '#071626');
    base.addColorStop(1, '#050f1c');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    // 大块颜色晕染：紫在上、青绿在右、暖光在左下，像颜料的薄涂。
    const wash = (x, y, radius, color) => {
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, color);
      gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    };
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    wash(w * 0.72, h * 0.18, w * 0.54, 'rgba(22, 82, 84, 0.12)');
    wash(w * 0.2, h * 0.12, w * 0.48, 'rgba(58, 39, 96, 0.18)');
    wash(w * 0.48, h * 0.66, w * 0.46, 'rgba(20, 70, 78, 0.08)');
    wash(w * 0.5, h * 0.82, w * 0.34, 'rgba(112, 75, 48, 0.05)');
    ctx.restore();

    // 树的位置压一层柔和的暗色底，像画画时先在主体后面铺的深色。
    // 这样亮色粒子不会被背景的青色吃掉，同时保留纸面的空气感。
    const subjectShade = ctx.createRadialGradient(
      w * 0.5, h * 0.44, Math.min(w, h) * 0.04,
      w * 0.5, h * 0.44, Math.max(w, h) * 0.36
    );
    subjectShade.addColorStop(0, 'rgba(2, 5, 12, 0.36)');
    subjectShade.addColorStop(0.56, 'rgba(2, 5, 12, 0.2)');
    subjectShade.addColorStop(1, 'rgba(2, 5, 12, 0)');
    ctx.fillStyle = subjectShade;
    ctx.fillRect(0, 0, w, h);

    // ---------- 手绘星点：大小不一的颜料点，少量十字星光 ----------
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 190; i += 1) {
      const x = random() * w;
      const y = random() * h * 0.58;
      const bright = random();
      const radius = bright > 0.92 ? 1.6 + random() * 1.6 : 0.45 + random() * 1.15;
      const warm = random() < 0.42;
      ctx.fillStyle = warm
        ? `rgba(255, 233, 191, ${0.2 + bright * 0.52})`
        : `rgba(188, 219, 255, ${0.16 + bright * 0.46})`;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      if (bright > 0.9) {
        // 亮星外圈的一层薄光，像颜料没完全干透的晕。
        const halo = ctx.createRadialGradient(x, y, 0, x, y, radius * 9);
        halo.addColorStop(0, warm ? 'rgba(255, 225, 170, 0.28)' : 'rgba(170, 210, 255, 0.24)');
        halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(x, y, radius * 9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (let i = 0; i < 8; i += 1) {
      const x = random() * w;
      const y = random() * h * 0.46 + h * 0.04;
      const length = 5 + random() * 13;
      ctx.strokeStyle = `rgba(255, 242, 210, ${0.18 + random() * 0.3})`;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x - length, y);
      ctx.lineTo(x + length, y);
      ctx.moveTo(x, y - length);
      ctx.lineTo(x, y + length);
      ctx.stroke();
    }
    ctx.restore();

    // ---------- 远山之后的雪原：横向扫笔，颜色压暗，和 3D 地面衔接 ----------
    const horizon = ctx.createLinearGradient(0, h * 0.56, 0, h);
    horizon.addColorStop(0, 'rgba(10, 28, 44, 0)');
    horizon.addColorStop(0.24, 'rgba(14, 38, 56, 0.56)');
    horizon.addColorStop(0.52, 'rgba(9, 25, 40, 0.9)');
    horizon.addColorStop(1, 'rgba(4, 13, 24, 1)');
    ctx.fillStyle = horizon;
    ctx.fillRect(0, h * 0.56, w, h * 0.44);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    // 地平线附近的一线冷光，像画纸边缘留出的高光。
    const horizonGlow = ctx.createLinearGradient(0, h * 0.63, 0, h * 0.73);
    horizonGlow.addColorStop(0, 'rgba(70, 142, 148, 0)');
    horizonGlow.addColorStop(0.45, 'rgba(78, 148, 152, 0.16)');
    horizonGlow.addColorStop(1, 'rgba(70, 118, 130, 0)');
    ctx.fillStyle = horizonGlow;
    ctx.fillRect(0, h * 0.63, w, h * 0.1);

    for (let i = 0; i < 90; i += 1) {
      const y = h * (0.63 + random() * 0.36);
      const x = random() * w;
      const length = w * (0.04 + random() * 0.24);
      const cool = random() < 0.7;
      ctx.strokeStyle = cool
        ? `rgba(92, 148, 158, ${0.012 + random() * 0.038})`
        : `rgba(206, 178, 132, ${0.008 + random() * 0.022})`;
      ctx.lineWidth = 1 + random() * 5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + length * 0.5, y + (random() - 0.5) * 4, x + length, y + (random() - 0.5) * 7);
      ctx.stroke();
    }
    ctx.restore();

    // 前景雪地的弧形扫笔：围绕树底画出的雪坡，保留纸张的平涂感。
    ctx.save();
    const snowCenterX = w * 0.5;
    const snowCenterY = h * 1.04;
    for (let i = 0; i < 78; i += 1) {
      const radius = h * (0.07 + random() * 0.42);
      const start = Math.PI * 1.02 + (random() - 0.5) * 0.72;
      const span = 0.28 + random() * 0.72;
      ctx.strokeStyle = random() < 0.62
        ? `rgba(116, 160, 170, ${0.012 + random() * 0.042})`
        : `rgba(198, 176, 140, ${0.008 + random() * 0.02})`;
      ctx.lineWidth = 2 + random() * 9;
      ctx.beginPath();
      ctx.arc(snowCenterX, snowCenterY, radius, start, start + span);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'screen';
    // 树底的暖光：颜料被灯光烘暖的一圈。
    const treeWarmth = ctx.createRadialGradient(w * 0.5, h * 0.78, 0, w * 0.5, h * 0.78, w * 0.28);
    treeWarmth.addColorStop(0, 'rgba(255, 184, 106, 0.09)');
    treeWarmth.addColorStop(0.4, 'rgba(216, 128, 64, 0.03)');
    treeWarmth.addColorStop(1, 'rgba(180, 90, 40, 0)');
    ctx.fillStyle = treeWarmth;
    ctx.fillRect(0, h * 0.58, w, h * 0.42);
    ctx.restore();

    // ---------- 纸纤维与纸浆颗粒：整张画都像落在纸上 ----------
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    const fiberCount = Math.round((w * h) / 11000);
    for (let i = 0; i < fiberCount; i += 1) {
      const x = random() * w;
      const y = random() * h;
      const length = 5 + random() * 58;
      ctx.strokeStyle = `rgba(255, 244, 221, ${0.028 + random() * 0.06})`;
      ctx.lineWidth = 0.45 + random() * 1.05;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(
        x + length * 0.5,
        y + (random() - 0.5) * 2.5,
        x + length,
        y + (random() - 0.5) * 4
      );
      ctx.stroke();
    }
    const noisePattern = ctx.createPattern(noiseCanvas, 'repeat');
    if (noisePattern) {
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = noisePattern;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // 画纸边缘压暗，像光线没有照到的纸角。
    const vignette = ctx.createRadialGradient(w * 0.5, h * 0.46, Math.min(w, h) * 0.16, w * 0.5, h * 0.46, Math.max(w, h) * 0.74);
    vignette.addColorStop(0, 'rgba(2, 4, 10, 0)');
    vignette.addColorStop(0.62, 'rgba(2, 4, 10, 0)');
    vignette.addColorStop(1, 'rgba(1, 2, 8, 0.56)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
    return canvas;
  };

  const redraw = (width, height) => {
    const aspect = width / Math.max(1, height);
    if (Math.abs(aspect - lastAspect) < 0.045) return;
    lastAspect = aspect;
    const maxSide = 2048;
    const canvasWidth = aspect >= 1 ? maxSide : Math.max(720, Math.round(maxSide * aspect));
    const canvasHeight = aspect >= 1 ? Math.max(720, Math.round(maxSide / aspect)) : maxSide;
    const nextCanvas = paint(canvasWidth, canvasHeight);
    const nextTexture = new THREE.CanvasTexture(nextCanvas);
    nextTexture.colorSpace = THREE.SRGBColorSpace;
    nextTexture.minFilter = THREE.LinearFilter;
    nextTexture.magFilter = THREE.LinearFilter;
    nextTexture.generateMipmaps = false;
    if (texture) texture.dispose();
    texture = nextTexture;
    scene.background = texture;
  };

  redraw(window.innerWidth, window.innerHeight);
  return { redraw };
}

/**
 * 树根雪地：与圣诞树最底层绿色粒子同一水平面（tree.baseY）的稀疏粒子层。
 * 不使用贴图或屏幕空间平面，只用冷白/淡蓝的小颗粒和少量暖色反光；
 * 粒子从树根附近向外慢慢显现，整体保持低密度，避免铺成一块实心白毯。
 */
class SnowGroundParticles {
  constructor(scene, tree, quality) {
    this.scene = scene;
    this.tree = tree;
    this.baseY = tree.baseY;
    this.innerRadius = tree.maxRadius * 0.16;
    this.outerRadius = tree.maxRadius * 3.0;
    this.count = quality.lowPower ? 680 : 1200;
    this.random = seededRandom(20261230);

    const positions = new Float32Array(this.count * 3);
    const colors = new Float32Array(this.count * 3);
    const sizes = new Float32Array(this.count);
    const alphas = new Float32Array(this.count);
    const phases = new Float32Array(this.count);
    const spreads = new Float32Array(this.count);
    const color = new THREE.Color();
    const innerSq = this.innerRadius * this.innerRadius;
    const outerSq = this.outerRadius * this.outerRadius;

    for (let i = 0; i < this.count; i += 1) {
      // 环带均匀采样：不会在树根中心堆成一大团，也不会在远处形成硬圆边。
      const radius = Math.sqrt(innerSq + this.random() * (outerSq - innerSq));
      const spread = clamp(
        (radius - this.innerRadius) / Math.max(1e-5, this.outerRadius - this.innerRadius),
        0,
        1
      );
      const angle = this.random() * TAU;
      positions[i * 3] = Math.cos(angle) * radius;
      // 与树底绿色粒子共面；只留极小的高度抖动，避免看起来像一层悬浮的雾。
      positions[i * 3 + 1] = this.baseY + (this.random() - 0.5) * 0.01;
      positions[i * 3 + 2] = Math.sin(angle) * radius;

      const warmRoll = this.random();
      const warm = warmRoll < 0.1 || (spread < 0.34 && warmRoll < 0.22);
      if (warm) {
        color.setHSL(0.095 + this.random() * 0.035, 0.28 + this.random() * 0.18, 0.72 + this.random() * 0.14);
      } else if (this.random() < 0.26) {
        color.setHSL(0.565 + this.random() * 0.035, 0.22 + this.random() * 0.16, 0.70 + this.random() * 0.14);
      } else {
        color.setHSL(0.52 + this.random() * 0.03, 0.06 + this.random() * 0.12, 0.78 + this.random() * 0.12);
      }
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;

      // 少量大而极淡的软粒子撑起“雪面”，其余仍是稀疏的小雪粒与闪光，
      // 这样既有地面的整体感，又不会变成密集的粒子地毯。
      const haze = this.random() < 0.3;
      const sparkle = !haze && this.random() < 0.075;
      if (haze) {
        sizes[i] = 1.3 + this.random() * 1.5;
      } else if (sparkle) {
        sizes[i] = 1.0 + this.random() * 1.0;
      } else {
        sizes[i] = 0.38 + Math.pow(this.random(), 1.4) * 0.62;
      }
      // 外缘逐渐变淡，让雪地边界自然消失在夜色里。
      const edgeFade = 1 - smoothstep(this.outerRadius * 0.7, this.outerRadius, radius);
      const baseAlpha = haze
        ? 0.035 + this.random() * 0.055
        : sparkle
          ? 0.22 + this.random() * 0.22
          : 0.1 + this.random() * 0.2;
      alphas[i] = baseAlpha * (0.35 + edgeFade * 0.65);
      phases[i] = this.random() * TAU;
      spreads[i] = spread;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aSpread', new THREE.BufferAttribute(spreads, 1));

    this.uniforms = {
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uPixelRatio: { value: quality.dpr },
    };

    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        uniform float uTime;
        uniform float uReveal;
        uniform float uPixelRatio;
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        attribute float aPhase;
        attribute float aSpread;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          // 从树根附近开始、逐步向雪地外缘显现。
          float growth = smoothstep(aSpread * 0.62, aSpread * 0.62 + 0.2, uReveal);
          float twinkle = 0.7 + 0.3 * sin(uTime * (0.6 + aPhase * 0.12) + aPhase * 2.9);
          vec3 transformed = position;
          transformed.y += sin(uTime * 0.45 + aPhase) * 0.004;

          vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
          gl_PointSize = aSize * uPixelRatio * (94.0 / max(8.0, -mvPosition.z))
            * growth * (0.82 + 0.22 * twinkle);
          gl_Position = projectionMatrix * mvPosition;
          vColor = aColor;
          vAlpha = aAlpha * growth * (0.58 + 0.42 * twinkle);
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vec2 centered = gl_PointCoord - vec2(0.5);
          float d = length(centered);
          if (d > 0.5) discard;
          float halo = pow(smoothstep(0.5, 0.02, d), 1.6);
          float core = smoothstep(0.16, 0.0, d);
          vec3 color = vColor * (0.9 + core * 0.75);
          gl_FragColor = vec4(color, vAlpha * halo);
        }
      `,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    // 在树和雪地之前绘制，避免雪点盖在树冠或地面上。
    this.points.renderOrder = -1;
    scene.add(this.points);
  }

  setPixelRatio(pixelRatio) {
    this.uniforms.uPixelRatio.value = pixelRatio;
  }

  setReveal(value) {
    this.uniforms.uReveal.value = value;
  }

  update(time, reveal) {
    this.uniforms.uTime.value = time;
    this.uniforms.uReveal.value = reveal;
  }
}

/**
 * 环绕整个场景的紫色极光。
 * 三层圆柱形帘幕围绕在树和相机外面，相机转向任何方向都能看到远处的紫色极光；
 * 三个圆柱半径、高度、转速和透明度不同，形成远景层次，而不是只在初始朝向的一排 Sprite。
 */
function createPurpleAuroraTexture() {
  const width = 2048;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const random = seededRandom(20270101);
  const w = width;
  const h = height;
  ctx.clearRect(0, 0, w, h);

  // 把每个笔触同时画在 x、x-w、x+w 三个位置，贴到圆柱上时接缝处能连续。
  const fillWrapped = (x, top, columnWidth, columnHeight, style) => {
    ctx.fillStyle = style;
    for (const offset of [-w, 0, w]) {
      ctx.fillRect(x - columnWidth / 2 + offset, top, columnWidth, columnHeight);
    }
  };

  const drawCurtain = (baseY, amplitude, alpha, phase, columns) => {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 宽而淡的光幕，先把帘幕的整体体积铺出来。
    for (let i = 0; i < columns; i += 1) {
      const x = random() * w;
      const wave = Math.sin((x / w) * TAU * 1.15 + phase) * amplitude;
      const bottom = baseY + wave + (random() - 0.5) * h * 0.03;
      const length = h * (0.26 + random() * 0.34);
      const top = bottom - length;
      const columnWidth = 18 + random() * 70;
      const peak = alpha * (0.25 + random() * 0.5);
      const gradient = ctx.createLinearGradient(0, top, 0, bottom);
      gradient.addColorStop(0, 'rgba(255, 255, 255, 0)');
      gradient.addColorStop(0.32, `rgba(255, 255, 255, ${peak * 0.55})`);
      gradient.addColorStop(0.78, `rgba(255, 255, 255, ${peak})`);
      gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
      fillWrapped(x, top, columnWidth, bottom - top, gradient);
    }

    // 细光丝，保留极光帘的纤维感。
    for (let i = 0; i < Math.round(columns * 0.5); i += 1) {
      const x = random() * w;
      const wave = Math.sin((x / w) * TAU * 1.15 + phase) * amplitude;
      const bottom = baseY + wave + (random() - 0.5) * h * 0.03;
      const length = h * (0.22 + random() * 0.34);
      const top = bottom - length;
      const gradient = ctx.createLinearGradient(0, top, 0, bottom);
      gradient.addColorStop(0, 'rgba(255, 255, 255, 0)');
      gradient.addColorStop(0.5, `rgba(255, 255, 255, ${alpha * (0.18 + random() * 0.28)})`);
      gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
      fillWrapped(x, top, 0.8 + random() * 2.8, bottom - top, gradient);
    }
    ctx.restore();
  };

  drawCurtain(h * 0.5, h * 0.055, 0.12, 0.5, 90);
  drawCurtain(h * 0.62, h * 0.045, 0.09, 2.1, 70);
  drawCurtain(h * 0.41, h * 0.035, 0.07, 4.2, 55);

  // 只在上下方向羽化；左右方向故意不压暗，保证圆柱接缝连续。
  ctx.globalCompositeOperation = 'destination-in';
  const vertical = ctx.createLinearGradient(0, 0, 0, h);
  vertical.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vertical.addColorStop(0.16, 'rgba(0, 0, 0, 1)');
  vertical.addColorStop(0.8, 'rgba(0, 0, 0, 1)');
  vertical.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = vertical;
  ctx.fillRect(0, 0, w, h);

  const texture = makeTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.repeat.set(2, 1);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

class DistantPurpleAurora {
  constructor(scene, quality) {
    this.group = new THREE.Group();
    this.texture = createPurpleAuroraTexture();

    const specs = quality.lowPower
      ? [
        {
          radius: 72, height: 36, y: 23, color: 0x8e5cff,
          opacity: 0.26, rotation: 0, speed: 0.004, phase: 0.2,
        },
        {
          radius: 60, height: 30, y: 20, color: 0xb46bff,
          opacity: 0.33, rotation: 1.4, speed: -0.006, phase: 2.1,
        },
      ]
      : [
        {
          radius: 72, height: 36, y: 23, color: 0x8e5cff,
          opacity: 0.26, rotation: 0, speed: 0.004, phase: 0.2,
        },
        {
          radius: 60, height: 30, y: 20, color: 0xb46bff,
          opacity: 0.33, rotation: 1.4, speed: -0.006, phase: 2.1,
        },
        {
          radius: 50, height: 24, y: 17, color: 0xc99bff,
          opacity: 0.22, rotation: 2.8, speed: 0.008, phase: 4.2,
        },
      ];

    this.shells = specs.map((spec, index) => {
      const material = new THREE.MeshBasicMaterial({
        map: this.texture,
        color: spec.color,
        transparent: true,
        opacity: spec.opacity,
        side: THREE.BackSide,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      const geometry = new THREE.CylinderGeometry(spec.radius, spec.radius, spec.height, 96, 1, true);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.y = spec.y;
      mesh.rotation.y = spec.rotation;
      mesh.frustumCulled = false;
      // 全部位于树和雪地之前绘制，形成真正的远景。
      mesh.renderOrder = -860 + index;
      this.group.add(mesh);
      return { ...spec, mesh, material };
    });

    scene.add(this.group);
  }

  update(time) {
    this.shells.forEach((shell) => {
      // 圆柱缓慢自转，任一朝向都能看到不断流动的紫色帘幕。
      shell.mesh.rotation.y = shell.rotation + time * shell.speed;
      shell.mesh.position.y = shell.y + Math.sin(time * 0.04 + shell.phase) * 0.35;
      shell.material.opacity = shell.opacity * (0.84 + 0.16 * Math.sin(time * 0.07 + shell.phase));
    });
  }
}

function createEnvironment(scene) {
  const env = new THREE.Group();
  const random = seededRandom(19851225);

  // 不再放 3D 地面：雪地已经画在纸面背景里，树直接落在这张画上。
  // 树底暖光已经画进纸面背景里，不再叠加平面光池，避免平视时出现一条横线。

  // ---------- 低雾：贴着冰面与地平线的薄雾 ----------
  const mistTexture = createGlowTexture();
  const mistMaterial = new THREE.SpriteMaterial({
    map: mistTexture,
    color: 0x9cc4ef,
    transparent: true,
    opacity: 0.105,
    depthWrite: false,
    blending: THREE.NormalBlending,
    toneMapped: false,
  });
  const mists = [];
  [
    [-24, 1.9, -26, 44, 9],
    [18, 1.5, -34, 52, 10],
    [0, 2.8, -46, 72, 12],
    [0, 0.9, -20, 92, 5],
  ].forEach(([x, y, z, width, height]) => {
    const mist = new THREE.Sprite(mistMaterial.clone());
    mist.position.set(x, y, z);
    mist.scale.set(width, height, 1);
    mist.renderOrder = 0;
    env.add(mist);
    mists.push(mist);
  });

  scene.add(env);
  return { env, mists };
}


function createSceneLights(scene) {
  const hemisphere = new THREE.HemisphereLight(0x92b9ff, 0x070b18, 1.25);
  scene.add(hemisphere);

  const moon = new THREE.DirectionalLight(0xbed8ff, 2.1);
  moon.position.set(-14, 22, 12);
  scene.add(moon);

  const purpleRim = new THREE.DirectionalLight(0x6c72ff, 1.0);
  purpleRim.position.set(14, 9, -16);
  scene.add(purpleRim);

  const warmTreeLight = new THREE.PointLight(0xffb15f, 14, 18, 2);
  warmTreeLight.position.set(0.5, 3.1, 3.6);
  scene.add(warmTreeLight);

  return { hemisphere, moon, purpleRim, warmTreeLight };
}

/* =========================================================================
 * 4. 圣诞树：分层枝条粒子 + 暖色挂饰 + 树顶星芒
 * ========================================================================= */

class ChristmasTree {
  constructor(scene, quality) {
    this.scene = scene;
    this.quality = quality;
    this.baseY = 0.36;
    this.topY = 10.15;
    this.maxRadius = 4.05;
    this.reveal = 0;
    this.random = seededRandom(20261224);

    this.group = new THREE.Group();
    scene.add(this.group);

    this.particleUniforms = {
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uPixelRatio: { value: QUALITY.dpr },
    };
    this.ghostUniforms = {
      uReveal: { value: 0 },
      uPixelRatio: { value: QUALITY.dpr },
    };

    this.starFlareTexture = createStarFlareTexture();
    this.particleCount = quality.needleCount;

    // 冬树主体完全由粒子构成：连续雪尘 + 向外散开的枝叶簇。
    this.needles = this.createParticleCloud(this.particleCount);
    this.ghostPoints = this.createGhostCloud(this.needles.geometry);

    // 银白螺旋光带 + 粒子聚成的彩色挂饰球。
    this.garland = this.createGarlandParticles();
    this.ornamentBallCount = QUALITY.lowPower ? 16 : 22;
    this.ornamentParticlesPerBall = 26;
    this.ornamentBalls = this.createOrnamentBalls(this.ornamentBallCount, this.ornamentParticlesPerBall);
    this.lightPoints = this.createLightPoints(quality.treeLightCount);
    this.starGroup = this.createTopStar();
    this.setReveal(0);
  }

  getRadiusAtY(y) {
    const t = clamp((y - this.baseY) / (this.topY - this.baseY), 0, 1);
    const softTier = 1 + 0.025 * Math.sin(t * Math.PI * 8.2 + 0.45);
    return (this.maxRadius * Math.pow(1 - t, 0.84) + 0.055) * softTier;
  }

  /**
   * 生成粒子树：
   * - 93% 粒子组成向斜下方伸展的枝叶：主枝、两侧针叶和参差的枝梢；
   * - 每层枝条的伸出长度、下垂角度和缺枝位置都独立随机，避免堆成圆锥；
   * - 剩余 7% 用很淡的体积雪雾填补枝间空隙，不抢枝叶轮廓；
   * - 每颗粒子拥有随机亮度、闪烁相位与星芒权重。
   */
  createParticleCloud(count) {
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const heights = new Float32Array(count);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const sparkles = new Float32Array(count);
    const alphas = new Float32Array(count);
    const perimeters = new Float32Array(count);
    const color = new THREE.Color();
    const heightRange = this.topY - this.baseY;
    let index = 0;

    const writePoint = (x, y, z, innerColor, outerColor, branchT, isSparkle, perimeter = 0) => {
      if (index >= count) return;
      const normalizedY = clamp((y - this.baseY) / heightRange, 0, 1);
      positions[index * 3] = x;
      positions[index * 3 + 1] = y;
      positions[index * 3 + 2] = z;
      heights[index] = normalizedY;
      perimeters[index] = perimeter;

      const colorRoll = this.random();
      if (branchT > 0.72 && colorRoll < 0.022) {
        color.setHSL(0.105 + this.random() * 0.025, 0.82, 0.76);
      } else if (branchT > 0.82 && colorRoll < 0.038) {
        color.setHSL(0.985, 0.62, 0.74);
      } else {
        color.copy(innerColor).lerp(outerColor, smoothstep(0.28, 0.92, branchT));
        color.offsetHSL((this.random() - 0.5) * 0.02, (this.random() - 0.5) * 0.08, (this.random() - 0.5) * 0.08);
      }
      colors[index * 3] = color.r;
      colors[index * 3 + 1] = color.g;
      colors[index * 3 + 2] = color.b;

      const tipBoost = smoothstep(0.65, 1.0, branchT);
      const glitter = this.random() < 0.028;
      sizes[index] = glitter
        ? 1.0 + this.random() * 1.15
        : 0.21 + Math.pow(this.random(), 2.0) * 0.74 + tipBoost * 0.35;
      phases[index] = this.random() * TAU;
      sparkles[index] = isSparkle ? 0.46 + this.random() * 0.24 : this.random() * 0.13;
      alphas[index] = 0.15 + this.random() * 0.44;
      index += 1;
    };

    // 每层枝条从树干向外、向斜下方伸展；层与层之间保留明显的空隙。
    const tiers = [
      { h: 0.035, radius: 4.02, branches: 14, droop: 0.52, phase: 0.15 },
      { h: 0.12, radius: 3.82, branches: 13, droop: 0.54, phase: 0.9 },
      { h: 0.205, radius: 3.58, branches: 12, droop: 0.51, phase: 1.65 },
      { h: 0.29, radius: 3.3, branches: 11, droop: 0.48, phase: 2.4 },
      { h: 0.375, radius: 3.0, branches: 10, droop: 0.45, phase: 0.45 },
      { h: 0.46, radius: 2.68, branches: 9, droop: 0.42, phase: 1.2 },
      { h: 0.545, radius: 2.32, branches: 8, droop: 0.38, phase: 1.95 },
      { h: 0.63, radius: 1.92, branches: 7, droop: 0.34, phase: 0.7 },
      { h: 0.715, radius: 1.5, branches: 6, droop: 0.3, phase: 1.45 },
      { h: 0.8, radius: 1.04, branches: 5, droop: 0.25, phase: 2.2 },
      { h: 0.885, radius: 0.58, branches: 4, droop: 0.2, phase: 0.25 },
    ];
    const totalBranches = tiers.reduce((sum, tier) => sum + tier.branches, 0);

    // 93% 粒子用于形成斜下伸展的枝叶，剩余保持很低比例的内部雪雾，避免堆成一团。
    const branchBudget = Math.floor(count * 0.93);
    const pointsPerBranch = Math.max(10, Math.floor(branchBudget / totalBranches));
    // 树冠比螺旋轨迹所在的包络再宽一圈，让枝叶从外侧包住轨迹，而不是轨迹贴在树表面。
    const crownWidthScale = 1.13;

    tiers.forEach((tier, tierIndex) => {
      const tierY = this.baseY + tier.h * heightRange;
      // 内层深绿、外层青绿：枝尖不再泛成灰白，整棵树更绿。
      const innerColor = new THREE.Color().setHSL(
        0.34 + this.random() * 0.05,
        0.62 + this.random() * 0.16,
        0.2 + this.random() * 0.12
      );
      const outerColor = new THREE.Color().setHSL(
        0.38 + this.random() * 0.06,
        0.42 + this.random() * 0.18,
        0.4 + this.random() * 0.14
      );
      const branchCount = tier.branches;

      for (let branchIndex = 0; branchIndex < branchCount; branchIndex += 1) {
        // 保留一些缺枝，让每层不是规整的圆盘。
        if (this.random() < (tierIndex < 2 ? 0.04 : 0.12)) continue;

        const angle = (branchIndex / branchCount) * TAU
          + tier.phase
          + (this.random() - 0.5) * 0.26;
        // 长短枝交替，枝梢位置尽量参差。
        let reachScale = 0.58 + this.random() * 0.5;
        if (this.random() < 0.2) reachScale *= 0.62 + this.random() * 0.22;
        if (this.random() < 0.12) reachScale *= 1.12;
        const reach = tier.radius * crownWidthScale * reachScale;
        const droop = tier.droop * (0.72 + this.random() * 1.12)
          + reach * (0.02 + this.random() * 0.055);
        const rootY = tierY + (this.random() - 0.5) * 0.3;
        const arch = 0.03 + this.random() * 0.07;
        const branchPhase = this.random() * TAU;
        const floorY = this.baseY + 0.035;

        const mainSteps = Math.max(10, Math.floor(pointsPerBranch * 0.52));
        const leafSteps = Math.max(6, Math.floor(pointsPerBranch * 0.34));
        const tipCount = Math.max(5, pointsPerBranch - mainSteps - leafSteps);

        // 主枝：从树干向外伸展，并沿高度逐渐向斜下方垂落。
        for (let step = 0; step < mainSteps; step += 1) {
          const t = clamp((step + this.random() * 0.9) / Math.max(1, mainSteps - 1), 0, 1);
          const radial = lerp(0.08, reach, Math.pow(t, 0.92));
          const angleNow = angle
            + Math.sin(t * 3.2 + branchPhase) * 0.018
            + (this.random() - 0.5) * 0.03;
          const sideScatter = (this.random() - 0.5) * (0.02 + t * 0.065);
          const y = Math.max(
            floorY,
            rootY
              + arch * Math.sin(t * Math.PI * 0.72)
              - droop * Math.pow(t, 1.18)
              + (this.random() - 0.5) * (0.035 + t * 0.08)
          );
          writePoint(
            Math.cos(angleNow) * radial + Math.cos(angleNow + Math.PI / 2) * sideScatter,
            y,
            Math.sin(angleNow) * radial + Math.sin(angleNow + Math.PI / 2) * sideScatter,
            innerColor,
            outerColor,
            t,
            t > 0.78 && this.random() < 0.2,
            t > 0.72 ? 0.5 : 0
          );
        }

        // 侧叶：沿主枝向两侧伸出短针叶，每片叶子的伸出长度和下垂角度都不同。
        for (let step = 0; step < leafSteps; step += 1) {
          const t = clamp(
            0.18 + (step / Math.max(1, leafSteps - 1)) * 0.8 + (this.random() - 0.5) * 0.05,
            0,
            1
          );
          const side = this.random() < 0.5 ? -1 : 1;
          const needleAngle = angle
            + side * (0.12 + this.random() * 0.12)
            + (this.random() - 0.5) * 0.05;
          const branchRadial = lerp(0.08, reach, Math.pow(t, 0.92));
          const branchY = rootY
            + arch * Math.sin(t * Math.PI * 0.72)
            - droop * Math.pow(t, 1.18);
          const needleLength = (0.08 + this.random() * 0.14) * (0.45 + t * 0.7);
          const needleRadial = branchRadial + needleLength;
          const needleY = Math.max(
            floorY,
            branchY - (0.03 + this.random() * 0.13) * (0.5 + t) + (this.random() - 0.5) * 0.04
          );
          writePoint(
            Math.cos(needleAngle) * needleRadial,
            needleY,
            Math.sin(needleAngle) * needleRadial,
            innerColor,
            outerColor,
            clamp(t + 0.05, 0, 1),
            this.random() < 0.1,
            0.35
          );
        }

        // 枝梢：再向外、向下散开一小簇，形成参差的树冠边缘。
        const tipBaseY = rootY
          + arch * Math.sin(Math.PI * 0.72)
          - droop;
        for (let tip = 0; tip < tipCount; tip += 1) {
          const tipAngle = angle + (this.random() - 0.5) * 0.18;
          const tipReach = reach * (0.9 + this.random() * 0.28);
          const tipY = Math.max(
            floorY,
            tipBaseY - this.random() * 0.14 + (this.random() - 0.5) * 0.08
          );
          writePoint(
            Math.cos(tipAngle) * tipReach,
            tipY,
            Math.sin(tipAngle) * tipReach,
            innerColor,
            outerColor,
            1,
            true,
            1
          );
        }
      }
    });

    // 体积雪雾：稀疏地填充在枝条之间，增加柔和深度但不遮住层次。
    const dustInner = new THREE.Color(0x15281f);
    const dustOuter = new THREE.Color(0x78b894);
    const dustStart = index;
    while (index < count) {
      const h = 1 - Math.sqrt(1 - this.random());
      const y = this.baseY + h * heightRange + (this.random() - 0.5) * 0.24;
      const envelope = this.getRadiusAtY(y);
      const radial = envelope * (0.18 + 0.86 * Math.pow(this.random(), 0.7));
      const angle = this.random() * TAU;
      writePoint(
        Math.cos(angle) * radial,
        y,
        Math.sin(angle) * radial,
        dustInner,
        dustOuter,
        this.random() * 0.55,
        false
      );
    }

    // 体积雪雾使用更大、更淡的软点，从内部撑起树的圆锥体积；
    // 它不再参与星芒，避免远看像一团烟花。
    for (let dustIndex = dustStart; dustIndex < count; dustIndex += 1) {
      sizes[dustIndex] = 0.6 + this.random() * 0.95;
      alphas[dustIndex] = 0.08 + this.random() * 0.12;
      sparkles[dustIndex] = this.random() * 0.05;
      const dustColor = new THREE.Color().setHSL(
        0.36 + this.random() * 0.08,
        0.26 + this.random() * 0.16,
        0.36 + this.random() * 0.14
      );
      colors[dustIndex * 3] = dustColor.r;
      colors[dustIndex * 3 + 1] = dustColor.g;
      colors[dustIndex * 3 + 2] = dustColor.b;
    }

    // 填满目标数量后，继续保持资源尺寸稳定。
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aHeight', new THREE.BufferAttribute(heights, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aSparkle', new THREE.BufferAttribute(sparkles, 1));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geometry.setAttribute('aPerimeter', new THREE.BufferAttribute(perimeters, 1));

    const material = new THREE.ShaderMaterial({
      uniforms: this.particleUniforms,
      vertexShader: `
        uniform float uTime;
        uniform float uReveal;
        uniform float uPixelRatio;
        attribute vec3 aColor;
        attribute float aHeight;
        attribute float aSize;
        attribute float aPhase;
        attribute float aSparkle;
        attribute float aAlpha;
        attribute float aPerimeter;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vSparkle;

        void main() {
          // 生长由高度阈值驱动；上下边缘用平滑过渡，避免一刀切。
          float appear = smoothstep(0.0, 0.07, uReveal - aHeight);
          float converge = 1.0 - pow(1.0 - clamp((uReveal - aHeight) / 0.09, 0.0, 1.0), 3.0);

          vec3 transformed = position;
          transformed.xz *= mix(0.92, 1.0, converge);

          // 流动波：光带沿树身向上穿行，枝条同时围绕树轴轻微旋摆。
          float flowBand = 0.5 + 0.5 * sin(uTime * 1.45 - aHeight * 9.0 + aPhase * 0.62);
          flowBand = pow(flowBand, 3.0);
          float radialLength = length(position.xz);
          vec2 radialDir = vec2(0.0);
          if (radialLength > 0.001) {
            radialDir = position.xz / radialLength;
          }
          vec2 tangentDir = vec2(-radialDir.y, radialDir.x);
          float swirl = sin(uTime * 0.88 + aHeight * 6.4 + aPhase * 0.35);
          float flowReach = 0.35 + aHeight;
          float radialFlow = sin(uTime * 1.08 - aHeight * 7.6 + aPhase * 0.55);
          // 外轮廓粒子沿半径方向轻轻呼吸，让每一层树冠向外铺开。
          float outlinePulse = sin(uTime * 0.95 - aHeight * 5.2 + aPhase * 0.35);

          transformed.x += tangentDir.x * swirl * 0.12 * flowReach;
          transformed.z += tangentDir.y * swirl * 0.12 * flowReach;
          transformed.x += radialDir.x * radialFlow * 0.032 * flowReach;
          transformed.z += radialDir.y * radialFlow * 0.032 * flowReach;
          transformed.x += radialDir.x * outlinePulse * 0.042 * aPerimeter * flowReach;
          transformed.z += radialDir.y * outlinePulse * 0.042 * aPerimeter * flowReach;
          transformed.y += sin(uTime * 1.08 + aHeight * 4.0 + aPhase) * 0.01 * aPerimeter;

          // 原有风摆保留一小部分，避免整棵树像刚性旋转。
          float wind = sin(uTime * 0.66 + aPhase + position.y * 0.72) * 0.022;
          transformed.x += wind * (0.3 + aHeight);
          transformed.z += cos(uTime * 0.49 + aPhase * 1.18 + position.y * 0.48) * 0.018 * (0.3 + aHeight);
          transformed.y += sin(uTime * 1.1 + aPhase * 2.0) * 0.009
            + sin(uTime * 0.92 - aHeight * 5.5 + aPhase * 0.7) * 0.016 * flowReach;

          vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);

          // 不同粒子用不同频率呼吸，形成细密的“闪”；流动光带再叠加一层上行的亮波。
          float flowGlow = flowBand * (0.3 + aSparkle * 0.7);
          float twinkle = 0.5 + 0.5 * sin(uTime * (0.85 + aPhase * 0.42) + aPhase * 5.1);
          float sparkleWave = pow(twinkle, 5.0) * aSparkle;
          float pointSize = aSize * uPixelRatio * (106.0 / max(8.0, -mvPosition.z));
          pointSize *= (0.62 + 0.38 * appear)
            * (0.72 + 0.38 * twinkle + sparkleWave * 0.46 + flowGlow * 0.4)
            * (1.0 + aPerimeter * 0.15);
          gl_PointSize = clamp(pointSize, 0.0, 30.0);
          gl_Position = projectionMatrix * mvPosition;

          vColor = aColor * (0.7 + 0.5 * twinkle + flowGlow * 0.62 + aPerimeter * 0.08);
          vAlpha = appear * aAlpha
            * clamp(0.26 + 0.68 * twinkle + flowGlow * 0.24, 0.0, 1.0)
            * (1.0 + aPerimeter * 0.16);
          vSparkle = aSparkle;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        varying float vSparkle;

        void main() {
          vec2 centered = gl_PointCoord - vec2(0.5);
          float d = length(centered);
          if (d > 0.5) discard;

          float core = smoothstep(0.5, 0.0, d);
          // 十字星芒只在大颗闪粒上明显，细雪保持柔软圆点。
          float horizontal = smoothstep(0.075, 0.0, abs(centered.y)) * smoothstep(0.5, 0.0, abs(centered.x));
          float vertical = smoothstep(0.075, 0.0, abs(centered.x)) * smoothstep(0.5, 0.0, abs(centered.y));
          float spikes = max(horizontal, vertical) * vSparkle;
          float shape = clamp(core * 0.92 + spikes * 1.6, 0.0, 1.0);

          vec3 color = vColor * (1.0 + core * 0.55 + spikes * 1.0);
          gl_FragColor = vec4(color, vAlpha * shape);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 4;
    this.group.add(points);
    return points;
  }


  /** 未点亮区域的暗色粒子剪影；与主体共用一份 geometry，不增加粒子内存。 */
  createGhostCloud(geometry) {
    const material = new THREE.ShaderMaterial({
      uniforms: this.ghostUniforms,
      vertexShader: `
        uniform float uReveal;
        uniform float uPixelRatio;
        attribute float aHeight;
        attribute float aSize;
        attribute float aPhase;
        varying float vAlpha;
        varying float vHeight;

        void main() {
          float ghost = 1.0 - smoothstep(0.0, 0.06, uReveal - aHeight);
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * uPixelRatio * (148.0 / max(8.0, -mvPosition.z)), 0.0, 22.0);
          gl_Position = projectionMatrix * mvPosition;
          vHeight = aHeight;
          vAlpha = ghost * (0.42 + 0.16 * (0.5 + 0.5 * sin(aPhase)));
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        varying float vHeight;
        void main() {
          vec2 centered = gl_PointCoord - vec2(0.5);
          float d = length(centered);
          if (d > 0.5) discard;
          float alpha = smoothstep(0.5, 0.06, d);
          vec3 ghostColor = mix(vec3(0.008, 0.014, 0.026), vec3(0.075, 0.13, 0.19), smoothstep(0.08, 0.95, vHeight));
          gl_FragColor = vec4(ghostColor, vAlpha * alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 2;
    this.group.add(points);
    return points;
  }

  /**
   * 银白螺旋轨迹：用一条细主线和两股更淡的副线组成，不再叠成厚光带。
   * 主线上每隔一段放一颗小亮珠，粒子在路径两侧只做很轻的抖动，近看能看到细密层次。
   */
  createGarlandParticles() {
    const strands = [
      { phase: 0, yOffset: 0.012, color: 0xeaf7ff, alpha: 0.78, sizeScale: 1, sparkChance: 0.06 },
      { phase: 0.014, yOffset: -0.016, color: 0xa9e2ff, alpha: 0.28, sizeScale: 0.62, sparkChance: 0 },
      { phase: -0.014, yOffset: 0.022, color: 0xffffff, alpha: 0.24, sizeScale: 0.48, sparkChance: 0 },
    ];
    // 主轨迹更密但更细，另外两股只做轻微副线，远看是一条细亮线而不是厚光带。
    const perStrand = QUALITY.lowPower ? 700 : 1080;
    const total = strands.length * perStrand;
    const positions = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const heights = new Float32Array(total);
    const sizes = new Float32Array(total);
    const alphas = new Float32Array(total);
    const phases = new Float32Array(total);
    const sparkles = new Float32Array(total);
    const color = new THREE.Color();
    const heightRange = this.topY - this.baseY;
    let index = 0;

    strands.forEach((strand) => {
      for (let i = 0; i < perStrand; i += 1) {
        const t = i / Math.max(1, perStrand - 1);
        const y = lerp(this.baseY + 0.28, this.topY - 0.12, t) + strand.yOffset
          + (this.random() - 0.5) * 0.028;
        const angle = t * TAU * 4.15 + 0.35 + strand.phase
          + Math.sin(t * 19.0) * 0.012
          + (this.random() - 0.5) * 0.015;
        // 螺旋位于树冠内侧，外圈枝叶会越过它，形成“树包住轨迹”的层次。
        const radius = this.getRadiusAtY(y) * 0.8 + 0.04
          + Math.sin(t * 27.0) * 0.018
          + (this.random() - 0.5) * 0.024;
        positions[index * 3] = Math.cos(angle) * radius;
        positions[index * 3 + 1] = y;
        positions[index * 3 + 2] = Math.sin(angle) * radius;

        const bright = this.random();
        color.setHex(strand.color);
        color.offsetHSL(
          (this.random() - 0.5) * 0.018,
          (this.random() - 0.5) * 0.08,
          (this.random() - 0.5) * 0.1
        );
        colors[index * 3] = color.r;
        colors[index * 3 + 1] = color.g;
        colors[index * 3 + 2] = color.b;

        // 主线每隔一段放一颗中等大小的亮珠，再保留少量随机闪点；副线不抢主线。
        const isBead = strand.sparkChance > 0 && i % 29 === 0;
        const isSpark = isBead || (strand.sparkChance > 0 && bright > 1 - strand.sparkChance);
        heights[index] = clamp((y - this.baseY) / heightRange, 0, 1);
        sizes[index] = isSpark
          ? 1.5 + this.random() * 0.75
          : (0.36 + Math.pow(this.random(), 1.65) * 0.55) * strand.sizeScale;
        alphas[index] = isSpark
          ? 0.58 + this.random() * 0.27
          : strand.alpha * (0.48 + this.random() * 0.4);
        phases[index] = this.random() * TAU;
        sparkles[index] = isSpark ? 0.72 : 0;
        index += 1;
      }
    });

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aHeight', new THREE.BufferAttribute(heights, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aSparkle', new THREE.BufferAttribute(sparkles, 1));

    this.garlandUniforms = {
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uPixelRatio: { value: QUALITY.dpr },
    };

    const material = new THREE.ShaderMaterial({
      uniforms: this.garlandUniforms,
      vertexShader: `
        uniform float uTime;
        uniform float uReveal;
        uniform float uPixelRatio;
        attribute vec3 aColor;
        attribute float aHeight;
        attribute float aSize;
        attribute float aAlpha;
        attribute float aPhase;
        attribute float aSparkle;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vSparkle;

        void main() {
          float growth = smoothstep(aHeight - 0.03, aHeight + 0.015, uReveal);
          // 与树冠同向的上行光波，让银色螺旋也有清晰的流动方向。
          float flow = pow(
            0.5 + 0.5 * sin(uTime * 1.45 - aHeight * 9.0 + aPhase * 0.2),
            4.0
          );
          float twinkle = 0.5 + 0.5 * sin(uTime * (0.85 + aPhase * 0.18) + aPhase * 4.2);
          vec3 transformed = position;
          transformed.x += sin(uTime * 0.68 + aPhase) * 0.007;
          transformed.y += cos(uTime * 0.57 + aPhase * 1.3) * 0.006;
          transformed.z += cos(uTime * 0.51 + aPhase) * 0.007;

          vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
          gl_PointSize = aSize * uPixelRatio * (112.0 / max(8.0, -mvPosition.z))
            * growth * (0.7 + 0.4 * twinkle + flow * 0.26);
          gl_Position = projectionMatrix * mvPosition;
          vColor = aColor * (1.0 + flow * 0.45);
          vAlpha = growth * aAlpha
            * clamp(0.4 + 0.6 * twinkle + flow * 0.12, 0.0, 1.0);
          vSparkle = aSparkle;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        varying float vSparkle;

        void main() {
          vec2 centered = gl_PointCoord - vec2(0.5);
          float d = length(centered);
          if (d > 0.5) discard;
          float halo = smoothstep(0.5, 0.03, d);
          float core = smoothstep(0.16, 0.0, d);
          float horizontal = smoothstep(0.07, 0.0, abs(centered.y)) * smoothstep(0.5, 0.0, abs(centered.x));
          float vertical = smoothstep(0.07, 0.0, abs(centered.x)) * smoothstep(0.5, 0.0, abs(centered.y));
          float spikes = max(horizontal, vertical) * vSparkle;
          vec3 color = vColor * (0.95 + core * 1.1 + spikes * 1.0);
          gl_FragColor = vec4(color, vAlpha * (halo * 0.8 + spikes * 0.5));
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 5;
    this.group.add(points);
    return points;
  }

  /**
   * 粒子挂饰球：每颗球由 28 颗粒子围成球面，中心再放一颗亮核。
   * 远看是一颗发光的彩色球，近看能看出它是由许多小粒子聚在一起的。
   */
  createOrnamentBalls(ballCount, particlesPerBall) {
    const total = ballCount * particlesPerBall;
    const positions = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const heights = new Float32Array(total);
    const sizes = new Float32Array(total);
    const phases = new Float32Array(total);
    const palette = [
      [0xff4d6d, 0xffb3c6],
      [0xff8a3d, 0xffd166],
      [0x3ddc97, 0xb8f2d0],
      [0x4cc9f0, 0xb8f2ff],
      [0x5e8bff, 0xa06bff],
      [0xff6fd8, 0xffc2f0],
      [0xffd166, 0xfff3c4],
      [0x9b5cff, 0x5e8bff],
      [0xff7e66, 0xffd3a0],
      [0x7bf1a8, 0x4cc9f0],
      [0xffa1c8, 0xffe7b0],
      [0x6ee7ff, 0xffffff],
    ];
    const heightRange = this.topY - this.baseY;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const primary = new THREE.Color();
    const secondary = new THREE.Color();
    const color = new THREE.Color();
    const white = new THREE.Color(0xfff7e8);
    let index = 0;

    for (let ball = 0; ball < ballCount; ball += 1) {
      const t = 0.06 + (ball / Math.max(1, ballCount - 1)) * 0.88;
      const anchorY = this.baseY + 0.42 + t * (heightRange - 0.72);
      const angle = t * TAU * 3.55 + 0.5 + (ball % 3) * 0.17 + (this.random() - 0.5) * 0.18;
      const radius = this.getRadiusAtY(anchorY) + 0.12 + this.random() * 0.05;
      const centerX = Math.cos(angle) * radius;
      const centerZ = Math.sin(angle) * radius;
      const centerY = anchorY - 0.1 - this.random() * 0.12;
      const ballRadius = (0.16 + this.random() * 0.08) * (1.1 - t * 0.2);
      const pair = palette[ball % palette.length];
      primary.setHex(pair[0]);
      secondary.setHex(pair[1]);
      primary.offsetHSL((this.random() - 0.5) * 0.02, 0, 0);
      secondary.offsetHSL((this.random() - 0.5) * 0.02, 0, 0);
      const normalizedY = clamp((centerY - this.baseY) / heightRange, 0, 1);

      for (let p = 0; p < particlesPerBall; p += 1) {
        if (p === 0) {
          // 球心亮核：让整颗粒子球有明确的中心光。
          positions[index * 3] = centerX;
          positions[index * 3 + 1] = centerY;
          positions[index * 3 + 2] = centerZ;
          color.copy(primary).lerp(white, 0.55);
          sizes[index] = 1.8 + this.random() * 0.8;
        } else {
          // 斐波那契球面分布，围出真正的球形轮廓。
          const sy = 1 - (2 * (p - 0.5)) / (particlesPerBall - 1);
          const ring = Math.sqrt(Math.max(0, 1 - sy * sy));
          const theta = p * goldenAngle + ball * 1.63;
          const shell = ballRadius * (0.86 + this.random() * 0.24);
          positions[index * 3] = centerX + Math.cos(theta) * ring * shell;
          positions[index * 3 + 1] = centerY + sy * shell * 0.92;
          positions[index * 3 + 2] = centerZ + Math.sin(theta) * ring * shell;
          const mix = smoothstep(-0.8, 0.9, sy) * 0.55 + this.random() * 0.35;
          color.copy(primary).lerp(secondary, mix);
          if (this.random() < 0.12) color.lerp(white, 0.55);
          sizes[index] = 0.9 + this.random() * 0.95;
        }
        colors[index * 3] = color.r;
        colors[index * 3 + 1] = color.g;
        colors[index * 3 + 2] = color.b;
        heights[index] = normalizedY;
        phases[index] = this.random() * TAU;
        index += 1;
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aHeight', new THREE.BufferAttribute(heights, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.ornamentBallUniforms = {
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uPixelRatio: { value: QUALITY.dpr },
    };

    const material = new THREE.ShaderMaterial({
      uniforms: this.ornamentBallUniforms,
      vertexShader: `
        uniform float uTime;
        uniform float uReveal;
        uniform float uPixelRatio;
        attribute vec3 aColor;
        attribute float aHeight;
        attribute float aSize;
        attribute float aPhase;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          float growth = smoothstep(aHeight - 0.04, aHeight + 0.025, uReveal);
          float twinkle = 0.55 + 0.45 * sin(uTime * (1.05 + aPhase * 0.08) + aPhase * 3.7);
          vec3 transformed = position;
          // 极小幅度地围绕球心晃动，让粒子球有呼吸，但轮廓仍是球形。
          transformed.x += sin(uTime * 0.72 + aPhase) * 0.009;
          transformed.y += cos(uTime * 0.64 + aPhase * 1.4) * 0.009;
          transformed.z += cos(uTime * 0.56 + aPhase) * 0.009;

          vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
          gl_PointSize = aSize * uPixelRatio * (104.0 / max(8.0, -mvPosition.z)) * growth * (0.82 + 0.32 * twinkle);
          gl_Position = projectionMatrix * mvPosition;
          vColor = aColor;
          vAlpha = growth * (0.36 + 0.54 * twinkle);
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec2 centered = gl_PointCoord - vec2(0.5);
          float d = length(centered);
          if (d > 0.5) discard;
          float halo = pow(smoothstep(0.44, 0.04, d), 2.4);
          float core = smoothstep(0.16, 0.0, d);
          vec3 color = vColor * (0.95 + core * 1.5);
          gl_FragColor = vec4(color, vAlpha * halo);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 8;
    this.group.add(points);
    return points;
  }

  createLightPoints(count) {
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const heights = new Float32Array(count);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const color = new THREE.Color();

    for (let i = 0; i < count; i += 1) {
      const normalized = Math.pow(i / Math.max(1, count - 1), 0.95);
      const y = this.baseY + normalized * (this.topY - this.baseY - 0.2);
      const angle = normalized * TAU * 8.2 + Math.sin(normalized * 23) * 0.24;
      const radius = this.getRadiusAtY(y) * 1.035 + 0.09;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = y + Math.sin(normalized * 41) * 0.05;
      positions[i * 3 + 2] = Math.sin(angle) * radius;

      color.setHex(WARM_LIGHT_COLORS[i % WARM_LIGHT_COLORS.length]);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;

      heights[i] = normalized;
      sizes[i] = randomBetween(0.7, 2.25, this.random);
      phases[i] = this.random() * TAU;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aHeight', new THREE.BufferAttribute(heights, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.lightUniforms = {
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uPixelRatio: { value: QUALITY.dpr },
    };

    const material = new THREE.ShaderMaterial({
      uniforms: this.lightUniforms,
      vertexShader: `
        uniform float uTime;
        uniform float uReveal;
        uniform float uPixelRatio;
        attribute vec3 aColor;
        attribute float aHeight;
        attribute float aSize;
        attribute float aPhase;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          float growth = smoothstep(aHeight - 0.035, aHeight + 0.02, uReveal);
          float twinkle = 0.55 + 0.45 * sin(uTime * (1.2 + aPhase * 0.12) + aPhase * 2.7);
          vec3 transformed = position;
          transformed.x += sin(uTime * 1.1 + aPhase) * 0.009;
          transformed.z += cos(uTime * 0.84 + aPhase) * 0.009;

          vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
          gl_PointSize = aSize * uPixelRatio * (92.0 / max(8.0, -mvPosition.z)) * growth * (0.7 + 0.45 * twinkle);
          gl_Position = projectionMatrix * mvPosition;
          vColor = aColor;
          vAlpha = growth * (0.22 + 0.7 * twinkle);
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec2 centered = gl_PointCoord - vec2(0.5);
          float d = length(centered);
          if (d > 0.5) discard;
          float core = smoothstep(0.16, 0.0, d);
          float glow = smoothstep(0.5, 0.04, d);
          vec3 color = vColor * (1.0 + core * 2.2);
          gl_FragColor = vec4(color, vAlpha * glow);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 7;
    this.group.add(points);
    return points;
  }

  createTopStar() {
    const group = new THREE.Group();
    group.position.y = this.topY + 0.83;

    const shape = new THREE.Shape();
    const outerRadius = 0.52;
    const innerRadius = 0.215;
    for (let i = 0; i < 10; i += 1) {
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const radius = i % 2 === 0 ? outerRadius : innerRadius;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();

    const starGeometry = new THREE.ExtrudeGeometry(shape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.05,
      bevelThickness: 0.045,
      steps: 1,
    });
    starGeometry.center();
    const starMaterial = new THREE.MeshStandardMaterial({
      color: 0xfff6d7,
      emissive: 0xffcb70,
      emissiveIntensity: 1.45,
      metalness: 0.45,
      roughness: 0.24,
    });
    const starMesh = new THREE.Mesh(starGeometry, starMaterial);
    starMesh.renderOrder = 10;
    group.add(starMesh);

    const flareMaterial = new THREE.SpriteMaterial({
      map: this.starFlareTexture,
      color: 0xffd47c,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const flare = new THREE.Sprite(flareMaterial);
    flare.scale.set(3.6, 3.6, 1);
    flare.renderOrder = 10;
    group.add(flare);

    const flareMaterialTwo = flareMaterial.clone();
    flareMaterialTwo.opacity = 0.18;
    flareMaterialTwo.color.setHex(0xffefbb);
    const flareTwo = new THREE.Sprite(flareMaterialTwo);
    flareTwo.scale.set(2.4, 7.0, 1);
    flareTwo.material.rotation = Math.PI / 4;
    flareTwo.renderOrder = 10;
    group.add(flareTwo);

    this.starMesh = starMesh;
    this.starFlare = flare;
    this.starFlareTwo = flareTwo;
    this.starBaseScale = 0;
    group.visible = false;
    this.group.add(group);
    return group;
  }

  setPixelRatio(pixelRatio) {
    this.particleUniforms.uPixelRatio.value = pixelRatio;
    this.ghostUniforms.uPixelRatio.value = pixelRatio;
    this.lightUniforms.uPixelRatio.value = pixelRatio;
    if (this.garlandUniforms) this.garlandUniforms.uPixelRatio.value = pixelRatio;
    if (this.ornamentBallUniforms) this.ornamentBallUniforms.uPixelRatio.value = pixelRatio;
  }

  reduce(ratio = 0.6) {
    this.needles.geometry.setDrawRange(0, Math.floor(this.particleCount * ratio));
    this.lightPoints.geometry.setDrawRange(0, Math.floor(this.quality.treeLightCount * ratio));
  }

  setReveal(value) {
    this.reveal = clamp(value, 0, 1);
    this.particleUniforms.uReveal.value = this.reveal;
    this.ghostUniforms.uReveal.value = this.reveal;
    if (this.lightUniforms) this.lightUniforms.uReveal.value = this.reveal;
    if (this.ornamentBallUniforms) this.ornamentBallUniforms.uReveal.value = this.reveal;

    if (this.garlandUniforms) this.garlandUniforms.uReveal.value = this.reveal;

    if (this.starGroup) {
      const starVisibility = smoothstep(0.88, 0.995, this.reveal);
      this.starBaseScale = starVisibility;
      this.starGroup.visible = starVisibility > 0.001;
      this.starGroup.scale.setScalar(Math.max(0.001, starVisibility));
    }
  }

  update(dt, time) {
    this.particleUniforms.uTime.value = time;
    this.lightUniforms.uTime.value = time;
    if (this.ornamentBallUniforms) this.ornamentBallUniforms.uTime.value = time;

    if (this.starGroup.visible) {
      this.starMesh.rotation.y += dt * 0.38;
      this.starMesh.rotation.z = Math.sin(time * 0.8) * 0.06;
      const pulse = 1 + Math.sin(time * 2.2) * 0.045;
      this.starGroup.scale.setScalar(Math.max(0.001, this.starBaseScale * pulse));
      this.starFlare.material.rotation += dt * 0.08;
      this.starFlareTwo.material.rotation -= dt * 0.13;
      this.starFlare.material.opacity = 0.68 + Math.sin(time * 1.8) * 0.14;
      this.starFlareTwo.material.opacity = 0.34 + Math.sin(time * 1.3 + 1.2) * 0.1;
    }

    if (this.garlandUniforms) this.garlandUniforms.uTime.value = time;
  }
}


class GlowTrail {
  constructor(scene, count, lifetime = 2.0) {
    this.scene = scene;
    this.count = count;
    this.lifetime = lifetime;
    this.cursor = 0;

    this.positions = new Float32Array(count * 3);
    this.lives = new Float32Array(count);
    this.colors = new Float32Array(count * 3);
    this.sizes = new Float32Array(count);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('aLife', new THREE.BufferAttribute(this.lives, 1));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: QUALITY.dpr },
      },
      vertexShader: `
        uniform float uPixelRatio;
        attribute float aLife;
        attribute vec3 aColor;
        attribute float aSize;
        varying float vLife;
        varying vec3 vColor;

        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixelRatio * (118.0 / max(7.0, -mvPosition.z)) * (0.3 + aLife * 0.7);
          gl_Position = projectionMatrix * mvPosition;
          vLife = aLife;
          vColor = aColor;
        }
      `,
      fragmentShader: `
        varying float vLife;
        varying vec3 vColor;
        void main() {
          vec2 centered = gl_PointCoord - vec2(0.5);
          float d = length(centered);
          if (d > 0.5) discard;
          float halo = smoothstep(0.5, 0.03, d);
          float core = smoothstep(0.17, 0.0, d);
          gl_FragColor = vec4(vColor * (1.0 + core * 1.5), vLife * halo);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    scene.add(this.points);
  }

  setPixelRatio(pixelRatio) {
    this.material.uniforms.uPixelRatio.value = pixelRatio;
  }

  emit(position, color, size = 3) {
    const index = this.cursor;
    this.positions[index * 3] = position.x;
    this.positions[index * 3 + 1] = position.y;
    this.positions[index * 3 + 2] = position.z;

    const threeColor = color instanceof THREE.Color ? color : new THREE.Color(color);
    this.colors[index * 3] = threeColor.r;
    this.colors[index * 3 + 1] = threeColor.g;
    this.colors[index * 3 + 2] = threeColor.b;
    this.sizes[index] = size;
    this.lives[index] = 1;

    this.cursor = (this.cursor + 1) % this.count;
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.aColor.needsUpdate = true;
    this.points.geometry.attributes.aSize.needsUpdate = true;
    this.points.geometry.attributes.aLife.needsUpdate = true;
  }

  update(dt) {
    const decay = dt / this.lifetime;
    for (let i = 0; i < this.count; i += 1) {
      if (this.lives[i] > 0) {
        this.lives[i] = Math.max(0, this.lives[i] - decay);
      }
    }
    this.points.geometry.attributes.aLife.needsUpdate = true;
  }

  reset() {
    this.lives.fill(0);
    this.positions.fill(0);
    this.points.geometry.attributes.aLife.needsUpdate = true;
    this.points.geometry.attributes.position.needsUpdate = true;
    this.cursor = 0;
  }

  dispose() {
    this.scene.remove(this.points);
    this.points.geometry.dispose();
    this.material.dispose();
  }
}

/* =========================================================================
 * 6. 3D 圣诞礼盒：开场点击、开盖动画与闪光粒子
 * ========================================================================= */

class GiftSparkles {
  constructor(parent, count = 240) {
    this.count = count;
    this.age = 0;
    this.active = false;
    this.positions = new Float32Array(count * 3);
    this.colors = new Float32Array(count * 3);
    this.velocities = new Float32Array(count * 3);
    this.color = new THREE.Color();

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.material = new THREE.PointsMaterial({
      map: createStarFlareTexture(),
      size: 0.12,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      sizeAttenuation: true,
      toneMapped: false,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.renderOrder = 8;
    parent.add(this.points);
  }

  burst(originY) {
    this.age = 0;
    this.active = true;
    this.points.visible = true;
    this.material.opacity = 1;

    for (let i = 0; i < this.count; i += 1) {
      const offset = i * 3;
      const angle = Math.random() * TAU;
      const radius = Math.random() * 0.72;
      this.positions[offset] = Math.cos(angle) * radius;
      this.positions[offset + 1] = originY + Math.random() * 0.4;
      this.positions[offset + 2] = Math.sin(angle) * radius * 0.82;

      const speed = 0.75 + Math.random() * 2.3;
      this.velocities[offset] = Math.cos(angle) * speed;
      this.velocities[offset + 1] = 1.3 + Math.random() * 2.9;
      this.velocities[offset + 2] = Math.sin(angle) * speed;

      const roll = Math.random();
      if (roll < 0.5) this.color.setHex(0xffe3a0);
      else if (roll < 0.76) this.color.setHex(0xfff8dd);
      else if (roll < 0.9) this.color.setHex(0xffa7c4);
      else this.color.setHex(0xa8e4ff);
      this.colors[offset] = this.color.r;
      this.colors[offset + 1] = this.color.g;
      this.colors[offset + 2] = this.color.b;
    }

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
  }

  reset() {
    this.active = false;
    this.points.visible = false;
  }

  update(dt) {
    if (!this.active) return;
    this.age += dt;
    for (let i = 0; i < this.count; i += 1) {
      const offset = i * 3;
      this.positions[offset] += this.velocities[offset] * dt;
      this.positions[offset + 1] += this.velocities[offset + 1] * dt;
      this.positions[offset + 2] += this.velocities[offset + 2] * dt;
      this.velocities[offset] *= 0.992;
      this.velocities[offset + 1] -= 2.6 * dt;
      this.velocities[offset + 2] *= 0.992;
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.material.opacity = clamp(1 - this.age / 1.8, 0, 1);
    if (this.age > 1.8) this.reset();
  }
}

class GiftBox3D {
  constructor(scene, mobile = false) {
    this.scene = scene;
    this.mobile = mobile;
    this.baseY = 0.34;
    this.group = new THREE.Group();
    this.group.position.set(0, this.baseY, 5.0);
    this.group.rotation.y = -0.24;
    this.baseRotation = this.group.rotation.y;
    this.scene.add(this.group);

    // 正方形礼盒：正面宽度和整体高度接近，侧面进深与宽度一致。
    this.bodyWidth = 2.0;
    this.bodyHeight = 1.72;
    this.bodyDepth = 2.0;
    this.opened = false;
    this.openElapsed = 0;
    this.burstDone = false;
    this.pickMeshes = [];
    this.baseScale = 1;
    this.fadeApplied = false;
    this.modelHidden = false;
    this.fabricTexture = createFabricTexture();
    this.fabricTexture.repeat.set(3, 2);
    this.starTexture = createStarFlareTexture();
    this.starDecor = [];
    this.orbitPivots = [];

    this.redMaterial = new THREE.MeshStandardMaterial({
      color: 0x8f1d36,
      roughness: 0.66,
      metalness: 0.12,
      emissive: 0x2c0712,
      emissiveIntensity: 0.55,
      bumpMap: this.fabricTexture,
      bumpScale: 0.012,
    });
    this.deepRedMaterial = new THREE.MeshStandardMaterial({
      color: 0x3e0a18,
      roughness: 0.52,
      metalness: 0.18,
      emissive: 0x1d040b,
      emissiveIntensity: 0.4,
    });
    this.goldMaterial = new THREE.MeshStandardMaterial({
      color: 0xffd68d,
      roughness: 0.44,
      metalness: 0.52,
      emissive: 0x6b3d0d,
      emissiveIntensity: 0.5,
      bumpMap: this.fabricTexture,
      bumpScale: 0.005,
    });
    this.interiorMaterial = new THREE.MeshStandardMaterial({
      color: 0x17040b,
      roughness: 0.75,
      metalness: 0.08,
      emissive: 0x300912,
      emissiveIntensity: 0.7,
    });
    // 蝴蝶结改成柔和的奶油白缎面，不再使用黄色织带，和盒内衬形成同一套配色。
    // 缎带用带 sheen 的物理材质，边缘会有一层柔和的织物反光，而不是塑料片。
    this.bowMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xf5dfbb,
      roughness: 0.52,
      metalness: 0.08,
      emissive: 0x3a2410,
      emissiveIntensity: 0.2,
      sheen: 0.6,
      sheenColor: 0xffe6c0,
      sheenRoughness: 0.55,
      bumpMap: this.fabricTexture,
      bumpScale: 0.012,
    });
    // 蝴蝶结的结心和飘带用略深一档的香槟色，制造层次而不是一整块白。
    this.bowShadeMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xd8b27a,
      roughness: 0.6,
      metalness: 0.06,
      emissive: 0x2c1a08,
      emissiveIntensity: 0.18,
      sheen: 0.45,
      sheenColor: 0xffd7a2,
      sheenRoughness: 0.6,
      bumpMap: this.fabricTexture,
      bumpScale: 0.012,
    });
    // 盒盖内侧的浅香槟色内衬，开盖时能看见一层细腻的里布。
    this.creamMaterial = new THREE.MeshStandardMaterial({
      color: 0xf3ddb9,
      roughness: 0.56,
      metalness: 0.05,
      emissive: 0x3a2714,
      emissiveIntensity: 0.24,
      bumpMap: this.fabricTexture,
      bumpScale: 0.008,
    });
    // 正面星星徽记用偏暖白的微发光材质，代替原来的黄色装饰带。
    this.starLightMaterial = new THREE.MeshStandardMaterial({
      color: 0xfff2ca,
      roughness: 0.34,
      metalness: 0.24,
      emissive: 0xffb45e,
      emissiveIntensity: 1.25,
    });
    this.giftMaterials = [
      this.redMaterial,
      this.deepRedMaterial,
      this.goldMaterial,
      this.interiorMaterial,
      this.bowMaterial,
      this.bowShadeMaterial,
      this.creamMaterial,
      this.starLightMaterial,
    ];

    this.build();
    this.sparkles = new GiftSparkles(this.group, 240);
    this.setViewport(mobile);
  }

  addMesh(mesh, parent = this.group) {
    parent.add(mesh);
    this.pickMeshes.push(mesh);
    return mesh;
  }

  addStrip(width, height, depth, x, y, z, parent = this.group, material = this.bowMaterial) {
    // 细缎带保留圆角截面，尺寸克制，不再用厚方块贴条。
    const radius = Math.min(width, height, depth) * 0.3;
    const geometry = new RoundedBoxGeometry(width, height, depth, 2, Math.max(0.002, radius));
    const strip = new THREE.Mesh(geometry, material);
    strip.position.set(x, y, z);
    return this.addMesh(strip, parent);
  }

  addStarDecor(parent, placements, phase, size) {
    const count = placements.length;
    if (!count) return null;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const color = new THREE.Color();

    placements.forEach((item, index) => {
      positions[index * 3] = item[0];
      positions[index * 3 + 1] = item[1];
      positions[index * 3 + 2] = item[2];
      color.setHex(item[3]);
      colors[index * 3] = color.r;
      colors[index * 3 + 1] = color.g;
      colors[index * 3 + 2] = color.b;
    });

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const material = new THREE.PointsMaterial({
      map: this.starTexture,
      size,
      vertexColors: true,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      toneMapped: false,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 6;
    parent.add(points);

    this.starDecor.push({ points, material, baseSize: size, phase });
    return points;
  }

  updateStarDecor(time, alpha = 1) {
    this.starDecor.forEach((decor) => {
      const wave = 0.5 + 0.5 * Math.sin(time * 2.1 + decor.phase);
      decor.material.opacity = (0.32 + wave * 0.58) * alpha;
      decor.material.size = decor.baseSize * (0.86 + wave * 0.28);
    });
  }

  updateOrbitStars(time) {
    this.orbitPivots.forEach((orbit) => {
      orbit.pivot.rotation.y = orbit.phase + time * orbit.speed;
      orbit.pivot.rotation.z = Math.sin(time * 0.35 + orbit.phase) * 0.12;
      orbit.pivot.position.y = orbit.baseY + Math.sin(time * 0.55 + orbit.phase) * 0.14;
    });
  }

  build() {
    const w = this.bodyWidth;
    const h = this.bodyHeight;
    const d = this.bodyDepth;

    // 圆角盒体，红色缎面配合金色高光，不再是扁平的 DOM 色块。
    const body = new THREE.Mesh(
      new RoundedBoxGeometry(w, h, d, 4, 0.12),
      this.redMaterial
    );
    body.position.y = h / 2;
    this.addMesh(body);

    // 盒内深色开口与柔软的奶油色里布，开盖后能看到盒中的衬里和暖光。
    const cavity = new THREE.Mesh(
      new RoundedBoxGeometry(w * 0.78, 0.07, d * 0.72, 2, 0.02),
      this.interiorMaterial
    );
    cavity.position.y = h + 0.035;
    this.addMesh(cavity);

    const innerBed = new THREE.Mesh(
      new RoundedBoxGeometry(w * 0.68, 0.035, d * 0.62, 2, 0.014),
      this.creamMaterial
    );
    innerBed.position.set(0, h + 0.078, 0);
    this.addMesh(innerBed);

    // 细缎带：宽度和厚度都刻意收窄，只在红色盒面上留一条轻盈的奶油色十字。
    const bandY = h * 0.58;
    const frontZ = d / 2 + 0.018;
    const backZ = -d / 2 - 0.018;
    const sideX = w / 2 + 0.018;
    this.addStrip(0.13, h - 0.02, 0.026, 0, h / 2, frontZ);
    this.addStrip(0.13, h - 0.02, 0.026, 0, h / 2, backZ);
    this.addStrip(w + 0.03, 0.1, 0.026, 0, bandY, frontZ);
    this.addStrip(w + 0.03, 0.1, 0.026, 0, bandY, backZ);
    this.addStrip(0.026, h - 0.02, 0.13, sideX, h / 2, 0);
    this.addStrip(0.026, h - 0.02, 0.13, -sideX, h / 2, 0);
    this.addStrip(0.026, 0.1, d + 0.03, sideX, bandY, 0);
    this.addStrip(0.026, 0.1, d + 0.03, -sideX, bandY, 0);

    // 盒盖以后侧为轴，点击后抬起。
    this.lidPivot = new THREE.Group();
    this.lidPivot.position.set(0, h, -d / 2);
    this.group.add(this.lidPivot);
    const lid = new THREE.Mesh(
      new RoundedBoxGeometry(w + 0.16, 0.3, d + 0.16, 4, 0.09),
      this.redMaterial
    );
    lid.position.set(0, 0.15, d / 2);
    this.addMesh(lid, this.lidPivot);

    // 盒盖内侧的奶油色里布：开盖后才露出来，让盒子内部不只是一块黑面。
    const lidLining = new THREE.Mesh(
      new RoundedBoxGeometry(w * 0.8, 0.035, d * 0.8, 2, 0.012),
      this.creamMaterial
    );
    lidLining.position.set(0, -0.015, d / 2);
    this.addMesh(lidLining, this.lidPivot);

    // 盒盖上的缎带与盒身对齐，同样保持细窄。
    const lidSideX = (w + 0.16) / 2;
    this.addStrip(w + 0.14, 0.29, 0.026, 0, 0.15, d + 0.08, this.lidPivot);
    this.addStrip(w + 0.14, 0.29, 0.026, 0, 0.15, -0.08, this.lidPivot);
    this.addStrip(0.026, 0.29, d + 0.14, lidSideX, 0.15, d / 2, this.lidPivot);
    this.addStrip(0.026, 0.29, d + 0.14, -lidSideX, 0.15, d / 2, this.lidPivot);
    this.addStrip(0.13, 0.022, d + 0.18, 0, 0.305, d / 2, this.lidPivot);

    // 缎带蝴蝶结：用带孔、带倒角的挤出缎带环，代替单薄的圆环。
    const makeLoopGeometry = (mirror) => {
      const m = mirror ? -1 : 1;
      const shape = new THREE.Shape();
      shape.moveTo(0, 0.02);
      shape.bezierCurveTo(m * 0.1, 0.26, m * 0.36, 0.4, m * 0.54, 0.26);
      shape.bezierCurveTo(m * 0.7, 0.12, m * 0.66, -0.16, m * 0.44, -0.24);
      shape.bezierCurveTo(m * 0.24, -0.31, m * 0.06, -0.18, 0, 0.02);
      shape.closePath();

      const hole = new THREE.Path();
      hole.absellipse(m * 0.34, 0.015, 0.148, 0.088, 0, TAU, m < 0);
      shape.holes.push(hole);

      return new THREE.ExtrudeGeometry(shape, {
        depth: 0.062,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.02,
        bevelSegments: 3,
        curveSegments: 20,
        steps: 1,
      });
    };

    // 蝴蝶结整体抬高到盒盖上方，缎带环正面朝前，两片形状保持对称。
    const leftLoopGeometry = makeLoopGeometry(true);
    const rightLoopGeometry = makeLoopGeometry(false);

    // 深一档的衬底比浅色缎带略大，在孔沿和外缘露出一圈细腻的阴影，
    // 远看不会只是一块平整的奶油色塑料片。
    const leftUnder = new THREE.Mesh(leftLoopGeometry, this.bowShadeMaterial);
    leftUnder.position.set(-0.025, 0.49, d / 2 - 0.05);
    leftUnder.scale.set(1.075, 0.68, 1);
    leftUnder.rotation.set(-0.28, 0, -0.12);
    this.addMesh(leftUnder, this.lidPivot);

    const rightUnder = new THREE.Mesh(rightLoopGeometry, this.bowShadeMaterial);
    rightUnder.position.set(0.025, 0.49, d / 2 - 0.05);
    rightUnder.scale.set(1.075, 0.68, 1);
    rightUnder.rotation.set(-0.28, 0, 0.12);
    this.addMesh(rightUnder, this.lidPivot);

    const leftLoop = new THREE.Mesh(leftLoopGeometry, this.bowMaterial);
    leftLoop.position.set(-0.025, 0.5, d / 2 - 0.02);
    leftLoop.scale.set(1.06, 0.66, 1);
    leftLoop.rotation.set(-0.28, 0, -0.12);
    this.addMesh(leftLoop, this.lidPivot);

    const rightLoop = new THREE.Mesh(rightLoopGeometry, this.bowMaterial);
    rightLoop.position.set(0.025, 0.5, d / 2 - 0.02);
    rightLoop.scale.set(1.06, 0.66, 1);
    rightLoop.rotation.set(-0.28, 0, 0.12);
    this.addMesh(rightLoop, this.lidPivot);

    // 中心结：完整的奶油色结心露出在两侧缎带环前方，再用一条细束带收腰。
    const knot = new THREE.Mesh(
      new RoundedBoxGeometry(0.24, 0.19, 0.17, 3, 0.055),
      this.bowMaterial
    );
    knot.position.set(0, 0.535, d / 2 + 0.13);
    knot.rotation.z = 0.18;
    this.addMesh(knot, this.lidPivot);

    const knotBand = new THREE.Mesh(
      new RoundedBoxGeometry(0.24, 0.045, 0.07, 2, 0.016),
      this.bowShadeMaterial
    );
    knotBand.position.set(0, 0.535, d / 2 + 0.22);
    knotBand.rotation.z = 0.18;
    this.addMesh(knotBand, this.lidPivot);

    // 两条燕尾缎带从盖沿垂下，底端剪出 V 形缺口；左右形状互为镜像。
    const makeTailGeometry = (mirror) => {
      const m = mirror ? -1 : 1;
      const shape = new THREE.Shape();
      shape.moveTo(m * -0.07, 0.22);
      shape.lineTo(m * 0.11, 0.22);
      shape.bezierCurveTo(m * 0.17, 0.04, m * 0.16, -0.08, m * 0.21, -0.24);
      shape.lineTo(m * 0.075, -0.15);
      shape.lineTo(m * 0.02, -0.28);
      shape.lineTo(m * -0.055, -0.16);
      shape.lineTo(m * -0.13, -0.25);
      shape.bezierCurveTo(m * -0.085, -0.08, m * -0.085, 0.06, m * -0.07, 0.22);
      shape.closePath();
      return new THREE.ExtrudeGeometry(shape, {
        depth: 0.045,
        bevelEnabled: true,
        bevelThickness: 0.011,
        bevelSize: 0.011,
        bevelSegments: 2,
        curveSegments: 12,
      });
    };

    const leftTail = new THREE.Mesh(makeTailGeometry(true), this.bowShadeMaterial);
    leftTail.position.set(-0.27, 0.12, d + 0.115);
    leftTail.scale.setScalar(0.82);
    leftTail.rotation.set(-0.05, 0.04, 0.16);
    this.addMesh(leftTail, this.lidPivot);

    const rightTail = new THREE.Mesh(makeTailGeometry(false), this.bowShadeMaterial);
    rightTail.position.set(0.27, 0.12, d + 0.115);
    rightTail.scale.setScalar(0.82);
    rightTail.rotation.set(-0.05, -0.04, -0.16);
    this.addMesh(rightTail, this.lidPivot);

    // 正面的发光星星徽记：不再使用金色装饰带，改为一颗会呼吸的暖白星。
    const emblemShape = new THREE.Shape();
    for (let i = 0; i < 10; i += 1) {
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const radius = i % 2 === 0 ? 0.16 : 0.066;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (i === 0) emblemShape.moveTo(x, y);
      else emblemShape.lineTo(x, y);
    }
    emblemShape.closePath();
    const emblemGeometry = new THREE.ExtrudeGeometry(emblemShape, {
      depth: 0.035,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2,
    });
    emblemGeometry.center();
    const emblem = new THREE.Mesh(emblemGeometry, this.starLightMaterial);
    emblem.position.set(0, bandY, d / 2 + 0.065);
    emblem.scale.setScalar(1.15);
    this.addMesh(emblem);

    this.emblemGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.starTexture,
      color: 0xffd28a,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }));
    this.emblemGlow.position.set(0, bandY, d / 2 + 0.14);
    this.emblemGlow.scale.set(0.9, 0.9, 1);
    this.group.add(this.emblemGlow);

    // 发光星星粒子：贴在盒面、盒盖和正面徽记周围，替代黄色装饰带。
    const random = seededRandom(20261226);
    const starColors = [0xffe6a8, 0xfff7df, 0xffc0d8, 0xb9ecff];
    const pickStarColor = () => starColors[Math.floor(random() * starColors.length)];

    const frontStars = [];
    for (let i = 0; i < 24; i += 1) {
      frontStars.push([
        (random() - 0.5) * w * 0.82,
        0.22 + random() * (h - 0.38),
        d / 2 + 0.055,
        pickStarColor(),
      ]);
    }
    for (let i = 0; i < 14; i += 1) {
      const side = random() < 0.5 ? -1 : 1;
      frontStars.push([
        side * (w / 2 + 0.055),
        0.24 + random() * (h - 0.45),
        (random() - 0.5) * d * 0.78,
        pickStarColor(),
      ]);
    }

    const lidStars = [];
    for (let i = 0; i < 14; i += 1) {
      lidStars.push([
        (random() - 0.5) * w * 0.8,
        0.32,
        d / 2 + (random() - 0.5) * d * 0.76,
        pickStarColor(),
      ]);
    }
    for (let i = 0; i < 8; i += 1) {
      lidStars.push([
        (random() - 0.5) * w * 0.78,
        0.06 + random() * 0.22,
        d + 0.115,
        pickStarColor(),
      ]);
    }

    // 几颗稍大的“主角星”围在正面徽记周围，避免小粒子远看只剩噪点。
    const heroStars = [
      [-w * 0.32, h * 0.72, d / 2 + 0.06, 0xffe6a8],
      [w * 0.32, h * 0.72, d / 2 + 0.06, 0xfff7df],
      [-w * 0.28, h * 0.28, d / 2 + 0.06, 0xffc0d8],
      [w * 0.28, h * 0.28, d / 2 + 0.06, 0xb9ecff],
      [0, h * 0.96, d / 2 + 0.06, 0xffe6a8],
      [0, h * 0.16, d / 2 + 0.06, 0xfff7df],
    ];

    this.addStarDecor(this.group, frontStars, 0.3, 0.16);
    this.addStarDecor(this.lidPivot, lidStars, 2.6, 0.15);
    this.addStarDecor(this.group, heroStars, 0.8, 0.23);

    // 两层反向环绕礼盒的星尘：近处一层稍快，远处一层更稀疏，
    // 让粒子像在盒子周围流动，而不是贴在表面不动。
    const addOrbitRing = (count, radiusMin, radiusMax, size, phase, speed) => {
      const pivot = new THREE.Group();
      const baseY = h * 0.55;
      pivot.position.y = baseY;
      this.group.add(pivot);

      const items = [];
      for (let i = 0; i < count; i += 1) {
        const angle = random() * TAU;
        const radius = radiusMin + random() * (radiusMax - radiusMin);
        items.push([
          Math.cos(angle) * radius,
          (random() - 0.5) * 1.9,
          Math.sin(angle) * radius,
          pickStarColor(),
        ]);
      }
      this.addStarDecor(pivot, items, phase, size);
      this.orbitPivots.push({ pivot, baseY, phase, speed });
    };

    addOrbitRing(22, 1.45, 2.15, 0.18, 0.4, 0.55);
    addOrbitRing(14, 1.7, 2.6, 0.14, 2.0, -0.38);

    // 盒内灯光与可见的暖色辉光。
    this.innerLight = new THREE.PointLight(0xffb45e, 0, 7, 2);
    this.innerLight.position.set(0, h * 0.85, 0.2);
    this.group.add(this.innerLight);
    this.openGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: createStarFlareTexture(),
      color: 0xffd27b,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }));
    this.openGlow.position.set(0, h + 0.36, 0);
    this.openGlow.scale.set(2.2, 2.2, 1);
    this.group.add(this.openGlow);

    // 地面光晕和礼物周围的空气感。
    const floorGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 3.8),
      new THREE.MeshBasicMaterial({
        map: createGlowTexture(),
        color: 0xffa65b,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
    );
    floorGlow.rotation.x = -Math.PI / 2;
    floorGlow.position.y = 0.02;
    this.group.add(floorGlow);
    this.floorGlowMaterial = floorGlow.material;
  }

  setViewport(mobile) {
    this.mobile = mobile;
    // 移动端把礼盒压得更小，让树和星空重新成为画面主体；桌面端保持克制体量。
    this.baseScale = mobile ? 0.66 : 0.88;
    this.group.scale.setScalar(this.baseScale);
    this.group.position.z = mobile ? 5.3 : 5.0;
  }

  /** 礼盒主体消失后，仍让闪光粒子多停留一会儿，避免亮光被一起掐断。 */
  setModelVisible(visible) {
    this.group.children.forEach((child) => {
      if (child === this.sparkles?.points) return;
      child.visible = visible;
    });
  }

  open() {
    if (this.opened) return;
    this.opened = true;
    this.openElapsed = 0;
    this.burstDone = false;
  }

  reset() {
    this.opened = false;
    this.openElapsed = 0;
    this.burstDone = false;
    this.fadeApplied = false;
    this.modelHidden = false;
    this.lidPivot.rotation.x = 0;
    this.lidPivot.position.set(0, this.bodyHeight, -this.bodyDepth / 2);
    this.openGlow.material.opacity = 0;
    this.innerLight.intensity = 0;
    this.emblemGlow.material.opacity = 0.5;
    this.emblemGlow.material.rotation = 0;
    this.sparkles.reset();

    // 淡出时临时改成透明材质，重新开始时必须恢复，否则第二次礼盒会保持半透明。
    this.giftMaterials.forEach((material) => {
      material.opacity = 1;
      material.transparent = false;
      material.depthWrite = true;
      material.needsUpdate = true;
    });
    this.floorGlowMaterial.opacity = 0.16;
    this.setModelVisible(true);

    this.group.scale.setScalar(this.baseScale);
    this.group.position.y = this.baseY;
    this.group.rotation.y = this.baseRotation;
    this.group.visible = true;
  }

  update(dt, time) {
    if (!this.opened) {
      this.group.position.y = this.baseY + Math.sin(time * 0.9) * 0.018;
      this.group.rotation.y = this.baseRotation + Math.sin(time * 0.45) * 0.018;
      this.updateOrbitStars(time);
      this.updateStarDecor(time, 1);
      this.emblemGlow.material.opacity = 0.38 + Math.sin(time * 2.2) * 0.1;
      this.emblemGlow.material.rotation = time * 0.12;
      return;
    }

    this.openElapsed += dt;
    const t = clamp(this.openElapsed / 1.15, 0, 1);
    const eased = t * t * (3 - 2 * t);
    this.lidPivot.rotation.x = -1.25 * eased;
    this.lidPivot.position.y = this.bodyHeight + Math.sin(t * Math.PI) * 0.08;

    // 盒盖完全抬起（1.15 秒）后，星形灯才出场；礼盒在同一刻开始淡出，
    // 让“星灯出现”和“礼盒消失”在视觉上保持同步，不会并排停留。
    const fade = smoothstep(1.16, 1.55, this.openElapsed);
    const fadeAlpha = 1 - fade;
    if (fade > 0 && !this.fadeApplied) {
      this.fadeApplied = true;
      this.giftMaterials.forEach((material) => {
        material.transparent = true;
        material.depthWrite = false;
        material.needsUpdate = true;
      });
    }
    if (this.fadeApplied) {
      this.giftMaterials.forEach((material) => {
        material.opacity = fadeAlpha;
      });
      this.floorGlowMaterial.opacity = 0.16 * fadeAlpha;
    }
    this.updateOrbitStars(time);
    this.updateStarDecor(time, fadeAlpha);
    this.emblemGlow.material.opacity = (0.38 + Math.sin(time * 2.2) * 0.1) * fadeAlpha;
    this.emblemGlow.material.rotation = time * 0.12;

    const lit = smoothstep(0.03, 0.3, t);
    this.openGlow.material.opacity = 0.72 * lit * fadeAlpha;
    this.innerLight.intensity = 3.2 * lit * fadeAlpha;
    this.group.position.y = this.baseY + Math.sin(time * 0.9) * 0.012 + fade * 0.18;
    this.group.scale.setScalar(this.baseScale * (1 - fade * 0.12));

    if (!this.burstDone && this.openElapsed > 0.35) {
      this.sparkles.burst(this.bodyHeight + 0.15);
      this.burstDone = true;
    }
    this.sparkles.update(dt);

    // 礼盒主体已经看不见时只隐藏模型，保留闪光粒子在星灯周围继续飘散。
    if (fade >= 1 && !this.modelHidden) {
      this.modelHidden = true;
      this.setModelVisible(false);
    }
  }

  intersect(raycaster) {
    return raycaster.intersectObjects(this.pickMeshes, false).length > 0;
  }
}

/* =========================================================================
 * 7. 礼盒星光化成的星形灯
 * ========================================================================= */

class WishOrb {
  constructor(scene, tree, pixelRatio) {
    this.scene = scene;
    this.tree = tree;
    this.duration = 8.8;
    this.progress = 0;
    this.elapsed = 0;
    this.active = false;
    this.settled = false;
    this.revealHeight = this.tree.baseY + 0.4;
    this.startAngle = Math.PI * 0.5;
    this.startScale = 0.001;
    this.merging = false;
    this.mergeProgress = 0;
    this.random = seededRandom(8812);

    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);

    // 上升中的礼盒星光不再是一颗大红球，而是和树顶同款的五角星灯。
    // 体积只有旧光球的大约四分之一，沿路留下金色星尘。
    const starShape = new THREE.Shape();
    const outerRadius = 0.52;
    const innerRadius = 0.215;
    for (let i = 0; i < 10; i += 1) {
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const radius = i % 2 === 0 ? outerRadius : innerRadius;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (i === 0) starShape.moveTo(x, y);
      else starShape.lineTo(x, y);
    }
    starShape.closePath();

    this.starGeometry = new THREE.ExtrudeGeometry(starShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.045,
      bevelThickness: 0.04,
      steps: 1,
    });
    this.starGeometry.center();
    this.starMaterial = new THREE.MeshStandardMaterial({
      color: 0xffe4a6,
      emissive: 0xffb84e,
      emissiveIntensity: 0.95,
      metalness: 0.35,
      roughness: 0.28,
      transparent: true,
      opacity: 1,
      depthWrite: false,
    });
    this.starMesh = new THREE.Mesh(this.starGeometry, this.starMaterial);
    this.starMesh.scale.setScalar(1.15);
    this.starMesh.renderOrder = 10;
    this.group.add(this.starMesh);

    this.flareTexture = createStarFlareTexture();
    this.flareMaterial = new THREE.SpriteMaterial({
      map: this.flareTexture,
      color: 0xffd47c,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.flare = new THREE.Sprite(this.flareMaterial);
    this.flare.scale.set(1.35, 1.35, 1);
    this.flare.renderOrder = 10;
    this.group.add(this.flare);

    this.light = new THREE.PointLight(0xffb765, 5, 5.2, 2);
    this.light.position.z = 0.2;
    this.group.add(this.light);

    this.trail = new GlowTrail(scene, QUALITY.trailCount, 1.15);
    this.trail.setPixelRatio(pixelRatio);
    this.trailEmitAccumulator = 0;
    this.currentPosition = new THREE.Vector3();
    this.color = new THREE.Color(0xffc16a);
  }

  start() {
    this.active = true;
    this.group.visible = true;
    this.elapsed = 0;
    this.progress = 0;
    this.settled = false;
    this.merging = false;
    this.mergeProgress = 0;
    this.startScale = 0.001;
    this.revealHeight = this.tree.baseY + 0.4;
    this.group.position.set(0, this.tree.baseY + 0.38, this.tree.getRadiusAtY(this.tree.baseY) + 0.72);
    this.group.scale.setScalar(0.001);
    this.starMesh.rotation.set(0, 0, 0);
  }

  /** 抵达树梢后，让星形灯缓缓融进树顶星芒，避免遮挡星星。 */
  beginMerge() {
    if (this.merging) return;
    this.merging = true;
    this.mergeProgress = 0;
  }

  update(dt, time) {
    if (!this.active) return;

    this.elapsed += dt;
    this.progress = clamp(this.elapsed / this.duration, 0, 1);
    const eased = this.progress * this.progress * (3 - 2 * this.progress);

    // 沿树的外轮廓螺旋上升：半径随高度递减，角度持续旋转。
    const height = lerp(this.tree.baseY + 0.4, this.tree.topY - 0.23, eased);
    const angle = this.startAngle + eased * TAU * 4.35;
    const pathRadius = this.tree.getRadiusAtY(height) + 0.7;
    const wobbleY = Math.sin(this.progress * 34) * 0.035;
    const x = Math.cos(angle) * pathRadius;
    const z = Math.sin(angle) * pathRadius;
    // 揭示高度只跟随沿树上升的真实高度；最后吸进树顶星时不再反向拉动树。
    this.revealHeight = height + wobbleY;

    // 最后 12% 的行程里，星形灯一边升向树顶星的中心，一边缩小并淡出。
    // 这样树顶星亮起时，灯体已经进入它内部，不会再出现两颗星并排的画面。
    const handoff = smoothstep(0.84, 0.995, this.progress);
    const starCenterY = this.tree.topY + 0.83;

    if (this.progress < 1) {
      this.group.position.set(
        lerp(x, 0, handoff),
        lerp(height + wobbleY, starCenterY, handoff),
        lerp(z, 0, handoff)
      );
      this.settled = false;
    } else {
      // 抵达后直接藏进树顶星，不再单独悬停。
      this.group.position.set(0, starCenterY, 0);
      this.settled = true;
    }

    this.startScale = damp(this.startScale, 1, 5.4, dt);
    const appear = easeOutBack(this.startScale);
    const pulse = 1 + Math.sin(time * 2.4) * 0.018;
    let mergeOpacity = 1;
    // 越接近树梢，星形灯逐渐收敛，避免最终头顶灯体过大。
    const topTaper = 1 - smoothstep(0.48, 1.0, this.progress) * 0.3;
    const handoffScale = 1 - smoothstep(0.88, 1.0, this.progress);
    const handoffOpacity = 1 - smoothstep(0.84, 0.99, this.progress);

    if (this.merging) {
      this.mergeProgress = clamp(this.mergeProgress + dt / 0.7, 0, 1);
      const mergeEase = smoothstep(0, 1, this.mergeProgress);
      mergeOpacity = 1 - mergeEase;
    }

    const finalScale = appear * pulse * topTaper * handoffScale * mergeOpacity;
    this.group.scale.setScalar(Math.max(0.001, finalScale));

    if (this.progress >= 1 || (this.merging && this.mergeProgress >= 1)) {
      this.group.visible = false;
      this.active = false;
    }

    const starOpacity = smoothstep(0, 0.07, this.startScale) * mergeOpacity * handoffOpacity;
    this.starMaterial.opacity = starOpacity;
    this.flareMaterial.opacity = (0.27 + Math.sin(time * 2.1) * 0.05) * mergeOpacity * handoffOpacity;
    this.light.intensity = (4.5 + Math.sin(time * 2.4) * 1.2) * mergeOpacity * handoffOpacity;
    // 星形灯在上升时持续自转：星角绕屏幕法线旋转，同时带一点前后倾斜，
    // 让星芒和厚度反光不断变化，但不会长时间转到侧面看不见。
    this.starMesh.rotation.set(
      0.1 + Math.sin(this.elapsed * 1.2) * 0.09,
      Math.sin(this.elapsed * 1.1) * 0.3,
      this.elapsed * 2.15
    );
    this.flare.material.rotation = -this.elapsed * 0.75 + Math.sin(this.elapsed * 0.4) * 0.08;

    this.currentPosition.copy(this.group.position);
    this.trail.setPixelRatio(this.trail.material.uniforms.uPixelRatio.value);

    // 上升时持续留下光点尾迹；抵达后逐渐停止。
    if (this.progress < 1) {
      this.trailEmitAccumulator += dt;
      const interval = 0.055;
      while (this.trailEmitAccumulator >= interval) {
        this.trailEmitAccumulator -= interval;
        const jitter = new THREE.Vector3(
          (this.random() - 0.5) * 0.12,
          (this.random() - 0.5) * 0.12,
          (this.random() - 0.5) * 0.12
        );
        this.trail.emit(this.currentPosition.clone().add(jitter), this.color, 0.85 + this.random() * 1.25);
      }
    }
    this.trail.update(dt);
  }

  getReveal() {
    // 抵达后即使灯体已经隐藏，树也应该保持在完全点亮状态。
    if (this.progress >= 1) return 1;
    if (!this.group.visible) return 0;
    const normalized = (this.revealHeight - this.tree.baseY) / (this.tree.topY - this.tree.baseY);
    return clamp(normalized, 0, 1);
  }

  setPixelRatio(pixelRatio) {
    this.trail.setPixelRatio(pixelRatio);
  }

  dispose() {
    this.active = false;
    this.scene.remove(this.group);
    this.trail.dispose();
    this.starGeometry.dispose();
    this.starMaterial.dispose();
    this.flareTexture.dispose();
    this.flareMaterial.dispose();
  }
}

/* =========================================================================
 * 7. 树两侧的彩色祝福
 * ========================================================================= */

/**
 * 在圣诞树左右两侧持续生成祝福。
 * - 不使用滚动弹幕，也不会记录用户输入；所有文本都来自内置语料和随机组合。
 * - 左右两侧各有一组纵向槽位，避免文字挤在一起；每条祝福随机颜色、字号、倾角和寿命。
 * - 从星灯开始上升时出现，随树生长逐渐增加；树完成后继续显示，直到重新开始才清空。
 * - 数量刻意克制：左右各先出现一条，之后最多同时保留 5 条，减少遮挡和合成压力。
 */
class BlessingField {
  constructor(layer, slotsPerSide) {
    this.layer = layer;
    this.slotsPerSide = Math.max(2, slotsPerSide);
    this.running = false;
    this.spawnTimer = 0;
    this.treeProgress = 0;
    this.items = new Set();
    this.occupied = { left: new Set(), right: new Set() };
    this.removeTimers = new Set();
    this.lastText = '';
    this.lastColor = '';
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.treeProgress = 0;
    // 树刚开始生长时，左右各先出现一条；之后随着树亮起逐渐补充。
    this.spawn('left');
    this.spawn('right');
    this.scheduleNextSpawn();
  }

  stopAndClear() {
    this.running = false;
    this.treeProgress = 0;
    window.clearTimeout(this.spawnTimer);
    this.spawnTimer = 0;
    this.removeTimers.forEach((timer) => window.clearTimeout(timer));
    this.removeTimers.clear();
    this.items.forEach((element) => element.remove());
    this.items.clear();
    this.occupied.left.clear();
    this.occupied.right.clear();
  }

  /** 跟随树冠从下往上的生长进度，决定当前允许同时出现多少条祝福。 */
  setTreeProgress(value) {
    this.treeProgress = clamp(value, 0, 1);
  }

  getActiveCap() {
    // 从 2 条缓慢增加到 5 条；低端设备还会受左右槽位总数限制。
    return Math.min(2 + Math.round(this.treeProgress * 3), this.slotsPerSide * 2);
  }

  /**
   * 祝福有自己的节拍，不依赖 3D 渲染循环。
   * 即使树完成后画面帧率抖动，DOM 祝福仍会按节奏继续淡入淡出。
   */
  scheduleNextSpawn() {
    window.clearTimeout(this.spawnTimer);
    this.spawnTimer = window.setTimeout(() => {
      this.spawnTimer = 0;
      if (!this.running) return;
      if (this.items.size < this.getActiveCap()) this.spawn();
      this.scheduleNextSpawn();
    }, 1300 + Math.random() * 900);
  }

  createText() {
    let text = '';
    for (let attempt = 0; attempt < 4; attempt += 1) {
      text = Math.random() < 0.72 ? pickRandom(BLESSING_PHRASES) : composeBlessing();
      if (text !== this.lastText) break;
    }
    this.lastText = text;
    return text;
  }

  pickColor() {
    let color = pickRandom(BLESSING_COLORS);
    for (let attempt = 0; attempt < 3 && color === this.lastColor; attempt += 1) {
      color = pickRandom(BLESSING_COLORS);
    }
    this.lastColor = color;
    return color;
  }

  getFreeSlots(side) {
    const used = this.occupied[side];
    const free = [];
    for (let slot = 0; slot < this.slotsPerSide; slot += 1) {
      if (!used.has(slot)) free.push(slot);
    }
    return free;
  }

  spawn(preferredSide) {
    if (!this.running) return;

    // 优先使用指定侧；如果这一侧槽位已满，就自动换到另一侧。
    const firstSide = preferredSide || (Math.random() < 0.5 ? 'left' : 'right');
    const otherSide = firstSide === 'left' ? 'right' : 'left';
    let side = firstSide;
    let freeSlots = this.getFreeSlots(side);
    if (!freeSlots.length) {
      side = otherSide;
      freeSlots = this.getFreeSlots(side);
    }
    if (!freeSlots.length) return;

    const slot = pickRandom(freeSlots);
    // 纵向槽位 + 少量抖动，既分散又不显得像表格。
    const top = 7 + ((slot + 0.5) / this.slotsPerSide) * 80 + randomBetween(-1.8, 1.8);
    const life = randomBetween(5.4, 8.6);
    const text = this.createText();
    const color = this.pickColor();

    const element = document.createElement('span');
    element.className = `blessing is-${side}`;
    element.textContent = text;
    element.style.setProperty('--blessing-top', `${top.toFixed(2)}%`);
    element.style.setProperty('--blessing-life', `${life.toFixed(2)}s`);
    element.style.setProperty('--blessing-color', color);
    element.style.setProperty('--blessing-tilt', `${randomBetween(-2.6, 2.6).toFixed(2)}deg`);
    element.style.setProperty('--blessing-scale', randomBetween(0.92, 1.08).toFixed(2));

    this.layer.appendChild(element);
    this.items.add(element);
    this.occupied[side].add(slot);

    let cleanedUp = false;
    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      window.clearTimeout(fallbackTimer);
      this.removeTimers.delete(fallbackTimer);
      element.remove();
      this.items.delete(element);
      this.occupied[side].delete(slot);
    };
    // 动画结束就回收；低性能设备关闭动画时也有兜底定时器。
    const fallbackTimer = window.setTimeout(cleanup, life * 1000 + 400);
    this.removeTimers.add(fallbackTimer);
    element.addEventListener('animationend', cleanup, { once: true });
  }
}

/* =========================================================================
 * 8. 环绕场景的远景烟花
 * ========================================================================= */

/**
 * 环绕整个场景的三维远景烟花。
 * 爆点分布在一个遥远的三维球壳上，并覆盖相机四周 360°；每轮会优先把两团烟花
 * 放在当前视野左右，其余补到侧后方。所有火星共用一个固定容量的 Points 粒子池，
 * 运动和淡出全部在着色器里完成，不需要每帧重建几何体。
 */
class FireworkField {
  constructor(scene, quality, camera) {
    this.capacity = quality.fireworkCapacity || 360;
    this.burstSize = quality.fireworkBurstSize || 70;
    this.intervalScale = quality.lowPower ? 1.25 : 1;
    this.speedScale = quality.lowPower ? 0.82 : 1;
    this.running = false;
    this.countdown = 0;
    this.cursor = 0;
    this.camera = camera || null;
    this.viewDirection = new THREE.Vector3();
    this.sparkColor = new THREE.Color();

    const positions = new Float32Array(this.capacity * 3);
    const velocities = new Float32Array(this.capacity * 3);
    const colors = new Float32Array(this.capacity * 3);
    const starts = new Float32Array(this.capacity).fill(-1000);
    const lives = new Float32Array(this.capacity);
    const sizes = new Float32Array(this.capacity);
    const seeds = new Float32Array(this.capacity);
    const kinds = new Float32Array(this.capacity);

    this.attributes = {
      position: new THREE.BufferAttribute(positions, 3),
      velocity: new THREE.BufferAttribute(velocities, 3),
      color: new THREE.BufferAttribute(colors, 3),
      start: new THREE.BufferAttribute(starts, 1),
      life: new THREE.BufferAttribute(lives, 1),
      size: new THREE.BufferAttribute(sizes, 1),
      seed: new THREE.BufferAttribute(seeds, 1),
      kind: new THREE.BufferAttribute(kinds, 1),
    };

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.attributes.position);
    geometry.setAttribute('aVelocity', this.attributes.velocity);
    geometry.setAttribute('aColor', this.attributes.color);
    geometry.setAttribute('aStart', this.attributes.start);
    geometry.setAttribute('aLife', this.attributes.life);
    geometry.setAttribute('aSize', this.attributes.size);
    geometry.setAttribute('aSeed', this.attributes.seed);
    geometry.setAttribute('aKind', this.attributes.kind);

    this.uniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: quality.dpr },
    };

    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        uniform float uTime;
        uniform float uPixelRatio;
        attribute vec3 aVelocity;
        attribute vec3 aColor;
        attribute float aStart;
        attribute float aLife;
        attribute float aSize;
        attribute float aSeed;
        attribute float aKind;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vKind;

        void main() {
          float age = uTime - aStart;
          float alive = step(0.0, age) * step(age, aLife);
          float t = max(age, 0.0);
          float k = clamp(t / max(aLife, 0.001), 0.0, 1.0);
          float isGlint = step(1.5, aKind);

          // 初速度 + 阻尼 + 重力；闪光星屑几乎悬浮，停留更久。
          float gravity = mix(1.15, 0.34, isGlint);
          vec3 transformed = position
            + aVelocity * t * (1.0 - 0.22 * k)
            + vec3(0.0, -gravity * t * t, 0.0);
          transformed.x += sin(aSeed * 17.0 + t * 4.5) * mix(0.045, 0.09, isGlint) * t;
          transformed.z += cos(aSeed * 19.0 + t * 3.7) * mix(0.045, 0.09, isGlint) * t;

          vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
          // 环绕场景的远景烟花会有一部分转到相机身后，直接收缩这些点，
          // 避免负深度被投影到屏幕边缘时出现异常大的光斑。
          float frontFacing = step(mvPosition.z, -0.5);
          float flicker = 0.65 + 0.35 * sin(aSeed * 37.0 + t * 24.0);
          float twinkle = 0.5 + 0.5 * sin(aSeed * 61.0 + t * 34.0);
          float sizePulse = mix(0.8 + 0.22 * flicker, 0.72 + 0.55 * twinkle, isGlint);
          gl_PointSize = aSize * uPixelRatio * (72.0 / max(6.0, -mvPosition.z))
            * sizePulse * alive * frontFacing;
          gl_Position = projectionMatrix * mvPosition;

          vColor = aColor;
          vKind = aKind;
          vAlpha = alive * pow(1.0 - k, mix(1.35, 1.05, isGlint))
            * mix(flicker, 0.55 + 0.45 * twinkle, isGlint) * frontFacing;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        varying float vKind;

        void main() {
          vec2 centered = gl_PointCoord - vec2(0.5);
          float d = length(centered);
          if (d > 0.5) discard;
          float isGlint = step(1.5, vKind);
          float isFlash = step(0.5, vKind) * (1.0 - isGlint);
          float halo = pow(smoothstep(0.5, 0.02, d), 1.7);
          float core = smoothstep(0.16, 0.0, d);

          // 星屑使用横向/纵向光针拼出四芒星，让“闪光粒子”在远处也能辨认。
          vec2 rayDistance = abs(centered);
          float horizontalRay = smoothstep(0.06, 0.0, rayDistance.y)
            * smoothstep(0.5, 0.04, rayDistance.x);
          float verticalRay = smoothstep(0.06, 0.0, rayDistance.x)
            * smoothstep(0.5, 0.04, rayDistance.y);
          float crossRay = max(horizontalRay, verticalRay);
          float glintShape = halo * 0.42 + crossRay * 1.2;
          float shape = mix(halo, glintShape, isGlint);
          vec3 color = vColor * (0.9 + core * (0.78 + isFlash * 0.7));
          color += vColor * crossRay * 0.7 * isGlint;
          gl_FragColor = vec4(color, clamp(vAlpha * shape, 0.0, 1.0));
        }
      `,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    // 在极光之后、星树和前景之前绘制，成为环绕整个场景的远景烟花层。
    this.points.renderOrder = -850;
    scene.add(this.points);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.points.visible = true;
    this.countdown = 0.12;
  }

  stopAndClear() {
    this.running = false;
    this.countdown = 0;
    this.attributes.start.array.fill(-1000);
    this.attributes.life.array.fill(0);
    this.attributes.start.needsUpdate = true;
    this.attributes.life.needsUpdate = true;
    this.points.visible = false;
  }

  setPixelRatio(pixelRatio) {
    this.uniforms.uPixelRatio.value = pixelRatio;
  }

  /** 性能紧张时缩小单次烟花的火星数量，并拉长间隔。 */
  reduce(factor = 0.6) {
    this.burstSize = Math.max(20, Math.round(this.burstSize * factor));
    this.intervalScale *= 1.35;
  }

  nextInterval() {
    // 每一轮会在环绕场景的多个方位同时点燃，因此单轮间隔可以稍长一些。
    return (0.85 + Math.random() * 0.45) * this.intervalScale;
  }

  update(dt, time) {
    this.uniforms.uTime.value = time;
    if (!this.running) return;

    this.countdown -= dt;
    if (this.countdown > 0) return;
    this.spawnVolley(time);
    this.countdown = this.nextInterval();
  }

  /** 以相机当前朝向为基准，让 360° 远景中始终有两团烟花落在视野内。 */
  getViewAzimuth() {
    let azimuth = Math.PI;
    let halfFov = 0.55;
    if (this.camera) {
      this.camera.getWorldDirection(this.viewDirection);
      this.viewDirection.y = 0;
      if (this.viewDirection.lengthSq() < 1e-6) {
        this.viewDirection.set(0, 0, -1);
      }
      this.viewDirection.normalize();
      azimuth = Math.atan2(this.viewDirection.x, this.viewDirection.z);
      const halfVertical = THREE.MathUtils.degToRad(this.camera.fov) * 0.5;
      halfFov = Math.atan(Math.tan(halfVertical) * Math.max(0.1, this.camera.aspect));
    }
    return { azimuth, halfFov };
  }

  spawnVolley(time) {
    if (!this.running) return;
    const { azimuth: baseAzimuth, halfFov } = this.getViewAzimuth();
    const portrait = window.innerWidth < 760
      || window.innerWidth / Math.max(1, window.innerHeight) < 0.8;
    const frontJitter = randomBetween(-0.18, 0.18) * halfFov;
    const frontSpread = halfFov * (portrait ? 0.5 : 0.64);
    const frontBase = baseAzimuth + frontJitter;

    // 两发落在当前视野左右，三发分别补到侧方和背后，形成完整的三维环绕。
    const azimuths = [
      frontBase - frontSpread,
      frontBase + frontSpread,
      baseAzimuth + Math.PI * 0.5 + randomBetween(-0.16, 0.16),
      baseAzimuth - Math.PI * 0.5 + randomBetween(-0.16, 0.16),
      baseAzimuth + Math.PI + randomBetween(-0.2, 0.2),
    ];
    azimuths.forEach((azimuth, index) => {
      // 稍微错开几十毫秒，避免五团烟花完全同时亮起，层次更像真实夜空。
      this.spawnBurst(time + index * 0.035, azimuth);
    });
  }

  spawnBurst(time, azimuth = Math.PI) {
    if (!this.running) return;

    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const portrait = window.innerWidth < 760 || aspect < 0.8;
    // 爆点位于环绕场景的遥远三维球壳上：方位角、半径和高度都独立随机。
    const radius = randomBetween(50, 92);
    const centerX = Math.sin(azimuth) * radius;
    const centerZ = Math.cos(azimuth) * radius;
    const centerY = randomBetween(4.8, 26.0);
    const cameraX = this.camera ? this.camera.position.x : 0;
    const cameraY = this.camera ? this.camera.position.y : 7.3;
    const cameraZ = this.camera ? this.camera.position.z : 18.8;
    const cameraDistance = Math.hypot(centerX - cameraX, centerY - cameraY, centerZ - cameraZ);
    // 距离越远，点精灵和爆开半径越大，屏幕上保留清晰的远景轮廓。
    const sizeScale = clamp(cameraDistance / 20, 1.8, 3.8);
    const spreadScale = clamp(cameraDistance / 27, 1.5, 2.4);
    const speedScale = this.speedScale * spreadScale * (portrait ? 0.78 : 1);
    const mainColor = pickRandom(FIREWORK_COLORS);
    const accentColor = pickRandom(FIREWORK_COLORS);
    const count = Math.min(this.capacity, Math.max(20, Math.round(this.burstSize)));
    const flashCount = Math.min(8, Math.max(4, Math.round(count * 0.065)));
    const glintCount = Math.max(8, Math.round(count * 0.17));
    const sparkEnd = count - glintCount;

    const positions = this.attributes.position.array;
    const velocities = this.attributes.velocity.array;
    const colors = this.attributes.color.array;
    const starts = this.attributes.start.array;
    const lives = this.attributes.life.array;
    const sizes = this.attributes.size.array;
    const seeds = this.attributes.seed.array;
    const kinds = this.attributes.kind.array;

    for (let i = 0; i < count; i += 1) {
      const index = (this.cursor + i) % this.capacity;
      const offset = index * 3;
      // 中心闪光 → 外圈火星 → 长寿星屑，三种粒子各司其职。
      const isFlash = i < flashCount;
      const isGlint = !isFlash && i >= sparkEnd;
      const kind = isFlash ? 1 : (isGlint ? 2 : 0);
      const theta = Math.random() * TAU;
      const cosPhi = Math.random() * 2 - 1;
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      let speed;
      if (isFlash) speed = randomBetween(0.015, 0.08);
      else if (isGlint) speed = randomBetween(0.24, 0.9) * speedScale;
      else speed = randomBetween(1.35, 2.95) * speedScale;

      // 星屑在爆心周围再撒开一点，让烟花的可见轮廓比原先更饱满。
      const glintTheta = Math.random() * TAU;
      const glintRadius = isGlint
        ? randomBetween(0.15, 1.25) * (0.55 + 0.55 * spreadScale)
        : 0;
      positions[offset] = centerX
        + (isGlint ? Math.cos(glintTheta) * glintRadius : randomBetween(-0.1, 0.1));
      positions[offset + 1] = centerY
        + (isGlint ? Math.sin(glintTheta) * glintRadius * 0.7 : randomBetween(-0.1, 0.1));
      positions[offset + 2] = centerZ
        + (isGlint ? randomBetween(-0.35, 0.35) : randomBetween(-0.1, 0.1));

      velocities[offset] = Math.cos(theta) * sinPhi * speed;
      velocities[offset + 1] = cosPhi * speed + (isFlash ? 0 : (isGlint ? 0.08 : 0.32));
      velocities[offset + 2] = Math.sin(theta) * sinPhi * speed;

      if (isFlash) {
        this.sparkColor.setHex(0xfff4d6);
      } else if (isGlint) {
        const source = Math.random() < 0.55
          ? 0xfff1c9
          : Math.random() < 0.62
            ? mainColor
            : accentColor;
        this.sparkColor.setHex(source);
        this.sparkColor.offsetHSL(
          (Math.random() - 0.5) * 0.035,
          (Math.random() - 0.5) * 0.08,
          (Math.random() - 0.5) * 0.1
        );
      } else {
        const source = Math.random() < 0.16
          ? 0xfff3d5
          : Math.random() < 0.55
            ? mainColor
            : accentColor;
        this.sparkColor.setHex(source);
        this.sparkColor.offsetHSL(
          (Math.random() - 0.5) * 0.05,
          (Math.random() - 0.5) * 0.12,
          (Math.random() - 0.5) * 0.16
        );
      }
      colors[offset] = this.sparkColor.r;
      colors[offset + 1] = this.sparkColor.g;
      colors[offset + 2] = this.sparkColor.b;

      starts[index] = time + (isGlint ? Math.random() * 0.42 : Math.random() * 0.05);
      lives[index] = isFlash
        ? randomBetween(0.26, 0.44)
        : isGlint
          ? randomBetween(2.1, 3.3)
          : randomBetween(1.3, 2.25);
      sizes[index] = (
        isFlash
          ? 14.0 + Math.random() * 8.0
          : isGlint
            ? 5.2 + Math.random() * 2.8
            : (i % 11 === 0 ? 4.8 : 3.2) + Math.random() * 1.3
      ) * sizeScale;
      seeds[index] = Math.random() * 10;
      kinds[index] = kind;
    }

    this.cursor = (this.cursor + count) % this.capacity;
    Object.values(this.attributes).forEach((attribute) => {
      attribute.needsUpdate = true;
    });
  }
}

/* =========================================================================
 * 10. 应用控制器：状态机、UI、渲染循环
 * ========================================================================= */

class ChristmasApp {
  constructor() {
    this.phase = 'wish';
    this.isStarting = false;
    this.runToken = 0;
    this.timers = new Set();
    this.toastTimer = 0;
    this.treeReveal = 0;
    this.lastCaptionPercent = -1;
    this.orb = null;
    this.completionScheduled = false;
    this.activeDPR = QUALITY.dpr;
    this.downgraded = false;
    this.fpsSmoothed = 60;
    this.perfElapsed = 0;
    this.lastFrameTime = 0;
    this.audio = new BellAudio();
    this.bgm = new BgmPlayer('./assets/bgm.mp3?v=20261211-1');
    this.cameraMode = null;
  }

  init() {
    // 旧版本曾把心愿写进 localStorage；这里主动清掉，此后页面不再读写任何用户文本。
    try {
      window.localStorage.removeItem('xmas-wish-history-v1');
    } catch {
      // 隐私模式禁用存储时忽略即可。
    }
    this.initRenderer();
    this.initScene();
    this.initUI();
    this.initLoading();
    this.onResize();
    document.body.classList.add('scene-3d');
    this.clock = new THREE.Clock();
    this.animate = this.animate.bind(this);
    window.__xmasReady = true;
    requestAnimationFrame(this.animate);

    window.__xmasDebug = {
      get phase() { return window.__xmasApp.phase; },
      get reveal() { return window.__xmasApp.treeReveal; },
      get fps() { return Math.round(window.__xmasApp.fpsSmoothed); },
      get drawCalls() { return window.__xmasApp.renderer.info.render.calls; },
      get triangles() { return window.__xmasApp.renderer.info.render.triangles; },
      get points() { return window.__xmasApp.renderer.info.render.points; },
      get quality() { return { ...QUALITY }; },
      reset: () => window.__xmasApp.resetExperience(),
    };
    window.__xmasApp = this;
  }

  initRenderer() {
    this.renderer = this.createRenderer();
    this.renderer.setPixelRatio(this.activeDPR);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setClearColor(0x040712, 1);
    // 后处理会多次 render，关闭自动重置，便于统计整帧 draw call。
    this.renderer.info.autoReset = false;
  }

  /**
   * 某些移动端系统浏览器会拒绝 high-performance 或带抗锯齿的 WebGL 上下文。
   * 这里逐级放宽属性；每次失败都换一张新画布，避免旧画布被失败的上下文占用。
   */
  createRenderer() {
    const attempts = [
      { antialias: !QUALITY.lowPower, powerPreference: 'high-performance' },
      { antialias: false, powerPreference: 'default' },
      { antialias: false, powerPreference: 'low-power' },
    ];
    let lastError = null;

    for (let index = 0; index < attempts.length; index += 1) {
      if (index > 0) this.replaceSceneCanvas();
      try {
        return new THREE.WebGLRenderer({
          canvas: dom.canvas,
          alpha: false,
          ...attempts[index],
        });
      } catch (error) {
        lastError = error;
      }
    }

    throw lastError || new Error('无法创建 WebGL 上下文');
  }

  replaceSceneCanvas() {
    const old = dom.canvas;
    if (!old || !old.parentNode) return;
    const next = document.createElement('canvas');
    next.id = old.id || 'scene-canvas';
    if (old.className) next.className = old.className;
    const label = old.getAttribute('aria-label');
    if (label) next.setAttribute('aria-label', label);
    old.replaceWith(next);
    dom.canvas = next;
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x0a1025, 0.0082);

    this.camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 340);
    this.camera.position.set(0, 7.3, 18.8);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 5.05, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = false;
    this.controls.minDistance = 10.5;
    this.controls.maxDistance = 33;
    this.controls.minPolarAngle = 0.58;
    this.controls.maxPolarAngle = 1.52;
    this.controls.rotateSpeed = 0.5;
    this.controls.zoomSpeed = 0.72;
    this.controls.update();

    // 纸面背景：深蓝紫色夜空、手绘星点与暗部，不再叠加极光层。
    this.backdrop = createPaintedBackdrop(this.scene);
    this.lights = createSceneLights(this.scene);
    this.environment = createEnvironment(this.scene);
    // 远景 3D 紫色极光：位于树后方的不同深度，转动视角时会有轻微视差。
    this.aurora = new DistantPurpleAurora(this.scene, QUALITY);
    this.stars = new Starfield(this.scene, QUALITY.starCount);
    this.snow = new Snowfall(this.scene, QUALITY.snowCount);
    this.tree = new ChristmasTree(this.scene, QUALITY);
    // 与树底绿色粒子同平面的稀疏雪地粒子。
    this.snowGround = new SnowGroundParticles(this.scene, this.tree, QUALITY);
    // 开场 3D 礼盒：盒盖、缎带、蝴蝶结和开盖闪光都由 Three.js 绘制。
    this.giftBox = new GiftBox3D(this.scene, window.innerWidth < 760);
    // 环绕场景的远景烟花，树完成后才开始生成。
    this.fireworks = new FireworkField(this.scene, QUALITY, this.camera);
    this.blessings = new BlessingField(dom.blessingLayer, QUALITY.blessingSlots);

    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(this.activeDPR);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      QUALITY.bloomStrength * 0.82,
      0.5,
      0.86
    );
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
  }

  initUI() {
    this.updateCameraForViewport();
    this.resetGiftBox();

    dom.giftBox.addEventListener('click', () => this.openGiftBox());
    dom.restartBtn.addEventListener('click', () => this.resetExperience());

    // 3D 礼盒本身也可以直接点击/轻触；记录按下位置，避免拖动旋转视角时误触。
    this.giftRaycaster = new THREE.Raycaster();
    this.giftPointer = new THREE.Vector2();
    let giftPointerStart = null;
    dom.canvas.addEventListener('pointerdown', (event) => {
      if (this.phase === 'wish') {
        giftPointerStart = { x: event.clientX, y: event.clientY };
      }
    });
    dom.canvas.addEventListener('pointerup', (event) => {
      if (!giftPointerStart || this.phase !== 'wish' || !this.giftBox) return;
      const distance = Math.hypot(event.clientX - giftPointerStart.x, event.clientY - giftPointerStart.y);
      giftPointerStart = null;
      if (distance > 8) return;
      const rect = dom.canvas.getBoundingClientRect();
      this.giftPointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      );
      this.giftRaycaster.setFromCamera(this.giftPointer, this.camera);
      if (this.giftBox.intersect(this.giftRaycaster)) this.openGiftBox();
    });

    // 浏览器要求首次用户交互后才能出声；铃声和背景音乐默认开启，第一次点击
    // 或按键时静默解锁音频，不显示额外的声音开关。
    const unlockAudio = () => {
      this.audio.enable().catch(() => {});
      this.bgm.start();
      window.removeEventListener('pointerdown', unlockAudio, true);
      window.removeEventListener('keydown', unlockAudio, true);
    };
    window.addEventListener('pointerdown', unlockAudio, true);
    window.addEventListener('keydown', unlockAudio, true);

    window.addEventListener('resize', () => this.onResize());
    window.matchMedia('(pointer: coarse)').addEventListener?.('change', () => {
      this.updateCameraForViewport();
    });

    document.body.dataset.phase = this.phase;
    this.setStage('打开礼盒，让整棵树为你亮起', false);
  }

  initLoading() {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        dom.loading.classList.add('is-ready');
      });
    });
  }

  resetGiftBox() {
    if (!dom.giftBox) return;
    dom.giftBox.disabled = false;
    dom.giftBox.classList.remove('is-open');
  }

  openGiftBox() {
    if (this.phase !== 'wish' || this.isStarting) return;

    // 礼盒点击本身也是用户手势，确保音频上下文已解锁。
    this.audio.enable().catch(() => {});

    // 在第一时间切换状态并禁用按钮，避免连续点击重复触发。
    this.isStarting = true;
    this.phase = 'ascending';
    document.body.dataset.phase = this.phase;
    document.body.classList.add('gift-opening');
    this.completionScheduled = false;
    this.treeReveal = 0;
    this.tree.setReveal(0);

    dom.giftBox.disabled = true;
    dom.giftBox.classList.add('is-open');
    this.giftBox?.open();
    this.setStage('礼盒打开了，星光正从盒中升起', true);
    this.audio.play('wish');

    // 盒盖完全抬起需要 1.15 秒；等它真正开到位后星灯才出现，
    // 同一刻礼盒在 GiftBox3D 里淡出，避免开盖过程中就提前冒出第二盏灯。
    this.schedule(520, () => dom.wishDock.classList.add('is-leaving'));
    this.schedule(1200, () => this.beginOrb());
    this.schedule(1650, () => {
      dom.wishDock.classList.add('is-hidden');
      document.body.classList.remove('gift-opening');
    });
  }

  beginOrb() {
    if (this.phase !== 'ascending') return;
    this.orb = new WishOrb(this.scene, this.tree, this.activeDPR);
    this.orb.start();
    // 祝福不等到树完全生成才出现，而是从星灯上升开始就慢慢浮现。
    this.blessings.start();
    this.setStage('礼盒中的星光沿螺旋轨迹上升，圣诞树正在点亮', true);
  }

  schedule(delay, callback) {
    const token = this.runToken;
    const timer = window.setTimeout(() => {
      this.timers.delete(timer);
      if (token !== this.runToken) return;
      callback();
    }, delay);
    this.timers.add(timer);
    return timer;
  }

  clearTimers() {
    this.timers.forEach((timer) => window.clearTimeout(timer));
    this.timers.clear();
  }

  setStage(text, speaking = true) {
    dom.captionText.textContent = text;
    dom.stageCaption.classList.toggle('is-speaking', speaking);
  }

  showToast(message, duration = 1900) {
    window.clearTimeout(this.toastTimer);
    dom.toast.textContent = message;
    dom.toast.classList.add('is-visible');
    this.toastTimer = window.setTimeout(() => {
      dom.toast.classList.remove('is-visible');
    }, duration);
  }

  beginTreeComplete() {
    if (this.phase !== 'ascending') return;
    this.phase = 'treeComplete';
    document.body.dataset.phase = this.phase;
    this.completionScheduled = true;
    // 祝福在上升阶段已经逐渐出现；这里只把数量上限提到最终值，避免完成瞬间集中生成。
    this.blessings.setTreeProgress(1);
    // 圣诞树完全生成后，环绕夜空的远景烟花开始持续绽放。
    this.fireworks.start();
    this.audio.play('complete');
    this.setStage('星光抵达树梢，融进最亮的那颗星', true);
    this.orb?.beginMerge();

    // 树完成后稍作停留，直接进入持续祝福与重新开始入口。
    this.schedule(2600, () => this.finishExperience());
  }

  finishExperience() {
    if (this.phase !== 'treeComplete') return;
    this.phase = 'finished';
    document.body.dataset.phase = this.phase;
    // 祝福层不停止，树两侧的彩色祝福会一直渐入渐出。
    dom.finishedActions.hidden = false;
    this.setStage('祝福还在继续，愿你带着这份温柔向前', true);
  }

  resetExperience() {
    this.runToken += 1;
    this.clearTimers();
    window.clearTimeout(this.toastTimer);
    dom.toast.classList.remove('is-visible');

    this.phase = 'wish';
    document.body.dataset.phase = this.phase;
    this.isStarting = false;
    this.treeReveal = 0;
    this.lastCaptionPercent = -1;
    this.completionScheduled = false;

    if (this.orb) {
      this.orb.dispose();
      this.orb = null;
    }
    this.tree.setReveal(0);
    this.snowGround.setReveal(0);
    this.blessings.stopAndClear();
    this.fireworks.stopAndClear();
    this.giftBox?.reset();

    dom.wishDock.classList.remove('is-leaving', 'is-hidden');
    document.body.classList.remove('gift-opening');
    dom.finishedActions.hidden = true;
    dom.stageCaption.style.opacity = '';
    this.resetGiftBox();
    this.setStage('打开礼盒，让整棵树为你亮起', false);
    this.resetCamera();
    this.audio.play('click');

    if (!isCoarsePointer) {
      window.setTimeout(() => dom.giftBox.focus(), 120);
    }
  }

  resetCamera() {
    const mobile = window.innerWidth < 760;
    this.camera.position.set(0, mobile ? 7.6 : 7.3, mobile ? 23.0 : 18.8);
    this.controls.target.set(0, 5.05, 0);
    this.controls.update();
  }

  updateCameraForViewport() {
    const aspect = window.innerWidth / window.innerHeight;
    const portrait = aspect < 0.78;
    const nextMode = portrait ? 'portrait' : 'landscape';
    if (this.cameraMode !== nextMode) {
      this.cameraMode = nextMode;
      if (this.phase === 'wish') {
        if (portrait) {
          this.camera.fov = 56;
          this.camera.position.set(0, 7.6, 23.0);
        } else {
          this.camera.fov = 46;
          this.camera.position.set(0, 7.3, 18.8);
        }
        this.controls.target.set(0, 5.05, 0);
        this.camera.updateProjectionMatrix();
        this.controls.update();
      } else {
        this.camera.fov = portrait ? 56 : 46;
        this.camera.updateProjectionMatrix();
      }
    }
  }

  onResize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.camera.aspect = width / height;
    this.updateCameraForViewport();
    this.giftBox?.setViewport(width < 760);

    this.renderer.setPixelRatio(this.activeDPR);
    this.renderer.setSize(width, height);
    this.composer.setPixelRatio(this.activeDPR);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
    this.backdrop.redraw(width, height);
    this.updatePixelRatioUniforms(this.activeDPR);
  }

  updatePixelRatioUniforms(pixelRatio) {
    this.stars.setPixelRatio(pixelRatio);
    this.snow.setPixelRatio(pixelRatio);
    this.tree.setPixelRatio(pixelRatio);
    this.snowGround.setPixelRatio(pixelRatio);
    this.fireworks.setPixelRatio(pixelRatio);
    if (this.orb) this.orb.setPixelRatio(pixelRatio);
  }

  downgradeForPerformance() {
    if (this.downgraded) return;
    this.downgraded = true;
    this.activeDPR = 1;
    this.renderer.setPixelRatio(1);
    this.composer.setPixelRatio(1);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.bloomPass.strength *= 0.68;
    this.stars.reduce(0.65);
    this.snow.reduce(0.55);
    this.tree.reduce(0.6);
    this.fireworks.reduce(0.6);
    this.updatePixelRatioUniforms(1);
    this.showToast('已自动降低部分粒子与分辨率，优先保持流畅');
  }

  updateAscending(dt) {
    if (!this.orb) return;
    const target = this.orb.getReveal();
    this.treeReveal = damp(this.treeReveal, target, 6.2, dt);
    // 树的生长进度直接控制祝福的稀疏程度，越高允许同时出现的祝福越多。
    this.blessings.setTreeProgress(this.treeReveal);
    const percent = Math.floor(this.orb.progress * 100);
    if (percent !== this.lastCaptionPercent && percent % 5 === 0) {
      this.lastCaptionPercent = percent;
      if (this.phase === 'ascending') {
        this.setStage(`星光沿螺旋上升 · 树已亮起 ${percent}%`, true);
      }
    }

    if (this.orb.progress >= 1 && !this.completionScheduled) {
      this.beginTreeComplete();
    }
  }

  animate(timestamp) {
    requestAnimationFrame(this.animate);
    const rawDelta = this.clock.getDelta();
    const dt = Math.min(rawDelta, 0.05);
    const time = this.clock.elapsedTime;

    if (!document.hidden && rawDelta > 0.001 && rawDelta < 0.25) {
      const instantaneousFps = 1 / rawDelta;
      this.fpsSmoothed = lerp(this.fpsSmoothed, instantaneousFps, 0.045);
      this.perfElapsed += rawDelta;
      if (this.perfElapsed > 7 && this.perfElapsed < 12 && !this.downgraded && this.fpsSmoothed < 44) {
        this.downgradeForPerformance();
      }
    }

    this.stars.update(time, dt);
    this.snow.update(time);
    this.aurora.update(time);
    // 低雾缓慢漂移，给纸面背景一点空气流动。
    this.environment.mists.forEach((mist, index) => {
      if (mist.userData.baseX === undefined) {
        mist.userData.baseX = mist.position.x;
        mist.userData.baseOpacity = mist.material.opacity;
      }
      mist.position.x = mist.userData.baseX + Math.sin(time * 0.055 + index * 1.4) * 2.4;
      mist.material.opacity = mist.userData.baseOpacity * (0.72 + 0.28 * Math.sin(time * 0.11 + index * 1.2));
    });
    this.tree.update(dt, time);
    this.giftBox?.update(dt, time);

    if (this.phase === 'ascending') {
      this.orb?.update(dt, time);
      this.updateAscending(dt);
    } else if (this.phase !== 'wish') {
      this.treeReveal = damp(this.treeReveal, 1, 4.5, dt);
      this.orb?.update(dt, time);
    }

    this.tree.setReveal(this.treeReveal);
    this.snowGround.update(time, this.treeReveal);
    this.fireworks.update(dt, time);

    this.controls.update();
    this.renderer.info.reset();
    this.composer.render();
  }
}

/* =========================================================================
 * 11. 启动
 * ========================================================================= */

const app = new ChristmasApp();
window.__xmasApp = app;

/** 3D 和 2D 兼容模式都无法启动时，给出可执行的浏览器建议。 */
function showInitFailure(error) {
  const loader = document.getElementById('scene-loading');
  if (loader) {
    loader.classList.add('is-error');
    const title = loader.querySelector('p');
    const hint = loader.querySelector('span');
    if (title) title.textContent = '无法启动圣诞树';
    if (hint) hint.textContent = '当前浏览器未启用 WebGL，请改用 Chrome、Safari 或微信打开';
  }
  console.warn('[ChristmasWish3D] init failed:', error);
}

const force2D = new URLSearchParams(window.location.search).get('mode') === '2d';

try {
  // ?mode=2d 用于验收兼容模式；正常访问仍优先使用完整的 3D 场景。
  if (force2D) throw new Error('已通过参数请求 2D 模式');
  app.init();
} catch (error) {
  // 系统浏览器没有 WebGL 时，自动切换到只依赖 Canvas 2D 的轻量模式。
  console.warn('[ChristmasWish3D] 3D 初始化失败，尝试 2D 模式:', error);
  import('./fallback2d.js?v=20261211-2')
    .then(({ startFallback }) => {
      if (!startFallback()) showInitFailure(error);
    })
    .catch((fallbackError) => {
      console.warn('[ChristmasWish3D] 2D 兼容模式也失败:', fallbackError);
      showInitFailure(fallbackError);
    });
}
