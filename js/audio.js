/**
 * 清脆麻将敲击与好运彩蛋音效
 */
(function (root) {
  class MahjongAudio {
    constructor() {
      this.muted = false;
      this.ctx = null;
    }

    ensure() {
      if (this.muted || typeof window === 'undefined') return null;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    }

    tone(f1, f2, dur, type = 'sine', vol = 0.06, delay = 0) {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f1, now);
      if (f2 !== f1) osc.frequency.exponentialRampToValueAtTime(Math.max(40, f2), now + dur);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur);
    }

    tileTap() {
      this.tone(720, 440, 0.045, 'triangle', 0.05);
    }

    discard() {
      // 清脆拍桌声
      this.tone(310, 120, 0.065, 'triangle', 0.08);
      this.tone(920, 620, 0.035, 'sine', 0.03);
    }

    pong() {
      this.tone(440, 660, 0.09, 'triangle', 0.075);
      this.tone(660, 880, 0.12, 'sine', 0.06, 0.04);
    }

    luckyEvent() {
      [587, 740, 880, 1174].forEach((f, i) => {
        this.tone(f, f * 1.03, 0.14, 'triangle', 0.055, i * 0.05);
      });
    }

    hu() {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        this.tone(f, f * 1.02, 0.22, 'triangle', 0.07, i * 0.07);
      });
    }

    emote() {
      this.tone(620, 920, 0.09, 'sine', 0.045);
    }
  }

  const audio = new MahjongAudio();
  if (typeof module !== 'undefined' && module.exports) module.exports = audio;
  else root.MJAudio = audio;
})(typeof globalThis !== 'undefined' ? globalThis : this);
