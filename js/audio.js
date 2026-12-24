/**
 * 清脆麻将敲击与好运彩蛋音效（兼容微信小游戏 wx.createWebAudioContext 与浏览器 WebAudio）
 */
(function (root) {
  const CN_NUMS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const TILE_VOICE_LABELS = [];
  for (let i = 0; i < 9; i++) TILE_VOICE_LABELS.push(`${CN_NUMS[i]}万`);
  for (let i = 0; i < 9; i++) TILE_VOICE_LABELS.push(`${CN_NUMS[i]}筒`);
  for (let i = 0; i < 9; i++) TILE_VOICE_LABELS.push(`${CN_NUMS[i]}条`);
  TILE_VOICE_LABELS.push('东风', '南风', '西风', '北风', '红中', '发财', '白板');

  const ACTION_VOICE_LABELS = {
    chi: '吃',
    pong: '碰',
    kong: '杠',
    hu: '胡了',
    zimo: '自摸'
  };

  const BGM_TRACKS = [
    { id: 'guzheng', name: '🎋 竹林古筝' },
    { id: 'teahouse', name: '🍵 茶馆爵士' },
    { id: 'festive', name: '🏮 喜庆迎春' },
    { id: 'off', name: '🔇 关闭音乐' }
  ];

  // 程序化背景音乐乐谱（柔和低音量，免外部大音频文件，双端即开即响）
  const BGM_PATTERNS = {
    guzheng: {
      stepMs: 290,
      type: 'triangle',
      melody: [523.25, 0, 587.33, 659.25, 783.99, 0, 659.25, 587.33, 523.25, 0, 392.0, 440.0, 523.25, 0, 440.0, 0, 659.25, 0, 783.99, 880.0, 783.99, 659.25, 587.33, 0, 523.25, 0, 659.25, 587.33, 392.0, 0, 440.0, 0],
      bass: [130.81, 146.83, 130.81, 110.0, 164.81, 196.0, 146.83, 130.81]
    },
    teahouse: {
      stepMs: 360,
      type: 'sine',
      melody: [329.63, 0, 392.0, 493.88, 0, 440.0, 392.0, 0, 349.23, 0, 440.0, 523.25, 0, 493.88, 392.0, 0],
      bass: [130.81, 110.0, 146.83, 196.0],
      chords: [
        [261.63, 329.63, 392.0, 493.88],
        [220.0, 261.63, 329.63, 392.0],
        [293.66, 349.23, 440.0, 523.25],
        [196.0, 246.94, 293.66, 349.23]
      ]
    },
    festive: {
      stepMs: 230,
      type: 'triangle',
      melody: [392.0, 440.0, 523.25, 0, 587.33, 659.25, 783.99, 0, 659.25, 587.33, 523.25, 587.33, 523.25, 0, 392.0, 0, 523.25, 587.33, 659.25, 783.99, 880.0, 783.99, 659.25, 0, 587.33, 523.25, 440.0, 523.25, 392.0, 0, 0, 0],
      bass: [196.0, 130.81, 146.83, 196.0, 130.81, 164.81, 146.83, 196.0]
    }
  };

  class MahjongAudio {
    constructor() {
      this.BGM_TRACKS = BGM_TRACKS;
      this.muted = false;
      this.ctx = null;
      this._noiseBuffer = null;
      this._wxAudioConfigured = false;
      this._wxVoiceCtx = null;
      this._htmlVoice = null;
      this.bgmTrack = 'guzheng';
      this._bgmTimer = null;
      this._bgmStep = 0;
      this._bgmUnlocked = false;
      this._bgmHidden = false;
      this._hookLifecycle();
    }

    _hookLifecycle() {
      try {
        if (typeof wx !== 'undefined') {
          if (typeof wx.onHide === 'function') {
            wx.onHide(() => {
              this._bgmHidden = true;
              this._stopBgmTimer();
            });
          }
          if (typeof wx.onShow === 'function') {
            wx.onShow(() => {
              this._bgmHidden = false;
              if (this._bgmUnlocked && !this.muted && this.bgmTrack !== 'off') {
                this._startBgmTimer();
              }
            });
          }
        } else if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
          document.addEventListener('visibilitychange', () => {
            this._bgmHidden = Boolean(document.hidden);
            if (this._bgmHidden) this._stopBgmTimer();
            else if (this._bgmUnlocked && !this.muted && this.bgmTrack !== 'off') this._startBgmTimer();
          });
        }
      } catch (_) {}
    }

    _stopBgmTimer() {
      if (this._bgmTimer) {
        clearInterval(this._bgmTimer);
        this._bgmTimer = null;
      }
    }

    _playBgmStep() {
      if (this.muted || this._bgmHidden || this.bgmTrack === 'off') return;
      const pat = BGM_PATTERNS[this.bgmTrack];
      if (!pat) return;
      const s = this._bgmStep;
      const melFreq = pat.melody[s % pat.melody.length];
      if (melFreq > 0) {
        this.tone(melFreq, melFreq * 0.996, (pat.stepMs / 1000) * 1.15, pat.type, 0.032, 0);
      }
      if (s % 4 === 0) {
        const barIdx = Math.floor(s / 4);
        const bassFreq = pat.bass[barIdx % pat.bass.length];
        if (bassFreq > 0) {
          this.tone(bassFreq, bassFreq, (pat.stepMs / 1000) * 3.0, 'sine', 0.028, 0);
        }
        if (pat.chords) {
          const ch = pat.chords[barIdx % pat.chords.length];
          ch.forEach((f) => {
            this.tone(f, f, (pat.stepMs / 1000) * 2.8, 'sine', 0.015, 0);
          });
        }
      }
      this._bgmStep = s + 1;
    }

    _startBgmTimer() {
      this._stopBgmTimer();
      if (this.muted || this._bgmHidden || this.bgmTrack === 'off') return;
      const pat = BGM_PATTERNS[this.bgmTrack];
      if (!pat || typeof setInterval !== 'function') return;
      this._playBgmStep();
      this._bgmTimer = setInterval(() => this._playBgmStep(), pat.stepMs);
    }

    setBgm(trackId) {
      const valid = BGM_TRACKS.some((t) => t.id === trackId);
      const next = valid ? trackId : 'guzheng';
      this.bgmTrack = next;
      this._bgmStep = 0;
      if (next === 'off' || this.muted) {
        this._stopBgmTimer();
      } else if (this._bgmUnlocked && !this._bgmHidden) {
        this._startBgmTimer();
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
      if (!this.muted && this.bgmTrack !== 'off' && !this._bgmTimer && !this._bgmHidden) {
        this._startBgmTimer();
      }
    }

    setMuted(flag) {
      this.muted = Boolean(flag);
      if (this.muted) {
        this.stopVoice();
        this._stopBgmTimer();
      } else if (this._bgmUnlocked && this.bgmTrack !== 'off') {
        this._startBgmTimer();
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      if (this.muted) {
        this.stopVoice();
        this._stopBgmTimer();
      } else {
        this.button();
        if (this._bgmUnlocked && this.bgmTrack !== 'off') this._startBgmTimer();
      }
      return this.muted;
    }

    stopVoice() {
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

    playVoice(key, fallbackText) {
      if (this.muted || !key) return;
      const src = `audio/voice/${key}.m4a`;

      if (typeof wx !== 'undefined' && typeof wx.createInnerAudioContext === 'function') {
        try {
          if (!this._wxAudioConfigured && typeof wx.setInnerAudioOption === 'function') {
            this._wxAudioConfigured = true;
            try { wx.setInnerAudioOption({ obeyMuteSwitch: false }); } catch (_) {}
          }
          if (!this._wxVoiceCtx) {
            this._wxVoiceCtx = wx.createInnerAudioContext();
            this._wxVoiceCtx.volume = 1.0;
          }
          try { this._wxVoiceCtx.stop(); } catch (_) {}
          this._wxVoiceCtx.src = src;
          this._wxVoiceCtx.play();
        } catch (_) {}
        return;
      }

      if (typeof Audio !== 'undefined') {
        try {
          if (!this._htmlVoice) this._htmlVoice = new Audio();
          this._htmlVoice.pause();
          this._htmlVoice.src = src;
          this._htmlVoice.currentTime = 0;
          this._htmlVoice.volume = 0.95;
          const p = this._htmlVoice.play();
          if (p && typeof p.catch === 'function') {
            p.catch(() => this._speakFallback(fallbackText));
          }
          return;
        } catch (_) {}
      }
      this._speakFallback(fallbackText);
    }

    _speakFallback(text) {
      if (this.muted || !text) return;
      try {
        if (typeof window !== 'undefined' && window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined') {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(text);
          u.lang = 'zh-CN';
          u.rate = 1.25;
          window.speechSynthesis.speak(u);
        }
      } catch (_) {}
    }

    announceTile(tileId) {
      if (tileId < 0 || tileId >= TILE_VOICE_LABELS.length) return;
      this.playVoice(`t_${tileId}`, TILE_VOICE_LABELS[tileId]);
    }

    announceAction(action) {
      if (!ACTION_VOICE_LABELS[action]) return;
      this.playVoice(`act_${action}`, ACTION_VOICE_LABELS[action]);
    }

    ensure() {
      if (this.muted) return null;

      if (!this.ctx) {
        try {
          if (typeof wx !== 'undefined' && typeof wx.createWebAudioContext === 'function') {
            if (!this._wxAudioConfigured && typeof wx.setInnerAudioOption === 'function') {
              this._wxAudioConfigured = true;
              try { wx.setInnerAudioOption({ obeyMuteSwitch: false }); } catch (_) {}
            }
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
        if (f2 !== f1) {
          osc.frequency.exponentialRampToValueAtTime(Math.max(40, f2), now + dur);
        }
        gain.gain.setValueAtTime(0.0008, now);
        gain.gain.linearRampToValueAtTime(vol, now + Math.min(0.008, dur * 0.25));
        gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + dur + 0.01);
      } catch (_) {}
    }

    /**
     * 短促带通噪声，用于模拟麻将牌碰撞与拍桌的清脆质感
     */
    clackNoise(dur = 0.035, freq = 1800, q = 2.2, vol = 0.14, delay = 0) {
      const ctx = this.ensure();
      if (!ctx || typeof ctx.createBuffer !== 'function' || typeof ctx.createBufferSource !== 'function') return;
      try {
        if (!this._noiseBuffer) {
          const sampleRate = ctx.sampleRate || 44100;
          const len = Math.floor(sampleRate * 0.12);
          const buf = ctx.createBuffer(1, len, sampleRate);
          const data = buf.getChannelData(0);
          for (let i = 0; i < len; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleRate * 0.025));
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

    button() {
      this.tone(660, 820, 0.045, 'sine', 0.06);
    }

    deal() {
      // 模拟洗牌/发牌连续清脆落牌声
      for (let i = 0; i < 6; i++) {
        const d = i * 0.055;
        this.clackNoise(0.028, 1700 + i * 110, 2.5, 0.11, d);
        this.tone(420 + i * 38, 280, 0.04, 'triangle', 0.05, d);
      }
    }

    tileTap() {
      // 轻点手牌：骨牌轻叩声
      this.clackNoise(0.022, 2400, 3.0, 0.1, 0);
      this.tone(860, 520, 0.04, 'triangle', 0.065, 0);
    }

    draw() {
      // 摸牌轻响
      this.clackNoise(0.024, 1500, 2.2, 0.08, 0);
      this.tone(520, 680, 0.045, 'sine', 0.045, 0);
    }

    discard() {
      // 打牌拍桌：清脆木质/骨牌碰撞声
      this.clackNoise(0.045, 1650, 1.8, 0.2, 0);
      this.tone(330, 115, 0.075, 'triangle', 0.12, 0);
      this.tone(1180, 680, 0.032, 'sine', 0.055, 0.004);
    }

    claimAlert() {
      // 可碰/可杠/可胡提示音
      this.tone(784, 988, 0.08, 'sine', 0.07, 0);
      this.tone(1046.5, 1174.6, 0.11, 'triangle', 0.075, 0.075);
    }

    pong() {
      this.clackNoise(0.04, 1900, 2.0, 0.18, 0);
      this.tone(440, 660, 0.095, 'triangle', 0.1, 0);
      this.tone(660, 880, 0.14, 'sine', 0.085, 0.045);
    }

    kong() {
      // 杠牌：双拍桌 + 上扬和弦
      this.clackNoise(0.045, 1500, 1.8, 0.2, 0);
      this.clackNoise(0.045, 1900, 2.0, 0.18, 0.06);
      [392, 523.25, 659.25, 783.99].forEach((f, i) => {
        this.tone(f, f * 1.03, 0.16, 'triangle', 0.085, i * 0.045);
      });
    }

    luckyEvent() {
      [587.33, 739.99, 880, 1174.66].forEach((f, i) => {
        this.tone(f, f * 1.03, 0.15, 'triangle', 0.075, i * 0.05);
      });
    }

    hu() {
      // 胡牌喜庆琶音
      [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) => {
        this.tone(f, f * 1.015, 0.24, 'triangle', 0.095, i * 0.065);
      });
      this.tone(1046.5, 1046.5, 0.35, 'sine', 0.07, 0.35);
    }

    lose() {
      // 对手胡牌：轻柔下行提示
      [523.25, 440, 392, 329.63].forEach((f, i) => {
        this.tone(f, f * 0.98, 0.16, 'sine', 0.07, i * 0.08);
      });
    }

    drawRound() {
      // 流局温和提示
      this.tone(440, 440, 0.14, 'sine', 0.065, 0);
      this.tone(392, 349.23, 0.2, 'sine', 0.06, 0.12);
    }

    emote() {
      this.tone(580, 960, 0.09, 'sine', 0.075, 0);
      this.tone(960, 1180, 0.07, 'triangle', 0.05, 0.06);
    }

    invite() {
      this.tone(659.25, 880, 0.09, 'sine', 0.075, 0);
      this.tone(880, 1046.5, 0.12, 'triangle', 0.07, 0.06);
    }

    join() {
      // 好友加入房间欢迎铃声
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        this.tone(f, f, 0.14, 'sine', 0.075, i * 0.055);
      });
    }
  }

  const audio = new MahjongAudio();
  audio.BGM_TRACKS = BGM_TRACKS;
  if (typeof module !== 'undefined' && module.exports) module.exports = audio;
  else root.MJAudio = audio;
})(typeof globalThis !== 'undefined' ? globalThis : this);
