/**
 * Cloudflare Worker 代理：为 GitHub Pages 纯前端提供安全的提交接口
 * 支持游戏 / 动漫 / 小说 / 漫画四个模块的 JSON 与分目录封面上传
 *
 * 部署 / 更新步骤：
 * 1. 打开 https://dash.cloudflare.com -> Compute -> Workers & Pages -> my-game-log-api
 * 2. 点右上角「Edit code」，全选替换为本文件全部代码，点「Deploy」即可。
 * 3. 已配置好的 Secrets（GITHUB_TOKEN、ACCESS_CODE）无需重新填写。
 */

const DEFAULT_OWNER = 'elysia0093';
const DEFAULT_REPO = 'my-game-log';
const DEFAULT_BRANCH = 'main';

const ALLOWED_DATA_PATHS = new Set([
  'data/games.json',
  'data/anime.json',
  'data/novels.json',
  'data/manga.json',
]);

const ALLOWED_COVER_DIRS = new Set([
  'covers',
  'covers/anime',
  'covers/novels',
  'covers/manga',
]);

const ALLOWED_ORIGINS = new Set([
  'https://elysia0093.github.io',
  'http://localhost:8000',
  'http://127.0.0.1:8000',
  'http://localhost:5500',
  'http://127.0.0.1:5500',
]);

function getCorsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const extraOrigin = (env.ALLOWED_ORIGIN || '').trim();
  const isAllowed =
    ALLOWED_ORIGINS.has(origin) ||
    (extraOrigin && origin === extraOrigin) ||
    /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);

  return {
    'Access-Control-Allow-Origin': isAllowed ? origin : 'https://elysia0093.github.io',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Access-Code',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function jsonResponse(data, status, corsHeaders) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders,
    },
  });
}

function constantTimeEqual(a, b) {
  const strA = String(a || '');
  const strB = String(b || '');
  if (strA.length !== strB.length) return false;
  let diff = 0;
  for (let i = 0; i < strA.length; i++) {
    diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i);
  }
  return diff === 0;
}

async function callGitHub(env, apiPath, options = {}) {
  const owner = env.GH_OWNER || DEFAULT_OWNER;
  const repo = env.GH_REPO || DEFAULT_REPO;
  const method = (options.method || 'GET').toUpperCase();
  const bust = method === 'GET' ? `${apiPath.includes('?') ? '&' : '?'}_t=${Date.now()}` : '';
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${apiPath}${bust}`;

  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'my-game-log-worker',
      ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });

  const body = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, body };
}

export default {
  async fetch(request, env) {
    const corsHeaders = getCorsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method !== 'POST') {
      return jsonResponse({ message: 'Method Not Allowed' }, 405, corsHeaders);
    }

    if (!env.GITHUB_TOKEN || !env.ACCESS_CODE) {
      return jsonResponse(
        { message: 'Worker 尚未配置 GITHUB_TOKEN 或 ACCESS_CODE 环境变量' },
        500,
        corsHeaders
      );
    }

    const providedCode = (request.headers.get('X-Access-Code') || '').trim();
    if (!constantTimeEqual(providedCode, env.ACCESS_CODE)) {
      return jsonResponse({ message: '密码错误，请重新输入' }, 401, corsHeaders);
    }

    let payload;
    try {
      payload = await request.json();
    } catch {
      return jsonResponse({ message: '无效的请求体' }, 400, corsHeaders);
    }

    const branch = env.GH_BRANCH || DEFAULT_BRANCH;
    const action = payload?.action;

    if (action === 'get_games' || action === 'get_data') {
      const dataPath = String(payload?.dataPath || 'data/games.json').trim();
      if (!ALLOWED_DATA_PATHS.has(dataPath)) {
        return jsonResponse({ message: '非法数据文件路径' }, 400, corsHeaders);
      }
      const gh = await callGitHub(env, `${dataPath}?ref=${encodeURIComponent(branch)}`);
      return jsonResponse(gh.body, gh.status, corsHeaders);
    }

    if (action === 'put_cover') {
      const coverDir = String(payload?.coverDir || 'covers').trim();
      if (!ALLOWED_COVER_DIRS.has(coverDir)) {
        return jsonResponse({ message: '非法封面目录' }, 400, corsHeaders);
      }
      const filename = String(payload?.filename || '').trim();
      if (
        !filename ||
        filename.includes('..') ||
        filename.includes('/') ||
        filename.includes('\\') ||
        !/\.(webp|jpe?g|png|gif)$/i.test(filename)
      ) {
        return jsonResponse({ message: '非法封面文件名' }, 400, corsHeaders);
      }
      const gh = await callGitHub(env, `${coverDir}/${encodeURIComponent(filename)}`, {
        method: 'PUT',
        body: JSON.stringify({
          message: String(payload?.message || `Add cover: ${coverDir}/${filename}`),
          content: payload?.content,
          branch,
        }),
      });
      return jsonResponse(gh.body, gh.status, corsHeaders);
    }

    if (action === 'put_games' || action === 'put_data') {
      const dataPath = String(payload?.dataPath || 'data/games.json').trim();
      if (!ALLOWED_DATA_PATHS.has(dataPath)) {
        return jsonResponse({ message: '非法数据文件路径' }, 400, corsHeaders);
      }
      const gh = await callGitHub(env, dataPath, {
        method: 'PUT',
        body: JSON.stringify({
          message: String(payload?.message || `Update ${dataPath}`),
          content: payload?.content,
          sha: payload?.sha,
          branch,
        }),
      });
      return jsonResponse(gh.body, gh.status, corsHeaders);
    }

    return jsonResponse({ message: '不支持的操作类型' }, 400, corsHeaders);
  },
};
