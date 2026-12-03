const DEFAULT_MUSIC_COVER = './covers/titles.png';
const DEFAULT_GENRES = ['纯音乐', '古典音乐', 'ACG音乐'];
const GENRE_ICONS = {
  纯音乐: '🎹',
  古典音乐: '🎻',
  ACG音乐: '🎧',
};

let musicData = { genres: [...DEFAULT_GENRES], artists: [], songs: [] };
let activeQueue = [];
let currentIndex = -1;
let isPlaying = false;
let isSeeking = false;
let selectedArtist = '';
let selectedGenre = '';

// DOM 元素
const statsBarEl = document.getElementById('musicStatsBar');
const noticeEl = document.getElementById('musicNotice');

// 播放器元素
const audioEl = document.getElementById('audioPlayer');
const vinylDiscEl = document.getElementById('vinylDisc');
const playerCoverEl = document.getElementById('playerCover');
const playerGenreBadgeEl = document.getElementById('playerGenreBadge');
const playerQueueInfoEl = document.getElementById('playerQueueInfo');
const playerTitleEl = document.getElementById('playerTitle');
const playerSubtitleEl = document.getElementById('playerSubtitle');
const currentTimeEl = document.getElementById('currentTime');
const totalTimeEl = document.getElementById('totalTime');
const progressBarEl = document.getElementById('progressBar');
const prevBtn = document.getElementById('prevBtn');
const playPauseBtn = document.getElementById('playPauseBtn');
const nextBtn = document.getElementById('nextBtn');

// 分类区元素
const favoritesSubtitleEl = document.getElementById('favoritesSubtitle');
const favoritesListEl = document.getElementById('favoritesList');
const playAllFavoritesBtn = document.getElementById('playAllFavoritesBtn');

const artistGridEl = document.getElementById('artistGrid');
const artistSongsSectionEl = document.getElementById('artistSongsSection');
const selectedArtistTitleEl = document.getElementById('selectedArtistTitle');
const selectedArtistMetaEl = document.getElementById('selectedArtistMeta');
const artistSongListEl = document.getElementById('artistSongList');
const playArtistSongsBtn = document.getElementById('playArtistSongsBtn');

const genreGridEl = document.getElementById('genreGrid');
const genreSongsSectionEl = document.getElementById('genreSongsSection');
const selectedGenreTitleEl = document.getElementById('selectedGenreTitle');
const selectedGenreMetaEl = document.getElementById('selectedGenreMeta');
const genreSongListEl = document.getElementById('genreSongList');
const playGenreSongsBtn = document.getElementById('playGenreSongsBtn');

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getLikedSongs() {
  return musicData.songs.filter((song) => song.liked !== false);
}

function getSongAudioUrl(song) {
  if (song.audioUrl && song.audioUrl.trim()) {
    return song.audioUrl.trim();
  }
  if (song.neteaseId) {
    return `https://music.163.com/song/media/outer/url?id=${encodeURIComponent(song.neteaseId)}.mp3`;
  }
  return '';
}

function getCurrentSong() {
  if (currentIndex < 0 || currentIndex >= activeQueue.length) return null;
  return activeQueue[currentIndex];
}

function setPlayingUI(playing) {
  isPlaying = playing;
  vinylDiscEl.classList.toggle('spinning', playing);
  playPauseBtn.textContent = playing ? '⏸' : '▶';
  playPauseBtn.setAttribute('aria-label', playing ? '暂停' : '播放');
  syncActiveSongHighlight();
}

function updatePlayerDisplay(song) {
  if (!song) {
    playerCoverEl.src = DEFAULT_MUSIC_COVER;
    playerGenreBadgeEl.textContent = '网易云音乐';
    playerQueueInfoEl.textContent = '0 / 0';
    playerTitleEl.textContent = '暂无可播放歌曲';
    playerSubtitleEl.textContent = '请在 data/music.json 中添加歌曲';
    return;
  }

  playerCoverEl.src = song.cover || DEFAULT_MUSIC_COVER;
  playerCoverEl.alt = `${song.title} 封面`;
  playerGenreBadgeEl.textContent = song.genre || '网易云音乐';
  playerQueueInfoEl.textContent = `${currentIndex + 1} / ${activeQueue.length}`;
  playerTitleEl.textContent = song.title || '未命名歌曲';
  playerSubtitleEl.textContent = [song.artist, song.album].filter(Boolean).join(' · ') || '未知歌手';
}

function loadSong(index, autoPlay = false) {
  if (!activeQueue.length) {
    currentIndex = -1;
    updatePlayerDisplay(null);
    setPlayingUI(false);
    return;
  }

  currentIndex = (index + activeQueue.length) % activeQueue.length;
  const song = activeQueue[currentIndex];
  updatePlayerDisplay(song);
  progressBarEl.value = 0;
  currentTimeEl.textContent = '00:00';
  totalTimeEl.textContent = '00:00';

  const audioUrl = getSongAudioUrl(song);
  if (!audioUrl) {
    audioEl.removeAttribute('src');
    setPlayingUI(false);
    return;
  }

  audioEl.src = audioUrl;
  audioEl.load();

  if (autoPlay) {
    audioEl
      .play()
      .then(() => {
        setPlayingUI(true);
      })
      .catch(() => {
        setPlayingUI(false);
      });
  } else {
    setPlayingUI(false);
    syncActiveSongHighlight();
  }
}

function togglePlayPause() {
  const song = getCurrentSong();
  if (!song) {
    const liked = getLikedSongs();
    if (liked.length) {
      activeQueue = liked;
      loadSong(0, true);
    }
    return;
  }

  if (audioEl.paused) {
    if (!audioEl.src) {
      loadSong(currentIndex, true);
      return;
    }
    audioEl
      .play()
      .then(() => {
        setPlayingUI(true);
      })
      .catch(() => {
        setPlayingUI(false);
      });
  } else {
    audioEl.pause();
    setPlayingUI(false);
  }
}

function playFromList(list, index = 0) {
  if (!list.length) return;
  activeQueue = [...list];
  loadSong(index, true);
}

// ===== 渲染歌曲列表 =====

function renderSongList(container, songs, listType) {
  if (!songs.length) {
    container.innerHTML = '<div class="empty-state">该分类下暂时还没有歌曲。</div>';
    return;
  }

  const currentSong = getCurrentSong();
  container.innerHTML = songs
    .map((song, idx) => {
      const isCurrent = currentSong && String(currentSong.id) === String(song.id);
      const cover = escapeHtml(song.cover || DEFAULT_MUSIC_COVER);
      const title = escapeHtml(song.title);
      const artist = escapeHtml(song.artist || '未知歌手');
      const album = escapeHtml(song.album || '');
      const genre = escapeHtml(song.genre || '');
      const id = escapeHtml(song.id);

      return `
        <div
          class="song-row${isCurrent ? ' active' : ''}"
          data-song-id="${id}"
          data-list-type="${listType}"
          data-index="${idx}"
          role="button"
          tabindex="0"
        >
          <span class="song-index">${isCurrent && isPlaying ? '♪' : idx + 1}</span>
          <img src="${cover}" alt="${title} 封面" class="song-thumb" loading="lazy" referrerpolicy="no-referrer" />
          <div class="song-main">
            <div class="song-title">${title}</div>
            <div class="song-sub">${artist}${album ? ` · ${album}` : ''}</div>
          </div>
          ${genre ? `<span class="badge">${genre}</span>` : ''}
          <span class="song-play-tag">${isCurrent && isPlaying ? '播放中' : '播放'}</span>
        </div>
      `;
    })
    .join('');
}

function syncActiveSongHighlight() {
  const currentSong = getCurrentSong();
  const currentId = currentSong ? String(currentSong.id) : '';
  document.querySelectorAll('.song-row').forEach((row) => {
    const isCurrent = currentId && row.dataset.songId === currentId;
    row.classList.toggle('active', Boolean(isCurrent));
    const indexEl = row.querySelector('.song-index');
    const tagEl = row.querySelector('.song-play-tag');
    if (indexEl) {
      indexEl.textContent = isCurrent && isPlaying ? '♪' : String(Number(row.dataset.index) + 1);
    }
    if (tagEl) {
      tagEl.textContent = isCurrent && isPlaying ? '播放中' : '播放';
    }
  });
}

// ===== 1. 我喜欢 =====

function renderFavorites() {
  const liked = getLikedSongs();
  favoritesSubtitleEl.textContent = `共 ${liked.length} 首喜欢的音乐`;
  renderSongList(favoritesListEl, liked, 'favorites');
}

// ===== 2. 歌手 =====

function getSongArtists(song) {
  if (Array.isArray(song.artists) && song.artists.length) {
    return song.artists.map((a) => String(a).trim()).filter(Boolean);
  }
  if (song.artist) {
    return String(song.artist)
      .split(/\s*\/\s*/)
      .map((a) => a.trim())
      .filter(Boolean);
  }
  return ['未知歌手'];
}

function buildArtistList() {
  const liked = getLikedSongs();
  const artistMap = new Map();

  (musicData.artists || []).forEach((artist) => {
    artistMap.set(artist.name, {
      name: artist.name,
      avatar: artist.avatar || DEFAULT_MUSIC_COVER,
      desc: artist.desc || '',
      songs: [],
    });
  });

  liked.forEach((song) => {
    getSongArtists(song).forEach((name) => {
      if (!artistMap.has(name)) {
        artistMap.set(name, {
          name,
          avatar: song.cover || DEFAULT_MUSIC_COVER,
          desc: song.genre || '',
          songs: [],
        });
      }
      artistMap.get(name).songs.push(song);
    });
  });

  return Array.from(artistMap.values()).sort(
    (a, b) => b.songs.length - a.songs.length || a.name.localeCompare(b.name, 'zh-CN')
  );
}

function renderArtists() {
  const artists = buildArtistList();
  if (!artists.length) {
    artistGridEl.innerHTML = '<div class="empty-state">还没有添加喜欢的歌手。</div>';
    artistSongsSectionEl.classList.add('hidden');
    return;
  }

  artistGridEl.innerHTML = artists
    .map((artist) => {
      const active = artist.name === selectedArtist;
      return `
        <button
          type="button"
          class="artist-card${active ? ' active' : ''}"
          data-artist="${escapeHtml(artist.name)}"
        >
          <img src="${escapeHtml(artist.avatar)}" alt="${escapeHtml(artist.name)}" class="artist-avatar" loading="lazy" referrerpolicy="no-referrer" />
          <div class="artist-card-info">
            <div class="artist-name">${escapeHtml(artist.name)}</div>
            <div class="artist-desc">${escapeHtml(artist.desc || '我喜欢的歌手')}</div>
            <div class="artist-count">${artist.songs.length} 首喜欢</div>
          </div>
        </button>
      `;
    })
    .join('');

  if (selectedArtist) {
    const target = artists.find((a) => a.name === selectedArtist);
    if (target) {
      selectedArtistTitleEl.textContent = `${target.name} · 我喜欢的音乐`;
      selectedArtistMetaEl.textContent = `共 ${target.songs.length} 首`;
      renderSongList(artistSongListEl, target.songs, 'artist');
      artistSongsSectionEl.classList.remove('hidden');
      return;
    }
  }
  artistSongsSectionEl.classList.add('hidden');
}

// ===== 3. 音乐类型 =====

function buildGenreList() {
  const liked = getLikedSongs();
  const baseGenres = Array.isArray(musicData.genres) && musicData.genres.length
    ? musicData.genres
    : DEFAULT_GENRES;

  const genreMap = new Map();
  baseGenres.forEach((g) => genreMap.set(g, []));
  liked.forEach((song) => {
    const g = String(song.genre || '').trim();
    if (!g) return;
    if (!genreMap.has(g)) {
      genreMap.set(g, []);
    }
    genreMap.get(g).push(song);
  });

  return Array.from(genreMap.entries()).map(([name, songs]) => ({
    name,
    icon: GENRE_ICONS[name] || '🎵',
    songs,
  }));
}

function renderGenres() {
  const genres = buildGenreList();
  genreGridEl.innerHTML = genres
    .map((genre) => {
      const active = genre.name === selectedGenre;
      return `
        <button
          type="button"
          class="genre-card${active ? ' active' : ''}"
          data-genre="${escapeHtml(genre.name)}"
        >
          <span class="genre-icon" aria-hidden="true">${genre.icon}</span>
          <div class="genre-card-info">
            <div class="genre-name">${escapeHtml(genre.name)}</div>
            <div class="genre-count">${genre.songs.length} 首喜欢</div>
          </div>
        </button>
      `;
    })
    .join('');

  if (selectedGenre) {
    const target = genres.find((g) => g.name === selectedGenre);
    if (target) {
      selectedGenreTitleEl.textContent = `${target.name} · 我喜欢的音乐`;
      selectedGenreMetaEl.textContent = `共 ${target.songs.length} 首`;
      renderSongList(genreSongListEl, target.songs, 'genre');
      genreSongsSectionEl.classList.remove('hidden');
      return;
    }
  }
  genreSongsSectionEl.classList.add('hidden');
}

function updateStats() {
  const liked = getLikedSongs();
  const artists = buildArtistList();
  const genres = buildGenreList();
  statsBarEl.textContent = `共收藏 ${liked.length} 首喜欢 · ${artists.length} 位歌手 · ${genres.length} 个类型`;
}

// ===== 事件绑定 =====

function getListByType(type) {
  if (type === 'artist') {
    const artist = buildArtistList().find((a) => a.name === selectedArtist);
    return artist ? artist.songs : [];
  }
  if (type === 'genre') {
    const genre = buildGenreList().find((g) => g.name === selectedGenre);
    return genre ? genre.songs : [];
  }
  return getLikedSongs();
}

function handleSongRowTrigger(e) {
  const row = e.target.closest('.song-row');
  if (!row) return;
  const list = getListByType(row.dataset.listType);
  const idx = Number(row.dataset.index);
  playFromList(list, idx);
}

[favoritesListEl, artistSongListEl, genreSongListEl].forEach((listEl) => {
  listEl.addEventListener('click', handleSongRowTrigger);
  listEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleSongRowTrigger(e);
    }
  });
});

// 顶部 Tab 切换
document.querySelectorAll('.music-tab').forEach((tabBtn) => {
  tabBtn.addEventListener('click', () => {
    const target = tabBtn.dataset.tab;
    document.querySelectorAll('.music-tab').forEach((btn) => {
      const active = btn.dataset.tab === target;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    document.querySelectorAll('.music-panel').forEach((panel) => {
      panel.classList.toggle('hidden', panel.id !== `tab-${target}`);
    });
  });
});

// 点击歌手卡片
artistGridEl.addEventListener('click', (e) => {
  const card = e.target.closest('.artist-card[data-artist]');
  if (!card) return;
  selectedArtist = card.dataset.artist;
  renderArtists();
});

// 点击音乐类型卡片
genreGridEl.addEventListener('click', (e) => {
  const card = e.target.closest('.genre-card[data-genre]');
  if (!card) return;
  selectedGenre = card.dataset.genre;
  renderGenres();
});

playAllFavoritesBtn.addEventListener('click', () => {
  playFromList(getLikedSongs(), 0);
});

playArtistSongsBtn.addEventListener('click', () => {
  playFromList(getListByType('artist'), 0);
});

playGenreSongsBtn.addEventListener('click', () => {
  playFromList(getListByType('genre'), 0);
});

// 播放器控制
playPauseBtn.addEventListener('click', togglePlayPause);

prevBtn.addEventListener('click', () => {
  if (!activeQueue.length) return;
  loadSong(currentIndex - 1, true);
});

nextBtn.addEventListener('click', () => {
  if (!activeQueue.length) return;
  loadSong(currentIndex + 1, true);
});

// 音频事件
audioEl.addEventListener('loadedmetadata', () => {
  totalTimeEl.textContent = formatTime(audioEl.duration);
});

audioEl.addEventListener('timeupdate', () => {
  if (isSeeking || !Number.isFinite(audioEl.duration) || audioEl.duration <= 0) return;
  const percent = (audioEl.currentTime / audioEl.duration) * 100;
  progressBarEl.value = percent;
  currentTimeEl.textContent = formatTime(audioEl.currentTime);
});

audioEl.addEventListener('ended', () => {
  if (activeQueue.length > 1) {
    loadSong(currentIndex + 1, true);
  } else {
    setPlayingUI(false);
  }
});

audioEl.addEventListener('error', () => {
  if (audioEl.src) {
    setPlayingUI(false);
  }
});

progressBarEl.addEventListener('input', () => {
  isSeeking = true;
  if (Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
    const previewTime = (Number(progressBarEl.value) / 100) * audioEl.duration;
    currentTimeEl.textContent = formatTime(previewTime);
  }
});

progressBarEl.addEventListener('change', () => {
  if (Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
    audioEl.currentTime = (Number(progressBarEl.value) / 100) * audioEl.duration;
  }
  isSeeking = false;
});

// 播放器封面加载失败时回退默认图
playerCoverEl.addEventListener('error', () => {
  if (!playerCoverEl.src.endsWith('/covers/titles.png')) {
    playerCoverEl.src = DEFAULT_MUSIC_COVER;
  }
});

// 初始化
async function initMusic() {
  try {
    const res = await fetch('./data/music.json', { cache: 'no-cache' });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const raw = await res.json();
    musicData = {
      genres: Array.isArray(raw.genres) && raw.genres.length ? raw.genres : [...DEFAULT_GENRES],
      artists: Array.isArray(raw.artists) ? raw.artists : [],
      songs: Array.isArray(raw.songs) ? raw.songs : [],
    };

    const liked = getLikedSongs();
    const artists = buildArtistList();
    const genres = buildGenreList();

    selectedArtist = artists[0]?.name || '';
    selectedGenre = genres[0]?.name || '';

    updateStats();
    renderFavorites();
    renderArtists();
    renderGenres();

    if (liked.length) {
      activeQueue = liked;
      loadSong(0, false);
    } else {
      updatePlayerDisplay(null);
    }
  } catch (err) {
    statsBarEl.textContent = '数据加载失败';
    noticeEl.classList.remove('hidden');
    noticeEl.innerHTML =
      '<strong>无法读取 data/music.json：</strong>如果直接双击打开本地 HTML，浏览器会拦截本地 fetch 请求，请通过本地服务器或 GitHub Pages 预览。';
    console.error(err);
  }
}

initMusic();
