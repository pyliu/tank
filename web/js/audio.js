// 音效管理器：優先使用 Web Audio API 預先解碼 AudioBuffer（零主執行緒阻塞、超低延遲），
// 若在 file:// 脫機環境無法 fetch，則自動無縫降級為 HTMLAudioElement 物件池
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
      this.audioCtx = null;
      this.buffers = {};
      this.webAudioLoaded = false;
      this.unlocked = false;
      this.muted = this._loadMutePref();

      this._initHtmlPools();
      this._tryInitWebAudio();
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
      } catch (_) {}
    }

    _initHtmlPools() {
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

    _tryInitWebAudio() {
      if (global.location && global.location.protocol === 'file:') {
        return;
      }
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx || typeof global.fetch !== 'function') {
        return;
      }
      try {
        this.audioCtx = new AudioCtx();
      } catch (_) {
        this.audioCtx = null;
        return;
      }

      const entries = Object.keys(SOUND_FILES);
      Promise.all(entries.map((name) => (
        global.fetch(SOUND_FILES[name])
          .then((res) => (res.ok ? res.arrayBuffer() : null))
          .then((buf) => (buf && this.audioCtx ? this.audioCtx.decodeAudioData(buf) : null))
          .then((decoded) => {
            if (decoded) {
              this.buffers[name] = decoded;
            }
          })
          .catch(() => null)
      ))).then(() => {
        if (Object.keys(this.buffers).length > 0) {
          this.webAudioLoaded = true;
        }
      });
    }

    unlock() {
      this.unlocked = true;
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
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

      // 優先走 Web Audio API（獨立音訊執行緒，零主執行緒卡頓）
      if (this.audioCtx && this.buffers[name]) {
        try {
          if (this.audioCtx.state === 'suspended') {
            this.audioCtx.resume().catch(() => {});
          }
          const src = this.audioCtx.createBufferSource();
          src.buffer = this.buffers[name];
          src.connect(this.audioCtx.destination);
          src.start(0);
          return;
        } catch (_) {
          // 失敗時降級使用 HTMLAudioElement
        }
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
          promise.catch(() => {});
        }
      } catch (_) {}
    }

    stopAll() {
      Object.keys(this.pools).forEach((name) => {
        this.pools[name].forEach((audio) => {
          try {
            audio.pause();
            audio.currentTime = 0;
          } catch (_) {}
        });
      });
    }
  }

  global.TankSoundManager = SoundManager;
})(window);
