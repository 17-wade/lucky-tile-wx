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
  const PLAYER_PROFILE_KEY = 'lucky_tile_wx_profile_v1';

  const AVATAR_POOL = ['🦊', '🐼', '🐨', '🐯', '🦁', '🐸'];

  function makeShortId(pid) {
    let h = 2166136261;
    const str = String(pid || 'p');
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return String(100000 + (Math.abs(h) % 900000));
  }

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

    // 生成本机唯一玩家 ID 与档案（默认游客身份可免登录试玩；支持微信登录与自由修改昵称）
    let playerId = platform && platform.getStorage ? platform.getStorage(PLAYER_ID_KEY) : null;
    if (!playerId) {
      playerId = 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
      if (platform && platform.setStorage) platform.setStorage(PLAYER_ID_KEY, playerId);
    }
    const avatarIdx = Math.abs(playerId.split('').reduce((a, c) => a + c.charCodeAt(0), 0)) % AVATAR_POOL.length;
    const savedProf = (platform && platform.getStorage ? platform.getStorage(PLAYER_PROFILE_KEY) : null) || {};
    const localProfile = {
      id: playerId,
      shortId: savedProf.shortId || makeShortId(playerId),
      name: savedProf.name || ('游客' + makeShortId(playerId).slice(-4)),
      avatar: savedProf.avatar || AVATAR_POOL[avatarIdx],
      avatarUrl: savedProf.avatarUrl || '',
      wxLoggedIn: Boolean(savedProf.wxLoggedIn),
      customName: Boolean(savedProf.customName)
    };
    let myProfileDocId = null;
    let myProfileInitPromise = null;
    let myCloudFriendIds = Array.isArray(savedProf.cloudFriendIds) ? [...savedProf.cloudFriendIds] : [];
    const handledInviteIds = {};

    function saveLocalProfile() {
      if (platform && platform.setStorage) {
        platform.setStorage(PLAYER_PROFILE_KEY, {
          ...localProfile,
          cloudFriendIds: myCloudFriendIds
        });
      }
    }

    function updateLocalProfile(patch = {}) {
      if (patch.name !== undefined) {
        const clean = String(patch.name).trim().slice(0, 10);
        if (clean) localProfile.name = clean;
      }
      if (patch.avatar !== undefined && patch.avatar) localProfile.avatar = patch.avatar;
      if (patch.avatarUrl !== undefined) localProfile.avatarUrl = patch.avatarUrl || '';
      if (patch.wxLoggedIn !== undefined) localProfile.wxLoggedIn = Boolean(patch.wxLoggedIn);
      if (patch.customName !== undefined) localProfile.customName = Boolean(patch.customName);
      saveLocalProfile();
      syncMyProfile();
      return { ...localProfile };
    }

    /**
     * 将本人档案同步至云数据库（kind: 'profile'，单玩家只写本人文档，100% 兼容「读取全部数据，修改本人数据」）
     */
    function syncMyProfile(extra = {}) {
      if (!init() || !db) return Promise.resolve(false);
      const now = Date.now();
      const data = {
        kind: 'profile',
        playerId: localProfile.id,
        shortId: localProfile.shortId,
        name: localProfile.name,
        avatar: localProfile.avatar,
        avatarUrl: localProfile.avatarUrl || '',
        wxLoggedIn: Boolean(localProfile.wxLoggedIn),
        friends: myCloudFriendIds,
        onlineAt: now,
        status: extra.status || (activeRoomCode ? 'playing' : 'idle'),
        roomCode: extra.roomCode !== undefined ? String(extra.roomCode || '') : String(activeRoomCode || ''),
        roomDocId: extra.roomDocId !== undefined ? String(extra.roomDocId || '') : String(activeRoomDocId || ''),
        roomMode: extra.roomMode || 'quad',
        updatedAt: now
      };
      if (myProfileDocId) {
        return db.collection(COLLECTION).doc(myProfileDocId).update({ data })
          .then(() => true)
          .catch(() => false);
      }
      if (myProfileInitPromise) {
        return myProfileInitPromise.then(() => (myProfileDocId
          ? db.collection(COLLECTION).doc(myProfileDocId).update({ data }).then(() => true).catch(() => false)
          : false));
      }
      myProfileInitPromise = db.collection(COLLECTION)
        .where({ kind: 'profile', playerId: localProfile.id })
        .limit(1)
        .get()
        .then((res) => {
          const hit = res && Array.isArray(res.data) && res.data[0];
          if (hit && hit._id) {
            myProfileDocId = hit._id;
            if (Array.isArray(hit.friends)) {
              const merged = Array.from(new Set([...myCloudFriendIds, ...hit.friends]));
              myCloudFriendIds = merged;
              data.friends = merged;
              saveLocalProfile();
            }
            return db.collection(COLLECTION).doc(myProfileDocId).update({ data }).then(() => true);
          }
          return db.collection(COLLECTION).add({ data }).then((addRes) => {
            myProfileDocId = addRes && addRes._id;
            return true;
          });
        })
        .catch(() => false)
        .finally(() => { myProfileInitPromise = null; });
      return myProfileInitPromise;
    }

    /**
     * 按 6 位游戏 ID 或昵称搜索真实在线/云端玩家
     */
    function searchPlayers(keyword) {
      if (!init() || !db) return Promise.resolve({ ok: false, reason: '未连接微信云开发', list: [] });
      const q = String(keyword || '').trim();
      if (!q) return Promise.resolve({ ok: true, list: [] });
      const isDigits = /^\d{6}$/.test(q);
      const query = isDigits
        ? db.collection(COLLECTION).where({ kind: 'profile', shortId: q }).limit(10).get()
        : db.collection(COLLECTION).where({ kind: 'profile' }).orderBy('updatedAt', 'desc').limit(50).get();
      return query.then((res) => {
        const docs = (res && Array.isArray(res.data)) ? res.data : [];
        const qLow = q.toLowerCase();
        const now = Date.now();
        const seenPid = {};
        const list = docs
          .filter((d) => d && d.playerId && d.playerId !== localProfile.id && !seenPid[d.playerId])
          .filter((d) => isDigits || String(d.name || '').toLowerCase().includes(qLow) || String(d.shortId || '').includes(q))
          .filter((d) => { seenPid[d.playerId] = true; return true; })
          .slice(0, 10)
          .map((d) => ({
            id: d.playerId,
            shortId: d.shortId || makeShortId(d.playerId),
            name: d.name || '牌友',
            avatar: d.avatar || '🐼',
            avatarUrl: d.avatarUrl || '',
            onlineState: (now - (d.onlineAt || 0) < 55000) ? (d.status === 'playing' ? 'playing' : 'online') : 'offline',
            roomCode: d.roomCode || ''
          }));
        return { ok: true, list };
      }).catch((err) => ({ ok: false, reason: formatCloudError(err), list: [] }));
    }

    function sendFriendRequest(targetPlayerId) {
      if (!init() || !db || !targetPlayerId || targetPlayerId === localProfile.id) {
        return Promise.resolve({ ok: false, reason: '当前无法发送好友申请' });
      }
      return db.collection(COLLECTION).add({
        data: {
          kind: 'friend_req',
          fromId: localProfile.id,
          fromShortId: localProfile.shortId,
          fromName: localProfile.name,
          fromAvatar: localProfile.avatar,
          fromAvatarUrl: localProfile.avatarUrl || '',
          toId: String(targetPlayerId),
          createdAt: Date.now()
        }
      }).then(() => ({ ok: true }))
        .catch((err) => ({ ok: false, reason: formatCloudError(err) }));
    }

    function acceptFriendRequest(fromPlayerId) {
      if (!fromPlayerId) return Promise.resolve(false);
      const fid = String(fromPlayerId);
      if (!myCloudFriendIds.includes(fid)) {
        myCloudFriendIds.push(fid);
        saveLocalProfile();
      }
      if (!init() || !db) return Promise.resolve(true);
      return Promise.all([
        syncMyProfile(),
        db.collection(COLLECTION).add({
          data: {
            kind: 'friend_ack',
            fromId: localProfile.id,
            fromShortId: localProfile.shortId,
            fromName: localProfile.name,
            fromAvatar: localProfile.avatar,
            fromAvatarUrl: localProfile.avatarUrl || '',
            toId: fid,
            createdAt: Date.now()
          }
        }).catch(() => null)
      ]).then(() => true);
    }

    function removeCloudFriend(friendId) {
      myCloudFriendIds = myCloudFriendIds.filter((id) => id !== friendId);
      saveLocalProfile();
      return syncMyProfile();
    }

    function fetchFriendsProfiles(extraIds = []) {
      if (!init() || !db) return Promise.resolve([]);
      const allIds = Array.from(new Set([...myCloudFriendIds, ...(extraIds || [])])).filter((id) => id && id !== localProfile.id);
      if (allIds.length === 0) return Promise.resolve([]);
      const _ = db.command;
      const query = (_ && typeof _.in === 'function')
        ? db.collection(COLLECTION).where({ kind: 'profile', playerId: _.in(allIds.slice(0, 20)) }).limit(20).get()
        : db.collection(COLLECTION).where({ kind: 'profile' }).orderBy('updatedAt', 'desc').limit(50).get();
      return query.then((res) => {
        const docs = (res && Array.isArray(res.data)) ? res.data : [];
        const now = Date.now();
        return docs
          .filter((d) => d && allIds.includes(d.playerId))
          .map((d) => ({
            id: d.playerId,
            shortId: d.shortId || makeShortId(d.playerId),
            name: d.name || '牌友',
            avatar: d.avatar || '🐼',
            avatarUrl: d.avatarUrl || '',
            wxLoggedIn: Boolean(d.wxLoggedIn),
            onlineState: (now - (d.onlineAt || 0) < 55000) ? (d.status === 'playing' ? 'playing' : 'online') : 'offline',
            roomCode: d.roomCode || ''
          }));
      }).catch(() => []);
    }

    /**
     * 给在线游戏好友发送实时局内邀请弹窗（对方游戏内直接弹出接受进桌横幅！）
     */
    function sendGameInvite(toPlayerId, roomInfo = {}) {
      if (!init() || !db || !toPlayerId) return Promise.resolve({ ok: false, reason: '未连接微信云开发' });
      return db.collection(COLLECTION).add({
        data: {
          kind: 'game_invite',
          fromId: localProfile.id,
          fromName: localProfile.name,
          fromAvatar: localProfile.avatar,
          fromAvatarUrl: localProfile.avatarUrl || '',
          toId: String(toPlayerId),
          roomCode: String(roomInfo.code || activeRoomCode || ''),
          roomDocId: String(roomInfo.docId || activeRoomDocId || ''),
          mode: roomInfo.mode || 'quad',
          ruleset: roomInfo.ruleset || 'shenyang',
          rounds: Number(roomInfo.rounds) || 4,
          createdAt: Date.now()
        }
      }).then(() => ({ ok: true }))
        .catch((err) => ({ ok: false, reason: formatCloudError(err) }));
    }

    /**
     * 轮询社交收件箱：新好友申请 + 对方已同意的双向好友回执 + 实时游戏内入局邀请
     */
    function pollSocialInbox() {
      if (!init() || !db) return Promise.resolve({ requests: [], newFriends: [], invite: null });
      const now = Date.now();
      return Promise.all([
        db.collection(COLLECTION).where({ kind: 'friend_req', toId: localProfile.id }).orderBy('createdAt', 'desc').limit(15).get().catch(() => ({ data: [] })),
        db.collection(COLLECTION).where({ kind: 'friend_ack', toId: localProfile.id }).orderBy('createdAt', 'desc').limit(15).get().catch(() => ({ data: [] })),
        db.collection(COLLECTION).where({ kind: 'game_invite', toId: localProfile.id }).orderBy('createdAt', 'desc').limit(5).get().catch(() => ({ data: [] }))
      ]).then(([reqRes, ackRes, invRes]) => {
        const ackDocs = (ackRes && Array.isArray(ackRes.data)) ? ackRes.data : [];
        const newFriends = [];
        let changed = false;
        ackDocs.forEach((a) => {
          if (a && a.fromId && !myCloudFriendIds.includes(a.fromId)) {
            myCloudFriendIds.push(a.fromId);
            changed = true;
            newFriends.push({
              id: a.fromId,
              shortId: a.fromShortId || makeShortId(a.fromId),
              name: a.fromName || '牌友',
              avatar: a.fromAvatar || '🐼',
              avatarUrl: a.fromAvatarUrl || ''
            });
          }
        });
        if (changed) {
          saveLocalProfile();
          syncMyProfile();
        }

        const reqDocs = (reqRes && Array.isArray(reqRes.data)) ? reqRes.data : [];
        const seenFrom = {};
        const requests = [];
        reqDocs.forEach((r) => {
          if (!r || !r.fromId || r.fromId === localProfile.id) return;
          if (myCloudFriendIds.includes(r.fromId) || seenFrom[r.fromId]) return;
          seenFrom[r.fromId] = true;
          requests.push({
            id: r._id || r.fromId,
            fromId: r.fromId,
            shortId: r.fromShortId || makeShortId(r.fromId),
            name: r.fromName || '牌友',
            avatar: r.fromAvatar || '🐼',
            avatarUrl: r.fromAvatarUrl || '',
            createdAt: r.createdAt || 0
          });
        });

        const invDocs = (invRes && Array.isArray(invRes.data)) ? invRes.data : [];
        let invite = null;
        for (const inv of invDocs) {
          if (!inv || !inv.roomCode || handledInviteIds[inv._id || inv.createdAt]) continue;
          if (now - (inv.createdAt || 0) <= 95000) {
            invite = {
              id: inv._id || String(inv.createdAt),
              fromId: inv.fromId,
              fromName: inv.fromName || '好友',
              fromAvatar: inv.fromAvatar || '🐼',
              fromAvatarUrl: inv.fromAvatarUrl || '',
              roomCode: inv.roomCode,
              roomDocId: inv.roomDocId || '',
              mode: inv.mode || 'quad',
              ruleset: inv.ruleset || 'shenyang',
              rounds: inv.rounds || 4
            };
            break;
          }
        }
        return { requests, newFriends, invite };
      });
    }

    function markInviteHandled(inviteId) {
      if (inviteId) handledInviteIds[inviteId] = true;
    }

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
        if (idx === -1 && (hostRoomCache.status === 'waiting' || hostRoomCache.status === 'playing')) {
          idx = seats.findIndex((s, i) => i > 0 && !s);
          if (idx > 0) {
            seats[idx] = {
              id: g.playerId,
              name: g.name || `好友${idx}`,
              avatar: g.avatar || AVATAR_POOL[(idx + 1) % AVATAR_POOL.length],
              avatarUrl: g.avatarUrl || '',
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

    function createRoom({ code, mode, ruleset, rounds, hostProfile, isMatchmaking = false, tierId = 'happy', status = 'waiting' }) {
      if (!init() || !db) {
        return Promise.resolve({ ok: false, reason: initError || '未开通微信云开发' });
      }
      const seatCount = mode === 'quad' ? 4 : 2;
      const seats = new Array(seatCount).fill(null);
      seats[0] = {
        id: localProfile.id,
        name: (hostProfile && hostProfile.name) || localProfile.name || '房主',
        avatar: (hostProfile && hostProfile.avatar) || localProfile.avatar,
        avatarUrl: (hostProfile && hostProfile.avatarUrl) || localProfile.avatarUrl || '',
        isHost: true,
        joinedAt: Date.now()
      };

      const data = {
        kind: 'room',
        code: String(code),
        mode,
        ruleset,
        tierId: String(tierId || 'happy'),
        isMatchmaking: Boolean(isMatchmaking),
        rounds: Number(rounds) || 4,
        status: status || 'waiting',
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
          return { ok: true, isHost: true, seatIdx: 0, docId: activeRoomDocId, code: String(code), room: { ...hostRoomCache } };
        })
        .catch((err) => ({ ok: false, reason: formatCloudError(err) }));
    }

    /**
     * 快速匹配公开队列：优先加入同玩法/同场次且 12 秒内活跃的匹配房；若暂无则自建匹配房等其他真人进来
     * （100% 兼容「读取全部数据，修改本人数据」免云函数架构）
     */
    function findOrCreateMatchRoom({ mode = 'quad', ruleset = 'shenyang', tierId = 'happy', rounds = 4, hostProfile }) {
      if (!init() || !db) {
        return Promise.resolve({ ok: false, reason: initError || '离线单机模式' });
      }
      const now = Date.now();
      return db.collection(COLLECTION)
        .where({
          kind: 'room',
          isMatchmaking: true,
          status: 'matching',
          mode,
          ruleset,
          tierId: String(tierId || 'happy')
        })
        .orderBy('updatedAt', 'desc')
        .limit(8)
        .get()
        .then((res) => {
          const docs = (res && Array.isArray(res.data)) ? res.data : [];
          const candidate = docs.find((r) => (
            r && r._id && Array.isArray(r.seats)
            && (now - (r.updatedAt || 0) < 12000)
            && r.seats[0] && r.seats[0].id !== localProfile.id
            && r.seats.some((s) => !s)
          ));
          if (candidate) {
            return joinRoom(candidate.code, hostProfile, candidate._id).then((jr) => {
              if (jr && jr.ok) {
                return { ...jr, isHost: false, code: String(candidate.code) };
              }
              const freshCode = String(100000 + Math.floor(Math.random() * 900000));
              return createRoom({ code: freshCode, mode, ruleset, rounds, hostProfile, isMatchmaking: true, tierId, status: 'matching' });
            });
          }
          const freshCode = String(100000 + Math.floor(Math.random() * 900000));
          return createRoom({ code: freshCode, mode, ruleset, rounds, hostProfile, isMatchmaking: true, tierId, status: 'matching' });
        })
        .catch((err) => ({ ok: false, reason: formatCloudError(err) }));
    }

    function cancelMatchRoom() {
      if (amHost && activeRoomDocId && init() && db) {
        const docId = activeRoomDocId;
        db.collection(COLLECTION).doc(docId).update({
          data: { status: 'cancelled', updatedAt: Date.now() }
        }).catch(() => {});
      }
      closeWatcher();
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
            // 支持局中热加入：只要牌桌还有空位(AI 托管席位)，好友即可随时进房接管！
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
            name: (guestProfile && guestProfile.name) || localProfile.name || `好友${seatIdx}`,
            avatar: (guestProfile && guestProfile.avatar) || localProfile.avatar || AVATAR_POOL[(seatIdx + 1) % AVATAR_POOL.length],
            avatarUrl: (guestProfile && guestProfile.avatarUrl) || localProfile.avatarUrl || '',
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
      getLocalProfile: () => ({ ...localProfile }),
      updateLocalProfile,
      getCloudFriendIds: () => [...myCloudFriendIds],
      syncMyProfile,
      searchPlayers,
      sendFriendRequest,
      acceptFriendRequest,
      removeCloudFriend,
      fetchFriendsProfiles,
      sendGameInvite,
      pollSocialInbox,
      markInviteHandled,
      getActiveRoomCode: () => activeRoomCode,
      getActiveDocId: () => activeRoomDocId,
      createRoom,
      joinRoom,
      findOrCreateMatchRoom,
      cancelMatchRoom,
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
