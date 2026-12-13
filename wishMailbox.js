/**
 * 星河圣诞树 · 心愿邮箱
 * ------------------------------------------------------------
 * 说明：
 * - 许愿文本保存在当前浏览器的 localStorage 中，用来实现“每个浏览器只能点亮一次”。
 * - 配置了 cloudConfig.js 后，心愿会匿名同步到 Supabase，所有访客共享同一个邮箱；
 *   没有配置或网络不可用时，自动退回“内置示例 + 本机心愿”的本地模式。
 * - 邮箱只展示心愿内容，不显示名字、账号或时间；自己的心愿会高亮。
 * - 这个文件同时被 main.js（3D）与 fallback2d.js（2D）引用，保证两种模式行为一致。
 */

import {
  isCloudReady,
  getCachedCloudWishes,
  getCloudStatus,
  refreshCloudWishes,
  publishCloudWish,
  createCloudId,
} from './cloudMailbox.js?v=20261213-3';

/** 本地存储键：只保存一条当前用户的心愿。 */
const STORAGE_KEY = 'xmas-wish-mailbox-v1';

/** 苹果祝福次数的本地存储键；用于上线后的“每人 5 次”限制。 */
const BLESSING_KEY = 'xmas-apple-blessings-v1';

/** 每个浏览器最多可以送出 5 次苹果祝福。 */
const MAX_APPLE_BLESSINGS = 5;

/**
 * 苹果祝福次数限制开关。
 * 当前按用户要求不限次数；以后若需要恢复“每人 5 次”，
 * 把这里改成 true 即可，计数本身仍会记录，切换后无需清空数据。
 */
const APPLE_BLESSING_LIMIT_ENABLED = false;

/** 心愿最多 30 个字符，与输入框限制保持一致。 */
const MAX_WISH_CHARS = 30;

/**
 * 示例心愿。
 * 这些是“别人希望自己得到什么”的具体愿望，不是祝福别人的话。
 * 尽量不用“希望”“想要”这类模板开头，写得更像真人随手记下的小目标。
 * 邮箱只展示心愿内容本身，不显示任何名字或时间。
 */
const SAMPLE_WISHES = [
  '今年一定要抢到那张前排的演唱会门票。',
  '攒够年假，去北海道看一次雪。',
  '换工作以后，最好别再天天加班了。',
  '给妈妈买一件不便宜的大衣。',
  '把拖了两年的驾照考下来。',
  '明年搬进有落地窗的小房子。',
  '养一只橘猫，名字都想好了。',
  '和喜欢的人一起去看跨年烟花。',
  '把牙套摘掉，拍一张不用抿嘴的照片。',
  '学会游泳，别再怕水了。',
  '给爸爸换一台不卡的手机。',
  '存够钱，带全家去一次海边。',
];

/** 每封心愿卡片的点缀色，保持低饱和，避免和树上的彩灯抢画面。 */
const MAIL_ACCENTS = ['#ffd98c', '#9fe8ff', '#ffb3c7', '#c3b5ff', '#a8f0c6', '#ffc09f'];

let mounted = false;
let elements = null;
let closeTimer = 0;
let lastFocused = null;

/** 正在进行的云端刷新，避免重复请求。 */
let cloudRefreshPromise = null;

/**
 * 把任意文本裁剪成最多 30 个“字素”（兼容 emoji 与中文）。
 * 与页面输入框的限制逻辑一致，避免保存时把 emoji 截成半个。
 */
function limitText(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  try {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' });
      let result = '';
      let count = 0;
      for (const part of segmenter.segment(clean)) {
        if (count >= MAX_WISH_CHARS) break;
        result += part.segment;
        count += 1;
      }
      return result;
    }
  } catch {
    // 个别旧浏览器不支持 Intl.Segmenter，退回到按码点裁剪。
  }
  return Array.from(clean).slice(0, MAX_WISH_CHARS).join('');
}

/** 读取当前浏览器已保存的心愿；没有或损坏时返回 null。 */
export function getSavedWish() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data.text !== 'string') return null;
    const text = limitText(data.text);
    if (!text) return null;
    return {
      text,
      savedAt: Number(data.savedAt) || 0,
      cloudId: typeof data.cloudId === 'string' ? data.cloudId : '',
      cloudSynced: Boolean(data.cloudSynced),
    };
  } catch {
    return null;
  }
}

/** 写回本机心愿记录；存储不可用时静默忽略。 */
function writeSavedWish(data) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // 隐私模式或存储已满时忽略，不影响许愿动画。
  }
}

/**
 * 把心愿同步到云端，并在成功后把本机记录标记为已同步。
 * 失败不弹错，只在邮箱底部提示云端暂不可用，下次打开时再试。
 */
function syncWishToCloud(data) {
  if (!isCloudReady() || !data || !data.text) return;
  if (!data.cloudId) data.cloudId = createCloudId();

  publishCloudWish(data.text, data.cloudId).then((result) => {
    if (!result.ok) {
      updateCloudNote();
      return;
    }

    const latest = getSavedWish();
    if (latest && latest.text === data.text) {
      writeSavedWish({
        ...latest,
        cloudId: data.cloudId,
        cloudSynced: true,
      });
    }

    if (elements) renderList();
    updateBadge();
    updateCloudNote();
  });
}

/**
 * 保存用户心愿。
 * 保存成功后邮箱按钮上的数字会同步更新；
 * 浏览器禁用存储时返回 null，页面仍可继续播放动画。
 * 配置了云端时会异步投递，不阻塞点亮动画。
 */
export function saveWish(text) {
  const clean = limitText(text);
  if (!clean) return null;

  const data = {
    text: clean,
    savedAt: Date.now(),
    cloudId: createCloudId(),
    cloudSynced: false,
  };

  writeSavedWish(data);
  updateBadge();

  // 没有网络或没有配置时，这里会立刻返回，页面保持原来的本地行为。
  syncWishToCloud(data);

  return data;
}

/**
 * 页面加载时补投：如果上次因为网络问题没有同步成功，
 * 用同一个 cloudId 重试，不会在云端产生重复心愿。
 */
function syncPendingWish() {
  if (!isCloudReady()) return;
  const saved = getSavedWish();
  if (!saved) return;

  if (!saved.cloudId) {
    saved.cloudId = createCloudId();
    writeSavedWish(saved);
  }

  if (!saved.cloudSynced) syncWishToCloud(saved);
}

/**
 * 刷新云端心愿，并在完成后重新渲染邮箱。
 * 未配置云端时直接返回空数组；网络失败时保留上一次缓存。
 */
function refreshCloud(force = false) {
  if (!isCloudReady()) {
    updateCloudNote();
    return Promise.resolve([]);
  }

  if (cloudRefreshPromise && !force) return cloudRefreshPromise;

  cloudRefreshPromise = refreshCloudWishes({ force })
    .then(() => {
      if (elements) renderList();
      updateBadge();
      updateCloudNote();
    })
    .finally(() => {
      cloudRefreshPromise = null;
    });

  return cloudRefreshPromise;
}

/** 根据是否配置云端、是否同步失败，更新邮箱底部的说明文字。 */
function updateCloudNote() {
  const note = document.getElementById('mailbox-cloud-note');
  if (!note) return;

  if (!isCloudReady()) {
    note.textContent = '共享邮箱暂时不可用，请稍后重试';
    note.classList.add('is-offline');
    note.classList.remove('is-cloud');
    return;
  }

  const status = getCloudStatus();
  if (status.error) {
    note.textContent = '共享邮箱 · 云端暂时不可用，先显示缓存内容，稍后会自动重试';
    note.classList.add('is-cloud', 'is-offline');
    return;
  }

  note.textContent = '共享邮箱 · 心愿会匿名同步到云端，所有访客可见';
  note.classList.add('is-cloud');
  note.classList.remove('is-offline');
}

/**
 * 随机取一封“别人的心愿”给苹果互动使用。
 * 有云端真实心愿时优先使用真实心愿，不足时退回内置示例；
 * 不返回当前用户自己的心愿，excludeText 用于避免连续两次看到同一封。
 */
export function getRandomOtherWish(excludeText = '') {
  const own = getSavedWish();

  const cloudPool = getCachedCloudWishes()
    .map((wish) => wish.text)
    .filter((text) => {
      if (!text || text === excludeText) return false;
      if (own && text === own.text) return false;
      return true;
    });

  if (cloudPool.length) {
    return cloudPool[Math.floor(Math.random() * cloudPool.length)] || '';
  }

  const pool = SAMPLE_WISHES.filter((wish) => {
    if (wish === excludeText) return false;
    if (own && wish === own.text) return false;
    return true;
  });
  const source = pool.length ? pool : SAMPLE_WISHES;
  return source[Math.floor(Math.random() * source.length)] || '';
}

/** 读取当前浏览器已经送出的苹果祝福次数。 */
export function getAppleBlessingCount() {
  try {
    const raw = window.localStorage.getItem(BLESSING_KEY);
    if (!raw) return 0;
    const data = JSON.parse(raw);
    const count = Number(data && data.count);
    return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  } catch {
    return 0;
  }
}

/** 判断当前浏览器是否还能继续送出苹果祝福。测试阶段始终返回 true。 */
export function canSendAppleBlessing() {
  if (!APPLE_BLESSING_LIMIT_ENABLED) return true;
  return getAppleBlessingCount() < MAX_APPLE_BLESSINGS;
}

/** 记录一次苹果祝福，返回累计次数。 */
export function recordAppleBlessing() {
  const count = getAppleBlessingCount() + 1;
  try {
    window.localStorage.setItem(
      BLESSING_KEY,
      JSON.stringify({ count, blessedAt: Date.now() })
    );
  } catch {
    // 隐私模式禁用存储时忽略，不影响互动效果。
  }
  return count;
}

/**
 * 计算邮箱里实际会展示的内容：
 * 自己的心愿 + 云端真实心愿 + 补足数量的内置示例。
 * 真实心愿足够多时不再显示示例，避免列表越来越长。
 */
function buildMailboxEntries() {
  const own = getSavedWish();
  const seen = new Set(own ? [own.text] : []);

  const cloud = [];
  for (const wish of getCachedCloudWishes()) {
    if (!wish || !wish.text || seen.has(wish.text)) continue;
    seen.add(wish.text);
    cloud.push(wish);
  }

  // 以 12 条为基准补齐；如果云端已经超过 12 条，就全部展示真实心愿。
  const target = Math.max(SAMPLE_WISHES.length, cloud.length);
  const samples = [];
  for (const wish of SAMPLE_WISHES) {
    if (cloud.length + samples.length >= target) break;
    if (seen.has(wish)) continue;
    seen.add(wish);
    samples.push(wish);
  }

  return { own, cloud, samples };
}

/** 当前邮箱总封数 = 自己的心愿 + 云端真实心愿 + 补足的内置示例。 */
function getTotalCount() {
  const { own, cloud, samples } = buildMailboxEntries();
  return cloud.length + samples.length + (own ? 1 : 0);
}

/** 更新顶栏邮箱按钮上的数字。 */
function updateBadge() {
  if (!elements || !elements.count) return;
  elements.count.textContent = String(getTotalCount());
  elements.count.classList.toggle('is-own', !!getSavedWish());
}

let skiesDecorated = false;

/**
 * 给邮箱和苹果祝福弹窗铺一层动态星空与落雪。
 * 雪花使用真正的雪花字符并在下落时旋转，不使用圆点。
 * 两个弹窗共用同一套装饰，重复调用不会重复生成节点。
 */
export function initPanelSkies() {
  if (skiesDecorated) return;
  skiesDecorated = true;

  const snowGlyphs = ['❄', '❅', '❆'];
  document.querySelectorAll('.panel-sky').forEach((sky) => {
    if (sky.childElementCount) return;

    // 发光星星：大部分是细小的圆点，少量用四角星提亮。
    for (let i = 0; i < 16; i += 1) {
      const glyph = i % 4 === 0;
      const star = document.createElement('span');
      star.className = glyph ? 'sky-star is-glyph' : 'sky-star';
      if (glyph) star.textContent = '✦';
      star.style.left = `${8 + Math.random() * 84}%`;
      star.style.top = `${6 + Math.random() * 88}%`;
      star.style.setProperty('--size', `${glyph ? 7 + Math.random() * 5 : 2 + Math.random() * 2.4}px`);
      star.style.setProperty('--duration', `${2.8 + Math.random() * 3.4}s`);
      star.style.setProperty('--delay', `${-Math.random() * 6}s`);
      sky.appendChild(star);
    }

    // 雪花：使用雪花字符，尺寸更大一些，边落边缓慢旋转。
    for (let i = 0; i < 14; i += 1) {
      const flake = document.createElement('span');
      flake.className = 'sky-snow';
      flake.textContent = snowGlyphs[i % snowGlyphs.length];
      flake.style.setProperty('--x', `${4 + Math.random() * 92}%`);
      flake.style.setProperty('--size', `${12 + Math.random() * 10}px`);
      flake.style.setProperty('--duration', `${8 + Math.random() * 7}s`);
      flake.style.setProperty('--delay', `${-Math.random() * 15}s`);
      flake.style.setProperty('--drift', `${-20 + Math.random() * 40}px`);
      flake.style.setProperty('--spin', `${-180 + Math.random() * 360}deg`);
      sky.appendChild(flake);
    }
  });
}

/** 创建一封示例心愿卡片，只展示心愿内容。 */
function createSampleCard(wish, index) {
  const card = document.createElement('article');
  card.className = 'mail-card';
  card.setAttribute('role', 'listitem');
  card.style.setProperty('--mail-accent', MAIL_ACCENTS[index % MAIL_ACCENTS.length]);

  const text = document.createElement('p');
  text.className = 'mail-text';
  text.textContent = wish;

  card.append(text);
  return card;
}

/** 创建当前用户自己的心愿卡片，使用金色高亮并置顶显示，不附带任何名字。 */
function createOwnCard(wish) {
  const card = document.createElement('article');
  card.className = 'mail-card is-own';
  card.setAttribute('role', 'listitem');
  card.style.setProperty('--mail-accent', '#ffd98c');

  const text = document.createElement('p');
  text.className = 'mail-text';
  // 使用 textContent 写入用户文字，避免任何 HTML 注入。
  text.textContent = wish.text;

  card.append(text);
  return card;
}

/** 每次打开邮箱或云端刷新后重新渲染列表。 */
function renderList() {
  if (!elements) return;
  const list = elements.list;
  list.textContent = '';

  const { own, cloud, samples } = buildMailboxEntries();

  // 自己的心愿永远置顶并保持金色高亮。
  if (own) list.appendChild(createOwnCard(own));

  // 云端真实心愿按投递时间倒序展示，不显示任何身份或时间。
  cloud.forEach((wish, index) => {
    list.appendChild(createSampleCard(wish.text, index));
  });

  // 真实心愿不足 12 封时，用内置示例补足，让邮箱看起来不会太空。
  samples.forEach((wish, index) => {
    list.appendChild(createSampleCard(wish, cloud.length + index));
  });

  if (elements.total) {
    elements.total.textContent = String(getTotalCount());
  }
  updateBadge();
  updateCloudNote();
}

/** 把键盘焦点限制在邮箱面板内，Esc 关闭。 */
function handleKeydown(event) {
  if (!elements || elements.modal.hidden) return;

  if (event.key === 'Escape') {
    event.preventDefault();
    closeMailbox();
    return;
  }

  if (event.key !== 'Tab') return;
  const focusables = elements.panel.querySelectorAll(
    'button, [href], input, textarea, select, [tabindex]:not([tabindex="-1"])'
  );
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

/** 打开心愿邮箱。 */
export function openMailbox() {
  if (!mounted) initMailbox();
  if (!elements) return;

  window.clearTimeout(closeTimer);
  lastFocused = document.activeElement;
  renderList();
  // 先显示缓存内容，再在后台刷新云端；刷新完成会自动重绘列表。
  void refreshCloud();

  elements.modal.hidden = false;
  // 下一帧再加 is-open，让面板有淡入与上浮的过渡。
  window.requestAnimationFrame(() => {
    elements.modal.classList.add('is-open');
    elements.close.focus();
  });
}

/** 关闭心愿邮箱，并把焦点还给打开它的按钮。 */
export function closeMailbox() {
  if (!elements || elements.modal.hidden) return;
  elements.modal.classList.remove('is-open');
  window.clearTimeout(closeTimer);
  closeTimer = window.setTimeout(() => {
    elements.modal.hidden = true;
    if (lastFocused && typeof lastFocused.focus === 'function') {
      lastFocused.focus();
    }
    lastFocused = null;
  }, 220);
}

let restoreHandler = null;
let restoreBound = false;

/**
 * 二次进入页面时显示“手动点亮”按钮。
 * - handler 由 3D 或 2D 模式传入，点击按钮时才真正开始点亮动画。
 * - 只绑定一次 click 事件，并始终调用最新传入的 handler，兼容 3D 失败后切到 2D 的情况。
 *
 * @returns {boolean} 是否显示了点亮按钮
 */
export function initRestoreButton(handler) {
  restoreHandler = typeof handler === 'function' ? handler : null;

  const panel = document.getElementById('wish-restore');
  const button = document.getElementById('wish-restore-btn');
  if (!panel || !button) return false;

  // 没有保存过心愿时，这个按钮不需要出现。
  if (!getSavedWish()) {
    panel.hidden = true;
    return false;
  }

  panel.hidden = false;

  if (!restoreBound) {
    restoreBound = true;
    button.addEventListener('click', () => {
      if (!getSavedWish()) return;
      panel.hidden = true;
      if (restoreHandler) restoreHandler();
    });
  }

  return true;
}

/**
 * 初始化邮箱按钮与弹窗。
 * 3D、2D 两套流程都会调用；用 mounted 标记保证只绑定一次事件。
 */
export function initMailbox() {
  if (mounted) return;

  const button = document.getElementById('mailbox-btn');
  const modal = document.getElementById('mailbox-modal');
  const panel = modal ? modal.querySelector('.mailbox-panel') : null;
  const list = document.getElementById('mailbox-list');
  const close = document.getElementById('mailbox-close');
  if (!button || !modal || !panel || !list || !close) return;

  elements = {
    button,
    modal,
    panel,
    list,
    close,
    count: document.getElementById('mailbox-count'),
    total: document.getElementById('mailbox-total'),
  };

  button.addEventListener('click', openMailbox);
  close.addEventListener('click', closeMailbox);
  modal.querySelectorAll('[data-mailbox-close]').forEach((node) => {
    node.addEventListener('click', closeMailbox);
  });
  window.addEventListener('keydown', handleKeydown);

  initPanelSkies();
  mounted = true;

  updateBadge();
  updateCloudNote();

  // 上次没同步成功的心愿先补投，再拉取所有人的最新心愿。
  syncPendingWish();
  void refreshCloud();
}
