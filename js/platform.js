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

      // 微信头像图片缓存
      const avatarImgCache = {};
      function loadAvatarImage(url) {
        if (!url || typeof wx.createImage !== 'function') return null;
        if (avatarImgCache[url]) return avatarImgCache[url];
        const img = wx.createImage();
        img._loaded = false;
        img.onload = () => { img._loaded = true; };
        img.onerror = () => { img._loaded = false; };
        img.src = url;
        avatarImgCache[url] = img;
        return img;
      }

      // 微信官方授权登录透明按钮管理（紧贴画布上的「微信登录」按钮坐标，离开页面自动隐藏/销毁）
      let wxLoginBtn = null;
      let wxLoginBtnKey = '';
      let wxLoginCb = null;

      function hideWxLoginButton() {
        if (wxLoginBtn) {
          try { wxLoginBtn.hide(); } catch (_) {}
          try { wxLoginBtn.destroy(); } catch (_) {}
          wxLoginBtn = null;
          wxLoginBtnKey = '';
        }
      }

      function syncWxLoginButton(rect, onProfile) {
        if (!rect || typeof wx.createUserInfoButton !== 'function') {
          hideWxLoginButton();
          return;
        }
        wxLoginCb = onProfile;
        const left = Math.round(offsetX + rect.x * scale);
        const top = Math.round(offsetY + rect.y * scale);
        const width = Math.max(40, Math.round(rect.w * scale));
        const height = Math.max(24, Math.round(rect.h * scale));
        const key = `${left},${top},${width},${height}`;
        if (wxLoginBtn && wxLoginBtnKey === key) {
          try { wxLoginBtn.show(); } catch (_) {}
          return;
        }
        hideWxLoginButton();
        try {
          wxLoginBtn = wx.createUserInfoButton({
            type: 'text',
            text: '',
            style: {
              left,
              top,
              width,
              height,
              lineHeight: height,
              backgroundColor: 'rgba(0, 0, 0, 0)',
              color: 'rgba(0, 0, 0, 0)',
              textAlign: 'center',
              fontSize: 12,
              borderRadius: 10
            }
          });
          wxLoginBtnKey = key;
          wxLoginBtn.onTap((res) => {
            if (res && res.userInfo) {
              hideWxLoginButton();
              if (wxLoginCb) {
                wxLoginCb({
                  name: res.userInfo.nickName || '微信玩家',
                  avatarUrl: res.userInfo.avatarUrl || '',
                  wxLoggedIn: true
                });
              }
            } else if (wx.showToast) {
              wx.showToast({ title: '可随时点击微信登录，或继续游客试玩', icon: 'none', duration: 1800 });
            }
          });
        } catch (_) {
          wxLoginBtn = null;
          wxLoginBtnKey = '';
        }
      }

      // 静默检查是否已授权过微信头像昵称（老用户启动自动恢复微信头像与昵称）
      function checkWxAuthProfile(cb) {
        try {
          if (typeof wx.getSetting !== 'function' || typeof wx.getUserInfo !== 'function') return;
          wx.getSetting({
            success: (st) => {
              if (st && st.authSetting && st.authSetting['scope.userInfo']) {
                wx.getUserInfo({
                  success: (res) => {
                    if (res && res.userInfo && cb) {
                      cb({
                        name: res.userInfo.nickName || '',
                        avatarUrl: res.userInfo.avatarUrl || '',
                        wxLoggedIn: true
                      });
                    }
                  }
                });
              }
            }
          });
        } catch (_) {}
      }

      // 开放数据域（微信同玩好友）桥接
      let openDataCtx = null;
      let sharedCanvas = null;
      try {
        if (typeof wx.getOpenDataContext === 'function') {
          openDataCtx = wx.getOpenDataContext();
          sharedCanvas = openDataCtx && openDataCtx.canvas ? openDataCtx.canvas : null;
        }
      } catch (_) {}

      function postOpenDataMessage(msg) {
        try {
          if (openDataCtx && typeof openDataCtx.postMessage === 'function') {
            openDataCtx.postMessage(msg);
          }
        } catch (_) {}
      }

      function reportWxCloudScore(score, wins) {
        try {
          if (typeof wx.setUserCloudStorage === 'function') {
            wx.setUserCloudStorage({
              KVDataList: [
                { key: 'score', value: String(Math.round(Number(score) || 0)) },
                { key: 'wins', value: String(Math.round(Number(wins) || 0)) }
              ]
            });
          }
        } catch (_) {}
      }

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
        loadAvatarImage,
        syncWxLoginButton,
        hideWxLoginButton,
        checkWxAuthProfile,
        getSharedCanvas: () => sharedCanvas,
        postOpenDataMessage,
        reportWxCloudScore,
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
        promptText(title, placeholder, onResult, confirmText = '确定') {
          try {
            if (typeof wx.showModal === 'function') {
              wx.showModal({
                title,
                editable: true,
                placeholderText: placeholder || '',
                confirmText: confirmText || '确定',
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
    const maxW = Math.min(window.innerWidth - 12, 1280);
    const maxH = Math.min(window.innerHeight - 12, 720);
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

    const avatarImgCache = {};
    function loadAvatarImage(url) {
      if (!url || typeof Image === 'undefined') return null;
      if (avatarImgCache[url]) return avatarImgCache[url];
      const img = new Image();
      if (/^https?:/.test(url)) img.crossOrigin = 'anonymous';
      img._loaded = false;
      img.onload = () => { img._loaded = true; };
      img.onerror = () => { img._loaded = false; };
      img.src = url;
      avatarImgCache[url] = img;
      return img;
    }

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
      loadAvatarImage,
      syncWxLoginButton() {},
      hideWxLoginButton() {},
      checkWxAuthProfile() {},
      getSharedCanvas: () => null,
      postOpenDataMessage() {},
      reportWxCloudScore() {},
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
