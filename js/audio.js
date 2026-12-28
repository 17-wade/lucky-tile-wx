/**
 * 高保真麻将物理音效、声学无缝循环背景音乐与真人感双音色打牌播报引擎
 * 全面兼容微信小游戏（wx.createInnerAudioContext / wx.createWebAudioContext）与浏览器
 */
(function (root) {
  const CN_NUMS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const TILE_VOICE_LABELS = [];
  for (let i = 0; i < 9; i++) TILE_VOICE_LABELS.push(`${CN_NUMS[i]}万`);
  for (let i = 0; i < 9; i++) TILE_VOICE_LABELS.push(`${CN_NUMS[i]}筒`);
  TILE_VOICE_LABELS.push('幺鸡');
  for (let i = 1; i < 9; i++) TILE_VOICE_LABELS.push(`${CN_NUMS[i]}条`);
  TILE_VOICE_LABELS.push('东风', '南风', '西风', '北风', '红中', '发财', '白板');

  const ACTION_VOICE_LABELS = {
    chi: '吃',
    pong: '碰',
    kong: '杠',
    angang: '暗杠',
    bugang: '补杠',
    hu: '胡啦',
    zimo: '自摸',
    gangkai: '杠上开花'
  };

  const BGM_TRACKS = [
    { id: 'guzheng', name: '🎋 江南丝竹', src: 'audio/bgm/guzheng.m4a', vol: 0.30 },
    { id: 'teahouse', name: '🍵 暖夜茶馆', src: 'audio/bgm/teahouse.m4a', vol: 0.30 },
    { id: 'festive', name: '🏮 金玉满堂', src: 'audio/bgm/festive.m4a', vol: 0.28 },
    { id: 'off', name: '🔇 关闭音乐', src: '', vol: 0 }
  ];

  const VOICE_STYLES = [
    { id: 'sweet', name: '甜美普通话', shortName: '普通话', dir: 'audio/voice' },
    { id: 'dongbei', name: '地道东北话', shortName: '东北话', dir: 'audio/voice_db' }
  ];

  class MahjongAudio {
    constructor() {
      this.BGM_TRACKS = BGM_TRACKS;
      this.VOICE_STYLES = VOICE_STYLES;
      this.muted = false;
      this.ctx = null;
      this._noiseBuffer = null;
      this._wxAudioConfigured = false;

      // 独立语音通道 + 4路音效轮转池 + 独立循环BGM通道
      this._wxVoiceCtx = null;
      this._htmlVoice = null;
      this._voiceTimer = null;

      this._wxSfxPool = [];
      this._htmlSfxPool = [];
      this._sfxPoolIdx = 0;

      this._wxBgmCtx = null;
      this._htmlBgm = null;
      this._bgmPlayingSrc = '';

      this.bgmTrack = 'guzheng';
      this.voiceStyle = 'sweet';
      this._bgmUnlocked = false;
      this._bgmHidden = false;
      this._hookLifecycle();
    }

    _configureWxAudio() {
      if (this._wxAudioConfigured) return;
      this._wxAudioConfigured = true;
      try {
        if (typeof wx !== 'undefined' && typeof wx.setInnerAudioOption === 'function') {
          wx.setInnerAudioOption({ obeyMuteSwitch: false, mixWithOther: true });
        }
      } catch (_) {}
    }

    _hookLifecycle() {
      try {
        if (typeof wx !== 'undefined') {
          if (typeof wx.onHide === 'function') {
            wx.onHide(() => {
              this._bgmHidden = true;
              this._pauseBgm();
            });
          }
          if (typeof wx.onShow === 'function') {
            wx.onShow(() => {
              this._bgmHidden = false;
              if (this._bgmUnlocked && !this.muted && this.bgmTrack !== 'off') {
                this._startBgm();
              }
            });
          }
        } else if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
          document.addEventListener('visibilitychange', () => {
            this._bgmHidden = Boolean(document.hidden);
            if (this._bgmHidden) this._pauseBgm();
            else if (this._bgmUnlocked && !this.muted && this.bgmTrack !== 'off') this._startBgm();
          });
        }
      } catch (_) {}
    }

    // ==================== 背景音乐控制（原生声学循环文件） ====================
    _pauseBgm() {
      try {
        if (this._wxBgmCtx && typeof this._wxBgmCtx.pause === 'function') this._wxBgmCtx.pause();
      } catch (_) {}
      try {
        if (this._htmlBgm && typeof this._htmlBgm.pause === 'function') this._htmlBgm.pause();
      } catch (_) {}
    }

    _stopBgm() {
      try {
        if (this._wxBgmCtx && typeof this._wxBgmCtx.stop === 'function') this._wxBgmCtx.stop();
      } catch (_) {}
      try {
        if (this._htmlBgm) {
          this._htmlBgm.pause();
          this._htmlBgm.currentTime = 0;
        }
      } catch (_) {}
      this._bgmPlayingSrc = '';
    }

    _startBgm() {
      if (this.muted || this._bgmHidden || this.bgmTrack === 'off') return;
      const info = this.getBgmTrackInfo();
      if (!info || !info.src) return;

      if (typeof wx !== 'undefined' && typeof wx.createInnerAudioContext === 'function') {
        try {
          this._configureWxAudio();
          if (!this._wxBgmCtx) {
            this._wxBgmCtx = wx.createInnerAudioContext();
            this._wxBgmCtx.loop = true;
          }
          this._wxBgmCtx.volume = info.vol;
          if (this._bgmPlayingSrc !== info.src) {
            try { this._wxBgmCtx.stop(); } catch (_) {}
            this._wxBgmCtx.src = info.src;
            this._bgmPlayingSrc = info.src;
          }
          this._wxBgmCtx.play();
        } catch (_) {}
        return;
      }

      if (typeof Audio !== 'undefined') {
        try {
          if (!this._htmlBgm) {
            this._htmlBgm = new Audio();
            this._htmlBgm.loop = true;
          }
          this._htmlBgm.volume = info.vol;
          if (this._bgmPlayingSrc !== info.src) {
            this._htmlBgm.pause();
            this._htmlBgm.src = info.src;
            this._htmlBgm.currentTime = 0;
            this._bgmPlayingSrc = info.src;
          }
          const p = this._htmlBgm.play();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch (_) {}
      }
    }

    setBgm(trackId) {
      const valid = BGM_TRACKS.some((t) => t.id === trackId);
      this.bgmTrack = valid ? trackId : 'guzheng';
      if (this.bgmTrack === 'off' || this.muted) {
        this._stopBgm();
      } else if (this._bgmUnlocked && !this._bgmHidden) {
        this._startBgm();
      }
      return this.bgmTrack;
    }

    getBgm() {
      return this.bgmTrack;
    }

    getBgmTrackInfo() {
      return BGM_TRACKS.find((t) => t.id === this.bgmTrack) || BGM_TRACKS[0];
    }

    cycleBgm() {
      const idx = BGM_TRACKS.findIndex((t) => t.id === this.bgmTrack);
      const next = BGM_TRACKS[(idx + 1) % BGM_TRACKS.length];
      return this.setBgm(next.id);
    }

    unlockAndStartBgm() {
      this._bgmUnlocked = true;
      this.ensure();
      if (!this.muted && this.bgmTrack !== 'off' && !this._bgmHidden) {
        this._startBgm();
      }
    }

    // ==================== 播报音色控制（甜美普通话 / 地道东北话） ====================
    setVoiceStyle(styleId) {
      const valid = VOICE_STYLES.some((v) => v.id === styleId);
      this.voiceStyle = valid ? styleId : 'sweet';
      return this.voiceStyle;
    }

    getVoiceStyle() {
      return this.voiceStyle;
    }

    getVoiceStyleInfo() {
      return VOICE_STYLES.find((v) => v.id === this.voiceStyle) || VOICE_STYLES[0];
    }

    cycleVoiceStyle() {
      const idx = VOICE_STYLES.findIndex((v) => v.id === this.voiceStyle);
      const next = VOICE_STYLES[(idx + 1) % VOICE_STYLES.length];
      return this.setVoiceStyle(next.id);
    }

    setMuted(flag) {
      this.muted = Boolean(flag);
      if (this.muted) {
        this.stopVoice();
        this._pauseBgm();
      } else if (this._bgmUnlocked && this.bgmTrack !== 'off') {
        this._startBgm();
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      if (this.muted) {
        this.stopVoice();
        this._pauseBgm();
      } else {
        this.button();
        if (this._bgmUnlocked && this.bgmTrack !== 'off') this._startBgm();
      }
      return this.muted;
    }

    // ==================== 高保真音效轮转池（不互相掐断） ====================
    playSfx(name, vol = 0.85, fallbackFn = null) {
      if (this.muted || !name) return;
      const src = `audio/sfx/${name}.m4a`;

      if (typeof wx !== 'undefined' && typeof wx.createInnerAudioContext === 'function') {
        try {
          this._configureWxAudio();
          const poolSize = 4;
          if (this._wxSfxPool.length < poolSize) {
            const c = wx.createInnerAudioContext();
            this._wxSfxPool.push(c);
          }
          const ctx = this._wxSfxPool[this._sfxPoolIdx % this._wxSfxPool.length];
          this._sfxPoolIdx += 1;
          try { ctx.stop(); } catch (_) {}
          ctx.volume = vol;
          ctx.src = src;
          ctx.play();
          return;
        } catch (_) {}
      }

      if (typeof Audio !== 'undefined') {
        try {
          const poolSize = 4;
          if (this._htmlSfxPool.length < poolSize) {
            this._htmlSfxPool.push(new Audio());
          }
          const el = this._htmlSfxPool[this._sfxPoolIdx % this._htmlSfxPool.length];
          this._sfxPoolIdx += 1;
          el.pause();
          el.src = src;
          el.currentTime = 0;
          el.volume = vol;
          const p = el.play();
          if (p && typeof p.catch === 'function') {
            p.catch(() => { if (fallbackFn) fallbackFn(); });
          }
          return;
        } catch (_) {}
      }

      if (fallbackFn) fallbackFn();
    }

    // ==================== 真人感神经语音打牌播报 ====================
    stopVoice() {
      if (this._voiceTimer) {
        clearTimeout(this._voiceTimer);
        this._voiceTimer = null;
      }
      try {
        if (this._wxVoiceCtx && typeof this._wxVoiceCtx.stop === 'function') this._wxVoiceCtx.stop();
      } catch (_) {}
      try {
        if (this._htmlVoice) {
          this._htmlVoice.pause();
          this._htmlVoice.currentTime = 0;
        }
      } catch (_) {}
      try {
        if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel();
      } catch (_) {}
    }

    playVoice(key, fallbackText, delayMs = 60) {
      if (this.muted || !key) return;
      if (this._voiceTimer) {
        clearTimeout(this._voiceTimer);
        this._voiceTimer = null;
      }

      const run = () => {
        if (this.muted) return;
        const vInfo = this.getVoiceStyleInfo();
        const primarySrc = `${vInfo.dir}/${key}.m4a`;
        const fallbackSrc = `audio/voice/${key}.m4a`;

        if (typeof wx !== 'undefined' && typeof wx.createInnerAudioContext === 'function') {
          try {
            this._configureWxAudio();
            if (!this._wxVoiceCtx) {
              this._wxVoiceCtx = wx.createInnerAudioContext();
              this._wxVoiceCtx.volume = 1.0;
            }
            try { this._wxVoiceCtx.stop(); } catch (_) {}
            this._wxVoiceCtx.src = primarySrc;
            this._wxVoiceCtx.play();
          } catch (_) {}
          return;
        }

        if (typeof Audio !== 'undefined') {
          try {
            if (!this._htmlVoice) this._htmlVoice = new Audio();
            this._htmlVoice.pause();
            this._htmlVoice.src = primarySrc;
            this._htmlVoice.currentTime = 0;
            this._htmlVoice.volume = 0.96;
            const p = this._htmlVoice.play();
            if (p && typeof p.catch === 'function') {
              p.catch(() => {
                if (primarySrc !== fallbackSrc) {
                  this._htmlVoice.src = fallbackSrc;
                  const p2 = this._htmlVoice.play();
                  if (p2 && typeof p2.catch === 'function') p2.catch(() => this._speakFallback(fallbackText));
                } else {
                  this._speakFallback(fallbackText);
                }
              });
            }
            return;
          } catch (_) {}
        }
        this._speakFallback(fallbackText);
      };

      if (delayMs > 0 && typeof setTimeout === 'function') {
        this._voiceTimer = setTimeout(() => {
          this._voiceTimer = null;
          run();
        }, delayMs);
      } else {
        run();
      }
    }

    _speakFallback(text) {
      if (this.muted || !text) return;
      try {
        if (typeof window !== 'undefined' && window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined') {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(text);
          u.lang = 'zh-CN';
          u.rate = 1.15;
          window.speechSynthesis.speak(u);
        }
      } catch (_) {}
    }

    announceTile(tileId) {
      if (tileId < 0 || tileId >= TILE_VOICE_LABELS.length) return;
      // 略微错开65ms，让清脆拍桌声先落下，人声紧随其后更像真人搓麻
      this.playVoice(`t_${tileId}`, TILE_VOICE_LABELS[tileId], 65);
    }

    announceAction(action) {
      if (!ACTION_VOICE_LABELS[action]) return;
      this.playVoice(`act_${action}`, ACTION_VOICE_LABELS[action], 55);
    }

    // ==================== WebAudio 兜底合成器（无外部文件时的降级保障） ====================
    ensure() {
      if (this.muted) return null;

      if (!this.ctx) {
        try {
          if (typeof wx !== 'undefined' && typeof wx.createWebAudioContext === 'function') {
            this._configureWxAudio();
            this.ctx = wx.createWebAudioContext();
          } else if (typeof window !== 'undefined') {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (AC) this.ctx = new AC();
          }
        } catch (_) {
          return null;
        }
      }

      if (!this.ctx) return null;
      try {
        if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
          this.ctx.resume().catch(() => {});
        }
      } catch (_) {}
      return this.ctx;
    }

    tone(f1, f2, dur, type = 'sine', vol = 0.08, delay = 0) {
      const ctx = this.ensure();
      if (!ctx) return;
      try {
        const now = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(Math.max(40, f1), now);
        if (f2 !== f1) osc.frequency.exponentialRampToValueAtTime(Math.max(40, f2), now + dur);
        gain.gain.setValueAtTime(0.0008, now);
        gain.gain.linearRampToValueAtTime(vol, now + Math.min(0.006, dur * 0.25));
        gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + dur + 0.01);
      } catch (_) {}
    }

    clackNoise(dur = 0.032, freq = 2200, q = 2.6, vol = 0.14, delay = 0) {
      const ctx = this.ensure();
      if (!ctx || typeof ctx.createBuffer !== 'function' || typeof ctx.createBufferSource !== 'function') return;
      try {
        if (!this._noiseBuffer) {
          const sampleRate = ctx.sampleRate || 44100;
          const len = Math.floor(sampleRate * 0.1);
          const buf = ctx.createBuffer(1, len, sampleRate);
          const data = buf.getChannelData(0);
          for (let i = 0; i < len; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleRate * 0.014));
          }
          this._noiseBuffer = buf;
        }
        const now = ctx.currentTime + delay;
        const src = ctx.createBufferSource();
        src.buffer = this._noiseBuffer;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        if (typeof ctx.createBiquadFilter === 'function') {
          const filter = ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(freq, now);
          filter.Q.setValueAtTime(q, now);
          src.connect(filter);
          filter.connect(gain);
        } else {
          src.connect(gain);
        }
        gain.connect(ctx.destination);
        src.start(now);
        src.stop(now + dur + 0.01);
      } catch (_) {}
    }

    // ==================== 业务音效方法（优先真实物理采样 .m4a） ====================
    button() {
      this.playSfx('button', 0.65, () => this.tone(720, 880, 0.04, 'sine', 0.05));
    }

    deal() {
      this.playSfx('deal', 0.85, () => {
        for (let i = 0; i < 6; i++) this.clackNoise(0.025, 2000 + i * 120, 2.6, 0.12, i * 0.055);
      });
    }

    tileTap() {
      this.playSfx('tile_tap', 0.72, () => this.clackNoise(0.02, 2600, 3.0, 0.1, 0));
    }

    draw() {
      this.playSfx('draw', 0.70, () => this.clackNoise(0.022, 1800, 2.4, 0.08, 0));
    }

    discard() {
      this.playSfx('discard', 0.92, () => {
        this.clackNoise(0.036, 2100, 2.2, 0.22, 0);
        this.tone(180, 110, 0.05, 'sine', 0.12, 0);
      });
    }

    claimAlert() {
      this.playSfx('claim_alert', 0.72, () => {
        this.tone(784, 784, 0.09, 'sine', 0.07, 0);
        this.tone(1046.5, 1046.5, 0.13, 'sine', 0.075, 0.08);
      });
    }

    chi() {
      this.playSfx('chi', 0.86, () => {
        this.clackNoise(0.032, 2200, 2.4, 0.18, 0);
        this.tone(659.25, 783.99, 0.12, 'sine', 0.08, 0.03);
      });
    }

    pong() {
      this.playSfx('pong', 0.88, () => {
        this.clackNoise(0.036, 2000, 2.2, 0.2, 0);
        this.clackNoise(0.032, 2400, 2.4, 0.18, 0.035);
      });
    }

    kong() {
      this.playSfx('kong', 0.92, () => {
        this.clackNoise(0.038, 1900, 2.0, 0.22, 0);
        this.clackNoise(0.038, 2300, 2.2, 0.2, 0.05);
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, f, 0.16, 'sine', 0.07, i * 0.045));
      });
    }

    luckyEvent() {
      this.playSfx('join', 0.80, () => {
        [587.33, 739.99, 880, 1174.66].forEach((f, i) => this.tone(f, f, 0.15, 'sine', 0.07, i * 0.05));
      });
    }

    hu() {
      this.playSfx('hu', 0.92, () => {
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => this.tone(f, f, 0.24, 'sine', 0.09, i * 0.06));
      });
    }

    bigWin() {
      this.playSfx('big_win', 0.96, () => {
        [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) => this.tone(f, f, 0.28, 'sine', 0.1, i * 0.055));
      });
    }

    announceChat(chatKey, fallbackText = '') {
      if (!chatKey) return;
      this.playVoice(chatKey, fallbackText, 15);
    }

    lose() {
      this.playSfx('lose', 0.72, () => {
        [659.25, 587.33, 523.25, 440].forEach((f, i) => this.tone(f, f, 0.16, 'sine', 0.065, i * 0.09));
      });
    }

    drawRound() {
      this.playSfx('draw_round', 0.72, () => {
        this.tone(587.33, 587.33, 0.16, 'sine', 0.06, 0);
        this.tone(440, 440, 0.22, 'sine', 0.06, 0.12);
      });
    }

    emote() {
      this.playSfx('emote', 0.72, () => {
        this.tone(880, 1174.66, 0.09, 'sine', 0.07, 0);
      });
    }

    throwWhoosh() {
      this.playSfx('whoosh', 0.75, () => {
        this.tone(360, 740, 0.14, 'sine', 0.055, 0);
      });
    }

    propHit(propId) {
      if (propId === 'alarm') {
        this.playSfx('alarm', 0.92, () => {
          this.tone(1980, 2460, 0.24, 'square', 0.07, 0);
        });
      } else if (propId === 'freeze') {
        this.playSfx('freeze', 0.90, () => {
          [1567.98, 2093, 2637, 3135.96].forEach((f, i) => this.tone(f, f, 0.18, 'sine', 0.06, i * 0.04));
        });
      } else if (propId === 'firecracker') {
        this.playSfx('firecracker', 0.94, () => {
          for (let i = 0; i < 6; i++) this.clackNoise(0.03, 1400 + i * 180, 1.5, 0.22, i * 0.065);
        });
      } else if (propId === 'egg' || propId === 'tomato') {
        this.playSfx('splat', 0.90, () => {
          this.clackNoise(0.08, 900, 1.4, 0.22, 0);
          this.tone(240, 85, 0.12, 'triangle', 0.12, 0);
        });
      } else {
        this.playSfx('bloom', 0.85, () => {
          [659.25, 783.99, 987.77, 1318.5].forEach((f, i) => this.tone(f, f, 0.16, 'sine', 0.07, i * 0.045));
        });
      }
    }

    invite() {
      this.playSfx('invite', 0.74, () => {
        this.tone(659.25, 880, 0.1, 'sine', 0.07, 0);
      });
    }

    join() {
      this.playSfx('join', 0.78, () => {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, f, 0.14, 'sine', 0.07, i * 0.055));
      });
    }
  }

  const audio = new MahjongAudio();
  audio.BGM_TRACKS = BGM_TRACKS;
  audio.VOICE_STYLES = VOICE_STYLES;
  if (typeof module !== 'undefined' && module.exports) module.exports = audio;
  else root.MJAudio = audio;
})(typeof globalThis !== 'undefined' ? globalThis : this);
