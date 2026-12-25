/**
 * 《饭饭碰碰屋》主引擎
 * 支持沈阳 / 辽阳 / 四川三大玩法，听牌番数实时计算、杠牌、定缺、血战到底与智能托管
 */
(function (root) {
  const SAVE_KEY = 'lucky_tile_wx_save_v2';
  const INITIAL_BEANS = 2000;
  const ROUND_OPTIONS = [1, 4, 8, 12];

  const AI_PROFILES = [
    { name: '露露', avatar: '🐰' },
    { name: '小柴', avatar: '🐶' },
    { name: '橘猫', avatar: '🐱' }
  ];

  const THROW_PROPS = [
    { id: 'rose', icon: '🌹', label: '送玫瑰', colors: ['#fb7185', '#f43f5e', '#fbcfe8'], reply: '谢谢送花~ 🌹', hitTag: '🌹 魅力+1!' },
    { id: 'egg', icon: '🥚', label: '砸鸡蛋', colors: ['#facc15', '#fef08a', '#fffbeb'], reply: '哎呀谁砸我! 🍳', hitTag: '🍳 啪叽!' },
    { id: 'tomato', icon: '🍅', label: '扔番茄', colors: ['#ef4444', '#dc2626', '#fca5a5'], reply: '哼，下把必胡! 💢', hitTag: '🍅 啪叽!' },
    { id: 'heart', icon: '❤️', label: '发比心', colors: ['#f472b6', '#fde047', '#fbcfe8'], reply: '收到比心~ ✨', hitTag: '💖 比心!' }
  ];

  function runGame(deps) {
    const { platform, cloud, audio, mj, render } = deps;
    const ctx = platform.canvas.getContext('2d');
    const W = platform.logicalW;
    const H = platform.logicalH;

    let save = platform.getStorage(SAVE_KEY) || {
      beans: INITIAL_BEANS,
      stars: 5,
      wins: 0,
      skin: 'emerald',
      ruleset: 'shenyang',
      matchRounds: 4,
      economyV3: true,
      muted: false,
      bgm: 'guzheng',
      voiceStyle: 'sweet'
    };
    if (!save.economyV3) {
      save.beans = Math.max(Number(save.beans) || 0, INITIAL_BEANS);
      save.economyV3 = true;
    }
    if (!ROUND_OPTIONS.includes(save.matchRounds)) save.matchRounds = 4;
    if (save.ruleset === 'xiyangtai') save.ruleset = 'jiajiawan';
    if (!mj.RULESETS[save.ruleset]) save.ruleset = 'shenyang';
    if (!save.bgm) save.bgm = 'guzheng';
    if (!save.voiceStyle) save.voiceStyle = 'sweet';
    if (!Array.isArray(save.friends)) save.friends = [];
    const cloudProfInit = cloud && typeof cloud.getLocalProfile === 'function' ? cloud.getLocalProfile() : null;
    if (!save.profile || typeof save.profile !== 'object') {
      const randShort = String(100000 + Math.floor(Math.random() * 900000));
      save.profile = {
        id: (cloudProfInit && cloudProfInit.id) || `local_${randShort}`,
        shortId: (cloudProfInit && cloudProfInit.shortId) || randShort,
        name: (cloudProfInit && cloudProfInit.name) || `游客${randShort.slice(-4)}`,
        avatar: (cloudProfInit && cloudProfInit.avatar) || '🦊',
        avatarUrl: (cloudProfInit && cloudProfInit.avatarUrl) || '',
        wxLoggedIn: Boolean(cloudProfInit && cloudProfInit.wxLoggedIn),
        customName: Boolean(cloudProfInit && cloudProfInit.customName)
      };
    } else if (cloudProfInit) {
      if (!save.profile.id) save.profile.id = cloudProfInit.id;
      if (!save.profile.shortId) save.profile.shortId = cloudProfInit.shortId;
      if (!save.profile.name) save.profile.name = cloudProfInit.name;
      if (!save.profile.avatar) save.profile.avatar = cloudProfInit.avatar;
      if (cloudProfInit.wxLoggedIn && !save.profile.wxLoggedIn) {
        save.profile.wxLoggedIn = true;
        if (cloudProfInit.avatarUrl) save.profile.avatarUrl = cloudProfInit.avatarUrl;
      }
    }
    audio.setMuted(Boolean(save.muted));
    if (typeof audio.setBgm === 'function') audio.setBgm(save.bgm);
    if (typeof audio.setVoiceStyle === 'function') audio.setVoiceStyle(save.voiceStyle);

    // 微信右上角胶囊安全区（避免按钮被微信原生胶囊遮挡）
    const hasCapsule = Boolean(platform.capsule);
    const capsuleSafeRight = hasCapsule
      ? Math.min(W - 14, Math.floor(platform.capsule.left) - 10)
      : W - 14;
    const capsuleSafeTopY = hasCapsule
      ? Math.max(14, Math.ceil(platform.capsule.bottom) + 8)
      : 14;

    let screen = 'menu'; // 'menu' | 'duo_lobby' | 'playing' | 'round_end' | 'match_end'
    let mode = 'duo'; // 'duo' | 'quad'
    let nextDealerIdx = -1;
    let showRulesModal = false;
    let showFriendsModal = false;
    let rulesTab = save.ruleset;
    let match = null;
    let round = null;
    let inviteRoom = null;
    let cloudStateVersion = 0;
    let lastProcessedActionSeq = 0;
    let lastAppliedStateVersion = 0;
    let lastSyncedEventId = 0;
    let guestPendingAction = false;
    let guestPendingTimer = 0;
    let lastOptimisticDiscard = null;
    let buttons = [];
    const particles = [];
    const floatTexts = [];
    const flyingProps = [];
    const propImpacts = [];
    let selectedThrowProp = null; // 4人模式下先点道具后选目标（支持连续点击连击）
    let propTargetSeat = -1;      // 4人模式下先点对手头像后选道具（支持连续点击连击）
    let propCombo = { toSeat: -1, propId: null, count: 0, timer: 0 };
    let uiToolsOpen = false;      // 右上角折叠工具菜单
    let uiRulesOpen = false;      // 左上角折叠门槛/鸡牌详情
    let uiPropsOpen = false;      // 右下角折叠互动道具栏
    let uiTingExpandOpen = false; // 展开查看全部可胡牌与番数
    let friendsTab = 'game';      // 'game' | 'wechat' | 'add'
    let friendRequests = [];      // 云端收到的好友申请
    let playerSearchResults = []; // 搜索玩家结果
    let playerSearchStatus = '';  // 搜索提示
    let incomingGameInvite = null; // 实时收到的局内好友邀约弹窗
    let socialPollTimer = 1.5;    // 后台社交心跳与收件箱轮询计时
    let wxOpenDataInited = false;
    let wxLoginRect = null;       // 本帧需要叠加微信登录透明按钮的画布区域

    function closeTableDrawers() {
      uiToolsOpen = false;
      uiRulesOpen = false;
      uiPropsOpen = false;
      uiTingExpandOpen = false;
    }

    function applyProfilePatch(patch = {}) {
      if (patch.name !== undefined) {
        const clean = String(patch.name).trim().slice(0, 10);
        if (clean) save.profile.name = clean;
      }
      if (patch.avatar !== undefined && patch.avatar) save.profile.avatar = patch.avatar;
      if (patch.avatarUrl !== undefined) save.profile.avatarUrl = patch.avatarUrl || '';
      if (patch.wxLoggedIn !== undefined) save.profile.wxLoggedIn = Boolean(patch.wxLoggedIn);
      if (patch.customName !== undefined) save.profile.customName = Boolean(patch.customName);
      persist();

      if (cloud && typeof cloud.updateLocalProfile === 'function') {
        cloud.updateLocalProfile(save.profile);
      }
      // 同步刷新当前牌桌与房间内自己的昵称头像
      const myIdx = round ? (round.cloudOnline ? round.mySeatIdx : 0) : 0;
      if (round && round.seats[myIdx] && !round.hotseat) {
        round.seats[myIdx].name = save.profile.name;
        round.seats[myIdx].avatar = save.profile.avatar;
        round.seats[myIdx].avatarUrl = save.profile.avatarUrl;
      }
      if (match && match.players[myIdx] && !match.hotseat) {
        match.players[myIdx].name = save.profile.name;
        match.players[myIdx].avatar = save.profile.avatar;
        match.players[myIdx].avatarUrl = save.profile.avatarUrl;
      }
      if (inviteRoom && inviteRoom.seats && inviteRoom.seats[inviteRoom.mySeatIdx]) {
        inviteRoom.seats[inviteRoom.mySeatIdx].name = save.profile.name;
        inviteRoom.seats[inviteRoom.mySeatIdx].avatar = save.profile.avatar;
        inviteRoom.seats[inviteRoom.mySeatIdx].avatarUrl = save.profile.avatarUrl;
      }
      if (typeof platform.reportWxCloudScore === 'function') {
        platform.reportWxCloudScore(save.beans, save.wins);
      }
    }

    function handleWxLoginSuccess(wxProf) {
      if (!wxProf) return;
      const nextName = save.profile.customName
        ? save.profile.name
        : (wxProf.name || save.profile.name);
      applyProfilePatch({
        name: nextName,
        avatarUrl: wxProf.avatarUrl || '',
        wxLoggedIn: true
      });
      audio.join();
      platform.showToast(`✅ 微信登录成功，欢迎 ${save.profile.name}`);
      if (round && screen === 'playing') {
        round.bannerText = `✅ 微信登录成功，欢迎 ${save.profile.name}！`;
        round.bannerTimer = 2.8;
      }
      refreshSocialData();
    }

    function promptEditNickname() {
      audio.button();
      platform.promptText('修改游戏昵称（最多10字）', save.profile.name, (val) => {
        const clean = String(val || '').trim().slice(0, 10);
        if (!clean) return;
        applyProfilePatch({ name: clean, customName: true });
        audio.tileTap();
        platform.showToast(`✅ 昵称已修改为：${clean}`);
        if (round && screen === 'playing') {
          round.bannerText = `✅ 昵称已更新为：${clean}`;
          round.bannerTimer = 2.5;
        }
      }, '保存');
    }

    function triggerBrowserOrFallbackWxLogin() {
      audio.button();
      if (platform.isWeChat) {
        platform.showToast('请点击绿色「微信登录」按钮完成微信授权');
        return;
      }
      platform.promptText('模拟微信登录（输入微信昵称）', save.profile.name, (val) => {
        const clean = String(val || '').trim().slice(0, 10);
        if (!clean) return;
        handleWxLoginSuccess({ name: clean, avatarUrl: '', wxLoggedIn: true });
      }, '微信登录');
    }

    function refreshSocialData() {
      if (!cloud || !cloud.isAvailable()) return;
      cloud.syncMyProfile({
        status: screen === 'playing' ? 'playing' : 'idle',
        roomCode: (inviteRoom && inviteRoom.code) || (round && round.roomCode) || '',
        roomDocId: (inviteRoom && inviteRoom.docId) || '',
        roomMode: mode || 'quad'
      });
      cloud.pollSocialInbox().then((inbox) => {
        if (!inbox) return;
        if (Array.isArray(inbox.newFriends) && inbox.newFriends.length > 0) {
          inbox.newFriends.forEach((nf) => upsertFriend(nf));
        }
        friendRequests = Array.isArray(inbox.requests) ? inbox.requests : [];
        if (inbox.invite && (!incomingGameInvite || incomingGameInvite.id !== inbox.invite.id)) {
          // 若当前不在同一房间则弹出实时受邀横幅
          if (!inviteRoom || inviteRoom.code !== inbox.invite.roomCode) {
            incomingGameInvite = inbox.invite;
            audio.invite();
          }
        }
      });
      const localIds = (save.friends || []).map((f) => f.id).filter((id) => id && !String(id).startsWith('manual_'));
      cloud.fetchFriendsProfiles(localIds).then((profiles) => {
        if (!Array.isArray(profiles) || profiles.length === 0) return;
        profiles.forEach((p) => {
          upsertFriend({
            id: p.id,
            shortId: p.shortId,
            name: p.name,
            avatar: p.avatar,
            avatarUrl: p.avatarUrl,
            onlineState: p.onlineState,
            roomCode: p.roomCode
          });
        });
      });
    }

    function initWxOpenDataFriends(force = false) {
      if (typeof platform.postOpenDataMessage !== 'function') return;
      if (!wxOpenDataInited) {
        wxOpenDataInited = true;
        platform.postOpenDataMessage({ type: 'init', width: 632, height: 214 });
      }
      if (typeof platform.reportWxCloudScore === 'function') {
        platform.reportWxCloudScore(save.beans, save.wins);
      }
      platform.postOpenDataMessage({ type: 'render_wx_friends', force: Boolean(force) });
    }

    // 启动时静默检查微信登录态与上报积分，保留游客免登录试玩体验
    if (typeof platform.checkWxAuthProfile === 'function') {
      platform.checkWxAuthProfile((wxProf) => {
        if (wxProf && wxProf.wxLoggedIn) {
          applyProfilePatch({
            name: save.profile.customName ? save.profile.name : (wxProf.name || save.profile.name),
            avatarUrl: wxProf.avatarUrl || '',
            wxLoggedIn: true
          });
        }
      });
    }
    if (typeof platform.reportWxCloudScore === 'function') {
      platform.reportWxCloudScore(save.beans, save.wins);
    }

    function upsertFriend(prof) {
      if (!prof || !prof.name) return;
      const myId = save.profile ? save.profile.id : (cloud ? cloud.getLocalProfile().id : 'local');
      if (prof.id && prof.id === myId) return;
      const cleanName = String(prof.name).replace(/\(AI\)|\(房主\)|（我）|\(我\)/g, '').trim();
      if (!cleanName || cleanName === '你' || cleanName === '房主') return;
      if (!Array.isArray(save.friends)) save.friends = [];
      const keyId = prof.id || `manual_${cleanName}`;
      const existing = save.friends.find((f) => f.id === keyId || (prof.shortId && f.shortId === prof.shortId) || f.name === cleanName);
      if (existing) {
        if (prof.id && String(existing.id).startsWith('manual_') && !String(prof.id).startsWith('manual_')) {
          existing.id = prof.id;
        }
        existing.name = cleanName;
        if (prof.shortId) existing.shortId = prof.shortId;
        if (prof.avatar) existing.avatar = prof.avatar;
        if (prof.avatarUrl !== undefined) existing.avatarUrl = prof.avatarUrl || existing.avatarUrl || '';
        if (prof.onlineState) existing.onlineState = prof.onlineState;
        if (prof.roomCode !== undefined) existing.roomCode = prof.roomCode;
        existing.games = (existing.games || 0) + (prof.incGame ? 1 : 0);
        existing.lastSeen = Date.now();
      } else {
        save.friends.unshift({
          id: keyId,
          shortId: prof.shortId || '',
          name: cleanName,
          avatar: prof.avatar || '🐼',
          avatarUrl: prof.avatarUrl || '',
          onlineState: prof.onlineState || 'offline',
          roomCode: prof.roomCode || '',
          games: prof.incGame ? 1 : 0,
          lastSeen: Date.now()
        });
        if (save.friends.length > 30) save.friends.length = 30;
      }
      persist();
    }

    function drawCircularAvatar(cx, cy, r, emoji, avatarUrl) {
      const img = avatarUrl && typeof platform.loadAvatarImage === 'function'
        ? platform.loadAvatarImage(avatarUrl)
        : null;
      ctx.save();
      if (img && img._loaded && img.width > 0) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
        ctx.restore();
        ctx.save();
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.72)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(30, 41, 59, 0.95)';
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `${Math.round(r * 1.2)}px sans-serif`;
        ctx.fillText(emoji || '🦊', cx, cy + 1);
      }
      ctx.restore();
    }

    function persist() {
      platform.setStorage(SAVE_KEY, save);
    }

    function toggleSound() {
      save.muted = audio.toggleMute();
      persist();
    }

    function cycleBgmTrack() {
      if (typeof audio.cycleBgm !== 'function') return;
      save.bgm = audio.cycleBgm();
      if (save.bgm !== 'off' && typeof audio.unlockAndStartBgm === 'function') {
        audio.unlockAndStartBgm();
      }
      persist();
      audio.button();
      if (round && typeof audio.getBgmTrackInfo === 'function') {
        const info = audio.getBgmTrackInfo();
        round.bannerText = `🎵 背景音乐：${info.name}`;
        round.bannerTimer = 2.2;
      }
    }

    function cycleVoiceStyle() {
      if (typeof audio.cycleVoiceStyle !== 'function') return;
      save.voiceStyle = audio.cycleVoiceStyle();
      persist();
      audio.button();
      const info = typeof audio.getVoiceStyleInfo === 'function'
        ? audio.getVoiceStyleInfo()
        : { name: '甜美普通话' };
      audio.announceAction('pong');
      if (round) {
        round.bannerText = `🎙️ 播报语音已切换：${info.name}`;
        round.bannerTimer = 2.2;
      }
    }

    function generateRoomCode() {
      return String(Math.floor(100000 + Math.random() * 900000));
    }

    function isCloudHost() {
      return Boolean(inviteRoom && inviteRoom.cloudReady && inviteRoom.isHost && round && round.cloudOnline);
    }

    function isCloudGuest() {
      return Boolean(inviteRoom && inviteRoom.cloudReady && !inviteRoom.isHost && round && round.cloudOnline);
    }

    function pushCloudSnapshot(eventInfo = null) {
      if (!cloud || !inviteRoom || !inviteRoom.cloudReady || !inviteRoom.isHost) return;
      if (!round || !round.cloudOnline) return;
      cloudStateVersion += 1;
      const snapshot = {
        version: cloudStateVersion,
        screen,
        mode,
        ruleset: save.ruleset,
        match,
        round,
        event: eventInfo ? { id: cloudStateVersion, ...eventInfo } : null
      };
      cloud.pushState(inviteRoom.code, cloudStateVersion, snapshot, screen === 'duo_lobby' ? 'waiting' : 'playing');
    }

    function sendCloudGuestAction(type, payload = {}) {
      if (!cloud || !inviteRoom || !inviteRoom.cloudReady || !round) return;
      cloud.sendAction(inviteRoom.code, round.mySeatIdx, type, {
        ...payload,
        expectedVersion: lastAppliedStateVersion
      });
    }

    function playSyncedEventAudio(ev) {
      if (!ev) return;
      if (ev.kind === 'deal') audio.deal();
      else if (ev.kind === 'discard') {
        if (
          lastOptimisticDiscard &&
          round &&
          ev.tileId === lastOptimisticDiscard.tileId &&
          ev.fromSeat === round.mySeatIdx &&
          Date.now() - lastOptimisticDiscard.ts < 4000
        ) {
          lastOptimisticDiscard = null;
          return;
        }
        audio.discard();
        if (ev.tileId >= 0) audio.announceTile(ev.tileId);
      } else if (ev.kind === 'chi') {
        audio.chi ? audio.chi() : audio.pong();
        audio.announceAction('chi');
      } else if (ev.kind === 'pong') {
        audio.pong();
        audio.announceAction('pong');
      } else if (ev.kind === 'kong' || ev.kind === 'angang' || ev.kind === 'bugang') {
        audio.kong();
        audio.announceAction(ev.kind === 'angang' ? 'angang' : ev.kind === 'bugang' ? 'bugang' : 'kong');
      } else if (ev.kind === 'hu') {
        const isMyWin = round && ev.winnerIdx === round.mySeatIdx;
        if (isMyWin) audio.hu();
        else audio.lose();
        audio.announceAction(ev.isKongWin ? 'gangkai' : (ev.isSelfDraw ? 'zimo' : 'hu'));
      } else if (ev.kind === 'draw_round') {
        audio.drawRound();
      } else if (ev.kind === 'throw_prop') {
        launchThrowProp(ev.fromSeat, ev.toSeat, ev.propId, false);
      } else if (ev.kind === 'emote') {
        audio.emote();
      }
    }

    function handleGuestAction(act) {
      if (!round || !act || typeof act.seatIdx !== 'number') return;
      const seatIdx = act.seatIdx;
      const p = act.payload || {};

      if (act.type === 'dingque' && round.phase === 'dingque') {
        confirmHumanDingque(p.suit, seatIdx);
        return;
      }
      if (act.type === 'throw_prop') {
        if (typeof p.toSeat === 'number' && p.propId) {
          launchThrowProp(seatIdx, p.toSeat, p.propId, true);
          pushCloudSnapshot({ kind: 'throw_prop', fromSeat: seatIdx, toSeat: p.toSeat, propId: p.propId });
        }
        return;
      }
      if (act.type === 'emote') {
        const s = round.seats[seatIdx];
        if (s && p.msg) {
          audio.emote();
          setBubble(s, p.msg);
          spawnBurst(W / 2, 70, '#f472b6', 10);
          pushCloudSnapshot({ kind: 'emote' });
        }
        return;
      }

      if (round.activeHumanSeat !== seatIdx) return;

      // 拦截过期版本号的动作，防止延迟/重复点击导致错打下一回合的牌
      const turnBoundTypes = ['discard', 'hu', 'pong', 'kong', 'chi', 'special_kong', 'concealed_kong', 'add_kong', 'pass'];
      if (
        turnBoundTypes.includes(act.type) &&
        typeof p.expectedVersion === 'number' &&
        p.expectedVersion > 0 &&
        p.expectedVersion !== cloudStateVersion
      ) {
        return;
      }

      if (act.type === 'discard' && round.phase === 'player_discard') {
        const hand = round.seats[seatIdx].hand;
        let targetIdx = -1;
        if (typeof p.tileId === 'number') {
          if (typeof p.idx === 'number' && p.idx >= 0 && p.idx < hand.length && hand[p.idx] === p.tileId) {
            targetIdx = p.idx;
          } else {
            targetIdx = hand.indexOf(p.tileId);
          }
        } else if (typeof p.idx === 'number' && p.idx >= 0 && p.idx < hand.length) {
          targetIdx = p.idx;
        }
        if (targetIdx >= 0) {
          discardTile(seatIdx, targetIdx);
        }
      } else if (act.type === 'hu') {
        executeHumanHu(Boolean(p.isSelfDraw));
      } else if (act.type === 'pong' && round.phase === 'claim_prompt') {
        executeHumanPongOrKong(false);
      } else if (act.type === 'kong' && round.phase === 'claim_prompt') {
        executeHumanPongOrKong(true);
      } else if (act.type === 'chi' && round.phase === 'claim_prompt' && p.chiOpt) {
        executeHumanChi(p.chiOpt);
      } else if (act.type === 'special_kong' && round.phase === 'player_discard' && p.opt) {
        executeSpecialKong(p.opt);
      } else if (act.type === 'concealed_kong' && round.phase === 'player_discard' && typeof p.tileId === 'number') {
        executeConcealedKong(p.tileId);
      } else if (act.type === 'add_kong' && round.phase === 'player_discard' && typeof p.tileId === 'number') {
        executeAddKong(p.tileId);
      } else if (act.type === 'pass' && round.phase === 'claim_prompt') {
        audio.button();
        const nxt = nextActiveSeat(round.lastDiscard.fromSeat);
        round.turn = nxt;
        drawForSeat(nxt);
      }
    }

    function onCloudRoomDoc(doc) {
      if (!doc || !inviteRoom) return;
      inviteRoom.cloudReady = true;
      inviteRoom.cloudStatus = '🟢 云联机已连接';

      // 同步房间席位列表（并校准访客自己的权威座位号；支持局中好友热加入接管AI席位！）
      if (Array.isArray(doc.seats)) {
        const prevSeats = Array.isArray(inviteRoom.seats) ? inviteRoom.seats : [];
        const prevCount = prevSeats.filter(Boolean).length;
        const nextCount = doc.seats.filter(Boolean).length;
        inviteRoom.seats = doc.seats;

        // 自动收录同桌真人好友至牌友录
        doc.seats.forEach((s) => {
          if (s && s.id) upsertFriend({ id: s.id, name: s.name, avatar: s.avatar });
        });

        if (!inviteRoom.isHost && cloud) {
          const myId = cloud.getLocalProfile().id;
          const exactIdx = doc.seats.findIndex((s) => s && s.id === myId);
          if (exactIdx > 0) inviteRoom.mySeatIdx = exactIdx;
        }
        if (nextCount > prevCount) {
          audio.join();
          if (screen === 'duo_lobby') {
            inviteRoom.toast = `🎉 有新好友加入房间 #${inviteRoom.code}（当前 ${nextCount}/${doc.seats.length} 人）！`;
            inviteRoom.toastTimer = 3.2;
          } else if (inviteRoom.isHost && round && (screen === 'playing' || screen === 'round_end')) {
            // 局中热加入：新进房的好友直接接管对应号位的 AI 席位，无需重开！
            let hotJoined = [];
            doc.seats.forEach((ns, i) => {
              if (i > 0 && ns && !prevSeats[i] && round.seats[i]) {
                round.seats[i].isHuman = true;
                round.seats[i].playerId = ns.id || '';
                round.seats[i].name = ns.name || `好友${i}`;
                round.seats[i].avatar = ns.avatar || round.seats[i].avatar;
                round.seats[i].avatarUrl = ns.avatarUrl || '';
                if (match && match.players[i]) {
                  match.players[i].isHuman = true;
                  match.players[i].playerId = ns.id || '';
                  match.players[i].name = round.seats[i].name;
                  match.players[i].avatar = round.seats[i].avatar;
                  match.players[i].avatarUrl = round.seats[i].avatarUrl;
                }
                upsertFriend({ id: ns.id, name: round.seats[i].name, avatar: round.seats[i].avatar, avatarUrl: round.seats[i].avatarUrl, incGame: true });
                hotJoined.push(`${round.seats[i].name}(${i + 1}号位)`);
              }
            });
            if (hotJoined.length > 0) {
              round.cloudOnline = true;
              if (match) match.cloudOnline = true;
              round.bannerText = `🎉 好友 ${hotJoined.join('、')} 已加入牌桌接管席位！`;
              round.bannerTimer = 4.0;
              pushCloudSnapshot();
            }
          }
        }
      }

      // 访客同步房主切换的玩法与局数
      if (!inviteRoom.isHost && screen === 'duo_lobby') {
        if (doc.mode === 'duo' || doc.mode === 'quad') {
          inviteRoom.mode = doc.mode;
          mode = doc.mode;
        }
        const nr = doc.ruleset ? mj.normalizeRulesetId(doc.ruleset) : null;
        if (nr && mj.RULESETS[nr]) save.ruleset = nr;
        if (doc.rounds && ROUND_OPTIONS.includes(Number(doc.rounds))) save.matchRounds = Number(doc.rounds);
      }

      // 房主处理访客动作
      if (inviteRoom.isHost && doc.action && doc.action.seq > lastProcessedActionSeq) {
        lastProcessedActionSeq = doc.action.seq;
        handleGuestAction(doc.action);
        return;
      }

      // 访客同步房主下发的最新牌局快照
      const st = doc.state || (doc.stateJson ? (() => { try { return JSON.parse(doc.stateJson); } catch (_) { return null; } })() : null);
      if (!inviteRoom.isHost && st && (doc.version > lastAppliedStateVersion || (doc.status === 'playing' && screen === 'duo_lobby'))) {
        lastAppliedStateVersion = Math.max(lastAppliedStateVersion, doc.version || 0);
        guestPendingAction = false;
        guestPendingTimer = 0;
        mode = st.mode || inviteRoom.mode;
        if (st.ruleset && mj.RULESETS[st.ruleset]) save.ruleset = st.ruleset;
        match = st.match || null;
        round = st.round || null;
        if (round) {
          round.cloudOnline = true;
          round.mySeatIdx = inviteRoom.mySeatIdx;
          round.viewSeat = inviteRoom.mySeatIdx;
          round.handoffTarget = -1;
        }
        screen = st.screen || 'playing';
        if (st.event && st.event.id > lastSyncedEventId) {
          lastSyncedEventId = st.event.id;
          playSyncedEventAudio(st.event);
        }
      }
    }

    function buildRoomSharePayload() {
      const cfg = mj.RULESETS[save.ruleset];
      const m = (inviteRoom && inviteRoom.mode) || mode || 'duo';
      const modeLabel = m === 'quad' ? '四人桌' : '1v1';
      if (inviteRoom) {
        const docParam = inviteRoom.docId ? `&docId=${encodeURIComponent(inviteRoom.docId)}` : '';
        return {
          title: `🀄 来【饭饭碰碰屋】${modeLabel}搓${save.matchRounds}局${cfg.name}！房间号：${inviteRoom.code}`,
          query: `mode=${m}&room=${inviteRoom.code}&ruleset=${save.ruleset}&rounds=${save.matchRounds}&host=好友${docParam}`
        };
      }
      return {
        title: `🀄 来【饭饭碰碰屋】一起玩${cfg.name}，好运连连！`,
        query: `mode=${m}&ruleset=${save.ruleset}&rounds=${save.matchRounds}`
      };
    }

    platform.setShareProvider(buildRoomSharePayload);

    function setRoomToast(msg) {
      if (inviteRoom) {
        inviteRoom.toast = msg;
        inviteRoom.toastTimer = 3.2;
      }
      platform.showToast(msg);
    }

    function openRoomLobby(opts = {}) {
      if (cloud) cloud.closeWatcher();
      const targetMode = opts.mode === 'quad' ? 'quad' : 'duo';
      const seatCount = targetMode === 'quad' ? 4 : 2;
      const code = opts.code || generateRoomCode();
      const isHost = opts.isHost !== false;
      const nextRule = opts.ruleset ? mj.normalizeRulesetId(opts.ruleset) : null;
      if (nextRule && mj.RULESETS[nextRule]) save.ruleset = nextRule;
      if (opts.rounds && ROUND_OPTIONS.includes(Number(opts.rounds))) save.matchRounds = Number(opts.rounds);
      persist();

      const localProf = cloud ? cloud.getLocalProfile() : { id: 'local', name: '你', avatar: '🦊' };
      const initSeats = new Array(seatCount).fill(null);
      if (isHost) {
        initSeats[0] = { id: localProf.id, name: '你(房主)', avatar: '🦊', isHost: true };
      } else {
        initSeats[0] = { id: 'host', name: (opts.friendProfile && opts.friendProfile.name) || '房主', avatar: '🐼', isHost: true };
        initSeats[1] = { id: localProf.id, name: '你', avatar: '🦊', isHost: false };
      }

      cloudStateVersion = 0;
      lastProcessedActionSeq = 0;
      lastAppliedStateVersion = 0;
      lastSyncedEventId = 0;

      inviteRoom = {
        code,
        docId: opts.docId || '',
        mode: targetMode,
        isHost,
        mySeatIdx: isHost ? 0 : 1,
        seats: initSeats,
        cloudReady: false,
        cloudStatus: cloud && cloud.isAvailable() ? '🟡 正在连接微信云...' : '⚪ 本地模式',
        lastError: '',
        inviteSent: false,
        toast: opts.toast || '',
        toastTimer: opts.toast ? 3.5 : 0
      };
      mode = targetMode;
      screen = 'duo_lobby';

      if (cloud && cloud.isAvailable()) {
        const task = isHost
          ? cloud.createRoom({
              code,
              mode: targetMode,
              ruleset: save.ruleset,
              rounds: save.matchRounds,
              hostProfile: { name: save.profile.name, avatar: save.profile.avatar, avatarUrl: save.profile.avatarUrl }
            })
          : cloud.joinRoom(code, { name: save.profile.name, avatar: save.profile.avatar, avatarUrl: save.profile.avatarUrl }, opts.docId || '');

        task.then((res) => {
          if (!inviteRoom || inviteRoom.code !== code) return;
          if (res && res.ok) {
            inviteRoom.cloudReady = true;
            inviteRoom.cloudStatus = '🟢 云联机已连接';
            inviteRoom.lastError = '';
            inviteRoom.docId = res.docId || inviteRoom.docId;
            inviteRoom.mySeatIdx = res.seatIdx;
            inviteRoom.isHost = isHost && res.seatIdx === 0;
            if (res.room && Array.isArray(res.room.seats)) inviteRoom.seats = res.room.seats;
            if (res.room && res.room.mode) {
              inviteRoom.mode = res.room.mode;
              mode = res.room.mode;
            }
            cloud.watchRoom(
              code,
              onCloudRoomDoc,
              () => {
                if (inviteRoom && inviteRoom.code === code) {
                  inviteRoom.cloudStatus = '🟠 云连接重连中...';
                }
              },
              () => {
                if (inviteRoom && inviteRoom.code === code) {
                  inviteRoom.cloudReady = true;
                  inviteRoom.cloudStatus = '🟢 云联机已连接';
                }
              }
            );
            if (!isHost) {
              inviteRoom.toast = `🟢 已连入云房间 #${code}（${res.seatIdx + 1}号位），等待房主开局！`;
              inviteRoom.toastTimer = 3.5;
              // 若加入的是正在进行中的对局，立刻同步当前牌局状态进入牌桌
              if (res.room && res.room.status === 'playing' && (res.room.stateJson || res.room.state)) {
                onCloudRoomDoc(res.room);
              }
            }
          } else {
            inviteRoom.cloudReady = false;
            inviteRoom.cloudStatus = '⚪ 本地模式(点重试)';
            const reason = (res && res.reason) || '未开通微信云开发';
            inviteRoom.lastError = reason;
            inviteRoom.toast = `⚠️ ${reason}`;
            inviteRoom.toastTimer = 8.0;
          }
        });
      }
    }

    function openDuoLobby(opts = {}) {
      openRoomLobby({ mode: 'duo', ...opts });
    }

    /**
     * 局内直接创建/复用当前牌局对应的实时云房间（不退出当前对局，好友进房即可热接管 AI 席位）
     */
    function ensureLiveInviteRoomForCurrentMatch() {
      const targetMode = mode === 'quad' ? 'quad' : 'duo';
      const seatCount = targetMode === 'quad' ? 4 : 2;
      if (inviteRoom && inviteRoom.mode === targetMode && (inviteRoom.cloudReady || isCloudGuest())) {
        return inviteRoom;
      }

      const code = (round && round.roomCode) || (match && match.roomCode) || generateRoomCode();
      const seats = new Array(seatCount).fill(null);
      seats[0] = { id: save.profile.id, name: save.profile.name, avatar: save.profile.avatar, avatarUrl: save.profile.avatarUrl || '', isHost: true };
      if (round && Array.isArray(round.seats)) {
        round.roomCode = code;
        if (match) match.roomCode = code;
      }

      inviteRoom = {
        code,
        docId: '',
        mode: targetMode,
        isHost: true,
        mySeatIdx: 0,
        seats,
        cloudReady: false,
        cloudStatus: cloud && cloud.isAvailable() ? '🟡 正在建立局内联机房间...' : '⚪ 本地模式(支持转发房号)',
        lastError: '',
        inviteSent: false,
        toast: '',
        toastTimer: 0
      };

      if (cloud && cloud.isAvailable()) {
        cloud.closeWatcher();
        cloud.createRoom({
          code,
          mode: targetMode,
          ruleset: save.ruleset,
          rounds: match ? match.totalRounds : save.matchRounds,
          hostProfile: { name: save.profile.name, avatar: save.profile.avatar, avatarUrl: save.profile.avatarUrl || '' }
        }).then((res) => {
          if (!inviteRoom || inviteRoom.code !== code) return;
          if (res && res.ok) {
            inviteRoom.cloudReady = true;
            inviteRoom.cloudStatus = '🟢 云房间已就绪（好友可局中直接加入）';
            inviteRoom.docId = res.docId || '';
            inviteRoom.seats = (res.room && res.room.seats) || seats;
            if (round) round.cloudOnline = true;
            if (match) match.cloudOnline = true;
            cloud.watchRoom(
              code,
              onCloudRoomDoc,
              () => {
                if (inviteRoom && inviteRoom.code === code) inviteRoom.cloudStatus = '🟠 云连接重连中...';
              },
              () => {
                if (inviteRoom && inviteRoom.code === code) {
                  inviteRoom.cloudReady = true;
                  inviteRoom.cloudStatus = '🟢 云房间已就绪（好友可局中直接加入）';
                }
              }
            );
            // 立刻广播当前牌局快照，让刚进房的好友能瞬间接管席位
            if (round && screen === 'playing') pushCloudSnapshot();
          } else {
            inviteRoom.cloudReady = false;
            inviteRoom.cloudStatus = '⚪ 本地模式';
            inviteRoom.lastError = (res && res.reason) || '';
          }
        });
      }
      return inviteRoom;
    }

    function openInGameInvitePanel(tab = 'game') {
      audio.button();
      closeTableDrawers();
      friendsTab = tab || 'game';
      if (screen === 'playing' || screen === 'round_end') {
        ensureLiveInviteRoomForCurrentMatch();
      }
      refreshSocialData();
      if (friendsTab === 'wechat') initWxOpenDataFriends(true);
      showFriendsModal = true;
    }

    function triggerWeChatInvite(targetFriendName = '') {
      if (!inviteRoom) {
        if (screen === 'playing' || screen === 'round_end') ensureLiveInviteRoomForCurrentMatch();
        else openDuoLobby();
      }
      const payload = buildRoomSharePayload();
      if (targetFriendName) {
        payload.title = `@${targetFriendName} ${payload.title}`;
      }
      inviteRoom.inviteSent = true;
      audio.invite();
      if (platform.isWeChat) {
        inviteRoom.toast = `📨 正在拉起微信转发（房号 #${inviteRoom.code}），好友点击卡片即可直接进桌！`;
        inviteRoom.toastTimer = 4.5;
        const ok = platform.shareInvite(payload, (errMsg) => {
          setRoomToast(`⚠️ 转发未拉起(${errMsg})，请点右上角「···」转发或切体验版！`);
        });
        if (!ok) {
          setRoomToast(`⚠️ 当前版本不支持主动拉起转发，请点右上角「···」→ 转发给朋友！`);
        }
      } else {
        platform.shareInvite(payload);
        setRoomToast(`🔗 已复制房间 #${inviteRoom.code} 邀请链接${targetFriendName ? `（发给 ${targetFriendName}）` : ''}！`);
      }
      if (round && screen === 'playing') {
        round.bannerText = `📨 已发起局内邀请（房号 #${inviteRoom.code}），好友进房后将直接接管 AI 席位！`;
        round.bannerTimer = 3.5;
      }
    }

    function handleIncomingQuery(query) {
      if (!query || !query.room) return;
      const roomCode = String(query.room).replace(/[^0-9A-Za-z]/g, '').slice(0, 8);
      if (!roomCode) return;
      // 防止切回前台(onShow)重复触发同一房间进房逻辑
      if (inviteRoom && inviteRoom.code === roomCode && (screen === 'duo_lobby' || screen === 'playing')) {
        return;
      }
      const hostName = query.host ? String(query.host).slice(0, 6) : '微信好友';
      const qMode = query.mode === 'quad' ? 'quad' : 'duo';
      const docId = query.docId ? decodeURIComponent(String(query.docId)) : '';
      openRoomLobby({
        mode: qMode,
        code: roomCode,
        docId,
        ruleset: query.ruleset,
        rounds: query.rounds,
        isHost: false,
        friendProfile: { name: hostName, avatar: '🐼' },
        toast: `🎉 正在加入好友${qMode === 'quad' ? '四人' : '1v1'}房间 #${roomCode}...`
      });
      audio.join();
    }

    // 监听微信冷启动 / 切回前台时的好友邀请参数
    handleIncomingQuery(platform.getLaunchQuery());
    platform.onShowQuery(handleIncomingQuery);

    function spawnBurst(x, y, color, count = 16) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 50 + Math.random() * 140;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 25,
          r: 2.2 + Math.random() * 2.5,
          color,
          life: 0.5 + Math.random() * 0.35,
          maxLife: 0.85
        });
      }
    }

    function setBubble(seat, text) {
      seat.bubble = text;
      seat.bubbleTimer = 2.4;
    }

    function getCurrentViewSeat() {
      if (!round) return 0;
      return round.cloudOnline ? round.mySeatIdx : (round.hotseat ? round.viewSeat : 0);
    }

    function getSeatAvatarPos(seatIdx, viewIdx = getCurrentViewSeat()) {
      if (!round) return { x: W / 2, y: H / 2 };
      if (seatIdx === viewIdx) return { x: 46, y: H - 124 };
      if (mode === 'duo') return { x: 348, y: 34 };
      const rel = (seatIdx - viewIdx + 4) % 4;
      if (rel === 1) return { x: W - 44, y: 110 };
      if (rel === 2) return { x: 348, y: 34 };
      if (rel === 3) return { x: 44, y: 110 };
      return { x: 46, y: H - 124 };
    }

    function launchThrowProp(fromSeatIdx, toSeatIdx, propId, triggerAiReply = true, combo = 1) {
      if (!round || fromSeatIdx === toSeatIdx) return;
      const prop = THROW_PROPS.find((p) => p.id === propId) || THROW_PROPS[0];
      if (typeof audio.throwWhoosh === 'function') audio.throwWhoosh();
      else audio.emote();
      flyingProps.push({
        fromSeat: fromSeatIdx,
        toSeat: toSeatIdx,
        propId: prop.id,
        t: 0,
        dur: 0.44 + Math.random() * 0.08,
        arcLift: 92 + Math.random() * 48,
        scatterX: (Math.random() - 0.5) * 18,
        scatterY: (Math.random() - 0.5) * 14,
        combo: Math.max(1, combo),
        trailAcc: 0,
        triggerAiReply: Boolean(triggerAiReply)
      });
    }

    function triggerPropThrow(toSeatIdx, propId, keepOpen = true) {
      if (!round) return;
      const viewIdx = getCurrentViewSeat();
      if (toSeatIdx < 0 || toSeatIdx === viewIdx || !round.seats[toSeatIdx]) return;
      if (!keepOpen) {
        selectedThrowProp = null;
        propTargetSeat = -1;
      }
      // 连击计数（2.2秒内连续砸同一对手自动触发连击！）
      if (propCombo.toSeat === toSeatIdx && propCombo.timer > 0) {
        propCombo.count += 1;
        propCombo.propId = propId;
        propCombo.timer = 2.2;
      } else {
        propCombo = { toSeat: toSeatIdx, propId, count: 1, timer: 2.2 };
      }
      if (isCloudGuest()) {
        sendCloudGuestAction('throw_prop', { toSeat: toSeatIdx, propId });
        return;
      }
      launchThrowProp(viewIdx, toSeatIdx, propId, !round.cloudOnline, propCombo.count);
      if (isCloudHost()) {
        pushCloudSnapshot({ kind: 'throw_prop', fromSeat: viewIdx, toSeat: toSeatIdx, propId });
      }
    }

    // ==================== 固定局数赛制初始化 & 单局发牌 ====================
    function syncSeatBeansToMatch(seat) {
      if (match && match.players[seat.idx]) {
        match.players[seat.idx].beans = seat.beans;
      }
      if (seat.idx === 0 && (!round || !round.hotseat)) {
        save.beans = seat.beans;
        persist();
      }
    }

    function transferBeans(fromSeat, toSeat, amount) {
      const actual = Math.max(0, Math.min(fromSeat.beans, Math.round(amount)));
      fromSeat.beans -= actual;
      toSeat.beans += actual;
      syncSeatBeansToMatch(fromSeat);
      syncSeatBeansToMatch(toSeat);
      return actual;
    }

    function startMatch(selectedMode, opts = {}) {
      mode = selectedMode;
      const seatCount = mode === 'duo' ? 2 : 4;
      const cloudOnline = Boolean(opts.cloudOnline);
      const hotseat = !cloudOnline && mode === 'duo' && Boolean(opts.hotseat);
      const totalRounds = ROUND_OPTIONS.includes(Number(opts.totalRounds))
        ? Number(opts.totalRounds)
        : (save.matchRounds || 4);

      if (!hotseat && save.beans < 500) {
        save.beans = INITIAL_BEANS;
        persist();
      }
      const p0Beans = (hotseat || cloudOnline) ? INITIAL_BEANS : save.beans;

      let players = [];
      if (cloudOnline && Array.isArray(opts.cloudSeats)) {
        const aiPool = [AI_PROFILES[1], AI_PROFILES[0], AI_PROFILES[2]];
        let aiCursor = 0;
        for (let i = 0; i < seatCount; i++) {
          const cs = opts.cloudSeats[i];
          if (cs) {
            players.push({
              idx: i,
              playerId: cs.id || '',
              name: cs.name || (i === 0 ? save.profile.name : `好友${i}`),
              avatar: cs.avatar || '🐼',
              avatarUrl: cs.avatarUrl || (i === 0 ? save.profile.avatarUrl : ''),
              isHuman: true,
              initialBeans: INITIAL_BEANS,
              beans: INITIAL_BEANS,
              wins: 0,
              selfDraws: 0,
              chucks: 0
            });
          } else {
            const prof = aiPool[aiCursor % aiPool.length];
            aiCursor += 1;
            players.push({
              idx: i,
              playerId: '',
              name: `${prof.name}(AI)`,
              avatar: prof.avatar,
              avatarUrl: '',
              isHuman: false,
              initialBeans: INITIAL_BEANS,
              beans: INITIAL_BEANS,
              wins: 0,
              selfDraws: 0,
              chucks: 0
            });
          }
        }
      } else {
        players = [
          {
            idx: 0,
            playerId: save.profile.id,
            name: hotseat ? '玩家A' : (save.profile.name || '你'),
            avatar: save.profile.avatar || '🦊',
            avatarUrl: hotseat ? '' : (save.profile.avatarUrl || ''),
            isHuman: true,
            initialBeans: p0Beans,
            beans: p0Beans,
            wins: 0,
            selfDraws: 0,
            chucks: 0
          }
        ];
        if (mode === 'duo') {
          const opp = hotseat ? { name: '玩家B', avatar: '🐼' } : (opts.opponent || AI_PROFILES[0]);
          players.push({
            idx: 1,
            name: opp.name,
            avatar: opp.avatar,
            isHuman: hotseat,
            initialBeans: INITIAL_BEANS,
            beans: INITIAL_BEANS,
            wins: 0,
            selfDraws: 0,
            chucks: 0
          });
        } else {
          [AI_PROFILES[1], AI_PROFILES[0], AI_PROFILES[2]].forEach((prof, i) => {
            players.push({
              idx: i + 1,
              name: prof.name,
              avatar: prof.avatar,
              isHuman: false,
              initialBeans: INITIAL_BEANS,
              beans: INITIAL_BEANS,
              wins: 0,
              selfDraws: 0,
              chucks: 0
            });
          });
        }
      }

      nextDealerIdx = -1;
      match = {
        mode,
        ruleset: save.ruleset,
        totalRounds,
        currentRound: 1,
        completedRounds: 0,
        roomCode: opts.roomCode || null,
        opponentProfile: opts.opponent || null,
        cloudOnline,
        hotseat,
        players
      };

      startRound(selectedMode, opts, true);
    }

    function advanceNextRound() {
      if (!match) {
        startMatch(mode);
        return;
      }
      if (match.currentRound >= match.totalRounds) {
        screen = 'match_end';
        pushCloudSnapshot();
        return;
      }
      match.currentRound += 1;
      startRound(match.mode, {
        opponent: match.opponentProfile,
        roomCode: match.roomCode,
        cloudOnline: match.cloudOnline,
        hotseat: match.hotseat
      }, true);
    }

    function startRound(selectedMode, opts = {}, withinMatch = false) {
      if (!withinMatch || !match || match.mode !== selectedMode || match.ruleset !== save.ruleset) {
        startMatch(selectedMode, opts);
        return;
      }

      mode = selectedMode;
      closeTableDrawers();
      selectedThrowProp = null;
      propTargetSeat = -1;
      const cfg = mj.RULESETS[save.ruleset];
      const deck = mj.createDeck(save.ruleset);
      const seatCount = mode === 'duo' ? 2 : 4;
      const hotseat = match.hotseat;

      // 坐庄：首局随机定庄，后续连庄或下家上庄
      const dealerIdx = (nextDealerIdx >= 0 && nextDealerIdx < seatCount)
        ? nextDealerIdx
        : Math.floor(Math.random() * seatCount);

      // 辽阳 / 贾家湾玩法：翻1张牌，下张为混；辽阳额外有鸡牌（无枪）与余16张黄庄
      let flipTile = -1;
      let wildId = -1;
      let jiQiangTiles = [];
      if (save.ruleset === 'liaoyang' || save.ruleset === 'jiajiawan') {
        flipTile = deck.pop();
        wildId = mj.getNextTile(flipTile);
        if (save.ruleset === 'liaoyang') {
          jiQiangTiles = typeof mj.getJiTiles === 'function' ? mj.getJiTiles(flipTile) : mj.getJiQiangTiles(flipTile);
        }
      }
      const wallLimit = save.ruleset === 'liaoyang' ? 16 : 0;

      const seats = match.players.map((mp, idx) => ({
        idx,
        playerId: mp.playerId || '',
        name: mp.name,
        avatar: mp.avatar,
        avatarUrl: mp.avatarUrl || '',
        isHuman: mp.isHuman,
        isDealer: dealerIdx === idx,
        roundStartBeans: mp.beans,
        beans: mp.beans,
        hand: [],
        melds: [],
        discards: [],
        dingque: null,
        discardedHun: false,
        drawCount: 0,
        justDrew: false,
        won: false,
        bubble: '',
        bubbleTimer: 0
      }));

      for (let s = 0; s < seatCount; s++) {
        for (let k = 0; k < 13; k++) {
          seats[s].hand.push(deck.pop());
        }
        if (cfg.needDingque && (!seats[s].isHuman || (hotseat && s === 1))) {
          seats[s].dingque = mj.pickRecommendedDingque(seats[s].hand);
        }
        seats[s].hand = mj.sortHand(seats[s].hand, wildId, seats[s].dingque);
      }

      const roundTag = `第${match.currentRound}/${match.totalRounds}局`;
      const roomTag = match.roomCode ? ` · 房#${match.roomCode}` : '';
      let startBanner = `✨ ${roundTag} · ${cfg.name}${roomTag} · 开局大吉！`;
      if (save.ruleset === 'shenyang') {
        startBanner = `🀄 ${roundTag} · 沈阳${roomTag} · 庄:${seats[dealerIdx].name} · 需【开门+三色全+带幺九+有叉】`;
      } else if (save.ruleset === 'liaoyang') {
        const jqStr = jiQiangTiles.length > 0
          ? ` 鸡:${jiQiangTiles.map((t) => mj.getTileName(t)).join('/')}`
          : '';
        startBanner = `🀄 ${roundTag} · 辽阳${roomTag} · 庄:${seats[dealerIdx].name} · 翻${mj.getTileName(flipTile)}→混【${mj.getTileName(wildId)}】${jqStr}`;
      } else if (save.ruleset === 'jiajiawan') {
        startBanner = `🀄 ${roundTag} · 贾家湾${roomTag} · 庄:${seats[dealerIdx].name} · 翻${mj.getTileName(flipTile)}→混【${mj.getTileName(wildId)}】`;
      } else if (cfg.needDingque) {
        startBanner = `🌶️ ${roundTag} · ${cfg.name}${roomTag} · 请先选择本局定缺花色`;
      }

      const initViewSeat = match.cloudOnline ? 0 : (hotseat ? dealerIdx : 0);
      round = {
        ruleset: save.ruleset,
        roomCode: match.roomCode,
        opponentProfile: match.opponentProfile,
        cloudOnline: Boolean(match.cloudOnline),
        mySeatIdx: 0,
        hotseat,
        viewSeat: initViewSeat,
        activeHumanSeat: dealerIdx,
        handoffTarget: -1,
        dealerIdx,
        flipTile,
        wildId,
        jiQiangTiles,
        wallLimit,
        roundCounted: false,
        lastActionWasKong: false,
        wall: deck,
        seats,
        turn: dealerIdx,
        phase: cfg.needDingque ? 'dingque' : (seats[dealerIdx].isHuman ? 'player_discard' : 'ai_think'),
        aiTimer: 0.6,
        autoPlay: false,
        autoTimer: 0.45,
        selectedTileIdx: -1,
        lastDiscard: null,
        discardHistory: [],
        claimOptions: { canHu: false, canKong: false, canPong: false, chiOptions: [] },
        winners: [],
        bannerText: startBanner,
        bannerTimer: 4.0,
        winResult: null
      };

      selectedThrowProp = null;
      propTargetSeat = -1;
      flyingProps.length = 0;
      propImpacts.length = 0;
      screen = 'playing';
      audio.deal();
      if (!cfg.needDingque) {
        drawForSeat(dealerIdx, true);
        pushCloudSnapshot({ kind: 'deal' });
      } else {
        pushCloudSnapshot({ kind: 'deal' });
      }
    }

    function confirmHumanDingque(suit, targetSeatIdx = 0) {
      if (!round || round.phase !== 'dingque') return;
      const me = round.seats[targetSeatIdx] || round.seats[0];
      me.dingque = suit;
      me.hand = mj.sortHand(me.hand, -1, suit);
      round.seats.forEach((s) => {
        if (!s.dingque) {
          s.dingque = mj.pickRecommendedDingque(s.hand);
          s.hand = mj.sortHand(s.hand, -1, s.dingque);
        }
      });
      audio.pong();
      const suitName = suit === 'wan' ? '万' : suit === 'tong' ? '筒' : '条';
      round.bannerText = `🌶️ 定缺完成：本局缺【${suitName}】，请优先打出缺门牌！`;
      round.bannerTimer = 3.0;
      drawForSeat(round.dealerIdx);
    }

    function nextActiveSeat(fromIdx) {
      const n = round.seats.length;
      for (let step = 1; step <= n; step++) {
        const idx = (fromIdx + step) % n;
        if (!round.seats[idx].won) return idx;
      }
      return -1;
    }

    function getJiQiangBadge(tileId) {
      if (!round || !round.jiQiangTiles || round.jiQiangTiles.length === 0) return '';
      return round.jiQiangTiles.includes(tileId) ? '鸡' : '';
    }

    function switchHumanView(targetIdx) {
      round.activeHumanSeat = targetIdx;
      if (round.cloudOnline) {
        round.viewSeat = round.mySeatIdx;
        round.handoffTarget = -1;
      } else if (round.hotseat && targetIdx !== round.viewSeat) {
        round.handoffTarget = targetIdx;
      } else {
        round.viewSeat = targetIdx;
      }
    }

    function drawForSeat(seatIdx, silent = false, fromKong = false, syncEvent = null) {
      if (!round) return;
      if (round.wall.length <= round.wallLimit) {
        finishRoundDraw();
        return;
      }
      const seat = round.seats[seatIdx];
      // 正常摸牌从牌墙前端抓(pop)；杠后补牌从牌墙末尾抓(shift)
      const tile = fromKong ? round.wall.shift() : round.wall.pop();
      // 抓牌后暂放手牌末尾（不立刻归入牌堆排序），待打出一张牌后再自动归位排序
      seat.hand.push(tile);
      seat.justDrew = true;
      seat.drawCount = (seat.drawCount || 0) + 1;
      round.lastActionWasKong = Boolean(fromKong);
      if (fromKong && !silent) {
        round.bannerText = `⚡ ${seat.name} 杠牌，从牌尾补抓一张！`;
        round.bannerTimer = 2.4;
      }
      if (!silent && seat.isHuman && (!round.cloudOnline || seatIdx === round.mySeatIdx)) audio.draw();

      if (seat.isHuman) {
        round.phase = 'player_discard';
        round.selectedTileIdx = -1;
        round.autoTimer = 0.45;
        switchHumanView(seatIdx);
      } else {
        round.phase = 'ai_think';
        round.aiTimer = 0.55;
      }
      if (!silent) pushCloudSnapshot(syncEvent);
    }

    function popLastDiscardFromHistory(fromSeat, tileId) {
      if (!round || !Array.isArray(round.discardHistory)) return;
      for (let i = round.discardHistory.length - 1; i >= 0; i--) {
        const entry = round.discardHistory[i];
        if (entry.fromSeat === fromSeat && entry.tileId === tileId) {
          round.discardHistory.splice(i, 1);
          return;
        }
      }
    }

    function discardTile(seatIdx, tileIdx) {
      const seat = round.seats[seatIdx];
      const tileId = seat.hand[tileIdx];
      seat.hand.splice(tileIdx, 1);
      seat.justDrew = false;
      // 打完牌后，将保留的新摸牌自动归入牌堆排序
      seat.hand = mj.sortHand(seat.hand, round.wildId, seat.dingque);
      seat.discards.push(tileId);
      if (!Array.isArray(round.discardHistory)) round.discardHistory = [];
      round.discardHistory.push({ tileId, fromSeat: seatIdx });
      round.lastDiscard = { tileId, fromSeat: seatIdx };
      round.lastActionWasKong = false;
      round.selectedTileIdx = -1;
      audio.discard();
      audio.announceTile(tileId);

      // 辽阳麻将：误打混牌惩罚（本局不能胡，且黄庄剩余张数 +2）
      if (round.ruleset === 'liaoyang' && round.wildId >= 0 && tileId === round.wildId) {
        seat.discardedHun = true;
        round.wallLimit += 2;
        round.bannerText = `⚠️ ${seat.name} 误打混牌【${mj.getTileName(tileId)}】！本局禁胡，黄庄线+2（剩${round.wallLimit}张荒庄）`;
        round.bannerTimer = 3.8;
      }

      // 严格按麻将优先级判定响应：胡牌 > 明杠/碰牌 > 吃牌（兼顾人类玩家与 AI，防止下家吃牌截胡上/对家碰杠胡）
      const cfg = mj.RULESETS[round.ruleset];
      const isHun = round.wildId >= 0 && tileId === round.wildId;
      const canDrawMore = round.wall.length > round.wallLimit;

      const humanClaims = [];
      const aiCandidates = [];
      for (let step = 1; step < round.seats.length; step++) {
        const targetIdx = (seatIdx + step) % round.seats.length;
        const target = round.seats[targetIdx];
        if (target.won) continue;

        const canHu = Boolean(mj.canHu([...target.hand, tileId], round.wildId, target.dingque, {
          rulesetId: round.ruleset,
          melds: target.melds,
          discardedHun: target.discardedHun,
          isSelfDraw: false
        }));
        const sameCount = target.hand.filter((id) => id === tileId).length;
        const notDingque = !target.dingque || mj.getSuit(tileId) !== target.dingque;
        const canKong = !isHun && canDrawMore && sameCount >= 3 && notDingque;
        const canPong = !isHun && sameCount >= 2 && notDingque;
        const prevSeatIdx = (targetIdx - 1 + round.seats.length) % round.seats.length;
        const chiOptions = (cfg.canChi && !isHun && seatIdx === prevSeatIdx && notDingque)
          ? mj.getChiOptions(target.hand, tileId, round.wildId)
          : [];

        if (target.isHuman) {
          if (canHu || canKong || canPong || chiOptions.length > 0) {
            humanClaims.push({ targetIdx, canHu, canKong, canPong, chiOptions });
          }
        } else {
          aiCandidates.push({ targetIdx, ai: target, canHu, canKong, canPong, chiOptions });
        }
      }

      // 1. 人类玩家胡牌最高优先
      const humanHu = humanClaims.find((c) => c.canHu);
      if (humanHu) {
        round.claimOptions = { canHu: humanHu.canHu, canKong: humanHu.canKong, canPong: humanHu.canPong, chiOptions: humanHu.chiOptions };
        round.phase = 'claim_prompt';
        round.autoTimer = 0.4;
        switchHumanView(humanHu.targetIdx);
        audio.claimAlert();
        pushCloudSnapshot({ kind: 'discard', tileId, fromSeat: seatIdx });
        return;
      }

      // 2. AI 点炮胡牌
      const aiHu = aiCandidates.find((c) => c.canHu);
      if (aiHu) {
        seat.discards.pop();
        popLastDiscardFromHistory(seatIdx, tileId);
        recordWinnerAndCheckEnd(aiHu.ai, [...aiHu.ai.hand, tileId], aiHu.ai.melds, false, 2);
        return;
      }

      // 3. 人类玩家明杠 / 碰牌
      const humanPK = humanClaims.find((c) => c.canKong || c.canPong);
      if (humanPK) {
        round.claimOptions = { canHu: false, canKong: humanPK.canKong, canPong: humanPK.canPong, chiOptions: humanPK.chiOptions };
        round.phase = 'claim_prompt';
        round.autoTimer = 0.4;
        switchHumanView(humanPK.targetIdx);
        audio.claimAlert();
        pushCloudSnapshot({ kind: 'discard', tileId, fromSeat: seatIdx });
        return;
      }

      // 4. AI 明杠或未开门碰牌
      const aiKong = aiCandidates.find((c) => c.canKong);
      if (aiKong) {
        const ai = aiKong.ai;
        let rem = 0;
        ai.hand = ai.hand.filter((id) => {
          if (id === tileId && rem < 3) { rem += 1; return false; }
          return true;
        });
        seat.discards.pop();
        popLastDiscardFromHistory(seatIdx, tileId);
        ai.melds.push({ type: 'kong', tile: tileId, count: 4, tiles: [tileId, tileId, tileId, tileId], concealed: false });
        const got = transferBeans(seat, ai, 8);
        audio.kong();
        audio.announceAction('kong');
        setBubble(ai, `⚡ 明杠${mj.getTileName(tileId)} +${got}分!`);
        round.turn = aiKong.targetIdx;
        drawForSeat(aiKong.targetIdx, false, true, { kind: 'kong' });
        return;
      }

      if (round.ruleset === 'shenyang' || round.ruleset === 'liaoyang' || round.ruleset === 'jiajiawan') {
        const aiPong = aiCandidates.find((c) => c.canPong && !mj.hasOpenDoor(c.ai.melds));
        if (aiPong) {
          const ai = aiPong.ai;
          let rem = 0;
          ai.hand = ai.hand.filter((id) => {
            if (id === tileId && rem < 2) { rem += 1; return false; }
            return true;
          });
          seat.discards.pop();
          popLastDiscardFromHistory(seatIdx, tileId);
          ai.melds.push({ type: 'pong', tile: tileId, count: 3, tiles: [tileId, tileId, tileId], concealed: false });
          audio.pong();
          audio.announceAction('pong');
          setBubble(ai, `✨ 碰${mj.getTileName(tileId)}开门!`);
          round.turn = aiPong.targetIdx;
          round.phase = 'ai_think';
          round.aiTimer = 0.5;
          pushCloudSnapshot({ kind: 'pong' });
          return;
        }
      }

      // 5. 人类下家吃牌
      const humanChi = humanClaims.find((c) => c.chiOptions.length > 0);
      if (humanChi) {
        round.claimOptions = { canHu: false, canKong: false, canPong: false, chiOptions: humanChi.chiOptions };
        round.phase = 'claim_prompt';
        round.autoTimer = 0.4;
        switchHumanView(humanChi.targetIdx);
        audio.claimAlert();
        pushCloudSnapshot({ kind: 'discard', tileId, fromSeat: seatIdx });
        return;
      }

      // 6. 未开门 AI 下家吃牌开门
      if (cfg.canChi && (round.ruleset === 'shenyang' || round.ruleset === 'liaoyang' || round.ruleset === 'jiajiawan')) {
        const aiChi = aiCandidates.find((c) => c.chiOptions.length > 0 && !mj.hasOpenDoor(c.ai.melds));
        if (aiChi) {
          const nextAi = aiChi.ai;
          const co = aiChi.chiOptions[0];
          seat.discards.pop();
          popLastDiscardFromHistory(seatIdx, tileId);
          co.use.forEach((u) => {
            const idx = nextAi.hand.indexOf(u);
            if (idx >= 0) nextAi.hand.splice(idx, 1);
          });
          nextAi.melds.push({ type: 'chi', tile: tileId, count: 3, tiles: [...co.tiles], concealed: false });
          if (audio.chi) audio.chi(); else audio.pong();
          audio.announceAction('chi');
          setBubble(nextAi, `🍃 吃${mj.getTileName(tileId)}开门!`);
          round.turn = aiChi.targetIdx;
          round.phase = 'ai_think';
          round.aiTimer = 0.5;
          pushCloudSnapshot({ kind: 'chi' });
          return;
        }
      }

      const nxt = nextActiveSeat(seatIdx);
      if (nxt === -1) {
        finishRoundDraw();
        return;
      }
      round.turn = nxt;
      drawForSeat(nxt, false, false, { kind: 'discard', tileId, fromSeat: seatIdx });
    }

    function recordWinnerAndCheckEnd(seat, hand, melds, isSelfDraw, tingCount, extra = {}) {
      const fromSeatIdx = !isSelfDraw && round.lastDiscard ? round.lastDiscard.fromSeat : -1;
      const isDealerInvolved = seat.isDealer || (fromSeatIdx >= 0 && round.seats[fromSeatIdx].isDealer);
      const isHaidi = round.wall.length <= round.wallLimit + round.seats.length;
      const postWinBaoTile = (round.ruleset === 'liaoyang' && round.wall.length > 0)
        ? round.wall.pop()
        : -1;

      const isKongWin = Boolean(isSelfDraw && round.lastActionWasKong);
      const win = mj.analyzeWin(hand, melds, round.wildId, isSelfDraw, round.ruleset, tingCount, seat.dingque, {
        ...extra,
        discardedHun: seat.discardedHun,
        jiTiles: round.jiQiangTiles,
        jiQiangTiles: round.jiQiangTiles,
        isDealerInvolved,
        isWinnerDealer: seat.isDealer,
        isKongWin,
        isHaidi,
        postWinBaoTile
      });
      if (!win) return;

      if (seat.isHuman) audio.hu();
      else audio.lose();
      audio.announceAction(isKongWin ? 'gangkai' : (isSelfDraw ? 'zimo' : 'hu'));
      platform.vibrateLight();
      seat.won = true;

      // 坐庄流转：庄家胡连庄，闲家胡下家上庄
      nextDealerIdx = seat.isDealer ? round.dealerIdx : (round.dealerIdx + 1) % round.seats.length;

      // 全玩法真实零和积分结算（辽阳、贾家湾均为胡三家/输三家；辽阳额外叠加各输家亮出副露番）
      const cfg = mj.RULESETS[round.ruleset];
      const unitStake = (round.ruleset === 'jiajiawan' && win.baseCoins !== undefined)
        ? win.baseCoins
        : win.coins;
      const payers = round.seats.filter((s) => s.idx !== seat.idx && (!cfg.bloodBattle || !s.won));
      const activeOthers = payers.length > 0 ? payers : round.seats.filter((s) => s.idx !== seat.idx);

      let netWinCoins = 0;
      let settlementNote = '';
      const loserDetails = {};

      if (round.ruleset === 'liaoyang') {
        if (!isSelfDraw && fromSeatIdx >= 0 && match && match.players[fromSeatIdx]) {
          match.players[fromSeatIdx].chucks += 1;
        }
        activeOthers.forEach((p) => {
          let pFan = win.fan;
          const extraTags = [];
          if (!isSelfDraw && p.idx === fromSeatIdx) {
            pFan += 1;
            extraTags.push('点炮+1');
          }
          if (!seat.isDealer && p.isDealer) {
            pFan += 1;
            extraTags.push('庄+1');
          }
          const exposed = mj.calcLiaoyangExposedMeldFan(p.melds, round.jiQiangTiles);
          if (exposed.fan > 0) {
            pFan += exposed.fan;
            extraTags.push(...exposed.tags);
          }
          const { coins: pStake } = mj.calcLiaoyangFanCoins(pFan, isKongWin, win.baoCoins || 0);
          const paid = transferBeans(p, seat, pStake);
          netWinCoins += paid;
          loserDetails[p.idx] = { fan: pFan, pay: paid, tags: extraTags };
        });
        if (!isSelfDraw && fromSeatIdx >= 0) {
          const chucker = round.seats[fromSeatIdx];
          settlementNote = `${chucker.name}点炮(多1番) · 胡${activeOthers.length}家(含亮牌番) 共赢 +${netWinCoins}豆`;
        } else {
          settlementNote = `自摸胡${activeOthers.length}家(含各家亮牌番) · 共赢 +${netWinCoins}豆`;
        }
      } else if (round.ruleset === 'jiajiawan') {
        if (!isSelfDraw && fromSeatIdx >= 0 && match && match.players[fromSeatIdx]) {
          match.players[fromSeatIdx].chucks += 1;
        }
        activeOthers.forEach((p) => {
          const isChucker = !isSelfDraw && p.idx === fromSeatIdx;
          const pFan = win.fan + (isChucker ? 1 : 0);
          const extraTags = isChucker ? ['点炮+1'] : [];
          const { baseCoins: pStake } = mj.calcJiajiawanFanCoins(pFan, isKongWin);
          const paid = transferBeans(p, seat, pStake);
          netWinCoins += paid;
          loserDetails[p.idx] = { fan: pFan, pay: paid, tags: extraTags };
        });
        if (!isSelfDraw && fromSeatIdx >= 0) {
          const chucker = round.seats[fromSeatIdx];
          settlementNote = `${chucker.name}点炮(多1番) · 其余${activeOthers.length}家均输 共赢 +${netWinCoins}豆`;
        } else {
          settlementNote = `自摸 ${activeOthers.length}家各付${unitStake}豆 · 共赢 +${netWinCoins}豆`;
        }
      } else if (!isSelfDraw && fromSeatIdx >= 0) {
        const payer = round.seats[fromSeatIdx];
        if (match && match.players[payer.idx]) match.players[payer.idx].chucks += 1;
        netWinCoins = transferBeans(payer, seat, unitStake);
        loserDetails[payer.idx] = { fan: win.fan, pay: netWinCoins, tags: ['点炮'] };
        settlementNote = `${payer.name} 点炮赔付 · 本局胡牌 +${netWinCoins}豆`;
      } else {
        activeOthers.forEach((p) => {
          const paid = transferBeans(p, seat, unitStake);
          netWinCoins += paid;
          loserDetails[p.idx] = { fan: win.fan, pay: paid, tags: [] };
        });
        settlementNote = `自摸 ${activeOthers.length}家各付${unitStake}豆 · 共赢 +${netWinCoins}豆`;
      }

      if (match && match.players[seat.idx]) {
        match.players[seat.idx].wins += 1;
        if (isSelfDraw) match.players[seat.idx].selfDraws += 1;
      }
      if (seat.idx === 0 && !round.hotseat) {
        save.stars += 1;
        save.wins += 1;
        persist();
      }
      spawnBurst(W / 2, H / 2, '#fde047', 28);
      round.winners.push({
        seat,
        hand: mj.sortHand(hand, round.wildId, seat.dingque),
        melds: [...melds],
        ...win,
        coins: netWinCoins,
        settlementNote,
        loserDetails
      });

      const activeLeft = round.seats.filter((s) => !s.won).length;
      if (!cfg.bloodBattle || activeLeft <= 1) {
        if (!round.roundCounted && match) {
          match.completedRounds += 1;
          round.roundCounted = true;
        }
        round.winResult = round.winners[0];
        screen = 'round_end';
        pushCloudSnapshot({ kind: 'hu', winnerIdx: seat.idx, isSelfDraw, isKongWin });
      } else {
        setBubble(seat, `🎉 胡啦 ${win.fan}番!`);
        round.bannerText = `🎉 ${seat.name} 胡牌 (${win.fan}番 ${win.tags[0]})，余家血战继续！`;
        round.bannerTimer = 3.0;
        const nxt = nextActiveSeat(seat.idx);
        round.turn = nxt;
        drawForSeat(nxt, false, false, { kind: 'hu', winnerIdx: seat.idx, isSelfDraw, isKongWin });
      }
    }

    function executeHumanHu(isSelfDraw, extra = {}) {
      const me = round.seats[round.activeHumanSeat];
      const fullHand = isSelfDraw ? me.hand : [...me.hand, round.lastDiscard.tileId];
      if (!isSelfDraw && round.lastDiscard) {
        round.seats[round.lastDiscard.fromSeat].discards.pop();
        popLastDiscardFromHistory(round.lastDiscard.fromSeat, round.lastDiscard.tileId);
      }
      const baseHand = isSelfDraw ? me.hand.slice(0, -1) : me.hand;
      const tings = mj.getTingDetails(baseHand, me.melds, round.wildId, round.ruleset, me.dingque, {
        discardedHun: me.discardedHun,
        jiTiles: round.jiQiangTiles,
        jiQiangTiles: round.jiQiangTiles
      });
      recordWinnerAndCheckEnd(me, fullHand, me.melds, isSelfDraw, tings.length || 1, extra);
    }

    function executeHumanChi(chiOpt) {
      const me = round.seats[round.activeHumanSeat];
      const { tileId, fromSeat } = round.lastDiscard;
      round.seats[fromSeat].discards.pop();
      popLastDiscardFromHistory(fromSeat, tileId);
      chiOpt.use.forEach((u) => {
        const idx = me.hand.indexOf(u);
        if (idx >= 0) me.hand.splice(idx, 1);
      });
      me.justDrew = false;
      me.hand = mj.sortHand(me.hand, round.wildId, me.dingque);
      me.melds.push({ type: 'chi', tile: tileId, count: 3, tiles: [...chiOpt.tiles], concealed: false });
      if (audio.chi) audio.chi(); else audio.pong();
      audio.announceAction('chi');
      setBubble(me, `🍃 吃 ${mj.getTileName(tileId)}!`);
      round.turn = me.idx;
      round.phase = 'player_discard';
      round.selectedTileIdx = -1;
      pushCloudSnapshot({ kind: 'chi' });
    }

    function executeHumanPongOrKong(isKong) {
      const me = round.seats[round.activeHumanSeat];
      const { tileId, fromSeat } = round.lastDiscard;
      const discarder = round.seats[fromSeat];
      discarder.discards.pop();
      popLastDiscardFromHistory(fromSeat, tileId);
      const need = isKong ? 3 : 2;
      let removed = 0;
      me.hand = me.hand.filter((id) => {
        if (id === tileId && removed < need) {
          removed += 1;
          return false;
        }
        return true;
      });
      me.justDrew = false;
      me.hand = mj.sortHand(me.hand, round.wildId, me.dingque);
      const count = isKong ? 4 : 3;
      me.melds.push({
        type: isKong ? 'kong' : 'pong',
        tile: tileId,
        count,
        tiles: new Array(count).fill(tileId),
        concealed: false
      });
      if (isKong) {
        audio.kong();
        audio.announceAction('kong');
      } else {
        audio.pong();
        audio.announceAction('pong');
      }

      if (isKong) {
        const kongUnit = 8; // 明杠由点杠家赔付 8 豆
        const got = transferBeans(discarder, me, kongUnit);
        setBubble(me, `⚡ 明杠 +${got}豆!`);
        round.turn = me.idx;
        drawForSeat(me.idx, false, true, { kind: 'kong' });
      } else {
        setBubble(me, '✨ 碰！');
        round.turn = me.idx;
        round.phase = 'player_discard';
        round.selectedTileIdx = -1;
        pushCloudSnapshot({ kind: 'pong' });
      }
    }

    function executeSpecialKong(opt) {
      const me = round.seats[round.activeHumanSeat];
      const needDraw = opt.tiles.length >= 4;
      if (needDraw && round.wall.length <= round.wallLimit) {
        round.bannerText = '⚠️ 牌墙已达荒庄底线，无法补牌开杠';
        round.bannerTimer = 2.2;
        return;
      }
      opt.tiles.forEach((t) => {
        const idx = me.hand.indexOf(t);
        if (idx >= 0) me.hand.splice(idx, 1);
      });
      me.justDrew = false;
      me.hand = mj.sortHand(me.hand, round.wildId, me.dingque);
      const isAnKong = Boolean(opt.concealed);
      me.melds.push({
        type: opt.type,
        tile: opt.tiles[0],
        count: opt.tiles.length,
        tiles: [...opt.tiles],
        concealed: isAnKong
      });
      const perOpp = round.ruleset === 'jiajiawan' ? (isAnKong ? 8 : 4) : 6;
      let totalGot = 0;
      round.seats.forEach((s) => {
        if (s.idx !== me.idx && !s.won) totalGot += transferBeans(s, me, perOpp);
      });
      audio.kong();
      audio.announceAction(isAnKong ? 'angang' : 'kong');
      setBubble(me, `${opt.label} +${totalGot}分!`);
      round.bannerText = `⚡ ${me.name} 亮出 ${opt.label}（各家计${perOpp}分 · 共+${totalGot}分）${needDraw ? '并补牌' : '，请打出一张牌'}！`;
      round.bannerTimer = 3.2;
      // 4张旋风杠(东西南北)移除4张需补1张牌(14-4+1=11)；3张喜杠(中发白)移除3张已剩11张(3k+2)，绝不多补牌防相公！
      if (needDraw) {
        drawForSeat(me.idx, false, true, { kind: 'kong' });
      } else {
        round.turn = me.idx;
        round.phase = 'player_discard';
        round.selectedTileIdx = -1;
        pushCloudSnapshot({ kind: 'kong' });
      }
    }

    function getConcealedKongTiles(hand, wildId, dingqueSuit = null) {
      const counts = {};
      const res = [];
      for (const id of hand) {
        if (id === wildId) continue;
        if (dingqueSuit && mj.getSuit(id) === dingqueSuit) continue;
        counts[id] = (counts[id] || 0) + 1;
        if (counts[id] === 4) res.push(id);
      }
      return res;
    }

    function getAddKongTiles(hand, melds, wildId, dingqueSuit = null) {
      if (!Array.isArray(melds) || melds.length === 0) return [];
      const pongSet = new Set();
      for (const m of melds) {
        if (m.type === 'pong' && typeof m.tile === 'number') pongSet.add(m.tile);
      }
      if (pongSet.size === 0) return [];
      const res = [];
      for (const id of hand) {
        if (id === wildId) continue;
        if (dingqueSuit && mj.getSuit(id) === dingqueSuit) continue;
        if (pongSet.has(id) && !res.includes(id)) res.push(id);
      }
      return res;
    }

    function executeConcealedKong(tileId, seatIdx = -1) {
      const me = round.seats[seatIdx >= 0 ? seatIdx : round.activeHumanSeat];
      if (!me || round.wall.length <= round.wallLimit) return;
      if (me.hand.filter((id) => id === tileId).length < 4) return;
      me.hand = me.hand.filter((id) => id !== tileId);
      me.justDrew = false;
      me.hand = mj.sortHand(me.hand, round.wildId, me.dingque);
      me.melds.push({ type: 'kong', tile: tileId, count: 4, tiles: [tileId, tileId, tileId, tileId], concealed: true });
      const perOpp = 8; // 暗杠在场其余各家计 8 分
      let totalGot = 0;
      round.seats.forEach((s) => {
        if (s.idx !== me.idx && !s.won) totalGot += transferBeans(s, me, perOpp);
      });
      audio.kong();
      audio.announceAction('angang');
      // 暗杠不对其他玩家暴露牌面名称
      setBubble(me, `⚡ 暗杠 +${totalGot}分!`);
      round.turn = me.idx;
      drawForSeat(me.idx, false, true, { kind: 'angang' });
    }

    function executeAddKong(tileId, seatIdx = -1) {
      const me = round.seats[seatIdx >= 0 ? seatIdx : round.activeHumanSeat];
      if (!me || round.wall.length <= round.wallLimit) return;
      const handIdx = me.hand.indexOf(tileId);
      const meld = me.melds.find((m) => m.type === 'pong' && m.tile === tileId);
      if (handIdx < 0 || !meld) return;
      me.hand.splice(handIdx, 1);
      me.justDrew = false;
      me.hand = mj.sortHand(me.hand, round.wildId, me.dingque);
      meld.type = 'kong';
      meld.count = 4;
      meld.tiles = [tileId, tileId, tileId, tileId];
      meld.concealed = false;
      meld.isAddKong = true;
      const activeOppCount = round.seats.filter((s) => s.idx !== me.idx && !s.won).length;
      const perOpp = activeOppCount <= 1 ? 8 : 4; // 补杠（明杠）1底分
      let totalGot = 0;
      round.seats.forEach((s) => {
        if (s.idx !== me.idx && !s.won) totalGot += transferBeans(s, me, perOpp);
      });
      audio.kong();
      audio.announceAction('bugang');
      setBubble(me, `⚡ 补杠${mj.getTileName(tileId)} +${totalGot}分!`);
      round.turn = me.idx;
      drawForSeat(me.idx, false, true, { kind: 'bugang' });
    }

    function finishRoundDraw() {
      // 黄庄：庄家连庄，零和结算不凭空增减豆
      if (round) {
        nextDealerIdx = round.dealerIdx;
        if (!round.roundCounted && match) {
          match.completedRounds += 1;
          round.roundCounted = true;
        }
      }
      if (round.winners.length > 0) {
        round.winResult = round.winners[0];
      } else {
        audio.drawRound();
        round.winResult = {
          isDraw: true,
          coins: 0,
          drawReason: round.ruleset === 'liaoyang'
            ? `剩余 ${round.wall.length} 张触发黄庄（底线 ${round.wallLimit} 张），庄家连庄！`
            : '牌墙摸空，和气荒庄（本局各家豆数不变）！'
        };
      }
      screen = 'round_end';
      pushCloudSnapshot({ kind: 'draw_round' });
    }

    // ==================== 主更新循环（含 AI 与 托管） ====================
    function update(dt) {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 180 * dt;
        p.life -= dt;
        if (p.life <= 0) particles.splice(i, 1);
      }
      for (let i = floatTexts.length - 1; i >= 0; i--) {
        floatTexts[i].y -= 26 * dt;
        floatTexts[i].life -= dt;
        if (floatTexts[i].life <= 0) floatTexts.splice(i, 1);
      }

      // 抛物线飞行互动道具（玫瑰/鸡蛋/番茄/比心）动画更新
      for (let i = flyingProps.length - 1; i >= 0; i--) {
        const fp = flyingProps[i];
        fp.t += dt;
        fp.trailAcc += dt;
        const prop = THROW_PROPS.find((p) => p.id === fp.propId) || THROW_PROPS[0];
        const fromPos = getSeatAvatarPos(fp.fromSeat);
        const toPos = getSeatAvatarPos(fp.toSeat);
        const u = Math.min(1, fp.t / fp.dur);
        const cx = (fromPos.x + toPos.x) * 0.5;
        const cy = Math.min(fromPos.y, toPos.y) - (fp.arcLift || 108);
        const targetX = toPos.x + (fp.scatterX || 0);
        const targetY = toPos.y + (fp.scatterY || 0);
        const px = (1 - u) * (1 - u) * fromPos.x + 2 * (1 - u) * u * cx + u * u * targetX;
        const py = (1 - u) * (1 - u) * fromPos.y + 2 * (1 - u) * u * cy + u * u * targetY;
        if (fp.trailAcc >= 0.032) {
          fp.trailAcc = 0;
          particles.push({
            x: px + (Math.random() - 0.5) * 6,
            y: py + (Math.random() - 0.5) * 6,
            vx: (Math.random() - 0.5) * 28,
            vy: (Math.random() - 0.5) * 28,
            r: 2.4 + Math.random() * 1.8,
            color: prop.colors[Math.floor(Math.random() * prop.colors.length)],
            life: 0.28,
            maxLife: 0.28
          });
        }
        if (fp.t >= fp.dur) {
          flyingProps.splice(i, 1);
          if (typeof audio.propHit === 'function') audio.propHit(fp.propId);
          else audio.emote();
          // 在目标头像处触发击中爆裂/绽放动画（绝不显示在发送者自己这里）
          prop.colors.forEach((col) => spawnBurst(targetX, targetY, col, 7));
          propImpacts.push({
            seatIdx: fp.toSeat,
            propId: fp.propId,
            combo: fp.combo || 1,
            scatterX: (fp.scatterX || 0) * 0.5,
            scatterY: (fp.scatterY || 0) * 0.5,
            t: 0,
            dur: 1.45
          });
          if (propImpacts.length > 12) propImpacts.shift();
          if (fp.triggerAiReply && round && round.seats[fp.toSeat] && !round.seats[fp.toSeat].isHuman) {
            setBubble(round.seats[fp.toSeat], fp.combo >= 3 ? `别连砸啦! ×${fp.combo} 😵` : prop.reply);
          }
        }
      }

      if (propCombo.timer > 0) {
        propCombo.timer = Math.max(0, propCombo.timer - dt);
        if (propCombo.timer === 0) propCombo.count = 0;
      }

      // 周期性同步云端在线心跳 + 检查好友申请与实时局内邀请弹窗
      socialPollTimer -= dt;
      if (socialPollTimer <= 0) {
        socialPollTimer = 8.0;
        refreshSocialData();
      }

      for (let i = propImpacts.length - 1; i >= 0; i--) {
        propImpacts[i].t += dt;
        if (propImpacts[i].t >= propImpacts[i].dur) propImpacts.splice(i, 1);
      }

      if (inviteRoom && inviteRoom.toastTimer > 0) {
        inviteRoom.toastTimer = Math.max(0, inviteRoom.toastTimer - dt);
      }

      if (screen !== 'playing' || !round) return;

      if (round.bannerTimer > 0) round.bannerTimer = Math.max(0, round.bannerTimer - dt);
      for (const s of round.seats) {
        if (s.bubbleTimer > 0) s.bubbleTimer = Math.max(0, s.bubbleTimer - dt);
      }

      // 云联机访客不本地跑 AI 与托管逻辑，由房主权威驱动并下发状态
      if (guestPendingAction) {
        guestPendingTimer -= dt;
        if (guestPendingTimer <= 0) guestPendingAction = false;
      }
      if (isCloudGuest()) return;

      // 托管自动操作
      if (round.autoPlay && !round.seats[0].won) {
        if (round.phase === 'dingque') {
          confirmHumanDingque(mj.pickRecommendedDingque(round.seats[0].hand));
          return;
        }
        if (round.phase === 'player_discard' || round.phase === 'claim_prompt') {
          round.autoTimer -= dt;
          if (round.autoTimer <= 0) {
            const me = round.seats[0];
            if (round.phase === 'player_discard') {
              if (mj.canHu(me.hand, round.wildId, me.dingque, { rulesetId: round.ruleset, melds: me.melds, discardedHun: me.discardedHun, isSelfDraw: true })) {
                executeHumanHu(true);
                return;
              }
              const spKongs = mj.getSpecialKongOptions(me.hand, round.ruleset, {
                isOpeningTurn: (me.discards || []).length === 0,
                wildId: round.wildId
              }).filter((opt) => opt.tiles.length < 4 || round.wall.length > round.wallLimit);
              if (spKongs.length > 0) {
                executeSpecialKong(spKongs[0]);
                return;
              }
              if (round.wall.length > round.wallLimit) {
                const addKongs = getAddKongTiles(me.hand, me.melds, round.wildId, me.dingque);
                if (addKongs.length > 0) {
                  executeAddKong(addKongs[0]);
                  return;
                }
                const kongTiles = getConcealedKongTiles(me.hand, round.wildId, me.dingque);
                if (kongTiles.length > 0) {
                  executeConcealedKong(kongTiles[0]);
                  return;
                }
              }
              const dId = mj.chooseAIDiscard(me.hand, me.melds, round.wildId, round.ruleset, me.dingque);
              const idx = me.hand.indexOf(dId);
              discardTile(0, idx >= 0 ? idx : me.hand.length - 1);
              return;
            } else if (round.phase === 'claim_prompt') {
              if (round.claimOptions.canHu) executeHumanHu(false);
              else if (round.claimOptions.canKong) executeHumanPongOrKong(true);
              else if (round.claimOptions.canPong) executeHumanPongOrKong(false);
              else if (round.claimOptions.chiOptions && round.claimOptions.chiOptions.length > 0 && !mj.hasOpenDoor(me.melds)) {
                executeHumanChi(round.claimOptions.chiOptions[0]);
              } else {
                const nxt = nextActiveSeat(round.lastDiscard.fromSeat);
                round.turn = nxt;
                drawForSeat(nxt);
              }
              return;
            }
          }
        }
      }

      // AI 回合（支持自摸胡、补杠、暗杠与智能打牌）
      if (round.phase === 'ai_think') {
        round.aiTimer -= dt;
        if (round.aiTimer <= 0) {
          const ai = round.seats[round.turn];
          if (mj.canHu(ai.hand, round.wildId, ai.dingque, { rulesetId: round.ruleset, melds: ai.melds, discardedHun: ai.discardedHun, isSelfDraw: true })) {
            recordWinnerAndCheckEnd(ai, ai.hand, ai.melds, true, 2);
            return;
          }
          if (round.wall.length > round.wallLimit) {
            const aiAddKongs = getAddKongTiles(ai.hand, ai.melds, round.wildId, ai.dingque);
            if (aiAddKongs.length > 0) {
              executeAddKong(aiAddKongs[0], ai.idx);
              return;
            }
            const aiConcealedKongs = getConcealedKongTiles(ai.hand, round.wildId, ai.dingque);
            if (aiConcealedKongs.length > 0) {
              executeConcealedKong(aiConcealedKongs[0], ai.idx);
              return;
            }
          }
          const dId = mj.chooseAIDiscard(ai.hand, ai.melds, round.wildId, round.ruleset, ai.dingque);
          const idx = ai.hand.indexOf(dId);
          discardTile(ai.idx, idx >= 0 ? idx : 0);
        }
      }
    }

    // ==================== 渲染 ====================
    function renderAll() {
      buttons = [];
      wxLoginRect = null;
      const skin = render.drawTableBg(ctx, W, H, save.skin);

      if (screen === 'menu') {
        drawMenu(skin);
      } else if (screen === 'duo_lobby') {
        drawDuoLobby(skin);
      } else {
        drawGameTable(skin);
        if (round && round.phase === 'dingque') drawDingqueOverlay();
        if (round && round.hotseat && round.handoffTarget >= 0 && screen === 'playing') drawHandoffOverlay();
        if (screen === 'round_end') drawRoundEndModal(skin);
        if (screen === 'match_end') drawMatchEndModal();
      }

      if (incomingGameInvite && !showFriendsModal && !showRulesModal) {
        drawIncomingInviteBanner();
      }

      if (showRulesModal) {
        wxLoginRect = null;
        drawRulesModal();
      }
      if (showFriendsModal) {
        wxLoginRect = null;
        drawFriendsModal();
      }

      // 同步微信原生透明授权按钮（仅当「微信登录」按钮当前可见且未登录时显示，离开页面自动销毁绝不挡点击）
      if (typeof platform.syncWxLoginButton === 'function') {
        platform.syncWxLoginButton(wxLoginRect, handleWxLoginSuccess);
      }

      for (const p of particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (screen === 'playing' && round) {
        drawPropEffects();
      }
    }

    function drawPropEffects() {
      // 1. 抛物线飞行中的道具
      for (const fp of flyingProps) {
        const prop = THROW_PROPS.find((p) => p.id === fp.propId) || THROW_PROPS[0];
        const fromPos = getSeatAvatarPos(fp.fromSeat);
        const toPos = getSeatAvatarPos(fp.toSeat);
        const u = Math.min(1, fp.t / fp.dur);
        const cx = (fromPos.x + toPos.x) * 0.5;
        const cy = Math.min(fromPos.y, toPos.y) - (fp.arcLift || 108);
        const targetX = toPos.x + (fp.scatterX || 0);
        const targetY = toPos.y + (fp.scatterY || 0);
        const px = (1 - u) * (1 - u) * fromPos.x + 2 * (1 - u) * u * cx + u * u * targetX;
        const py = (1 - u) * (1 - u) * fromPos.y + 2 * (1 - u) * u * cy + u * u * targetY;
        const scale = 1.0 + 0.45 * Math.sin(Math.PI * u);

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(u * Math.PI * 3.5);
        ctx.shadowColor = prop.colors[0];
        ctx.shadowBlur = 14;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `${Math.round(28 * scale)}px sans-serif`;
        ctx.fillText(prop.icon, 0, 0);
        ctx.restore();
      }

      // 2. 命中目标头像的专属特效（鸡蛋蛋液飞溅 / 番茄红汁飞溅 / 玫瑰花瓣绽放 / 比心光环）
      for (const imp of propImpacts) {
        const prop = THROW_PROPS.find((p) => p.id === imp.propId) || THROW_PROPS[0];
        const pos = getSeatAvatarPos(imp.seatIdx);
        const u = Math.min(1, imp.t / imp.dur);
        const fade = u < 0.72 ? 1.0 : Math.max(0, (1.0 - u) / 0.28);
        const shake = u < 0.18 ? Math.sin(u * 95) * 4.5 : 0;
        const tx = pos.x + shake;
        const ty = pos.y;

        ctx.save();
        ctx.globalAlpha = fade;

        if (imp.propId === 'egg') {
          // 蛋清溅射 + 金黄蛋黄顺着头像缓慢滑落
          const drip = Math.min(14, u * 18);
          const popScale = Math.min(1.0, u / 0.12);
          ctx.translate(tx, ty + drip);
          ctx.scale(popScale, popScale);
          ctx.fillStyle = 'rgba(255, 253, 240, 0.92)';
          ctx.beginPath();
          ctx.ellipse(0, 2, 24, 17, 0.15, 0, Math.PI * 2);
          ctx.ellipse(-15, -6, 10, 7, -0.4, 0, Math.PI * 2);
          ctx.ellipse(16, 6, 9, 11, 0.3, 0, Math.PI * 2);
          ctx.ellipse(-8, 15, 7, 10, 0, 0, Math.PI * 2);
          ctx.fill();
          // 金黄蛋黄
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath();
          ctx.arc(0, 1, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.arc(-1, 0, 7.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(-3.5, -2.5, 2.2, 0, Math.PI * 2);
          ctx.fill();
        } else if (imp.propId === 'tomato') {
          // 番茄红汁星形飞溅 + 滴落感
          const drip = Math.min(12, u * 16);
          const popScale = Math.min(1.0, u / 0.12);
          ctx.translate(tx, ty + drip);
          ctx.scale(popScale, popScale);
          ctx.fillStyle = 'rgba(220, 38, 38, 0.9)';
          for (let k = 0; k < 7; k++) {
            const ang = (k * Math.PI * 2) / 7;
            ctx.beginPath();
            ctx.ellipse(Math.cos(ang) * 14, Math.sin(ang) * 11, 9, 6, ang, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.beginPath();
          ctx.arc(0, 0, 15, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fca5a5';
          ctx.beginPath();
          ctx.arc(-4, -4, 3.2, 0, Math.PI * 2);
          ctx.fill();
        } else if (imp.propId === 'rose') {
          // 玫瑰盛放光环 + 环绕花瓣
          const ringR = 18 + u * 28;
          ctx.strokeStyle = '#fb7185';
          ctx.lineWidth = 2.5 * (1 - u * 0.6);
          ctx.beginPath();
          ctx.arc(tx, ty, ringR, 0, Math.PI * 2);
          ctx.stroke();

          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const roseSize = Math.round(28 + 10 * Math.sin(Math.min(1, u * 3) * Math.PI * 0.5));
          ctx.font = `${roseSize}px sans-serif`;
          ctx.fillText('🌹', tx, ty - u * 10);

          for (let k = 0; k < 6; k++) {
            const a = u * 3.2 + (k * Math.PI * 2) / 6;
            const rr = 22 + u * 18;
            ctx.fillStyle = k % 2 === 0 ? '#fb7185' : '#fda4af';
            ctx.beginPath();
            ctx.ellipse(tx + Math.cos(a) * rr, ty + Math.sin(a) * rr * 0.72, 4.5, 2.5, a, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          // 比心脉冲光环 + 上升飘浮爱心
          const ringR = 16 + u * 30;
          ctx.strokeStyle = '#f472b6';
          ctx.lineWidth = 2.5 * (1 - u * 0.6);
          ctx.beginPath();
          ctx.arc(tx, ty, ringR, 0, Math.PI * 2);
          ctx.stroke();

          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (let k = 0; k < 4; k++) {
            const ox = (k - 1.5) * 14;
            const oy = -6 - u * 32 - (k % 2) * 8;
            ctx.font = `${15 + (k % 2) * 4}px sans-serif`;
            ctx.fillText(k % 2 === 0 ? '💖' : '❤️', tx + ox, ty + oy);
          }
        }

        // 目标上方飘起短促命中文字（连击时高亮显示 ×N连击!）
        ctx.restore();
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const hitLabel = imp.combo && imp.combo >= 2 ? `${prop.hitTag} ×${imp.combo}连击!` : prop.hitTag;
        ctx.font = imp.combo && imp.combo >= 2 ? '900 13.5px sans-serif' : '800 12px sans-serif';
        ctx.fillStyle = '#0f172a';
        ctx.fillText(hitLabel, pos.x + (imp.scatterX || 0) + 1, pos.y - 26 - u * 16 + 1);
        ctx.fillStyle = imp.combo && imp.combo >= 2 ? '#fde047' : prop.colors[0];
        ctx.fillText(hitLabel, pos.x + (imp.scatterX || 0), pos.y - 26 - u * 16);
        ctx.restore();
      }
    }

    function drawIncomingInviteBanner() {
      const inv = incomingGameInvite;
      if (!inv) return;
      const bw = 510;
      const bh = 50;
      const bx = (W - bw) / 2;
      const by = 14;
      render.fillRR(ctx, bx, by, bw, bh, 15, 'rgba(15, 23, 42, 0.96)', '#34d399', 2);
      buttons.push({ x: bx, y: by, w: bw, h: bh, onTap: () => {} });

      drawCircularAvatar(bx + 26, by + bh / 2, 16, inv.fromAvatar, inv.fromAvatarUrl);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const ruleName = (mj.RULESETS[inv.ruleset] && mj.RULESETS[inv.ruleset].name) || '麻将';
      ctx.fillStyle = '#fde68a';
      ctx.font = '800 12.5px sans-serif';
      ctx.fillText(`📨 好友 ${inv.fromName} 邀你进桌！`, bx + 50, by + 17);
      ctx.fillStyle = '#bae6fd';
      ctx.font = '600 11px sans-serif';
      ctx.fillText(`${inv.mode === 'quad' ? '四人桌' : '1v1'} · ${ruleName} · 房号 #${inv.roomCode}`, bx + 50, by + 35);

      const accX = bx + bw - 140;
      render.fillRR(ctx, accX, by + 10, 76, 30, 10, '#10b981', '#a7f3d0', 1.2);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0f172a';
      ctx.font = '800 12px sans-serif';
      ctx.fillText('✅ 进桌', accX + 38, by + 25.5);
      buttons.push({
        x: accX,
        y: by + 10,
        w: 76,
        h: 30,
        onTap: () => {
          audio.join();
          if (cloud && typeof cloud.markInviteHandled === 'function') cloud.markInviteHandled(inv.id);
          incomingGameInvite = null;
          openRoomLobby({
            mode: inv.mode || 'quad',
            code: inv.roomCode,
            docId: inv.roomDocId || '',
            ruleset: inv.ruleset,
            rounds: inv.rounds,
            isHost: false,
            friendProfile: { name: inv.fromName, avatar: inv.fromAvatar },
            toast: `🎉 正在加入好友 ${inv.fromName} 的房间 #${inv.roomCode}...`
          });
        }
      });

      const ignX = bx + bw - 56;
      render.fillRR(ctx, ignX, by + 10, 44, 30, 10, 'rgba(71, 85, 105, 0.9)');
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 11px sans-serif';
      ctx.fillText('忽略', ignX + 22, by + 25.5);
      buttons.push({
        x: ignX,
        y: by + 10,
        w: 44,
        h: 30,
        onTap: () => {
          audio.button();
          if (cloud && typeof cloud.markInviteHandled === 'function') cloud.markInviteHandled(inv.id);
          incomingGameInvite = null;
        }
      });
    }

    function drawMenu(skin) {
      // 左上角标题 + 积分紧凑条（x=20..308，彻底避开中央 5 张展示牌 x=318..642）
      render.fillRR(ctx, 20, 12, 150, 36, 12, 'rgba(15, 23, 42, 0.84)', 'rgba(253, 224, 71, 0.38)', 1.3);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde68a';
      ctx.font = '800 15.5px sans-serif';
      ctx.fillText('🀄 饭饭碰碰屋', 95, 30.5);

      render.fillRR(ctx, 176, 12, 132, 36, 12, 'rgba(15, 23, 42, 0.74)', 'rgba(255,255,255,0.16)', 1);
      ctx.fillStyle = '#fcd34d';
      ctx.font = '700 11px sans-serif';
      ctx.fillText(`🏅${save.beans}  🏆${save.wins}`, 242, 30.5);

      // 标题正下方：玩家个人名片（支持游客免登录试玩 + ✏️随时改昵称 + 一键微信登录）
      const profX = 20;
      const profY = 54;
      const profW = 288;
      const profH = 48;
      render.fillRR(
        ctx,
        profX,
        profY,
        profW,
        profH,
        13,
        'rgba(15, 23, 42, 0.84)',
        save.profile.wxLoggedIn ? 'rgba(52, 211, 153, 0.55)' : 'rgba(255, 255, 255, 0.2)',
        1.2
      );
      drawCircularAvatar(profX + 24, profY + profH / 2, 16, save.profile.avatar, save.profile.avatarUrl);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 12.5px sans-serif';
      const dispName = String(save.profile.name || '游客').slice(0, 7);
      ctx.fillText(dispName, profX + 46, profY + 17);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 10px sans-serif';
      ctx.fillText(`ID:${save.profile.shortId} · ${save.profile.wxLoggedIn ? '微信已登' : '游客试玩'}`, profX + 46, profY + 34);

      // 改昵称按钮
      const editBtnX = profX + 164;
      const editBtnY = profY + 10;
      render.fillRR(ctx, editBtnX, editBtnY, 48, 28, 8, 'rgba(51, 65, 85, 0.92)', 'rgba(255,255,255,0.2)', 1);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 10.5px sans-serif';
      ctx.fillText('✏️改名', editBtnX + 24, editBtnY + 14.5);
      buttons.push({ x: editBtnX, y: editBtnY, w: 48, h: 28, onTap: promptEditNickname });

      // 微信登录按钮（未登录时可点击；微信端自动叠加官方 wx.createUserInfoButton）
      const wxBtnX = profX + 216;
      const wxBtnY = profY + 10;
      const wxBtnW = 66;
      if (save.profile.wxLoggedIn) {
        render.fillRR(ctx, wxBtnX, wxBtnY, wxBtnW, 28, 8, 'rgba(16, 185, 129, 0.24)', '#34d399', 1);
        ctx.fillStyle = '#6ee7b7';
        ctx.font = '700 10.5px sans-serif';
        ctx.fillText('✅微信', wxBtnX + wxBtnW / 2, wxBtnY + 14.5);
      } else {
        render.fillRR(ctx, wxBtnX, wxBtnY, wxBtnW, 28, 8, '#07c160', '#bbf7d0', 1.1);
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 10.5px sans-serif';
        ctx.fillText('微信登录', wxBtnX + wxBtnW / 2, wxBtnY + 14.5);
        wxLoginRect = { x: wxBtnX, y: wxBtnY, w: wxBtnW, h: 28 };
        buttons.push({ x: wxBtnX, y: wxBtnY, w: wxBtnW, h: 28, onTap: triggerBrowserOrFallbackWxLogin });
      }

      // 右侧功能按钮区（微信端自动下移至胶囊下方安全区，彻底避开胶囊与标题/展示牌）
      const rightBtnY = hasCapsule ? capsuleSafeTopY : 16;
      const rulesBtnW = 86;
      const rulesBtnX = W - 20 - rulesBtnW;
      render.fillRR(ctx, rulesBtnX, rightBtnY, rulesBtnW, 34, 12, '#38bdf8', '#bae6fd', 1.2);
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('📖 规则说明', rulesBtnX + rulesBtnW / 2, rightBtnY + 17.5);
      buttons.push({
        x: rulesBtnX,
        y: rightBtnY,
        w: rulesBtnW,
        h: 34,
        onTap: () => { audio.button(); showRulesModal = true; rulesTab = save.ruleset; }
      });

      const soundBtnW = 36;
      const soundBtnX = rulesBtnX - soundBtnW - 6;
      render.fillRR(ctx, soundBtnX, rightBtnY, soundBtnW, 34, 12, save.muted ? 'rgba(71, 85, 105, 0.85)' : 'rgba(16, 185, 129, 0.85)', 'rgba(255,255,255,0.28)', 1.2);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 14px sans-serif';
      ctx.fillText(save.muted ? '🔇' : '🔊', soundBtnX + soundBtnW / 2, rightBtnY + 17.5);
      buttons.push({ x: soundBtnX, y: rightBtnY, w: soundBtnW, h: 34, onTap: toggleSound });

      // 播报音色一键切换（甜美普通话 / 东北话）
      const vInfo = typeof audio.getVoiceStyleInfo === 'function' ? audio.getVoiceStyleInfo() : { shortName: '普通话' };
      const voiceBtnW = 86;
      const voiceBtnX = soundBtnX - voiceBtnW - 6;
      render.fillRR(ctx, voiceBtnX, rightBtnY, voiceBtnW, 34, 12, 'rgba(245, 158, 11, 0.25)', '#fbbf24', 1.2);
      ctx.fillStyle = '#fde68a';
      ctx.font = '700 11.5px sans-serif';
      ctx.fillText(`🎙️${vInfo.shortName || '普通话'}`, voiceBtnX + voiceBtnW / 2, rightBtnY + 17.5);
      buttons.push({ x: voiceBtnX, y: rightBtnY, w: voiceBtnW, h: 34, onTap: cycleVoiceStyle });

      // 游戏内好友 / 微信好友 / 加好友入口（带未读申请红点！）
      const friendsBtnW = 148;
      const friendsBtnX = W - 20 - friendsBtnW;
      const friendsBtnY = rightBtnY + 42;
      render.fillRR(ctx, friendsBtnX, friendsBtnY, friendsBtnW, 32, 11, 'rgba(16, 185, 129, 0.28)', '#34d399', 1.2);
      ctx.fillStyle = '#a7f3d0';
      ctx.font = '700 11.5px sans-serif';
      ctx.textAlign = 'center';
      const reqBadge = friendRequests.length > 0 ? ` · ${friendRequests.length}申请` : ` (${save.friends.length})`;
      ctx.fillText(`👥 好友${reqBadge}`, friendsBtnX + friendsBtnW / 2, friendsBtnY + 16.5);
      if (friendRequests.length > 0) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(friendsBtnX + friendsBtnW - 6, friendsBtnY + 6, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      buttons.push({
        x: friendsBtnX,
        y: friendsBtnY,
        w: friendsBtnW,
        h: 32,
        onTap: () => openInGameInvitePanel(friendRequests.length > 0 ? 'add' : 'game')
      });

      // 展示写实 3D 万/一筒大饼/锦羽幺鸡/雕花八条/發 5张招牌麻将
      [0, 9, 18, 25, 32].forEach((tid, idx) => {
        render.drawTile(ctx, tid, W / 2 - 162 + idx * 67, 60, 56, 78, {
          lipColor: skin.tileLip
        });
      });

      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 22px sans-serif';
      ctx.fillText('选择地方玩法 · 轻松搓一局', W / 2, 158);

      // 4大地方玩法选择卡片（单排4列自适应）
      const ruleKeys = ['shenyang', 'liaoyang', 'jiajiawan', 'sichuan'];
      const rCardW = 216;
      const rGap = 12;
      const rStartX = (W - (rCardW * 4 + rGap * 3)) / 2;

      ruleKeys.forEach((rk, i) => {
        const cfg = mj.RULESETS[rk];
        const cx = rStartX + i * (rCardW + rGap);
        const cy = 176;
        const selected = save.ruleset === rk;
        render.fillRR(
          ctx,
          cx,
          cy,
          rCardW,
          106,
          15,
          selected ? 'rgba(30, 41, 59, 0.94)' : 'rgba(15, 23, 42, 0.72)',
          selected ? '#fde047' : 'rgba(255,255,255,0.2)',
          selected ? 2.4 : 1.2
        );
        ctx.textAlign = 'left';
        ctx.fillStyle = selected ? '#fde047' : '#f8fafc';
        ctx.font = '800 15px sans-serif';
        ctx.fillText(`${selected ? '✅ ' : ''}${cfg.name}`, cx + 12, cy + 22);

        ctx.fillStyle = '#7dd3fc';
        ctx.font = '700 10.5px sans-serif';
        ctx.fillText(cfg.tag, cx + 12, cy + 42);

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '500 10.5px sans-serif';
        const line1 = cfg.desc.slice(0, 18);
        const line2 = cfg.desc.slice(18, 36);
        const line3 = cfg.desc.slice(36, 54);
        ctx.fillText(line1, cx + 12, cy + 62);
        ctx.fillText(line2, cx + 12, cy + 78);
        if (line3) ctx.fillText(line3, cx + 12, cy + 94);

        buttons.push({
          x: cx,
          y: cy,
          w: rCardW,
          h: 106,
          onTap: () => {
            save.ruleset = rk;
            audio.tileTap();
            persist();
          }
        });
      });

      // 固定开局局数选择栏
      const roundBarY = 296;
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 13px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('🎯 房间局数：', W / 2 - 148, roundBarY + 16);

      const roundLabels = { 1: '1局 (速战)', 4: '4局 (一圈)', 8: '8局 (畅玩)', 12: '12局 (尽兴)' };
      ROUND_OPTIONS.forEach((rc, idx) => {
        const bx = W / 2 - 138 + idx * 102;
        const active = save.matchRounds === rc;
        render.fillRR(ctx, bx, roundBarY, 94, 32, 11, active ? '#38bdf8' : 'rgba(15, 23, 42, 0.76)', active ? '#ffffff' : 'rgba(255,255,255,0.22)', 1.3);
        ctx.fillStyle = active ? '#0f172a' : '#f8fafc';
        ctx.font = '700 11.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(roundLabels[rc], bx + 47, roundBarY + 16.5);
        buttons.push({
          x: bx,
          y: roundBarY,
          w: 94,
          h: 32,
          onTap: () => {
            save.matchRounds = rc;
            audio.tileTap();
            persist();
          }
        });
      });

      // 2个开局模式按钮（2人与4人均支持微信好友开房联机！）
      const modes = [
        { id: 'duo', label: `💞 1v1 好友房 (${save.matchRounds}局)`, col: '#ec4899', x: W / 2 - 246, w: 230 },
        { id: 'quad', label: `🏠 四人好友房 (${save.matchRounds}局)`, col: '#f59e0b', x: W / 2 + 16, w: 230 }
      ];
      modes.forEach((m) => {
        render.fillRR(ctx, m.x, 342, m.w, 50, 20, m.col, '#ffffff', 1.6);
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 14.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(m.label, m.x + m.w / 2, 367.5);
        buttons.push({
          x: m.x,
          y: 342,
          w: m.w,
          h: 50,
          onTap: () => {
            audio.button();
            openRoomLobby({ mode: m.id });
          }
        });
      });

      // 桌面皮肤切换
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🏡 包厢主题：', W / 2 - 205, 424);

      render.TABLE_SKINS.forEach((sk, idx) => {
        const bx = W / 2 - 130 + idx * 126;
        const active = save.skin === sk.id;
        render.fillRR(ctx, bx, 408, 116, 32, 12, active ? '#fde047' : 'rgba(15, 23, 42, 0.72)', active ? '#ffffff' : 'rgba(255,255,255,0.2)', 1.4);
        ctx.fillStyle = active ? '#0f172a' : '#f8fafc';
        ctx.font = '700 12px sans-serif';
        ctx.fillText(sk.name, bx + 58, 424.5);
        buttons.push({
          x: bx,
          y: 408,
          w: 116,
          h: 32,
          onTap: () => { save.skin = sk.id; audio.tileTap(); persist(); }
        });
      });

      // 背景音乐选择栏
      const bgmTracks = (audio && audio.BGM_TRACKS) || [];
      if (bgmTracks.length > 0) {
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '600 13px sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText('🎵 背景音乐：', W / 2 - 208, 470);

        bgmTracks.forEach((tr, idx) => {
          const bx = W / 2 - 198 + idx * 114;
          const active = save.bgm === tr.id;
          render.fillRR(ctx, bx, 454, 106, 32, 12, active ? '#34d399' : 'rgba(15, 23, 42, 0.72)', active ? '#ffffff' : 'rgba(255,255,255,0.2)', 1.4);
          ctx.textAlign = 'center';
          ctx.fillStyle = active ? '#0f172a' : '#f8fafc';
          ctx.font = '700 11.5px sans-serif';
          ctx.fillText(tr.name, bx + 53, 470.5);
          buttons.push({
            x: bx,
            y: 454,
            w: 106,
            h: 32,
            onTap: () => {
              save.bgm = tr.id;
              if (typeof audio.setBgm === 'function') audio.setBgm(tr.id);
              if (tr.id !== 'off' && typeof audio.unlockAndStartBgm === 'function') {
                audio.unlockAndStartBgm();
              }
              audio.tileTap();
              persist();
            }
          });
        });
      }

      // 微信小游戏合规底部栏：《健康游戏忠告》+ 《饭饭碰碰屋》纯休闲积分声明
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
      ctx.font = '500 10px sans-serif';
      ctx.fillText(
        '健康游戏忠告：抵制不良游戏，拒绝盗版游戏。适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。｜《饭饭碰碰屋》纯积分休闲娱乐',
        W / 2,
        516
      );
    }

    function drawDuoLobby() {
      if (!inviteRoom) openRoomLobby({ mode: 'duo' });
      const cfg = mj.RULESETS[save.ruleset];
      const isQuad = inviteRoom.mode === 'quad';
      const seatCount = isQuad ? 4 : 2;
      const joinedCount = inviteRoom.seats.filter(Boolean).length;

      // 左上角：返回大厅 + 音效开关 + 云联机状态徽章（始终避开微信右上角胶囊）
      render.fillRR(ctx, 18, 16, 92, 34, 12, 'rgba(15, 23, 42, 0.84)', 'rgba(255,255,255,0.28)', 1.2);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('← 返回大厅', 64, 33.5);
      buttons.push({
        x: 18,
        y: 16,
        w: 92,
        h: 34,
        onTap: () => {
          audio.button();
          if (cloud) cloud.closeWatcher();
          screen = 'menu';
        }
      });

      render.fillRR(ctx, 118, 16, 38, 34, 12, save.muted ? 'rgba(71, 85, 105, 0.85)' : 'rgba(16, 185, 129, 0.85)', 'rgba(255,255,255,0.28)', 1.2);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 14px sans-serif';
      ctx.fillText(save.muted ? '🔇' : '🔊', 137, 33.5);
      buttons.push({ x: 118, y: 16, w: 38, h: 34, onTap: toggleSound });

      // 紧凑背景音乐切换按钮
      const bgmInfo = typeof audio.getBgmTrackInfo === 'function' ? audio.getBgmTrackInfo() : { id: save.bgm, name: '🎵' };
      const bgmActive = bgmInfo.id !== 'off' && !save.muted;
      render.fillRR(ctx, 162, 16, 98, 34, 12, bgmActive ? 'rgba(14, 165, 233, 0.35)' : 'rgba(71, 85, 105, 0.72)', bgmActive ? '#38bdf8' : 'rgba(255,255,255,0.24)', 1.2);
      ctx.fillStyle = bgmActive ? '#bae6fd' : '#cbd5e1';
      ctx.font = '700 11px sans-serif';
      ctx.fillText(bgmInfo.id === 'off' ? '🎵 关音乐' : bgmInfo.name, 211, 33.5);
      buttons.push({ x: 162, y: 16, w: 98, h: 34, onTap: cycleBgmTrack });

      // 云联机状态指示条（未连接时点击可一键重试连接）
      render.fillRR(ctx, 268, 18, 168, 30, 11, 'rgba(15, 23, 42, 0.78)', inviteRoom.cloudReady ? '#34d399' : '#f59e0b', 1.1);
      ctx.fillStyle = inviteRoom.cloudReady ? '#6ee7b7' : '#fde68a';
      ctx.font = '700 11.5px sans-serif';
      ctx.fillText(inviteRoom.cloudStatus || '⚪ 本地模式', 352, 33.5);
      if (!inviteRoom.cloudReady) {
        buttons.push({
          x: 268,
          y: 18,
          w: 168,
          h: 30,
          onTap: () => {
            audio.button();
            openRoomLobby({
              mode: inviteRoom.mode,
              code: inviteRoom.code,
              docId: inviteRoom.docId,
              isHost: inviteRoom.isHost,
              toast: '🔄 正在重新连接微信云房间...'
            });
          }
        });
      }

      // 房间主面板
      const pw = 780;
      const ph = 424;
      const px = (W - pw) / 2;
      const py = 68;
      render.fillRR(ctx, px, py, pw, ph, 22, 'rgba(15, 23, 42, 0.88)', isQuad ? 'rgba(251, 191, 36, 0.65)' : 'rgba(244, 114, 182, 0.65)', 1.8);

      // 标题 & 房间号条
      ctx.textAlign = 'left';
      ctx.fillStyle = isQuad ? '#fde68a' : '#fbcfe8';
      ctx.font = '800 19px sans-serif';
      ctx.fillText(`${isQuad ? '🏠 四人好友房' : '💞 1v1 好友房'} · 房号 #${inviteRoom.code} (${joinedCount}/${seatCount}人)`, px + 24, py + 34);

      // 复制房号 & 输入房号按钮
      const copyX = px + pw - 214;
      render.fillRR(ctx, copyX, py + 18, 92, 30, 10, 'rgba(51, 65, 85, 0.9)', 'rgba(255,255,255,0.25)', 1);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 11.5px sans-serif';
      ctx.fillText('📋 复制房号', copyX + 46, py + 33.5);
      buttons.push({
        x: copyX,
        y: py + 18,
        w: 92,
        h: 30,
        onTap: () => {
          audio.button();
          platform.copyText(inviteRoom.code, () => {
            setRoomToast(`📋 已复制房间号 ${inviteRoom.code}，快发给好友吧！`);
          });
        }
      });

      const joinCodeX = px + pw - 114;
      render.fillRR(ctx, joinCodeX, py + 18, 92, 30, 10, '#38bdf8', '#bae6fd', 1);
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 11.5px sans-serif';
      ctx.fillText('🔑 输房号进房', joinCodeX + 46, py + 33.5);
      buttons.push({
        x: joinCodeX,
        y: py + 18,
        w: 92,
        h: 30,
        onTap: () => {
          audio.button();
          platform.promptText('输入好友的 6 位房间号', '例如 842916', (val) => {
            const cleaned = val.replace(/[^0-9A-Za-z]/g, '').slice(0, 8);
            if (!cleaned) return;
            audio.join();
            openRoomLobby({
              mode: inviteRoom.mode,
              code: cleaned,
              isHost: false,
              toast: `🔍 正在加入房间 #${cleaned}...`
            });
          });
        }
      });

      // 玩法 + 局数快速切换栏（房主可切换并实时同步到云端）
      ctx.textAlign = 'left';
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 12px sans-serif';
      ctx.fillText('玩法：', px + 24, py + 76);

      ['shenyang', 'liaoyang', 'jiajiawan', 'sichuan'].forEach((rk, idx) => {
        const rx = px + 66 + idx * 94;
        const active = save.ruleset === rk;
        render.fillRR(ctx, rx, py + 61, 88, 30, 10, active ? '#fde047' : 'rgba(30, 41, 59, 0.9)', active ? '#ffffff' : 'rgba(255,255,255,0.2)', 1.2);
        ctx.textAlign = 'center';
        ctx.fillStyle = active ? '#0f172a' : '#e2e8f0';
        ctx.font = '700 11px sans-serif';
        ctx.fillText(mj.RULESETS[rk].name, rx + 44, py + 76.5);
        if (inviteRoom.isHost) {
          buttons.push({
            x: rx,
            y: py + 61,
            w: 88,
            h: 30,
            onTap: () => {
              save.ruleset = rk;
              audio.tileTap();
              persist();
              if (cloud && inviteRoom.cloudReady) {
                cloud.updateRoomConfig(inviteRoom.code, { ruleset: save.ruleset, rounds: save.matchRounds });
              }
            }
          });
        }
      });

      ctx.textAlign = 'left';
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 12px sans-serif';
      ctx.fillText('局数：', px + 462, py + 76);

      ROUND_OPTIONS.forEach((rc, idx) => {
        const bx = px + 504 + idx * 62;
        const active = save.matchRounds === rc;
        render.fillRR(ctx, bx, py + 61, 56, 30, 10, active ? '#38bdf8' : 'rgba(30, 41, 59, 0.9)', active ? '#ffffff' : 'rgba(255,255,255,0.2)', 1.2);
        ctx.textAlign = 'center';
        ctx.fillStyle = active ? '#0f172a' : '#e2e8f0';
        ctx.font = '700 11px sans-serif';
        ctx.fillText(`${rc}局`, bx + 28, py + 76.5);
        if (inviteRoom.isHost) {
          buttons.push({
            x: bx,
            y: py + 61,
            w: 56,
            h: 30,
            onTap: () => {
              save.matchRounds = rc;
              audio.tileTap();
              persist();
              if (cloud && inviteRoom.cloudReady) {
                cloud.updateRoomConfig(inviteRoom.code, { ruleset: save.ruleset, rounds: save.matchRounds });
              }
            }
          });
        }
      });

      // 2人 / 4人席位卡片
      const cardY = py + 112;
      const cardH = 166;
      if (isQuad) {
        const cardW = 168;
        const gap = 16;
        const startX = W / 2 - (cardW * 4 + gap * 3) / 2;
        const seatLabels = ['1号 · 房主', '2号 · 下家', '3号 · 对家', '4号 · 上家'];
        for (let i = 0; i < 4; i++) {
          const cx = startX + i * (cardW + gap);
          const s = inviteRoom.seats[i];
          const isMe = i === inviteRoom.mySeatIdx;
          if (s) {
            render.fillRR(ctx, cx, cardY, cardW, cardH, 16, 'rgba(30, 41, 59, 0.94)', isMe ? '#fde047' : '#34d399', 1.8);
            ctx.textAlign = 'center';
            ctx.font = '38px sans-serif';
            ctx.fillText(s.avatar || '🐼', cx + cardW / 2, cardY + 48);
            ctx.fillStyle = '#ffffff';
            ctx.font = '800 14.5px sans-serif';
            ctx.fillText(isMe ? `${s.name} (我)` : s.name, cx + cardW / 2, cardY + 90);
            ctx.fillStyle = '#94a3b8';
            ctx.font = '600 11px sans-serif';
            ctx.fillText(seatLabels[i], cx + cardW / 2, cardY + 112);
            render.fillRR(ctx, cx + 32, cardY + 128, cardW - 64, 24, 10, 'rgba(16, 185, 129, 0.25)', '#34d399', 1);
            ctx.fillStyle = '#6ee7b7';
            ctx.font = '700 11px sans-serif';
            ctx.fillText('✅ 已入座', cx + cardW / 2, cardY + 140.5);
          } else {
            render.fillRR(ctx, cx, cardY, cardW, cardH, 16, 'rgba(30, 41, 59, 0.5)', 'rgba(251, 191, 36, 0.55)', 1.4);
            ctx.textAlign = 'center';
            ctx.font = '34px sans-serif';
            ctx.fillText('💌', cx + cardW / 2, cardY + 48);
            ctx.fillStyle = '#fde68a';
            ctx.font = '700 13.5px sans-serif';
            ctx.fillText('邀请好友入座', cx + cardW / 2, cardY + 92);
            ctx.fillStyle = '#94a3b8';
            ctx.font = '500 10.5px sans-serif';
            ctx.fillText(seatLabels[i], cx + cardW / 2, cardY + 114);
            ctx.fillText('空位开局自动补AI', cx + cardW / 2, cardY + 138);
            buttons.push({ x: cx, y: cardY, w: cardW, h: cardH, onTap: triggerWeChatInvite });
          }
        }
      } else {
        const cardW = 286;
        const leftCardX = px + 56;
        const rightCardX = px + pw - 56 - cardW;
        [0, 1].forEach((i) => {
          const cx = i === 0 ? leftCardX : rightCardX;
          const s = inviteRoom.seats[i];
          const isMe = i === inviteRoom.mySeatIdx;
          if (s) {
            render.fillRR(ctx, cx, cardY, cardW, cardH, 18, 'rgba(30, 41, 59, 0.92)', isMe ? '#fde047' : '#34d399', 1.8);
            ctx.textAlign = 'center';
            ctx.font = '42px sans-serif';
            ctx.fillText(s.avatar || '🦊', cx + cardW / 2, cardY + 52);
            ctx.fillStyle = '#ffffff';
            ctx.font = '800 17px sans-serif';
            ctx.fillText(isMe ? `${s.name}（我）` : s.name, cx + cardW / 2, cardY + 98);
            render.fillRR(ctx, cx + 86, cardY + 120, 114, 28, 12, 'rgba(16, 185, 129, 0.25)', '#34d399', 1.2);
            ctx.fillStyle = '#6ee7b7';
            ctx.font = '700 12px sans-serif';
            ctx.fillText(i === 0 ? '✅ 房主就绪' : '✅ 好友已入座', cx + cardW / 2, cardY + 134.5);
          } else {
            render.fillRR(ctx, cx, cardY, cardW, cardH, 18, 'rgba(30, 41, 59, 0.56)', '#f472b6', 1.6);
            ctx.textAlign = 'center';
            ctx.font = '38px sans-serif';
            ctx.fillText(inviteRoom.inviteSent ? '⏳' : '💌', cx + cardW / 2, cardY + 50);
            ctx.fillStyle = '#fbcfe8';
            ctx.font = '800 16px sans-serif';
            ctx.fillText(inviteRoom.inviteSent ? '邀请已发出 · 等待好友入座' : '空位 · 等待邀请好友', cx + cardW / 2, cardY + 96);
            ctx.fillStyle = '#94a3b8';
            ctx.font = '500 12px sans-serif';
            ctx.fillText('点击此处或下方绿色按钮转发给微信好友', cx + cardW / 2, cardY + 128);
            buttons.push({ x: cx, y: cardY, w: cardW, h: cardH, onTap: triggerWeChatInvite });
          }
        });
        render.fillRR(ctx, W / 2 - 28, cardY + 58, 56, 48, 16, '#ec4899', '#fbcfe8', 1.6);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 18px sans-serif';
        ctx.fillText('VS', W / 2, cardY + 83);
      }

      // 提示气泡（若云联机失败，常驻显示精确报错原因，不再消失）
      const hasErr = Boolean(!inviteRoom.cloudReady && inviteRoom.lastError);
      const tipText = hasErr
        ? `⚠️ ${inviteRoom.lastError}`
        : inviteRoom.toastTimer > 0 && inviteRoom.toast
          ? inviteRoom.toast
          : isQuad
            ? `💡 ${cfg.name} 四人云联机房 · 邀请 1~3 位微信好友进房，不足 4 人开局自动补 AI！`
            : `💡 ${cfg.name} 1v1 云联机房 · 转发微信邀请卡给好友，点开即可跨手机实时对打！`;
      render.fillRR(ctx, px + 32, py + 292, pw - 64, 36, 12, 'rgba(15, 23, 42, 0.84)', hasErr ? '#fb7185' : inviteRoom.toastTimer > 0 ? '#fde047' : 'rgba(255,255,255,0.16)', 1.2);
      ctx.textAlign = 'center';
      ctx.fillStyle = hasErr ? '#fecdd3' : inviteRoom.toastTimer > 0 ? '#fde68a' : '#cbd5e1';
      ctx.font = '600 11.5px sans-serif';
      ctx.fillText(tipText.slice(0, 62), W / 2, py + 310.5);

      // 底部操作按钮
      const btnY = py + 344;
      const lobbyBtns = [
        {
          label: '📤 邀请微信好友',
          bg: '#07c160',
          stroke: '#bbf7d0',
          fg: '#ffffff',
          w: 196,
          onTap: triggerWeChatInvite
        }
      ];

      if (!isQuad && inviteRoom.isHost) {
        lobbyBtns.push({
          label: `🤝 同屏 1v1 (${save.matchRounds}局)`,
          bg: '#ec4899',
          stroke: '#fbcfe8',
          fg: '#ffffff',
          w: 198,
          onTap: () => startMatch('duo', { hotseat: true, roomCode: inviteRoom.code, totalRounds: save.matchRounds })
        });
      }

      if (inviteRoom.isHost) {
        const hasCloudFriends = inviteRoom.cloudReady && joinedCount >= 2;
        lobbyBtns.push({
          label: hasCloudFriends
            ? `▶ 开始云联机 (${joinedCount}真人${isQuad && joinedCount < 4 ? '+AI' : ''})`
            : (isQuad ? `▶ 开始四人局 (AI补位)` : `🤖 AI 陪练 (${save.matchRounds}局)`),
          bg: hasCloudFriends ? '#f59e0b' : 'rgba(51, 65, 85, 0.92)',
          stroke: hasCloudFriends ? '#fef08a' : '#94a3b8',
          fg: hasCloudFriends ? '#0f172a' : '#f8fafc',
          w: hasCloudFriends ? 236 : 210,
          onTap: () => startMatch(inviteRoom.mode, {
            cloudOnline: hasCloudFriends,
            cloudSeats: hasCloudFriends ? inviteRoom.seats : null,
            roomCode: inviteRoom.code,
            totalRounds: save.matchRounds
          })
        });
      } else {
        lobbyBtns.push({
          label: '⏳ 等待房主开始对局...',
          bg: 'rgba(51, 65, 85, 0.85)',
          stroke: '#94a3b8',
          fg: '#e2e8f0',
          w: 224,
          onTap: () => { audio.button(); }
        });
      }

      const totalBW = lobbyBtns.reduce((a, b) => a + b.w, 0) + (lobbyBtns.length - 1) * 14;
      let bx = W / 2 - totalBW / 2;
      lobbyBtns.forEach((b) => {
        render.fillRR(ctx, bx, btnY, b.w, 50, 18, b.bg, b.stroke, 1.6);
        ctx.fillStyle = b.fg;
        ctx.font = '800 14px sans-serif';
        ctx.fillText(b.label, bx + b.w / 2, btnY + 25.5);
        buttons.push({ x: bx, y: btnY, w: b.w, h: 50, onTap: b.onTap });
        bx += b.w + 14;
      });
    }

    function drawHandoffOverlay() {
      const nextSeat = round.seats[round.handoffTarget];
      if (!nextSeat) return;
      ctx.fillStyle = 'rgba(7, 12, 24, 0.94)';
      ctx.fillRect(0, 0, W, H);

      const mw = 460;
      const mh = 220;
      const mx = (W - mw) / 2;
      const my = (H - mh) / 2;
      render.fillRR(ctx, mx, my, mw, mh, 22, 'rgba(30, 41, 59, 0.96)', '#ec4899', 2);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '40px sans-serif';
      ctx.fillText(nextSeat.avatar, W / 2, my + 48);

      ctx.fillStyle = '#fbcfe8';
      ctx.font = '800 20px sans-serif';
      ctx.fillText(`🔒 防偷看换人 · 轮到 ${nextSeat.name}`, W / 2, my + 98);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 13px sans-serif';
      ctx.fillText('请将屏幕交给对方后，点击下方按钮看牌操作', W / 2, my + 128);

      render.fillRR(ctx, W / 2 - 115, my + 154, 230, 44, 16, '#ec4899', '#fbcfe8', 1.6);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 15px sans-serif';
      ctx.fillText(`👀 我是 ${nextSeat.name}，点击看牌`, W / 2, my + 176.5);

      buttons = [{
        x: 0,
        y: 0,
        w: W,
        h: H,
        onTap: () => {
          audio.button();
          round.viewSeat = round.handoffTarget;
          round.handoffTarget = -1;
        }
      }];
    }

    function drawGameTable(skin) {
      const viewIdx = round.cloudOnline ? round.mySeatIdx : (round.hotseat ? round.viewSeat : 0);
      const me = round.seats[viewIdx];
      const cfg = mj.RULESETS[round.ruleset];
      const curR = match ? match.currentRound : 1;
      const totR = match ? match.totalRounds : 1;
      const shortName = round.ruleset === 'jiajiawan' ? '贾家湾' : cfg.name.slice(0, 2);

      // 左上角精简顶栏：返回图标 + 紧凑局数/余牌条（折叠冗余信息，腾出超大牌桌空间）
      render.fillRR(ctx, 10, 8, 34, 30, 10, 'rgba(15, 23, 42, 0.86)', 'rgba(255,255,255,0.28)', 1.2);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde68a';
      ctx.font = '700 14px sans-serif';
      ctx.fillText('🏠', 27, 23.5);
      buttons.push({
        x: 10,
        y: 8,
        w: 34,
        h: 30,
        onTap: () => {
          audio.button();
          closeTableDrawers();
          if (cloud) cloud.closeWatcher();
          screen = 'menu';
        }
      });

      render.fillRR(ctx, 48, 8, 134, 30, 10, 'rgba(15, 23, 42, 0.82)', 'rgba(255,255,255,0.2)', 1);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde047';
      ctx.font = '800 10.5px sans-serif';
      ctx.fillText(`第${curR}/${totR}局 · ${shortName}`, 115, 17);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 10px sans-serif';
      ctx.fillText(
        round.ruleset === 'liaoyang' ? `余${round.wall.length}张 (${round.wallLimit}黄)` : `余${round.wall.length}张`,
        115,
        30
      );

      // 左上角「门槛 & 鸡牌」可折叠胶囊按钮（默认收起成一行紧凑摘要，点开查看全部详情）
      const ruleStatus = mj.getRuleStatus(me.hand, me.melds, round.ruleset, { discardedHun: me.discardedHun, wildId: round.wildId });
      const hasJiInfo = round.ruleset === 'liaoyang' && round.jiQiangTiles && round.jiQiangTiles.length > 0;
      if (ruleStatus.length > 0 || hasJiInfo) {
        const okCnt = ruleStatus.filter((s) => s.ok).length;
        const allOk = ruleStatus.length > 0 && okCnt === ruleStatus.length;
        let summaryText = '';
        if (ruleStatus.length > 0 && hasJiInfo) {
          summaryText = `门槛${okCnt}/${ruleStatus.length} · 鸡:${round.jiQiangTiles.map((t) => mj.getTileName(t)).join('/')} ${uiRulesOpen ? '▴' : '▾'}`;
        } else if (ruleStatus.length > 0) {
          summaryText = `胡牌门槛 ${okCnt}/${ruleStatus.length}${allOk ? ' ✓' : ''} ${uiRulesOpen ? '▴' : '▾'}`;
        } else {
          summaryText = `鸡:${round.jiQiangTiles.map((t) => mj.getTileName(t)).join('/')} ${uiRulesOpen ? '▴' : '▾'}`;
        }
        render.fillRR(
          ctx,
          10,
          42,
          172,
          24,
          9,
          uiRulesOpen ? 'rgba(56, 189, 248, 0.28)' : allOk ? 'rgba(16, 185, 129, 0.28)' : 'rgba(15, 23, 42, 0.78)',
          uiRulesOpen ? '#38bdf8' : allOk ? '#34d399' : 'rgba(148, 163, 184, 0.35)',
          1.1
        );
        ctx.textAlign = 'center';
        ctx.fillStyle = allOk ? '#a7f3d0' : '#f8fafc';
        ctx.font = '700 10px sans-serif';
        ctx.fillText(summaryText, 96, 54.5);
        buttons.push({
          x: 10,
          y: 42,
          w: 172,
          h: 24,
          onTap: () => {
            audio.button();
            const next = !uiRulesOpen;
            closeTableDrawers();
            uiRulesOpen = next;
          }
        });
      }

      // 独立醒目赖子（混牌）大牌展示框：超大无角标遮挡，一眼看清
      if (round.wildId >= 0) {
        const wxBox = 188;
        const wyBox = 6;
        const wwBox = 114;
        const whBox = 66;
        render.fillRR(ctx, wxBox, wyBox, wwBox, whBox, 13, 'rgba(15, 23, 42, 0.92)', '#f59e0b', 1.8);
        render.fillRR(ctx, wxBox + 7, wyBox + 8, 48, 20, 7, '#f59e0b');
        ctx.textAlign = 'center';
        ctx.fillStyle = '#0f172a';
        ctx.font = '800 11px sans-serif';
        ctx.fillText('赖子·混', wxBox + 31, wyBox + 18.5);

        ctx.fillStyle = '#fef08a';
        ctx.font = '800 13.5px sans-serif';
        ctx.fillText(mj.getTileName(round.wildId), wxBox + 31, wyBox + 48);

        render.drawTile(ctx, round.wildId, wxBox + 62, wyBox + 3, 44, 60, {
          isWild: true,
          showWildBadge: false,
          lipColor: skin.tileLip
        });
      }

      // 右上角折叠工具栏 + 局内好友邀约按钮（默认收起，解放右上空间让对家牌与牌河大幅放大！）
      const topBtnY = capsuleSafeTopY;
      const menuBtnW = 78;
      const menuBtnX = W - 12 - menuBtnW;
      render.fillRR(
        ctx,
        menuBtnX,
        topBtnY,
        menuBtnW,
        30,
        10,
        uiToolsOpen ? 'rgba(56, 189, 248, 0.88)' : 'rgba(15, 23, 42, 0.84)',
        uiToolsOpen ? '#bae6fd' : 'rgba(255,255,255,0.26)',
        1.2
      );
      ctx.fillStyle = uiToolsOpen ? '#0f172a' : '#f8fafc';
      ctx.font = '800 11.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(uiToolsOpen ? '⚙️ 收起 ▴' : '⚙️ 菜单 ▾', menuBtnX + menuBtnW / 2, topBtnY + 15.5);
      buttons.push({
        x: menuBtnX,
        y: topBtnY,
        w: menuBtnW,
        h: 30,
        onTap: () => {
          audio.button();
          const next = !uiToolsOpen;
          closeTableDrawers();
          uiToolsOpen = next;
        }
      });

      // 局内一键好友 / 邀请微信好友按钮（带未读申请红点，随时局内拉好友接管AI席位！）
      const inviteBtnW = 58;
      const inviteBtnX = menuBtnX - inviteBtnW - 6;
      render.fillRR(ctx, inviteBtnX, topBtnY, inviteBtnW, 30, 10, 'rgba(16, 185, 129, 0.28)', '#34d399', 1.2);
      ctx.fillStyle = '#a7f3d0';
      ctx.font = '800 11px sans-serif';
      ctx.fillText('👥好友', inviteBtnX + inviteBtnW / 2, topBtnY + 15.5);
      if (friendRequests.length > 0) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(inviteBtnX + inviteBtnW - 5, topBtnY + 5, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      buttons.push({
        x: inviteBtnX,
        y: topBtnY,
        w: inviteBtnW,
        h: 30,
        onTap: () => openInGameInvitePanel(friendRequests.length > 0 ? 'add' : 'game')
      });

      // 托管开启时显示醒目的一键取消胶囊
      if (round.autoPlay && !isCloudGuest()) {
        const autoW = 68;
        const autoX = inviteBtnX - autoW - 6;
        render.fillRR(ctx, autoX, topBtnY, autoW, 30, 10, '#10b981', '#a7f3d0', 1.2);
        ctx.fillStyle = '#0f172a';
        ctx.font = '800 11px sans-serif';
        ctx.fillText('🤖托管中', autoX + autoW / 2, topBtnY + 15.5);
        buttons.push({
          x: autoX,
          y: topBtnY,
          w: autoW,
          h: 30,
          onTap: () => {
            round.autoPlay = false;
            audio.button();
          }
        });
      }

      // 副露渲染辅助：吃/碰/明杠对方全部可见；暗杠自己显示3背1明，对方显示4张暗背标「暗」
      function drawMeldGroup(melds, startX, startY, tw, th, opts = {}) {
        if (!Array.isArray(melds) || melds.length === 0) return startX;
        const {
          isOwn = false,
          vertical = false,
          alignRight = false,
          lipColor = skin.tileLip,
          backColor = skin.tileBack
        } = opts;
        let cx = startX;
        let cy = startY;
        const gap = vertical ? 3 : 6;
        melds.forEach((m) => {
          const tiles = (m.tiles && m.tiles.length > 0) ? m.tiles : new Array(m.count || 3).fill(m.tile);
          const groupW = tiles.length * (tw + 1) - 1;
          let tx = alignRight ? cx - groupW : cx;
          tiles.forEach((tid, k) => {
            const hideFace = Boolean(m.concealed) && (m.type === 'wind_kong' ? !isOwn : (!isOwn || k !== 2));
            if (hideFace) {
              render.drawTileBack(ctx, tx, cy, tw, th, backColor, '暗');
            } else {
              render.drawTile(ctx, tid, tx, cy, tw, th, {
                small: true,
                jiQiangBadge: getJiQiangBadge(tid),
                lipColor
              });
            }
            tx += tw + 1;
          });
          if (vertical) {
            cy += th + gap;
          } else {
            cx += groupW + gap;
          }
        });
        return cx;
      }

      // 渲染各自牌前的出牌区（欢乐麻将风格：大尺寸牌河，一目了然）
      function drawSeatDiscardZone(seatIdx, originX, originY, cols, rows, tw, th, cellW, cellH, alignRight = false) {
        const seat = round.seats[seatIdx];
        if (!seat) return;
        const maxShow = cols * rows;
        const zoneW = cols * cellW;
        const zoneH = rows * cellH;
        render.fillRR(ctx, originX - 4, originY - 3, zoneW + 8, zoneH + 6, 10, 'rgba(0, 0, 0, 0.16)', 'rgba(255,255,255,0.08)', 1);
        const list = seat.discards.slice(-maxShow);
        const offsetInSeat = Math.max(0, seat.discards.length - maxShow);
        list.forEach((tid, idx) => {
          const r = Math.floor(idx / cols);
          const cRaw = idx % cols;
          const c = alignRight ? (cols - 1 - cRaw) : cRaw;
          const dx = originX + c * cellW;
          const dy = originY + r * cellH;
          const isLatest = Boolean(round.lastDiscard && round.lastDiscard.fromSeat === seatIdx && (offsetInSeat + idx) === seat.discards.length - 1);
          render.drawTile(ctx, tid, dx, dy, tw, th, {
            isWild: round.wildId >= 0 && tid === round.wildId,
            jiQiangBadge: getJiQiangBadge(tid),
            highlight: isLatest,
            small: true,
            lipColor: skin.tileLip,
            wildBadge: '混'
          });
          if (isLatest) {
            ctx.save();
            ctx.fillStyle = '#fde047';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = '900 12px sans-serif';
            ctx.fillText('▼', dx + tw / 2, dy - 6);
            ctx.restore();
          }
        });
      }

      // 计算当前出牌方的相对方向：0=下(自己), 1=右(下家), 2=上(对家), 3=左(上家)
      let activeRelDir = 0;
      if (mode === 'duo') {
        activeRelDir = round.turn === viewIdx ? 0 : 2;
      } else {
        activeRelDir = (round.turn - viewIdx + 4) % 4;
      }

      // 座位头像点击区辅助（点击对手头像直接弹出快捷甩道具条）
      function registerOpponentAvatarTap(seatIdx, ax, ay) {
        buttons.push({
          x: ax - 36,
          y: ay - 24,
          w: 72,
          h: 48,
          onTap: () => {
            if (selectedThrowProp) {
              triggerPropThrow(seatIdx, selectedThrowProp);
            } else if (mode === 'quad') {
              audio.button();
              closeTableDrawers();
              propTargetSeat = (propTargetSeat === seatIdx) ? -1 : seatIdx;
            }
          }
        });
      }

      function getSeatAvatarImg(seat) {
        return (seat && seat.avatarUrl && typeof platform.loadAvatarImage === 'function')
          ? platform.loadAvatarImage(seat.avatarUrl)
          : null;
      }

      // 座位头像、放大后的对手手牌与亮出副露 + 大尺寸牌河（支持真实微信头像！）
      if (mode === 'duo') {
        const topIdx = 1 - viewIdx;
        const topSeat = round.seats[topIdx];
        render.drawSeatAvatar(ctx, topSeat, 348, 34, round.turn === topIdx, getSeatAvatarImg(topSeat));
        registerOpponentAvatarTap(topIdx, 348, 34);
        for (let i = 0; i < topSeat.hand.length; i++) {
          render.drawTileBack(ctx, 390 + i * 21, 14, 20, 30, skin.tileBack);
        }
        if (topSeat.melds.length > 0) {
          const inlineX = 390 + topSeat.hand.length * 21 + 8;
          drawMeldGroup(topSeat.melds, inlineX, 10, 28, 38, { isOwn: false });
        }

        // 2人模式：超大 40x52 出牌区 + 中央方向轮盘
        render.drawCentralCompass(ctx, W / 2, 240, activeRelDir, round.wall.length, `第${curR}/${totR}局`);
        drawSeatDiscardZone(topIdx, 228, 86, 12, 2, 40, 52, 42, 54, false);
        drawSeatDiscardZone(viewIdx, 228, 286, 12, 2, 40, 52, 42, 54, false);
      } else {
        const rightIdx = (viewIdx + 1) % 4;
        const topIdx = (viewIdx + 2) % 4;
        const leftIdx = (viewIdx + 3) % 4;

        const topSeat = round.seats[topIdx];
        render.drawSeatAvatar(ctx, topSeat, 348, 34, round.turn === topIdx, getSeatAvatarImg(topSeat));
        registerOpponentAvatarTap(topIdx, 348, 34);
        for (let i = 0; i < topSeat.hand.length; i++) {
          render.drawTileBack(ctx, 390 + i * 21, 14, 20, 30, skin.tileBack);
        }
        if (topSeat.melds.length > 0) {
          const inlineX = 390 + topSeat.hand.length * 21 + 8;
          drawMeldGroup(topSeat.melds, inlineX, 10, 28, 38, { isOwn: false });
        }

        const leftSeat = round.seats[leftIdx];
        render.drawSeatAvatar(ctx, leftSeat, 44, 110, round.turn === leftIdx, getSeatAvatarImg(leftSeat));
        registerOpponentAvatarTap(leftIdx, 44, 110);
        for (let i = 0; i < leftSeat.hand.length; i++) {
          render.drawTileBack(ctx, 12, 140 + i * 14, 26, 13, skin.tileBack);
        }
        if (leftSeat.melds.length > 0) {
          drawMeldGroup(leftSeat.melds, 44, 140, 26, 36, { isOwn: false, vertical: true });
        }

        const rightSeat = round.seats[rightIdx];
        render.drawSeatAvatar(ctx, rightSeat, W - 44, 110, round.turn === rightIdx, getSeatAvatarImg(rightSeat));
        registerOpponentAvatarTap(rightIdx, W - 44, 110);
        for (let i = 0; i < rightSeat.hand.length; i++) {
          render.drawTileBack(ctx, W - 38, 140 + i * 14, 26, 13, skin.tileBack);
        }
        if (rightSeat.melds.length > 0) {
          drawMeldGroup(rightSeat.melds, W - 46, 140, 26, 36, { isOwn: false, vertical: true, alignRight: true });
        }

        // 4人模式：大幅放大出牌区（36x47 / 35x46，零重叠）+ 中央方向轮盘
        render.drawCentralCompass(ctx, W / 2, 240, activeRelDir, round.wall.length, `第${curR}/${totR}局`);
        drawSeatDiscardZone(topIdx, 309, 84, 9, 2, 36, 47, 38, 49, false);
        drawSeatDiscardZone(viewIdx, 309, 296, 9, 2, 36, 47, 38, 49, false);
        drawSeatDiscardZone(leftIdx, 156, 192, 7, 2, 35, 46, 37, 48, false);
        drawSeatDiscardZone(rightIdx, 542, 192, 7, 2, 35, 46, 37, 48, true);
      }

      if (round.bannerTimer > 0) {
        render.fillRR(ctx, W / 2 - 230, 56, 460, 24, 12, 'rgba(15, 23, 42, 0.94)', '#fde047', 1.3);
        ctx.fillStyle = '#fde68a';
        ctx.font = '700 11.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(round.bannerText, W / 2, 68.5);
      }

      // 自己头像位于手牌左上方，把底部全宽留给超大号副露（46x64）与手牌（64x90）！
      render.drawSeatAvatar(ctx, me, 46, H - 124, round.turn === viewIdx, getSeatAvatarImg(me));
      const totalMeldTiles = me.melds.reduce((acc, m) => acc + ((m.tiles && m.tiles.length) || m.count || 3), 0);
      const meldTileW = totalMeldTiles > 12 ? 38 : 46;
      const meldTileH = Math.round(meldTileW * 1.4);
      const meldX = drawMeldGroup(me.melds, 14, H - meldTileH - 8, meldTileW, meldTileH, { isOwn: true });

      // 自己手牌（大幅放大至 64 x 90，占据全宽清晰醒目）
      const leftBound = me.melds.length > 0 ? meldX + 4 : 14;
      const availHandW = W - 14 - leftBound;
      const maxTileW = me.hand.length > 0
        ? Math.floor((availHandW - 14) / me.hand.length) - 2
        : 64;
      const tileW = Math.max(48, Math.min(64, maxTileW));
      const tileH = Math.round(tileW * 1.41);
      const handTotalW = me.hand.length * (tileW + 2) + 12;
      const handStartX = Math.max(leftBound, Math.round(leftBound + (availHandW - handTotalW) / 2));
      const handY = H - tileH - 6;

      me.hand.forEach((tid, idx) => {
        const tx = handStartX + idx * (tileW + 2);
        const isLastDrawn = Boolean(me.justDrew) && round.phase === 'player_discard' && idx === me.hand.length - 1;
        const gapX = isLastDrawn ? 16 : 0;
        const selected = round.selectedTileIdx === idx;
        render.drawTile(ctx, tid, tx + gapX, handY, tileW, tileH, {
          isWild: round.wildId >= 0 && tid === round.wildId,
          jiQiangBadge: getJiQiangBadge(tid),
          isDingque: Boolean(me.dingque && mj.getSuit(tid) === me.dingque),
          selected,
          highlight: isLastDrawn,
          lipColor: skin.tileLip,
          wildBadge: '混'
        });

        if (round.phase === 'player_discard' && !round.autoPlay && round.activeHumanSeat === viewIdx) {
          buttons.push({
            x: tx + gapX,
            y: selected ? handY - 14 : handY,
            w: tileW,
            h: tileH + 14,
            onTap: () => {
              if (round.selectedTileIdx === idx) {
                if (isCloudGuest()) {
                  if (guestPendingAction) return;
                  guestPendingAction = true;
                  guestPendingTimer = 3.0;
                  lastOptimisticDiscard = { tileId: tid, seatIdx: viewIdx, ts: Date.now() };
                  // 乐观更新本地手牌与牌河：双击瞬间出牌、立刻排序落河播音，消除网络往返迟滞与显示不一致
                  me.hand.splice(idx, 1);
                  me.justDrew = false;
                  me.hand = mj.sortHand(me.hand, round.wildId, me.dingque);
                  me.discards.push(tid);
                  if (!Array.isArray(round.discardHistory)) round.discardHistory = [];
                  round.discardHistory.push({ tileId: tid, fromSeat: viewIdx });
                  round.lastDiscard = { tileId: tid, fromSeat: viewIdx };
                  round.selectedTileIdx = -1;
                  round.activeHumanSeat = -1;
                  audio.discard();
                  audio.announceTile(tid);
                  sendCloudGuestAction('discard', { idx, tileId: tid });
                } else {
                  discardTile(viewIdx, idx);
                }
              } else {
                round.selectedTileIdx = idx;
                audio.tileTap();
                if (round.ruleset === 'liaoyang' && round.wildId >= 0 && tid === round.wildId) {
                  round.bannerText = '⚠️ 混牌不可打出（误打将本局禁胡且黄庄+2）！再点一次将强制打出';
                  round.bannerTimer = 3.0;
                }
              }
            }
          });
        }
      });

      // 听牌 + 实时番数预览条（支持最多7张行内展示；超过7张自动提供「全部N张 ▾」按钮展开完整多行网格！）
      let tingDetails = [];
      let tingLabel = '';
      const tingExtra = { discardedHun: me.discardedHun, jiTiles: round.jiQiangTiles, jiQiangTiles: round.jiQiangTiles };
      if (round.phase === 'player_discard' && round.selectedTileIdx >= 0) {
        const preview = [...me.hand];
        preview.splice(round.selectedTileIdx, 1);
        tingDetails = mj.getTingDetails(preview, me.melds, round.wildId, round.ruleset, me.dingque, tingExtra);
        tingLabel = '打出可听：';
      } else if (me.hand.length % 3 === 1) {
        tingDetails = mj.getTingDetails(me.hand, me.melds, round.wildId, round.ruleset, me.dingque, tingExtra);
        tingLabel = '已听牌：';
      }
      if (tingDetails.length === 0) uiTingExpandOpen = false;

      if (tingDetails.length > 0) {
        const maxInline = 7;
        const hasMoreTing = tingDetails.length > maxInline;
        const showList = tingDetails.slice(0, maxInline);
        const itemW = 74;
        const moreBtnW = hasMoreTing ? 86 : 0;
        const barW = 86 + showList.length * itemW + moreBtnW + 10;
        const bx = Math.max(12, W / 2 - barW / 2);
        const by = handY - 64;
        render.fillRR(ctx, bx, by, barW, 54, 14, 'rgba(15, 23, 42, 0.94)', '#38bdf8', 1.6);
        ctx.fillStyle = '#bae6fd';
        ctx.font = '700 12px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(tingLabel, bx + 10, by + 27.5);

        showList.forEach((td, i) => {
          const ix = bx + 80 + i * itemW;
          render.drawTile(ctx, td.tileId, ix, by + 4, 33, 46, { small: true, lipColor: skin.tileLip });
          ctx.fillStyle = '#fde047';
          ctx.font = '800 11.5px sans-serif';
          ctx.fillText(`${td.fan}番`, ix + 36, by + 18);
          ctx.fillStyle = '#94a3b8';
          ctx.font = '600 10px sans-serif';
          ctx.fillText(`×${td.mult}`, ix + 36, by + 35);
        });

        if (hasMoreTing) {
          const mbx = bx + 80 + showList.length * itemW + 4;
          const mby = by + 10;
          render.fillRR(
            ctx,
            mbx,
            mby,
            moreBtnW - 6,
            34,
            10,
            uiTingExpandOpen ? '#38bdf8' : 'rgba(56, 189, 248, 0.25)',
            '#7dd3fc',
            1.2
          );
          ctx.textAlign = 'center';
          ctx.fillStyle = uiTingExpandOpen ? '#0f172a' : '#e0f2fe';
          ctx.font = '800 11px sans-serif';
          ctx.fillText(uiTingExpandOpen ? '收起 ▴' : `全部${tingDetails.length}张 ▾`, mbx + (moreBtnW - 6) / 2, mby + 17.5);
          buttons.push({
            x: mbx,
            y: mby,
            w: moreBtnW - 6,
            h: 34,
            onTap: () => {
              audio.button();
              const next = !uiTingExpandOpen;
              closeTableDrawers();
              uiTingExpandOpen = next;
            }
          });
        }
      }

      // 自动换行多行动作按钮渲染器（确保吃牌多组合/多杠/胡碰吃过全部清晰完整呈现，绝不截断也不溢出屏幕！）
      function drawWrappedActionButtons(btnList, bottomY) {
        if (!btnList || btnList.length === 0) return;
        const maxRowW = W - 76;
        const gapX = 10;
        const rowH = 42;
        const rowGap = 8;
        const rows = [];
        let curRow = [];
        let curW = 0;
        btnList.forEach((b) => {
          const addW = curRow.length > 0 ? (gapX + b.w) : b.w;
          if (curRow.length > 0 && curW + addW > maxRowW) {
            rows.push(curRow);
            curRow = [b];
            curW = b.w;
          } else {
            curRow.push(b);
            curW += addW;
          }
        });
        if (curRow.length > 0) rows.push(curRow);

        const totalRows = rows.length;
        rows.forEach((rowBtns, rIdx) => {
          const ry = bottomY - (totalRows - 1 - rIdx) * (rowH + rowGap);
          const rw = rowBtns.reduce((acc, b) => acc + b.w, 0) + (rowBtns.length - 1) * gapX;
          let bx = W / 2 - rw / 2;
          rowBtns.forEach((b) => {
            render.fillRR(ctx, bx, ry, b.w, rowH, 16, b.col, '#ffffff', 1.7);
            if (b.previewTiles && b.previewTiles.length === 3) {
              // 多吃法带3张小麻将牌面直观展示，一眼分清所有吃牌组合
              ctx.fillStyle = '#ffffff';
              ctx.font = '800 12px sans-serif';
              ctx.textAlign = 'left';
              ctx.textBaseline = 'middle';
              ctx.fillText('🍃吃', bx + 8, ry + rowH / 2);
              b.previewTiles.forEach((tid, ti) => {
                render.drawTile(ctx, tid, bx + 42 + ti * 24, ry + 5, 22, 32, { small: true, lipColor: skin.tileLip });
              });
            } else {
              ctx.fillStyle = '#ffffff';
              ctx.font = '800 13.5px sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(b.label, bx + b.w / 2, ry + rowH / 2 + 0.5);
            }
            buttons.push({ x: bx, y: ry, w: b.w, h: rowH, onTap: b.onTap });
            bx += b.w + gapX;
          });
        });
      }

      // 动作按钮区（自摸胡 / 旋风杠 / 喜杠 / 补杠 / 暗杠 / 吃碰杠胡过；多选项自动换行完整展示）
      const actionY = tingDetails.length > 0 ? handY - 114 : handY - 54;
      if (round.phase === 'player_discard' && !round.autoPlay && round.activeHumanSeat === viewIdx) {
        const canSelfHu = Boolean(mj.canHu(me.hand, round.wildId, me.dingque, {
          rulesetId: round.ruleset,
          melds: me.melds,
          discardedHun: me.discardedHun,
          isSelfDraw: true
        }));
        const actBtns = [];

        if (canSelfHu) {
          actBtns.push({
            label: round.lastActionWasKong ? '🌸 杠上开花!' : '🎉 自摸胡牌!',
            col: round.lastActionWasKong ? '#e11d48' : '#f59e0b',
            w: 132,
            onTap: () => {
              if (isCloudGuest()) {
                if (guestPendingAction) return;
                guestPendingAction = true;
                guestPendingTimer = 3.0;
                sendCloudGuestAction('hu', { isSelfDraw: true });
              } else {
                executeHumanHu(true);
              }
            }
          });
        }

        const spKongs = mj.getSpecialKongOptions(me.hand, round.ruleset, {
          isOpeningTurn: (me.discards || []).length === 0,
          wildId: round.wildId
        }).filter((opt) => opt.tiles.length < 4 || round.wall.length > round.wallLimit);
        spKongs.forEach((opt) => {
          actBtns.push({
            label: opt.label,
            col: '#7c3aed',
            w: Math.max(122, opt.label.length * 14 + 26),
            onTap: () => {
              if (isCloudGuest()) {
                if (guestPendingAction) return;
                guestPendingAction = true;
                guestPendingTimer = 3.0;
                sendCloudGuestAction('special_kong', { opt });
              } else {
                executeSpecialKong(opt);
              }
            }
          });
        });

        if (round.wall.length > round.wallLimit) {
          const addKongs = getAddKongTiles(me.hand, me.melds, round.wildId, me.dingque);
          addKongs.forEach((akTile) => {
            const lbl = `⚡ 补杠 ${mj.getTileName(akTile)}`;
            actBtns.push({
              label: lbl,
              col: '#0ea5e9',
              w: Math.max(118, lbl.length * 13 + 26),
              onTap: () => {
                if (isCloudGuest()) {
                  if (guestPendingAction) return;
                  guestPendingAction = true;
                  guestPendingTimer = 3.0;
                  sendCloudGuestAction('add_kong', { tileId: akTile });
                } else {
                  executeAddKong(akTile);
                }
              }
            });
          });

          const kongTiles = getConcealedKongTiles(me.hand, round.wildId, me.dingque);
          kongTiles.forEach((kongTile) => {
            const lbl = `⚡ 暗杠 ${mj.getTileName(kongTile)}`;
            actBtns.push({
              label: lbl,
              col: '#8b5cf6',
              w: Math.max(118, lbl.length * 13 + 26),
              onTap: () => {
                if (isCloudGuest()) {
                  if (guestPendingAction) return;
                  guestPendingAction = true;
                  guestPendingTimer = 3.0;
                  sendCloudGuestAction('concealed_kong', { tileId: kongTile });
                } else {
                  executeConcealedKong(kongTile);
                }
              }
            });
          });
        }

        drawWrappedActionButtons(actBtns, actionY);
      } else if (round.phase === 'claim_prompt' && !round.autoPlay && round.activeHumanSeat === viewIdx) {
        const sendClaim = (type, payload) => {
          if (guestPendingAction) return;
          guestPendingAction = true;
          guestPendingTimer = 3.0;
          sendCloudGuestAction(type, payload);
        };
        const opts = [];
        if (round.claimOptions.canHu) opts.push({ label: '🎉 胡牌!', col: '#f59e0b', w: 94, onTap: () => (isCloudGuest() ? sendClaim('hu', { isSelfDraw: false }) : executeHumanHu(false)) });
        if (round.claimOptions.canKong) opts.push({ label: '⚡ 明杠', col: '#8b5cf6', w: 88, onTap: () => (isCloudGuest() ? sendClaim('kong') : executeHumanPongOrKong(true)) });
        if (round.claimOptions.canPong) opts.push({ label: '✨ 碰', col: '#10b981', w: 78, onTap: () => (isCloudGuest() ? sendClaim('pong') : executeHumanPongOrKong(false)) });
        if (round.claimOptions.chiOptions && round.claimOptions.chiOptions.length > 0) {
          const allChi = round.claimOptions.chiOptions;
          allChi.forEach((co) => {
            const suitChar = co.tiles[0] < 9 ? '万' : co.tiles[0] < 18 ? '筒' : '条';
            const seqStr = `${(co.tiles[0] % 9) + 1}${(co.tiles[1] % 9) + 1}${(co.tiles[2] % 9) + 1}${suitChar}`;
            opts.push({
              label: allChi.length === 1 ? `🍃 吃(${seqStr})` : `🍃 吃${seqStr}`,
              previewTiles: allChi.length > 1 ? co.tiles : null,
              col: '#0ea5e9',
              w: allChi.length === 1 ? 104 : 122,
              onTap: () => (isCloudGuest() ? sendClaim('chi', { chiOpt: co }) : executeHumanChi(co))
            });
          });
        }
        opts.push({
          label: '过',
          col: '#475569',
          w: 72,
          onTap: () => {
            if (isCloudGuest()) {
              audio.button();
              sendClaim('pass');
              return;
            }
            audio.button();
            const nxt = nextActiveSeat(round.lastDiscard.fromSeat);
            round.turn = nxt;
            drawForSeat(nxt);
          }
        });
        drawWrappedActionButtons(opts, actionY);
      }

      // 右下角折叠互动道具按钮「🎁」（默认收起成一个圆角小按钮，释放右侧空间；点开后支持连续点击连击！）
      const propBtnX = W - 44;
      const propBtnY = H - 146;
      const selPropObj = selectedThrowProp ? THROW_PROPS.find((p) => p.id === selectedThrowProp) : null;
      render.fillRR(
        ctx,
        propBtnX,
        propBtnY,
        36,
        34,
        11,
        (uiPropsOpen || selPropObj) ? 'rgba(245, 158, 11, 0.92)' : 'rgba(15, 23, 42, 0.84)',
        (uiPropsOpen || selPropObj) ? '#fef08a' : 'rgba(255,255,255,0.26)',
        1.4
      );
      ctx.font = '16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(selPropObj ? selPropObj.icon : '🎁', propBtnX + 18, propBtnY + 17.5);
      buttons.push({
        x: propBtnX,
        y: propBtnY,
        w: 36,
        h: 34,
        onTap: () => {
          audio.button();
          if (selectedThrowProp) {
            selectedThrowProp = null;
            uiPropsOpen = false;
            return;
          }
          const next = !uiPropsOpen;
          closeTableDrawers();
          propTargetSeat = -1;
          uiPropsOpen = next;
        }
      });

      // ==================== 展开态折叠浮层 & 互动道具连击浮层（最顶层绘制，点击空白处一键收起） ====================
      const hasQuadPropPopup = mode === 'quad' && (Boolean(selectedThrowProp) || (propTargetSeat >= 0 && propTargetSeat !== viewIdx && Boolean(round.seats[propTargetSeat])));
      if (uiToolsOpen || uiRulesOpen || uiPropsOpen || uiTingExpandOpen || hasQuadPropPopup) {
        buttons.push({
          x: 0,
          y: 0,
          w: W,
          h: H,
          onTap: () => {
            closeTableDrawers();
            selectedThrowProp = null;
            propTargetSeat = -1;
          }
        });
      }

      // 4人模式快捷选择「甩给谁」浮层（点击目标后保持打开支持无限连击，点✕或空白处收起！）
      if (mode === 'quad' && selectedThrowProp) {
        const prop = THROW_PROPS.find((p) => p.id === selectedThrowProp) || THROW_PROPS[0];
        const targets = [
          { idx: (viewIdx + 2) % 4, tag: '对家' },
          { idx: (viewIdx + 1) % 4, tag: '下家' },
          { idx: (viewIdx + 3) % 4, tag: '上家' }
        ];
        const popW = 166;
        const popH = 122;
        const popX = propBtnX - popW - 8;
        const popY = propBtnY - popH + 34;
        render.fillRR(ctx, popX, popY, popW, popH, 13, 'rgba(15, 23, 42, 0.96)', '#fde047', 1.6);
        buttons.push({ x: popX, y: popY, w: popW, h: popH, onTap: () => {} });

        ctx.textAlign = 'left';
        ctx.fillStyle = '#fde68a';
        ctx.font = '700 10.5px sans-serif';
        ctx.fillText(`${prop.icon} 甩给谁 (可连击)`, popX + 10, popY + 16);

        render.fillRR(ctx, popX + popW - 24, popY + 6, 18, 18, 6, 'rgba(71, 85, 105, 0.9)');
        ctx.textAlign = 'center';
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '800 10px sans-serif';
        ctx.fillText('✕', popX + popW - 15, popY + 15.5);
        buttons.push({
          x: popX + popW - 26,
          y: popY + 4,
          w: 22,
          h: 22,
          onTap: () => { audio.button(); selectedThrowProp = null; }
        });

        targets.forEach((tg, i) => {
          const ts = round.seats[tg.idx];
          if (!ts) return;
          const by = popY + 30 + i * 28;
          const isHot = propCombo.timer > 0 && propCombo.toSeat === tg.idx && propCombo.count >= 2;
          render.fillRR(
            ctx,
            popX + 8,
            by,
            popW - 16,
            24,
            8,
            isHot ? 'rgba(245, 158, 11, 0.35)' : 'rgba(30, 41, 59, 0.94)',
            isHot ? '#fde047' : 'rgba(255,255,255,0.2)',
            1
          );
          ctx.fillStyle = '#f8fafc';
          ctx.font = '700 11px sans-serif';
          const comboTag = isHot ? ` ×${propCombo.count}` : '';
          ctx.fillText(`${ts.avatar} ${ts.name} (${tg.tag})${comboTag}`, popX + popW / 2, by + 12.5);
          buttons.push({
            x: popX + 8,
            y: by,
            w: popW - 16,
            h: 24,
            onTap: () => triggerPropThrow(tg.idx, selectedThrowProp, true)
          });
        });
      }

      // 4人模式直接点击某位对手头像后，在头像旁弹出「连击甩道具条」（若是真人对手还支持一键➕加好友！）
      if (mode === 'quad' && propTargetSeat >= 0 && propTargetSeat !== viewIdx && round.seats[propTargetSeat]) {
        const ts = round.seats[propTargetSeat];
        const canAddFriend = Boolean(ts.isHuman && ts.playerId && ts.playerId !== save.profile.id && !(save.friends || []).some((f) => f.id === ts.playerId));
        const pos = getSeatAvatarPos(propTargetSeat, viewIdx);
        const barW = canAddFriend ? 214 : 182;
        const barH = 58;
        const bx = Math.max(12, Math.min(W - barW - 12, pos.x - barW / 2));
        const by = pos.y < 80 ? pos.y + 28 : pos.y - barH - 28;
        render.fillRR(ctx, bx, by, barW, barH, 13, 'rgba(15, 23, 42, 0.96)', '#f472b6', 1.6);
        buttons.push({ x: bx, y: by, w: barW, h: barH, onTap: () => {} });

        ctx.textAlign = 'left';
        ctx.fillStyle = '#fbcfe8';
        ctx.font = '700 10.5px sans-serif';
        const comboStr = (propCombo.timer > 0 && propCombo.toSeat === propTargetSeat && propCombo.count >= 2)
          ? ` 🔥×${propCombo.count}`
          : ' (连点连击)';
        ctx.fillText(`甩给${ts.name}${comboStr}`, bx + 10, by + 14);

        if (canAddFriend) {
          const afX = bx + barW - 76;
          render.fillRR(ctx, afX, by + 5, 48, 18, 6, '#10b981');
          ctx.textAlign = 'center';
          ctx.fillStyle = '#0f172a';
          ctx.font = '800 9.5px sans-serif';
          ctx.fillText('+加好友', afX + 24, by + 14.5);
          buttons.push({
            x: afX,
            y: by + 4,
            w: 48,
            h: 20,
            onTap: () => {
              audio.button();
              if (cloud && cloud.isAvailable()) {
                cloud.sendFriendRequest(ts.playerId).then((r) => {
                  platform.showToast(r && r.ok ? `✅ 已向 ${ts.name} 发送好友申请` : '已记录到牌友录');
                });
              }
              upsertFriend({ id: ts.playerId, name: ts.name, avatar: ts.avatar, avatarUrl: ts.avatarUrl });
              round.bannerText = `✅ 已向同桌好友 ${ts.name} 发送加好友申请！`;
              round.bannerTimer = 2.6;
            }
          });
        }

        render.fillRR(ctx, bx + barW - 24, by + 5, 18, 18, 6, 'rgba(71, 85, 105, 0.9)');
        ctx.textAlign = 'center';
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '800 10px sans-serif';
        ctx.fillText('✕', bx + barW - 15, by + 14.5);
        buttons.push({
          x: bx + barW - 26,
          y: by + 3,
          w: 22,
          h: 22,
          onTap: () => { audio.button(); propTargetSeat = -1; }
        });

        THROW_PROPS.forEach((em, idx) => {
          const ix = bx + 12 + idx * 41;
          const iy = by + 25;
          render.fillRR(ctx, ix, iy, 35, 26, 8, 'rgba(30, 41, 59, 0.94)', 'rgba(255,255,255,0.24)', 1);
          ctx.font = '15px sans-serif';
          ctx.fillText(em.icon, ix + 17.5, iy + 13.5);
          buttons.push({
            x: ix,
            y: iy,
            w: 35,
            h: 26,
            onTap: () => triggerPropThrow(propTargetSeat, em.id, true)
          });
        });
      }

      // 0. 展开态：全部可胡牌与番数完整网格浮层（解决多听牌只显示部分的问题！）
      if (uiTingExpandOpen && tingDetails.length > 0) {
        const cols = Math.min(8, tingDetails.length);
        const rows = Math.ceil(tingDetails.length / cols);
        const cellW = 78;
        const cellH = 52;
        const pad = 14;
        const pw = pad * 2 + cols * cellW;
        const ph = 40 + rows * cellH + pad;
        const px = W / 2 - pw / 2;
        const py = Math.max(66, handY - 72 - ph);
        render.fillRR(ctx, px, py, pw, ph, 16, 'rgba(15, 23, 42, 0.97)', '#38bdf8', 1.8);
        buttons.push({ x: px, y: py, w: pw, h: ph, onTap: () => {} });

        ctx.textAlign = 'left';
        ctx.fillStyle = '#fde68a';
        ctx.font = '800 13px sans-serif';
        ctx.fillText(`🎯 ${tingLabel}共可胡 ${tingDetails.length} 种牌`, px + pad, py + 22);

        render.fillRR(ctx, px + pw - 58, py + 10, 44, 22, 7, '#475569');
        ctx.textAlign = 'center';
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 10.5px sans-serif';
        ctx.fillText('收起', px + pw - 36, py + 21.5);
        buttons.push({
          x: px + pw - 58,
          y: py + 10,
          w: 44,
          h: 22,
          onTap: () => { audio.button(); uiTingExpandOpen = false; }
        });

        tingDetails.forEach((td, i) => {
          const r = Math.floor(i / cols);
          const c = i % cols;
          const ix = px + pad + c * cellW;
          const iy = py + 38 + r * cellH;
          render.drawTile(ctx, td.tileId, ix + 2, iy + 2, 33, 46, { small: true, lipColor: skin.tileLip });
          ctx.textAlign = 'left';
          ctx.fillStyle = '#fde047';
          ctx.font = '800 11.5px sans-serif';
          ctx.fillText(`${td.fan}番`, ix + 39, iy + 16);
          ctx.fillStyle = '#94a3b8';
          ctx.font = '600 10px sans-serif';
          ctx.fillText(`×${td.mult}`, ix + 39, iy + 34);
        });
      }

      // 1. 展开态：右上角工具抽屉（局内邀友 / 托管 / 播报 / 音乐 / 音效 / 规则 / 重开 / 大厅）
      if (uiToolsOpen) {
        const bgmOn = save.bgm !== 'off' && !save.muted;
        const bgmInfo = typeof audio.getBgmTrackInfo === 'function' ? audio.getBgmTrackInfo() : { name: '音乐' };
        const voiceInfo = typeof audio.getVoiceStyleInfo === 'function' ? audio.getVoiceStyleInfo() : { name: '普通话' };
        const drawerItems = [
          {
            label: '👥 邀请好友',
            bg: 'rgba(16, 185, 129, 0.34)',
            fg: '#a7f3d0',
            onTap: openInGameInvitePanel
          },
          {
            label: round.autoPlay ? '🤖 取消托管' : '🤖 开启托管',
            bg: round.autoPlay ? '#10b981' : 'rgba(30, 41, 59, 0.95)',
            fg: round.autoPlay ? '#0f172a' : '#f8fafc',
            onTap: () => {
              if (isCloudGuest()) return;
              round.autoPlay = !round.autoPlay;
              round.autoTimer = 0.25;
              audio.button();
              uiToolsOpen = false;
            }
          },
          {
            label: save.muted ? '🔇 声音:关' : '🔊 声音:开',
            bg: save.muted ? 'rgba(71, 85, 105, 0.92)' : 'rgba(16, 185, 129, 0.28)',
            fg: '#f8fafc',
            onTap: () => { toggleSound(); }
          },
          {
            label: `🎵 ${bgmOn ? bgmInfo.name.slice(0, 4) : '音乐关'}`,
            bg: bgmOn ? 'rgba(14, 165, 233, 0.32)' : 'rgba(71, 85, 105, 0.92)',
            fg: '#f8fafc',
            onTap: () => { cycleBgmTrack(); }
          },
          {
            label: `🎙️ ${voiceInfo.name.slice(0, 4)}`,
            bg: 'rgba(245, 158, 11, 0.28)',
            fg: '#fde68a',
            onTap: () => { cycleVoiceStyle(); }
          },
          {
            label: '📖 玩法规则',
            bg: 'rgba(30, 41, 59, 0.95)',
            fg: '#bae6fd',
            onTap: () => {
              audio.button();
              uiToolsOpen = false;
              showRulesModal = true;
              rulesTab = round.ruleset;
            }
          }
        ];
        if (!isCloudGuest()) {
          drawerItems.push({
            label: '↺ 重新开局',
            bg: 'rgba(30, 41, 59, 0.95)',
            fg: '#fca5a5',
            onTap: () => {
              audio.button();
              uiToolsOpen = false;
              startMatch(mode, {
                opponent: round.opponentProfile,
                roomCode: round.roomCode,
                cloudOnline: round.cloudOnline,
                cloudSeats: inviteRoom && inviteRoom.cloudReady ? inviteRoom.seats : null,
                hotseat: round.hotseat,
                totalRounds: match ? match.totalRounds : save.matchRounds
              });
            }
          });
        }
        drawerItems.push({
          label: '🏠 返回大厅',
          bg: 'rgba(51, 65, 85, 0.95)',
          fg: '#fde68a',
          onTap: () => {
            audio.button();
            closeTableDrawers();
            if (cloud) cloud.closeWatcher();
            screen = 'menu';
          }
        });

        const cols = 2;
        const rows = Math.ceil(drawerItems.length / cols);
        const cellW = 92;
        const cellH = 32;
        const gap = 8;
        const pad = 10;
        const pw = pad * 2 + cols * cellW + (cols - 1) * gap;
        const ph = pad * 2 + rows * cellH + (rows - 1) * gap;
        const px = W - 12 - pw;
        const py = topBtnY + 36;
        render.fillRR(ctx, px, py, pw, ph, 14, 'rgba(15, 23, 42, 0.96)', '#38bdf8', 1.6);

        drawerItems.forEach((item, i) => {
          const r = Math.floor(i / cols);
          const c = i % cols;
          const isLastOdd = (i === drawerItems.length - 1) && (drawerItems.length % 2 === 1);
          const bw = isLastOdd ? (cellW * 2 + gap) : cellW;
          const bx = px + pad + c * (cellW + gap);
          const by = py + pad + r * (cellH + gap);
          render.fillRR(ctx, bx, by, bw, cellH, 9, item.bg, 'rgba(255,255,255,0.18)', 1);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = item.fg;
          ctx.font = '700 11px sans-serif';
          ctx.fillText(item.label, bx + bw / 2, by + cellH / 2 + 0.5);
          buttons.push({ x: bx, y: by, w: bw, h: cellH, onTap: item.onTap });
        });
      }

      // 2. 展开态：左上角胡牌门槛 & 辽阳鸡牌详情浮层
      if (uiRulesOpen) {
        const pw = 212;
        const hasJi = round.ruleset === 'liaoyang' && round.jiQiangTiles && round.jiQiangTiles.length > 0;
        const statusRows = Math.ceil(ruleStatus.length / 2);
        const ph = 38 + statusRows * 28 + (hasJi ? 56 : 0) + 34;
        const px = 10;
        const py = 70;
        render.fillRR(ctx, px, py, pw, ph, 14, 'rgba(15, 23, 42, 0.96)', '#38bdf8', 1.6);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fde68a';
        ctx.font = '800 12px sans-serif';
        ctx.fillText(`📋 ${cfg.name} · 实时门槛`, px + 12, py + 18);

        let cy = py + 36;
        ruleStatus.forEach((st, i) => {
          const c = i % 2;
          const r = Math.floor(i / 2);
          const bx = px + 10 + c * 98;
          const by = cy + r * 28;
          render.fillRR(
            ctx,
            bx,
            by,
            92,
            23,
            8,
            st.ok ? 'rgba(16, 185, 129, 0.28)' : 'rgba(30, 41, 59, 0.92)',
            st.ok ? '#34d399' : 'rgba(148, 163, 184, 0.35)',
            1
          );
          ctx.textAlign = 'center';
          ctx.fillStyle = st.ok ? '#a7f3d0' : '#cbd5e1';
          ctx.font = '700 11px sans-serif';
          ctx.fillText(`${st.label} ${st.ok ? '✓ 已达' : '· 未达'}`, bx + 46, by + 12);
        });
        cy += statusRows * 28 + 4;

        if (hasJi) {
          ctx.textAlign = 'left';
          ctx.fillStyle = '#fecdd3';
          ctx.font = '700 11px sans-serif';
          ctx.fillText('🐓 本局鸡牌 (每张+1番)：', px + 12, cy + 10);
          round.jiQiangTiles.forEach((tid, idx) => {
            render.drawTile(ctx, tid, px + 14 + idx * 36, cy + 20, 26, 35, { small: true, lipColor: skin.tileLip });
          });
          cy += 58;
        }

        render.fillRR(ctx, px + 10, py + ph - 32, pw - 20, 24, 8, 'rgba(56, 189, 248, 0.22)', '#38bdf8', 1);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#bae6fd';
        ctx.font = '700 11px sans-serif';
        ctx.fillText('📖 查看完整算番说明', px + pw / 2, py + ph - 19.5);
        buttons.push({
          x: px + 10,
          y: py + ph - 32,
          w: pw - 20,
          h: 24,
          onTap: () => {
            audio.button();
            uiRulesOpen = false;
            showRulesModal = true;
            rulesTab = round.ruleset;
          }
        });
      }

      // 3. 展开态：右下角互动甩道具抽屉（2人局连点直接连击不收回；4人局选道具后选目标可连击）
      if (uiPropsOpen) {
        const barW = 166;
        const barH = 44;
        const bx = propBtnX - barW - 8;
        const by = propBtnY - 5;
        render.fillRR(ctx, bx, by, barW, barH, 13, 'rgba(15, 23, 42, 0.96)', '#f472b6', 1.5);
        buttons.push({ x: bx, y: by, w: barW, h: barH, onTap: () => {} });
        THROW_PROPS.forEach((em, idx) => {
          const ix = bx + 9 + idx * 38;
          const iy = by + 7;
          render.fillRR(ctx, ix, iy, 33, 30, 9, 'rgba(30, 41, 59, 0.94)', 'rgba(255,255,255,0.22)', 1);
          ctx.font = '16px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(em.icon, ix + 16.5, iy + 15.5);
          buttons.push({
            x: ix,
            y: iy,
            w: 33,
            h: 30,
            onTap: () => {
              if (mode === 'duo') {
                triggerPropThrow(1 - viewIdx, em.id, true);
                return;
              }
              uiPropsOpen = false;
              audio.button();
              selectedThrowProp = em.id;
              propTargetSeat = -1;
            }
          });
        });
      }
    }

    function drawDingqueOverlay() {
      const me = round.seats[0];
      const rec = mj.pickRecommendedDingque(me.hand);
      render.fillRR(ctx, W / 2 - 220, 145, 440, 165, 20, 'rgba(15, 23, 42, 0.94)', '#f43f5e', 2);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fecdd3';
      ctx.font = '800 18px sans-serif';
      ctx.fillText('🌶️ 四川麻将 · 选择本局定缺花色', W / 2, 178);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 12.5px sans-serif';
      ctx.fillText('打完缺门花色才能胡牌（已自动标出最少的一门）', W / 2, 204);

      const suits = [
        { key: 'wan', label: '缺 万', col: '#f43f5e' },
        { key: 'tong', label: '缺 筒', col: '#3b82f6' },
        { key: 'tiao', label: '缺 条', col: '#10b981' }
      ];
      suits.forEach((s, i) => {
        const bx = W / 2 - 175 + i * 122;
        const isRec = s.key === rec;
        render.fillRR(ctx, bx, 230, 106, 56, 14, s.col, isRec ? '#fde047' : '#ffffff', isRec ? 2.5 : 1.2);
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 16px sans-serif';
        ctx.fillText(s.label, bx + 53, 253);
        if (isRec) {
          ctx.fillStyle = '#fef08a';
          ctx.font = '700 10.5px sans-serif';
          ctx.fillText('★ 智能推荐', bx + 53, 273);
        }
        buttons.push({ x: bx, y: 230, w: 106, h: 56, onTap: () => confirmHumanDingque(s.key) });
      });
    }

    function drawRulesModal() {
      ctx.fillStyle = 'rgba(5, 10, 20, 0.78)';
      ctx.fillRect(0, 0, W, H);

      const mw = 620;
      const mh = 360;
      const mx = (W - mw) / 2;
      const my = (H - mh) / 2;
      render.fillRR(ctx, mx, my, mw, mh, 22, 'rgba(15, 23, 42, 0.98)', '#38bdf8', 2);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#fde68a';
      ctx.font = '800 18px sans-serif';
      ctx.fillText('📖 麻将玩法与算番规则说明', mx + 24, my + 32);

      // 关闭按钮
      render.fillRR(ctx, mx + mw - 76, my + 18, 54, 28, 10, '#475569');
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('关闭', mx + mw - 49, my + 32.5);
      buttons.push({ x: mx + mw - 76, y: my + 18, w: 54, h: 28, onTap: () => { audio.button(); showRulesModal = false; } });

      // 4个玩法页签
      ['shenyang', 'liaoyang', 'jiajiawan', 'sichuan'].forEach((rk, i) => {
        const tx = mx + 24 + i * 118;
        const active = rulesTab === rk;
        render.fillRR(ctx, tx, my + 56, 110, 32, 12, active ? '#38bdf8' : '#1e293b');
        ctx.fillStyle = active ? '#0f172a' : '#e2e8f0';
        ctx.font = '700 12px sans-serif';
        ctx.fillText(mj.RULESETS[rk].name, tx + 55, my + 72.5);
        buttons.push({ x: tx, y: my + 56, w: 110, h: 32, onTap: () => { audio.button(); rulesTab = rk; } });
      });

      const cfg = mj.RULESETS[rulesTab];
      ctx.textAlign = 'left';
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '700 13px sans-serif';
      ctx.fillText(`【${cfg.tag}】`, mx + 24, my + 114);

      cfg.rulesDetail.forEach((line, idx) => {
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '500 12.5px sans-serif';
        ctx.fillText(line, mx + 24, my + 144 + idx * 32);
      });

      ctx.fillStyle = '#fcd34d';
      ctx.font = '600 12px sans-serif';
      ctx.fillText('💡 小贴士：点击手牌即可实时预览【听牌 + 番数】；开启右上角【🤖托管】可由 AI 自动代打！', mx + 24, my + mh - 26);
    }

    /**
     * 完整游戏内好友中心（3大页签）：
     * 1. 游戏好友：在线状态 + 实时局内邀约弹窗 + 局中AI席位热接管
     * 2. 微信同玩好友：官方开放数据域（Open Data Context）直接渲染微信好友头像与战绩
     * 3. 添加 / 申请：搜6位ID或昵称加好友 + 同桌加好友 + 审批好友申请
     * 顶部同时展示本人名片：支持游客免登录试玩、一键微信登录、随时修改昵称与复制游戏ID
     */
    function drawFriendsModal() {
      ctx.fillStyle = 'rgba(5, 10, 20, 0.78)';
      ctx.fillRect(0, 0, W, H);

      const mw = 700;
      const mh = 456;
      const mx = (W - mw) / 2;
      const my = (H - mh) / 2;
      render.fillRR(ctx, mx, my, mw, mh, 22, 'rgba(15, 23, 42, 0.98)', '#34d399', 2);

      buttons.push({ x: 0, y: 0, w: W, h: H, onTap: () => { audio.button(); showFriendsModal = false; } });
      buttons.push({ x: mx, y: my, w: mw, h: mh, onTap: () => {} });

      const inMatch = Boolean(round && (screen === 'playing' || screen === 'round_end'));

      // 顶部标题 + 关闭按钮
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde68a';
      ctx.font = '800 17px sans-serif';
      ctx.fillText(inMatch ? '👥 局内好友与邀约' : '👥 好友中心 · 微信联机', mx + 22, my + 26);

      render.fillRR(ctx, mx + mw - 72, my + 12, 52, 26, 9, '#475569');
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 11.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('关闭', mx + mw - 46, my + 25.5);
      buttons.push({
        x: mx + mw - 72,
        y: my + 12,
        w: 52,
        h: 26,
        onTap: () => { audio.button(); showFriendsModal = false; }
      });

      // 我的名片条（头像 + 昵称 + 6位ID + 复制ID + 改昵称 + 微信登录）
      const profY = my + 46;
      const profH = 48;
      render.fillRR(ctx, mx + 20, profY, mw - 40, profH, 12, 'rgba(30, 41, 59, 0.92)', 'rgba(255,255,255,0.16)', 1);
      drawCircularAvatar(mx + 46, profY + profH / 2, 16, save.profile.avatar, save.profile.avatarUrl);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 13px sans-serif';
      ctx.fillText(save.profile.name, mx + 70, profY + 17);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 10.5px sans-serif';
      ctx.fillText(
        `游戏ID: ${save.profile.shortId}   ·   ${save.profile.wxLoggedIn ? '✅ 微信已登录' : '👤 游客模式（可随时绑定微信）'}`,
        mx + 70,
        profY + 34
      );

      // 右侧操作：复制ID / 改昵称 / 微信登录
      const copyIdX = mx + mw - 278;
      render.fillRR(ctx, copyIdX, profY + 10, 74, 28, 8, 'rgba(51, 65, 85, 0.95)', 'rgba(255,255,255,0.2)', 1);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 10.5px sans-serif';
      ctx.fillText('📋复制ID', copyIdX + 37, profY + 24.5);
      buttons.push({
        x: copyIdX,
        y: profY + 10,
        w: 74,
        h: 28,
        onTap: () => {
          audio.button();
          platform.copyText(save.profile.shortId, () => {
            platform.showToast(`📋 已复制我的游戏ID: ${save.profile.shortId}`);
          });
        }
      });

      const nickBtnX = copyIdX + 80;
      render.fillRR(ctx, nickBtnX, profY + 10, 74, 28, 8, 'rgba(56, 189, 248, 0.24)', '#38bdf8', 1);
      ctx.fillStyle = '#bae6fd';
      ctx.font = '700 10.5px sans-serif';
      ctx.fillText('✏️改昵称', nickBtnX + 37, profY + 24.5);
      buttons.push({ x: nickBtnX, y: profY + 10, w: 74, h: 28, onTap: promptEditNickname });

      const wxBtnX = nickBtnX + 80;
      const wxBtnW = 92;
      if (save.profile.wxLoggedIn) {
        render.fillRR(ctx, wxBtnX, profY + 10, wxBtnW, 28, 8, 'rgba(16, 185, 129, 0.24)', '#34d399', 1);
        ctx.fillStyle = '#6ee7b7';
        ctx.font = '700 10.5px sans-serif';
        ctx.fillText('✅ 微信已登', wxBtnX + wxBtnW / 2, profY + 24.5);
      } else {
        render.fillRR(ctx, wxBtnX, profY + 10, wxBtnW, 28, 8, '#07c160', '#bbf7d0', 1.1);
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 11px sans-serif';
        ctx.fillText('微信一键登录', wxBtnX + wxBtnW / 2, profY + 24.5);
        wxLoginRect = { x: wxBtnX, y: profY + 10, w: wxBtnW, h: 28 };
        buttons.push({ x: wxBtnX, y: profY + 10, w: wxBtnW, h: 28, onTap: triggerBrowserOrFallbackWxLogin });
      }

      // 3大页签切换栏
      const tabY = profY + profH + 10;
      const tabDefs = [
        { id: 'game', label: `👥 游戏好友 (${save.friends.length})` },
        { id: 'wechat', label: '💬 微信同玩好友' },
        { id: 'add', label: friendRequests.length > 0 ? `➕ 添加/申请 (${friendRequests.length})` : '➕ 添加/申请' }
      ];
      const tabW = 212;
      tabDefs.forEach((td, i) => {
        const tx = mx + 20 + i * (tabW + 12);
        const active = friendsTab === td.id;
        render.fillRR(
          ctx,
          tx,
          tabY,
          tabW,
          32,
          10,
          active ? '#10b981' : 'rgba(30, 41, 59, 0.9)',
          active ? '#a7f3d0' : 'rgba(255,255,255,0.16)',
          1.2
        );
        ctx.textAlign = 'center';
        ctx.fillStyle = active ? '#0f172a' : '#e2e8f0';
        ctx.font = '800 12px sans-serif';
        ctx.fillText(td.label, tx + tabW / 2, tabY + 16.5);
        if (td.id === 'add' && friendRequests.length > 0) {
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(tx + tabW - 10, tabY + 8, 5, 0, Math.PI * 2);
          ctx.fill();
        }
        buttons.push({
          x: tx,
          y: tabY,
          w: tabW,
          h: 32,
          onTap: () => {
            audio.button();
            friendsTab = td.id;
            if (td.id === 'wechat') initWxOpenDataFriends(true);
            else refreshSocialData();
          }
        });
      });

      const bodyY = tabY + 42;
      const bodyBottom = my + mh - 16;

      // ==================== 页签 1：游戏好友 + 局内邀约 ====================
      if (friendsTab === 'game') {
        const roomCode = (inviteRoom && inviteRoom.code) || (round && round.roomCode) || '';
        const stripH = inMatch ? 88 : 44;
        render.fillRR(ctx, mx + 20, bodyY, mw - 40, stripH, 12, 'rgba(30, 41, 59, 0.84)', 'rgba(52, 211, 153, 0.35)', 1);

        // 顶部快捷房间按钮
        const quickBtns = [
          {
            label: inMatch ? `📤 微信邀好友 (#${roomCode || '生成'})` : '📤 微信开房邀好友',
            w: 196,
            bg: '#07c160',
            fg: '#ffffff',
            onTap: () => {
              if (inMatch) ensureLiveInviteRoomForCurrentMatch();
              else if (!inviteRoom) openRoomLobby({ mode: 'quad' });
              triggerWeChatInvite();
            }
          },
          {
            label: '📋 复制房号',
            w: 100,
            bg: 'rgba(51, 65, 85, 0.95)',
            fg: '#f8fafc',
            onTap: () => {
              audio.button();
              const rm = inviteRoom || (inMatch ? ensureLiveInviteRoomForCurrentMatch() : null);
              if (rm && rm.code) {
                platform.copyText(rm.code, () => {
                  platform.showToast(`📋 已复制房号 ${rm.code}`);
                });
              } else {
                openRoomLobby({ mode: 'quad' });
                showFriendsModal = false;
              }
            }
          },
          {
            label: '🔑 输房号进房',
            w: 112,
            bg: '#38bdf8',
            fg: '#0f172a',
            onTap: () => {
              audio.button();
              platform.promptText('输入好友的 6 位房间号', '例如 842916', (val) => {
                const cleaned = String(val || '').replace(/[^0-9A-Za-z]/g, '').slice(0, 8);
                if (!cleaned) return;
                showFriendsModal = false;
                audio.join();
                openRoomLobby({ mode: mode || 'quad', code: cleaned, isHost: false, toast: `🔍 正在加入房间 #${cleaned}...` });
              }, '加入');
            }
          },
          {
            label: '🔄 刷新状态',
            w: 88,
            bg: 'rgba(51, 65, 85, 0.9)',
            fg: '#bae6fd',
            onTap: () => { audio.button(); refreshSocialData(); platform.showToast('🔄 正在刷新好友在线状态...'); }
          }
        ];
        let qx = mx + 30;
        quickBtns.forEach((b) => {
          render.fillRR(ctx, qx, bodyY + 7, b.w, 30, 9, b.bg, 'rgba(255,255,255,0.2)', 1);
          ctx.textAlign = 'center';
          ctx.fillStyle = b.fg;
          ctx.font = '700 11px sans-serif';
          ctx.fillText(b.label, qx + b.w / 2, bodyY + 22.5);
          buttons.push({ x: qx, y: bodyY + 7, w: b.w, h: 30, onTap: b.onTap });
          qx += b.w + 8;
        });

        // 局内席位条（显示 AI 席位可邀请好友热接管）
        if (inMatch && round && Array.isArray(round.seats)) {
          const sy = bodyY + 44;
          const sc = round.seats.length;
          const sw = Math.floor((mw - 60 - (sc - 1) * 8) / sc);
          round.seats.forEach((s, i) => {
            const sx = mx + 30 + i * (sw + 8);
            render.fillRR(
              ctx,
              sx,
              sy,
              sw,
              36,
              9,
              s.isHuman ? 'rgba(16, 185, 129, 0.2)' : 'rgba(15, 23, 42, 0.72)',
              s.isHuman ? '#34d399' : 'rgba(251, 191, 36, 0.42)',
              1
            );
            ctx.textAlign = 'center';
            ctx.fillStyle = '#f8fafc';
            ctx.font = '700 11px sans-serif';
            ctx.fillText(`${s.avatar} ${s.name}`, sx + sw / 2, sy + 12);
            ctx.fillStyle = s.isHuman ? '#6ee7b7' : '#fde68a';
            ctx.font = '600 9.5px sans-serif';
            ctx.fillText(s.isHuman ? '真人席位' : '🤖AI·点此邀友', sx + sw / 2, sy + 27);
            if (!s.isHuman) {
              buttons.push({
                x: sx,
                y: sy,
                w: sw,
                h: 36,
                onTap: () => { ensureLiveInviteRoomForCurrentMatch(); triggerWeChatInvite(); }
              });
            }
          });
        }

        // 游戏好友列表
        const listTop = bodyY + stripH + 10;
        if (!save.friends || save.friends.length === 0) {
          render.fillRR(ctx, mx + 20, listTop, mw - 40, bodyBottom - listTop, 14, 'rgba(30, 41, 59, 0.5)', 'rgba(148,163,184,0.22)', 1);
          ctx.textAlign = 'center';
          ctx.fillStyle = '#cbd5e1';
          ctx.font = '700 13px sans-serif';
          ctx.fillText('还没有游戏好友～', W / 2, (listTop + bodyBottom) / 2 - 12);
          ctx.fillStyle = '#94a3b8';
          ctx.font = '500 11.5px sans-serif';
          ctx.fillText('点击上方「➕ 添加/申请」搜 6 位 ID 加好友，或点「💬 微信同玩好友」查看微信好友！', W / 2, (listTop + bodyBottom) / 2 + 14);
        } else {
          const colW = Math.floor((mw - 50) / 2);
          const rowH = 48;
          const maxRows = Math.max(1, Math.floor((bodyBottom - listTop + 8) / (rowH + 8)));
          save.friends.slice(0, maxRows * 2).forEach((f, idx) => {
            const r = Math.floor(idx / 2);
            const c = idx % 2;
            const fx = mx + 20 + c * (colW + 10);
            const fy = listTop + r * (rowH + 8);
            const isOnline = f.onlineState === 'online' || f.onlineState === 'playing';
            render.fillRR(
              ctx,
              fx,
              fy,
              colW,
              rowH,
              11,
              'rgba(30, 41, 59, 0.92)',
              isOnline ? 'rgba(52, 211, 153, 0.45)' : 'rgba(255,255,255,0.14)',
              1.1
            );
            drawCircularAvatar(fx + 24, fy + rowH / 2, 15, f.avatar, f.avatarUrl);

            ctx.textAlign = 'left';
            ctx.fillStyle = '#f8fafc';
            ctx.font = '700 12.5px sans-serif';
            ctx.fillText(String(f.name || '牌友').slice(0, 7), fx + 46, fy + 16);

            const stText = f.onlineState === 'playing'
              ? '🀄对局中'
              : f.onlineState === 'online'
                ? '🟢在线'
                : '⚪离线';
            ctx.fillStyle = f.onlineState === 'online' ? '#4ade80' : f.onlineState === 'playing' ? '#fde047' : '#94a3b8';
            ctx.font = '600 10px sans-serif';
            ctx.fillText(`${stText}${f.shortId ? ` · ID:${f.shortId}` : ''}`, fx + 46, fy + 34);

            // 邀请入局按钮（在线云好友直接发送游戏内实时弹窗邀约；离线好友自动走微信转发！）
            const invW = 76;
            const invX = fx + colW - invW - 30;
            render.fillRR(ctx, invX, fy + 10, invW, 28, 8, isOnline ? '#10b981' : '#07c160', '#bbf7d0', 1);
            ctx.textAlign = 'center';
            ctx.fillStyle = isOnline ? '#0f172a' : '#ffffff';
            ctx.font = '800 10.5px sans-serif';
            ctx.fillText(isOnline ? '⚡直邀进桌' : '📨微信邀', invX + invW / 2, fy + 24.5);
            buttons.push({
              x: invX,
              y: fy + 10,
              w: invW,
              h: 28,
              onTap: () => {
                audio.button();
                const rm = inMatch ? ensureLiveInviteRoomForCurrentMatch() : (inviteRoom || (openRoomLobby({ mode: 'quad' }), inviteRoom));
                const canPushDirect = Boolean(isOnline && cloud && cloud.isAvailable() && f.id && !String(f.id).startsWith('manual_') && rm && rm.code);
                if (canPushDirect) {
                  cloud.sendGameInvite(f.id, {
                    code: rm.code,
                    docId: rm.docId || '',
                    mode: rm.mode || mode || 'quad',
                    ruleset: save.ruleset,
                    rounds: match ? match.totalRounds : save.matchRounds
                  }).then((r) => {
                    platform.showToast(r && r.ok ? `⚡ 已向在线好友 ${f.name} 发送实时进桌邀请！` : '已转为微信转发邀请');
                  });
                  if (round && screen === 'playing') {
                    round.bannerText = `⚡ 已向在线好友 ${f.name} 发送实时入局邀请（房号 #${rm.code}）！`;
                    round.bannerTimer = 3.2;
                  }
                } else {
                  triggerWeChatInvite(f.name);
                }
              }
            });

            // 删除好友按钮
            const delX = fx + colW - 24;
            render.fillRR(ctx, delX, fy + 13, 18, 22, 6, 'rgba(71, 85, 105, 0.85)');
            ctx.fillStyle = '#cbd5e1';
            ctx.font = '700 9.5px sans-serif';
            ctx.fillText('✕', delX + 9, fy + 24.5);
            buttons.push({
              x: delX,
              y: fy + 13,
              w: 18,
              h: 22,
              onTap: () => {
                audio.button();
                save.friends = save.friends.filter((item) => item.id !== f.id);
                persist();
                if (cloud && typeof cloud.removeCloudFriend === 'function') cloud.removeCloudFriend(f.id);
              }
            });
          });
        }
      }

      // ==================== 页签 2：微信同玩好友（开放数据域 Open Data Context） ====================
      else if (friendsTab === 'wechat') {
        const boxX = mx + 24;
        const boxY = bodyY;
        const boxW = mw - 48;
        const boxH = 224;
        render.fillRR(ctx, boxX, boxY, boxW, boxH, 14, 'rgba(15, 23, 42, 0.72)', 'rgba(56, 189, 248, 0.35)', 1.2);

        const sharedCanvas = typeof platform.getSharedCanvas === 'function' ? platform.getSharedCanvas() : null;
        if (sharedCanvas) {
          try {
            ctx.drawImage(sharedCanvas, boxX + 10, boxY + 6, boxW - 20, boxH - 12);
          } catch (_) {}
        } else {
          ctx.textAlign = 'center';
          ctx.fillStyle = '#bae6fd';
          ctx.font = '700 14px sans-serif';
          ctx.fillText('💬 微信同玩好友列表（微信小游戏开放数据域）', W / 2, boxY + 78);
          ctx.fillStyle = '#cbd5e1';
          ctx.font = '500 12px sans-serif';
          ctx.fillText('在微信小游戏内会自动展示所有玩过《饭饭碰碰屋》的微信好友真实头像、昵称与积分排行！', W / 2, boxY + 112);
          ctx.fillStyle = '#94a3b8';
          ctx.font = '500 11px sans-serif';
          ctx.fillText('（受微信隐私规则限制，未玩过本游戏的微信好友需先通过下方微信转发邀请进房）', W / 2, boxY + 140);
        }

        // 底部翻页 + 刷新 + 邀请更多微信好友
        const ctrlY = boxY + boxH + 12;
        const wxCtrlBtns = [
          {
            label: '◀ 上一页',
            w: 92,
            bg: 'rgba(51, 65, 85, 0.92)',
            fg: '#f8fafc',
            onTap: () => { audio.button(); platform.postOpenDataMessage({ type: 'page_delta', delta: -1 }); }
          },
          {
            label: '🔄 刷新好友',
            w: 102,
            bg: 'rgba(56, 189, 248, 0.25)',
            fg: '#bae6fd',
            onTap: () => { audio.button(); initWxOpenDataFriends(true); }
          },
          {
            label: '下一页 ▶',
            w: 92,
            bg: 'rgba(51, 65, 85, 0.92)',
            fg: '#f8fafc',
            onTap: () => { audio.button(); platform.postOpenDataMessage({ type: 'page_delta', delta: 1 }); }
          },
          {
            label: '📤 邀请更多微信好友来玩',
            w: 210,
            bg: '#07c160',
            fg: '#ffffff',
            onTap: () => {
              if (inMatch) ensureLiveInviteRoomForCurrentMatch();
              else if (!inviteRoom) openRoomLobby({ mode: 'quad' });
              triggerWeChatInvite();
            }
          }
        ];
        const totalCW = wxCtrlBtns.reduce((a, b) => a + b.w, 0) + (wxCtrlBtns.length - 1) * 10;
        let cx = W / 2 - totalCW / 2;
        wxCtrlBtns.forEach((b) => {
          render.fillRR(ctx, cx, ctrlY, b.w, 34, 10, b.bg, 'rgba(255,255,255,0.2)', 1);
          ctx.textAlign = 'center';
          ctx.fillStyle = b.fg;
          ctx.font = '700 11.5px sans-serif';
          ctx.fillText(b.label, cx + b.w / 2, ctrlY + 17.5);
          buttons.push({ x: cx, y: ctrlY, w: b.w, h: 34, onTap: b.onTap });
          cx += b.w + 10;
        });
      }

      // ==================== 页签 3：游戏内搜索加好友 + 审批好友申请 ====================
      else {
        // 搜索加好友操作条
        render.fillRR(ctx, mx + 20, bodyY, mw - 40, 44, 12, 'rgba(30, 41, 59, 0.9)', 'rgba(56, 189, 248, 0.4)', 1.1);
        const searchBtnW = 228;
        render.fillRR(ctx, mx + 30, bodyY + 7, searchBtnW, 30, 9, '#38bdf8', '#bae6fd', 1);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#0f172a';
        ctx.font = '800 11.5px sans-serif';
        ctx.fillText('🔍 搜 6 位游戏 ID / 昵称加好友', mx + 30 + searchBtnW / 2, bodyY + 22.5);
        buttons.push({
          x: mx + 30,
          y: bodyY + 7,
          w: searchBtnW,
          h: 30,
          onTap: () => {
            audio.button();
            platform.promptText('输入好友的 6 位游戏ID 或 昵称', '例如 583920 或 小明', (val) => {
              const q = String(val || '').trim();
              if (!q) return;
              if (cloud && cloud.isAvailable()) {
                playerSearchStatus = `🔍 正在搜索「${q}」...`;
                cloud.searchPlayers(q).then((res) => {
                  if (res && res.ok) {
                    playerSearchResults = res.list || [];
                    playerSearchStatus = playerSearchResults.length > 0
                      ? `找到 ${playerSearchResults.length} 位玩家，点击右侧发送好友申请`
                      : `未找到「${q}」，请核对 6 位游戏 ID 或让对方先登录游戏`;
                  } else {
                    playerSearchResults = [];
                    playerSearchStatus = (res && res.reason) || '搜索失败';
                  }
                });
              } else {
                // 离线本地体验模式：支持模拟搜索并直接收藏为牌友
                playerSearchResults = [{
                  id: `manual_${Date.now()}`,
                  shortId: /^\d{6}$/.test(q) ? q : String(100000 + Math.floor(Math.random() * 900000)),
                  name: q.slice(0, 8),
                  avatar: '🐼',
                  avatarUrl: '',
                  onlineState: 'offline'
                }];
                playerSearchStatus = '当前为本地模式，可直接添加至牌友录（微信云端开启后支持实时跨设备互加）';
              }
            }, '搜索');
          }
        });

        ctx.textAlign = 'left';
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 10.5px sans-serif';
        ctx.fillText(
          playerSearchStatus || `我的ID: ${save.profile.shortId}（发给好友即可搜索添加）`,
          mx + 270,
          bodyY + 22.5
        );

        let curY = bodyY + 54;

        // 展示搜索结果（最多 2 条）
        if (playerSearchResults.length > 0) {
          const colW = Math.floor((mw - 50) / 2);
          playerSearchResults.slice(0, 2).forEach((p, i) => {
            const px = mx + 20 + i * (colW + 10);
            const alreadyFriend = (save.friends || []).some((f) => f.id === p.id || (p.shortId && f.shortId === p.shortId));
            render.fillRR(ctx, px, curY, colW, 44, 10, 'rgba(30, 41, 59, 0.94)', '#38bdf8', 1.1);
            drawCircularAvatar(px + 22, curY + 22, 14, p.avatar, p.avatarUrl);
            ctx.textAlign = 'left';
            ctx.fillStyle = '#f8fafc';
            ctx.font = '700 12px sans-serif';
            ctx.fillText(p.name, px + 44, curY + 15);
            ctx.fillStyle = '#94a3b8';
            ctx.font = '600 10px sans-serif';
            ctx.fillText(`ID:${p.shortId}`, px + 44, curY + 31);

            const abX = px + colW - 82;
            render.fillRR(ctx, abX, curY + 9, 72, 26, 8, alreadyFriend ? '#475569' : '#10b981');
            ctx.textAlign = 'center';
            ctx.fillStyle = alreadyFriend ? '#cbd5e1' : '#0f172a';
            ctx.font = '800 10.5px sans-serif';
            ctx.fillText(alreadyFriend ? '已是好友' : '➕ 加好友', abX + 36, curY + 22.5);
            if (!alreadyFriend) {
              buttons.push({
                x: abX,
                y: curY + 9,
                w: 72,
                h: 26,
                onTap: () => {
                  audio.button();
                  if (cloud && cloud.isAvailable() && !String(p.id).startsWith('manual_')) {
                    cloud.sendFriendRequest(p.id).then((r) => {
                      platform.showToast(r && r.ok ? `✅ 已向 ${p.name} 发送好友申请！` : '发送失败，请重试');
                    });
                    playerSearchStatus = `✅ 已向 ${p.name} 发送申请，对方同意后将自动双向成为好友！`;
                  } else {
                    upsertFriend(p);
                    platform.showToast(`✅ 已添加好友 ${p.name}`);
                    playerSearchResults = [];
                    playerSearchStatus = `✅ 已添加 ${p.name} 到游戏好友列表！`;
                  }
                }
              });
            }
          });
          curY += 54;
        }

        // 收到的好友申请列表
        ctx.textAlign = 'left';
        ctx.fillStyle = '#fde68a';
        ctx.font = '800 12.5px sans-serif';
        ctx.fillText(`📬 收到的好友申请 (${friendRequests.length})`, mx + 22, curY + 10);
        curY += 24;

        if (friendRequests.length === 0) {
          render.fillRR(ctx, mx + 20, curY, mw - 40, Math.max(66, bodyBottom - curY), 12, 'rgba(30, 41, 59, 0.5)', 'rgba(148,163,184,0.2)', 1);
          ctx.textAlign = 'center';
          ctx.fillStyle = '#94a3b8';
          ctx.font = '600 12px sans-serif';
          ctx.fillText('暂无待处理的好友申请', W / 2, curY + Math.max(66, bodyBottom - curY) / 2 - 8);
          ctx.font = '500 11px sans-serif';
          ctx.fillText('把你的 6 位游戏 ID 发给好友，或对局中点击真人头像即可直接互加好友！', W / 2, curY + Math.max(66, bodyBottom - curY) / 2 + 14);
        } else {
          friendRequests.slice(0, 3).forEach((req, idx) => {
            const ry = curY + idx * 50;
            if (ry + 44 > bodyBottom + 4) return;
            render.fillRR(ctx, mx + 20, ry, mw - 40, 44, 10, 'rgba(30, 41, 59, 0.94)', '#fbbf24', 1.1);
            drawCircularAvatar(mx + 44, ry + 22, 14, req.avatar, req.avatarUrl);
            ctx.textAlign = 'left';
            ctx.fillStyle = '#f8fafc';
            ctx.font = '700 12.5px sans-serif';
            ctx.fillText(`${req.name} 请求加你为游戏好友`, mx + 66, ry + 15);
            ctx.fillStyle = '#94a3b8';
            ctx.font = '600 10px sans-serif';
            ctx.fillText(`ID: ${req.shortId}`, mx + 66, ry + 31);

            const okX = mx + mw - 170;
            render.fillRR(ctx, okX, ry + 9, 72, 26, 8, '#10b981');
            ctx.textAlign = 'center';
            ctx.fillStyle = '#0f172a';
            ctx.font = '800 11px sans-serif';
            ctx.fillText('✅ 同意', okX + 36, ry + 22.5);
            buttons.push({
              x: okX,
              y: ry + 9,
              w: 72,
              h: 26,
              onTap: () => {
                audio.join();
                if (cloud && typeof cloud.acceptFriendRequest === 'function') {
                  cloud.acceptFriendRequest(req.fromId);
                }
                upsertFriend({ id: req.fromId, shortId: req.shortId, name: req.name, avatar: req.avatar, avatarUrl: req.avatarUrl });
                friendRequests = friendRequests.filter((item) => item.fromId !== req.fromId);
                platform.showToast(`🎉 已与 ${req.name} 成为游戏好友！`);
              }
            });

            const noX = mx + mw - 90;
            render.fillRR(ctx, noX, ry + 9, 58, 26, 8, 'rgba(71, 85, 105, 0.9)');
            ctx.fillStyle = '#e2e8f0';
            ctx.font = '700 11px sans-serif';
            ctx.fillText('忽略', noX + 29, ry + 22.5);
            buttons.push({
              x: noX,
              y: ry + 9,
              w: 58,
              h: 26,
              onTap: () => {
                audio.button();
                friendRequests = friendRequests.filter((item) => item.fromId !== req.fromId);
              }
            });
          });
        }
      }
    }

    function drawRoundEndModal(skin) {
      ctx.fillStyle = 'rgba(5, 10, 20, 0.78)';
      ctx.fillRect(0, 0, W, H);

      const res = round.winResult;
      const curR = match ? match.currentRound : 1;
      const totR = match ? match.totalRounds : 1;
      const isLastRound = curR >= totR;

      const mw = 720;
      const mh = 396;
      const mx = (W - mw) / 2;
      const my = (H - mh) / 2;
      render.fillRR(ctx, mx, my, mw, mh, 22, 'rgba(15, 23, 42, 0.96)', '#fde047', 2);

      // 左上角局数进度标签
      render.fillRR(ctx, mx + 18, my + 16, 108, 26, 9, 'rgba(56, 189, 248, 0.2)', '#38bdf8', 1);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '700 11.5px sans-serif';
      ctx.fillText(`第 ${curR} / ${totR} 局结算`, mx + 72, my + 29.5);

      if (res.isDraw) {
        ctx.fillStyle = '#fde68a';
        ctx.font = '800 25px sans-serif';
        ctx.fillText('🍵 荒庄流局 · 庄家连庄', W / 2, my + 66);
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 14px sans-serif';
        ctx.fillText(res.drawReason || '牌墙摸空，和气收场！', W / 2, my + 114);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 13px sans-serif';
        ctx.fillText('本局无胡牌输赢（若有明暗杠已按实时杠分计入）', W / 2, my + 152);
      } else {
        const w = res.seat;
        ctx.fillStyle = w.isHuman ? '#fde047' : '#fda4af';
        ctx.font = '800 21px sans-serif';
        ctx.fillText(`${w.avatar} ${w.name}${w.isDealer ? '(庄)' : ''} 胡牌啦！(${res.fan}番 · ${res.mult}倍)`, W / 2, my + 32);

        ctx.fillStyle = '#bae6fd';
        ctx.font = '700 12px sans-serif';
        const tagLine = res.tags.join(' · ');
        ctx.fillText(tagLine.length > 60 ? `${tagLine.slice(0, 60)}…` : tagLine, W / 2, my + 58);

        const meldTileCount = res.melds.reduce((acc, m) => acc + ((m.tiles && m.tiles.length) || m.count || 3), 0);
        const totalTiles = res.hand.length + meldTileCount;
        const tw = Math.min(40, Math.floor((mw - 56) / Math.max(1, totalTiles)) - 2);
        const th = Math.round(tw * 1.4);
        let sx = W / 2 - (totalTiles * (tw + 2) + res.melds.length * 6) / 2;
        res.melds.forEach((m) => {
          const tiles = (m.tiles && m.tiles.length > 0) ? m.tiles : new Array(m.count || 3).fill(m.tile);
          tiles.forEach((tid) => {
            render.drawTile(ctx, tid, sx, my + 76, tw, th, {
              small: true,
              jiQiangBadge: getJiQiangBadge(tid),
              lipColor: skin.tileLip
            });
            sx += tw + 2;
          });
          sx += 6;
        });
        res.hand.forEach((tid) => {
          render.drawTile(ctx, tid, sx, my + 76, tw, th, {
            isWild: round.wildId >= 0 && tid === round.wildId,
            jiQiangBadge: getJiQiangBadge(tid),
            small: true,
            lipColor: skin.tileLip,
            wildBadge: '混'
          });
          sx += tw + 2;
        });

        // 辽阳胡牌后翻宝牌展示（放大且不加角标遮挡）
        if (round.ruleset === 'liaoyang' && res.baoTile >= 0) {
          const baoY = my + 140;
          render.fillRR(ctx, W / 2 - 205, baoY, 410, 48, 12, 'rgba(30, 41, 59, 0.9)', '#f59e0b', 1.4);
          render.drawTile(ctx, res.baoTile, W / 2 - 192, baoY + 2, 32, 44, {
            isWild: true,
            showWildBadge: false,
            small: true,
            lipColor: skin.tileLip
          });
          ctx.textAlign = 'left';
          ctx.fillStyle = '#fde68a';
          ctx.font = '700 12.5px sans-serif';
          const baoDesc = res.isManBao
            ? `💎 满宝！翻宝【${mj.getTileName(res.baoTile)}】中${res.baoHits}张  宝分 +${res.baoCoins}`
            : res.baoHits > 0
              ? `✨ 翻宝【${mj.getTileName(res.baoTile)}】中${res.baoHits}张  宝分 +${res.baoCoins}`
              : `翻宝【${mj.getTileName(res.baoTile)}】未命中（0 宝分）`;
          ctx.fillText(baoDesc, W / 2 - 148, baoY + 24.5);
          ctx.textAlign = 'center';
        }

        ctx.fillStyle = '#fcd34d';
        ctx.font = '800 15px sans-serif';
        const coinLine = res.settlementNote
          ? `🎉 ${res.settlementNote}`
          : `🎉 ${w.name} 本局赢得 +${res.coins} 豆`;
        ctx.fillText(coinLine, W / 2, my + 210);
      }

      // 各玩家本局涨跌 & 逐家番数明细卡片栏
      const pCount = round.seats.length;
      const cardGap = 10;
      const cardW = Math.floor((mw - 48 - (pCount - 1) * cardGap) / pCount);
      const cardY = my + 232;
      round.seats.forEach((s, idx) => {
        const cx = mx + 24 + idx * (cardW + cardGap);
        const roundDelta = s.beans - (s.roundStartBeans !== undefined ? s.roundStartBeans : s.beans);
        const initB = (match && match.players[idx]) ? match.players[idx].initialBeans : s.roundStartBeans;
        const totalDelta = s.beans - (initB !== undefined ? initB : s.beans);
        const ld = (!res.isDraw && res.loserDetails) ? res.loserDetails[s.idx] : null;
        render.fillRR(
          ctx,
          cx,
          cardY,
          cardW,
          82,
          12,
          'rgba(30, 41, 59, 0.88)',
          roundDelta > 0 ? '#34d399' : roundDelta < 0 ? '#fb7185' : 'rgba(148,163,184,0.3)',
          1.2
        );
        ctx.textAlign = 'center';
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 12px sans-serif';
        ctx.fillText(`${s.avatar} ${s.name}${s.isDealer ? '(庄)' : ''}`, cx + cardW / 2, cardY + 15);

        ctx.fillStyle = roundDelta > 0 ? '#4ade80' : roundDelta < 0 ? '#fda4af' : '#cbd5e1';
        ctx.font = '800 13px sans-serif';
        const rdStr = roundDelta > 0 ? `+${roundDelta}` : String(roundDelta);
        const fanLabel = ld ? ` (${ld.fan}番)` : (!res.isDraw && res.seat && res.seat.idx === s.idx ? ' 🏆' : '');
        ctx.fillText(`本局 ${rdStr}豆${fanLabel}`, cx + cardW / 2, cardY + 35);

        if (ld && ld.tags && ld.tags.length > 0) {
          const detailTag = ld.tags.join('·');
          ctx.fillStyle = '#fde68a';
          ctx.font = '700 9.5px sans-serif';
          ctx.fillText(detailTag.length > 16 ? `${detailTag.slice(0, 15)}…` : detailTag, cx + cardW / 2, cardY + 53);
        }

        const tdStr = totalDelta > 0 ? `+${totalDelta}` : String(totalDelta);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 10px sans-serif';
        ctx.fillText(`余${s.beans} (累计${tdStr})`, cx + cardW / 2, cardY + 70);
      });

      // 底部按钮：未打满局数显示【下一局】，打满固定局数引导进入【总结算账单】
      const by = my + 328;
      const endBtns = [
        {
          label: '🏠 返回大厅',
          w: 124,
          bg: 'rgba(51, 65, 85, 0.92)',
          stroke: '#94a3b8',
          fg: '#f8fafc',
          onTap: () => { audio.button(); screen = 'menu'; }
        }
      ];

      if (!isLastRound) {
        if (isCloudGuest()) {
          endBtns.push({
            label: `⏳ 等待房主开下一局 (${curR + 1}/${totR})`,
            w: 226,
            bg: 'rgba(51, 65, 85, 0.88)',
            stroke: '#94a3b8',
            fg: '#e2e8f0',
            onTap: () => { audio.button(); }
          });
        } else {
          endBtns.push({
            label: '📊 提前看总账',
            w: 138,
            bg: 'rgba(14, 165, 233, 0.25)',
            stroke: '#38bdf8',
            fg: '#bae6fd',
            onTap: () => { audio.button(); screen = 'match_end'; pushCloudSnapshot(); }
          });
          endBtns.push({
            label: `▶ 下一局 (${curR + 1}/${totR})`,
            w: 176,
            bg: '#f59e0b',
            stroke: '#fef08a',
            fg: '#0f172a',
            onTap: () => { audio.pong(); advanceNextRound(); }
          });
        }
      } else {
        endBtns.push({
          label: `🏆 查看 ${totR} 局总账单`,
          w: 186,
          bg: '#f59e0b',
          stroke: '#fef08a',
          fg: '#0f172a',
          onTap: () => { audio.hu(); screen = 'match_end'; }
        });
        if (!isCloudGuest()) {
          endBtns.push({
            label: `🔄 再开 ${totR} 局`,
            w: 142,
            bg: '#10b981',
            stroke: '#a7f3d0',
            fg: '#0f172a',
            onTap: () => {
              audio.pong();
              startMatch(mode, {
                opponent: round.opponentProfile,
                roomCode: round.roomCode,
                cloudOnline: round.cloudOnline,
                cloudSeats: inviteRoom && inviteRoom.cloudReady ? inviteRoom.seats : null,
                hotseat: round.hotseat,
                totalRounds: totR
              });
            }
          });
        }
      }

      const gap = 14;
      const totalBtnW = endBtns.reduce((acc, b) => acc + b.w, 0) + (endBtns.length - 1) * gap;
      let bx = W / 2 - totalBtnW / 2;
      endBtns.forEach((eb) => {
        render.fillRR(ctx, bx, by, eb.w, 44, 14, eb.bg, eb.stroke, 1.6);
        ctx.fillStyle = eb.fg;
        ctx.font = '800 13.5px sans-serif';
        ctx.fillText(eb.label, bx + eb.w / 2, by + 22.5);
        buttons.push({ x: bx, y: by, w: eb.w, h: 44, onTap: eb.onTap });
        bx += eb.w + gap;
      });
    }

    function drawMatchEndModal() {
      ctx.fillStyle = 'rgba(5, 10, 20, 0.86)';
      ctx.fillRect(0, 0, W, H);

      if (!match) return;
      const cfg = mj.RULESETS[match.ruleset] || mj.RULESETS.shenyang;
      const doneR = Math.max(1, match.completedRounds || match.currentRound);
      const mw = 736;
      const mh = 436;
      const mx = (W - mw) / 2;
      const my = (H - mh) / 2;
      render.fillRR(ctx, mx, my, mw, mh, 24, 'rgba(15, 23, 42, 0.98)', '#fde047', 2.2);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde047';
      ctx.font = '900 23px sans-serif';
      ctx.fillText(`🏆 ${cfg.name} · ${doneR}局对战总结算账单`, W / 2, my + 36);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 12.5px sans-serif';
      ctx.fillText(`本场已完成 ${doneR}/${match.totalRounds} 局 · 各玩家累计输赢豆明细`, W / 2, my + 64);

      const ranked = [...match.players]
        .map((p) => ({ ...p, net: p.beans - p.initialBeans }))
        .sort((a, b) => b.net - a.net);
      const topNet = ranked[0] ? ranked[0].net : 0;

      const rowH = ranked.length <= 2 ? 84 : 62;
      const rowGap = ranked.length <= 2 ? 16 : 9;
      const listStartY = ranked.length <= 2 ? my + 108 : my + 90;

      ranked.forEach((p, rankIdx) => {
        const ry = listStartY + rankIdx * (rowH + rowGap);
        const rx = mx + 30;
        const rw = mw - 60;
        const isBigWinner = p.net > 0 && p.net === topNet;
        const rowBg = isBigWinner ? 'rgba(245, 158, 11, 0.14)' : 'rgba(30, 41, 59, 0.9)';
        const rowBorder = isBigWinner
          ? '#fde047'
          : p.net > 0
            ? 'rgba(52, 211, 153, 0.55)'
            : p.net < 0
              ? 'rgba(251, 113, 133, 0.45)'
              : 'rgba(148, 163, 184, 0.3)';
        render.fillRR(ctx, rx, ry, rw, rowH, 15, rowBg, rowBorder, isBigWinner ? 2 : 1.2);

        // 名次徽章
        const medals = ['🥇', '🥈', '🥉', '4'];
        ctx.textAlign = 'center';
        ctx.font = rankIdx < 3 ? '22px sans-serif' : '800 15px sans-serif';
        ctx.fillStyle = '#cbd5e1';
        ctx.fillText(medals[rankIdx] || String(rankIdx + 1), rx + 28, ry + rowH / 2);

        // 头像与昵称
        ctx.font = '24px sans-serif';
        ctx.fillText(p.avatar, rx + 68, ry + rowH / 2);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 16px sans-serif';
        ctx.fillText(p.name, rx + 96, ry + rowH / 2 - 10);

        if (isBigWinner) {
          render.fillRR(ctx, rx + 158, ry + rowH / 2 - 20, 62, 20, 7, '#f59e0b');
          ctx.textAlign = 'center';
          ctx.fillStyle = '#0f172a';
          ctx.font = '800 10.5px sans-serif';
          ctx.fillText('👑 大赢家', rx + 189, ry + rowH / 2 - 9.5);
        }

        // 胡牌/自摸/点炮与豆数变化轨迹
        ctx.textAlign = 'left';
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 11.5px sans-serif';
        ctx.fillText(
          `胡牌 ${p.wins} 局（自摸 ${p.selfDraws} · 点炮 ${p.chucks}）   |   初始 ${p.initialBeans} 豆 → 现存 ${p.beans} 豆`,
          rx + 96,
          ry + rowH / 2 + 13
        );

        // 右侧醒目总输赢豆
        const netStr = p.net > 0 ? `+${p.net} 豆` : p.net < 0 ? `${p.net} 豆` : '0 豆';
        const pillCol = p.net > 0 ? 'rgba(16, 185, 129, 0.22)' : p.net < 0 ? 'rgba(225, 29, 72, 0.22)' : 'rgba(71, 85, 105, 0.35)';
        const textCol = p.net > 0 ? '#4ade80' : p.net < 0 ? '#fda4af' : '#e2e8f0';
        render.fillRR(ctx, rx + rw - 142, ry + (rowH - 36) / 2, 124, 36, 11, pillCol, rowBorder, 1);
        ctx.textAlign = 'center';
        ctx.fillStyle = textCol;
        ctx.font = '900 16px sans-serif';
        ctx.fillText(netStr, rx + rw - 80, ry + rowH / 2 + 0.5);
      });

      // 底部按钮
      const by = my + mh - 62;
      const btns = [
        {
          label: '🏠 返回大厅',
          w: 136,
          bg: 'rgba(51, 65, 85, 0.92)',
          stroke: '#94a3b8',
          fg: '#f8fafc',
          onTap: () => { audio.button(); screen = 'menu'; }
        }
      ];
      if (match.mode === 'duo') {
        btns.push({
          label: '📤 邀请好友',
          w: 136,
          bg: '#07c160',
          stroke: '#bbf7d0',
          fg: '#ffffff',
          onTap: () => { triggerWeChatInvite(); screen = 'duo_lobby'; }
        });
      }
      if (isCloudGuest()) {
        btns.push({
          label: '⏳ 等待房主再开一局',
          w: 186,
          bg: 'rgba(51, 65, 85, 0.88)',
          stroke: '#94a3b8',
          fg: '#e2e8f0',
          onTap: () => { audio.button(); }
        });
      } else {
        btns.push({
          label: `🔄 再开 ${match.totalRounds} 局`,
          w: 168,
          bg: '#f59e0b',
          stroke: '#fef08a',
          fg: '#0f172a',
          onTap: () => {
            audio.pong();
            startMatch(match.mode, {
              opponent: match.opponentProfile,
              roomCode: match.roomCode,
              cloudOnline: match.cloudOnline,
              cloudSeats: inviteRoom && inviteRoom.cloudReady ? inviteRoom.seats : null,
              hotseat: match.hotseat,
              totalRounds: match.totalRounds
            });
          }
        });
      }

      const gap = 16;
      const totalW = btns.reduce((acc, b) => acc + b.w, 0) + (btns.length - 1) * gap;
      let bx = W / 2 - totalW / 2;
      btns.forEach((b) => {
        render.fillRR(ctx, bx, by, b.w, 44, 14, b.bg, b.stroke, 1.6);
        ctx.fillStyle = b.fg;
        ctx.font = '800 14px sans-serif';
        ctx.fillText(b.label, bx + b.w / 2, by + 22.5);
        buttons.push({ x: bx, y: by, w: b.w, h: 44, onTap: b.onTap });
        bx += b.w + gap;
      });
    }

    platform.onTap((x, y) => {
      if (typeof audio.unlockAndStartBgm === 'function') audio.unlockAndStartBgm();
      for (let i = buttons.length - 1; i >= 0; i--) {
        const b = buttons[i];
        if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
          b.onTap();
          return;
        }
      }
    });

    let lastTs = Date.now();
    function loop() {
      const now = Date.now();
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      update(dt);

      ctx.setTransform(platform.dpr, 0, 0, platform.dpr, 0, 0);
      ctx.fillStyle = '#0b1120';
      ctx.fillRect(0, 0, platform.canvas.width / platform.dpr, platform.canvas.height / platform.dpr);

      ctx.save();
      ctx.translate(platform.offsetX, platform.offsetY);
      ctx.scale(platform.renderScale, platform.renderScale);
      renderAll();
      ctx.restore();

      const raf = typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : (fn) => setTimeout(fn, 16);
      raf(loop);
    }

    loop();
  }

  const exported = { runGame };
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
  else root.MJGame = exported;
})(typeof globalThis !== 'undefined' ? globalThis : this);
