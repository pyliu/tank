// 音效管理器：以原生 HTMLAudioElement 物件池取代 Win32 PlaySound
// 支援重疊音效播放、靜音持久化與瀏覽器 Autoplay 政策防呆（相容本地與網站伺服器開啟）
(function (global) {
  'use strict';

  const SOUND_FILES = {
    shoot: 'assets/audio/shoot.wav',
    dead: 'assets/audio/dead.wav',
    engine: 'assets/audio/engine.wav',
    clear: 'assets/audio/clear.wav',
    reminder: 'assets/audio/reminder.wav',
    start: 'assets/audio/start.wav',
    gameover: 'assets/audio/gameover.wav',
    bulletcollide: 'assets/audio/bulletcollide.wav',
    allclear: 'assets/audio/allclear.wav'
  };

  const POOL_SIZE = 4;
  const MUTE_STORAGE_KEY = 'tank-battle-muted';

  class SoundManager {
    constructor() {
      this.pools = {};
      this.poolCursor = {};
      this.unlocked = false;
      this.muted = this._loadMutePref();
      this._initPools();
    }

    _loadMutePref() {
      try {
        return localStorage.getItem(MUTE_STORAGE_KEY) === '1';
      } catch (_) {
        return false;
      }
    }

    _saveMutePref() {
      try {
        localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? '1' : '0');
      } catch (_) {
        // 離線或無痕模式忽略儲存錯誤
      }
    }

    _initPools() {
      Object.keys(SOUND_FILES).forEach((name) => {
        const src = SOUND_FILES[name];
        const list = [];
        for (let i = 0; i < POOL_SIZE; i += 1) {
          const audio = new Audio(src);
          audio.preload = 'auto';
          list.push(audio);
        }
        this.pools[name] = list;
        this.poolCursor[name] = 0;
      });
    }

    unlock() {
      this.unlocked = true;
    }

    isMuted() {
      return this.muted;
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
      this._saveMutePref();
      if (this.muted) {
        this.stopAll();
      }
    }

    toggleMute() {
      this.setMuted(!this.muted);
      return this.muted;
    }

    play(name) {
      if (this.muted || !this.unlocked) {
        return;
      }
      const list = this.pools[name];
      if (!list || list.length === 0) {
        return;
      }
      const idx = this.poolCursor[name];
      this.poolCursor[name] = (idx + 1) % list.length;
      const audio = list[idx];
      try {
        audio.currentTime = 0;
        const promise = audio.play();
        if (promise && typeof promise.catch === 'function') {
          promise.catch(() => {
            // 靜默吞掉尚未解鎖或被中斷的播放錯誤
          });
        }
      } catch (_) {
        // 忽略瀏覽器播放限制例外
      }
    }

    stopAll() {
      Object.keys(this.pools).forEach((name) => {
        this.pools[name].forEach((audio) => {
          try {
            audio.pause();
            audio.currentTime = 0;
          } catch (_) {
            // ignore
          }
        });
      });
    }
  }

  global.TankSoundManager = SoundManager;
})(window);
