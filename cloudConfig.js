/**
 * 星河圣诞树 · 共享心愿邮箱云端配置
 * ------------------------------------------------------------
 * 把 Supabase 项目的 Project URL 和 anon public key 填到下面，
 * 刷新页面就会自动启用“所有访客共用一个心愿邮箱”。
 *
 * 获取方式：Supabase 项目 → Project Settings → API
 *   - Project URL：形如 https://abcdefghijklmn.supabase.co
 *   - anon public / Publishable key：eyJ... 或 sb_publishable_...
 *
 * 这两项本来就是给浏览器公开使用的，不是密码；
 * 不要填 service_role / secret key，那种密钥不能出现在网页里。
 *
 * 两项留空时，邮箱继续使用本地模式：
 * 内置示例 + 当前浏览器保存的心愿，不会发起任何网络请求。
 */
export const CLOUD_CONFIG = {
  url: 'https://ozweowbpcnpehkkiqixg.supabase.co',
  anonKey: 'sb_publishable_JWg3HPMNGi0yOf6Jk1FVNw_sINSyOX1',

  /** 云端表名，与 SUPABASE-SETUP.md 里的 SQL 保持一致。 */
  table: 'xmas_wishes',

  /** 单次请求超时时间（毫秒）。 */
  timeout: 9000,

  /** 邮箱最多展示多少封云端心愿，避免列表无限变长。 */
  maxWishes: 200,
};

/** 判断一个密钥是不是 service_role / secret 管理密钥。 */
function looksLikeServiceRole(key) {
  if (/service_role|secret/i.test(key)) return true;

  // Supabase 的旧版密钥是 JWT，payload 里带 role 字段。
  const parts = key.split('.');
  if (parts.length !== 3) return false;

  try {
    let payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    payload += '='.repeat((4 - (payload.length % 4)) % 4);
    const data = JSON.parse(atob(payload));
    return String(data.role || '').toLowerCase() === 'service_role';
  } catch {
    return false;
  }
}

/**
 * 是否已经填好可用的云端配置。
 * 留空、明显的占位文字或误填 service_role/secret 时都返回 false，
 * 页面会安静地回到本地模式，不会报错。
 */
export function isCloudConfigured() {
  const url = String(CLOUD_CONFIG.url || '').trim();
  const key = String(CLOUD_CONFIG.anonKey || '').trim();

  if (!/^https?:\/\/[^\s/]+/i.test(url)) return false;
  if (key.length < 20) return false;
  if (looksLikeServiceRole(key)) return false;

  return true;
}
