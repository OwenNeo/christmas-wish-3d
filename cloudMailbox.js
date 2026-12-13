/**
 * 星河圣诞树 · 共享心愿邮箱云端模块
 * ------------------------------------------------------------
 * 通过 Supabase 的 REST 接口读写 public.xmas_wishes 表，
 * 不引入任何第三方 SDK，只用浏览器原生 fetch。
 *
 * 设计原则：
 * - 未配置 cloudConfig.js 时完全静默，所有函数都按“没有云端”处理；
 * - 任何网络错误都不会抛到页面主流程，邮箱自动退回本机心愿和缓存；
 * - 只读写心愿文本、创建时间和随机 UUID，不保存名字、账号或设备信息；
 * - 同一封心愿用本地生成的 UUID 作为主键，失败重试不会重复插入。
 */

import { CLOUD_CONFIG, isCloudConfigured } from './cloudConfig.js?v=20261213-2';

/** 最近一次成功拉取的心愿列表（去重后的对象数组）。 */
let cachedWishes = [];

/** 上一次成功拉取的时间戳；用于避免频繁请求。 */
let lastFetchAt = 0;

/** 正在进行的拉取请求，保证同一时间只发一次。 */
let inFlight = null;

/** 上一次请求的错误；成功后清空。 */
let lastError = null;

function apiBase() {
  return CLOUD_CONFIG.url.trim().replace(/\/+$/, '');
}

function authHeaders(extra = {}) {
  const key = CLOUD_CONFIG.anonKey.trim();
  const headers = {
    apikey: key,
    ...extra,
  };

  // 旧版 anon key 是 JWT，带上 Authorization 兼容传统用法；
  // 新版 sb_publishable_... 只需要 apikey，避免被当成用户 JWT 拒绝。
  if (key.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${key}`;
  }

  return headers;
}

/** 带超时的 fetch，防止网络卡住时页面一直等待。 */
async function fetchWithTimeout(url, options = {}) {
  const timeout = Math.max(1500, Number(CLOUD_CONFIG.timeout) || 9000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      cache: 'no-store',
    });
  } finally {
    clearTimeout(timer);
  }
}

/** 把 PostgREST 返回的一行整理成页面使用的格式。 */
function normalizeWish(row) {
  if (!row || typeof row !== 'object') return null;
  let text = String(row.text || '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  // 云端旧数据可能带句末句号，展示前统一去掉；英文句点保留。
  text = text.replace(/[。．]$/, '').trim();
  if (!text) return null;
  return {
    id: String(row.id || ''),
    // 少量极长的异常数据只截断展示，不影响页面布局。
    text: text.slice(0, 200),
    createdAt: row.created_at || '',
  };
}

/** 当前是否有可用的云端配置。 */
export function isCloudReady() {
  return isCloudConfigured();
}

/** 返回最近一次成功拉取的云端心愿（副本）。 */
export function getCachedCloudWishes() {
  return cachedWishes.slice();
}

/** 返回云端同步状态，供页面显示提示文字。 */
export function getCloudStatus() {
  return {
    configured: isCloudConfigured(),
    loading: Boolean(inFlight),
    error: lastError,
    lastFetchAt,
    count: cachedWishes.length,
  };
}

/**
 * 拉取云端心愿。
 * - force=false 时，30 秒内重复调用直接返回缓存；
 * - 请求进行中时复用同一个 Promise，不会并发请求；
 * - 失败时保留上一次缓存，并记录 lastError。
 */
export function refreshCloudWishes(options = {}) {
  if (!isCloudConfigured()) return Promise.resolve([]);

  const force = Boolean(options.force);
  if (inFlight) return inFlight;
  if (!force && lastFetchAt && Date.now() - lastFetchAt < 30000) {
    return Promise.resolve(cachedWishes.slice());
  }

  const table = encodeURIComponent(CLOUD_CONFIG.table || 'xmas_wishes');
  const limit = Math.max(1, Math.min(500, Number(CLOUD_CONFIG.maxWishes) || 200));
  const url =
    `${apiBase()}/rest/v1/${table}` +
    `?select=id,text,created_at&order=created_at.desc&limit=${limit}`;

  inFlight = (async () => {
    try {
      const response = await fetchWithTimeout(url, {
        headers: authHeaders({ Accept: 'application/json' }),
      });

      if (!response.ok) {
        throw new Error(`云端返回 HTTP ${response.status}`);
      }

      const rows = await response.json();
      const seen = new Set();
      const next = [];

      for (const row of Array.isArray(rows) ? rows : []) {
        const wish = normalizeWish(row);
        if (!wish) continue;
        // 以文本去重，避免同一封心愿被重复投递时出现多张卡片。
        if (seen.has(wish.text)) continue;
        seen.add(wish.text);
        next.push(wish);
      }

      // 如果刷新请求发出后又成功投递了一条心愿，响应里可能还没有它；
      // 把本地新增的记录合并进来，避免刚写下的心愿短暂消失。
      // 同一条 id 已经出现在响应里时，旧缓存必须丢弃：后台修正文字后，
      // 否则旧文字会被当成“新投递”重新合并回来。
      const fetchedIds = new Set(next.map((wish) => wish.id).filter(Boolean));
      const fresh = cachedWishes.filter(
        (wish) =>
          wish.text &&
          !seen.has(wish.text) &&
          !(wish.id && fetchedIds.has(wish.id))
      );

      cachedWishes = [...fresh, ...next].slice(0, limit);
      lastFetchAt = Date.now();
      lastError = null;
    } catch (error) {
      // 保留旧缓存，页面继续可用；下次打开邮箱时会再试。
      lastError = error;
    } finally {
      inFlight = null;
    }

    return cachedWishes.slice();
  })();

  return inFlight;
}

/** 浏览器没有 crypto.randomUUID 时的兜底实现。 */
function createUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // RFC 4122 version 4 的简化实现，只在非常旧的浏览器里使用。
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** 生成一封心愿的云端主键；同一次投递重试时复用，避免重复插入。 */
export function createCloudId() {
  return createUuid();
}

/**
 * 把心愿投递到云端。
 * @param {string} text 心愿文本
 * @param {string} [cloudId] 本地生成的 UUID；不传则新建
 * @returns {Promise<{ok:boolean, id:string, skipped?:boolean, status?:number, error?:Error}>}
 */
export async function publishCloudWish(text, cloudId) {
  if (!isCloudConfigured()) return { ok: false, id: '', skipped: true };

  // 本地输入框已经按 30 个字素裁剪；这里清理空白并去掉句末中文句号。
  const clean = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[。．]$/, '')
    .trim();
  if (!clean) return { ok: false, id: '', skipped: true };

  const id = cloudId || createUuid();
  const table = encodeURIComponent(CLOUD_CONFIG.table || 'xmas_wishes');
  const url = `${apiBase()}/rest/v1/${table}?on_conflict=id`;

  try {
    const response = await fetchWithTimeout(url, {
      method: 'POST',
      headers: authHeaders({
        'Content-Type': 'application/json',
        // 同一个 UUID 重试时直接忽略冲突，不会在控制台留下 409 报错。
        Prefer: 'resolution=ignore-duplicates,return=minimal',
      }),
      body: JSON.stringify({ id, text: clean }),
    });

    // 201 = 新建成功；重复投递会被 ignore-duplicates 静默忽略。
    // 409 仍然兼容旧版 PostgREST 的重复主键响应。
    if (response.ok || response.status === 409) {
      addToCache({ id, text: clean, createdAt: new Date().toISOString() });
      lastError = null;
      return { ok: true, id, status: response.status };
    }

    lastError = new Error(`云端返回 HTTP ${response.status}`);
    return { ok: false, id, status: response.status };
  } catch (error) {
    lastError = error;
    return { ok: false, id, error };
  }
}

/** 投递成功后立刻放进缓存，让邮箱不必等下一次刷新就能看到自己的心愿。 */
function addToCache(wish) {
  if (!wish || !wish.text) return;
  cachedWishes = [
    wish,
    ...cachedWishes.filter((item) => item.text !== wish.text),
  ].slice(0, Math.max(1, Number(CLOUD_CONFIG.maxWishes) || 200));
}
