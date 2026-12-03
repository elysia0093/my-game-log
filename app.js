let allGames = [];
const GH_CONFIG_KEY = 'game_log_github_config';
const ACCESS_CODE_KEY = 'game_log_access_code';
const DEFAULT_COVER_PATH = './covers/titles.png';
const FIXED_GH_REPO = {
  owner: 'elysia0093',
  repo: 'my-game-log',
  branch: 'main',
};
// 部署好 worker/cloudflare-worker.js 后，把 Worker 网址填到这里（例如：'https://my-game-log-api.xxx.workers.dev'）
const WORKER_URL = 'https://my-game-log-api.elysia0093.workers.dev';

// 多模块配置：游戏页默认无需额外配置；动漫 / 小说 / 漫画页通过 window.MEDIA_CONFIG 传入独立 JSON 与独立封面目录
const MEDIA_CFG = {
  idPrefix: 'game',
  itemLabel: '游戏',
  unit: '款',
  dataPath: 'data/games.json',
  coverDir: 'covers',
  doneStatus: '已通关',
  activeStatus: '在玩',
  ...(window.MEDIA_CONFIG || {}),
};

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
const codeDialog = document.getElementById('codeDialog');
const settingsForm = document.getElementById('settingsForm');
const addGameForm = document.getElementById('addGameForm');
const codeForm = document.getElementById('codeForm');
const accessCodeInput = document.getElementById('accessCodeInput');
const codeStatusEl = document.getElementById('codeStatus');
const gameDialogTitle = document.getElementById('gameDialogTitle');
const coverKeepLabel = document.getElementById('coverKeepLabel');
const coverUploadBox = document.getElementById('coverUploadBox');
const coverUrlBox = document.getElementById('coverUrlBox');
const coverFileInput = document.getElementById('gameCoverFile');
const coverUrlInput = document.getElementById('gameCoverUrl');
const coverPreview = document.getElementById('coverPreview');
const formStatusEl = document.getElementById('formStatus');
const submitGameBtn = document.getElementById('submitGameBtn');

let editingGame = null;
let previewObjectUrl = null;
let dialogCloseTimer = null;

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
    const res = await fetch(`./${MEDIA_CFG.dataPath}`, { cache: 'no-cache' });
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
      `<strong>无法读取 ${escapeHtml(MEDIA_CFG.dataPath)}：</strong>如果你是直接双击打开本地 HTML 文件，浏览器会因安全策略拦截本地 fetch 请求。请在当前文件夹运行 <code>python3 -m http.server</code>，或使用 VS Code 的 Live Server 插件预览。`;
    console.error(err);
  }
}

function updateStats(games) {
  const finished = games.filter((g) => g.status === MEDIA_CFG.doneStatus).length;
  const active = games.filter((g) => g.status === MEDIA_CFG.activeStatus).length;
  statsEl.textContent = `共记录 ${games.length} ${MEDIA_CFG.unit}${MEDIA_CFG.itemLabel} · ${MEDIA_CFG.doneStatus} ${finished} ${MEDIA_CFG.unit} · ${MEDIA_CFG.activeStatus} ${active} ${MEDIA_CFG.unit}`;
}

function renderGames(list) {
  if (!list.length) {
    gridEl.innerHTML = `<div class="empty-state">没有找到符合条件的${escapeHtml(MEDIA_CFG.itemLabel)}记录。</div>`;
    return;
  }

  gridEl.innerHTML = list
    .map((game) => {
      const id = escapeHtml(game.id);
      const title = escapeHtml(game.title);
      const genres = getGenres(game);
      const genreBadges = genres
        .map((g) => `<span class="badge">${escapeHtml(g)}</span>`)
        .join('');
      const status = escapeHtml(game.status);
      const review = escapeHtml(game.review);
      const finishDate = escapeHtml(game.finishDate || '未记录日期');
      const cover = escapeHtml(game._localPreview || game.cover || DEFAULT_COVER_PATH);
      const rating = Number.isFinite(Number(game.rating)) ? Number(game.rating) : '-';

      return `
        <article class="card">
          <div class="cover-wrap" data-edit-id="${id}" role="button" tabindex="0" title="点击修改${escapeHtml(MEDIA_CFG.itemLabel)}信息" aria-label="修改 ${title}">
            <img src="${cover}" alt="${title} 封面" loading="lazy" />
            <span class="rating-badge"><span class="star">★</span>${rating}/10</span>
            <span class="cover-edit-hint">点击修改</span>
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
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(GH_CONFIG_KEY) || 'null');
  } catch {
    saved = null;
  }
  return {
    owner: FIXED_GH_REPO.owner,
    repo: FIXED_GH_REPO.repo,
    branch: FIXED_GH_REPO.branch,
    token: saved?.token || '',
  };
}

function saveGhConfig(config) {
  localStorage.setItem(
    GH_CONFIG_KEY,
    JSON.stringify({
      owner: FIXED_GH_REPO.owner,
      repo: FIXED_GH_REPO.repo,
      branch: FIXED_GH_REPO.branch,
      token: config.token || '',
    })
  );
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

function loadAccessCode() {
  return (localStorage.getItem(ACCESS_CODE_KEY) || '').trim();
}

function saveAccessCode(code) {
  localStorage.setItem(ACCESS_CODE_KEY, String(code || '').trim());
}

function clearAccessCode() {
  localStorage.removeItem(ACCESS_CODE_KEY);
}

function promptAccessCode(errorMessage = '') {
  return new Promise((resolve) => {
    codeForm.reset();
    if (errorMessage) {
      codeStatusEl.textContent = errorMessage;
      codeStatusEl.className = 'form-status error';
      codeStatusEl.classList.remove('hidden');
    } else {
      codeStatusEl.classList.add('hidden');
    }

    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      codeForm.removeEventListener('submit', onSubmit);
      codeDialog.removeEventListener('close', onClose);
      resolve(value);
    };

    const onSubmit = (e) => {
      e.preventDefault();
      const val = accessCodeInput.value.trim();
      if (!val) return;
      saveAccessCode(val);
      codeDialog.close();
      finish(val);
    };

    const onClose = () => finish('');

    codeForm.addEventListener('submit', onSubmit);
    codeDialog.addEventListener('close', onClose);
    codeDialog.showModal();
    accessCodeInput.focus();
  });
}

async function workerApi(accessCode, payload) {
  const res = await fetch(WORKER_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Access-Code': accessCode,
    },
    body: JSON.stringify(payload),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.message || `服务错误 (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return body;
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

function openSettingsDialog() {
  const cfg = loadGhConfig();
  document.getElementById('ghOwner').value = cfg.owner;
  document.getElementById('ghRepo').value = cfg.repo;
  document.getElementById('ghBranch').value = cfg.branch;
  document.getElementById('ghToken').value = cfg.token;
  settingsDialog.showModal();
}

document.getElementById('openSettingsBtn').addEventListener('click', openSettingsDialog);

settingsForm.addEventListener('submit', (e) => {
  e.preventDefault();
  saveGhConfig({
    token: document.getElementById('ghToken').value.trim(),
  });
  settingsDialog.close();
});

document.getElementById('clearSettingsBtn').addEventListener('click', () => {
  localStorage.removeItem(GH_CONFIG_KEY);
  settingsForm.reset();
  document.getElementById('ghOwner').value = FIXED_GH_REPO.owner;
  document.getElementById('ghRepo').value = FIXED_GH_REPO.repo;
  document.getElementById('ghBranch').value = FIXED_GH_REPO.branch;
  settingsDialog.close();
});

function getCurrentYearMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function clearDialogCloseTimer() {
  if (dialogCloseTimer) {
    clearTimeout(dialogCloseTimer);
    dialogCloseTimer = null;
  }
}

function revokePreviewObjectUrl() {
  if (previewObjectUrl) {
    URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = null;
  }
}

function setCoverPreview(src) {
  if (src) {
    coverPreview.src = src;
    coverPreview.classList.remove('hidden');
  } else {
    coverPreview.classList.add('hidden');
    coverPreview.removeAttribute('src');
  }
}

function setCoverMode(mode) {
  const radio = document.querySelector(`input[name="coverMode"][value="${mode}"]`);
  if (radio) {
    radio.checked = true;
  }

  const isUpload = mode === 'upload';
  const isUrl = mode === 'url';

  coverUploadBox.classList.toggle('hidden', !isUpload);
  coverUrlBox.classList.toggle('hidden', !isUrl);
  coverFileInput.disabled = !isUpload;
  coverUrlInput.disabled = !isUrl;

  if (mode === 'keep') {
    setCoverPreview(editingGame ? editingGame._localPreview || editingGame.cover : '');
  } else if (isUpload) {
    const file = coverFileInput.files[0];
    if (file) {
      revokePreviewObjectUrl();
      previewObjectUrl = URL.createObjectURL(file);
      setCoverPreview(previewObjectUrl);
    } else {
      setCoverPreview('');
    }
  } else {
    setCoverPreview(coverUrlInput.value.trim());
  }
}

function openAddDialog() {
  clearDialogCloseTimer();
  revokePreviewObjectUrl();
  editingGame = null;
  addGameForm.reset();
  gameDialogTitle.textContent = `新增${MEDIA_CFG.itemLabel}记录`;
  submitGameBtn.textContent = '提交';
  coverKeepLabel.classList.add('hidden');
  document.getElementById('gameDate').value = getCurrentYearMonth();
  setCoverMode('upload');
  formStatusEl.classList.add('hidden');
  addGameDialog.showModal();
}

function openEditDialog(gameId) {
  const game = allGames.find((g) => String(g.id) === String(gameId));
  if (!game) return;

  clearDialogCloseTimer();
  revokePreviewObjectUrl();
  editingGame = game;
  addGameForm.reset();

  gameDialogTitle.textContent = `修改${MEDIA_CFG.itemLabel}记录`;
  submitGameBtn.textContent = '提交';
  coverKeepLabel.classList.remove('hidden');

  document.getElementById('gameTitle').value = game.title || '';
  const genreText = Array.isArray(game.genre)
    ? game.genre.map((g) => String(g).trim()).filter(Boolean).join(', ')
    : String(game.genre || '').trim();
  document.getElementById('gameGenres').value = genreText;

  const statusSelect = document.getElementById('gameStatus');
  const hasStatusOption = Array.from(statusSelect.options).some((opt) => opt.value === game.status);
  statusSelect.value = hasStatusOption ? game.status : statusSelect.options[0].value;

  document.getElementById('gameRating').value =
    game.rating !== '' && game.rating != null && Number.isFinite(Number(game.rating))
      ? Number(game.rating)
      : 8;

  const rawDate = String(game.finishDate || '');
  document.getElementById('gameDate').value = /^\d{4}-\d{2}/.test(rawDate)
    ? rawDate.slice(0, 7)
    : getCurrentYearMonth();

  document.getElementById('gameReview').value = game.review || '';
  coverUrlInput.value = /^https?:\/\//i.test(String(game.cover || '')) ? game.cover : '';

  setCoverMode('keep');
  formStatusEl.classList.add('hidden');
  addGameDialog.showModal();
}

document.getElementById('openAddBtn').addEventListener('click', openAddDialog);

addGameDialog.addEventListener('close', () => {
  clearDialogCloseTimer();
  revokePreviewObjectUrl();
  editingGame = null;
});

// 点击游戏封面打开修改弹窗
gridEl.addEventListener('click', (e) => {
  const wrap = e.target.closest('.cover-wrap[data-edit-id]');
  if (!wrap) return;
  openEditDialog(wrap.dataset.editId);
});

gridEl.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const wrap = e.target.closest('.cover-wrap[data-edit-id]');
  if (!wrap) return;
  e.preventDefault();
  openEditDialog(wrap.dataset.editId);
});

// 切换上传方式
document.querySelectorAll('input[name="coverMode"]').forEach((radio) => {
  radio.addEventListener('change', (e) => {
    setCoverMode(e.target.value);
  });
});

// 本地选图预览
coverFileInput.addEventListener('change', () => {
  const file = coverFileInput.files[0];
  revokePreviewObjectUrl();
  if (!file) {
    setCoverPreview('');
    return;
  }
  previewObjectUrl = URL.createObjectURL(file);
  setCoverPreview(previewObjectUrl);
});

// URL 封面预览
coverUrlInput.addEventListener('input', () => {
  setCoverPreview(coverUrlInput.value.trim());
});

// 提交表单 -> 上传封面（如有） -> 更新 data/games.json
addGameForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  const useWorker = Boolean(WORKER_URL.trim());
  const config = loadGhConfig();
  let accessCode = '';

  if (useWorker) {
    accessCode = loadAccessCode();
    if (!accessCode) {
      accessCode = await promptAccessCode();
      if (!accessCode) {
        return;
      }
    }
  } else if (!config.token) {
    setFormStatus(
      '尚未配置 Cloudflare Worker 地址（app.js 中的 WORKER_URL），也未保存本地 Token。',
      'error'
    );
    openSettingsDialog();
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
  const targetEditGame = editingGame;
  const isEdit = Boolean(targetEditGame);

  if (!genres.length) {
    setFormStatus(`请至少填写一个${MEDIA_CFG.itemLabel}类型。`, 'error');
    return;
  }

  submitGameBtn.disabled = true;

  const callBackend = async (action, params = {}) => {
    if (!useWorker) {
      if (action === 'get_games') {
        return githubApi(
          config,
          `${MEDIA_CFG.dataPath}?ref=${encodeURIComponent(config.branch)}&_t=${Date.now()}`,
          { cache: 'no-store' }
        );
      }
      if (action === 'put_cover') {
        return githubApi(config, `${MEDIA_CFG.coverDir}/${encodeURIComponent(params.filename)}`, {
          method: 'PUT',
          body: JSON.stringify({
            message: params.message,
            content: params.content,
            branch: config.branch,
          }),
        });
      }
      return githubApi(config, MEDIA_CFG.dataPath, {
        method: 'PUT',
        body: JSON.stringify({
          message: params.message,
          content: params.content,
          sha: params.sha,
          branch: config.branch,
        }),
      });
    }

    while (true) {
      try {
        return await workerApi(accessCode, {
          action,
          dataPath: MEDIA_CFG.dataPath,
          coverDir: MEDIA_CFG.coverDir,
          ...params,
        });
      } catch (err) {
        if (err.status === 401) {
          clearAccessCode();
          accessCode = await promptAccessCode('密码错误，请重新输入 4 位密码');
          if (!accessCode) {
            throw new Error('已取消密码验证');
          }
          continue;
        }
        throw err;
      }
    }
  };

  try {
    let coverPath = '';
    let localPreview = '';

    if (coverMode === 'keep' && isEdit) {
      coverPath = targetEditGame.cover || DEFAULT_COVER_PATH;
      localPreview = targetEditGame._localPreview || '';
    } else if (coverMode === 'upload') {
      const file = coverFileInput.files[0];
      if (file) {
        setFormStatus(`正在压缩图片并上传到 ${MEDIA_CFG.coverDir}/ 目录...`);
        const { base64, ext, dataUrl } = await compressImageToBase64(file);
        const filename = buildSafeFilename(title, ext);
        coverPath = `./${MEDIA_CFG.coverDir}/${filename}`;
        localPreview = dataUrl;

        await callBackend('put_cover', {
          filename,
          message: `${isEdit ? 'Update' : 'Add'} ${MEDIA_CFG.idPrefix} cover: ${filename}`,
          content: base64,
        });
      } else {
        coverPath = DEFAULT_COVER_PATH;
      }
    } else {
      coverPath = coverUrlInput.value.trim() || DEFAULT_COVER_PATH;
    }

    setFormStatus(`正在拉取最新的 ${MEDIA_CFG.dataPath}...`);
    const remoteJson = await callBackend('get_games');
    const currentList = JSON.parse(base64ToUtf8(remoteJson.content));

    let savedId = '';
    if (isEdit) {
      const idx = currentList.findIndex((item) => String(item.id) === String(targetEditGame.id));
      if (idx === -1) {
        throw new Error(`未在远程仓库中找到该${MEDIA_CFG.itemLabel}记录，可能已被删除`);
      }
      const updatedGame = {
        ...currentList[idx],
        title,
        genre: genres,
        status,
        rating,
        finishDate,
        cover: coverPath,
        review,
      };
      currentList[idx] = updatedGame;
      savedId = updatedGame.id;
    } else {
      const newGame = {
        id: `${MEDIA_CFG.idPrefix}-${Date.now()}`,
        title,
        genre: genres,
        status,
        rating,
        finishDate,
        cover: coverPath,
        review,
      };
      currentList.unshift(newGame);
      savedId = newGame.id;
    }

    setFormStatus(isEdit ? '正在提交修改...' : '正在提交...');
    await callBackend('put_games', {
      message: `${isEdit ? 'Update' : 'Add'} ${MEDIA_CFG.idPrefix}: ${title}`,
      content: utf8ToBase64(JSON.stringify(currentList, null, 2)),
      sha: remoteJson.sha,
    });

    // 立即更新当前页面展示（新图用本地预览图顶上，并保留其他未部署图片的本地预览）
    const existingPreviews = new Map(
      allGames
        .filter((item) => item._localPreview)
        .map((item) => [String(item.id), { cover: item.cover, preview: item._localPreview }])
    );

    allGames = currentList.map((item) => {
      if (String(item.id) === String(savedId)) {
        return localPreview ? { ...item, _localPreview: localPreview } : item;
      }
      const prev = existingPreviews.get(String(item.id));
      if (prev && prev.cover === item.cover) {
        return { ...item, _localPreview: prev.preview };
      }
      return item;
    });
    populateGenreFilter(allGames);
    updateStats(allGames);
    applyFilters();

    setFormStatus(
      isEdit
        ? '修改提交成功！约 30～60 秒后页面自动更新。'
        : '提交成功！约 30～60 秒后页面自动更新。',
      'success'
    );
    clearDialogCloseTimer();
    dialogCloseTimer = setTimeout(() => addGameDialog.close(), 1200);
  } catch (err) {
    setFormStatus(`提交失败：${err.message}`, 'error');
    console.error(err);
  } finally {
    submitGameBtn.disabled = false;
  }
});

searchEl.addEventListener('input', applyFilters);
genreEl.addEventListener('change', applyFilters);
statusEl.addEventListener('change', applyFilters);
sortEl.addEventListener('change', applyFilters);

// 在全局壳容器内点击「返回主页」时无刷新切回主页，避免打断背景音乐
const backLinkEl = document.querySelector('.back-link');
if (backLinkEl) {
  backLinkEl.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    try {
      if (window.parent && window.parent !== window && typeof window.parent.__APP_NAVIGATE__ === 'function') {
        e.preventDefault();
        window.parent.__APP_NAVIGATE__('home');
      }
    } catch {
      // 独立打开时走默认链接跳转
    }
  });
}

init();