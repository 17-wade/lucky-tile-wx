/**
 * 微信云开发（CloudBase）实时联机同步层
 * 完美适配云数据库标准权限「读取全部数据，修改本人数据」（无需云函数、无需自定义安全规则！）
 *
 * 原理（单集合 `mj_rooms` 双文档模型）：
 * - 房主只写自己创建的 `kind: 'room'` 文档（存房间席位、玩法与牌局状态），所有玩家可读可监听
 * - 每位访客只写自己创建的 `kind: 'guest'` 文档（上报进房与出牌/碰杠胡动作），房主实时监听并写入 room 文档同步全桌
 *
 * 【微信开发者工具只需 1 步设置】
 * 云开发控制台 → 数据库 → `mj_rooms` → 权限设置 → 选择第 1 项「读取全部数据，修改本人数据」→ 点击保存！
 */
(function (root) {
  const CLOUD_ENV_ID = ''; // 留空自动使用默认云环境；如有多个环境可填环境 ID，如 'cloud1-xxxx'
  const COLLECTION = 'mj_rooms';
  const PLAYER_ID_KEY = 'lucky_tile_wx_player_id_v1';

  const AVATAR_POOL = ['🦊', '🐼', '🐨', '🐯', '🦁', '🐸'];

  function formatCloudError(err) {
    const raw = (err && (err.errMsg || err.message)) || String(err || '未知错误');
    try { console.error('[MJCloud]', err); } catch (_) {}
    if (raw.indexOf('-502005') >= 0 || raw.indexOf('collection') >= 0 || raw.indexOf('not exist') >= 0) {
      return '未找到集合 mj_rooms，请在云开发数据库新建 mj_rooms';
    }
    if (raw.indexOf('-502003') >= 0 || raw.indexOf('permission') >= 0) {
      return 'mj_rooms 权限不足，请在权限设置选第1项「读取全部数据，修改本人数据」';
    }
    if (raw.indexOf('-501001') >= 0 || raw.indexOf('env') >= 0 || raw.indexOf('INVALID_ENV') >= 0) {
      return '云环境未指定或未开通，请把环境ID填入 js/cloud.js 的 CLOUD_ENV_ID';
    }
    return raw;
  }

  function createCloud(platform) {
    let inited = false;
    let available = false;
    let db = null;
    let initError = '';

    let activeRoomWatcher = null;
    let activeGuestsWatcher = null;
    let activeRoomCode = null;
    let activeRoomDocId = null;
    let myGuestDocId = null;
    let amHost = false;

    let hostRoomCache = null; // 房主本地缓存的 room 文档（seats 等）
    const processedGuestSeqs = {}; // guestId -> lastSeq

    let activeOnDoc = null;
    let activeOnError = null;
    let activeOnConnected = null;
    let reconnectTimer = null;
    let pollTimer = null;
    let consecutiveFailCount = 0;
    let lastDocSignature = '';
    let isHidden = false;
    let actionSeq = 0;

    // 生成本机唯一玩家 ID 与默认昵称头像
    let playerId = platform && platform.getStorage ? platform.getStorage(PLAYER_ID_KEY) : null;
    if (!playerId) {
      playerId = 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
      if (platform && platform.setStorage) platform.setStorage(PLAYER_ID_KEY, playerId);
    }
    const avatarIdx = Math.abs(playerId.split('').reduce((a, c) => a + c.charCodeAt(0), 0)) % AVATAR_POOL.length;
    const localProfile = {
      id: playerId,
      name: '玩家' + playerId.slice(-3).toUpperCase(),
      avatar: AVATAR_POOL[avatarIdx]
    };

    function getDocSignature(doc) {
      if (!doc) return '';
      const seatSig = Array.isArray(doc.seats) ? doc.seats.map((s) => (s ? s.id : '')).join(',') : '';
      const actSeq = doc.actionSeq || (doc.action && doc.action.seq) || 0;
      const stateLen = doc.stateJson ? doc.stateJson.length : 0;
      return `${doc.version || 0}|${doc.status || ''}|${doc.ruleset || ''}|${doc.rounds || ''}|${seatSig}|${actSeq}|${stateLen}|${doc.updatedAt || 0}`;
    }

    function parseAction(g) {
      if (!g) return null;
      if (g.actionJson) {
        try { return JSON.parse(g.actionJson); } catch (_) { return null; }
      }
      return g.action || null;
    }

    function decodeRoomDoc(doc) {
      if (!doc) return null;
      const out = { ...doc };
      if (!out.state && out.stateJson) {
        try { out.state = JSON.parse(out.stateJson); } catch (_) { out.state = null; }
      }
      return out;
    }

    function deliverRoomDoc(doc) {
      if (!doc || !activeOnDoc) return;
      consecutiveFailCount = 0;
      if (activeOnConnected) activeOnConnected();
      const sig = getDocSignature(doc);
      if (sig !== lastDocSignature) {
        lastDocSignature = sig;
        activeOnDoc(decodeRoomDoc(doc));
      }
    }

    /**
     * 房主专用：处理该房间下所有 `kind: 'guest'` 文档（新好友入座 + 好友动作转发）
     */
    function processGuestDocsForHost(guestDocs) {
      if (!amHost || !hostRoomCache || !db || !activeRoomDocId || !Array.isArray(guestDocs)) return;

      const sorted = [...guestDocs].sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
      const seats = hostRoomCache.seats.map((s) => (s ? { ...s } : null));
      let seatsChanged = false;
      const pendingActions = [];

      sorted.forEach((g) => {
        if (!g || !g.playerId) return;
        let idx = seats.findIndex((s, i) => i > 0 && s && s.id === g.playerId);
        if (idx === -1 && hostRoomCache.status === 'waiting') {
          idx = seats.findIndex((s, i) => i > 0 && !s);
          if (idx > 0) {
            seats[idx] = {
              id: g.playerId,
              name: g.name || `好友${idx}`,
              avatar: g.avatar || AVATAR_POOL[(idx + 1) % AVATAR_POOL.length],
              isHost: false,
              joinedAt: g.joinedAt || Date.now()
            };
            seatsChanged = true;
          }
        }
        const gAct = parseAction(g);
        if (idx > 0 && gAct && gAct.seq > (processedGuestSeqs[g.playerId] || 0)) {
          processedGuestSeqs[g.playerId] = gAct.seq;
          pendingActions.push({ ...gAct, seatIdx: idx });
        }
      });

      if (seatsChanged) {
        hostRoomCache.seats = seats;
        hostRoomCache.updatedAt = Date.now();
        db.collection(COLLECTION).doc(activeRoomDocId).update({
          data: { seats, updatedAt: hostRoomCache.updatedAt }
        }).catch(() => {});
        deliverRoomDoc({ ...hostRoomCache });
      }

      // 将访客动作依次派发给房主游戏引擎
      pendingActions.sort((a, b) => (a.seq || 0) - (b.seq || 0));
      pendingActions.forEach((act) => {
        if (activeOnDoc) {
          activeOnDoc({ ...hostRoomCache, action: act });
        }
      });
    }

    function pollOnce() {
      if (isHidden || !db || !activeRoomDocId || !activeOnDoc) return;
      const targetId = activeRoomDocId;
      if (amHost) {
        db.collection(COLLECTION)
          .where({ code: String(activeRoomCode), kind: 'guest' })
          .get()
          .then((res) => {
            if (activeRoomDocId !== targetId) return;
            consecutiveFailCount = 0;
            if (activeOnConnected) activeOnConnected();
            if (res && Array.isArray(res.data)) processGuestDocsForHost(res.data);
          })
          .catch((err) => {
            if (activeRoomDocId !== targetId) return;
            consecutiveFailCount += 1;
            if (consecutiveFailCount >= 3 && activeOnError) activeOnError(formatCloudError(err));
          });
      } else {
        db.collection(COLLECTION).doc(targetId).get()
          .then((res) => {
            if (activeRoomDocId !== targetId) return;
            if (res && res.data) deliverRoomDoc(res.data);
          })
          .catch((err) => {
            if (activeRoomDocId !== targetId) return;
            consecutiveFailCount += 1;
            if (consecutiveFailCount >= 3 && activeOnError) activeOnError(formatCloudError(err));
          });
      }
    }

    function startPolling() {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(pollOnce, 900);
    }

    try {
      if (typeof wx !== 'undefined') {
        if (typeof wx.onHide === 'function') {
          wx.onHide(() => { isHidden = true; });
        }
        if (typeof wx.onShow === 'function') {
          wx.onShow(() => {
            isHidden = false;
            if (activeRoomDocId && activeOnDoc) {
              setTimeout(() => {
                if (activeRoomDocId && activeOnDoc) {
                  startWatchInternal();
                  pollOnce();
                }
              }, 300);
            }
          });
        }
      }
    } catch (_) {}

    function init() {
      if (inited) return available;
      inited = true;
      try {
        if (typeof wx !== 'undefined' && wx.cloud && typeof wx.cloud.init === 'function') {
          const opt = { traceUser: true };
          if (CLOUD_ENV_ID) opt.env = CLOUD_ENV_ID;
          wx.cloud.init(opt);
          db = wx.cloud.database();
          available = Boolean(db);
        } else {
          initError = '当前基础库或环境不支持 wx.cloud';
        }
      } catch (e) {
        initError = formatCloudError(e);
        available = false;
      }
      return available;
    }

    function closeRawWatchers() {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (activeRoomWatcher) {
        try { if (typeof activeRoomWatcher.close === 'function') activeRoomWatcher.close(); } catch (_) {}
        activeRoomWatcher = null;
      }
      if (activeGuestsWatcher) {
        try { if (typeof activeGuestsWatcher.close === 'function') activeGuestsWatcher.close(); } catch (_) {}
        activeGuestsWatcher = null;
      }
    }

    function closeWatcher() {
      closeRawWatchers();
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      activeRoomCode = null;
      activeRoomDocId = null;
      myGuestDocId = null;
      amHost = false;
      hostRoomCache = null;
      activeOnDoc = null;
      activeOnError = null;
      activeOnConnected = null;
      consecutiveFailCount = 0;
      lastDocSignature = '';
    }

    function createRoom({ code, mode, ruleset, rounds, hostProfile }) {
      if (!init() || !db) {
        return Promise.resolve({ ok: false, reason: initError || '未开通微信云开发' });
      }
      const seatCount = mode === 'quad' ? 4 : 2;
      const seats = new Array(seatCount).fill(null);
      seats[0] = {
        id: localProfile.id,
        name: (hostProfile && hostProfile.name) || '房主',
        avatar: (hostProfile && hostProfile.avatar) || localProfile.avatar,
        isHost: true,
        joinedAt: Date.now()
      };

      const data = {
        kind: 'room',
        code: String(code),
        mode,
        ruleset,
        rounds: Number(rounds) || 4,
        status: 'waiting',
        seats,
        version: 0,
        stateJson: '',
        updatedAt: Date.now()
      };

      return db.collection(COLLECTION).add({ data })
        .then((res) => {
          activeRoomDocId = res && res._id;
          activeRoomCode = String(code);
          myGuestDocId = null;
          amHost = true;
          hostRoomCache = { _id: activeRoomDocId, ...data };
          Object.keys(processedGuestSeqs).forEach((k) => delete processedGuestSeqs[k]);
          return { ok: true, seatIdx: 0, docId: activeRoomDocId, room: { ...hostRoomCache } };
        })
        .catch((err) => ({ ok: false, reason: formatCloudError(err) }));
    }

    function joinRoom(code, guestProfile, targetDocId = '') {
      if (!init() || !db) {
        return Promise.resolve({ ok: false, reason: initError || '未开通微信云开发' });
      }
      const queryByCode = () => db.collection(COLLECTION)
        .where({ code: String(code), kind: 'room' })
        .orderBy('updatedAt', 'desc')
        .limit(1)
        .get()
        .then((res) => (res && res.data && res.data[0]) || null);

      const fetchPromise = targetDocId
        ? db.collection(COLLECTION).doc(targetDocId).get()
            .then((res) => (res && res.data ? res.data : null))
            .catch(() => null)
            .then((doc) => doc || queryByCode())
        : queryByCode();

      return fetchPromise
        .then((room) => {
          if (!room || !Array.isArray(room.seats)) {
            return { ok: false, reason: `未找到房间 #${code}（请确认云数据库 mj_rooms 已选「读取全部数据，修改本人数据」）` };
          }
          const seats = room.seats.map((s) => (s ? { ...s } : null));
          let seatIdx = seats.findIndex((s, i) => i > 0 && s && s.id === localProfile.id);
          if (seatIdx === -1) {
            if (room.status === 'playing') {
              return { ok: false, reason: '该房间已经开始对局了' };
            }
            seatIdx = seats.findIndex((s, i) => i > 0 && !s);
            if (seatIdx === -1) {
              return { ok: false, reason: '房间人数已满' };
            }
          }

          activeRoomDocId = room._id;
          activeRoomCode = String(room.code || code);
          amHost = false;
          hostRoomCache = null;

          // 访客创建属于自己的 guest 信令文档（只写本人文档，100% 兼容「读取全部数据，修改本人数据」）
          const guestData = {
            kind: 'guest',
            code: activeRoomCode,
            roomDocId: activeRoomDocId,
            playerId: localProfile.id,
            name: (guestProfile && guestProfile.name) || `好友${seatIdx}`,
            avatar: (guestProfile && guestProfile.avatar) || AVATAR_POOL[(seatIdx + 1) % AVATAR_POOL.length],
            actionSeq: 0,
            actionJson: '',
            joinedAt: Date.now(),
            updatedAt: Date.now()
          };

          return db.collection(COLLECTION).add({ data: guestData })
            .then((addRes) => {
              myGuestDocId = addRes && addRes._id;
              if (!seats[seatIdx]) {
                seats[seatIdx] = {
                  id: localProfile.id,
                  name: guestData.name,
                  avatar: guestData.avatar,
                  isHost: false,
                  joinedAt: guestData.joinedAt
                };
              }
              return { ok: true, seatIdx, docId: activeRoomDocId, room: { ...room, seats } };
            });
        })
        .catch((err) => ({ ok: false, reason: formatCloudError(err) }));
    }

    function updateRoomConfig(code, { ruleset, rounds }) {
      if (!init() || !db || !activeRoomDocId || !amHost) return Promise.resolve(false);
      const ts = Date.now();
      if (hostRoomCache) {
        hostRoomCache.ruleset = ruleset;
        hostRoomCache.rounds = Number(rounds) || 4;
        hostRoomCache.updatedAt = ts;
      }
      return db.collection(COLLECTION).doc(activeRoomDocId).update({
        data: { ruleset, rounds: Number(rounds) || 4, updatedAt: ts }
      }).then(() => true).catch((err) => { formatCloudError(err); return false; });
    }

    function pushState(code, version, stateSnapshot, status = 'playing') {
      if (!init() || !db || !activeRoomDocId || !amHost) return Promise.resolve(false);
      const ts = Date.now();
      let stateJson = '';
      try {
        stateJson = JSON.stringify(stateSnapshot);
      } catch (e) {
        formatCloudError(e);
        return Promise.resolve(false);
      }
      if (hostRoomCache) {
        hostRoomCache.status = status;
        hostRoomCache.version = version;
        hostRoomCache.stateJson = stateJson;
        hostRoomCache.updatedAt = ts;
      }
      const docId = activeRoomDocId;
      const doUpdate = () => db.collection(COLLECTION).doc(docId).update({
        data: {
          status,
          version,
          stateJson,
          updatedAt: ts
        }
      });
      return doUpdate()
        .then(() => true)
        .catch((err) => {
          formatCloudError(err);
          // 网络抖动时自动重试一次，避免开局快照丢失
          return new Promise((resolve) => {
            setTimeout(() => {
              if (activeRoomDocId !== docId) { resolve(false); return; }
              doUpdate().then(() => resolve(true)).catch(() => resolve(false));
            }, 450);
          });
        });
    }

    function sendAction(code, seatIdx, type, payload = {}) {
      if (!init() || !db || !myGuestDocId) return Promise.resolve(false);
      actionSeq += 1;
      const seq = Date.now() * 100 + (actionSeq % 100);
      const action = {
        seq,
        seatIdx,
        playerId: localProfile.id,
        type,
        payload
      };
      const actionJson = JSON.stringify(action);
      const targetRoomDocId = activeRoomDocId;
      // 访客只更新自己的 guest 文档，使用原子字符串避免 null 嵌套合并报错！
      return db.collection(COLLECTION).doc(myGuestDocId).update({
        data: {
          actionSeq: seq,
          actionJson,
          updatedAt: Date.now()
        }
      }).then(() => {
        // 主动短间隔拉取两次房间快照，降低 watch 偶发延迟
        setTimeout(() => { if (activeRoomDocId === targetRoomDocId) pollOnce(); }, 250);
        setTimeout(() => { if (activeRoomDocId === targetRoomDocId) pollOnce(); }, 750);
        return true;
      }).catch((err) => { formatCloudError(err); return false; });
    }

    function startWatchInternal() {
      closeRawWatchers();
      if (!init() || !db || !activeRoomDocId || !activeOnDoc) return false;
      const watchDocId = activeRoomDocId;
      const watchCode = activeRoomCode;

      const scheduleSilentReconnect = () => {
        if (activeRoomDocId !== watchDocId) return;
        if (!isHidden && !reconnectTimer) {
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            if (activeRoomDocId === watchDocId && !isHidden) startWatchInternal();
          }, 2000);
        }
      };

      try {
        if (amHost) {
          // 房主监听房间内所有访客的 guest 文档变化（进房 & 动作）
          activeGuestsWatcher = db.collection(COLLECTION)
            .where({ code: String(watchCode), kind: 'guest' })
            .watch({
              onChange: (snapshot) => {
                if (activeRoomDocId !== watchDocId) return;
                consecutiveFailCount = 0;
                if (activeOnConnected) activeOnConnected();
                const docs = (snapshot && snapshot.docs) || [];
                processGuestDocsForHost(docs);
              },
              onError: scheduleSilentReconnect
            });
        } else {
          // 访客监听房主的 room 文档变化（席位更新 & 牌局状态）
          activeRoomWatcher = db.collection(COLLECTION).doc(watchDocId).watch({
            onChange: (snapshot) => {
              if (activeRoomDocId !== watchDocId) return;
              const doc = (snapshot && snapshot.docs && snapshot.docs[0]) || (snapshot && snapshot.doc) || null;
              if (doc) deliverRoomDoc(doc);
              else if (activeOnConnected) activeOnConnected();
            },
            onError: scheduleSilentReconnect
          });
        }
        return true;
      } catch (_) {
        return false;
      }
    }

    function watchRoom(code, onDoc, onError, onConnected) {
      if (!init() || !db || !activeRoomDocId) return false;
      activeRoomCode = String(code);
      activeOnDoc = onDoc;
      activeOnError = onError;
      activeOnConnected = onConnected || null;
      consecutiveFailCount = 0;
      lastDocSignature = '';
      startWatchInternal();
      startPolling();
      return true;
    }

    return {
      init,
      isAvailable: () => init(),
      getLocalProfile: () => localProfile,
      getActiveRoomCode: () => activeRoomCode,
      getActiveDocId: () => activeRoomDocId,
      createRoom,
      joinRoom,
      updateRoomConfig,
      pushState,
      sendAction,
      watchRoom,
      closeWatcher
    };
  }

  const exported = { createCloud, COLLECTION };
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
  else root.MJCloud = exported;
})(typeof globalThis !== 'undefined' ? globalThis : this);
