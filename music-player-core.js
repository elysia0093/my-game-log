(() => {
  const DEFAULT_MUSIC_COVER = './covers/titles.png';
  const DEFAULT_GENRES = ['纯音乐', '古典音乐', 'ACG音乐'];

  function createGlobalMusicEngine() {
    const audio = new Audio();
    audio.preload = 'metadata';

    let musicData = { genres: [...DEFAULT_GENRES], artists: [], songs: [] };
    let activeQueue = [];
    let currentIndex = -1;
    let isPlaying = false;
    let loadError = null;
    let loaded = false;
    const listeners = new Set();

    function getLikedSongs() {
      return musicData.songs.filter((song) => song.liked !== false);
    }

    function getSongAudioUrl(song) {
      if (!song) return '';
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

    function getState() {
      return {
        loaded,
        loadError,
        musicData,
        activeQueue,
        currentIndex,
        currentSong: getCurrentSong(),
        isPlaying,
        currentTime: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
        duration: Number.isFinite(audio.duration) ? audio.duration : 0,
      };
    }

    function emit(eventType = 'state') {
      const snapshot = getState();
      listeners.forEach((fn) => {
        try {
          fn(snapshot, eventType);
        } catch {
          // 忽略已销毁 iframe 的残留监听器异常
          listeners.delete(fn);
        }
      });
    }

    function subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    }

    function loadSong(index, autoPlay = false) {
      if (!activeQueue.length) {
        currentIndex = -1;
        audio.pause();
        audio.removeAttribute('src');
        isPlaying = false;
        emit('track');
        return;
      }

      currentIndex = (index + activeQueue.length) % activeQueue.length;
      const song = activeQueue[currentIndex];
      const audioUrl = getSongAudioUrl(song);

      if (!audioUrl) {
        audio.pause();
        audio.removeAttribute('src');
        isPlaying = false;
        emit('track');
        return;
      }

      audio.src = audioUrl;
      audio.load();
      isPlaying = false;
      emit('track');

      if (autoPlay) {
        audio
          .play()
          .then(() => {
            isPlaying = true;
            emit('playstate');
          })
          .catch(() => {
            isPlaying = false;
            emit('playstate');
          });
      }
    }

    function playFromList(list, index = 0) {
      if (!Array.isArray(list) || !list.length) return;
      activeQueue = [...list];
      loadSong(index, true);
    }

    function togglePlayPause() {
      const song = getCurrentSong();
      if (!song) {
        const liked = getLikedSongs();
        if (liked.length) {
          activeQueue = [...liked];
          loadSong(0, true);
        }
        return;
      }

      if (audio.paused) {
        if (!audio.src) {
          loadSong(currentIndex, true);
          return;
        }
        audio
          .play()
          .then(() => {
            isPlaying = true;
            emit('playstate');
          })
          .catch(() => {
            isPlaying = false;
            emit('playstate');
          });
      } else {
        audio.pause();
        isPlaying = false;
        emit('playstate');
      }
    }

    function prev() {
      if (!activeQueue.length) return;
      loadSong(currentIndex - 1, true);
    }

    function next() {
      if (!activeQueue.length) return;
      loadSong(currentIndex + 1, true);
    }

    function seekPercent(percent) {
      if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
      const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
      audio.currentTime = (clamped / 100) * audio.duration;
      emit('time');
    }

    audio.addEventListener('play', () => {
      if (!isPlaying) {
        isPlaying = true;
        emit('playstate');
      }
    });

    audio.addEventListener('pause', () => {
      if (isPlaying) {
        isPlaying = false;
        emit('playstate');
      }
    });

    audio.addEventListener('loadedmetadata', () => emit('time'));
    audio.addEventListener('timeupdate', () => emit('time'));

    audio.addEventListener('ended', () => {
      if (activeQueue.length > 1) {
        loadSong(currentIndex + 1, true);
      } else {
        isPlaying = false;
        emit('playstate');
      }
    });

    audio.addEventListener('error', () => {
      if (audio.src) {
        isPlaying = false;
        emit('playstate');
      }
    });

    const readyPromise = (async () => {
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
        if (liked.length && !activeQueue.length) {
          activeQueue = [...liked];
          loadSong(0, false);
        }
        loaded = true;
        loadError = null;
      } catch (err) {
        loaded = true;
        loadError = err;
        console.error('加载 music.json 失败:', err);
      }
      emit('loaded');
      return getState();
    })();

    return {
      DEFAULT_MUSIC_COVER,
      DEFAULT_GENRES,
      ready: () => readyPromise,
      getState,
      getLikedSongs,
      getSongAudioUrl,
      subscribe,
      loadSong,
      playFromList,
      togglePlayPause,
      prev,
      next,
      seekPercent,
    };
  }

  window.createGlobalMusicEngine = createGlobalMusicEngine;
})();
