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

      // 计算微信右上角胶囊按钮在逻辑画布中的区域，避免按钮被遮挡
      let capsule = { left: LOGICAL_W - 110, top: 8, right: LOGICAL_W - 12, bottom: 44, width: 98, height: 36 };
      try {
        if (typeof wx.getMenuButtonBoundingClientRect === 'function') {
          const rect = wx.getMenuButtonBoundingClientRect();
          if (rect && rect.width > 0) {
            capsule = {
              left: (rect.left - offsetX) / scale,
              top: (rect.top - offsetY) / scale,
              right: (rect.right - offsetX) / scale,
              bottom: (rect.bottom - offsetY) / scale,
              width: rect.width / scale,
              height: rect.height / scale
            };
          }
        }
      } catch (_) {}

      // 开启微信右上角转发菜单
      let sharePayloadGetter = () => ({
        title: '🀄 来【饭饭碰碰屋】1v1 一起玩一局！',
        query: 'mode=duo'
      });
      try {
        if (typeof wx.showShareMenu === 'function') {
          wx.showShareMenu({ withShareTicket: true, menus: ['shareAppMessage', 'shareTimeline'] });
        }
        if (typeof wx.onShareAppMessage === 'function') {
          wx.onShareAppMessage(() => sharePayloadGetter());
        }
      } catch (_) {}

      let tapCb = null;
      wx.onTouchStart((e) => {
        if (tapCb && e.changedTouches && e.changedTouches[0]) {
          const t = e.changedTouches[0];
          tapCb((t.clientX - offsetX) / scale, (t.clientY - offsetY) / scale);
        }
      });

      const showQueryListeners = [];
      try {
        if (typeof wx.onShow === 'function') {
          wx.onShow((res) => {
            if (res && res.query) {
              showQueryListeners.forEach((fn) => fn(res.query));
            }
          });
        }
      } catch (_) {}

      return {
        isWeChat: true,
        canvas,
        logicalW: LOGICAL_W,
        logicalH: LOGICAL_H,
        dpr,
        renderScale: scale,
        offsetX,
        offsetY,
        capsule,
        onTap(cb) { tapCb = cb; },
        getStorage(k) {
          try { return wx.getStorageSync(k) || null; } catch (_) { return null; }
        },
        setStorage(k, v) {
          try { wx.setStorageSync(k, v); } catch (_) {}
        },
        vibrateLight() {
          if (wx.vibrateShort) wx.vibrateShort({ type: 'light' });
        },
        setShareProvider(fn) {
          if (typeof fn === 'function') sharePayloadGetter = fn;
        },
        shareInvite({ title, query }, onFail) {
          try {
            if (typeof wx.shareAppMessage === 'function') {
              const opts = {
                title,
                query,
                fail: (err) => {
                  if (onFail) onFail((err && err.errMsg) || '当前环境暂不支持主动拉起转发');
                }
              };
              try {
                if (typeof canvas.toTempFilePathSync === 'function') {
                  const img = canvas.toTempFilePathSync({
                    x: 0,
                    y: 0,
                    width: canvas.width,
                    height: canvas.height,
                    destWidth: 500,
                    destHeight: 400
                  });
                  if (img) opts.imageUrl = img;
                }
              } catch (_) {}
              wx.shareAppMessage(opts);
              return true;
            }
          } catch (e) {
            if (onFail) onFail(String(e));
          }
          return false;
        },
        getLaunchQuery() {
          try {
            if (typeof wx.getLaunchOptionsSync === 'function') {
              const opt = wx.getLaunchOptionsSync();
              return (opt && opt.query) || {};
            }
          } catch (_) {}
          return {};
        },
        onShowQuery(cb) {
          if (typeof cb === 'function') showQueryListeners.push(cb);
        },
        copyText(text, onDone) {
          try {
            if (typeof wx.setClipboardData === 'function') {
              wx.setClipboardData({
                data: String(text),
                success: () => onDone && onDone(true),
                fail: () => onDone && onDone(false)
              });
              return;
            }
          } catch (_) {}
          if (onDone) onDone(false);
        },
        promptText(title, placeholder, onResult) {
          try {
            if (typeof wx.showModal === 'function') {
              wx.showModal({
                title,
                editable: true,
                placeholderText: placeholder || '',
                confirmText: '加入',
                cancelText: '取消',
                success: (res) => {
                  if (res.confirm && res.content) onResult(res.content.trim());
                }
              });
              return;
            }
          } catch (_) {}
        },
        showToast(title) {
          try {
            if (typeof wx.showToast === 'function') {
              wx.showToast({ title, icon: 'none', duration: 1800 });
            }
          } catch (_) {}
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
      capsule: null,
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
      vibrateLight() {},
      setShareProvider() {},
      shareInvite({ query }) {
        try {
          const base = `${window.location.origin}${window.location.pathname}`;
          const url = query ? `${base}?${query}` : base;
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url).catch(() => {});
          }
        } catch (_) {}
        return true;
      },
      getLaunchQuery() {
        const res = {};
        try {
          const sp = new URLSearchParams(window.location.search || '');
          sp.forEach((v, k) => { res[k] = v; });
        } catch (_) {}
        return res;
      },
      onShowQuery() {},
      copyText(text, onDone) {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(String(text))
              .then(() => onDone && onDone(true))
              .catch(() => onDone && onDone(false));
            return;
          }
        } catch (_) {}
        if (onDone) onDone(false);
      },
      promptText(title, placeholder, onResult) {
        try {
          const val = window.prompt(title, placeholder || '');
          if (val && val.trim()) onResult(val.trim());
        } catch (_) {}
      },
      showToast() {}
    };
  }

  const exported = { createPlatform, LOGICAL_W, LOGICAL_H, isWeChat };
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
  else root.MJPlatform = exported;
})(typeof globalThis !== 'undefined' ? globalThis : this);
