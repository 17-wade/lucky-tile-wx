/**
 * 微信小游戏（横屏）& 浏览器双端适配层（960 x 540 逻辑画布）
 */
(function (root) {
  const LOGICAL_W = 960;
  const LOGICAL_H = 540;
  const isWeChat = typeof wx !== 'undefined' && typeof wx.createCanvas === 'function';

  function createPlatform() {
    if (isWeChat) {
      const sys = wx.getSystemInfoSync();
      const canvas = wx.createCanvas();
      const dpr = Math.min(sys.pixelRatio || 2, 2);
      const sw = sys.windowWidth;
      const sh = sys.windowHeight;
      canvas.width = Math.floor(sw * dpr);
      canvas.height = Math.floor(sh * dpr);

      const scale = Math.min(sw / LOGICAL_W, sh / LOGICAL_H);
      const offsetX = (sw - LOGICAL_W * scale) / 2;
      const offsetY = (sh - LOGICAL_H * scale) / 2;

      let tapCb = null;
      wx.onTouchStart((e) => {
        if (tapCb && e.changedTouches && e.changedTouches[0]) {
          const t = e.changedTouches[0];
          tapCb((t.clientX - offsetX) / scale, (t.clientY - offsetY) / scale);
        }
      });

      return {
        isWeChat: true,
        canvas,
        logicalW: LOGICAL_W,
        logicalH: LOGICAL_H,
        dpr,
        renderScale: scale,
        offsetX,
        offsetY,
        onTap(cb) { tapCb = cb; },
        getStorage(k) {
          try { return wx.getStorageSync(k) || null; } catch (_) { return null; }
        },
        setStorage(k, v) {
          try { wx.setStorageSync(k, v); } catch (_) {}
        },
        vibrateLight() {
          if (wx.vibrateShort) wx.vibrateShort({ type: 'light' });
        }
      };
    }

    const canvas = document.getElementById('game-canvas');
    const maxW = Math.min(window.innerWidth - 28, 1080);
    const maxH = Math.min(window.innerHeight - 60, 608);
    let cssW = maxW;
    let cssH = cssW / (LOGICAL_W / LOGICAL_H);
    if (cssH > maxH) {
      cssH = maxH;
      cssW = cssH * (LOGICAL_W / LOGICAL_H);
    }
    cssW = Math.round(cssW);
    cssH = Math.round(cssH);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    canvas.width = Math.floor(cssW * dpr);
    canvas.height = Math.floor(cssH * dpr);

    let tapCb = null;
    canvas.addEventListener('pointerdown', (e) => {
      if (!tapCb) return;
      const rect = canvas.getBoundingClientRect();
      tapCb(((e.clientX - rect.left) / rect.width) * LOGICAL_W, ((e.clientY - rect.top) / rect.height) * LOGICAL_H);
    });

    return {
      isWeChat: false,
      canvas,
      logicalW: LOGICAL_W,
      logicalH: LOGICAL_H,
      dpr,
      renderScale: cssW / LOGICAL_W,
      offsetX: 0,
      offsetY: 0,
      onTap(cb) { tapCb = cb; },
      getStorage(k) {
        try {
          const raw = localStorage.getItem(k);
          return raw ? JSON.parse(raw) : null;
        } catch (_) { return null; }
      },
      setStorage(k, v) {
        try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {}
      },
      vibrateLight() {}
    };
  }

  const exported = { createPlatform, LOGICAL_W, LOGICAL_H, isWeChat };
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
  else root.MJPlatform = exported;
})(typeof globalThis !== 'undefined' ? globalThis : this);
