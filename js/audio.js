/**
 * 清脆麻将敲击与好运彩蛋音效（兼容微信小游戏 wx.createWebAudioContext 与浏览器 WebAudio）
 */
(function (root) {
  class MahjongAudio {
    constructor() {
      this.muted = false;
      this.ctx = null;
      this._noiseBuffer = null;
      this._wxAudioConfigured = false;
    }

    setMuted(flag) {
      this.muted = Boolean(flag);
    }

    toggleMute() {
      this.muted = !this.muted;
      if (!this.muted) this.button();
      return this.muted;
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
  if (typeof module !== 'undefined' && module.exports) module.exports = audio;
  else root.MJAudio = audio;
})(typeof globalThis !== 'undefined' ? globalThis : this);
