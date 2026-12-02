let allGames = [];
const GH_CONFIG_KEY = 'game_log_github_config';

const gridEl = document.getElementById('gameGrid');
const statsEl = document.getElementById('statsBar');
const noticeEl = document.getElementById('notice');
const searchEl = document.getElementById('searchInput');
const genreEl = document.getElementById('genreFilter');
const statusEl = document.getElementById('statusFilter');
const sortEl = document.getElementById('sortSelect');

// 弹窗与表单元素
const settingsDialog = document.getElementById('settingsDialog');
const addGameDialog = document.getElementById('addGameDialog');
const settingsForm = document.getElementById('settingsForm');
const addGameForm = document.getElementById('addGameForm');
const coverUploadBox = document.getElementById('coverUploadBox');
const coverUrlBox = document.getElementById('coverUrlBox');
const coverFileInput = document.getElementById('gameCoverFile');
const coverUrlInput = document.getElementById('gameCoverUrl');
const coverPreview = document.getElementById('coverPreview');
const formStatusEl = document.getElementById('formStatus');
const submitGameBtn = document.getElementById('submitGameBtn');

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getGenres(game) {
  if (Array.isArray(game.genre)) {
    return game.genre.map((g) => String(g).trim()).filter(Boolean);
  }
  if (game.genre) {
    return [String(game.genre).trim()];
  }
  return ['未分类'];
}

function populateGenreFilter(games) {
  const current = genreEl.value;
  const genreSet = new Set();
  games.forEach((game) => {
    getGenres(game).forEach((g) => genreSet.add(g));
  });

  const genres = Array.from(genreSet).sort((a, b) => a.localeCompare(b, 'zh-CN'));
  genreEl.innerHTML =
    '<option value="all">全部类型</option>' +
    genres.map((g) => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join('');

  if (genres.includes(current)) {
    genreEl.value = current;
  }
}

async function init() {
  try {
    const res = await fetch('./data/games.json', { cache: 'no-cache' });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    allGames = await res.json();
    populateGenreFilter(allGames);
    updateStats(allGames);
    applyFilters();
  } catch (err) {
    statsEl.textContent = '数据加载失败';
    noticeEl.classList.remove('hidden');
    noticeEl.innerHTML =
      '<strong>无法读取 data/games.json：</strong>如果你是直接双击打开 index.html，浏览器会因安全策略拦截本地 fetch 请求。请在当前文件夹运行 <code>python3 -m http.server</code>，或使用 VS Code 的 Live Server 插件预览。';
    console.error(err);
  }
}

function updateStats(games) {
  const finished = games.filter((g) => g.status === '已通关').length;
  const playing = games.filter((g) => g.status === '在玩').length;
  statsEl.textContent = `共记录 ${games.length} 款游戏 · 已通关 ${finished} 款 · 在玩 ${playing} 款`;
}

function renderGames(list) {
  if (!list.length) {
    gridEl.innerHTML = '<div class="empty-state">没有找到符合条件的游戏记录。</div>';
    return;
  }

  gridEl.innerHTML = list
    .map((game) => {
      const title = escapeHtml(game.title);
      const genres = getGenres(game);
      const genreBadges = genres
        .map((g) => `<span class="badge">${escapeHtml(g)}</span>`)
        .join('');
      const status = escapeHtml(game.status);
      const review = escapeHtml(game.review);
      const finishDate = escapeHtml(game.finishDate || '未记录日期');
      const cover = escapeHtml(game._localPreview || game.cover);
      const rating = Number.isFinite(Number(game.rating)) ? Number(game.rating) : '-';

      return `
        <article class="card">
          <div class="cover-wrap">
            <img src="${cover}" alt="${title} 封面" loading="lazy" />
            <span class="rating-badge"><span class="star">★</span>${rating}/10</span>
          </div>
          <div class="card-body">
            <h2>${title}</h2>
            <div class="badges">
              ${genreBadges}
              <span class="badge status-${status}">${status}</span>
            </div>
            <p class="review">${review}</p>
            <small class="date">记录日期：${finishDate}</small>
          </div>
        </article>
      `;
    })
    .join('');
}

function applyFilters() {
  const keyword = searchEl.value.trim().toLowerCase();
  const genre = genreEl.value;
  const status = statusEl.value;
  const sortBy = sortEl.value;

  const filtered = allGames.filter((g) => {
    const genres = getGenres(g);
    const matchGenre = genre === 'all' || genres.includes(genre);
    const matchStatus = status === 'all' || g.status === status;
    const matchKeyword =
      !keyword ||
      (g.title && g.title.toLowerCase().includes(keyword)) ||
      (g.review && g.review.toLowerCase().includes(keyword)) ||
      genres.some((item) => item.toLowerCase().includes(keyword));
    return matchGenre && matchStatus && matchKeyword;
  });

  filtered.sort((a, b) => {
    if (sortBy === 'rating-desc') {
      return (Number(b.rating) || 0) - (Number(a.rating) || 0);
    }
    if (sortBy === 'title-asc') {
      return String(a.title || '').localeCompare(String(b.title || ''), 'zh-CN');
    }
    return String(b.finishDate || '').localeCompare(String(a.finishDate || ''));
  });

  renderGames(filtered);
}

// ===== GitHub 配置与工具函数 =====

function loadGhConfig() {
  try {
    return JSON.parse(localStorage.getItem(GH_CONFIG_KEY) || 'null');
  } catch {
    return null;
  }
}

function saveGhConfig(config) {
  localStorage.setItem(GH_CONFIG_KEY, JSON.stringify(config));
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
}

function base64ToUtf8(base64) {
  const binary = atob(base64.replace(/\n/g, ''));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

// 清洗游戏名中的非法文件名字符，拼接 6 位随机数
function buildSafeFilename(title, ext) {
  const cleaned = title
    .trim()
    .replace(/[\\/:*?"<>|：；？！，。、\s]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `${cleaned || 'game'}_${rand}.${ext}`;
}

// 压缩图片并转为 Base64（优先 webp，不支持则降级为 jpeg）
function compressImageToBase64(file, maxWidth = 800) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取本地图片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('无法解析该图片文件'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const width = Math.round(img.width * scale);
        const height = Math.round(img.height * scale);

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const tryEncode = (mime, ext) => {
          canvas.toBlob(
            (blob) => {
              if (!blob) {
                if (mime === 'image/webp') {
                  tryEncode('image/jpeg', 'jpg');
                } else {
                  reject(new Error('图片压缩失败'));
                }
                return;
              }
              const blobReader = new FileReader();
              blobReader.onloadend = () => {
                const dataUrl = blobReader.result;
                const base64 = dataUrl.split(',')[1];
                resolve({ base64, ext, dataUrl });
              };
              blobReader.readAsDataURL(blob);
            },
            mime,
            0.85
          );
        };

        tryEncode('image/webp', 'webp');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function githubApi(config, apiPath, options = {}) {
  const url = `https://api.github.com/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/contents/${apiPath}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${config.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.message || `GitHub API 错误 (${res.status})`);
  }
  return res.json();
}

function setFormStatus(message, type = 'info') {
  formStatusEl.textContent = message;
  formStatusEl.className = `form-status ${type === 'info' ? '' : type}`.trim();
  formStatusEl.classList.remove('hidden');
}

// ===== 弹窗与表单交互 =====

document.querySelectorAll('[data-close]').forEach((btn) => {
  btn.addEventListener('click', () => {
    btn.closest('dialog').close();
  });
});

document.getElementById('openSettingsBtn').addEventListener('click', () => {
  const cfg = loadGhConfig();
  document.getElementById('ghOwner').value = cfg?.owner || '';
  document.getElementById('ghRepo').value = cfg?.repo || '';
  document.getElementById('ghBranch').value = cfg?.branch || 'main';
  document.getElementById('ghToken').value = cfg?.token || '';
  settingsDialog.showModal();
});

settingsForm.addEventListener('submit', (e) => {
  e.preventDefault();
  saveGhConfig({
    owner: document.getElementById('ghOwner').value.trim(),
    repo: document.getElementById('ghRepo').value.trim(),
    branch: document.getElementById('ghBranch').value.trim() || 'main',
    token: document.getElementById('ghToken').value.trim(),
  });
  settingsDialog.close();
});

document.getElementById('clearSettingsBtn').addEventListener('click', () => {
  localStorage.removeItem(GH_CONFIG_KEY);
  settingsForm.reset();
  document.getElementById('ghBranch').value = 'main';
  settingsDialog.close();
});

document.getElementById('openAddBtn').addEventListener('click', () => {
  addGameForm.reset();
  const now = new Date();
  const yyyyMm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  document.getElementById('gameDate').value = yyyyMm;
  coverUploadBox.classList.remove('hidden');
  coverUrlBox.classList.add('hidden');
  coverPreview.classList.add('hidden');
  coverPreview.src = '';
  formStatusEl.classList.add('hidden');
  addGameDialog.showModal();
});

// 切换上传方式
document.querySelectorAll('input[name="coverMode"]').forEach((radio) => {
  radio.addEventListener('change', (e) => {
    const isUpload = e.target.value === 'upload';
    coverUploadBox.classList.toggle('hidden', !isUpload);
    coverUrlBox.classList.toggle('hidden', isUpload);
    coverPreview.classList.add('hidden');
  });
});

// 本地选图预览
coverFileInput.addEventListener('change', () => {
  const file = coverFileInput.files[0];
  if (!file) {
    coverPreview.classList.add('hidden');
    return;
  }
  coverPreview.src = URL.createObjectURL(file);
  coverPreview.classList.remove('hidden');
});

// URL 封面预览
coverUrlInput.addEventListener('input', () => {
  const url = coverUrlInput.value.trim();
  if (url) {
    coverPreview.src = url;
    coverPreview.classList.remove('hidden');
  } else {
    coverPreview.classList.add('hidden');
  }
});

// 提交表单 -> 上传封面 -> 更新 data/games.json
addGameForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  const config = loadGhConfig();
  if (!config || !config.owner || !config.repo || !config.token) {
    setFormStatus('请先点击右上角「GitHub 设置」填写仓库信息和 Token！', 'error');
    return;
  }

  const title = document.getElementById('gameTitle').value.trim();
  const rawGenres = document.getElementById('gameGenres').value;
  const genres = rawGenres
    .split(/[,，、]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const status = document.getElementById('gameStatus').value;
  const rating = Number(document.getElementById('gameRating').value);
  const finishDate = document.getElementById('gameDate').value;
  const review = document.getElementById('gameReview').value.trim();
  const coverMode = document.querySelector('input[name="coverMode"]:checked').value;

  if (!genres.length) {
    setFormStatus('请至少填写一个游戏类型。', 'error');
    return;
  }

  submitGameBtn.disabled = true;

  try {
    let coverPath = '';
    let localPreview = '';

    if (coverMode === 'upload') {
      const file = coverFileInput.files[0];
      if (!file) {
        throw new Error('请选择一张要上传的封面图片');
      }
      setFormStatus('正在压缩图片并上传到 covers/ 目录...');
      const { base64, ext, dataUrl } = await compressImageToBase64(file);
      const filename = buildSafeFilename(title, ext);
      coverPath = `./covers/${filename}`;
      localPreview = dataUrl;

      await githubApi(config, `covers/${encodeURIComponent(filename)}`, {
        method: 'PUT',
        body: JSON.stringify({
          message: `Add cover: ${filename}`,
          content: base64,
          branch: config.branch,
        }),
      });
    } else {
      coverPath = coverUrlInput.value.trim();
      if (!coverPath) {
        throw new Error('请输入有效的图片 URL');
      }
    }

    setFormStatus('正在拉取最新的 data/games.json...');
    const remoteJson = await githubApi(
      config,
      `data/games.json?ref=${encodeURIComponent(config.branch)}`
    );
    const currentList = JSON.parse(base64ToUtf8(remoteJson.content));

    const newGame = {
      id: `game-${Date.now()}`,
      title,
      genre: genres,
      status,
      rating,
      finishDate,
      cover: coverPath,
      review,
    };

    currentList.unshift(newGame);

    setFormStatus('正在提交新的游戏记录到 GitHub...');
    await githubApi(config, 'data/games.json', {
      method: 'PUT',
      body: JSON.stringify({
        message: `Add game: ${title}`,
        content: utf8ToBase64(JSON.stringify(currentList, null, 2)),
        sha: remoteJson.sha,
        branch: config.branch,
      }),
    });

    // 立即更新当前页面展示（新图用本地预览图顶上，不用傻等 Pages 部署）
    allGames = currentList.map((item) =>
      item.id === newGame.id && localPreview
        ? { ...item, _localPreview: localPreview }
        : item
    );
    populateGenreFilter(allGames);
    updateStats(allGames);
    applyFilters();

    setFormStatus('同步成功！GitHub Pages 会在约 30～60 秒后完成自动部署。', 'success');
    setTimeout(() => addGameDialog.close(), 1200);
  } catch (err) {
    setFormStatus(`同步失败：${err.message}`, 'error');
    console.error(err);
  } finally {
    submitGameBtn.disabled = false;
  }
});

searchEl.addEventListener('input', applyFilters);
genreEl.addEventListener('change', applyFilters);
statusEl.addEventListener('change', applyFilters);
sortEl.addEventListener('change', applyFilters);

init();