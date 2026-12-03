/**
 * Cloudflare Worker 代理：为 GitHub Pages 纯前端提供安全的提交接口
 *
 * 部署步骤（免费）：
 * 1. 登录 https://dash.cloudflare.com -> Workers & Pages -> Create Worker
 * 2. 将本文件全部代码粘贴进去并点击 Deploy
 * 3. 在 Worker 的 Settings -> Variables and Secrets 中添加以下环境变量（推荐全部选 Secret 加密）：
 *    - GITHUB_TOKEN : 你的 GitHub Fine-grained Token（仅需 my-game-log 仓库 Contents 读写权限）
 *    - ACCESS_CODE  : 你的 4 位访问密码（例如 8421）
 *    - GH_OWNER     : elysia0093（可选，默认即 elysia0093）
 *    - GH_REPO      : my-game-log（可选，默认即 my-game-log）
 *    - GH_BRANCH    : main（可选，默认即 main）
 * 4. 复制部署后的 Worker 网址（如 https://my-game-log-api.xxx.workers.dev），
 *    填入仓库根目录 app.js 顶部的 WORKER_URL 常量中即可。
 */

const DEFAULT_OWNER = 'elysia0093';
const DEFAULT_REPO = 'my-game-log';
const DEFAULT_BRANCH = 'main';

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
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${apiPath}`;

  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'my-game-log-worker',
      'Content-Type': 'application/json',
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

    if (action === 'get_games') {
      const gh = await callGitHub(env, `data/games.json?ref=${encodeURIComponent(branch)}`);
      return jsonResponse(gh.body, gh.status, corsHeaders);
    }

    if (action === 'put_cover') {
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
      const gh = await callGitHub(env, `covers/${encodeURIComponent(filename)}`, {
        method: 'PUT',
        body: JSON.stringify({
          message: String(payload?.message || `Add cover: ${filename}`),
          content: payload?.content,
          branch,
        }),
      });
      return jsonResponse(gh.body, gh.status, corsHeaders);
    }

    if (action === 'put_games') {
      const gh = await callGitHub(env, 'data/games.json', {
        method: 'PUT',
        body: JSON.stringify({
          message: String(payload?.message || 'Update data/games.json'),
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
