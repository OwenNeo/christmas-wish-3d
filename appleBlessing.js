/**
 * 星河圣诞树 · 苹果祝福互动
 * ------------------------------------------------------------
 * 圣诞树点亮后，敲击同一个苹果三次，会从心愿邮箱里随机取一封别人的心愿，
 * 展示在弹窗里；点击“送出祝福”后，被敲击的苹果会持续发光。
 *
 * 说明：
 * - 这里只负责弹窗、提示和祝福按钮，不关心 3D 还是 2D；
 * - 苹果的命中检测、发光效果由 main.js / fallback2d.js 各自实现；
 * - 心愿内容来自云端共享邮箱，未配置云端时退回 wishMailbox.js 的内置示例；
 *   两种来源都不包含任何身份信息；
 * - 祝福次数保存在本地，测试阶段暂不限制，上线时可统一启用每人 5 次。
 */

import {
  getRandomOtherWish,
  canSendAppleBlessing,
  recordAppleBlessing,
  initPanelSkies,
} from './wishMailbox.js?v=20261213-14';

const HINT_DURATION = 3000;
const CLOSE_DELAY = 180;
// 祝福送出去后快速收起弹窗，让用户马上看到苹果持续亮起的效果。
const SENT_CLOSE_DELAY = 300;

let elements = null;
let mounted = false;
let closeTimer = 0;
let hintTimer = 0;
let sentTimer = 0;
let lastFocused = null;
let lastWishText = '';
let activeOnBless = null;
let activeOnLimit = null;
let sending = false;

/** 缓存弹窗元素；页面结构不完整时返回 false，不影响圣诞树主流程。 */
function cacheElements() {
  const modal = document.getElementById('apple-wish-modal');
  const panel = modal ? modal.querySelector('.apple-wish-panel') : null;
  const text = document.getElementById('apple-wish-text');
  const status = document.getElementById('apple-wish-status');
  const bless = document.getElementById('apple-wish-bless');
  const label = document.getElementById('apple-wish-bless-label');
  if (!modal || !panel || !text || !status || !bless || !label) return false;

  elements = {
    modal,
    panel,
    text,
    status,
    bless,
    label,
    hint: document.getElementById('apple-hint'),
  };
  return true;
}

function handleKeydown(event) {
  if (!elements || elements.modal.hidden) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    closeAppleWish();
  }
}

/**
 * 点击“送出祝福”：
 * - 先记录次数，再触发苹果发光回调；
 * - 按钮变为已送达状态，稍后自动关闭弹窗，让用户能看到苹果的光。
 */
function handleBlessClick() {
  if (!elements || sending) return;
  if (!canSendAppleBlessing()) {
    activeOnLimit?.();
    closeAppleWish();
    return;
  }

  sending = true;
  recordAppleBlessing();
  elements.bless.disabled = true;
  elements.label.textContent = '祝福已送出';
  elements.status.textContent = '愿这份心意被温柔接住';
  elements.panel.classList.add('is-sent');
  activeOnBless?.();

  window.clearTimeout(sentTimer);
  sentTimer = window.setTimeout(() => {
    closeAppleWish();
  }, SENT_CLOSE_DELAY);
}

/**
 * 初始化苹果心愿弹窗；3D 和 2D 模式都会调用，内部保证只绑定一次。
 * @returns {boolean} DOM 是否准备完成
 */
export function initAppleBlessingUI() {
  if (mounted) return true;
  if (!cacheElements()) return false;

  elements.modal.querySelectorAll('[data-apple-close]').forEach((node) => {
    node.addEventListener('click', closeAppleWish);
  });
  elements.bless.addEventListener('click', handleBlessClick);
  window.addEventListener('keydown', handleKeydown);
  initPanelSkies();

  mounted = true;
  return true;
}

/**
 * 敲击苹果三次后打开一封别人的心愿。
 * @param {object} options
 * @param {Function} options.onBless 点击祝福按钮后的回调（让苹果发光）
 * @param {Function} options.onLimit 达到 5 次上限时的回调
 * @returns {boolean} 是否成功打开
 */
export function openAppleWish(options = {}) {
  activeOnBless = typeof options.onBless === 'function' ? options.onBless : null;
  activeOnLimit = typeof options.onLimit === 'function' ? options.onLimit : null;

  if (!mounted && !initAppleBlessingUI()) {
    activeOnBless = null;
    activeOnLimit = null;
    return false;
  }

  if (!canSendAppleBlessing()) {
    activeOnLimit?.();
    activeOnBless = null;
    activeOnLimit = null;
    return false;
  }

  const wish = getRandomOtherWish(lastWishText);
  if (!wish) {
    activeOnBless = null;
    activeOnLimit = null;
    return false;
  }

  lastWishText = wish;
  sending = false;
  elements.text.textContent = wish;
  elements.status.textContent = '';
  elements.bless.disabled = false;
  elements.label.textContent = '送出祝福';
  elements.panel.classList.remove('is-sent');

  window.clearTimeout(closeTimer);
  window.clearTimeout(sentTimer);
  lastFocused = document.activeElement;
  elements.modal.hidden = false;
  window.requestAnimationFrame(() => {
    elements.modal.classList.add('is-open');
    // 没有关闭按钮，打开后把焦点放在祝福按钮上，Esc 或点击背景仍可退出。
    elements.bless.focus();
  });
  return true;
}

/** 关闭苹果心愿弹窗，并把焦点还给触发它的元素。 */
export function closeAppleWish() {
  if (!elements || elements.modal.hidden) return;
  elements.modal.classList.remove('is-open');
  window.clearTimeout(closeTimer);
  window.clearTimeout(sentTimer);
  closeTimer = window.setTimeout(() => {
    elements.modal.hidden = true;
    if (lastFocused && typeof lastFocused.focus === 'function') {
      lastFocused.focus();
    }
    lastFocused = null;
    activeOnBless = null;
    activeOnLimit = null;
  }, CLOSE_DELAY);
}

/**
 * 树点亮后显示 3 秒操作提示。
 * 多次调用会重新计时，但不会叠加多个提示。
 */
export function showAppleHint() {
  const hint = elements?.hint || document.getElementById('apple-hint');
  if (!hint) return;

  window.clearTimeout(hintTimer);
  hint.classList.add('is-visible');
  hintTimer = window.setTimeout(() => {
    hint.classList.remove('is-visible');
  }, HINT_DURATION);
}
