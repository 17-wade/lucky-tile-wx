/**
 * 微信小游戏开放数据域（Open Data Context）
 * 官方合规展示「也玩过《饭饭碰碰屋》的微信好友」头像、昵称与战绩，支持分页与定向邀请
 */
const sharedCanvas = typeof wx !== 'undefined' && wx.getSharedCanvas ? wx.getSharedCanvas() : null;
const ctx = sharedCanvas ? sharedCanvas.getContext('2d') : null;

const imgCache = {};
let friendList = [];
let currentPage = 0;
let lastLoadedAt = 0;
let loadError = '';
let isLoading = false;

function rrPath(c, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rad, y);
  c.arcTo(x + w, y, x + w, y + h, rad);
  c.arcTo(x + w, y + h, x, y + h, rad);
  c.arcTo(x, y + h, x, y, rad);
  c.arcTo(x, y, x + w, y, rad);
  c.closePath();
}

function getAvatarImg(url, onReady) {
  if (!url || typeof wx === 'undefined' || !wx.createImage) return null;
  if (imgCache[url]) return imgCache[url];
  const img = wx.createImage();
  img._loaded = false;
  img.onload = () => {
    img._loaded = true;
    if (onReady) onReady();
  };
  img.onerror = () => {
    img._loaded = false;
  };
  img.src = url;
  imgCache[url] = img;
  return img;
}

function parseKV(kvList, key) {
  if (!Array.isArray(kvList)) return 0;
  const hit = kvList.find((k) => k && k.key === key);
  if (!hit || hit.value === undefined) return 0;
  try {
    const parsed = JSON.parse(hit.value);
    if (typeof parsed === 'number') return parsed;
    if (parsed && typeof parsed.wxgame === 'object' && parsed.wxgame.score !== undefined) {
      return Number(parsed.wxgame.score) || 0;
    }
  } catch (_) {}
  return Number(hit.value) || 0;
}

function drawFriendsCanvas() {
  if (!ctx || !sharedCanvas) return;
  const W = sharedCanvas.width;
  const H = sharedCanvas.height;
  ctx.clearRect(0, 0, W, H);

  if (isLoading) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🔄 正在加载同玩微信好友...', W / 2, H / 2);
    return;
  }

  if (loadError) {
    ctx.fillStyle = '#fda4af';
    ctx.font = '600 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(loadError, W / 2, H / 2 - 10);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 11.5px sans-serif';
    ctx.fillText('提示：仅展示已授权且玩过《饭饭碰碰屋》的微信好友', W / 2, H / 2 + 16);
    return;
  }

  if (!friendList.length) {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('暂无同玩微信好友记录～', W / 2, H / 2 - 12);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 12px sans-serif';
    ctx.fillText('点击下方「📤 邀请微信好友」发给朋友，对方进入游戏后就会显示在这里！', W / 2, H / 2 + 14);
    return;
  }

  const perPage = 6;
  const maxPage = Math.max(0, Math.ceil(friendList.length / perPage) - 1);
  if (currentPage > maxPage) currentPage = maxPage;
  if (currentPage < 0) currentPage = 0;

  const slice = friendList.slice(currentPage * perPage, (currentPage + 1) * perPage);
  const cols = 2;
  const gapX = 12;
  const gapY = 10;
  const cardW = Math.floor((W - gapX) / cols);
  const cardH = Math.floor((H - 28 - gapY * 2) / 3);

  slice.forEach((f, i) => {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const x = c * (cardW + gapX);
    const y = r * (cardH + gapY);
    const rank = currentPage * perPage + i + 1;

    rrPath(ctx, x, y, cardW, cardH, 12);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.92)';
    ctx.fill();
    ctx.strokeStyle = rank <= 3 ? 'rgba(253, 224, 71, 0.45)' : 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // 排名标号
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = rank === 1 ? '#fde047' : rank === 2 ? '#e2e8f0' : rank === 3 ? '#fdba74' : '#94a3b8';
    ctx.font = '800 13px sans-serif';
    ctx.fillText(String(rank), x + 18, y + cardH / 2);

    // 微信头像（圆形裁剪）
    const avR = Math.min(18, Math.floor((cardH - 12) / 2));
    const avX = x + 48;
    const avY = y + cardH / 2;
    const img = getAvatarImg(f.avatarUrl, drawFriendsCanvas);
    ctx.save();
    ctx.beginPath();
    ctx.arc(avX, avY, avR, 0, Math.PI * 2);
    ctx.clip();
    if (img && img._loaded) {
      ctx.drawImage(img, avX - avR, avY - avR, avR * 2, avR * 2);
    } else {
      ctx.fillStyle = '#334155';
      ctx.fillRect(avX - avR, avY - avR, avR * 2, avR * 2);
      ctx.fillStyle = '#fde68a';
      ctx.font = '16px sans-serif';
      ctx.fillText('🐼', avX, avY + 1);
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(avX, avY, avR, 0, Math.PI * 2);
    ctx.stroke();

    // 昵称与积分/胜场
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 13px sans-serif';
    const nick = String(f.nickname || '微信好友').slice(0, 8);
    ctx.fillText(nick, avX + avR + 10, y + cardH * 0.35);

    ctx.fillStyle = '#fcd34d';
    ctx.font = '600 11px sans-serif';
    ctx.fillText(`🏅 ${f.score}分  ·  🏆 ${f.wins}胜`, avX + avR + 10, y + cardH * 0.7);
  });

  // 底部页码提示
  ctx.textAlign = 'center';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 11px sans-serif';
  ctx.fillText(`共 ${friendList.length} 位同玩微信好友 · 第 ${currentPage + 1}/${maxPage + 1} 页`, W / 2, H - 10);
}

function loadFriendCloudStorage(force) {
  if (typeof wx === 'undefined' || typeof wx.getFriendCloudStorage !== 'function') {
    loadError = '当前环境不支持读取微信同玩好友';
    drawFriendsCanvas();
    return;
  }
  if (!force && friendList.length > 0 && Date.now() - lastLoadedAt < 25000) {
    drawFriendsCanvas();
    return;
  }
  isLoading = true;
  loadError = '';
  drawFriendsCanvas();

  wx.getFriendCloudStorage({
    keyList: ['score', 'wins'],
    success: (res) => {
      isLoading = false;
      lastLoadedAt = Date.now();
      const raw = (res && Array.isArray(res.data)) ? res.data : [];
      friendList = raw.map((item) => ({
        openid: item.openid || '',
        nickname: item.nickname || '微信好友',
        avatarUrl: item.avatarUrl || '',
        score: parseKV(item.KVDataList, 'score') || 2000,
        wins: parseKV(item.KVDataList, 'wins') || 0
      }));
      friendList.sort((a, b) => (b.score - a.score) || (b.wins - a.wins));
      drawFriendsCanvas();
    },
    fail: (err) => {
      isLoading = false;
      const msg = (err && err.errMsg) || '';
      loadError = msg.indexOf('auth') >= 0 ? '请先授权微信好友关系权限' : '暂未获取到微信同玩好友数据';
      drawFriendsCanvas();
    }
  });
}

if (typeof wx !== 'undefined' && typeof wx.onMessage === 'function') {
  wx.onMessage((msg) => {
    if (!msg || !msg.type) return;
    if (msg.type === 'init' && sharedCanvas) {
      if (msg.width) sharedCanvas.width = msg.width;
      if (msg.height) sharedCanvas.height = msg.height;
      drawFriendsCanvas();
    } else if (msg.type === 'render_wx_friends') {
      if (typeof msg.page === 'number') currentPage = msg.page;
      loadFriendCloudStorage(Boolean(msg.force));
    } else if (msg.type === 'page_delta') {
      currentPage = Math.max(0, currentPage + (Number(msg.delta) || 0));
      drawFriendsCanvas();
    } else if (msg.type === 'invite_wx_friend' && typeof wx.shareMessageToFriend === 'function') {
      if (msg.openid) {
        wx.shareMessageToFriend({
          openId: msg.openid,
          title: msg.title || '🀄 来【饭饭碰碰屋】一起搓麻将！',
          imageUrl: msg.imageUrl || ''
        });
      }
    }
  });
}
